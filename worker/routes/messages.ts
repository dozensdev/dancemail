import { Hono } from "hono";
import { and, asc, desc, eq, inArray, isNotNull, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import { createDb } from "../db";
import {
  attachmentChunks,
  attachments,
  labels,
  mailboxes,
  messageLabels,
  messages,
} from "../db/schema";
import { checkRateLimit, getSessionUser, type AuthUser } from "../lib/auth";
import type { Env } from "../lib/config";
import { generateId } from "../lib/crypto";
import { OutboundClientError, sendOutboundEmail } from "../lib/email-outbound";
import { sanitizeStoredHtml } from "../lib/security";

type AppContext = {
  Bindings: Env;
  Variables: { user: AuthUser };
};

const messageRoutes = new Hono<AppContext>();

messageRoutes.use("*", async (c, next) => {
  const db = createDb(c.env.DB);
  const user = await getSessionUser(c, db);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  c.set("user", user);
  await next();
});

async function getUserMailboxIds(db: ReturnType<typeof createDb>, userId: string) {
  const rows = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(eq(mailboxes.userId, userId));
  return rows.map((r) => r.id);
}

messageRoutes.get("/counts", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  if (mIds.length === 0) {
    return c.json({ folders: {}, unreadInbox: 0, starred: 0, labels: {} });
  }

  const rows = await db
    .select({
      folder: messages.folder,
      isRead: messages.isRead,
      isStarred: messages.isStarred,
      count: sql<number>`count(*)`,
    })
    .from(messages)
    .where(inArray(messages.mailboxId, mIds))
    .groupBy(messages.folder, messages.isRead, messages.isStarred);

  const folders: Record<string, number> = {
    inbox: 0,
    sent: 0,
    drafts: 0,
    archive: 0,
    spam: 0,
    trash: 0,
  };
  let unreadInbox = 0;
  let starred = 0;

  for (const r of rows) {
    folders[r.folder] = (folders[r.folder] ?? 0) + Number(r.count);
    if (r.folder === "inbox" && !r.isRead) {
      unreadInbox += Number(r.count);
    }
    if (r.isStarred && r.folder !== "trash" && r.folder !== "spam") {
      starred += Number(r.count);
    }
  }

  const [{ snoozedCount }] = await db
    .select({ snoozedCount: sql<number>`count(*)` })
    .from(messages)
    .where(and(inArray(messages.mailboxId, mIds), isNotNull(messages.snoozedUntil)));

  const labelRows = await db
    .select({
      labelId: messageLabels.labelId,
      count: sql<number>`count(*)`,
    })
    .from(messageLabels)
    .innerJoin(messages, eq(messageLabels.messageId, messages.id))
    .where(inArray(messages.mailboxId, mIds))
    .groupBy(messageLabels.labelId);

  const labelCounts: Record<string, number> = {};
  for (const lr of labelRows) {
    labelCounts[lr.labelId] = Number(lr.count);
  }

  return c.json({
    folders,
    unreadInbox,
    starred,
    snoozed: Number(snoozedCount || 0),
    labels: labelCounts,
  });
});

messageRoutes.get("/contacts", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  const q = (c.req.query("q") || "").trim().toLowerCase();
  if (mIds.length === 0) return c.json({ contacts: [] });

  const recent = await db
    .select({
      fromAddress: messages.fromAddress,
      fromName: messages.fromName,
      toAddresses: messages.toAddresses,
    })
    .from(messages)
    .where(inArray(messages.mailboxId, mIds))
    .orderBy(desc(messages.createdAt))
    .limit(150);

  const map = new Map<string, string>();
  for (const row of recent) {
    if (row.fromAddress && !map.has(row.fromAddress.toLowerCase())) {
      map.set(row.fromAddress.toLowerCase(), row.fromName || "");
    }
    try {
      const tos = JSON.parse(row.toAddresses || "[]") as {
        address?: string;
        name?: string;
      }[];
      for (const t of tos) {
        const addr = t.address?.trim().toLowerCase();
        if (addr && addr !== "draft@localhost" && !map.has(addr)) {
          map.set(addr, t.name || "");
        }
      }
    } catch {}
  }

  const contacts = Array.from(map.entries())
    .map(([email, name]) => ({ email, name }))
    .filter(
      (ct) =>
        !q ||
        ct.email.includes(q) ||
        ct.name.toLowerCase().includes(q)
    )
    .slice(0, 12);

  return c.json({ contacts });
});

