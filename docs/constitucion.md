# Constitución — Portal "Mi TSM"
Version: 0.20 (draft) | Owner: Luciano Ribeiro (Agencia Kairos)
Change log: v0.5 — Aprobaciones (Admin only) added to the Fase 1 menu (§6). v0.6 — Security contract for account state (§4, §10): an inactive account is refused by the database, except reading its own profile; a pending forced password change is enforced by the app, not the database, by design. v0.7 — Configuración (Admin only) added to the Fase 1 menu (§6): the Admin-maintained lists used by the legajo, with their change history. v0.8 — Datos laborales (group E) are Admin only, at the database level (§3, §4): the Empleado no longer reads any group E value, their own included. v0.9 — Excel export in the security contract (§4): Admin only, built on the server from re-read data, always logged in the database before the file is returned, and never stored. v0.10 — Recibos de sueldo y firma (§11, Fase 2): employees see only their own receipts, signatures and evidence and nothing of a draft period; receipt writes only through SECURITY DEFINER functions; signature evidence append-only for every role; the signed PDF replaces the unsigned one; files only through 5-minute signed URLs; accounts with receipts cannot be purged; Admin-only receipt data in Admin-only modules. v0.11 — Carga de recibos (§11, TSM-F2-04): the service-role client is confined to two modules, the receipts privileged client exposing named storage operations only, called after the caller is authorized; the DNI check result cannot be bypassed: the server recomputes it on the stored bytes and an Admin confirmation must match it. v0.12 — Mis Recibos (§11, TSM-F2-05): the signing time is server time validated by the database; an employee signs only their own pending receipt in a visible period; the signature image is stored with a transparent background; the unsigned file is kept, not deleted, when an override or history row references it. v0.13 — Fase 2 close (TSM-F2-09A): §11 checked against the shipped behavior; the receipts module's named operations are listed in full (storing the signed PDF, and the signature-image operations); no rule change. v0.14 — CR-6 (§11): the signature is placed on the printed "Firma Empleado" spots found on the server, else at the bottom right of the last page; the stamp line is always at the bottom of the last page; spot detection and stamping are server-side only. v0.15 — CR-7 (§11): receipts have a type (sueldo / aguinaldo); the aguinaldo exists only in June and December, enforced by the database; one receipt per employee, period and type. v0.16 — CR-8 (§11): four receipt types (sueldo, vacaciones, aguinaldo, otro), every type in every month, one per account, period and type; receipts for every active account (Empleado or Admin) with a DNI in its legajo, each acting on its own receipts only as owner; Quitar of an unsigned, never-signed receipt outside a closed period, leaving one append-only `recibo_quitados` line; the controlled delete exception of history and overrides inside `recibo_quitar` only; no period after the current month (Argentina time). v0.17 — CR-9 (§11): "Descargar todos", an Admin-only ZIP route handler of a published or closed period, with the Admin's session client only, current receipts only (the signed file when signed), all or nothing. v0.18 — CR-10 (§11): who receives payslips: included by default, exclusion only of an account without receipts, enforced by the database under the same lock as receipt registration, every change in an append-only history; `purgar_cuenta` refuses an account named in that history or in `recibo_quitados` with a typed hint (TSM-CR10-FIX-01). v0.19 — In-app notifications (§12, TSM-F3-02): each account reads only its own notifications, an Admin included; created only by SECURITY DEFINER functions of the database; no free text or personal data; `purgar_cuenta` deletes the purged account's notifications, which are not evidence. v0.20 — Licencias (§13, TSM-F3-03): the state machine; writes only through SECURITY DEFINER functions; proofs and history append-only; reads of the employee's side filtered by owner besides RLS; an account named in a leave cannot be purged.

This document wins over `CLAUDE.md`, skills and prompts in any conflict. Changes require Luciano's approval and a version bump.

## 1. Product
- "Mi TSM" is the HR portal for Tecno San Martín.
- Modules: Legajo (Fase 1), Recibos de sueldo y firma electrónica (Fase 2), Licencias y ausencias (Fase 3), Comunicados internos (Fase 3).
- UI language: es-AR (voseo). All UI text lives in the copy module (`src/lib/copy/`). No hardcoded strings in components.

