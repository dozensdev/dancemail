import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../db";
import {
  domains,
  labels,
  mailboxes,
  providerSettings,
  routingRules,
} from "../db/schema";
import { checkRateLimit, getSessionUser, type AuthUser } from "../lib/auth";
import { APP_VERSION, getOrCreateAppSecret, type Env } from "../lib/config";
import { encryptSecret, generateId } from "../lib/crypto";
import { assertSafePublicHttpsUrl } from "../lib/security";

type AppContext = {
  Bindings: Env;
  Variables: { user: AuthUser };
};

const settingsRoutes = new Hono<AppContext>();

settingsRoutes.use("*", async (c, next) => {
  const db = createDb(c.env.DB);
  const user = await getSessionUser(c, db);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  c.set("user", user);
  await next();
});

settingsRoutes.get("/bootstrap", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");

  const isAdmin = user.role === "admin";
  const [userMailboxes, userLabels, allDomains, allRules, providerRows] =
    await Promise.all([
      db.select().from(mailboxes).where(eq(mailboxes.userId, user.id)),
      db.select().from(labels).where(eq(labels.userId, user.id)),
      isAdmin ? db.select().from(domains) : Promise.resolve([]),
      isAdmin ? db.select().from(routingRules) : Promise.resolve([]),
      db
        .select({
          id: providerSettings.id,
          provider: providerSettings.provider,
          webhookUrl: providerSettings.webhookUrl,
          isActive: providerSettings.isActive,
          hasApiKey: providerSettings.apiKeyEncrypted,
          updatedAt: providerSettings.updatedAt,
        })
        .from(providerSettings)
        .where(eq(providerSettings.userId, user.id))
        .limit(1),
    ]);
  const [provider] = providerRows;

  return c.json({
    mailboxes: userMailboxes,
    labels: userLabels,
    domains: allDomains,
    routingRules: allRules,
    hasAppSecret: Boolean(
      c.env.APP_SECRET?.trim() && c.env.APP_SECRET.trim().length >= 16
    ),
    provider: provider
      ? {
          id: provider.id,
          provider: provider.provider,
          webhookUrl: provider.webhookUrl,
          isActive: provider.isActive,
          hasApiKey: Boolean(provider.hasApiKey),
          updatedAt: provider.updatedAt,
        }
      : null,
  });
});

const mailboxSchema = z.object({
  address: z.string().email().max(160),
  displayName: z.string().min(1).max(80),
  signature: z.string().max(2000).optional(),
});

settingsRoutes.post("/mailboxes", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") {
    return c.json({ error: "Admin access required to create mailboxes" }, 403);
  }
  const db = createDb(c.env.DB);
  const body = await c.req.json().catch(() => null);
  const parsed = mailboxSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid mailbox" }, 400);

  const address = parsed.data.address.trim().toLowerCase();
  const [existing] = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(eq(mailboxes.address, address))
    .limit(1);
  if (existing) {
    return c.json({ error: "Mailbox address already exists" }, 409);
  }
  const domainName = address.split("@")[1];
  const now = Date.now();

  await db
    .insert(domains)
    .values({ id: generateId(), domain: domainName, verified: false, createdAt: now })
    .onConflictDoNothing();

  const [domainRow] = await db
    .select()
    .from(domains)
    .where(eq(domains.domain, domainName))
    .limit(1);

  const id = generateId();
  await db.insert(mailboxes).values({
    id,
    userId: user.id,
    domainId: domainRow?.id ?? null,
    address,
    displayName: parsed.data.displayName.trim(),
    signature: parsed.data.signature ?? "",
    isDefault: false,
    createdAt: now,
  });

  return c.json({ ok: true, id });
});

settingsRoutes.delete("/mailboxes/:id", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const id = c.req.param("id");
  const [existing] = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(and(eq(mailboxes.id, id), eq(mailboxes.userId, user.id)))
    .limit(1);
  if (!existing) return c.json({ error: "Mailbox not found" }, 404);

  await db
    .delete(mailboxes)
    .where(and(eq(mailboxes.id, id), eq(mailboxes.userId, user.id)));
  return c.json({ ok: true });
});

const mailboxUpdateSchema = z.object({
  displayName: z.string().min(1).max(80).optional(),
  signature: z.string().max(2000).optional(),
});