messageRoutes.get("/", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  if (mIds.length === 0) return c.json({ messages: [] });

  const folder = c.req.query("folder") || "inbox";
  const mailboxId = c.req.query("mailboxId");
  const labelId = c.req.query("labelId");
  const unreadOnly = c.req.query("unread") === "true";
  const starredOnly = c.req.query("starred") === "true";
  const snoozedOnly = c.req.query("snoozed") === "true";
  const rawQ = c.req.query("q")?.trim() ?? "";
  const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") || 50)));
  const offset = Math.max(0, Number(c.req.query("offset") || 0));

  const scopedMailboxes =
    mailboxId && mIds.includes(mailboxId) ? [mailboxId] : mIds;

  const conditions = [inArray(messages.mailboxId, scopedMailboxes)];

  if (snoozedOnly) {
    conditions.push(isNotNull(messages.snoozedUntil));
  } else if (starredOnly) {
    conditions.push(eq(messages.isStarred, true));
  } else if (!labelId && folder !== "all") {
    conditions.push(
      eq(
        messages.folder,
        folder as "inbox" | "sent" | "drafts" | "archive" | "spam" | "trash"
      )
    );
  }

  if (unreadOnly) {
    conditions.push(eq(messages.isRead, false));
  }

  // Parse Gmail-style search operators (from:, has:attachment, is:unread, is:starred)
  if (rawQ) {
    const remaining: string[] = [];
    for (const token of rawQ.split(/\s+/)) {
      const lower = token.toLowerCase();
      if (lower.startsWith("from:") && token.length > 5) {
        conditions.push(like(messages.fromAddress, `%${token.slice(5)}%`));
      } else if (lower === "has:attachment") {
        conditions.push(eq(messages.hasAttachments, true));
      } else if (lower === "is:unread") {
        conditions.push(eq(messages.isRead, false));
      } else if (lower === "is:starred") {
        conditions.push(eq(messages.isStarred, true));
      } else {
        remaining.push(token);
      }
    }
    const textQ = remaining.join(" ").trim();
    if (textQ) {
      const pattern = `%${textQ}%`;
      conditions.push(
        or(
          like(messages.subject, pattern),
          like(messages.fromAddress, pattern),
          like(messages.fromName, pattern),
          like(messages.snippet, pattern)
        )!
      );
    }
  }

  let rows;
  if (labelId) {
    rows = await db
      .select({ message: messages })
      .from(messages)
      .innerJoin(messageLabels, eq(messages.id, messageLabels.messageId))
      .where(and(...conditions, eq(messageLabels.labelId, labelId)))
      .orderBy(desc(messages.createdAt))
      .limit(limit + 1)
      .offset(offset)
      .then((res) => res.map((r) => r.message));
  } else {
    rows = await db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.createdAt))
      .limit(limit + 1)
      .offset(offset);
  }

  const hasMore = rows.length > limit;
  if (hasMore) rows = rows.slice(0, limit);

  const msgIds = rows.map((r) => r.id);
  const labelMap: Record<string, { id: string; name: string; color: string }[]> = {};

  if (msgIds.length > 0) {
    const mlRows = await db
      .select({
        messageId: messageLabels.messageId,
        id: labels.id,
        name: labels.name,
        color: labels.color,
      })
      .from(messageLabels)
      .innerJoin(labels, eq(messageLabels.labelId, labels.id))
      .where(inArray(messageLabels.messageId, msgIds));

    for (const ml of mlRows) {
      if (!labelMap[ml.messageId]) labelMap[ml.messageId] = [];
      labelMap[ml.messageId].push({ id: ml.id, name: ml.name, color: ml.color });
    }
  }

  return c.json({
    hasMore,
    messages: rows.map((m) => ({
      id: m.id,
      mailboxId: m.mailboxId,
      threadId: m.threadId,
      folder: m.folder,
      direction: m.direction,
      fromAddress: m.fromAddress,
      fromName: m.fromName,
      toAddresses: JSON.parse(m.toAddresses || "[]"),
      subject: m.subject,
      snippet: m.snippet,
      isRead: m.isRead,
      isStarred: m.isStarred,
      isMuted: m.isMuted,
      snoozedUntil: m.snoozedUntil,
      hasAttachments: m.hasAttachments,
      createdAt: m.createdAt,
      labels: labelMap[m.id] ?? [],
    })),
  });
});

