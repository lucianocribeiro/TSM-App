# PRD Fase 3 v0.9 — Licencias, comunicados y cierre de producción

| Field | Value |
|---|---|
| Project | APP - TSM — Portal "Mi TSM" (Tecno San Martín) |
| Phase | Fase 3 |
| Status | Draft (v0.9), created by `TSM-F3-02`, pieces described by `TSM-F3-02-FIX-01`, licencias in detail by `TSM-F3-03`, Mis licencias by `TSM-F3-04`, the Admin's side by `TSM-F3-05`, the calendar by `TSM-F3-06`, the comunicados schema by `TSM-F3-07`, the Comunicados screens by `TSM-F3-08`, the production security by `TSM-F3-09` |
| Sources | Prompts `TSM-F3-02` (Luciano's decisions for the phase), `TSM-F3-02-FIX-01` (the pieces) `TSM-F3-03` (licencias), `TSM-F3-04` (Mis licencias), `TSM-F3-05` (the Admin's side), `TSM-F3-06` (the calendar), `TSM-F3-07` (the comunicados schema), `TSM-F3-08` (the Comunicados screens) and `TSM-F3-09` (production security), PRD Fase 2 v1.5, Constitution v0.22 |
| Date | 01/01/2027 |

Change log: v0.9 — F3-09 in detail (§8): HTTP security headers, the Content-Security-Policy, the dependency audit and the lint rule of the Admin-only modules. v0.8 — F3-08 in detail (§4.7): the received list and the detail, the Admin's management, the publication and edition flow, the confirmations, the reads, the orphan sweep, the menu's unread count and the destinations of the two notifications (TSM-F3-08). v0.7 — F3-07 in detail (§4): audience, dynamic visibility, read by version, editing, deleting, attachments, the publication flow and the reminders for F3-08; Luciano's decisions of 30/12/2026; the `comunicado_editado` notification (TSM-F3-07). v0.6 — F3-06 in detail (§3.10): the monthly calendar of approved leaves, its filters and the «En licencia» card; Luciano's decisions: only Admins see the calendar, filters by Área, Sucursal and Tipo, approved leaves only (TSM-F3-06). v0.5 — F3-05 in detail (§3.9): the inbox with its filter and count, the Admin's detail, the legajo section and its form, and the Admin's sweep; Luciano's decision that entering a leave for someone lives in that person's legajo; the bell's counts follow the navigation (RF-36) and `licencia_pendiente` leads to the request (TSM-F3-05). v0.4 — F3-04 in detail (§3.8): screens, upload flow, messages, sweep and the policies for unregistered files; the destinations of the owner's leave notifications (TSM-F3-04). v0.3 — F3-03 in detail (§3.3 to §3.7): states and transitions, who can do what, notes and reasons, proofs, overlap, notifications and purge; Luciano's decisions on cancelling with a proof requested, the optional note and the mandatory reason; what F3-04 and F3-05 must keep (TSM-F3-03). v0.2 — the pieces F3-03 to F3-09 and F3-12 to F3-14 described (§2), no decision changed (TSM-F3-02-FIX-01). v0.1 — first draft: objective, pieces, Luciano's decisions on licencias, aprobación, comunicados, retención and notificaciones; the notifications infrastructure in detail (F3-02).

---

## 1. Objective

1. **Licencias y ausencias:** every active account asks for leave in the app and an Admin decides it.
2. **Comunicados internos:** announcements to every active account, an Área, a Sucursal or chosen people.
3. **Cierre de producción:** the technical review and the documented rules the portal needs to run in production.

In-app notifications (F3-02) serve the first two.

## 2. Pieces

