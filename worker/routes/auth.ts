import { Hono } from "hono";
import { and, count, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../db";
import { ensureSchema } from "../db/bootstrap";
import { domains, labels, mailboxes, messages, sessions, users } from "../db/schema";
import {
  checkRateLimit,
  createSession,
  destroySession,
  getSessionUser,
  listLoggedInAccounts,
  SESSION_COOKIE_NAME,
  switchAccountSession,
} from "../lib/auth";
import { getCookie } from "hono/cookie";
import { getAppName, type Env } from "../lib/config";
import { generateId, hashPassword, sha256Hex, verifyPassword } from "../lib/crypto";

const authRoutes = new Hono<{ Bindings: Env }>();

const setupSchema = z.object({
  name: z.string().min(1).max(80),
  email: z.string().email().max(160),
  password: z.string().min(10).max(128),
  mailboxAddress: z.string().email().max(160).optional(),
});

const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

authRoutes.get("/status", async (c) => {
  await ensureSchema(c.env.DB);
  const db = createDb(c.env.DB);
  const [[{ totalUsers }], user] = await Promise.all([
    db.select({ totalUsers: count() }).from(users),
    getSessionUser(c, db),
  ]);
  return c.json({
    appName: getAppName(c.env),
    needsSetup: totalUsers === 0,
    user,
  });
});

authRoutes.post("/setup", async (c) => {
  const db = createDb(c.env.DB);
  const ip = c.req.header("cf-connecting-ip") || "local";
  const rl = await checkRateLimit(db, `setup:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return c.json({ error: `Too many requests. Retry in ${rl.retryAfterSec}s.` }, 429);
  }
  const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
  if (totalUsers > 0) {
    return c.json({ error: "Setup has already been completed" }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = setupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid setup data", details: parsed.error.flatten() }, 400);
  }

  const now = Date.now();
  const userId = generateId();
  const loginEmail = parsed.data.email.trim().toLowerCase();
  const mailboxAddress = (parsed.data.mailboxAddress || loginEmail).trim().toLowerCase();
  const domainName = mailboxAddress.split("@")[1] || "example.com";

  const passwordHash = await hashPassword(parsed.data.password);

  await db.insert(users).values({
    id: userId,
    email: loginEmail,
    name: parsed.data.name.trim(),
    passwordHash,
    role: "admin",
    createdAt: now,
  });

  const domainId = generateId();
  await db
    .insert(domains)
    .values({
      id: domainId,
      domain: domainName,
      verified: false,
      createdAt: now,
    })
    .onConflictDoNothing();

  const [domainRow] = await db
    .select()
    .from(domains)
    .where(eq(domains.domain, domainName))
    .limit(1);

  const mailboxId = generateId();
  await db.insert(mailboxes).values({
    id: mailboxId,
    userId,
    domainId: domainRow?.id ?? null,
    address: mailboxAddress,
    displayName: parsed.data.name.trim(),
    signature: "",
    isDefault: true,
    createdAt: now,
  });

  const defaultLabels = [
    { name: "Work", color: "slate" },
    { name: "Personal", color: "green" },
    { name: "Updates", color: "teal" },
    { name: "Social", color: "blue" },
    { name: "Promotions", color: "pink" },
  ];

  await db.insert(labels).values(
    defaultLabels.map((l) => ({
      id: generateId(),
      userId,
      name: l.name,
      color: l.color,
      createdAt: now,
    }))
  );

  // Welcome message in inbox
  await db.insert(messages).values({
    id: generateId(),
    mailboxId,
    threadId: generateId(),
    messageIdHeader: `welcome-${generateId()}@${domainName}`,
    folder: "inbox",
    direction: "inbound",
    fromAddress: `system@${domainName}`,
    fromName: `${getAppName(c.env)} Setup`,
    replyTo: null,
    toAddresses: JSON.stringify([{ address: mailboxAddress, name: parsed.data.name.trim() }]),
    ccAddresses: "[]",
    bccAddresses: "[]",
    subject: `Welcome to ${getAppName(c.env)}`,
    snippet:
      "Your self-hosted inbox is running on Cloudflare Workers and D1 — zero R2 required. Connect Cloudflare Email Routing and an outbound provider in Settings.",
    textBody: `Welcome to ${getAppName(c.env)}!\n\nYour self-hosted mailbox (${mailboxAddress}) is running on Cloudflare Workers + D1 with zero R2 storage fees.\n\nNext steps:\n1. Open Settings -> Domains to point Cloudflare Email Routing to this Worker.\n2. Open Settings -> Outbound Provider to add a free Resend or Brevo API key for sending.\n\nEverything is stored securely in your own Cloudflare D1 database.`,
    htmlBody: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6;"><p><strong>Welcome to ${getAppName(c.env)}!</strong></p><p>Your self-hosted mailbox (<code>${mailboxAddress}</code>) is running on Cloudflare Workers + D1 with zero R2 storage fees.</p><p><strong>Next steps:</strong></p><ol><li>Open <strong>Settings → Domains</strong> to point Cloudflare Email Routing to this Worker.</li><li>Open <strong>Settings → Outbound Provider</strong> to add a free Resend or Brevo API key for sending.</li></ol><p>Everything is stored securely in your own Cloudflare D1 database.</p></div>`,
    isRead: false,
    isStarred: true,
    isMuted: false,
    hasAttachments: false,
    sizeBytes: 512,
    rawHeaders: "{}",
    createdAt: now,
    updatedAt: now,
  });

  await createSession(c, db, userId);

  return c.json({
    ok: true,
    user: { id: userId, email: loginEmail, name: parsed.data.name.trim(), role: "admin" },
  });
});