settingsRoutes.patch("/mailboxes/:id", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const id = c.req.param("id");
  const [existing] = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(and(eq(mailboxes.id, id), eq(mailboxes.userId, user.id)))
    .limit(1);
  if (!existing) return c.json({ error: "Mailbox not found" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = mailboxUpdateSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid mailbox update" }, 400);

  const updates: Partial<typeof mailboxes.$inferInsert> = {};
  if (parsed.data.displayName !== undefined) {
    updates.displayName = parsed.data.displayName.trim();
  }
  if (parsed.data.signature !== undefined) {
    updates.signature = parsed.data.signature;
  }

  await db
    .update(mailboxes)
    .set(updates)
    .where(and(eq(mailboxes.id, id), eq(mailboxes.userId, user.id)));

  return c.json({ ok: true });
});

const routingRuleSchema = z.object({
  domainId: z.string().min(1),
  matchType: z.enum(["exact", "prefix", "catch_all"]),
  matchValue: z.string().max(160),
  action: z.enum(["store", "forward", "reject"]),
  targetMailboxId: z.string().nullable().optional(),
  forwardTo: z.string().email().nullable().optional(),
  rejectReason: z.string().max(255).nullable().optional(),
});

settingsRoutes.post("/routing-rules", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") return c.json({ error: "Admin access required" }, 403);
  const db = createDb(c.env.DB);
  const body = await c.req.json().catch(() => null);
  const parsed = routingRuleSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid routing rule" }, 400);

  const id = generateId();
  await db.insert(routingRules).values({
    id,
    domainId: parsed.data.domainId,
    matchType: parsed.data.matchType,
    matchValue: parsed.data.matchValue.trim().toLowerCase() || "*",
    action: parsed.data.action,
    targetMailboxId: parsed.data.targetMailboxId ?? null,
    forwardTo: parsed.data.forwardTo ?? null,
    rejectReason: parsed.data.rejectReason ?? null,
    enabled: true,
    createdAt: Date.now(),
  });

  return c.json({ ok: true, id });
});

settingsRoutes.delete("/routing-rules/:id", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") return c.json({ error: "Admin access required" }, 403);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  await db.delete(routingRules).where(eq(routingRules.id, id));
  return c.json({ ok: true });
});

const labelSchema = z.object({
  name: z.string().min(1).max(40),
  color: z.enum(["blue", "teal", "orange", "green", "pink", "purple", "red", "slate"]),
});

settingsRoutes.post("/labels", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = labelSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid label" }, 400);

  const id = generateId();
  await db.insert(labels).values({
    id,
    userId: user.id,
    name: parsed.data.name.trim(),
    color: parsed.data.color,
    createdAt: Date.now(),
  });
  return c.json({ ok: true, id });
});

settingsRoutes.delete("/labels/:id", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const id = c.req.param("id");
  await db
    .delete(labels)
    .where(and(eq(labels.id, id), eq(labels.userId, user.id)));
  return c.json({ ok: true });
});

const providerSchema = z.object({
  provider: z.enum(["resend", "brevo", "webhook", "console"]),
  apiKey: z.string().max(512).optional(),
  webhookUrl: z.string().max(512).optional(),
  isActive: z.boolean().default(true),
});

