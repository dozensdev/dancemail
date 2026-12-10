import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppDatabase } from "../db";
import { rateLimits, sessions, users } from "../db/schema";
import { generateId, generateToken, sha256Hex } from "./crypto";

export const SESSION_COOKIE_NAME = "pb_session";
export const ACCOUNTS_COOKIE_NAME = "pb_accounts";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
}

function readAccountSessionIds(c: Context): string[] {
  const raw = getCookie(c, ACCOUNTS_COOKIE_NAME);
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
    .slice(0, 10);
}

function writeAccountSessionIds(c: Context, ids: string[]) {
  const isHttps = new URL(c.req.url).protocol === "https:";
  const unique = Array.from(new Set(ids)).slice(0, 10);
  if (unique.length === 0) {
    deleteCookie(c, ACCOUNTS_COOKIE_NAME, { path: "/" });
    return;
  }
  setCookie(c, ACCOUNTS_COOKIE_NAME, unique.join(","), {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function createSession(
  c: Context,
  db: AppDatabase,
  userId: string
): Promise<string> {
  const sessionId = generateId();
  const rawToken = generateToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  await db.insert(sessions).values({
    id: sessionId,
    userId,
    tokenHash,
    expiresAt,
    createdAt: now,
    userAgent: c.req.header("user-agent")?.slice(0, 255) ?? null,
  });

  const isHttps = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });

  const existing = readAccountSessionIds(c);
  writeAccountSessionIds(c, [...existing, sessionId]);

  return rawToken;
}

export async function listLoggedInAccounts(
  c: Context,
  db: AppDatabase
): Promise<(AuthUser & { active: boolean })[]> {
  const activeToken = getCookie(c, SESSION_COOKIE_NAME);
  const activeHash = activeToken ? await sha256Hex(activeToken) : "";
  const sessionIds = readAccountSessionIds(c);
  if (sessionIds.length === 0 && !activeHash) return [];

  const now = Date.now();
  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      tokenHash: sessions.tokenHash,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        sessionIds.length > 0
          ? inArray(sessions.id, sessionIds)
          : eq(sessions.tokenHash, activeHash),
        gt(sessions.expiresAt, now)
      )
    );

  const seenUsers = new Set<string>();
  const result: (AuthUser & { active: boolean })[] = [];
  for (const r of rows) {
    if (seenUsers.has(r.userId)) continue;
    seenUsers.add(r.userId);
    result.push({
      id: r.userId,
      email: r.email,
      name: r.name,
      role: r.role,
      active: r.tokenHash === activeHash,
    });
  }
  return result;
}

export async function switchAccountSession(
  c: Context,
  db: AppDatabase,
  targetUserId: string
): Promise<boolean> {
  const sessionIds = readAccountSessionIds(c);
  if (sessionIds.length === 0) return false;

  const now = Date.now();
  const [match] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.userId, targetUserId),
        inArray(sessions.id, sessionIds),
        gt(sessions.expiresAt, now)
      )
    )
    .limit(1);

  if (!match) return false;

  // Rotate token on switch so pb_accounts never stores raw session tokens
  const newToken = generateToken(32);
  const newHash = await sha256Hex(newToken);
  await db
    .update(sessions)
    .set({ tokenHash: newHash, expiresAt: now + SESSION_TTL_MS })
    .where(eq(sessions.id, match.id));

  const isHttps = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE_NAME, newToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return true;
}

export async function getSessionUser(
  c: Context,
  db: AppDatabase
): Promise<AuthUser | null> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const now = Date.now();

  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  if (!rows[0]) return null;

  return {
    id: rows[0].userId,
    email: rows[0].email,
    name: rows[0].name,
    role: rows[0].role,
  };
}

export async function destroySession(c: Context, db: AppDatabase): Promise<void> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    const [row] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    if (row) {
      const remaining = readAccountSessionIds(c).filter((id) => id !== row.id);
      writeAccountSessionIds(c, remaining);
    }
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
}

export async function checkRateLimit(
  db: AppDatabase,
  key: string,
  maxAttempts = 15,
  windowMs = 60_000
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const nextResetAt = now + windowMs;

  // Opportunistic cleanup of expired keys
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now)).catch(() => {});

  // Atomic upsert+increment avoids concurrent read-then-write race conditions.
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt: nextResetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN ${nextResetAt} ELSE ${rateLimits.resetAt} END`,
      },
    })
    .returning({ count: rateLimits.count, resetAt: rateLimits.resetAt });

  if (!row) return { allowed: true, retryAfterSec: 0 };

  if (row.count > maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((row.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function isSameOriginMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  const origin = req.headers.get("origin");
  if (!origin) {
    const fetchSite = req.headers.get("sec-fetch-site");
    if (fetchSite === "same-origin") return true;
    // Reject cookie-authenticated browser mutations that lack both Origin and same-origin Sec-Fetch-Site
    if (req.headers.get("cookie")) return false;
    return fetchSite === "none" || !fetchSite;
  }

  try {
    const reqUrl = new URL(req.url);
    const originUrl = new URL(origin);
    return reqUrl.origin === originUrl.origin;
  } catch {
    return false;
  }
}
