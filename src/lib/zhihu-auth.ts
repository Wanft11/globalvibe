import crypto from "crypto";
import type { NextRequest } from "next/server";

export interface ZhihuUserSession {
  uid: string;
  name: string;
  avatar: string;
  loggedInAt: number;
}

const COOKIE_NAME = "gv_zhihu_session";

function getEncryptionKey(): Buffer {
  const secret = process.env.ZHIHU_SESSION_SECRET || process.env.ZHIHU_ACCESS_SECRET || "fallback-dev-secret-change-me";
  if (process.env.NODE_ENV === "production" && secret === "fallback-dev-secret-change-me") throw new Error("Configure ZHIHU_SESSION_SECRET");
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptSession(payload: ZhihuUserSession): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString("base64url");
}

export function decryptSession(token: string): ZhihuUserSession | null {
  try {
    const raw = Buffer.from(token, "base64url");
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const authTag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const session = JSON.parse(decrypted) as ZhihuUserSession;
    if (!session.uid || typeof session.name !== 'string' || typeof session.avatar !== 'string' ||
        !Number.isFinite(session.loggedInAt) || session.loggedInAt > Date.now() || Date.now() - session.loggedInAt > 7 * 86400_000) return null;
    return session;
  } catch {
    return null;
  }
}

export function getZhihuSessionFromRequest(req: NextRequest): ZhihuUserSession | null {
  const cookie = req.cookies.get(COOKIE_NAME)?.value;
  if (!cookie) return null;
  return decryptSession(cookie);
}

export const ZHIHU_SESSION_COOKIE = COOKIE_NAME;