| Piece | Content | Status |
|---|---|---|
| F3-01 | Email | **Out of the phase** (Luciano, 24/11/2026). No email of any kind in Fase 3 |
| F3-02 | In-app notifications: table, functions, bell for every active account (§5). F3-03 creates the first ones | Done |
| F3-03 | **Esquema de licencias:** leave types, requests, states (pendiente, comprobante pedido, aprobado, rechazado, cancelado), private bucket for the proofs, functions to ask, cancel, attach a proof, approve, reject, ask for a proof and enter a leave as Admin, and the notifications they create. Typed refusal in `purgar_cuenta` for the new tables (§3.3 to §3.7) | Done |
| F3-04 | **Empleado:** ask for a leave with an optional proof, attach it later while pending, cancel while pending, and their own history («Mis licencias») (§3.8) | Done |
| F3-05 | **Admin:** leave requests in the Aprobaciones inbox with a filter by type; approve, reject or ask for a proof; enter a leave on behalf of an employee (approved at once); notification to the employee. Updates the destinations of the leave notifications and how the badge updates on navigation (§3.9) | Done |
| F3-06 | **Calendario de ausencias:** monthly view of the approved leaves with filters by Área, Sucursal and Tipo, and the «En licencia» card in Legajos. Only Admins see it (§3.10) | Done |
| F3-07 | **Esquema de comunicados:** announcements, audience (every active account, an Área, a Sucursal or chosen people), attachments, a read record per account and version, the functions to publish, edit, delete and mark read, and the `comunicado_nuevo` and `comunicado_editado` notifications. Typed refusal in `purgar_cuenta` (§4) | Done |
| F3-08 | **Comunicados:** the Admin publishes; each account sees its list with read and unread ones and gets the notification. Updates the destinations of `comunicado_nuevo` and `comunicado_editado`, and adds the orphan sweep of the bucket (§4.7) | Done |
| F3-09 | **Seguridad de producción:** HTTP security headers with a strict Content-Security-Policy, full dependency audit, and the Admin-only lint rule on every employee screen (§8) | This piece |
| F3-10 | Database sizing | **No work:** 20 to 50 people, the database needs no special sizing |
| F3-11 | Handled by Luciano | **Out of the development scope** |
| F3-12 | **Retención:** documented rule (§6: the deactivated account is kept and nothing is deleted) and typed refusal in `purgar_cuenta` for the Fase 2 receipt tables, which today arrive as a raw 23503 error | To build |
| F3-13 | **Tests:** e2e of licencias and comunicados, and full regression | To do |
| F3-14 | **Cierre de fase:** full Codex audit, Constitution, final PRD Fase 3 and handoff documents | To do |

The pre-go-live checklist (PRD Fase 2 §11) is outside this phase.

## 3. Licencias y ausencias (Luciano's decisions)

### 3.1 The request
- Types: **Vacaciones, Salud, Examen, Matrimonio, Maternidad/Paternidad, Fallecimiento de familiar.**
- Full days only, from a date to a date (desde / hasta).
- The proof (comprobante) is optional for every type. It can be attached when asking or later, while the request is pending or a proof was requested.
- No vacation balance.
- Every active account can ask, Admins included.
- The employee can cancel while the request is neither approved nor rejected, also when a proof was requested.
- The employee can add an optional note when asking.

### 3.2 The decision
- An Admin decides. **An Admin does not approve their own request.**
- The Admin can approve, reject or ask for a proof.
- Asking for a proof notifies the employee. When they attach it, the request goes back to pending.
- Rejected is final (cerrado).
- Rejecting and asking for a proof need a reason, which the employee sees.
- An Admin can enter a leave on behalf of an employee; it is approved at once. It is done from that person's legajo (Luciano, F3-05).
- Requests arrive in the existing Aprobaciones inbox, with a filter by type.

### 3.3 States and transitions (F3-03)

Every change goes through a database function. Each creation and each change of state writes one history line: who, when, from, to and the reason if any.

