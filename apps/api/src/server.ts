import cors from "cors";
import express from "express";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { getApprovedGuildMembership, requireAuth, requireGuildRole, type AuthedRequest } from "./auth.js";
import { COLLECTIONS } from "./constants.js";
import { db } from "./db.js";
import { buildEventTimes, nowUtc } from "./time.js";

const createGuildSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(1000).optional(),
  discordUrl: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().url().optional()
  ),
  logoUrl: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().url().optional()
  ),
  timezone: z.string().default("America/Los_Angeles"),
  prepOffsetMinutes: z.number().int().default(-30)
});

const buildSchema = z.object({
  classTag: z.string().min(1).max(64),
  roleTag: z.string().max(64).optional(),
  gearScore: z.number().int().min(0).max(9999),
  garmothUrl: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().url().optional()
  )
});

const scheduleSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().max(500).optional()
  ),
  scheduleType: z.enum(["recurring", "one_off"]),
  eventType: z.enum(["node_war", "siege_war", "custom"]),
  timezone: z.string(),
  prepTimeLocal: z.string(),
  startTimeLocal: z.string(),
  durationMinutes: z.number().int().positive().max(360),
  recurringDays: z.array(z.number().int().min(0).max(6)).optional(),
  oneOffDate: z.string().optional(),
  active: z.boolean().default(true)
});
type SchedulePayload = z.infer<typeof scheduleSchema>;

const attendanceSchema = z.object({
  status: z.enum(["attending", "tentative", "not_attending"]),
  characterName: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).max(64).optional()
  ),
  actualAttended: z.boolean().optional()
});

const memberRoleUpdateSchema = z.object({
  role: z.enum(["officer", "member"])
});

const eventUpdateSchema = z.object({
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  prepTimeLocal: z.string().regex(/^\d{2}:\d{2}$/),
  startTimeLocal: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.number().int().positive().max(360),
  meetupServer: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().max(64).optional()
  )
});

const BDO_PRIMARY_SERVERS = [
  "Balenos 1",
  "Serendia 1",
  "Calpheon 1",
  "Mediah 1",
  "Valencia 1"
] as const;

const BDO_ADHOC_SERVERS = [
  ...BDO_PRIMARY_SERVERS,
  "Balenos 2",
  "Serendia 2",
  "Calpheon 2",
  "Mediah 2",
  "Valencia 2",
  "Balenos 3",
  "Serendia 3",
  "Calpheon 3",
  "Mediah 3",
  "Valencia 3"
] as const;

const characterProfileSchema = z.object({
  name: z.string().min(1).max(64),
  classTag: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().max(64).optional()
  ),
  gearScore: z.number().int().min(0).max(9999),
  garmothUrl: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().url().optional()
  )
});

const userProfileSchema = z.object({
  displayName: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).max(80).optional()
  ),
  familyName: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).max(80).optional()
  ),
  discordUserId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().max(64).optional()
  ),
  characters: z.array(characterProfileSchema).max(24).optional()
});

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());
app.use((req, _res, next) => {
  if (req.url === "/api") {
    req.url = "/";
  } else if (req.url.startsWith("/api/")) {
    req.url = req.url.slice(4);
  }
  next();
});

async function upsertUser(req: AuthedRequest): Promise<void> {
  const ref = db.collection(COLLECTIONS.users).doc(req.userId);
  const existing = await ref.get();
  const stamp = nowUtc();
  if (!existing.exists) {
    await ref.set({
      id: req.userId,
      email: req.email,
      displayName: req.email.split("@")[0],
      authProvider: "password",
      createdAtUtc: stamp,
      updatedAtUtc: stamp
    });
  } else {
    await ref.update({ email: req.email, updatedAtUtc: stamp });
  }
}

function normalizeCharacters(
  characters:
    | Array<{ name: string; classTag?: string; gearScore: number; garmothUrl?: string }>
    | undefined
): Array<{ name: string; classTag: string; gearScore: number; garmothUrl?: string }> {
  if (!characters) return [];
  const seen = new Set<string>();
  const normalized: Array<{ name: string; classTag: string; gearScore: number; garmothUrl?: string }> = [];
  for (const character of characters) {
    const name = character.name.trim();
    const classTag = character.classTag?.trim() ?? "";
    if (!name) continue;
    const dedupeKey = name.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    normalized.push({
      name,
      classTag,
      gearScore: character.gearScore,
      ...(character.garmothUrl ? { garmothUrl: character.garmothUrl.trim() } : {})
    });
  }
  return normalized;
}

function omitUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

async function getUserById(userId: string): Promise<{
  displayName?: string;
  familyName?: string;
  discordUserId?: string;
  characters?: Array<{ name: string; classTag: string; gearScore: number; garmothUrl?: string }>;
}> {
  const userDoc = await db.collection(COLLECTIONS.users).doc(userId).get();
  if (!userDoc.exists) return {};
  const data = userDoc.data() ?? {};
  const normalizedCharacters = Array.isArray(data.characters)
    ? normalizeCharacters(
        data.characters
          .filter((value) => Boolean(value) && typeof value === "object")
          .map((value) => ({
            name: typeof value.name === "string" ? value.name : "",
            classTag: typeof value.classTag === "string" ? value.classTag : "",
            gearScore: typeof value.gearScore === "number" ? value.gearScore : 0,
            garmothUrl: typeof value.garmothUrl === "string" ? value.garmothUrl : undefined
          }))
      )
    : [];
  return {
    displayName: typeof data.displayName === "string" ? data.displayName : undefined,
    familyName: typeof data.familyName === "string" ? data.familyName : undefined,
    discordUserId: typeof data.discordUserId === "string" ? data.discordUserId : undefined,
    characters: normalizedCharacters
  };
}

