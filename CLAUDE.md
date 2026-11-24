# CLAUDE.md — Portal "Mi TSM"

Read `docs/constitucion.md` and the current phase PRD (`docs/prd-fase-2.md`; Fase 2 closed (PRD Fase 2 v1.0); Fase 3 next; Fase 1 is `docs/prd-fase-1.md`) before any task. The Constitution wins over this file.

## Role
You build. You commit, push and open PRs. You merge only when a versioned merge prompt (`TSM-Fx-MRG-NN`) tells you to, with a merge commit, never squash. You run remote Supabase operations (`link`, `db push`, remote settings) only when a versioned runbook prompt (`TSM-Fx-PUSH-NN`) tells you to, using `.env.local`, and you never print or store secret values. Outside those prompts, never touch the remote project.

## Every task
1. Work only from a versioned prompt. If the request is not in a prompt, stop and ask.
2. Branch from up-to-date `main`. One piece per branch and PR.
3. Stay inside the prompt's scope. Report ambiguities and conflicts instead of guessing.
4. Before finishing, run the `dod-checklist` skill.
5. Finish with the report format the prompt requests, inside a code fence.

## Commands
- `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run build`
- `npm run test:integration` (needs local Supabase running; use the Supabase CLI version pinned in CI)
- `npm run test:e2e`
- `next dev` must not write agent rules; `agentRules: false` is set in `next.config.ts`.
- `npm run db:types` regenerates `src/lib/supabase/database.types.ts` from the local database; run it after every migration and commit the result.

## Structure
- `src/app/` routes (App Router).
- `src/proxy.ts` Next.js 16 proxy (formerly middleware): session refresh and, from F1-10, route guards.
- `src/lib/supabase/` clients: `client.ts` (browser), `server.ts` (session-bound), `admin.ts` (service role). The service-role client may be imported only by `src/lib/admin/cuentas.ts` and `src/lib/recibos/cliente-privilegiado.ts` (Constitution §11), plus system jobs and seeds. Both authorize the caller before any privileged call; the receipts module exposes named storage operations only and is imported only by `src/lib/recibos/carga.ts` and `src/lib/recibos/firma.ts`. Never from a page, layout, client component or other action. The ESLint `no-restricted-imports` rule enforces it.
- `src/lib/copy/` all es-AR UI text.
- `supabase/migrations/` sequential migrations.
- `docs/` Constitution and phase PRDs.
- `.claude/skills/` repo skills.

## Non-negotiables
- TypeScript strict. No `any` without a written justification in the code.
- RLS on every table, default deny. Empleado never reaches another employee's data.
- Role checks in RLS and in server guards.
- Server Actions return `{ ok, error }`; never throw user-facing errors.
- No hardcoded UI strings; use `src/lib/copy/`. UI text in es-AR (voseo).
- Colors only through theme tokens; every screen works in light and dark mode.
- Private storage, signed URLs only.
- No secrets in the repo.
- Code, comments and commits in English.

## Skills
- `supabase-migration`: any schema, RLS, RPC or storage policy change.
- `rls-tests`: any new table, policy or bucket.
- `new-module`: any new route or feature module.
- `es-ar-copy`: any user-facing text.
- `dod-checklist`: before reporting any piece as done.
- `design-system`: any UI work.

## Design
- Follow the `design-system` skill for any UI. The approved prototype defines style and structure only; fields and scope come from the PRD.
- Tokens live in `src/app/globals.css`; components in `src/components/ui/`.
- Light and dark via `data-theme` on `<html>`, switched by the manual toggle and persisted in a cookie.
- Sidebar shows only the TSM logo (`public/logotsm.png`) at the top.