| Function | Who | From | To | Notifies |
|---|---|---|---|---|
| `licencia_pedir` | Any active account, for itself | (new) | `pendiente` | `licencia_pendiente` to every active Admin but who asks |
| `licencia_cargar_admin` | An Admin, for another active account | (new) | `aprobada` | `licencia_aprobada` to the employee |
| `licencia_registrar_comprobante` | The owner | `pendiente` | (no change) | Nobody |
| `licencia_registrar_comprobante` | The owner | `comprobante_pedido` | `pendiente` | `licencia_pendiente` to every active Admin but the owner |
| `licencia_registrar_comprobante` | An Admin, someone else's | `pendiente`, `comprobante_pedido`, `aprobada` | (no change) | Nobody |
| `licencia_cancelar` | The owner | `pendiente`, `comprobante_pedido` | `cancelada` | Nobody |
| `licencia_aprobar` | An Admin, someone else's | `pendiente`, `comprobante_pedido` | `aprobada` | `licencia_aprobada` to the owner |
| `licencia_rechazar` | An Admin, someone else's | `pendiente`, `comprobante_pedido` | `rechazada` | `licencia_rechazada` to the owner |
| `licencia_pedir_comprobante` | An Admin, someone else's | `pendiente` | `comprobante_pedido` | `licencia_comprobante_pedido` to the owner |

`aprobada`, `rechazada` and `cancelada` are final. Anything else is refused (`estado_invalido`). An Admin can approve or reject even after asking for a proof. An owner deactivated in the meantime is not notified, and the request can still be closed.

### 3.4 Dates and overlap
- Past and future dates are allowed. `hasta` is never before `desde` (`fechas_invalidas`).
- A leave cannot share a day with another leave of the same account that is `pendiente`, `comprobante_pedido` or `aprobada` (`licencia_superpuesta`), also when an Admin enters it. Rejected and cancelled ones do not count. Of two simultaneous requests, only one gets in.
- After the creation, nothing of a leave changes but its state.

### 3.5 Notes and reasons
- The employee's note is optional; the Admin's reason is mandatory to reject and to ask for a proof (`motivo_requerido`). Up to 500 characters each.
- The reason is kept in the history and the employee sees it.

### 3.6 Proofs (comprobantes)
- Up to 5 per leave (`limite_comprobantes`), PDF, JPG or PNG, up to 10 MB each, in the private bucket `licencias`: `<empleado_id>/<licencia_id>/<uuid>.<ext>`.
- Order: the leave exists, the file is uploaded with the caller's own session, then it is registered. The database refuses to register a file that is not stored (`archivo_inexistente`), for the owner and for an Admin, and nothing changes: a request for a proof is only answered with a real file. Until it is registered, only who uploaded it (and an Admin) reads it.
- A registered proof is never overwritten or deleted. Files are read through 5-minute signed URLs.

### 3.7 Who can do what
- An Admin does not decide on, or enter, their own leave (`licencia_propia`).
- An account named in a leave, a proof or the history (as the employee, who entered it, who uploaded or who acted) cannot be purged (`cuenta_con_licencias`): «Esta cuenta tiene licencias y no se puede purgar.»

**For F3-04 and F3-05:**
- An Admin reads every leave under RLS, so **every read of the employee's side filters by `empleado_id = caller` too**. Otherwise an Admin would see everyone's in «Mis licencias».
- An unregistered file an Admin uploaded to someone else's leave is only removable by that Admin. F3-05 sweeps those (§3.9).

### 3.8 Mis licencias (F3-04)

For every active account, Admins included, on its own leaves. Menu entry «Licencias», after Mis Recibos (or in its place, for an account excluded from payslips).

