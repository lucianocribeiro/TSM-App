# PRD Fase 2 v1.5 — Recibos de sueldo y firma electrónica

| Field | Value |
|---|---|
| Project | APP - TSM — Portal "Mi TSM" (Tecno San Martín) |
| Phase | Fase 2 |
| Status | Cerrado (final, v1.0, TSM-F2-09A, 24/11/2026; v1.1 adds change request CR-6 and v1.2 change request CR-7, 25/11/2026; v1.3 change request CR-8, 26/11/2026; v1.4 change request CR-9 and v1.5 change request CR-10, 27/11/2026). Approved by Luciano 06/11/2026; committed as `docs/prd-fase-2.md` by `TSM-F2-02` |
| Sources | TSM-DEV-F2-BRIEF v1.0, TSM-HANDOFF-F1-DEV v1.0, TSM-HANDOFF-F1-PM v1.0, Luciano's answers 06/11/2026 (Q1–Q14, P1, P2) |
| Date | 06/11/2026 |

Change log: v1.5 — CR-10 (Luciano's decisions 27/11/2026): Configuración → "Recibos de sueldo" chooses which active accounts receive payslips (RF-33): included by default, an account with any receipt cannot be excluded, an excluded account has no Carga row, no Mis Recibos and cannot get a receipt, and every change is recorded; RF-28 recipients are now the included accounts; an account with receipts history (exclusions or removed receipts) cannot be purged, with its own message (TSM-CR10-FIX-01). v1.4 — CR-9 (Luciano's decisions 26–27/11/2026): "Descargar todos" in Estado de firmas, one flat ZIP with every current receipt of a published or closed period (RF-32; closes Log item `recA8tyy9l94XvevP`). v1.3 — CR-8 (Luciano's decisions 26/11/2026): four receipt types (Sueldo, Vacaciones, Aguinaldo, Otro), every type in every month, one receipt per type (RF-25 rewritten); Quitar an unsigned, never-signed receipt (RF-26); the DNI check reads every page and warns with the page numbers when a page has another DNI (RF-27); Admins have receipts too, and no account without a DNI gets one (RF-28, supersedes the "Admins never get a row" part of RF-05); no period after the current month (RF-29); the Admin's "Ver" opens in a new tab (RF-30); "Nuevo período" sits on the Carga / Estado de firmas tabs row (RF-31). v1.2 — CR-7 (Luciano's decisions 25/11/2026): the aguinaldo (SAC) receipt in June and December (RF-25): a second, optional receipt per employee, signed on its own, counted only once uploaded; CR-6 known limitation recorded under RF-17; "Purga controlada de los datos de prueba" added to the pre-go-live list (section 11). v1.1 — CR-6 (Luciano's decisions 25/11/2026): the signature goes on the receipt's printed "Firma Empleado" spot(s), found by the server, just above the dotted line; every spot found is signed; label variants accepted; with no spot, the bottom right of the last page and a notice to the Admin at upload; the stamp line stays at the bottom of the last page (RF-17). v1.0 — Fase 2 closed (TSM-F2-09A, Luciano's decisions 24/11/2026): status Cerrado; RF-24 (email) moved out of Fase 2 to after Fase 3 (section 8, Log `rec9TopAVDUjhhhj3`); the ZIP bulk download listed as a Log item after Fase 2 (`recA8tyy9l94XvevP`); "Entregado en Fase 2" and "Pendientes antes de la salida a producción" added (sections 10 and 11); no requirement of the delivered pieces changed. v0.10 — end-to-end and isolation tests (TSM-F2-08): one continuous receipts journey in e2e and an isolation suite for the gaps of the earlier suites; tests only, no bug found. v0.9 — Estado de firmas built (TSM-F2-06): a second view of Recibos at `/recibos/estado`, on the same period as Carga; rows are the active Empleados plus any account with a receipt in the period (tagged Inactiva when deactivated); the receipt detail (current file, signature evidence, DNI overrides, replaced files); the "Recibos sin firmar" card counts distinct employees with a pending receipt in a published or closed period, deactivated accounts included, drafts never; no migration. v0.8 — Mis Recibos built (TSM-F2-05): "Ver" opens the PDF in a new tab (no download offered before signing); signing time is server time checked by the database within 2 minutes; the signing statement; the stamp name comes from the legajo; a minimum drawing for a signature; the signature is stamped with a transparent background. v0.7 — Carga de recibos built (TSM-F2-04): rows are active Empleado accounts only; replaced files stay in storage; no period deletion; the receipts screen's functions run for at most 30 seconds. v0.6 — libraries chosen (TSM-F2-07): `unpdf` for the DNI text check and `@cantoo/pdf-lib` for the signature stamp, server-only; signature drawing and drag-and-drop use no library. v0.5 — storage defined (TSM-F2-03): two private buckets, `recibos` (PDF, 10 MB) and `firmas` (PNG, 1 MB), owner-first path layouts enforced by the database. v0.4 — approved; employee notification is a pending-receipts counter on the Mis Recibos menu item (no new notifications table); dependency security update added as the first piece. v0.3 — P1 closed (view before signing, download after); P2 closed (signed PDF replaces the unsigned file). No open items. v0.2 — decisions Q1–Q14 applied; two items left open for clarification (**[P1]** view before signing, **[P2]** keep original after signing). v0.1 — initial draft.

