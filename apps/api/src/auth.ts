import type { NextFunction, Request, Response } from "express";
import { getAuth } from "firebase-admin/auth";
import { COLLECTIONS, ROLE_WEIGHT } from "./constants.js";
import { db } from "./db.js";

type GuildRole = "master" | "officer" | "member";
const VALID_GUILD_ROLES: GuildRole[] = ["master", "officer", "member"];

export interface AuthedRequest extends Request {
  userId: string;
  email: string;
}

function isGuildRole(value: unknown): value is GuildRole {
  return typeof value === "string" && VALID_GUILD_ROLES.includes(value as GuildRole);
}

export interface ApprovedGuildMembership {
  refId: string;
  guildId: string;
  userId: string;
  role: GuildRole;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing bearer token" });
    return;
  }

  const idToken = authHeader.slice("Bearer ".length);
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    (req as AuthedRequest).userId = decoded.uid;
    (req as AuthedRequest).email = decoded.email ?? "";
    next();
  } catch {
    res.status(401).json({ error: "Invalid auth token" });
  }
}

export async function requireGuildRole(
  req: Request,
  res: Response,
  minRole: GuildRole
): Promise<boolean> {
  const membership = await getApprovedGuildMembership(req);
  if (!membership) {
    res.status(403).json({ error: "Not a guild member" });
    return false;
  }
  if (ROLE_WEIGHT[membership.role] < ROLE_WEIGHT[minRole]) {
    res.status(403).json({ error: "Insufficient role" });
    return false;
  }
  return true;
}

export async function getApprovedGuildMembership(req: Request): Promise<ApprovedGuildMembership | null> {
  const userId = (req as AuthedRequest).userId;
  const guildId = req.params.guildId;
  if (!guildId) return null;

  const snapshot = await db
    .collection(COLLECTIONS.guildMembers)
    .where("guildId", "==", guildId)
    .where("userId", "==", userId)
    .where("status", "==", "approved")
    .limit(1)
    .get();
  if (snapshot.empty) return null;

  const doc = snapshot.docs[0];
  const data = doc.data() as { role?: unknown; guildId?: unknown; userId?: unknown };
  if (!isGuildRole(data.role) || typeof data.guildId !== "string" || typeof data.userId !== "string") {
    return null;
  }

  return {
    refId: doc.id,
    guildId: data.guildId,
    userId: data.userId,
    role: data.role
  };
}
