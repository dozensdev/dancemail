# Repository Guidelines

## Code Organization & File Size
- **Keep files small and focused**: Split large modules, routes, and UI components into smaller, manageable files to preserve context efficiency.
- **Hard limit**: **No source file may exceed 1,100 lines.** Aim for under 400–600 lines per file where practical.

## Architecture (Zero-R2, Free-Tier First)
- **Runtime**: Cloudflare Workers + Static Assets (`ASSETS`), Hono API (`worker/`), React + Vite + Tailwind v4 + Shadcn UI (`src/`).
- **Storage**: Cloudflare D1 (`DB`) only. Do not introduce R2 buckets or Paid Queues dependencies. Attachments are chunked into `attachment_chunks` (512 KB base64 rows).
- **Auth & Security**:
  - Passwords hashed with Web Crypto PBKDF2-SHA256 (`100_000` iterations).
  - Outbound provider API keys encrypted with AES-256-GCM using `APP_SECRET`.
  - Sessions use `HttpOnly`, `SameSite=Lax` cookies with SHA-256 token hashes in D1.
  - All `/api/*` mutations enforce same-origin checks; HTML email bodies are sanitized via DOMPurify.
- **Branding**: Keep project/brand naming generic and configurable via `APP_NAME` (`worker/lib/config.ts`).

## Verification
Run `npm run typecheck` and `npm run build` after changes.