---

## 1. Objective

Admins upload salary receipts by period. Each employee views, downloads and electronically signs only their own receipt. Admins track signed versus pending. Built on the Fase 1 auth, role and data-isolation foundation.

## 2. Roles

- **Admin:** creates, publishes, closes and re-opens periods; uploads and replaces receipts; sees status for every employee; sees receipts and employees' registered signatures.
- **Empleado:** sees only their own receipts and their own signature. Never another employee's receipt, signature or file. Enforced by RLS and storage policies, not only in the app.

## 3. Concepts

- **Período:** a month (MM/AAAA). States: borrador → publicado → cerrado. A closed period can be re-opened by an Admin (logged).
- **Recibo:** one PDF per employee per period, in private storage.
- **Firma registrada:** the employee's drawn signature, captured once, stored per employee, versioned. Visible to the employee and to Admins.
- **Firma de recibo:** stamping the current registered signature onto the receipt with date and time.
- **Recibo firmado:** the stamped PDF. It replaces the unsigned file in storage; the unsigned file is not kept.

## 4. Functional requirements

### 4.1 Períodos
- RF-01. The Admin creates a period by choosing month and year. One period per month. New periods start in **borrador**.
- RF-02. **Publicar.** Employees see nothing of a period until the Admin publishes it. Receipts uploaded to an already published period become visible on upload. Visibility drives the employee's pending counter (RF-23) and, after Fase 3, one email per newly visible receipt (RF-24, out of Fase 2: section 8).
- RF-03. **Cerrar.** A closed period accepts no uploads or replacements. Employees can still view and sign.
- RF-04. **Reabrir.** An Admin can re-open a closed period. Who and when is logged and shown in the period history.
- There is no period deletion. A period created by mistake stays as an empty borrador, which no employee sees.

### 4.2 Carga de recibos (F2-04)
- RF-05. One screen "Carga de recibos". The Admin picks the period and sees one drop slot per employee, all on the same screen, no navigation between employees. Rows are the accounts with role Empleado and an active account only: Admins never get a row, and a deactivated account gets no row and cannot receive a receipt (reactivate it first). **CR-8 (RF-28): every active account, Empleado or Admin, has a row; inactive accounts still have none.**
- RF-06. Each slot shows the employee's name and state: sin recibo / cargado / firmado.
- RF-07. Server-side validation: PDF only, max 10 MB (Fase 1 documents pattern).
- RF-08. **DNI check.** On upload, the server extracts the PDF text and looks for the employee's DNI as stored in their legajo (7 or 8 digits), ignoring dots, spaces and hyphens. Outcomes:
  - Found: upload proceeds.
  - Not found: the Admin gets a message explaining that the employee's DNI was not found in the file, and chooses **Aceptar** (upload anyway) or **Rechazar** (discard the file).
  - Text cannot be read (for example a scanned PDF) or the employee has no DNI loaded: the Admin gets a message explaining that the DNI could not be verified and why, and chooses Aceptar or Rechazar.
- RF-09. **Override evidence.** Every Aceptar after a failed or impossible DNI check is recorded: Admin, date and time, receipt, and reason (no encontrado / no verificable / sin DNI cargado). Shown in the receipt history.
- RF-10. **Replacement.** If the employee already has a receipt in the period, the Admin gets an alert that the existing receipt will be replaced and confirms or cancels. On confirm, the previous file moves to the receipt history (not visible to the employee) and the new one becomes current. Replaced files stay in storage: the history references them.
- RF-11. **Replacing a signed receipt.** Allowed, with the same alert stating that the receipt is already signed and that the employee will have to sign again. The signed file and its signature record stay in the history. The new receipt starts as pendiente.
- RF-12. Uploads that fail after the file reaches storage leave no orphan file (Fase 1 lazy sweep pattern).