async function assertRequiredFamilyName(userId: string): Promise<void> {
  const user = await getUserById(userId);
  if (!user.familyName?.trim()) {
    throw new Error("MISSING_FAMILY_NAME");
  }
}

async function ensureNoExistingGuildMembership(userId: string): Promise<void> {
  const existingMembership = await db
    .collection(COLLECTIONS.guildMembers)
    .where("userId", "==", userId)
    .where("status", "==", "approved")
    .limit(1)
    .get();
  if (!existingMembership.empty) {
    throw new Error("ALREADY_IN_GUILD");
  }
}

function buildScheduleDates(body: SchedulePayload): string[] {
  const dates: string[] = [];
  if (body.scheduleType === "one_off" && body.oneOffDate) {
    dates.push(body.oneOffDate);
    return dates;
  }
  const nowDate = new Date();
  for (let i = 0; i < 56; i += 1) {
    const d = new Date(nowDate);
    d.setDate(nowDate.getDate() + i);
    if (body.recurringDays?.includes(d.getDay())) {
      dates.push(d.toISOString().slice(0, 10));
    }
  }
  return dates;
}

app.get("/health", (_, res) => {
  res.json({ ok: true, service: "guildmanager-api" });
});

app.get("/auth/session", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  const memberships = await db
    .collection(COLLECTIONS.guildMembers)
    .where("userId", "==", authed.userId)
    .where("status", "==", "approved")
    .get();
  res.json({
    data: {
      userId: authed.userId,
      email: authed.email,
      guildIds: memberships.docs.map((doc) => doc.data().guildId as string)
    }
  });
});

app.post("/users/me/discord-id", requireAuth, async (req, res) => {
  const body = z.object({ discordUserId: z.string().min(3) }).parse(req.body);
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  await db.collection(COLLECTIONS.users).doc(authed.userId).update({
    discordUserId: body.discordUserId,
    discordLinkSource: "manual",
    discordLinkedAtUtc: nowUtc(),
    updatedAtUtc: nowUtc()
  });
  res.json({ data: { ok: true } });
});

app.post("/users/me/discord-link", requireAuth, async (req, res) => {
  const body = z.object({ discordUserId: z.string().min(3).optional() }).parse(req.body);
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  await db.collection(COLLECTIONS.users).doc(authed.userId).update({
    discordUserId: body.discordUserId ?? null,
    discordLinkSource: "oauth",
    discordLinkedAtUtc: nowUtc(),
    updatedAtUtc: nowUtc()
  });
  res.json({ data: { ok: true } });
});

app.get("/users/me/profile", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  const profile = await getUserById(authed.userId);
  res.json({
    data: {
      displayName: profile.displayName ?? authed.email.split("@")[0],
      familyName: profile.familyName ?? "",
      discordUserId: profile.discordUserId ?? "",
      characters: profile.characters ?? []
    }
  });
});

app.get("/users/me/applications", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  const snapshot = await db
    .collection(COLLECTIONS.guildApplications)
    .where("userId", "==", authed.userId)
    .get();

  const latestByGuildId = new Map<string, Record<string, unknown>>();
  const toEpochMillis = (value: unknown): number => {
    if (!value) return 0;
    if (typeof value === "string") {
      const parsed = Date.parse(value);
      return Number.isNaN(parsed) ? 0 : parsed;
    }
    if (typeof value === "object" && value !== null) {
      const maybeTimestamp = value as { toDate?: () => Date; seconds?: number; nanoseconds?: number };
      if (typeof maybeTimestamp.toDate === "function") {
        return maybeTimestamp.toDate().getTime();
      }
      if (typeof maybeTimestamp.seconds === "number") {
        return maybeTimestamp.seconds * 1000 + Math.floor((maybeTimestamp.nanoseconds ?? 0) / 1_000_000);
      }
    }
    return 0;
  };
  for (const doc of snapshot.docs) {
    const data = doc.data() as Record<string, unknown> & { guildId?: string; updatedAtUtc?: string };
    if (!data.guildId) continue;
    const existing = latestByGuildId.get(data.guildId) as ({ updatedAtUtc?: string } & Record<string, unknown>) | undefined;
    if (!existing || toEpochMillis(data.updatedAtUtc) >= toEpochMillis(existing.updatedAtUtc)) {
      latestByGuildId.set(data.guildId, data);
    }
  }

  res.json({ data: Array.from(latestByGuildId.values()) });
});

