import { eq } from "drizzle-orm";
import type { AppDatabase } from "../db";
import { attachmentChunks, attachments, mailboxes, messages, providerSettings } from "../db/schema";
import { getOrCreateAppSecret, type Env } from "./config";
import { decryptSecret, generateId } from "./crypto";
import { assertSafePublicHttpsUrl } from "./security";

export interface OutboundAttachmentInput {
  filename: string;
  contentType: string;
  contentBase64: string;
  sizeBytes: number;
}

export interface SendMailInput {
  userId: string;
  mailboxId: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  textBody: string;
  htmlBody?: string;
  inReplyTo?: string | null;
  threadId?: string | null;
  attachments?: OutboundAttachmentInput[];
}

const CHUNK_CHAR_SIZE = 512 * 1024;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function textToHtml(text: string): string {
  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.6;">${escapeHtml(
    text
  ).replace(/\r?\n/g, "<br />")}</div>`;
}

export class OutboundClientError extends Error {
  status: 400 | 403 | 404;
  constructor(message: string, status: 400 | 403 | 404 = 400) {
    super(message);
    this.status = status;
  }
}

export async function sendOutboundEmail(
  env: Env,
  db: AppDatabase,
  input: SendMailInput
): Promise<{ messageId: string; provider: string; warning?: string }> {
  const [mailbox] = await db
    .select()
    .from(mailboxes)
    .where(eq(mailboxes.id, input.mailboxId))
    .limit(1);

  if (!mailbox || mailbox.userId !== input.userId) {
    throw new OutboundClientError("Mailbox not found or unauthorized", 403);
  }

  const fromFormatted = mailbox.displayName
    ? `${mailbox.displayName} <${mailbox.address}>`
    : mailbox.address;

  const html = input.htmlBody?.trim() || textToHtml(input.textBody);
  const messageIdHeader = `${generateId()}@${mailbox.address.split("@")[1] || "localhost"}`;
  const threadId = input.threadId || generateId();
  const now = Date.now();

  // Resolve active provider from DB settings or fallback to env vars
  const [dbProvider] = await db
    .select()
    .from(providerSettings)
    .where(eq(providerSettings.userId, input.userId))
    .limit(1);

  let providerName: "resend" | "brevo" | "webhook" | "console" = "console";
  let apiKey = "";
  let webhookUrl = "";

  if (dbProvider && dbProvider.isActive) {
    providerName = dbProvider.provider;
    apiKey = await decryptSecret(
      dbProvider.apiKeyEncrypted,
      await getOrCreateAppSecret(env)
    );
    webhookUrl = dbProvider.webhookUrl;
  } else if (env.RESEND_API_KEY) {
    providerName = "resend";
    apiKey = env.RESEND_API_KEY;
  } else if (env.BREVO_API_KEY) {
    providerName = "brevo";
    apiKey = env.BREVO_API_KEY;
  } else if (env.OUTBOUND_WEBHOOK_URL) {
    providerName = "webhook";
    webhookUrl = env.OUTBOUND_WEBHOOK_URL;
  }

  let warning: string | undefined;

  if (providerName === "resend") {
    if (!apiKey) throw new OutboundClientError("Resend API key is not configured", 400);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromFormatted,
        to: input.to,
        cc: input.cc?.length ? input.cc : undefined,
        bcc: input.bcc?.length ? input.bcc : undefined,
        subject: input.subject,
        text: input.textBody,
        html,
        headers: {
          "Message-ID": `<${messageIdHeader}>`,
          ...(input.inReplyTo ? { "In-Reply-To": `<${input.inReplyTo}>` } : {}),
        },
        attachments: input.attachments?.map((a) => ({
          filename: a.filename,
          content: a.contentBase64,
        })),
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("Resend delivery failed:", res.status, errText);
      throw new Error("Failed to deliver email via outbound provider");
    }
  } else if (providerName === "brevo") {
    if (!apiKey) throw new OutboundClientError("Brevo API key is not configured", 400);
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: mailbox.displayName || mailbox.address, email: mailbox.address },
        to: input.to.map((email) => ({ email })),
        cc: input.cc?.length ? input.cc.map((email) => ({ email })) : undefined,
        bcc: input.bcc?.length ? input.bcc.map((email) => ({ email })) : undefined,
        subject: input.subject,
        textContent: input.textBody,
        htmlContent: html,
        attachment: input.attachments?.map((a) => ({
          name: a.filename,
          content: a.contentBase64,
        })),
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("Brevo delivery failed:", res.status, errText);
      throw new Error("Failed to deliver email via outbound provider");
    }
  } else if (providerName === "webhook") {
    if (!webhookUrl) {
      throw new OutboundClientError("Outbound webhook URL is missing", 400);
    }
    try {
      await assertSafePublicHttpsUrl(webhookUrl);
    } catch (err) {
      throw new OutboundClientError(
        err instanceof Error ? err.message : "Outbound webhook URL is unsafe",
        400
      );
    }
    const res = await fetch(webhookUrl, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        from: fromFormatted,
        fromAddress: mailbox.address,
        to: input.to,
        cc: input.cc ?? [],
        bcc: input.bcc ?? [],
        subject: input.subject,
        text: input.textBody,
        html,
        messageId: `<${messageIdHeader}>`,
        inReplyTo: input.inReplyTo ? `<${input.inReplyTo}>` : undefined,
        attachments: input.attachments ?? [],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("Webhook delivery failed:", res.status, errText);
      throw new Error("Failed to deliver email via outbound webhook");
    }
  } else {
    warning = "Saved to Sent (no external outbound provider configured yet).";
    console.log("[Mail Outbound Console]", {
      from: fromFormatted,
      to: input.to,
      subject: input.subject,
    });
  }

  const storedId = generateId();
  await db.insert(messages).values({
    id: storedId,
    mailboxId: mailbox.id,
    threadId,
    messageIdHeader,
    inReplyTo: input.inReplyTo ?? null,
    referencesHeader: input.inReplyTo ? `<${input.inReplyTo}>` : null,
    folder: "sent",
    direction: "outbound",
    fromAddress: mailbox.address,
    fromName: mailbox.displayName,
    replyTo: mailbox.address,
    toAddresses: JSON.stringify(input.to.map((addr) => ({ address: addr, name: "" }))),
    ccAddresses: JSON.stringify(
      (input.cc ?? []).map((addr) => ({ address: addr, name: "" }))
    ),
    bccAddresses: JSON.stringify(
      (input.bcc ?? []).map((addr) => ({ address: addr, name: "" }))
    ),
    subject: input.subject || "(No Subject)",
    snippet: input.textBody.replace(/\s+/g, " ").trim().slice(0, 180),
    textBody: input.textBody,
    htmlBody: html,
    isRead: true,
    isStarred: false,
    isMuted: false,
    hasAttachments: Boolean(input.attachments?.length),
    sizeBytes: input.textBody.length + (html?.length ?? 0),
    rawHeaders: JSON.stringify({ "Message-ID": `<${messageIdHeader}>` }),
    createdAt: now,
    updatedAt: now,
  });

  await Promise.all(
    (input.attachments ?? []).map(async (att) => {
      const totalChunks = Math.max(
        1,
        Math.ceil(att.contentBase64.length / CHUNK_CHAR_SIZE)
      );
      const attId = generateId();
      await db.insert(attachments).values({
        id: attId,
        messageId: storedId,
        filename: att.filename,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
        contentId: null,
        chunkCount: totalChunks,
        createdAt: now,
      });
      const chunkRows = Array.from({ length: totalChunks }, (_, i) => ({
        id: generateId(),
        attachmentId: attId,
        chunkIndex: i,
        dataBase64: att.contentBase64.slice(
          i * CHUNK_CHAR_SIZE,
          (i + 1) * CHUNK_CHAR_SIZE
        ),
      }));
      await db.insert(attachmentChunks).values(chunkRows);
    })
  );

  return { messageId: storedId, provider: providerName, warning };
}