### 4.3 Mis Recibos (F2-05)
- RF-13. The employee sees their receipts from published periods, newest first, with state pendiente de firma / firmado.
- RF-14. Before signing, the employee can view the receipt but not download it. Download is enabled once signed. All file access through 5-minute signed URLs, never through a Server Action response (Vercel ~4.5 MB limit).
  - "Ver" opens the PDF in a new browser tab through a 5-minute signed URL served inline (works on phones; no embedded viewer). Before signing the app offers no download button. A browser can still save a file it displays: the rule is about what the app offers, not a technical lock. After signing, "Descargar" serves `Recibo-MM-AAAA.pdf`.
- RF-15. **Register signature.** The first time the employee signs, they draw their signature (mouse or touch, usable at 390 px) and confirm it.
  - An empty signature is refused: "Guardar firma" stays disabled until the drawing has at least 150 px of stroke and 400 px of ink (CSS pixels); "Borrar" clears it. The server also checks the image: PNG, at most 1 MB, between 100 × 40 and 2000 × 1000 px.
- RF-16. **Redraw.** The employee can redraw their signature at any time. Receipts already signed do not change. Previous signature versions are kept as evidence, not deleted.
- RF-17. **Firmar recibo.** The button stamps the current registered signature on the receipt (where: CR-6 below), with date and time (America/Argentina/Buenos_Aires) and the employee's name. Signature is in conformity only (no disconformidad option).
  - **Signature spot (CR-6, 25/11/2026).** TSM's receipts print a "Firma Empleado" label under a dotted line. The app does not write that label: the server finds it in the PDF's text and stamps the signature just above the dotted line, centered over the label. The employee only clicks "Firmar"; there is no dragging or manual placement.
    - Every spot found is signed with the same saved signature, in one click (for example the original and the duplicate copy), up to 10 spots, ordered by page, top to bottom, left to right.
    - Label variants: case-insensitive, with or without accents, "Firma Empleado" or "Firma del Empleado", also when the words are separate text pieces on one line (not across two lines).
    - The dotted line is the nearest text line made only of dots, dashes, underscores or similar (at least 5), above the label, overlapping it horizontally, at most 36 pt away. Without one (for example a drawn line), the signature sits just above the label. It never leaves the page.
    - **No spot found** (or the text cannot be read): the signature goes at the bottom right of the last page, as before, and the Admin is told at upload: "No encontramos el lugar de firma («Firma Empleado») en el recibo de {nombre}. Si se firma así, la firma va a quedar abajo a la derecha de la última página. Podés reemplazar el archivo si hace falta." with an "Entendido" button. It is shown after the DNI and replacement dialogs, never instead of them, and never blocks the upload or the signing.
    - The stamp line stays where it was: once, at the bottom of the last page (24 pt from the bottom, right-aligned at 36 pt), whatever happens with the signature images.
    - Receipts already signed do not change.
    - **Known limitation (CR-6, checked on TSM's real 09/2026 receipt).** The detector reads dotted **text** lines only. When the line above the label is a drawn line (a vector path, as on TSM's real receipt), it is not detected: the signature sits at the label's baseline + font size + 2 pt, which on that receipt lands just above the drawn line. Detecting drawn lines would be a later change.
  - The confirmation shows the statement "Al firmar, confirmás que recibiste este recibo de sueldo." (Luciano may adjust it) and the current signature.
  - The signature is stamped with a transparent background (only its strokes are opaque), so it never hides receipt content. The drawing is exported that way, and the server refuses a signature image without an alpha channel.
  - The stamp line: "Firmado electrónicamente por {nombre} el {dd/mm/aaaa} a las {HH:mm} (hora de Argentina)".
  - The name is the legajo's names and surname (Datos personales); when both are empty, a fixed text ("la persona titular de la cuenta (sin nombre en el legajo)"); never an id or an email.
  - The signing time is taken once on the server, stamped on the PDF and passed to the database, which accepts it only within the last 2 minutes of its own clock (5 seconds of clock skew allowed ahead). The PDF and the evidence always show the same time.