messageRoutes.get("/:id", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  const id = c.req.param("id");

  const [msg] = await db
    .select()
    .from(messages)
    .where(and(eq(messages.id, id), inArray(messages.mailboxId, mIds)))
    .limit(1);

  if (!msg) return c.json({ error: "Message not found" }, 404);

  const threadMessages = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.threadId, msg.threadId),
        inArray(messages.mailboxId, mIds)
      )
    )
    .orderBy(asc(messages.createdAt));

  const threadIds = threadMessages.map((m) => m.id);
  const atts =
    threadIds.length > 0
      ? await db
          .select()
          .from(attachments)
          .where(inArray(attachments.messageId, threadIds))
      : [];

  const mlRows =
    threadIds.length > 0
      ? await db
          .select({
            messageId: messageLabels.messageId,
            id: labels.id,
            name: labels.name,
            color: labels.color,
          })
          .from(messageLabels)
          .innerJoin(labels, eq(messageLabels.labelId, labels.id))
          .where(inArray(messageLabels.messageId, threadIds))
      : [];

  return c.json({
    message: {
      ...msg,
      toAddresses: JSON.parse(msg.toAddresses || "[]"),
      ccAddresses: JSON.parse(msg.ccAddresses || "[]"),
      bccAddresses: JSON.parse(msg.bccAddresses || "[]"),
    },
    thread: threadMessages.map((tm) => ({
      ...tm,
      toAddresses: JSON.parse(tm.toAddresses || "[]"),
      ccAddresses: JSON.parse(tm.ccAddresses || "[]"),
      bccAddresses: JSON.parse(tm.bccAddresses || "[]"),
      attachments: atts.filter((a) => a.messageId === tm.id),
      labels: mlRows
        .filter((l) => l.messageId === tm.id)
        .map((l) => ({ id: l.id, name: l.name, color: l.color })),
    })),
  });
});