settingsRoutes.put("/provider", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const rl = await checkRateLimit(db, `provider:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return c.json({ error: `Too many requests. Retry in ${rl.retryAfterSec}s.` }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = providerSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid provider settings" }, 400);

  if (parsed.data.provider === "webhook" && user.role !== "admin") {
    return c.json({ error: "Admin access required for webhook provider" }, 403);
  }

  if (parsed.data.webhookUrl?.trim()) {
    try {
      await assertSafePublicHttpsUrl(parsed.data.webhookUrl.trim());
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Invalid webhook URL" },
        400
      );
    }
  }

  const [existing] = await db
    .select()
    .from(providerSettings)
    .where(eq(providerSettings.userId, user.id))
    .limit(1);

  let apiKeyEncrypted = existing?.apiKeyEncrypted ?? "";
  if (parsed.data.apiKey?.trim()) {
    try {
      apiKeyEncrypted = await encryptSecret(
        parsed.data.apiKey.trim(),
        await getOrCreateAppSecret(c.env)
      );
    } catch (err) {
      console.error("Provider secret encryption error:", err);
      return c.json({ error: "Server encryption secret (APP_SECRET) is not configured" }, 400);
    }
  }

  const now = Date.now();
  if (existing) {
    await db
      .update(providerSettings)
      .set({
        provider: parsed.data.provider,
        apiKeyEncrypted,
        webhookUrl: parsed.data.webhookUrl?.trim() ?? existing.webhookUrl,
        isActive: parsed.data.isActive,
        updatedAt: now,
      })
      .where(eq(providerSettings.id, existing.id));
  } else {
    await db.insert(providerSettings).values({
      id: generateId(),
      userId: user.id,
      provider: parsed.data.provider,
      apiKeyEncrypted,
      webhookUrl: parsed.data.webhookUrl?.trim() ?? "",
      isActive: parsed.data.isActive,
      updatedAt: now,
    });
  }

  return c.json({ ok: true });
});

const domainSchema = z.object({
  domain: z.string().min(3).max(160),
});

settingsRoutes.post("/domains", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") return c.json({ error: "Admin access required" }, 403);
  const db = createDb(c.env.DB);
  const body = await c.req.json().catch(() => null);
  const parsed = domainSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid domain" }, 400);

  const domain = parsed.data.domain.trim().toLowerCase();
  const id = generateId();
  await db
    .insert(domains)
    .values({ id, domain, verified: false, createdAt: Date.now() })
    .onConflictDoNothing();

  return c.json({ ok: true, id });
});

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) > (pb[i] ?? 0)) return 1;
    if ((pa[i] ?? 0) < (pb[i] ?? 0)) return -1;
  }
  return 0;
}

settingsRoutes.get("/update-status", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") return c.json({ error: "Admin access required" }, 403);

  const repo = c.env.GITHUB_UPDATE_REPO?.trim() || "dozensdev/dancemail";
  const ref = c.env.GITHUB_UPDATE_REF?.trim() || "main";
  const token = c.env.GITHUB_UPDATE_TOKEN?.trim();

  let latestVersion = APP_VERSION;
  let releaseUrl = `https://github.com/${repo}`;

  try {
    const headers: Record<string, string> = {
      "User-Agent": "dancemail-updater",
      Accept: "application/vnd.github+json",
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const relRes = await fetch(
      `https://api.github.com/repos/${repo}/releases/latest`,
      { headers }
    );
    if (relRes.ok) {
      const rel = (await relRes.json()) as { tag_name?: string; html_url?: string };
      if (rel.tag_name) latestVersion = rel.tag_name.replace(/^v/, "");
      if (rel.html_url) releaseUrl = rel.html_url;
    } else {
      const pkgRes = await fetch(
        `https://raw.githubusercontent.com/${repo}/${ref}/package.json`,
        { headers }
      );
      if (pkgRes.ok) {
        const pkg = (await pkgRes.json()) as { version?: string };
        if (pkg.version) latestVersion = pkg.version;
      }
    }
  } catch (err) {
    console.error("Update check failed:", err);
  }

  return c.json({
    currentVersion: APP_VERSION,
    latestVersion,
    updateAvailable: compareSemver(latestVersion, APP_VERSION) > 0,
    releaseUrl,
    repo,
    canTriggerUpdate: Boolean(token),
  });
});

settingsRoutes.post("/update-apply", async (c) => {
  const user = c.get("user");
  if (user.role !== "admin") return c.json({ error: "Admin access required" }, 403);

  const db = createDb(c.env.DB);
  const rl = await checkRateLimit(db, `update:${user.id}`, 5, 60_000);
  if (!rl.allowed) {
    return c.json({ error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
  }

  const token = c.env.GITHUB_UPDATE_TOKEN?.trim();
  if (!token) {
    return c.json(
      { error: "GITHUB_UPDATE_TOKEN secret is not configured on the Worker." },
      400
    );
  }

  const repo = c.env.GITHUB_UPDATE_REPO?.trim() || "dozensdev/dancemail";
  const ref = c.env.GITHUB_UPDATE_REF?.trim() || "main";

  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/deploy-update.yml/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": "dancemail-updater",
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("GitHub workflow dispatch failed:", res.status, errText);
    return c.json({ error: "Failed to trigger update workflow" }, 502);
  }

  return c.json({
    ok: true,
    message: "Update rollout triggered via GitHub Actions. Changes will go live in ~1–2 minutes.",
  });
});

export default settingsRoutes;