## 2. Stack
- Next.js App Router + TypeScript strict.
- Supabase: Postgres, Auth, Storage, RLS.
- Tailwind CSS.
- Vercel (production). No staging environment.
- Vitest (unit and integration) + Playwright (e2e).
- GitHub Actions CI: typecheck, lint, unit, build, integration (RLS), e2e. CI is the authoritative gate.
- Repo: https://github.com/lucianocribeiro/TSM-App

## 3. Roles
- **Empleado**: reads own legajo (groups A to D) and own documents; submits changes to own personal data (groups A to D) and uploads own documents, both of which take effect only after Admin approval. Does not see work data (group E, Datos laborales) at all, their own included. Never sees any other employee's data, rows or files.
- **Admin**: sees and manages all data; manages users and roles; edits all legajo data of any employee; uploads documents.
- No other roles exist. Adding one requires a Constitution change.

## 4. Auth and access
- Email + password only. No magic link, OAuth or SSO.
- Every table has RLS enabled. Default deny.
- Data isolation: an Empleado can never read or write another employee's rows or files (tables and storage).
- Work data (group E) is Admin only in the database: it is stored apart from groups A to D, and only an active Admin reads or writes it, so no table, view or function returns a group E value to an Empleado, not even their own. The lists it takes its values from (Configuración) are Admin only too.
- Feature reads and writes use the server client bound to the user session. The service-role client (`src/lib/supabase/admin.ts`) is confined to server-only modules that verify the caller is an active Admin before any privileged call (today, the account-management module `src/lib/admin/cuentas.ts`), plus system jobs and seeds. It is never reachable from a page, layout, client component or any other action. Lint enforces the restriction.
- Role checks exist both in RLS and in server-side guards (`requireRole`). App-level filters are layered on top of RLS where RLS is broader than the view's intent.
- Storage buckets are private. Access through signed URLs only.
- Excel export of legajo data is Admin only. The file is built on the server from data re-read with the Admin's session (the browser sends only the list's filters and an allow-listed field choice, never rows), and it is never stored. Every export is recorded in a database log, written only by a guarded function in the same request; if the log cannot be written, no file is returned. Only an active Admin reads the log, and nobody can change or delete it through the app.
- Account state is part of the security contract:
  - An inactive account is refused by the database, not only by the app: with an access token that has not expired yet, it reaches no table row, no storage object and no function, except reading its own profile (so the app can show why the session ended). An inactive Admin has no Admin rights left.
  - A pending forced password change is enforced by the app (the route guard and every Server Action), not by the database, by design: that user is the legitimate owner of the data, and the database treats them as any active user.

## 5. Core patterns
- Server Actions return `{ ok: true, data? } | { ok: false, error }`. Never throw user-facing errors across a Server Action boundary.
- Sensitive state transitions go through SECURITY DEFINER RPCs with explicit role guards and a fixed `search_path`.
- Migrations: inspect the real schema first, write only the delta, sequential numbering, never edit an applied migration.
- Database types regenerated after every migration.
- No secrets in the repo. Env values contain no `#` characters.

## 6. Menu (Fase 1)
- Mi Legajo (Empleado and Admin).
- Legajos (Admin only).
- Ausencias (Admin only): the monthly calendar of approved leaves (Fase 3).
- Aprobaciones (Admin only): the approvals inbox; also reached from the pending-approvals indicator.
- Usuarios (Admin only).
- Configuración (Admin only): the lists used by the legajo (Área, Puesto, Sucursal, Convenio, Tarea, Categoría) and their change history.
- Later phases add: Mis Recibos / Recibos, Licencias, Comunicados.

## 7. Brand and UI
- Visual style and layout follow the approved Claude Design prototype ("Gestión de Empleados"). The prototype defines style and structure only; fields and scope come from the PRD.
- Light and dark modes on every screen, switched with a manual toggle. Colors only through theme tokens.
- The sidebar shows only the TSM logo (`public/logotsm.png`) at the top. No tagline or subtitle.