- RF-18. A signed receipt cannot be signed again.

### 4.4 Estado de firmas (F2-06)
- RF-19. Admin view per period: each employee with state sin recibo / pendiente / firmado, signature date and time, filters by state, counts per state.
- RF-20. The Admin can view and download each current receipt and the history of replaced files.
- RF-21. No raw id in any status or history view: name, else email, else "Usuario no disponible".
- **Location (TSM-F2-06).** A second view of Recibos at `/recibos/estado` ("Carga" | "Estado de firmas", the same period selection carried between them). The route is Admin only in the route map and under the `/recibos` Admin guard.
- **Who appears.** Every active Empleado (as in Carga), plus any account that has a receipt in the period even if it is now deactivated, shown with an "Inactiva" tag, so no receipt is hidden. Each row: name, state (Sin recibo / Pendiente / Firmado), signature date and time (dd/mm/aaaa HH:mm, Argentina time) and a Detalle action. Counts per state and a filter by state. A draft period shows "Los empleados todavía no ven este período".
- **Detalle of a receipt.** Current file (Ver in a new tab, Descargar), signature evidence when signed (date and time, signature version, the registered signature image on a white backdrop, since it is transparent), DNI overrides (motivo, who, when) and replaced files, newest first (who replaced, when, state at replacement, signed date when it was signed, Ver / Descargar). Descargar names the file `Recibo-{Apellido}-{MM}-{AAAA}.pdf` (ASCII only), with `-reemplazado-{n}` for a replaced file (1 = the first one replaced).
- **Reads.** All with the Admin's session client (RLS decides); files and signature images through 5-minute signed URLs from the same client. An email (the display-name fallback) exists only in Auth, so for people without a name in the legajo it is looked up through the account module, as Carga de recibos does. No migration.

### 4.5 KPI "Recibos sin firmar" (Legajos)
- RF-22. Card on the Legajos list: number of employees with at least one unsigned receipt in a published period, across all periods. Only KPI card on that screen.
- **Definition (TSM-F2-06).** Distinct employees with at least one receipt in `pendiente` in a `publicado` or `cerrado` period, any period, deactivated accounts included (they still owe a signature). Drafts never count. Zero is shown as 0. The card links to Estado de firmas. It loads apart from the list, so a slow or failed count never holds or breaks the Legajos list (a failure shows a short note in its place). The count pages through the pending receipts (1000 rows per request).

### 4.6 Notificaciones
- RF-23. In-app notice: the "Mis Recibos" menu item shows a counter with the number of the employee's receipts that are visible and unsigned. It is derived from the receipts data; there is no notifications table. The existing Admin bell (Aprobaciones) is not changed.
- RF-24. Email notification: moved out of Fase 2 to after Fase 3 (24/11/2026); see section 8. RF-23 is the only notification Fase 2 delivers.

