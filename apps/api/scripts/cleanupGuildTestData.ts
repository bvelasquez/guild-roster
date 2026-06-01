import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { COLLECTIONS } from "../src/constants.js";

const EXPECTED_PROJECT_ID = "jacobroblox-3f9f0";
const DELETE_BATCH_SIZE = 400;

type CliArgs = {
  guildId: string;
  confirmGuildId: string;
  execute: boolean;
  dryRun: boolean;
};

function readArgValue(args: string[], name: string): string | undefined {
  const direct = args.find((arg) => arg.startsWith(`${name}=`));
  if (direct) {
    return direct.slice(name.length + 1).trim();
  }

  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) return undefined;
  return value.trim();
}

function parseArgs(argv: string[]): CliArgs {
  const guildId = readArgValue(argv, "--guildId") ?? "";
  const confirmGuildId = readArgValue(argv, "--confirmGuildId") ?? "";
  const execute = argv.includes("--execute");
  const dryRunFlag = argv.includes("--dryRun");
  const dryRun = dryRunFlag || !execute;

  if (!guildId) {
    throw new Error("Missing required argument: --guildId <guild-document-id>");
  }
  if (!confirmGuildId) {
    throw new Error("Missing required argument: --confirmGuildId <guild-document-id>");
  }
  if (guildId !== confirmGuildId) {
    throw new Error("--guildId and --confirmGuildId must be identical.");
  }
  if (execute && dryRunFlag) {
    throw new Error("Use either --execute or --dryRun, not both.");
  }

  return {
    guildId,
    confirmGuildId,
    execute,
    dryRun
  };
}

function ensureExpectedProject(): void {
  const projectId = getApps()[0]?.options.projectId;
  if (projectId !== EXPECTED_PROJECT_ID) {
    throw new Error(
      `Safety stop: Firebase project is "${String(projectId)}", expected "${EXPECTED_PROJECT_ID}".`
    );
  }
}

async function countByGuildId(collectionName: string, guildId: string): Promise<number> {
  const db = getFirestore();
  const snapshot = await db.collection(collectionName).where("guildId", "==", guildId).get();
  return snapshot.size;
}

async function deleteByGuildId(collectionName: string, guildId: string): Promise<number> {
  const db = getFirestore();
  let totalDeleted = 0;

  while (true) {
    const snapshot = await db
      .collection(collectionName)
      .where("guildId", "==", guildId)
      .limit(DELETE_BATCH_SIZE)
      .get();

    if (snapshot.empty) break;

    const batch = db.batch();
    for (const doc of snapshot.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    totalDeleted += snapshot.size;
  }

  return totalDeleted;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (!getApps().length) {
    initializeApp({ projectId: EXPECTED_PROJECT_ID });
  }
  ensureExpectedProject();

  const db = getFirestore();
  const guildRef = db.collection(COLLECTIONS.guilds).doc(args.guildId);
  const guildSnapshot = await guildRef.get();
  if (!guildSnapshot.exists) {
    throw new Error(
      `Safety stop: guild "${args.guildId}" not found in collection "${COLLECTIONS.guilds}".`
    );
  }

  const deletionOrder = [
    COLLECTIONS.warAttendance,
    COLLECTIONS.warEvents,
    COLLECTIONS.warScheduleDefinitions,
    COLLECTIONS.playerBuilds,
    COLLECTIONS.guildApplications,
    COLLECTIONS.guildMembers
  ] as const;

  console.log(`Target guildId: ${args.guildId}`);
  console.log(`Mode: ${args.execute ? "EXECUTE (destructive)" : "DRY RUN (no writes)"}`);
  console.log(`Project guard: ${EXPECTED_PROJECT_ID}`);

  const perCollectionCounts: Record<string, number> = {};
  for (const collectionName of deletionOrder) {
    if (args.execute) {
      perCollectionCounts[collectionName] = await deleteByGuildId(collectionName, args.guildId);
    } else {
      perCollectionCounts[collectionName] = await countByGuildId(collectionName, args.guildId);
    }
  }

  const guildDeleteCount = guildSnapshot.exists ? 1 : 0;
  if (args.execute) {
    await guildRef.delete();
  }

  console.log("Cleanup summary:");
  for (const collectionName of deletionOrder) {
    const count = perCollectionCounts[collectionName] ?? 0;
    console.log(`- ${collectionName}: ${args.execute ? "deleted" : "would delete"} ${count}`);
  }
  console.log(`- ${COLLECTIONS.guilds}: ${args.execute ? "deleted" : "would delete"} ${guildDeleteCount}`);
  console.log(args.execute ? "Cleanup complete." : "Dry run complete. No data was deleted.");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[cleanupGuildTestData] ${message}`);
  process.exit(1);
});