## 8. Working model
- Luciano creates external accounts and projects and fills `.env.local` with credentials. He does not run commands or edit repo files.
- Claude Code builds: commits, pushes, opens PRs. It merges only through a versioned merge prompt (`TSM-Fx-MRG-NN`), merge commit only, never squash.
- Claude Code applies remote changes (migrations with `supabase db push`, remote Supabase settings) only through a versioned runbook prompt (`TSM-Fx-PUSH-NN`), after the related PR is merged, using credentials from `.env.local`. It never prints, logs or copies secret values, and never runs seeds or destructive commands against the remote project.
- Codex audits against this Constitution and the phase PRD. It writes no code.
- Every instruction to Claude Code or Codex is a versioned prompt relayed by Luciano. Prompts and audit reports are not stored in the repo.

## 9. Approval of employee changes
- Changes an Empleado makes to groups A to D, and documents an Empleado uploads, are stored as pending and do not replace the current value until an Admin approves them.
- While pending, the Empleado sees the current value plus their submitted value marked as pending.
- An Admin approves or rejects. A rejection carries a reason, which the Empleado sees.
- Admin changes apply directly, with no approval step.
- Pending items are surfaced to Admin by an in-app indicator. No email notifications in Fase 1.
- Every approval and rejection records who did it and when, and is kept as history.

## 10. Accounts: status and history
- Every account has an Estado de la cuenta: Activa or Inactiva.
- Accounts are never deleted as part of normal operation. They are deactivated, with a reason recorded (free text for now). Deactivating sets Estado de la cuenta to Inactiva.
- A user whose account is Inactiva cannot log in, and the database refuses any session of theirs that is still open (§4).
- History keeps naming who uploaded, changed, approved or rejected each item, including users whose account is Inactiva.
- Purge (permanent removal of the account, its legajo, documents and approval history) is an Admin action intended for test data. It requires typing the account's email to confirm.
- No user can deactivate or purge their own account.