messageRoutes.get("/:id/export.eml", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  const id = c.req.param("id");

  const [msg] = await db
    .select()
    .from(messages)
    .where(and(eq(messages.id, id), inArray(messages.mailboxId, mIds)))
    .limit(1);
  if (!msg) return c.json({ error: "Message not found" }, 404);

  const tos = (JSON.parse(msg.toAddresses || "[]") as { address: string }[])
    .map((t) => t.address.replace(/[\r\n]+/g, " ").trim())
    .filter(Boolean)
    .join(", ");
  const dateStr = new Date(msg.createdAt).toUTCString();
  const safeSub = msg.subject.replace(/[\r\n]+/g, " ");
  const safeFromName = (msg.fromName || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/"/g, "")
    .trim();
  const safeFromAddr = (msg.fromAddress || "").replace(/[\r\n]+/g, "").trim();
  const safeMsgId = (msg.messageIdHeader || msg.id).replace(/[\r\n]+/g, "").trim();
  const eml = [
    `From: ${safeFromName ? `"${safeFromName}" <${safeFromAddr}>` : safeFromAddr}`,
    `To: ${tos}`,
    `Subject: ${safeSub}`,
    `Date: ${dateStr}`,
    `Message-ID: <${safeMsgId}>`,
    `MIME-Version: 1.0`,
    `Content-Type: ${msg.htmlBody ? "text/html" : "text/plain"}; charset=utf-8`,
    "",
    msg.htmlBody || msg.textBody || "",
  ].join("\r\n");

  const filename = `${safeSub.replace(/[^a-z0-9_-]+/gi, "_").slice(0, 48) || "message"}.eml`;
  return new Response(eml, {
    headers: {
      "Content-Type": "message/rfc822; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
});

messageRoutes.get("/:id/attachments/:attachmentId", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  const messageId = c.req.param("id");
  const attachmentId = c.req.param("attachmentId");

  const [msg] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.id, messageId), inArray(messages.mailboxId, mIds)))
    .limit(1);

  if (!msg) return c.json({ error: "Not found" }, 404);

  const [att] = await db
    .select()
    .from(attachments)
    .where(
      and(eq(attachments.id, attachmentId), eq(attachments.messageId, messageId))
    )
    .limit(1);

  if (!att) return c.json({ error: "Attachment not found" }, 404);

  const chunks = await db
    .select()
    .from(attachmentChunks)
    .where(eq(attachmentChunks.attachmentId, att.id))
    .orderBy(asc(attachmentChunks.chunkIndex));

  const fullBase64 = chunks.map((ch) => ch.dataBase64).join("");
  const binaryStr = atob(fullBase64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const safeName = att.filename.replace(/[\r\n"\\]/g, "_");
  const rawType = (att.contentType || "application/octet-stream").toLowerCase();
  const isActiveType =
    rawType.includes("html") ||
    rawType.includes("svg") ||
    rawType.includes("javascript") ||
    rawType.includes("xml");

  return new Response(bytes, {
    headers: {
      "Content-Type": isActiveType ? "application/octet-stream" : rawType,
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
});

const patchSchema = z.object({
  isRead: z.boolean().optional(),
  isStarred: z.boolean().optional(),
  isMuted: z.boolean().optional(),
  snoozedUntil: z.number().int().nullable().optional(),
  folder: z
    .enum(["inbox", "sent", "drafts", "archive", "spam", "trash"])
    .optional(),
  addLabelId: z.string().optional(),
  removeLabelId: z.string().optional(),
});

messageRoutes.patch("/:id", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  const id = c.req.param("id");

  const body = await c.req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid update" }, 400);

  const [existing] = await db
    .select()
    .from(messages)
    .where(and(eq(messages.id, id), inArray(messages.mailboxId, mIds)))
    .limit(1);

  if (!existing) return c.json({ error: "Message not found" }, 404);

  const updates: Partial<typeof messages.$inferInsert> = {
    updatedAt: Date.now(),
  };
  if (parsed.data.isRead !== undefined) updates.isRead = parsed.data.isRead;
  if (parsed.data.isStarred !== undefined) updates.isStarred = parsed.data.isStarred;
  if (parsed.data.isMuted !== undefined) updates.isMuted = parsed.data.isMuted;
  if (parsed.data.snoozedUntil !== undefined) {
    updates.snoozedUntil = parsed.data.snoozedUntil;
    if (parsed.data.snoozedUntil !== null && parsed.data.folder === undefined) {
      updates.folder = "archive";
    }
  }
  if (parsed.data.folder !== undefined) updates.folder = parsed.data.folder;

  await db.update(messages).set(updates).where(eq(messages.id, id));

  if (parsed.data.addLabelId) {
    const [lbl] = await db
      .select()
      .from(labels)
      .where(and(eq(labels.id, parsed.data.addLabelId), eq(labels.userId, user.id)))
      .limit(1);
    if (lbl) {
      await db
        .insert(messageLabels)
        .values({ messageId: id, labelId: lbl.id })
        .onConflictDoNothing();
    }
  }

  if (parsed.data.removeLabelId) {
    await db
      .delete(messageLabels)
      .where(
        and(
          eq(messageLabels.messageId, id),
          eq(messageLabels.labelId, parsed.data.removeLabelId)
        )
      );
  }

  return c.json({ ok: true });
});

const bulkSchema = z.object({
  ids: z.array(z.string()).min(1).max(100),
  action: z.enum(["read", "unread", "archive", "trash", "spam", "delete", "inbox"]),
});

messageRoutes.post("/bulk", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const rl = await checkRateLimit(db, `bulk:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return c.json({ error: `Too many requests. Retry in ${rl.retryAfterSec}s.` }, 429);
  }
  const mIds = await getUserMailboxIds(db, user.id);

  const body = await c.req.json().catch(() => null);
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid bulk request" }, 400);

  const whereScope = and(
    inArray(messages.id, parsed.data.ids),
    inArray(messages.mailboxId, mIds)
  );

  const now = Date.now();
  switch (parsed.data.action) {
    case "read":
      await db.update(messages).set({ isRead: true, updatedAt: now }).where(whereScope);
      break;
    case "unread":
      await db.update(messages).set({ isRead: false, updatedAt: now }).where(whereScope);
      break;
    case "archive":
      await db
        .update(messages)
        .set({ folder: "archive", updatedAt: now })
        .where(whereScope);
      break;
    case "trash":
      await db
        .update(messages)
        .set({ folder: "trash", updatedAt: now })
        .where(whereScope);
      break;
    case "spam":
      await db.update(messages).set({ folder: "spam", updatedAt: now }).where(whereScope);
      break;
    case "inbox":
      await db
        .update(messages)
        .set({ folder: "inbox", updatedAt: now })
        .where(whereScope);
      break;
    case "delete":
      await db.delete(messages).where(whereScope);
      break;
  }

  return c.json({ ok: true });
});

messageRoutes.delete("/folder/:folder", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const folder = c.req.param("folder");
  if (folder !== "trash" && folder !== "spam") {
    return c.json({ error: "Only Trash or Junk can be emptied" }, 400);
  }
  const mIds = await getUserMailboxIds(db, user.id);
  if (mIds.length === 0) return c.json({ ok: true });

  await db
    .delete(messages)
    .where(and(eq(messages.folder, folder), inArray(messages.mailboxId, mIds)));
  return c.json({ ok: true });
});

messageRoutes.delete("/:id", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const mIds = await getUserMailboxIds(db, user.id);
  const id = c.req.param("id");

  const [existing] = await db
    .select()
    .from(messages)
    .where(and(eq(messages.id, id), inArray(messages.mailboxId, mIds)))
    .limit(1);

  if (!existing) return c.json({ error: "Not found" }, 404);

  if (existing.folder === "trash") {
    await db.delete(messages).where(eq(messages.id, id));
  } else {
    await db
      .update(messages)
      .set({ folder: "trash", updatedAt: Date.now() })
      .where(eq(messages.id, id));
  }

  return c.json({ ok: true });
});

const sendSchema = z.object({
  mailboxId: z.string().min(1),
  to: z.array(z.string().email()).min(1).max(50),
  cc: z.array(z.string().email()).max(50).optional(),
  bcc: z.array(z.string().email()).max(50).optional(),
  subject: z.string().max(998),
  textBody: z.string().max(500_000),
  htmlBody: z.string().max(1_000_000).optional(),
  inReplyTo: z.string().nullable().optional(),
  threadId: z.string().nullable().optional(),
  isDraft: z.boolean().optional(),
  draftId: z.string().optional(),
  attachments: z
    .array(
      z.object({
        filename: z.string().max(255),
        contentType: z.string().max(128),
        contentBase64: z.string().max(7_000_000),
        sizeBytes: z.number().int().nonnegative().max(5_000_000),
      })
    )
    .max(10)
    .optional(),
});

messageRoutes.post("/send", async (c) => {
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const rl = await checkRateLimit(db, `send:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return c.json({ error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
  }
  const body = await c.req.json().catch(() => null);
  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid email payload", details: parsed.error.flatten() }, 400);
  }

  const mIds = await getUserMailboxIds(db, user.id);
  if (!mIds.includes(parsed.data.mailboxId)) {
    return c.json({ error: "Mailbox not found or unauthorized" }, 403);
  }

  if (parsed.data.isDraft) {
    const [mb] = await db
      .select()
      .from(mailboxes)
      .where(and(eq(mailboxes.id, parsed.data.mailboxId), eq(mailboxes.userId, user.id)))
      .limit(1);
    if (!mb) return c.json({ error: "Mailbox not found" }, 404);

    const now = Date.now();
    const toJson = JSON.stringify(parsed.data.to.map((a) => ({ address: a, name: "" })));
    const ccJson = JSON.stringify(
      (parsed.data.cc ?? []).map((a) => ({ address: a, name: "" }))
    );
    const bccJson = JSON.stringify(
      (parsed.data.bcc ?? []).map((a) => ({ address: a, name: "" }))
    );

    if (parsed.data.draftId) {
      const [existingDraft] = await db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.id, parsed.data.draftId),
            inArray(messages.mailboxId, mIds),
            eq(messages.folder, "drafts")
          )
        )
        .limit(1);

      if (!existingDraft) {
        return c.json({ error: "Draft not found" }, 404);
      }

      await db
        .update(messages)
        .set({
          mailboxId: mb.id,
          fromAddress: mb.address,
          fromName: mb.displayName,
          toAddresses: toJson,
          ccAddresses: ccJson,
          bccAddresses: bccJson,
          subject: parsed.data.subject || "(Draft)",
          snippet: parsed.data.textBody.slice(0, 180),
          textBody: parsed.data.textBody,
          htmlBody: sanitizeStoredHtml(parsed.data.htmlBody ?? ""),
          updatedAt: now,
        })
        .where(
          and(
            eq(messages.id, parsed.data.draftId),
            inArray(messages.mailboxId, mIds),
            eq(messages.folder, "drafts")
          )
        );
      return c.json({ ok: true, draftId: parsed.data.draftId });
    }

    const draftId = generateId();
    await db.insert(messages).values({
      id: draftId,
      mailboxId: mb.id,
      threadId: parsed.data.threadId || generateId(),
      folder: "drafts",
      direction: "outbound",
      fromAddress: mb.address,
      fromName: mb.displayName,
      toAddresses: toJson,
      ccAddresses: ccJson,
      bccAddresses: bccJson,
      subject: parsed.data.subject || "(Draft)",
      snippet: parsed.data.textBody.slice(0, 180),
      textBody: parsed.data.textBody,
      htmlBody: sanitizeStoredHtml(parsed.data.htmlBody ?? ""),
      isRead: true,
      isStarred: false,
      isMuted: false,
      hasAttachments: false,
      sizeBytes: parsed.data.textBody.length,
      rawHeaders: "{}",
      createdAt: now,
      updatedAt: now,
    });
    return c.json({ ok: true, draftId });
  }

  try {
    const result = await sendOutboundEmail(c.env, db, {
      userId: user.id,
      mailboxId: parsed.data.mailboxId,
      to: parsed.data.to,
      cc: parsed.data.cc,
      bcc: parsed.data.bcc,
      subject: parsed.data.subject,
      textBody: parsed.data.textBody,
      htmlBody: parsed.data.htmlBody,
      inReplyTo: parsed.data.inReplyTo,
      threadId: parsed.data.threadId,
      attachments: parsed.data.attachments,
    });

    if (parsed.data.draftId) {
      await db
        .delete(messages)
        .where(
          and(
            eq(messages.id, parsed.data.draftId),
            inArray(messages.mailboxId, mIds),
            eq(messages.folder, "drafts")
          )
        );
    }

    return c.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof OutboundClientError) {
      return c.json({ error: err.message }, err.status);
    }
    console.error("Send email error:", err);
    return c.json({ error: "Failed to send email" }, 500);
  }
});

export default messageRoutes;