- **List (`/mis-licencias`).** The caller's leaves, latest first by start date: type, dates, calendar days (both ends count), number of proofs and state, each state with its own mark. A leave with a proof requested is also announced at the top, with the Admin's reason. Empty: «Todavía no pediste ninguna licencia.».
- **Request.** Type, dates, optional note (500 characters, with a counter) and up to 5 optional files. The browser and the server check the same rules. The leave is created first; then each file is uploaded and registered. If some file fails, the leave stays and the screen says so: «La licencia se pidió, pero no pudimos subir N comprobantes. Podés adjuntarlos desde el detalle.».
- **Detail (`/mis-licencias/[id]`).** Dates, days, state, note, «Cargada por RR.HH.» when an Admin entered it (never who), the history with each reason, and the proofs as «Comprobante 1», «Comprobante 2»…, opened in a new tab with a 5-minute link. While `pendiente` or `comprobante_pedido`: attach a proof (up to 5) and cancel, with a confirmation. Otherwise read only. Someone else's leave gets the same 404 as an unknown one, for an Admin too.
- **Upload.** The flow of the legajo documents: the server gives a path, the browser sends the file straight to Storage with the user's session, and the server checks the stored type and size and registers it. A failed registration removes the file.
- **Refusals.** Each hint of §3.3 to §3.7 has its message; `licencia_superpuesta`: «Ya tenés una licencia pendiente o aprobada en esas fechas.».
- **Sweep.** Opening the list or a detail removes the caller's own uploads in their folder that were never registered and are older than 15 minutes, with their own session. It needs two storage policies: who uploaded a file reads it and deletes it while no proof references it.
- **Register or delete, never both.** Registering and deleting the same file are serialized by the database: whichever comes first wins, and the other is refused, so a proof always has its file.

### 3.9 The Admin's side (F3-05)

No migration: the screens use the functions of §3.3.

- **Inbox (`/aprobaciones`).** Change requests, documents and open leaves (`pendiente` and `comprobante_pedido`) of every account in one list, oldest first by when they were asked. Filter in the URL: «Todas» (default), «Cambios de legajo» (`?tipo=legajo`: change requests and documents) and «Licencias» (`?tipo=licencias`). A leave shows its type, dates, calendar days, state («Pendiente» or «Esperando comprobante») and number of proofs. The Admin's own is marked «Tu pedido» and has no actions: another Admin decides it.
- **Count.** The bell and the inbox add up change requests, documents and the `pendiente` leaves of other accounts. Those waiting for a proof and the Admin's own do not count.
- **Detail (`/aprobaciones/licencias/[id]`).** Any leave, in any state: the person, type, dates, days, state, note, who entered it if an Admin did, the history with who acted and each reason, and the proofs. People are shown by the name in their legajo, or their email; never an id.
  - `pendiente`: approve, reject, ask for a proof, attach a proof. `comprobante_pedido`: approve, reject, attach. `aprobada`: attach. `rechazada`, `cancelada` and the Admin's own: read only.
  - Approving asks for confirmation. Rejecting and asking for a proof need a reason (500 characters, with a counter).