app.put("/users/me/profile", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  const body = userProfileSchema.parse(req.body);
  const now = nowUtc();
  const characters = normalizeCharacters(body.characters);
  await db.collection(COLLECTIONS.users).doc(authed.userId).update({
    ...(body.displayName ? { displayName: body.displayName.trim() } : {}),
    familyName: body.familyName?.trim() ?? null,
    discordUserId: body.discordUserId?.trim() ?? null,
    characters,
    updatedAtUtc: now
  });
  res.json({
    data: {
      ok: true,
      characterCount: characters.length
    }
  });
});

app.post("/guilds", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  const existingMembership = await db
    .collection(COLLECTIONS.guildMembers)
    .where("userId", "==", authed.userId)
    .where("status", "==", "approved")
    .limit(1)
    .get();
  if (!existingMembership.empty) {
    res.status(409).json({ error: "ALREADY_IN_GUILD" });
    return;
  }
  const body = createGuildSchema.parse(req.body);
  const now = nowUtc();
  const guildRef = db.collection(COLLECTIONS.guilds).doc();
  const inviteCode = `${body.name.toLowerCase().replace(/\s+/g, "-")}-${Math.floor(Math.random() * 9000 + 1000)}`;
  await guildRef.set({
    id: guildRef.id,
    ...omitUndefined(body),
    ownerUserId: authed.userId,
    inviteCode,
    createdAtUtc: now,
    updatedAtUtc: now
  });

  const memberRef = db.collection(COLLECTIONS.guildMembers).doc();
  await memberRef.set({
    id: memberRef.id,
    guildId: guildRef.id,
    userId: authed.userId,
    role: "master",
    status: "approved",
    createdAtUtc: now,
    updatedAtUtc: now
  });
  res.status(201).json({ data: { id: guildRef.id, inviteCode } });
});

app.get("/guilds/search", async (req, res) => {
  const q = String(req.query.q ?? "").toLowerCase();
  const snapshot = await db.collection(COLLECTIONS.guilds).limit(50).get();
  const filtered = snapshot.docs
    .map((doc) => doc.data())
    .filter((guild) => !q || (guild.name as string).toLowerCase().includes(q));
  res.json({ data: filtered });
});

app.get("/guilds/:guildId", requireAuth, async (req, res) => {
  const guildDoc = await db.collection(COLLECTIONS.guilds).doc(req.params.guildId).get();
  if (!guildDoc.exists) {
    res.status(404).json({ error: "Guild not found" });
    return;
  }
  res.json({ data: guildDoc.data() });
});

app.post("/guilds/:guildId/apply", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  try {
    await assertRequiredFamilyName(authed.userId);
  } catch (err) {
    if (String(err).includes("MISSING_FAMILY_NAME")) {
      res.status(400).json({ error: "Family name is required before applying. Complete profile settings first." });
      return;
    }
    throw err;
  }
  try {
    await ensureNoExistingGuildMembership(authed.userId);
  } catch (err) {
    if (String(err).includes("ALREADY_IN_GUILD")) {
      res.status(409).json({ error: "Already in a guild. Leave your current guild before applying." });
      return;
    }
    throw err;
  }
  const existingApplications = await db
    .collection(COLLECTIONS.guildApplications)
    .where("guildId", "==", req.params.guildId)
    .where("userId", "==", authed.userId)
    .get();
  const hasPending = existingApplications.docs.some((doc) => doc.data().status === "pending");
  if (hasPending) {
    res.status(409).json({ error: "Application already pending for this guild." });
    return;
  }
  const hasRejected = existingApplications.docs.some((doc) => doc.data().status === "rejected");
  if (hasRejected) {
    res.status(403).json({
      error:
        "Your previous application was rejected. Guild leadership can review and approve your existing application record."
    });
    return;
  }
  const now = nowUtc();
  const ref = db.collection(COLLECTIONS.guildApplications).doc();
  await ref.set({
    id: ref.id,
    guildId: req.params.guildId,
    userId: authed.userId,
    status: "pending",
    source: "search",
    createdAtUtc: now,
    updatedAtUtc: now
  });
  res.status(201).json({ data: { id: ref.id } });
});

app.post("/guilds/:guildId/join", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  await upsertUser(authed);
  try {
    await assertRequiredFamilyName(authed.userId);
  } catch (err) {
    if (String(err).includes("MISSING_FAMILY_NAME")) {
      res.status(400).json({ error: "Family name is required before applying. Complete profile settings first." });
      return;
    }
    throw err;
  }
  try {
    await ensureNoExistingGuildMembership(authed.userId);
  } catch (err) {
    if (String(err).includes("ALREADY_IN_GUILD")) {
      res.status(409).json({ error: "Already in a guild. Leave your current guild before applying." });
      return;
    }
    throw err;
  }
  const existingApplications = await db
    .collection(COLLECTIONS.guildApplications)
    .where("guildId", "==", req.params.guildId)
    .where("userId", "==", authed.userId)
    .get();
  const hasPending = existingApplications.docs.some((doc) => doc.data().status === "pending");
  if (hasPending) {
    res.status(409).json({ error: "Application already pending for this guild." });
    return;
  }
  const hasRejected = existingApplications.docs.some((doc) => doc.data().status === "rejected");
  if (hasRejected) {
    res.status(403).json({
      error:
        "Your previous application was rejected. Guild leadership can review and approve your existing application record."
    });
    return;
  }
  const now = nowUtc();
  const ref = db.collection(COLLECTIONS.guildApplications).doc();
  await ref.set({
    id: ref.id,
    guildId: req.params.guildId,
    userId: authed.userId,
    status: "pending",
    source: "invite",
    createdAtUtc: now,
    updatedAtUtc: now
  });
  res.status(201).json({ data: { id: ref.id } });
});