### 4.7 Tipos de recibo (CR-7, 25/11/2026; CR-8, 26/11/2026)
- RF-25. **Tipos de recibo (CR-8).** A fixed list of four types: **Sueldo, Vacaciones, Aguinaldo, Otro** (full names "Recibo de sueldo", "Recibo de vacaciones", "Recibo de aguinaldo (SAC)", "Otro recibo"; display order as listed). **Every type is allowed in every month** (the June/December rule of CR-7 is removed). An account can have several receipts in the same period, **each of a different type**, never two of the same type (the database enforces it). The type of a receipt never changes. Everything below that CR-7 said for the aguinaldo applies to every type: each receipt is signed on its own, only uploaded receipts count as pending, and the DNI check, replacement, "sin lugar de firma" notice, view before signing, download after signing, detail and history are the same.
  - Carga (CR-8): each account row lists one line per existing receipt (type, state Cargado / Firmado, "Ver", "Reemplazar", "Quitar"), then **"Agregar recibo"** with a type dropdown showing only the types not yet used for that account in the period (Sueldo first and preselected when free) and the drop zone / "Elegir archivo". A row without any receipt shows "Sin recibo".
  - Mis Recibos (CR-8): each receipt is its own item, labelled with its full name and period ("Recibo de vacaciones MM/AAAA"), newest period first, then by type order. Downloads: `Recibo-MM-AAAA.pdf` (Sueldo), `Recibo-Vacaciones-MM-AAAA.pdf`, `Recibo-Aguinaldo-MM-AAAA.pdf`, `Recibo-Otro-MM-AAAA.pdf`; Admin downloads `Recibo-{Apellido}-…` with the same parts, `-reemplazado-{n}` for history.
  - Estado de firmas (CR-8): each account shows every receipt it has in the period with type, state and signed date and time; a missing **Sueldo** shows "Sin recibo"; missing receipts of other types are not shown. Counts: Sueldo as before (Firmados / Pendientes / Sin recibo), plus one line per other type present in the period (Firmados / Pendientes). Filters match any type. The Detalle title names the type.
  - Out of scope (CR-8): free-text labels, two receipts of the same type, signing several receipts with one click.
  - *Superseded by CR-8, kept for the record (CR-7):* in **June and December** periods, each Empleado can have a **second, optional receipt: the aguinaldo**. Other months: only the salary receipt.
  - Names on screen: **"Recibo de aguinaldo (SAC)"**; the existing one is **"Recibo de sueldo"**.
  - Each receipt is **signed on its own**: its own "Firmar" button, its own signature evidence and its own stamp (the CR-6 spot detection and the stamp line apply to each).
  - An aguinaldo that was never uploaded shows as **"Sin recibo"** but is **not** pending: it does not count in the Mis Recibos counter, the "Recibos sin firmar" card or any pending count. Once uploaded and not signed, it counts like any pending receipt.
  - Everything else is the same as the salary receipt: the DNI check with Aceptar / Rechazar and override evidence, the CR-6 "sin lugar de firma" notice, replacement with history (a signed replacement warns that it must be signed again), view before signing, download after signing, the Admin detail and history.
  - Carga: in June and December each employee row has two slots ("Recibo de sueldo" and "Recibo de aguinaldo (SAC)"), each with its own drop zone, state, "Ver" and dialogs; other months one slot. The aguinaldo is refused outside June and December, in the upload action and in the database.
  - Mis Recibos: each receipt is its own item ("Recibo de sueldo MM/AAAA", "Recibo de aguinaldo (SAC) MM/AAAA"), newest period first and, within a period, sueldo before aguinaldo. Downloads: `Recibo-MM-AAAA.pdf` and `Recibo-Aguinaldo-MM-AAAA.pdf`.
  - Estado de firmas: in June and December each employee shows both types with their state and signing time; the counts line is the sueldo one, plus a separate aguinaldo line (Firmados / Pendientes / Sin recibo); filters match either type; the Detalle title names the type. Admin downloads: `Recibo-{Apellido}-MM-AAAA.pdf` and `Recibo-{Apellido}-Aguinaldo-MM-AAAA.pdf` (`-reemplazado-{n}` for history).
  - Out of scope: an aguinaldo in other months (for example a final settlement) and signing two receipts with one click.

