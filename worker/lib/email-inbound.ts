import PostalMime from "postal-mime";
import { and, eq, inArray } from "drizzle-orm";
import type { AppDatabase } from "../db";
import {
  attachmentChunks,
  attachments,
  domains,
  mailboxes,
  messages,
  routingRules,
} from "../db/schema";
import { generateId } from "./crypto";

const MAX_MESSAGE_BYTES = 10 * 1024 * 1024; // 10 MiB D1-friendly cap
const CHUNK_CHAR_SIZE = 512 * 1024; // 512 KB base64 per row

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function buildSnippet(text: string, html: string): string {
  const source =
    text.trim() ||
    html
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ");
  return source.replace(/\s+/g, " ").trim().slice(0, 180);
}

function normalizeMsgId(val: string | undefined | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.replace(/^<|>$/g, "");
}

async function resolveTargetMailbox(
  db: AppDatabase,
  toAddress: string
): Promise<{
  action: "store" | "forward" | "reject";
  mailboxId?: string;
  forwardTo?: string;
  rejectReason?: string;
}> {
  const normalizedTo = toAddress.trim().toLowerCase();
  const [, domainPart = ""] = normalizedTo.split("@");

  // 1. Check domain routing rules first
  const [domainRow] = await db
    .select()
    .from(domains)
    .where(eq(domains.domain, domainPart))
    .limit(1);

  if (domainRow) {
    const rules = await db
      .select()
      .from(routingRules)
      .where(and(eq(routingRules.domainId, domainRow.id), eq(routingRules.enabled, true)));

    const exact = rules.find(
      (r) => r.matchType === "exact" && r.matchValue.toLowerCase() === normalizedTo
    );
    const prefix = rules.find(
      (r) => r.matchType === "prefix" && normalizedTo.startsWith(r.matchValue.toLowerCase())
    );
    const catchAll = rules.find((r) => r.matchType === "catch_all");
    const matched = exact ?? prefix ?? catchAll;

    if (matched) {
      if (matched.action === "reject") {
        return {
          action: "reject",
          rejectReason: matched.rejectReason || "Message rejected by routing rule",
        };
      }
      if (matched.action === "forward" && matched.forwardTo) {
        return {
          action: "forward",
          forwardTo: matched.forwardTo,
          mailboxId: matched.targetMailboxId ?? undefined,
        };
      }
      if (matched.action === "store" && matched.targetMailboxId) {
        return { action: "store", mailboxId: matched.targetMailboxId };
      }
    }
  }

  // 2. Direct mailbox lookup
  const [directMailbox] = await db
    .select()
    .from(mailboxes)
    .where(eq(mailboxes.address, normalizedTo))
    .limit(1);

  if (directMailbox) {
    return { action: "store", mailboxId: directMailbox.id };
  }

  return { action: "reject", rejectReason: "No mailbox configured for recipient" };
}

async function resolveThreadId(
  db: AppDatabase,
  mailboxId: string,
  inReplyTo: string | null,
  referencesHeader: string | null
): Promise<string> {
  const candidateSet = new Set<string>();
  if (inReplyTo) {
    const clean = normalizeMsgId(inReplyTo);
    if (clean) candidateSet.add(clean);
  }
  if (referencesHeader) {
    for (const part of referencesHeader.split(/\s+/)) {
      const clean = normalizeMsgId(part);
      if (clean) candidateSet.add(clean);
    }
  }

  const candidates = Array.from(candidateSet);
  if (candidates.length > 0) {
    const [existing] = await db
      .select({ threadId: messages.threadId })
      .from(messages)
      .where(
        and(
          eq(messages.mailboxId, mailboxId),
          inArray(messages.messageIdHeader, candidates)
        )
      )
      .limit(1);
    if (existing?.threadId) return existing.threadId;
  }

  return generateId();
}