authRoutes.post("/login", async (c) => {
  const db = createDb(c.env.DB);
  const ip = c.req.header("cf-connecting-ip") || "local";
  const rl = await checkRateLimit(db, `login:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return c.json(
      { error: `Too many login attempts. Retry in ${rl.retryAfterSec}s.` },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid credentials" }, 400);
  }

  const email = parsed.data.email.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) {
    return c.json({ error: "Invalid email or password" }, 401);
  }

  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) {
    return c.json({ error: "Invalid email or password" }, 401);
  }

  await createSession(c, db, user.id);

  return c.json({
    ok: true,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
});

authRoutes.post("/logout", async (c) => {
  const db = createDb(c.env.DB);
  await destroySession(c, db);
  return c.json({ ok: true });
});

authRoutes.get("/accounts", async (c) => {
  const db = createDb(c.env.DB);
  const accounts = await listLoggedInAccounts(c, db);
  return c.json({ accounts });
});

authRoutes.post("/switch", async (c) => {
  const db = createDb(c.env.DB);
  const body = await c.req.json().catch(() => null);
  const userId = typeof body?.userId === "string" ? body.userId : "";
  if (!userId) return c.json({ error: "Missing userId" }, 400);

  const switched = await switchAccountSession(c, db, userId);
  if (!switched) return c.json({ error: "Account session not found" }, 401);
  return c.json({ ok: true });
});

authRoutes.post("/create-user", async (c) => {
  const db = createDb(c.env.DB);
  const current = await getSessionUser(c, db);
  if (!current || current.role !== "admin") {
    return c.json({ error: "Admin access required" }, 403);
  }
  const rl = await checkRateLimit(db, `create-user:${current.id}`, 10, 60_000);
  if (!rl.allowed) {
    return c.json({ error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = setupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid user data (password min 10 chars)" }, 400);
  }

  const email = parsed.data.email.trim().toLowerCase();
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    return c.json({ error: "User with this email already exists" }, 409);
  }

  const mailboxAddress = (parsed.data.mailboxAddress || email).trim().toLowerCase();
  const [existingMailbox] = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(eq(mailboxes.address, mailboxAddress))
    .limit(1);
  if (existingMailbox) {
    return c.json({ error: "Mailbox address already exists" }, 409);
  }

  const now = Date.now();
  const userId = generateId();
  const domainName = mailboxAddress.split("@")[1] || "example.com";
  const passwordHash = await hashPassword(parsed.data.password);

  await db
    .insert(domains)
    .values({ id: generateId(), domain: domainName, verified: false, createdAt: now })
    .onConflictDoNothing();

  const [domainRow] = await db
    .select()
    .from(domains)
    .where(eq(domains.domain, domainName))
    .limit(1);

  await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'user', ?)"
    ).bind(userId, email, parsed.data.name.trim(), passwordHash, now),
    c.env.DB.prepare(
      "INSERT INTO mailboxes (id, user_id, domain_id, address, display_name, signature, is_default, created_at) VALUES (?, ?, ?, ?, ?, '', 1, ?)"
    ).bind(
      generateId(),
      userId,
      domainRow?.id ?? null,
      mailboxAddress,
      parsed.data.name.trim(),
      now
    ),
  ]);

  // Keep the admin's active session intact; do not switch context to the newly created user.
  return c.json({
    ok: true,
    user: { id: userId, email, name: parsed.data.name.trim(), role: "user" },
  });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(10).max(128),
});

authRoutes.post("/change-password", async (c) => {
  const db = createDb(c.env.DB);
  const current = await getSessionUser(c, db);
  if (!current) return c.json({ error: "Unauthorized" }, 401);

  const rl = await checkRateLimit(db, `chpwd:${current.id}`, 5, 60_000);
  if (!rl.allowed) {
    return c.json({ error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "New password must be at least 10 characters" }, 400);
  }

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, current.id))
    .limit(1);
  if (!userRow) return c.json({ error: "Unauthorized" }, 401);

  const valid = await verifyPassword(parsed.data.currentPassword, userRow.passwordHash);
  if (!valid) {
    return c.json({ error: "Current password is incorrect" }, 401);
  }

  const nextHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(users)
    .set({ passwordHash: nextHash })
    .where(eq(users.id, current.id));

  // Invalidate other sessions for this user while keeping the current session active
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    const currentHash = await sha256Hex(rawToken);
    await db
      .delete(sessions)
      .where(and(eq(sessions.userId, current.id), ne(sessions.tokenHash, currentHash)));
  }

  return c.json({ ok: true });
});

export default authRoutes;
