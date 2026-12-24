"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { BellLink } from "@/components/ui/BellLink";
import { cx } from "@/components/ui/cx";
import { etiquetaCampana, textoCampana } from "@/lib/aprobaciones/campana";
import { copyNotificaciones } from "@/lib/copy/notificaciones";
import { formatearFechaHora } from "@/lib/format/fecha";
import { marcarNotificacionLeida, marcarTodasNotificacionesLeidas } from "./actions";
import { destinoDe, type Notificacion, type NotificacionesPropias } from "./tipos";
import { etiquetaNotificaciones, fechaRelativa } from "./vista";

const t = copyNotificaciones;
const APROBACIONES_PATH = "/aprobaciones";

type CampanaProps = {
  // The caller's own notifications; null when they could not be read.
  notificaciones: NotificacionesPropias | null;
  // How many are unread: the layout's count, or a later one asked on navigation.
  noLeidas: number;
  // An Admin's pending approvals, added to the badge and linked at the top of
  // the panel. Null: not an Admin.
  pendientes: number | null;
  // Runs when the panel opens (closes the mobile menu).
  onAbrir?: () => void;
};

// The bell and its panel. The panel is not modal: Escape, a click outside or
// focus leaving it closes it.
export function Campana({ notificaciones, noLeidas, pendientes, onAbrir }: CampanaProps) {
  const router = useRouter();
  const panelId = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // When the panel was opened (the relative dates count from it); null: closed.
  const [abiertoEn, setAbiertoEn] = useState<number | null>(null);
  const [marcando, setMarcando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abierto = abiertoEn !== null;

  function cerrar() {
    setAbiertoEn(null);
    setError(null);
  }

  function alternar() {
    if (abierto) {
      cerrar();
      return;
    }
    setAbiertoEn(Date.now());
    onAbrir?.();
    // The layout is not rendered again on client navigation: ask for the
    // latest notifications now.
    router.refresh();
  }

  useEffect(() => {
    if (!abierto) return;
    panel.current?.focus();
    const alPulsar = (event: PointerEvent) => {
      if (!raiz.current?.contains(event.target as Node)) cerrar();
    };
    const alTeclear = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      cerrar();
      boton.current?.focus();
    };
    document.addEventListener("pointerdown", alPulsar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("pointerdown", alPulsar);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  // Marks it read, then goes to its page. A failed mark does not stop the
  // navigation: the notification just stays unread.
  async function abrirNotificacion(event: MouseEvent, notificacion: Notificacion) {
    const otraPestana = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (!otraPestana) event.preventDefault();
    if (!notificacion.leida) await marcarNotificacionLeida({ id: notificacion.id }).catch(() => undefined);
    if (otraPestana) return;
    cerrar();
    router.push(destinoDe(notificacion));
  }

  async function marcarTodas() {
    setMarcando(true);
    setError(null);
    const resultado = await marcarTodasNotificacionesLeidas({}).catch(() => null);
    if (!resultado?.ok) setError(resultado?.error ?? t.errors.marcarFallo);
    setMarcando(false);
    // The button that had the focus is gone.
    if (resultado?.ok) panel.current?.focus();
  }

  return (
    <div
      ref={raiz}
      className="relative shrink-0"
      onBlur={(event) => {
        // Tabbing out. Focus going nowhere (a click on plain text, a removed
        // button) keeps it open.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) cerrar();
      }}
    >
      <BellLink
        ref={boton}
        label={etiquetaNotificaciones(noLeidas, pendientes)}
        badge={textoCampana(noLeidas + (pendientes ?? 0))}
        expanded={abierto}
        controls={panelId}
        onClick={alternar}
      />
      {abierto ? (
        <div
          ref={panel}
          id={panelId}
          role="dialog"
          aria-label={t.titulo}
          tabIndex={-1}
          data-testid="campana-panel"
          className="fixed inset-x-4 top-[62px] max-h-[70vh] overflow-y-auto rounded-md border border-line bg-surface text-ink shadow-panel nav:absolute nav:inset-x-auto nav:right-0 nav:top-full nav:mt-2 nav:w-[380px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-[18px] py-3">
            <h2 className="text-[22px] font-normal leading-[1.1]">{t.titulo}</h2>
            {noLeidas > 0 ? (
              <button
                type="button"
                onClick={marcarTodas}
                disabled={marcando}
                className="cursor-pointer text-[12.5px] text-accent-deep underline disabled:cursor-default disabled:opacity-45"
              >
                {t.marcarTodas}
              </button>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="border-b border-line-soft px-[18px] py-3 text-[12.5px] italic text-accent-deep">
              {error}
            </p>
          ) : null}
          {pendientes !== null ? (
            <Link
              href={APROBACIONES_PATH}
              onClick={cerrar}
              data-testid="campana-aprobaciones"
              className="block border-b border-line px-[18px] py-3 text-[14px] text-accent-deep no-underline transition-colors hover:bg-accent-soft"
            >
              {etiquetaCampana(pendientes)}
            </Link>
          ) : null}
          {notificaciones === null || notificaciones.items.length === 0 ? (
            <p className="px-[18px] py-5 text-[14px] text-ink-soft">{notificaciones === null ? t.cargaFallo : t.vacio}</p>
          ) : (
            <ul>
              {notificaciones.items.map((notificacion) => (
                <li key={notificacion.id} className="border-b border-line-soft last:border-b-0">
                  <Link
                    href={destinoDe(notificacion)}
                    prefetch={false}
                    onClick={(event) => void abrirNotificacion(event, notificacion)}
                    data-testid="notificacion"
                    data-leida={notificacion.leida}
                    className="flex items-start gap-3 px-[18px] py-3 text-ink no-underline transition-colors hover:bg-accent-soft"
                  >
                    {/* The unread mark keeps its place when read, so the texts line up. */}
                    <span
                      aria-hidden="true"
                      className={cx("mt-[7px] size-2 shrink-0 rounded-full", notificacion.leida ? "" : "bg-accent-deep")}
                    />
                    <span className="min-w-0">
                      {notificacion.leida ? null : <span className="sr-only">{t.marcaNoLeida}. </span>}
                      <span className={cx("block text-[14px] leading-[1.4]", notificacion.leida ? "text-ink-soft" : "font-semibold")}>
                        {t.tipos[notificacion.tipo]}
                      </span>
                      <time
                        dateTime={notificacion.creadaEn}
                        title={formatearFechaHora(notificacion.creadaEn)}
                        className="block text-[12px] text-ink-soft"
                      >
                        {fechaRelativa(notificacion.creadaEn, abiertoEn)}
                      </time>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