app.post("/guilds/:guildId/applications/:applicationId/withdraw", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  const appRef = db.collection(COLLECTIONS.guildApplications).doc(req.params.applicationId);
  const appDoc = await appRef.get();
  if (!appDoc.exists || appDoc.data()?.userId !== authed.userId) {
    res.status(404).json({ error: "Application not found" });
    return;
  }
  await appRef.update({ status: "withdrawn", updatedAtUtc: nowUtc() });
  res.json({ data: { ok: true } });
});

app.get("/guilds/:guildId/applications", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "officer");
  if (!allowed) return;
  const snapshot = await db
    .collection(COLLECTIONS.guildApplications)
    .where("guildId", "==", req.params.guildId)
    .get();
  const applications: Array<
    Record<string, unknown> & {
      updatedAtUtc?: string;
      familyName: string;
      displayName: string;
      characters: Array<{ name: string; classTag: string; gearScore: number; garmothUrl?: string }>;
    }
  > = await Promise.all(
    snapshot.docs.map(async (doc) => {
      const application = doc.data() as { userId: string };
      const user = await getUserById(application.userId);
      return {
        ...doc.data(),
        familyName: user.familyName ?? "",
        displayName: user.displayName ?? application.userId,
        characters: user.characters ?? []
      };
    })
  );
  applications.sort((a, b) => String(b.updatedAtUtc ?? "").localeCompare(String(a.updatedAtUtc ?? "")));
  res.json({ data: applications });
});

app.post("/guilds/:guildId/members/:memberId/approval", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "officer");
  if (!allowed) return;
  const body = z.object({ action: z.enum(["approve", "reject"]) }).parse(req.body);
  const appRef = db.collection(COLLECTIONS.guildApplications).doc(req.params.memberId);
  const appDoc = await appRef.get();
  if (!appDoc.exists) {
    res.status(404).json({ error: "Application not found" });
    return;
  }
  const appData = appDoc.data() as { userId: string; guildId: string };
  if (appData.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Application not found" });
    return;
  }
  if (body.action === "approve") {
    const existingMembership = await db
      .collection(COLLECTIONS.guildMembers)
      .where("guildId", "==", appData.guildId)
      .where("userId", "==", appData.userId)
      .where("status", "==", "approved")
      .limit(1)
      .get();
    if (existingMembership.empty) {
      const memberRef = db.collection(COLLECTIONS.guildMembers).doc();
      await memberRef.set({
        id: memberRef.id,
        guildId: appData.guildId,
        userId: appData.userId,
        role: "member",
        status: "approved",
        createdAtUtc: nowUtc(),
        updatedAtUtc: nowUtc()
      });
    }
    await appRef.update({ status: "approved", updatedAtUtc: nowUtc() });
  } else {
    await appRef.update({ status: "rejected", updatedAtUtc: nowUtc() });
  }
  res.json({ data: { ok: true } });
});

app.post("/guilds/:guildId/members/:memberId/kick", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "master");
  if (!allowed) return;
  const membershipByDoc = await db.collection(COLLECTIONS.guildMembers).doc(req.params.memberId).get();
  let targetMembershipRef: FirebaseFirestore.DocumentReference | null = null;
  let targetMembershipData: { role?: string; guildId?: string; status?: string } | null = null;

  if (membershipByDoc.exists) {
    const docData = membershipByDoc.data() as { role?: string; guildId?: string; status?: string };
    if (docData.guildId === req.params.guildId && docData.status === "approved") {
      targetMembershipRef = membershipByDoc.ref;
      targetMembershipData = docData;
    }
  }

  if (!targetMembershipRef) {
    const membershipByUserId = await db
      .collection(COLLECTIONS.guildMembers)
      .where("guildId", "==", req.params.guildId)
      .where("userId", "==", req.params.memberId)
      .where("status", "==", "approved")
      .limit(1)
      .get();
    if (!membershipByUserId.empty) {
      targetMembershipRef = membershipByUserId.docs[0].ref;
      targetMembershipData = membershipByUserId.docs[0].data() as {
        role?: string;
        guildId?: string;
        status?: string;
      };
    }
  }

  if (!targetMembershipRef || !targetMembershipData) {
    res.status(404).json({ error: "Member not found" });
    return;
  }
  if (targetMembershipData.role !== "member") {
    res.status(400).json({ error: "Only members can be kicked by guild master." });
    return;
  }
  await targetMembershipRef.delete();
  res.json({ data: { ok: true } });
});