### 4.8 Ajustes de recibos (CR-8, 26/11/2026)
- RF-26. **Quitar.** The Admin can remove an uploaded receipt, after a confirmation ("¿Quitar este recibo? Se borra el archivo y su historial. Esta acción no se puede deshacer."): allowed while the period is Borrador, and in a Publicado period when the receipt is not signed; **refused** when the receipt is signed or was ever signed (any signature evidence, including versions replaced later: it is the employee's evidence) and in a Cerrado period. When not allowed, the button is disabled with the reason. Quitar deletes the receipt, its replacement history, its DNI override evidence and all its files (current and replaced). Only one internal line is kept, shown to nobody: who removed it, when, whose receipt, which period, which type and the state at removal (Borrador / Publicado sin firmar); no file, file name, hash or content. If some file cannot be deleted after the database step, the Admin is told "El recibo se quitó, pero quedaron archivos por borrar" (the orphan sweep removes them later); never a false success.
- RF-27. **DNI on every page.** The DNI check reads every page. A page that shows a labelled DNI ("DNI", "D.N.I.", "Documento" or "CUIL" followed by the number) different from the account's gives the same warning as RF-08 with Aceptar / Rechazar, naming the pages ("En la página 2 del archivo hay un DNI que no es el de {nombre}…"; page numbers only, no DNI values). Aceptar records the override evidence with the existing reason "no encontrado". With no different DNI, the account's DNI on any page is "found", and no DNI at all is "not found", as before. Unlabelled numbers (amounts, the employer's CUIT, dates) never count as a DNI.
- RF-28. **Admins have receipts too.** Every active account, Empleado and Admin, has a row in Carga and in Estado de firmas, counts on the "Recibos sin firmar" card, and sees **Mis Recibos** (menu item with its counter), where it views, signs and downloads **only its own** receipts, as an Empleado does. An Admin can upload their own receipt. An Admin can never sign, or register a signature for, another account's receipt (checked in the database). **CR-10 (RF-33): only accounts included in payslips** (the default) have a row, Mis Recibos and receipts. **An account without a DNI in its legajo cannot get a receipt** (Empleado or Admin): its row says "Falta el DNI en el legajo" and has no upload controls; the upload action and the database refuse it.
- RF-29. **No future periods.** A period later than the current month (Argentina time) cannot be created: the month picker does not offer it, the action refuses it and so does the database. The current month and earlier months are allowed.
- RF-30. **"Ver" in a new tab (Admin).** Every Admin "Ver" of a receipt (Carga, and the Detalle in Estado de firmas, history versions included) opens in a new tab, with no opener and no referrer. The tab opens at the click and receives the signed URL when it arrives; on failure it closes and the error is shown.
- RF-31. **"Nuevo período" placement.** The button sits on the row of the Carga / Estado de firmas tabs, aligned right, on the Carga view; at 390 px it wraps below the tabs, full width.

### 4.9 Descargar todos (CR-9, 27/11/2026)
- RF-32. **"Descargar todos".** An Admin-only button in Estado de firmas, next to the period selector, downloads every receipt of the period in one ZIP.
  - Available for **Publicado** and **Cerrado** periods only; for a Borrador it is disabled with "Disponible cuando el período esté publicado", and for a period without receipts with "No hay recibos en este período".
  - Contents: for every account and every receipt type, the **current** receipt only (no replaced versions). Signed: the signed file. Not signed: the original file, with `-sin-firmar` in its name. All types in one **flat** ZIP (no folders), stored without compression (PDFs are already compressed).
  - Entry names: `{Apellido}-{Nombre}-{Tipo}-{MM}-{AAAA}.pdf`, `-sin-firmar` before `.pdf` when not signed; Tipo is Sueldo, Vacaciones, Aguinaldo or Otro; ASCII only (accents dropped, spaces and symbols to `-`); a repeated name gets `-2`, `-3`…; never an id, an email or a DNI; without a name in the legajo, the display fallback "Usuario-no-disponible". ZIP name: `Recibos-{MM}-{AAAA}.zip`.
  - **All or nothing:** if any file cannot be read, nothing is downloaded and the Admin sees "No pudimos leer todos los archivos del período, así que no se descargó nada. Probá de nuevo."
  - While it is prepared the button shows "Preparando el ZIP…"; the page stays where it is and the file is saved with the ZIP name.
  - Delivery: an Admin-only route handler (`GET /recibos/descargar/{periodoId}`), with the Admin's session (no service role), reading every file before it starts the response and then streaming the ZIP (Vercel's 4.5 MB response cap applies to buffered responses, not streamed ones). Downloads are not logged in the database.
  - Out of scope: downloads for Empleados, several periods at once, replaced versions, a download log, compression.

### 4.10 Cuentas que reciben recibo (CR-10, 27/11/2026)
- RF-33. **Cuentas que reciben recibo.** A new Admin-only screen **Configuración → "Recibos de sueldo"** (`/configuracion/recibos`, a second view of Configuración next to "Listas") lists every **active** account (Empleado and Admin) with its role and a switch **"Recibe recibo"**.
  - **Default: included.** Every existing account and every account created later receives payslips unless an Admin excludes it.
  - **An account with any receipt cannot be excluded** (any period, any state, any type): its switch stays on and disabled with "Esta cuenta tiene recibos y no puede ser excluida."; the database refuses it too.
  - Excluding asks first ("¿Excluir a {nombre} de Recibos? No va a tener fila en la carga de recibos."); including does not. Success and errors show on the row; the switch only moves once the change is saved.
  - An **excluded** account: no row in Carga; no receipt can be registered for it (the upload action and the database refuse it); no **Mis Recibos** menu item (visiting `/mis-recibos` shows the usual empty state); not in Estado de firmas, the ZIP or the "Recibos sin firmar" card (it has no receipts, so it never counts as "Sin recibo").
  - An excluded account can be **included again** at any time.
  - Every include / exclude is **recorded** (who, when, which account, include or exclude), append-only, Admin only. A change that changes nothing (exclude an excluded account) records nothing.
  - **Purge (TSM-CR10-FIX-01).** An account named in this history (excluded, included again, or the Admin who changed it), or in a removed-receipt line (CR-8), cannot be purged, like an account with receipts: the history is kept, and the Admin sees "Esta cuenta tiene historial en Recibos y no se puede purgar."
  - Out of scope: excluding accounts that have receipts, per-type inclusion, bulk changes.

## 5. Signature evidence

Recorded per signed receipt, readable by Admins and by the signing employee only:
- Identity of the signer (stored as user id, displayed as name), with role and ownership checked at signing time.
- Date and time of signature (server time, stored in UTC, shown in Argentina time).
- Which registered signature version was used.

Written only through a SECURITY DEFINER function with `search_path = ''`, executable only by the employee for their own receipt. Not editable or deletable afterwards through the app. No third-party certificate (TSM's lawyer confirmed, per brief). No file hash and no IP recorded.

## 6. Data and security

- New tables (names final in TSM-F2-02): periods (with state history), receipts (per employee per period, current file path, state), receipt history (replaced files and their signature records), signature records, registered signatures (versioned), upload overrides.
- RLS on every new table, with an isolation test for each (employee A cannot read employee B; employees cannot read draft periods).
- Private buckets (TSM-F2-03):
  - `recibos`: receipt PDFs, PDF only, max 10 MB. Path `{empleado_id}/{periodo_id}/{uuid}.pdf`; the stamped PDF of F2-05 gets a new uuid in the same folder.
  - `firmas`: registered signature images, PNG only, max 1 MB. Path `{empleado_id}/{version}-{uuid}.png`.
  - The first folder is always the owner's profile id. The database checks every stored path against its row's owner (and period, for receipts, history and overrides).
  - Storage policies: SELECT only, active accounts only. An Admin reads every object; an Empleado reads an object in their own folder only when a row they can see references it (so never a draft period's file, a replaced file or an unreferenced object). No write policy: uploads use server-created signed upload URLs, removals run server-side. 5-minute signed URLs for downloads.
- All Server Action inputs `.strict()` at every level, refused before any I/O. Boundary test per new action.
- Admin-only code and copy (Carga, Estado, overrides, history) in Admin-only modules covered by the ESLint rule and bundle check.
- PDF text extraction and stamping run server-side only. Libraries reviewed in F2-07.
- The receipts screen and its Server Actions run for at most 30 seconds (route segment `maxDuration`), so a PDF that overruns the 5-second DNI text limit cannot hold the function longer.

### Librerías (TSM-F2-07)

| Need | Library | Version | License |
|---|---|---|---|
| PDF text extraction for the DNI check (RF-08) and the signature spots (RF-17, CR-6) | `unpdf` | 2.1.0 | MIT |
| Stamping the signature on its spots or the last page (RF-17) | `@cantoo/pdf-lib` | 2.11.1 | MIT |

- Both are imported only by the server-only wrappers `src/lib/recibos/pdf-texto.ts` and `src/lib/recibos/pdf-firma.ts` (and their tests); an ESLint rule refuses the import anywhere else.
- DNI check limits: 20 pages and 5 seconds per file; beyond either, the DNI is "no verificable". The signature spot search (CR-6) uses the same limits; beyond either, the signature goes to the bottom right of the last page.
- Signature drawing (RF-15) uses a `<canvas>` with Pointer Events and `canvas.toBlob("image/png")`; the upload slots (RF-05) use native drag-and-drop with an `<input type="file">` fallback. No library for either.

## 7. Pieces and sequence

| Order | Plan ID | Piece |
|---|---|---|
| 0 | — | TSM-F2-SEC-01: security update of existing dependencies (npm audit: 1 critical, 3 high at preflight) |
| 1 | F2-02 | Schema + RLS (+ PRD commit, Constitution v0.10) |
| 2 | F2-03 | Storage bucket(s), storage policies, signed URLs |
| 3 | F2-07 | Dependency review for PDF/upload/signature libraries, before code uses them |
| 4 | F2-04 | Carga de recibos with DNI check, replacement, publish/close/re-open |
| 5 | F2-05 | Mis Recibos, signature registration and signing |
| 6 | F2-06 | Estado de firmas + KPI card on Legajos |
| 7 | — | Email notification: moved to after Fase 3 (section 8), not built |
| 8 | F2-08 | E2E and isolation suite |
| 9 | F2-09 | Phase close |

## 8. Out of scope

- Generating receipts from the liquidación Excel (Fase 4).
- Deleting a receipt period.
- Licencias, ausencias, comunicados (Fase 3).
- Granting employees their login.
- Production hardening, backups, retention, DB sizing (Fase 3).

### Fuera de alcance: después de la Fase 3

- **Email notification (RF-24)**, decided 24/11/2026, Log record `rec9TopAVDUjhhhj3`. Parameters as decided: one email per receipt when it becomes visible to the employee (on publish, or on upload to an already published period); sent from `no-reply@` on TSM's domain through a transactional provider owned by TSM; provider credentials and sender address are environment configuration only; nothing else depends on it. Pending from Luciano: domain, DNS access and provider.

### Log items after Fase 2

- **ZIP bulk download** of a period's receipts: Log record `recA8tyy9l94XvevP`. Not built.

## 9. Definition of Done

As in TSM-DEV-F2-BRIEF §9: CI green on every job; boundary test per new Server Action; RLS and storage isolation tests; es-AR copy centralized; no secrets; types regenerated after each migration; migrations applied through `TSM-F2-PUSH-NN` with Local = Remote before and after; clean Codex audit; visual matrix light/dark × 1280/390 with no horizontal scroll; phase close with full audit, Constitution bump and Fase 3 handoff notes.

### Pruebas de punta a punta y aislamiento (TSM-F2-08)

- **Journey (e2e):** `e2e/recibos-recorrido.spec.ts`, one continuous story with an Admin and two employees: draft period, uploads with the DNI found, publish; the employee sees only their receipt and the counter, "Ver" with no download; drawing and signing (stamp line, transparent signature, counter, download); Estado de firmas and the Legajos card; replacement of a signed receipt and signing again, with the replaced file in the Detalle; close (no uploads), signing in a closed period, re-open; an upload with the DNI not found accepted, the override shown in the Detalle. It runs in the `chromium` Playwright project, not `serial`, because the serial files may run at the same time and `recibos-sin-firmar.serial.spec.ts` asserts the exact global card number.
- **Isolation (integration):** `tests/integration/recibos-aislamiento.test.ts`, for what the access matrix and the receipt suites did not already cover: listing another employee's folders; a file only an override references; an employee's actions on another employee's ids answer and behave (recorded I/O) exactly as for a nonexistent id; the wrong role refused on every receipt action with only the guard's reads; a draft period through the Mis Recibos reads and actions; every link a 5-minute signed URL (the token's `exp` claim); no action response carrying file bytes.
- **Bugs found:** none.

## 10. Entregado en Fase 2

| Piece | What | PR |
|---|---|---|
| TSM-F2-SEC-01 | Security update of existing dependencies | #24 |
| TSM-F2-SEC-02 | Strict Server Action inputs, group E write module, bell test cleanup (Fase 1 items) | #25 |
| F2-02 | Receipts schema and RLS (periods, receipts, signatures, evidence, history, overrides, logs) | #26 |
| F2-03 | Private `recibos` and `firmas` buckets, storage policies, signed URLs | #27 |
| F2-07 | PDF libraries behind server-only wrappers | #28 |
| F2-04 | Carga de recibos: DNI check, replacement, override, publish, close, re-open | #29 |
| F2-05 | Mis Recibos: view, signature registration, signing with the stamp, pending counter | #30 |
| — | Frozen page header while scrolling (UI) | #31 |
| F2-06 | Estado de firmas, receipt detail, "Recibos sin firmar" card on Legajos | #32 |
| F2-08 | End-to-end journey and isolation suite | #33 |

The phase close (TSM-F2-09A) also put each integration test's cleanup in `finally` and fixed the dev-only dependency advisories within their major versions; no behavior change.

## 11. Pendientes antes de la salida a producción

- **Supabase paid plan**, so the project is not paused by the free plan's inactivity limit.
- **JWT expiry** checked in the production Supabase settings.
- **Final Admin accounts** for TSM.
- **Credential rotations:** Supabase access token, database password, Admin password.
- **Employees' first access:** the Admins create each employee's account and temporary password in Usuarios.
- **Purga controlada de los datos de prueba:** the periods 09/2026 and 11/2026 and anything else created while testing in production. It needs a dedicated runbook that briefly lifts the append-only protections, deletes only the test data and files, restores the protections and verifies them; with Luciano's explicit GO; before employees get access.
