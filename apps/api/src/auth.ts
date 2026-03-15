import type { NextFunction, Request, Response } from "express";
import { getAuth } from "firebase-admin/auth";
import { COLLECTIONS, ROLE_WEIGHT } from "./constants.js";
import { db } from "./db.js";

type GuildRole = "master" | "officer" | "member";

export interface AuthedRequest extends Request {
  userId: string;
  email: string;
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
  const userId = (req as AuthedRequest).userId;
  const guildId = req.params.guildId;
  if (!guildId) {
    res.status(400).json({ error: "guildId missing" });
    return false;
  }

  const snapshot = await db
    .collection(COLLECTIONS.guildMembers)
    .where("guildId", "==", guildId)
    .where("userId", "==", userId)
    .where("status", "==", "approved")
    .limit(1)
    .get();
  if (snapshot.empty) {
    res.status(403).json({ error: "Not a guild member" });
    return false;
  }

  const data = snapshot.docs[0].data() as { role: GuildRole };
  if (ROLE_WEIGHT[data.role] < ROLE_WEIGHT[minRole]) {
    res.status(403).json({ error: "Insufficient role" });
    return false;
  }
  return true;
}
