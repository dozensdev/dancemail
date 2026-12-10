const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY NOT NULL, email text NOT NULL, name text NOT NULL, password_hash text NOT NULL, role text DEFAULT 'user' NOT NULL, created_at integer NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email)`,
  `CREATE TABLE IF NOT EXISTS sessions (id text PRIMARY KEY NOT NULL, user_id text NOT NULL, token_hash text NOT NULL, expires_at integer NOT NULL, created_at integer NOT NULL, user_agent text, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE cascade)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_unique ON sessions (token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY NOT NULL, count integer NOT NULL, reset_at integer NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS domains (id text PRIMARY KEY NOT NULL, domain text NOT NULL, verified integer DEFAULT false NOT NULL, created_at integer NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS domains_domain_unique ON domains (domain)`,
  `CREATE TABLE IF NOT EXISTS mailboxes (id text PRIMARY KEY NOT NULL, user_id text NOT NULL, domain_id text, address text NOT NULL, display_name text NOT NULL, signature text DEFAULT '' NOT NULL, is_default integer DEFAULT false NOT NULL, created_at integer NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE cascade, FOREIGN KEY (domain_id) REFERENCES domains(id) ON DELETE set null)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS mailboxes_address_unique ON mailboxes (address)`,
  `CREATE INDEX IF NOT EXISTS idx_mailboxes_user_id ON mailboxes (user_id)`,
  `CREATE TABLE IF NOT EXISTS labels (id text PRIMARY KEY NOT NULL, user_id text NOT NULL, name text NOT NULL, color text DEFAULT 'blue' NOT NULL, created_at integer NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE cascade)`,
  `CREATE INDEX IF NOT EXISTS idx_labels_user_id ON labels (user_id)`,
  `CREATE TABLE IF NOT EXISTS messages (id text PRIMARY KEY NOT NULL, mailbox_id text NOT NULL, thread_id text NOT NULL, message_id_header text, in_reply_to text, references_header text, folder text DEFAULT 'inbox' NOT NULL, direction text NOT NULL, from_address text NOT NULL, from_name text DEFAULT '' NOT NULL, reply_to text, to_addresses text DEFAULT '[]' NOT NULL, cc_addresses text DEFAULT '[]' NOT NULL, bcc_addresses text DEFAULT '[]' NOT NULL, subject text DEFAULT '(No Subject)' NOT NULL, snippet text DEFAULT '' NOT NULL, text_body text DEFAULT '' NOT NULL, html_body text DEFAULT '' NOT NULL, is_read integer DEFAULT false NOT NULL, is_starred integer DEFAULT false NOT NULL, is_muted integer DEFAULT false NOT NULL, snoozed_until integer, has_attachments integer DEFAULT false NOT NULL, size_bytes integer DEFAULT 0 NOT NULL, raw_headers text DEFAULT '{}' NOT NULL, created_at integer NOT NULL, updated_at integer NOT NULL, FOREIGN KEY (mailbox_id) REFERENCES mailboxes(id) ON DELETE cascade)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_mailbox_folder_created ON messages (mailbox_id, folder, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_thread_id ON messages (thread_id)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_message_id_header ON messages (message_id_header)`,
  `CREATE TABLE IF NOT EXISTS message_labels (message_id text NOT NULL, label_id text NOT NULL, PRIMARY KEY(message_id, label_id), FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE cascade, FOREIGN KEY (label_id) REFERENCES labels(id) ON DELETE cascade)`,
  `CREATE TABLE IF NOT EXISTS attachments (id text PRIMARY KEY NOT NULL, message_id text NOT NULL, filename text NOT NULL, content_type text NOT NULL, size_bytes integer NOT NULL, content_id text, chunk_count integer DEFAULT 1 NOT NULL, created_at integer NOT NULL, FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE cascade)`,
  `CREATE INDEX IF NOT EXISTS idx_attachments_message_id ON attachments (message_id)`,
  `CREATE TABLE IF NOT EXISTS attachment_chunks (id text PRIMARY KEY NOT NULL, attachment_id text NOT NULL, chunk_index integer NOT NULL, data_base64 text NOT NULL, FOREIGN KEY (attachment_id) REFERENCES attachments(id) ON DELETE cascade)`,
  `CREATE INDEX IF NOT EXISTS idx_chunks_attachment_id ON attachment_chunks (attachment_id)`,
  `CREATE TABLE IF NOT EXISTS provider_settings (id text PRIMARY KEY NOT NULL, user_id text NOT NULL, provider text NOT NULL, api_key_encrypted text DEFAULT '' NOT NULL, webhook_url text DEFAULT '' NOT NULL, is_active integer DEFAULT true NOT NULL, updated_at integer NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE cascade)`,
  `CREATE TABLE IF NOT EXISTS routing_rules (id text PRIMARY KEY NOT NULL, domain_id text NOT NULL, match_type text NOT NULL, match_value text DEFAULT '*' NOT NULL, action text DEFAULT 'store' NOT NULL, target_mailbox_id text, forward_to text, reject_reason text, enabled integer DEFAULT true NOT NULL, created_at integer NOT NULL, FOREIGN KEY (domain_id) REFERENCES domains(id) ON DELETE cascade, FOREIGN KEY (target_mailbox_id) REFERENCES mailboxes(id) ON DELETE set null)`,
];

let schemaReady = false;

/**
 * Ensures all D1 tables exist on first run (enables zero-CLI 1-click Cloudflare deploy).
 */
export async function ensureSchema(d1: D1Database): Promise<void> {
  if (schemaReady) return;
  try {
    await d1.prepare("SELECT 1 FROM users LIMIT 1").first();
    schemaReady = true;
    return;
  } catch {
    // Table does not exist yet — create schema
  }
  await d1.batch(SCHEMA_STATEMENTS.map((sql) => d1.prepare(sql)));
  schemaReady = true;
}
