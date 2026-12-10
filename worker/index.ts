import { Hono } from "hono";
import { and, isNotNull, lte } from "drizzle-orm";
import { createDb } from "./db";
import { ensureSchema } from "./db/bootstrap";
import { messages } from "./db/schema";
import { isSameOriginMutation } from "./lib/auth";
import type { Env } from "./lib/config";
import { handleInboundEmail } from "./lib/email-inbound";
import authRoutes from "./routes/auth";
import messageRoutes from "./routes/messages";
import settingsRoutes from "./routes/settings";

const app = new Hono<{ Bindings: Env }>();

const CSP_HEADER =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

// Security headers + Same-origin CSRF protection for all API mutations
app.use("/api/*", async (c, next) => {
  if (!isSameOriginMutation(c.req.raw)) {
    return c.json({ error: "Cross-origin mutation rejected" }, 403);
  }
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Content-Security-Policy", CSP_HEADER);
});

app.get("/health", (c) => c.json({ status: "ok" }));

app.route("/api/auth", authRoutes);
app.route("/api/messages", messageRoutes);
app.route("/api/settings", settingsRoutes);

// Fallback to Cloudflare Workers Static Assets SPA with security headers
app.all("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Content-Security-Policy", CSP_HEADER);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
});

export default {
  fetch: app.fetch,
  async email(message: ForwardableEmailMessage, env: Env, _ctx: ExecutionContext) {
    await ensureSchema(env.DB);
    const db = createDb(env.DB);
    await handleInboundEmail(db, message);
  },
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext) {
    await ensureSchema(env.DB);
    const db = createDb(env.DB);
    const now = Date.now();
    await db
      .update(messages)
      .set({ folder: "inbox", snoozedUntil: null, isRead: false, updatedAt: now })
      .where(and(isNotNull(messages.snoozedUntil), lte(messages.snoozedUntil, now)));
  },
};