app.put("/guilds/:guildId/members/:userId/role", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  const actingMembership = await getApprovedGuildMembership(req);
  if (!actingMembership) {
    res.status(403).json({ error: "Not a guild member" });
    return;
  }
  if (actingMembership.role !== "master") {
    res.status(403).json({ error: "Only Guild Master can change member roles." });
    return;
  }

  const body = memberRoleUpdateSchema.parse(req.body);
  if (req.params.userId === authed.userId) {
    res.status(400).json({ error: "Guild master cannot change their own role." });
    return;
  }

  const membershipSnapshot = await db
    .collection(COLLECTIONS.guildMembers)
    .where("guildId", "==", req.params.guildId)
    .where("userId", "==", req.params.userId)
    .where("status", "==", "approved")
    .limit(1)
    .get();
  if (membershipSnapshot.empty) {
    res.status(404).json({ error: "Guild member not found." });
    return;
  }

  const targetMembership = membershipSnapshot.docs[0].data() as { role: "master" | "officer" | "member" };
  if (targetMembership.role === "master") {
    res.status(400).json({ error: "Guild master role cannot be reassigned." });
    return;
  }

  await membershipSnapshot.docs[0].ref.update({
    role: body.role,
    updatedAtUtc: nowUtc()
  });
  res.json({ data: { ok: true } });
});

app.post("/guilds/:guildId/leave", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  const membership = await db
    .collection(COLLECTIONS.guildMembers)
    .where("guildId", "==", req.params.guildId)
    .where("userId", "==", authed.userId)
    .limit(1)
    .get();
  if (membership.empty) {
    res.status(404).json({ error: "Membership not found" });
    return;
  }
  await membership.docs[0].ref.delete();
  res.json({ data: { ok: true } });
});

app.post("/guilds/:guildId/invites", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "master");
  if (!allowed) return;
  const inviteCode = `guild-${Math.floor(Math.random() * 9000 + 1000)}`;
  await db.collection(COLLECTIONS.guilds).doc(req.params.guildId).update({
    inviteCode,
    updatedAtUtc: nowUtc()
  });
  res.json({ data: { inviteCode } });
});

app.get("/guilds/:guildId/builds", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "member");
  if (!allowed) return;
  const builds = await db
    .collection(COLLECTIONS.playerBuilds)
    .where("guildId", "==", req.params.guildId)
    .get();
  res.json({ data: builds.docs.map((doc) => doc.data()) });
});

app.get("/guilds/:guildId/member-profiles", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "member");
  if (!allowed) return;
  const memberships = await db
    .collection(COLLECTIONS.guildMembers)
    .where("guildId", "==", req.params.guildId)
    .where("status", "==", "approved")
    .get();
  const profiles = await Promise.all(
    memberships.docs.map(async (doc) => {
      const membership = doc.data() as { userId: string; role: string };
      const user = await getUserById(membership.userId);
      return {
        userId: membership.userId,
        role: membership.role,
        displayName: user.displayName ?? membership.userId,
        familyName: user.familyName ?? "",
        characters: user.characters ?? []
      };
    })
  );
  res.json({ data: profiles });
});

app.get("/guilds/:guildId/my-membership", requireAuth, async (req, res) => {
  const membership = await getApprovedGuildMembership(req);
  if (!membership) {
    res.status(403).json({ error: "Not a guild member" });
    return;
  }
  res.json({
    data: {
      guildId: membership.guildId,
      role: membership.role
    }
  });
});

app.put("/guilds/:guildId/builds/me", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  const allowed = await requireGuildRole(req, res, "member");
  if (!allowed) return;
  const body = buildSchema.parse(req.body);
  const existing = await db
    .collection(COLLECTIONS.playerBuilds)
    .where("guildId", "==", req.params.guildId)
    .where("userId", "==", authed.userId)
    .limit(1)
    .get();
  const payload = omitUndefined({
    ...body,
    guildId: req.params.guildId,
    userId: authed.userId,
    updatedAtUtc: nowUtc()
  });
  if (existing.empty) {
    const ref = db.collection(COLLECTIONS.playerBuilds).doc();
    await ref.set({ id: ref.id, ...payload });
  } else {
    await existing.docs[0].ref.update(payload);
  }
  res.json({ data: { ok: true } });
});

app.post("/guilds/:guildId/schedules", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "officer");
  if (!allowed) return;
  const authed = req as AuthedRequest;
  const body = scheduleSchema.parse(req.body);
  const now = nowUtc();
  const scheduleRef = db.collection(COLLECTIONS.warScheduleDefinitions).doc();
  await scheduleRef.set({
    id: scheduleRef.id,
    guildId: req.params.guildId,
    ...omitUndefined(body),
    createdByUserId: authed.userId,
    createdAtUtc: now,
    updatedAtUtc: now
  });

  const dates = buildScheduleDates(body);

  const batch = db.batch();
  dates.forEach((dateIso) => {
    const times = buildEventTimes({
      dateIso,
      timezone: body.timezone,
      prepTimeLocal: body.prepTimeLocal,
      startTimeLocal: body.startTimeLocal,
      durationMinutes: body.durationMinutes
    });
    const eventRef = db.collection(COLLECTIONS.warEvents).doc();
    batch.set(eventRef, {
      id: eventRef.id,
      guildId: req.params.guildId,
      scheduleDefinitionId: scheduleRef.id,
      eventType: body.eventType,
      title: body.name,
      ...(body.description ? { description: body.description } : {}),
      timezone: body.timezone,
      ...times,
      status: "scheduled",
      createdAtUtc: now,
      updatedAtUtc: now
    });
  });
  await batch.commit();
  res.status(201).json({ data: { id: scheduleRef.id, generatedEvents: dates.length } });
});