## 11. Recibos de sueldo y firma
- An employee only ever sees their own receipts, signatures and signature evidence, and nothing of a `borrador` period. Enforced by RLS and storage policies.
- All writes to receipt tables go through SECURITY DEFINER functions with `search_path = ''`; no direct write policy for `authenticated`.
- Signature evidence (identity, date/time, signature version) is append-only and immutable, including for the service role.
- The signed PDF replaces the unsigned file; the replace step deletes the unsigned file only after the signed one is stored and its record committed. The unsigned file is kept (not deleted) when an override or history row references it, so that evidence keeps its file.
- The signature image is stored with a transparent background (only the strokes are opaque), so the stamp never hides receipt content.
- Receipt files are served only through 5-minute signed URLs, never through a Server Action response.
- Accounts with receipts cannot be purged (`ON DELETE RESTRICT`) until a retention rule exists (Fase 3).
- Admin-only receipt data (history, overrides, upload screens) lives in Admin-only modules under the ESLint rule and bundle check.
- **Service-role confinement.** The service-role client is obtained only in `src/lib/admin/cuentas.ts` and, for the receipts storage, `src/lib/recibos/cliente-privilegiado.ts` (plus system jobs and seeds). The receipts module exposes named operations only (signed upload URL, read stored bytes and remove an object, for receipts and for signature images; store the signed PDF; remove the files of a removed receipt (CR-8); orphan sweep), never the client. Every caller authorizes first (central guard, then role and ownership or path checks) and only then calls it. ESLint enforces the allowlist.
- **The DNI check cannot be bypassed.** Every registration recomputes the DNI check on the stored bytes. A failed or impossible check registers the receipt only with an Admin confirmation that matches the motivo computed in that same call, and that confirmation is recorded as an override. A client cannot turn a mismatch into a silent upload.
- **Receipt types (CR-7, CR-8).** A receipt is of one of four fixed types: sueldo, vacaciones, aguinaldo or otro. Every type is allowed in every month (CR-8 removed the June/December rule). A receipt's type never changes, enforced by the database for every role (the service role included). There is at most one receipt per account, period and type; each is signed, evidenced and replaced on its own.
- **Who receives receipts (CR-8).** Every active account, Empleado or Admin, and only with a DNI in its legajo (refused by the upload action and by `recibo_registrar`). An inactive account receives none. An Admin acts on their own receipts exactly as an Empleado does, as the owner and nothing more: their Mis Recibos reads are filtered by owner and visible period on the server (RLS lets an Admin read every row), and `recibo_firmar` and `firma_registrar` only ever act on the caller's own receipt and signature, so an Admin can never sign, or register a signature for, another account's receipt.
- **Who receives payslips (CR-10).** Every active account is included by default; an Admin can exclude one only while it has no receipt (any period, state or type), and include it again at any time, only through `recibo_inclusion_cambiar` (active Admin). A row in `recibo_exclusiones` is the exclusion (no API role can write it; an account reads only its own row, an Admin every row), so no account can change its own flag by any path. `recibo_registrar` refuses an excluded account (`cuenta_excluida`); both functions lock the account's profile row (FOR SHARE / FOR UPDATE), so an exclusion and an upload of the same account cannot both succeed. Every change writes one line to `recibo_exclusiones_historial`, append-only for every role and readable by Admins only. Excluded accounts are left out of every receipt list (Carga, Estado de firmas, the ZIP, the Legajos card) and get no Mis Recibos item. An account named in `recibo_exclusiones`, `recibo_exclusiones_historial` or `recibo_quitados` (as the account or the author) cannot be purged: `purgar_cuenta` refuses it before any delete (`cuenta_con_historial_recibos`), and the history is kept.
- **Quitar (CR-8).** An active Admin can remove a receipt only through `recibo_quitar`: refused in a closed period and when the receipt is signed or has any signature evidence (`recibo_firmas`, or a history version replaced while signed), since that evidence is the employee's. It removes the receipt, its history and its override evidence, and writes one line to `recibo_quitados` (who, when, whose, period, type, state at removal; no file, path or hash), append-only for every role and readable by no API role; the files are removed afterwards by the server, and a file that could not be removed is reported, never hidden as a success (the orphan sweep removes it later). `recibo_historial` and `recibo_overrides` stay append-only for every role: their DELETE is allowed only inside `recibo_quitar`'s own transaction, for the rows of that one receipt (a transaction-local setting naming the receipt, set and cleared by the function, plus the `recibo_quitados` line written at that transaction's time and the receipt still unsigned with no evidence). No other path (PostgREST, the service role outside the function, another receipt) can delete them.
- **Descargar todos (CR-9).** The period ZIP is served only by an Admin-only route handler (route map class admin, and the central Admin guard in the handler before any read), for a published or closed period. It reads with the Admin's session client only (RLS and the storage policies decide; no service role), only the current receipts (`public.recibos`: the signed file when signed, else the original; never a replaced version), and every file before the response starts: if any file cannot be read, no ZIP is produced. Entry names never carry an id, an email or a DNI; logs carry UUIDs only. The ZIP writer is server-only and kept out of every client chunk (ESLint and the bundle check).
- **No future periods (CR-8).** A period later than the current month in America/Argentina/Buenos_Aires cannot be created; `recibo_periodo_crear` refuses it (`periodo_futuro`), and the app refuses it first.
- **Signature placement (CR-6).** The signature is stamped on every printed "Firma Empleado" spot the server finds in the receipt's text (up to 10), just above its dotted line; when none is found, at the bottom right of the last page, and the Admin is told at upload. The stamp line (name, date, time) is always once at the bottom of the last page. Spot detection and stamping run on the server only, in the two PDF wrappers; nothing of them reaches a client bundle.
- **Signing.** An employee (CR-8: any active account, Empleado or Admin) can sign only their own pending receipt in a visible (published or closed) period, through a SECURITY DEFINER function that checks it. The signing time is server time: taken once by the server, stamped on the PDF and accepted by the database only within the last 2 minutes of its own clock, so the file and the evidence always agree.

## 12. In-app notifications (Fase 3)
- **In the app only.** Notifications are shown by the bell, for every active account. No email, push or any other channel.
- **Own notifications only, an Admin included.** An active account reads only the notifications addressed to it. This is the one table where an Admin does not read every row: the policy has no Admin branch, and server reads filter by the caller as well. An inactive account and an anonymous caller read none.
- **Created only by the database.** A notification is created only through `notificacion_crear`, which no signed-in or anonymous user can execute: only other SECURITY DEFINER functions call it, each behind its own role guard, in the same transaction as the event it reports. It refuses an unknown or inactive recipient (`destinatario_invalido`). No API role has a write grant or policy.
- **No free text, no personal data.** A row holds the recipient, a type, the id of the entity it refers to and two times. The text comes from the copy module by type; names, dates or any other detail are read from the entity when shown, under that entity's own rules.
- **Immutable but for the read mark.** The only change is marking a notification read, once, by its recipient; it never goes back to unread (`notificacion_inmutable`, for every role, the service role included). Marking another account's notification and an unknown one get the same refusal (`notificacion_no_encontrada`), so it does not tell whether it exists.
- **The purge deletes them.** No role can delete a notification, except `purgar_cuenta`, which deletes the purged account's own right before its profile, in the same transaction. This departs on purpose from the rule that an account with history is refused with a typed hint: notifications are not evidence, and a refusal would keep every account that ever got a general announcement from being purged. Every other refusal of `purgar_cuenta` stands, and a refused purge deletes nothing.

## 13. Licencias (Fase 3)
- **State machine.** A leave starts `pendiente` (asked) or `aprobada` (entered by an Admin for someone else). `pendiente` and `comprobante_pedido` go to `aprobada`, `rechazada` (an Admin) or `cancelada` (the owner); `pendiente` goes to `comprobante_pedido` (an Admin) and back when the owner attaches a proof. `aprobada`, `rechazada` and `cancelada` are final. Any other change is refused (`estado_invalido`).
- **Nobody decides on their own.** An Admin cannot approve, reject, ask for a proof on or enter their own leave (`licencia_propia`). Rejecting and asking for a proof carry a reason, which the employee sees.
- **Writes only through functions.** The leave tables have no write grant or policy for any API user. SECURITY DEFINER functions check the active account and the role first, and lock the active Admins' rows and then the employee's profile row before checking, so simultaneous requests of one account cannot overlap. After its creation only the state of a leave changes, only from those functions, and it is never deleted (`licencia_inmutable`, the service role included).
- **Append-only evidence.** Every creation and change of state writes one line to `licencia_historial`, in the same transaction. The history and `licencia_comprobantes` cannot be changed or deleted by any role.
- **Reads.** An active account reads its own leaves, proofs and history; an Admin reads all. Because of that Admin branch, every server read of the employee's side also filters by `empleado_id = caller`. Someone else's leave and an unknown one get the same refusal (`licencia_no_encontrada`).
- **Files.** Private bucket `licencias`, owner-first paths, PDF, JPG or PNG up to 10 MB, 5-minute signed URLs. Uploads use the caller's own session and only into the folder of a leave that takes proofs; no overwrite policy. A proof is registered only if its file is stored in the bucket (`archivo_inexistente`), whoever attaches it. The owner reads the files a proof of their own leave references; an Admin reads all.
- **Unregistered files (F3-04).** Whoever uploaded a file (the owner in their folder, or an Admin in someone else's) reads and removes it, with their own session, only while no proof references it. A registered proof is never removed, by anyone.
- **Register or delete, never both (F3-04).** Registering and deleting the same file are serialized by the database (both lock its `storage.objects` row and then look again), so a proof never ends up without its file.
- **The purge refuses.** An account named in a leave (as the employee or who entered it), a proof (who uploaded it) or the history (who acted) cannot be purged: `purgar_cuenta` refuses it before any delete, notifications included (`cuenta_con_licencias`).
