export const APP_VERSION = "1.0.0";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_SECRET?: string;
  APP_NAME?: string;
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  OUTBOUND_WEBHOOK_URL?: string;
  DEFAULT_FROM_DOMAIN?: string;
  GITHUB_UPDATE_TOKEN?: string;
  GITHUB_UPDATE_REPO?: string;
  GITHUB_UPDATE_REF?: string;
}

export function getAppName(env: Env): string {
  return env.APP_NAME?.trim() || "Dancemail";
}

export async function getOrCreateAppSecret(env: Env): Promise<string> {
  const secret = env.APP_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }

  // Fallback: auto-generate and persist a random secret in D1 for zero-config deploys.
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)`
  ).run();

  const existing = await env.DB.prepare(
    `SELECT value FROM app_config WHERE key = 'app_secret' LIMIT 1`
  ).first<{ value: string }>();
  if (existing?.value && existing.value.length >= 16) {
    return existing.value;
  }

  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const generated = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

  await env.DB.prepare(
    `INSERT OR IGNORE INTO app_config (key, value) VALUES ('app_secret', ?)`
  )
    .bind(generated)
    .run();

  const row = await env.DB.prepare(
    `SELECT value FROM app_config WHERE key = 'app_secret' LIMIT 1`
  ).first<{ value: string }>();

  return row?.value || generated;
}