app.put("/guilds/:guildId/schedules/:scheduleId", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "officer");
  if (!allowed) return;
  const authed = req as AuthedRequest;
  const body = scheduleSchema.parse(req.body);
  const now = nowUtc();
  const scheduleRef = db.collection(COLLECTIONS.warScheduleDefinitions).doc(req.params.scheduleId);
  const scheduleDoc = await scheduleRef.get();
  if (!scheduleDoc.exists || scheduleDoc.data()?.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Schedule not found" });
    return;
  }

  await scheduleRef.update({
    ...omitUndefined(body),
    updatedAtUtc: now,
    updatedByUserId: authed.userId
  });

  const scheduledEvents = await db
    .collection(COLLECTIONS.warEvents)
    .where("scheduleDefinitionId", "==", req.params.scheduleId)
    .get();
  const futureEventsDocs = scheduledEvents.docs.filter((doc) => {
    const data = doc.data();
    return (
      data.guildId === req.params.guildId &&
      data.status === "scheduled" &&
      typeof data.startAtUtc === "string" &&
      data.startAtUtc >= now
    );
  });

  const deleteBatch = db.batch();
  futureEventsDocs.forEach((doc) => deleteBatch.delete(doc.ref));
  await deleteBatch.commit();

  const eventIds = futureEventsDocs.map((doc) => doc.id);
  if (eventIds.length > 0) {
    for (let i = 0; i < eventIds.length; i += 10) {
      const chunk = eventIds.slice(i, i + 10);
      const attendanceSnapshot = await db
        .collection(COLLECTIONS.warAttendance)
        .where("eventId", "in", chunk)
        .get();
      if (!attendanceSnapshot.empty) {
        const attendanceBatch = db.batch();
        attendanceSnapshot.docs.forEach((doc) => attendanceBatch.delete(doc.ref));
        await attendanceBatch.commit();
      }
    }
  }

  const dates = buildScheduleDates(body);
  const createBatch = db.batch();
  dates.forEach((dateIso) => {
    const times = buildEventTimes({
      dateIso,
      timezone: body.timezone,
      prepTimeLocal: body.prepTimeLocal,
      startTimeLocal: body.startTimeLocal,
      durationMinutes: body.durationMinutes
    });
    const eventRef = db.collection(COLLECTIONS.warEvents).doc();
    createBatch.set(eventRef, {
      id: eventRef.id,
      guildId: req.params.guildId,
      scheduleDefinitionId: req.params.scheduleId,
      eventType: body.eventType,
      title: body.name,
      ...(body.description ? { description: body.description } : {}),
      timezone: body.timezone,
      ...times,
      status: "scheduled",
      createdAtUtc: now,
      updatedAtUtc: now
    });
  });
  await createBatch.commit();

  res.json({
    data: {
      ok: true,
      regeneratedEvents: dates.length,
      removedFutureEvents: futureEventsDocs.length
    }
  });
});

app.delete("/guilds/:guildId/schedules/:scheduleId", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "officer");
  if (!allowed) return;
  const now = nowUtc();
  const scheduleRef = db.collection(COLLECTIONS.warScheduleDefinitions).doc(req.params.scheduleId);
  const scheduleDoc = await scheduleRef.get();
  if (!scheduleDoc.exists || scheduleDoc.data()?.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Schedule not found" });
    return;
  }

  const scheduledEvents = await db
    .collection(COLLECTIONS.warEvents)
    .where("scheduleDefinitionId", "==", req.params.scheduleId)
    .get();
  const futureEventsDocs = scheduledEvents.docs.filter((doc) => {
    const data = doc.data();
    return (
      data.guildId === req.params.guildId &&
      data.status === "scheduled" &&
      typeof data.startAtUtc === "string" &&
      data.startAtUtc >= now
    );
  });

  const deleteBatch = db.batch();
  futureEventsDocs.forEach((doc) => deleteBatch.delete(doc.ref));
  await deleteBatch.commit();

  let deletedAttendanceRows = 0;
  const eventIds = futureEventsDocs.map((doc) => doc.id);
  if (eventIds.length > 0) {
    for (let i = 0; i < eventIds.length; i += 10) {
      const chunk = eventIds.slice(i, i + 10);
      const attendanceSnapshot = await db
        .collection(COLLECTIONS.warAttendance)
        .where("eventId", "in", chunk)
        .get();
      if (attendanceSnapshot.empty) continue;
      deletedAttendanceRows += attendanceSnapshot.size;
      const attendanceBatch = db.batch();
      attendanceSnapshot.docs.forEach((doc) => attendanceBatch.delete(doc.ref));
      await attendanceBatch.commit();
    }
  }

  await scheduleRef.delete();
  res.json({
    data: {
      ok: true,
      deletedFutureEvents: futureEventsDocs.length,
      deletedAttendanceRows
    }
  });
});