- **Legajo.** The Admin's view of a legajo has a section «Licencias» with all of that person's, latest first, each leading to the detail. **«Cargar licencia» lives there** (Luciano's decision). It is not shown in the Admin's own legajo, which points to «Licencias» instead, nor for a deactivated account. If some file fails, the leave stays entered and the screen says so.
- **Proofs.** The upload flow of §3.8, in that person's folder and with the Admin's session. The Admin's Server Actions are separate from the owner's, which still reach only the caller's own leaves. A link is only signed for a registered proof of the leave asked for.
- **Sweep.** Opening the detail of someone else's leave removes the files that same Admin uploaded to it, never registered and older than 15 minutes.

### 3.10 Calendario de ausencias (F3-06)

Admin only and read only. No migration: an active Admin's RLS already reads every leave.

**Luciano's decisions:** only Admins see the calendar; it filters by Área, Sucursal and Tipo; it shows approved leaves only.

- **Page (`/ausencias`).** Menu entry «Ausencias», after Legajos, for Admins. It shows the `aprobada` leaves that share a day with the month, both ends included, those that start before it or end after it too. The current month and today are Argentina's.
- **People.** Shown by the name in their legajo, or their email; never an id. With the Área and Sucursal of their legajo. A deactivated account's leaves are shown, marked «Desactivada».
- **Wide screens (from 900px).** A row per person with a leave in the month, in the order of Legajos (surname, then name; those without a name last), and a column per day. A leave is one bar over its days, with a mark per type and its name, or its short form when it does not fit, and a legend. Weekends and today are marked. If the month does not fit, the grid scrolls inside its box with the names in view.
- **Narrow screens.** A list per person: «Tipo · desde – hasta (N días)», the whole leave's days.
- **Detail.** Each leave opens `/aprobaciones/licencias/[id]` (§3.9).
- **Filters.** Área and Sucursal offer the values of Legajos' filters; they combine. The month and the filters live in the URL (`?mes=AAAA-MM&area=…&sucursal=…&tipo=…`). A malformed or unknown value is ignored: the current month, or no such filter. «Limpiar filtros» keeps the month.
- **Empty.** «No hay ausencias aprobadas en este mes.»; with filters, «No hay ausencias aprobadas en este mes con esos filtros.».
- **«En licencia» in Legajos.** How many people with an active account have an approved leave that covers today. It opens the current month.

## 4. Comunicados internos (Luciano's decisions)

### 4.1 The rules (30/12/2026)
- An Admin publishes a title (up to 150 characters), a plain text (up to 10,000) and up to 5 attachments (PDF, JPG or PNG, 10 MB each).
- Audience: every active account (Admins included), an Área, a Sucursal, or chosen people.
- For everyone, an Área or a Sucursal the audience is **dynamic**: every active account that matches today sees it, also when it arrived after it was published, and stops seeing it when it no longer matches. For chosen people, only they do.
- An Admin can edit and delete after publishing. Any Admin can, not only who published.
- Editing leaves it unread for everyone and notifies again.
- Deleting removes it for everyone, with its attachments and its notifications. One internal line stays, shown on no screen: the title, the audience, who published it, who deleted it and when.
- It is marked read when opened. The Admin sees how many read it and who is missing.

### 4.2 Visibility and reads (F3-07)
- One database rule decides who sees an announcement, and the row policies, the files, the notifications and the read mark all use it. The Área and the Sucursal are compared with the ones of the legajo (`legajos_laborales.area_id`, `sucursal_id`: the same list items Legajos shows).
- A deactivated account sees nothing. An Admin reads every announcement, recipient and read.
- Nobody but an Admin sees who the other recipients are; each account sees only its own reads.
- The announcement's Área and Sucursal are work data (Constitution §4): no account reads them from the table. An Admin gets them from `comunicados_audiencia()`.
- A read belongs to a version. An announcement is read by a person when they have a read of its current version; the earlier ones are kept.

### 4.3 Functions (F3-07)

| Function | Who | Does | Notifies |
|---|---|---|---|
| `comunicado_publicar` | An Admin | Creates it at version 1, with its recipients and attachments | `comunicado_nuevo` to every active account that sees it then, but who publishes |
| `comunicado_editar` | An Admin | Replaces title, text and audience, adds and removes attachments, raises the version. Returns the paths of the removed files | `comunicado_editado` to every active account that sees it after the change, but who edits |
| `comunicado_borrar` | An Admin | Deletes it with all that hangs from it and writes the internal line. Returns the paths of its files | Nobody |
| `comunicado_marcar_leido` | Any active account that sees it | Records the read of the current version; again, it does nothing | Nobody |
| `comunicados_visibles` | Any active account | The ids of the announcements addressed to the caller | |
| `comunicados_audiencia` | An Admin | The Área or Sucursal of each announcement | |

Each is one transaction: it does everything or nothing. Someone who joins the audience later sees the announcement but gets no notification of it.

### 4.4 Publication flow
1. The server generates the announcement's id.
2. The Admin's browser uploads the attachments, with their own session, to `<id>/<uuid>.<ext>` in the private bucket `comunicados`.
3. One call to `comunicado_publicar` with that id and, for each attachment, its path and its name creates everything. A path that is not stored is refused (`archivo_inexistente`), and so is a name that is not valid (`nombre_adjunto_invalido`).

**The name (CR-12, Luciano's decision of 31/12/2026).** It is the one of the file the Admin chose, without its folder, up to 200 characters: the app cuts a longer one and keeps its extension. No slashes or control characters. It is never part of the path. The attachments from before CR-12 keep the text they were shown with («Adjunto 1 (PDF)»).

Editing works the same way with the existing id. The files whose paths `comunicado_editar` or `comunicado_borrar` return are deleted by the app afterwards; the database refuses to delete a file an attachment still names.

### 4.5 Purge
- An account that published, edited or deleted an announcement, or attached a file to one, is not purged: «Esta cuenta publicó comunicados y no se puede purgar.».
- One that only received or read them is: its recipient and read lines go with it.

### 4.6 Reminders for F3-08 (all applied, §4.7)
- An Admin reads every announcement through RLS, so **their own list of received ones must filter by `comunicados_visibles()`**.
- The orphan sweep of the `comunicados` bucket is added there: files uploaded and never published, and removed ones whose deletion failed. It deletes the files one by one, not several in one request, so it cannot block with an edit that attaches them.
- The announcement's Área and Sucursal come from `comunicados_audiencia()`; asking for those columns, or for `*`, is refused.
- Editing an announcement for chosen people needs them all active: someone deactivated since then has to be taken out first (`destinatario_invalido`).
- `comunicado_nuevo` and `comunicado_editado` led to Mi Legajo until its page existed.

### 4.7 Screens (F3-08)

**Menu.** «Comunicados» for every active account, after «Licencias», with the number of unread ones beside it (as Mis Recibos) and in the link's accessible name. Nothing is shown at zero or if the count cannot be read. It is read with each full page load, and again after opening an unread one, publishing, editing or deleting.

| Route | Who | What |
|---|---|---|
| `/comunicados` | Any active account | The ones addressed to the reader today, newest first: title, dates, number of attachments and a «Sin leer» mark. «N sin leer» above. An Admin sees here only their own too, and a link to manage |
| `/comunicados/[id]` | Any active account | The title, the dates, the plain text as it was written (no HTML, markdown or links) and the attachments |
| `/comunicados/gestion` | Admin | Every announcement: title, audience, dates, attachments and «Leído por X de Y» |
| `/comunicados/nuevo`, `/comunicados/[id]/editar` | Admin | The form |
| `/comunicados/[id]/lecturas` | Admin | Who read the current version, with the date, and who is missing |

- **Reading.** Opening an announcement marks its current version read. If that fails the page is shown all the same and it stays unread. One that is not addressed to the reader and one that does not exist give the same 404. An Admin can open any of them, from the management page; it is marked read only when it is addressed to them.
- **Attachments.** «Ver» opens a 5-minute signed URL in a new tab. Each one is shown with its real name, as plain text, in the detail, the edition and the management page (CR-12).
- **Never shown to who receives it:** who else got it, nor an Área or Sucursal.
- **«Leído por X de Y».** Y is the active accounts that see it today, the author included when the audience reaches them; X, how many of those read the current version. Someone who read it and no longer sees it is in neither.
- **Audience.** Área and Sucursal offer the items of Configuración, with the inactive ones a legajo still has. People are searched by name among the active accounts; without a name in the legajo, by the email.
- **Publishing.** The server gives the id and the paths, the browser uploads the files with the Admin's session, and one call publishes. The server first checks that every file is stored and is of the format its name says. If a file does not upload, nothing is published, the screen says which one, and the form keeps what was written. A retry uses the same id, so an attempt that was never answered cannot be published twice.
- **Editing.** The same flow with the existing id, after confirming: «Al guardar, el comunicado vuelve a quedar sin leer para todos y se avisa de nuevo.». The removed files are deleted after saving. A chosen person whose account was deactivated shows as «Desactivada», and has to be taken out before saving.
- **Deleting.** From the management page or the detail, after confirming: «Se va a borrar para todos, con sus adjuntos. No se puede deshacer.».
- **Sweep.** Opening the management page deletes, one by one and with the Admin's session, the files of the bucket that no attachment names and are older than 15 minutes. A failure is noted without paths or ids and never stops the page.
- **Notifications.** Both lead to the announcement. If it was deleted, or is no longer addressed to the reader, they lead to the list and not to a 404.

## 5. Notificaciones (F3-02)

In the app only. The rules are in Constitution §12.

- **RF-34. The bell.** Every active account has it, in the top right corner. It is not shown during a forced password change. The badge is the caller's unread count; for an Admin, added to the pending approvals it already counted. Above 9 it reads "9+"; the accessible name has the exact numbers.
- **RF-35. The panel.** The latest 20 notifications, newest first: the text of the type, the relative date and a mark on the unread ones. A click marks one read and goes to its page. "Marcar todas como leídas" shows while there is any unread. Empty: "No tenés notificaciones.". For an Admin, a line at the top keeps the pending approvals and leads to Aprobaciones.
- **RF-36. Freshness.** The bell is read when a page loads, when the panel opens and after marking. Its counts (unread, and an Admin's approvals) are also asked again when moving to another page (F3-05). There is no polling: on a page left open, they do not change by themselves.

| Type | Recipient | When (later pieces) | Leads to |
|---|---|---|---|
| `licencia_pendiente` | Admins | A new request, or a proof was attached | The request in Aprobaciones |
| `licencia_aprobada` | Who asked | The request was approved | The leave in Mis licencias |
| `licencia_rechazada` | Who asked | The request was rejected | The leave in Mis licencias |
| `licencia_comprobante_pedido` | Who asked | An Admin asked for a proof | The leave in Mis licencias |
| `comunicado_nuevo` | Who sees the announcement then, but who publishes | It was published | The announcement |
| `comunicado_editado` | Who sees the announcement after the change, but who edits | It was edited | The announcement |

**F3-04 set the ones of the leave's owner, F3-05 the Admins' and F3-08 the last two** (`destinoDe` in `src/lib/notificaciones/tipos.ts`). `entidad_id` has no foreign key: it points to a leave or to an announcement (F3-07).

## 6. Retención (F3-12, Luciano's decision)

A deactivated account is kept. Nothing is deleted. F3-12 documents the rule.

## 7. Out of scope

- Email of any kind (F3-01), RF-24 of Fase 2 included.
- Vacation balance; leave by hours or half days.
- The pre-go-live checklist.
- F3-11.

## 8. Seguridad de producción (F3-09)

No migration, and nothing on the screens changes.

- **Headers, on every response:** `Strict-Transport-Security` (two years, subdomains, no `preload`), `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` with what the app does not use turned off, and `Cross-Origin-Opener-Policy`. The framework's name is no longer sent, and the browser's source maps are not published.
- **Content-Security-Policy, enforced:** scripts only with a nonce made for each request; the Supabase project is the only other origin (uploads, images and PDF previews). Rules in the Constitution §15. Every route was already rendered per request, so the nonce changed none. The theme needs no script: the server writes it in the HTML. The only inline script of our own keeps zod from trying `eval` when it loads.
- **Optimized images (`/_next/image`):** an explicit policy of their own, with no nonce, scripts or frames, also on the route's error responses.
- **PDF preview in Aprobaciones:** an `<iframe>` in place of an `<object>`, which the policy refuses. A browser with no PDF viewer keeps the text that says to download the file.
- **Dependencies:** `npm audit` went from 3 findings (1 high, 2 moderate, all in development tools) to 0 with patches only.
- **Admin-only modules:** the lint rule covers every screen and module an Empleado reaches (Mis licencias, the notifications, the login and the password change were missing), and refuses the Admin's leave modules too. `check:bundle` looks for every Admin text in every route an Empleado reaches.

## 9. Definition of Done

As in PRD Fase 2 §9, with the migrations applied through `TSM-F3-PUSH-NN`.
