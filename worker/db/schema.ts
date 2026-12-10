import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "user"] }).notNull().default("user"),
  createdAt: integer("created_at").notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
    userAgent: text("user_agent"),
  },
  (table) => [index("idx_sessions_user_id").on(table.userId)]
);

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: integer("reset_at").notNull(),
});

export const domains = sqliteTable("domains", {
  id: text("id").primaryKey(),
  domain: text("domain").notNull().unique(),
  verified: integer("verified", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
});

export const mailboxes = sqliteTable(
  "mailboxes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    domainId: text("domain_id").references(() => domains.id, { onDelete: "set null" }),
    address: text("address").notNull().unique(),
    displayName: text("display_name").notNull(),
    signature: text("signature").notNull().default(""),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_mailboxes_user_id").on(table.userId)]
);

export const labels = sqliteTable(
  "labels",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("blue"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_labels_user_id").on(table.userId)]
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    mailboxId: text("mailbox_id")
      .notNull()
      .references(() => mailboxes.id, { onDelete: "cascade" }),
    threadId: text("thread_id").notNull(),
    messageIdHeader: text("message_id_header"),
    inReplyTo: text("in_reply_to"),
    referencesHeader: text("references_header"),
    folder: text("folder", {
      enum: ["inbox", "sent", "drafts", "archive", "spam", "trash"],
    })
      .notNull()
      .default("inbox"),
    direction: text("direction", { enum: ["inbound", "outbound"] }).notNull(),
    fromAddress: text("from_address").notNull(),
    fromName: text("from_name").notNull().default(""),
    replyTo: text("reply_to"),
    toAddresses: text("to_addresses").notNull().default("[]"),
    ccAddresses: text("cc_addresses").notNull().default("[]"),
    bccAddresses: text("bcc_addresses").notNull().default("[]"),
    subject: text("subject").notNull().default("(No Subject)"),
    snippet: text("snippet").notNull().default(""),
    textBody: text("text_body").notNull().default(""),
    htmlBody: text("html_body").notNull().default(""),
    isRead: integer("is_read", { mode: "boolean" }).notNull().default(false),
    isStarred: integer("is_starred", { mode: "boolean" }).notNull().default(false),
    isMuted: integer("is_muted", { mode: "boolean" }).notNull().default(false),
    snoozedUntil: integer("snoozed_until"),
    hasAttachments: integer("has_attachments", { mode: "boolean" }).notNull().default(false),
    sizeBytes: integer("size_bytes").notNull().default(0),
    rawHeaders: text("raw_headers").notNull().default("{}"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_messages_mailbox_folder_created").on(
      table.mailboxId,
      table.folder,
      table.createdAt
    ),
    index("idx_messages_thread_id").on(table.threadId),
    index("idx_messages_message_id_header").on(table.messageIdHeader),
  ]
);

export const messageLabels = sqliteTable(
  "message_labels",
  {
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    labelId: text("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.labelId] })]
);

export const attachments = sqliteTable(
  "attachments",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    contentId: text("content_id"),
    chunkCount: integer("chunk_count").notNull().default(1),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_attachments_message_id").on(table.messageId)]
);

export const attachmentChunks = sqliteTable(
  "attachment_chunks",
  {
    id: text("id").primaryKey(),
    attachmentId: text("attachment_id")
      .notNull()
      .references(() => attachments.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    dataBase64: text("data_base64").notNull(),
  },
  (table) => [index("idx_chunks_attachment_id").on(table.attachmentId)]
);

export const providerSettings = sqliteTable("provider_settings", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider", {
    enum: ["resend", "brevo", "webhook", "console"],
  }).notNull(),
  apiKeyEncrypted: text("api_key_encrypted").notNull().default(""),
  webhookUrl: text("webhook_url").notNull().default(""),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at").notNull(),
});

export const routingRules = sqliteTable("routing_rules", {
  id: text("id").primaryKey(),
  domainId: text("domain_id")
    .notNull()
    .references(() => domains.id, { onDelete: "cascade" }),
  matchType: text("match_type", { enum: ["exact", "prefix", "catch_all"] }).notNull(),
  matchValue: text("match_value").notNull().default("*"),
  action: text("action", { enum: ["store", "forward", "reject"] }).notNull().default("store"),
  targetMailboxId: text("target_mailbox_id").references(() => mailboxes.id, {
    onDelete: "set null",
  }),
  forwardTo: text("forward_to"),
  rejectReason: text("reject_reason"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull(),
});