app.get("/guilds/:guildId/schedules", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "member");
  if (!allowed) return;
  const snapshot = await db
    .collection(COLLECTIONS.warScheduleDefinitions)
    .where("guildId", "==", req.params.guildId)
    .get();
  res.json({ data: snapshot.docs.map((doc) => doc.data()) });
});

app.get("/guilds/:guildId/events", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "member");
  if (!allowed) return;
  const eventsSnapshot = await db
    .collection(COLLECTIONS.warEvents)
    .where("guildId", "==", req.params.guildId)
    .orderBy("startAtUtc", "asc")
    .limit(120)
    .get();
  const events = eventsSnapshot.docs.map((doc) => doc.data());
  if (events.length === 0) {
    res.json({ data: [] });
    return;
  }

  const eventIds = new Set<string>(events.map((event) => event.id));
  const attendanceSnapshot = await db.collection(COLLECTIONS.warAttendance).get();

  const attendanceByEvent = new Map<
    string,
    { attending: number; tentative: number; notAttending: number }
  >();
  for (const doc of attendanceSnapshot.docs) {
    const entry = doc.data() as {
      eventId?: string;
      status?: "attending" | "tentative" | "not_attending";
    };
    if (!entry.eventId || !entry.status || !eventIds.has(entry.eventId)) continue;
    const current = attendanceByEvent.get(entry.eventId) ?? {
      attending: 0,
      tentative: 0,
      notAttending: 0
    };
    if (entry.status === "attending") current.attending += 1;
    if (entry.status === "tentative") current.tentative += 1;
    if (entry.status === "not_attending") current.notAttending += 1;
    attendanceByEvent.set(entry.eventId, current);
  }

  res.json({
    data: events.map((event) => ({
      ...event,
      attendanceSummary: attendanceByEvent.get(event.id) ?? {
        attending: 0,
        tentative: 0,
        notAttending: 0
      }
    }))
  });
});

app.put("/guilds/:guildId/events/:eventId", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "officer");
  if (!allowed) return;
  const body = eventUpdateSchema.parse(req.body);
  const eventRef = db.collection(COLLECTIONS.warEvents).doc(req.params.eventId);
  const eventDoc = await eventRef.get();
  if (!eventDoc.exists || eventDoc.data()?.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  const eventData = eventDoc.data() as {
    eventType?: "node_war" | "siege_war" | "custom";
    timezone?: string;
  };
  const timezone = typeof eventData.timezone === "string" ? eventData.timezone : "America/Los_Angeles";
  const allowedServers =
    eventData.eventType === "custom"
      ? new Set<string>(BDO_ADHOC_SERVERS)
      : new Set<string>(BDO_PRIMARY_SERVERS);

  if (body.meetupServer && !allowedServers.has(body.meetupServer)) {
    res.status(400).json({
      error:
        eventData.eventType === "custom"
          ? "Meetup server is not in the allowed BDO server list."
          : "Node war and siege meetup servers must use a #1 BDO server."
    });
    return;
  }

  const times = buildEventTimes({
    dateIso: body.dateIso,
    timezone,
    prepTimeLocal: body.prepTimeLocal,
    startTimeLocal: body.startTimeLocal,
    durationMinutes: body.durationMinutes
  });

  if (times.prepAtUtc >= times.startAtUtc) {
    res.status(400).json({ error: "Prep time must be before start time." });
    return;
  }

  await eventRef.update({
    ...times,
    durationMinutes: body.durationMinutes,
    updatedAtUtc: nowUtc(),
    meetupServer: body.meetupServer ? body.meetupServer : FieldValue.delete()
  });
  res.json({ data: { ok: true } });
});

app.post("/guilds/:guildId/events/:eventId/attendance", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  const allowed = await requireGuildRole(req, res, "member");
  if (!allowed) return;
  const body = attendanceSchema.parse(req.body);
  const eventDoc = await db.collection(COLLECTIONS.warEvents).doc(req.params.eventId).get();
  if (!eventDoc.exists) {
    res.status(404).json({ error: "Event not found" });
    return;
  }
  const eventData = eventDoc.data() as { guildId?: string; status?: string };
  if (eventData.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Event not found" });
    return;
  }
  if (eventData.status === "cancelled") {
    res.status(400).json({ error: "Event not active" });
    return;
  }
  let validatedCharacterName: string | undefined;
  if (body.status !== "not_attending") {
    if (!body.characterName) {
      res.status(400).json({ error: "Character selection is required for this RSVP." });
      return;
    }
    const user = await getUserById(authed.userId);
    const character = (user.characters ?? []).find(
      (candidate) => candidate.name.toLowerCase() === body.characterName?.trim().toLowerCase()
    );
    if (!character) {
      res.status(400).json({ error: "Selected character is not part of your profile settings." });
      return;
    }
    validatedCharacterName = character.name;
  }
  const existingByEvent = await db
    .collection(COLLECTIONS.warAttendance)
    .where("eventId", "==", req.params.eventId)
    .get();
  const existingDoc = existingByEvent.docs.find((doc) => doc.data().userId === authed.userId);
  const payload: {
    guildId: string;
    eventId: string;
    userId: string;
    status: "attending" | "tentative" | "not_attending";
    updatedAtUtc: string;
    actualAttended?: boolean;
  } = {
    guildId: req.params.guildId,
    eventId: req.params.eventId,
    userId: authed.userId,
    status: body.status,
    updatedAtUtc: nowUtc(),
    ...(validatedCharacterName ? { characterName: validatedCharacterName } : {})
  };
  if (typeof body.actualAttended === "boolean") {
    payload.actualAttended = body.actualAttended;
  }
  if (!existingDoc) {
    const ref = db.collection(COLLECTIONS.warAttendance).doc();
    await ref.set({ id: ref.id, ...payload });
  } else {
    await existingDoc.ref.update(payload);
  }
  res.json({ data: { ok: true } });
});