export async function handleInboundEmail(
  db: AppDatabase,
  message: ForwardableEmailMessage
): Promise<void> {
  if (message.rawSize > MAX_MESSAGE_BYTES) {
    message.setReject(
      `Message exceeds ${Math.round(MAX_MESSAGE_BYTES / (1024 * 1024))} MB limit.`
    );
    return;
  }

  const decision = await resolveTargetMailbox(db, message.to);
  if (decision.action === "reject") {
    message.setReject(decision.rejectReason ?? "Recipient not found");
    return;
  }

  if (decision.action === "forward" && decision.forwardTo) {
    await message.forward(decision.forwardTo);
    if (!decision.mailboxId) return;
  }

  if (!decision.mailboxId) {
    message.setReject("No target mailbox");
    return;
  }

  const rawBuffer = await new Response(message.raw).arrayBuffer();
  const parser = new PostalMime();
  const parsed = await parser.parse(rawBuffer);

  const msgIdHeader = normalizeMsgId(parsed.messageId) || generateId();
  const inReplyTo = normalizeMsgId(parsed.inReplyTo);
  const referencesHeader = parsed.references ?? null;
  const threadId = await resolveThreadId(
    db,
    decision.mailboxId,
    inReplyTo,
    referencesHeader
  );

  const fromAddress = (parsed.from?.address || message.from || "")
    .replace(/[\r\n]+/g, "")
    .trim()
    .toLowerCase();
  const fromName = (parsed.from?.name || "").replace(/[\r\n]+/g, " ").trim();
  const replyTo = parsed.replyTo?.[0]?.address ?? null;
  const toAddresses = (parsed.to ?? []).map((a) => ({
    address: a.address || "",
    name: a.name || "",
  }));
  const ccAddresses = (parsed.cc ?? []).map((a) => ({
    address: a.address || "",
    name: a.name || "",
  }));

  const textBody = parsed.text ?? "";
  const htmlBody = parsed.html ?? "";
  const subject = parsed.subject?.trim() || "(No Subject)";
  const snippet = buildSnippet(textBody, htmlBody);

  const headerMap: Record<string, string> = {};
  for (const h of parsed.headers ?? []) {
    if (h.key && h.value && !headerMap[h.key]) {
      headerMap[h.key] = h.value;
    }
  }

  const now = Date.now();
  const messageId = generateId();
  const parsedAttachments = parsed.attachments ?? [];

  await db.insert(messages).values({
    id: messageId,
    mailboxId: decision.mailboxId,
    threadId,
    messageIdHeader: msgIdHeader,
    inReplyTo,
    referencesHeader,
    folder: "inbox",
    direction: "inbound",
    fromAddress,
    fromName,
    replyTo,
    toAddresses: JSON.stringify(
      toAddresses.length ? toAddresses : [{ address: message.to, name: "" }]
    ),
    ccAddresses: JSON.stringify(ccAddresses),
    bccAddresses: "[]",
    subject,
    snippet,
    textBody,
    htmlBody,
    isRead: false,
    isStarred: false,
    isMuted: false,
    hasAttachments: parsedAttachments.length > 0,
    sizeBytes: rawBuffer.byteLength,
    rawHeaders: JSON.stringify(headerMap),
    createdAt: now,
    updatedAt: now,
  });

  // Store attachments directly in D1 chunks (zero R2 required)
  await Promise.all(
    parsedAttachments.map(async (att) => {
      const contentBuf =
        typeof att.content === "string"
          ? new TextEncoder().encode(att.content).buffer
          : att.content instanceof ArrayBuffer
            ? att.content
            : (att.content as Uint8Array).buffer.slice(
                (att.content as Uint8Array).byteOffset,
                (att.content as Uint8Array).byteOffset +
                  (att.content as Uint8Array).byteLength
              );

      const b64 = arrayBufferToBase64(contentBuf as ArrayBuffer);
      const totalChunks = Math.max(1, Math.ceil(b64.length / CHUNK_CHAR_SIZE));
      const attId = generateId();

      await db.insert(attachments).values({
        id: attId,
        messageId,
        filename: att.filename || "attachment",
        contentType: att.mimeType || "application/octet-stream",
        sizeBytes: (contentBuf as ArrayBuffer).byteLength,
        contentId: att.contentId ?? null,
        chunkCount: totalChunks,
        createdAt: now,
      });

      const chunkRows = Array.from({ length: totalChunks }, (_, i) => ({
        id: generateId(),
        attachmentId: attId,
        chunkIndex: i,
        dataBase64: b64.slice(i * CHUNK_CHAR_SIZE, (i + 1) * CHUNK_CHAR_SIZE),
      }));
      await db.insert(attachmentChunks).values(chunkRows);
    })
  );
}
