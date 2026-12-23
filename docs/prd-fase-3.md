# PRD Fase 3 v0.1 — Licencias, comunicados y cierre de producción

| Field | Value |
|---|---|
| Project | APP - TSM — Portal "Mi TSM" (Tecno San Martín) |
| Phase | Fase 3 |
| Status | Draft (v0.1), created by `TSM-F3-02` |
| Sources | Prompt `TSM-F3-02` (Luciano's decisions for the phase), PRD Fase 2 v1.5, Constitution v0.19 |
| Date | 23/12/2026 |

Change log: v0.1 — first draft: objective, pieces, Luciano's decisions on licencias, aprobación, comunicados, retención and notificaciones; the notifications infrastructure in detail (F3-02).

---

## 1. Objective

1. **Licencias y ausencias:** every active account asks for leave in the app and an Admin decides it.
2. **Comunicados internos:** announcements to every active account or to chosen ones.
3. **Cierre de producción:** the technical review and the documented rules the portal needs to run in production.

In-app notifications (F3-02) serve the first two.

## 2. Pieces

| Piece | Content | Status |
|---|---|---|
| F3-01 | Email | **Out of the phase** (Luciano, 24/11/2026). No email of any kind in Fase 3 |
| F3-02 | In-app notifications: table, functions, bell for every active account (§5). No module creates one yet | This piece |
| F3-03 to F3-05 | Licencias y ausencias (§3) | To build. The split between the three is defined in each prompt |
| F3-06 | Not described in the sources of this draft | To be confirmed by Luciano |
| F3-07, F3-08 | Comunicados internos (§4) | To build. The split between the two is defined in each prompt |
| F3-09 | Production review, limited to the HTTP headers and the dependency audit | To do |
| F3-10 | Database sizing | **No work:** 20 to 50 people, the database needs no special sizing |
| F3-11 | Handled by Luciano | **Out of the development scope** |
| F3-12 | Retention (§6) | To document |
| F3-13, F3-14 | Not described in the sources of this draft | To be confirmed by Luciano |

The pre-go-live checklist (PRD Fase 2 §11) is outside this phase.

## 3. Licencias y ausencias (Luciano's decisions)

### 3.1 The request
- Types: **Vacaciones, Salud, Examen, Matrimonio, Maternidad/Paternidad, Fallecimiento de familiar.**
- Full days only, from a date to a date (desde / hasta).
- The proof (comprobante) is optional for every type. It can be attached when asking or later, while the request is pending.
- No vacation balance.
- Every active account can ask, Admins included.
- The employee can cancel while the request is pending.

### 3.2 The decision
- An Admin decides. **An Admin does not approve their own request.**
- The Admin can approve, reject or ask for a proof.
- Asking for a proof notifies the employee. When they attach it, the request goes back to pending.
- Rejected is final (cerrado).
- An Admin can enter a leave on behalf of an employee; it is approved at once.
- Requests arrive in the existing Aprobaciones inbox, with a filter by type.

## 4. Comunicados internos (Luciano's decisions)

- For every active account, Admins included, or for specific accounts.

## 5. Notificaciones (F3-02)

In the app only. The rules are in Constitution §12.

- **RF-34. The bell.** Every active account has it, in the top right corner. It is not shown during a forced password change. The badge is the caller's unread count; for an Admin, added to the pending approvals it already counted. Above 9 it reads "9+"; the accessible name has the exact numbers.
- **RF-35. The panel.** The latest 20 notifications, newest first: the text of the type, the relative date and a mark on the unread ones. A click marks one read and goes to its page. "Marcar todas como leídas" shows while there is any unread. Empty: "No tenés notificaciones.". For an Admin, a line at the top keeps the pending approvals and leads to Aprobaciones.
- **RF-36. Freshness.** The bell is read when a page loads, when the panel opens and after marking. There is no polling, so moving between pages without opening the panel does not update the count.

| Type | Recipient | When (later pieces) | Leads to, for now |
|---|---|---|---|
| `licencia_pendiente` | Admins | A new request, or a proof was attached | Aprobaciones |
| `licencia_aprobada` | Who asked | The request was approved | Mi Legajo (start page) |
| `licencia_rechazada` | Who asked | The request was rejected | Mi Legajo (start page) |
| `licencia_comprobante_pedido` | Who asked | An Admin asked for a proof | Mi Legajo (start page) |
| `comunicado_nuevo` | The announcement's recipients | It was published | Mi Legajo (start page) |

**F3-04, F3-05 and F3-08 update these destinations** (`DESTINOS` in `src/lib/notificaciones/tipos.ts`) when their pages exist. The foreign key of `entidad_id` waits for those tables too.

## 6. Retención (F3-12, Luciano's decision)

A deactivated account is kept. Nothing is deleted. F3-12 documents the rule.

## 7. Out of scope

- Email of any kind (F3-01), RF-24 of Fase 2 included.
- Vacation balance; leave by hours or half days.
- The pre-go-live checklist.
- F3-11.

## 8. Definition of Done

As in PRD Fase 2 §9, with the migrations applied through `TSM-F3-PUSH-NN`.
