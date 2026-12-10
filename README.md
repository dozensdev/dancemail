<p align="center">
  <img src="docs/banner.jpg" alt="Dancemail" width="100%" />
</p>

# Dancemail

Self-hosted custom-domain email platform built for **Cloudflare Workers** and **Cloudflare D1**.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/dozensdev/dancemail)

---

## Why Dancemail

- **Zero-Cost Edge Stack** — Runs entirely on Cloudflare Workers, Static Assets, and D1 SQLite. Inbound mail and attachments are parsed in the Worker (`postal-mime`) and stored in D1 with no external object storage or paid queues.
- **Free-Tier Ready** — Built for Cloudflare Workers Free Tier (`100k` req/day, `5 GB` D1, Cron Triggers, Email Routing) paired with Resend (`3,000/mo`) or Brevo (`300/day`) for outbound delivery.
- **Multi-Domain & Multi-Account** — Manage multiple domains, mailboxes, aliases, signatures, and routing rules (`store`, `forward`, `reject`), with instant multi-account session switching.
- **Hardened Security** — PBKDF2-SHA256 password hashing, AES-256-GCM encrypted provider keys, `HttpOnly` hashed sessions, sandboxed email rendering with remote-tracker blocking, and atomic D1 rate limiting.
- **Full Mail Workflow** — Snooze with Cron wakeup, drafts, recipient autocomplete, `.eml` export, `List-Unsubscribe`, search operators (`from:`, `has:attachment`, `is:unread`, `is:starred`), and keyboard shortcuts.

---

## Deploy to Cloudflare

### One-Click Deploy
1. Click **Deploy to Cloudflare** above.
2. Open your deployed `*.workers.dev` URL — D1 tables and the encryption secret initialize automatically on first request.
3. Create your admin account and primary mailbox.

### CLI Deploy
```bash
git clone https://github.com/dozensdev/dancemail
cd dancemail
npm install

# Create D1 database and add database_id to wrangler.jsonc
npx wrangler d1 create dancemail-db

# Apply migrations and deploy (APP_SECRET is auto-generated if omitted)
npm run db:migrate:remote
npm run deploy
```

---

## Connect Your Domain

### Inbound (Cloudflare Email Routing)
1. Open your domain in Cloudflare Dashboard → **Email → Email Routing** and click **Enable**.
2. Under **Routing rules**, set your address (or Catch-all) action to **Send to a Worker** and select `dancemail`.

### Outbound (Resend or Brevo)
1. Add and verify your domain in [Resend](https://resend.com) or [Brevo](https://www.brevo.com) (add the provided DKIM/SPF/MX records in Cloudflare DNS with Proxy disabled).
2. Create an API key, open **Settings → Outbound**, select your provider, and save.

---

## Local Development

```bash
npm install
npm run db:migrate:local
npm run dev
```

---

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `APP_SECRET` | No | Optional 16+ char AES-256-GCM key override (auto-generated in D1 if omitted) |
| `APP_NAME` | No | Display brand name (defaults to `Dancemail`) |
| `GITHUB_UPDATE_TOKEN` | No | Fine-grained GitHub PAT (`Actions: write`) for **Settings → Updates** rollout |
| `GITHUB_UPDATE_REPO` | No | `owner/repo` for update checks (defaults to `dozensdev/dancemail`) |

---

## One-Click Updates (Optional)

1. Set `GITHUB_UPDATE_TOKEN` (fine-grained PAT with `Actions: write`) in Cloudflare Worker **Settings → Variables and secrets**.
2. If you deployed without Cloudflare Workers Builds, also add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to your GitHub repository **Settings → Secrets and variables → Actions**.
3. Use **Settings → Updates** (or **Actions → Deploy Update**) to sync the latest release from `dozensdev/dancemail` while keeping your `wrangler.jsonc` intact.

---

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start local Vite + Wrangler Worker & D1 dev server |
| `npm run typecheck` | Run `tsc --noEmit` across `src/` and `worker/` |
| `npm run build` | Build Worker bundle and static client assets |
| `npm run deploy` | Build and deploy to Cloudflare Workers |
| `npm run db:generate` | Generate Drizzle SQL migrations from `worker/db/schema.ts` |
| `npm run db:migrate:local` | Apply migrations to local D1 |
| `npm run db:migrate:remote` | Apply migrations to production D1 |
