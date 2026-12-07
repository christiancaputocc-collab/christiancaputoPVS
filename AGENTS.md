# AGENTS.md: Pyrenees Veterinary Solutions (PVS)

PVS is a veterinary clinic inventory and controlled-drug recordkeeping product: a website and desktop program (Next.js) and a phone app (Expo), on Supabase (Postgres 17). Your ticket brief has the task. This file has the rules that apply to every task.

## Stack (exact versions)

- Node 24.21.0 (`.nvmrc`), pnpm 12.8.1 (`packageManager`), Turborepo 2.11.7, TypeScript 6.0.3, Prettier 3.9.9, ESLint 10.12.0.
- `apps/web`: Next.js 16.3.8 (App Router, Turbopack; approved upgrade to 16.4.6 not built yet), React 19.2.3, vitest 5.0.3.
- `apps/mobile`: Expo 57.0.26, expo-router 57.0.24, React Native 0.86.3, React 19.2.3, jest 30 with jest-expo 57.
- Supabase CLI 2.119.0 (dev dependency).

## Layout

- `apps/web`: website and desktop program; program routes are under `/app`.
- `apps/mobile`: phone app (barcode scanning).
- `packages/shared` (`@pvs/shared`): copy, validation, roles, errors. `packages/tokens` (`@pvs/tokens`): design tokens.
- `supabase/`: `migrations/` (19 files), `seed.sql` and `seeds/` (local test data), `templates/` (email), `tests/database/` (pgTAP).
- `.github/workflows/ci.yml`: CI jobs `check` and `db`.
- `.env.example` lists variable names. Real local values are in `apps/*/.env.local`.

## Checks (CI order)

From the repo root, after `pnpm install --frozen-lockfile`:

1. `pnpm format:check`
2. `pnpm lint`
3. `pnpm typecheck`
4. `pnpm test`
5. `pnpm build`
6. Database tests (only if you changed `supabase/`, and only on your own cloud VM): `pnpm supabase start`, `pnpm supabase test db`. CI job `db` runs these on every PR.
   One package only: `pnpm --filter web test` (also `mobile`, `@pvs/shared`, `@pvs/tokens`).
   All must pass before you hand work back. In the PR, list what you ran and anything you could not run.

## Git and pull requests

- One branch per ticket, named in the ticket (for example `docs/<ticket>-agents-md`). Never commit or push to `main`.
- No force-push, no amend of pushed commits, no history rewrite.
- Stage files by name. Never `git add .` or `git add -A`. Respect `.gitignore`. If you find a secret already in git, stop and say so in the PR.
- Before every commit and push, restate the branch name and the file list in the PR.
- Open draft PRs only. The PR says what changed, the commands run, and anything not verified.
- Never merge. Only the owner merges.

## Bugbot

- Bugbot reviews and may comment. Do not merge or dismiss anything manually: do not dismiss Bugbot reviews, resolve or dismiss its threads, or merge its fixes.

## Security and data

- No secrets, keys, passwords or tokens in code, commits, PRs, logs or screenshots. Never commit `.env*` (except `.env.example`).
- Test logins and seed data are local only. Never run `supabase/seed.sql` or `supabase/seeds/` against a hosted project.
- Row-Level Security on every table. The database decides who may do what (RLS and SECURITY DEFINER functions); keep routes thin. Every database change is a NEW migration file with a later timestamp, never an edit to an applied one, and gets pgTAP tests.
- `audit_log` and the controlled-drug log are append-only (the database refuses UPDATE and DELETE). Corrections are new rows that reference the original. Never delete history; tests reseed instead.
- No client or patient fields (owner or pet names) in the pilot. Do not add them to tables, forms, notes or feedback.
- Keep password-reset tokens (`token_hash`) out of URLs that servers log. Do not add them to query strings, logs or error messages.

## Domain must-knows

- Roles, named exactly: Staff member, Technician without controlled permissions, Technician with controlled permissions, Veterinarian, Inventory manager, Owner. At most one active Inventory manager per clinic.
- Four product groups: Supplies, Perishables, Drug, Controlled drug. A controlled substance cannot be saved under a non-controlled group (Controlled-substance gate).
- The federal controlled list holds official DEA generic substance names; veterinary brand names live in the NDC catalog (ADR 0001).
- Every count change needs a reason. A lot expiring today counts as Expired, in the clinic's time zone.
- No offline mode in v1. Nothing is a DEA certification.
- App name is undecided. The company name stays Pyrenees Veterinary Solutions.

## Decisions already made

- ADR 0002: Cache Components stays off (no `cacheComponents`, no `use cache`). Turning it on needs a new ADR and the owner's yes.
- Keep `agentRules: false` in `apps/web/next.config.ts`, so Next.js does not write its own AGENTS.md into `apps/web`.

## Must not

- Do not run `supabase db reset` outside your own cloud VM (never on the owner's shared box), and do not start Docker or Supabase there.
- Do not install, upgrade or change Node 24.
- No DNS, hosting, domain or other hosted-service changes.
- No price points anywhere in code, copy or docs.
- No invented copy, colours, spacing or features. Wording and styling come only from the approved ticket.

## Canon you cannot see

The rules of record (VISION, SITEMAP, BRAND, STACK, CHANGELOG, GLOSSARY, ADRs, approved specs) live outside this repo, on the owner's box. If the ticket does not include what you need, write the question in the PR and stop that part. Do not guess.