app.get("/guilds/:guildId/events/:eventId/attendance/me", requireAuth, async (req, res) => {
  const authed = req as AuthedRequest;
  const allowed = await requireGuildRole(req, res, "member");
  if (!allowed) return;
  const eventDoc = await db.collection(COLLECTIONS.warEvents).doc(req.params.eventId).get();
  if (!eventDoc.exists || eventDoc.data()?.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Event not found" });
    return;
  }
  const existingByEvent = await db
    .collection(COLLECTIONS.warAttendance)
    .where("eventId", "==", req.params.eventId)
    .get();
  const existingDoc = existingByEvent.docs.find((doc) => doc.data().userId === authed.userId);
  res.json({ data: existingDoc ? existingDoc.data() : null });
});

app.get("/guilds/:guildId/events/:eventId/attendance", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "master");
  if (!allowed) return;
  const eventDoc = await db.collection(COLLECTIONS.warEvents).doc(req.params.eventId).get();
  if (!eventDoc.exists || eventDoc.data()?.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Event not found" });
    return;
  }
  const snapshot = await db
    .collection(COLLECTIONS.warAttendance)
    .where("eventId", "==", req.params.eventId)
    .get();
  const rows = snapshot.docs
    .filter((doc) => doc.data().guildId === req.params.guildId)
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        userId: data.userId as string,
        status: data.status,
        updatedAtUtc: data.updatedAtUtc,
        characterName: typeof data.characterName === "string" ? data.characterName : undefined
      };
    });
  const uniqueUserIds = [...new Set(rows.map((row) => row.userId))];
  const userByIdEntries = await Promise.all(
    uniqueUserIds.map(async (userId) => {
      const user = await getUserById(userId);
      return [userId, user] as const;
    })
  );
  const userById = new Map(userByIdEntries);
  res.json({
    data: rows.map((row) => {
      const user = userById.get(row.userId);
      return {
        ...row,
        displayName: user?.displayName ?? row.userId,
        familyName: user?.familyName ?? "",
        characters: user?.characters ?? []
      };
    })
  });
});

app.post("/guilds/:guildId/events/:eventId/cancel", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "officer");
  if (!allowed) return;
  const authed = req as AuthedRequest;
  const body = z
    .object({
      reason: z.preprocess(
        (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
        z.string().max(500).optional()
      )
    })
    .parse(req.body);
  const eventRef = db.collection(COLLECTIONS.warEvents).doc(req.params.eventId);
  const eventDoc = await eventRef.get();
  if (!eventDoc.exists || eventDoc.data()?.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Event not found" });
    return;
  }
  const eventData = eventDoc.data() as { status?: "scheduled" | "cancelled" };
  if (eventData.status === "cancelled") {
    res.status(400).json({ error: "Event is already cancelled." });
    return;
  }

  await eventRef.update({
    status: "cancelled",
    cancelledAtUtc: nowUtc(),
    cancelledByUserId: authed.userId,
    cancellationReason: body.reason ?? null,
    updatedAtUtc: nowUtc()
  });

  const attendance = await db
    .collection(COLLECTIONS.warAttendance)
    .where("eventId", "==", req.params.eventId)
    .get();
  const batch = db.batch();
  attendance.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();

  res.json({ data: { ok: true, deletedAttendance: attendance.size } });
});

app.post("/guilds/:guildId/events/:eventId/uncancel", requireAuth, async (req, res) => {
  const allowed = await requireGuildRole(req, res, "master");
  if (!allowed) return;
  const eventRef = db.collection(COLLECTIONS.warEvents).doc(req.params.eventId);
  const eventDoc = await eventRef.get();
  if (!eventDoc.exists || eventDoc.data()?.guildId !== req.params.guildId) {
    res.status(404).json({ error: "Event not found" });
    return;
  }
  const eventData = eventDoc.data() as { status?: "scheduled" | "cancelled" };
  if (eventData.status !== "cancelled") {
    res.status(400).json({ error: "Only cancelled events can be uncancelled." });
    return;
  }

  await eventRef.update({
    status: "scheduled",
    cancelledAtUtc: null,
    cancelledByUserId: null,
    cancellationReason: null,
    updatedAtUtc: nowUtc()
  });

  res.json({ data: { ok: true } });
});

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  void next;
  console.error(err);
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: "Validation error", issues: err.flatten() });
    return;
  }
  res.status(500).json({ error: "Internal server error" });
});

export { app };
