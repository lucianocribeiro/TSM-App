"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ActionResult } from "@/lib/action-result";
import { contarNotificacionesSinLeer } from "@/lib/notificaciones/actions";
import type { NotificacionesPropias } from "@/lib/notificaciones/tipos";
import { contarPendientesCampana } from "./aprobaciones/actions";

// The two counts of the bell. The layout renders them on every full render
// (and after each action that revalidates it); a shared layout is not
// rendered again on client navigation, so each count is asked again when the
// path changes. No polling and no realtime. Null: nothing is asked.
//
// lectura identifies the layout's render the count came with: the bell's
// notifications, a new object each time. A count asked for an earlier render
// gives way to the layout's, even when the layout's number is the same as
// before.
function useConteoAlNavegar(
  inicial: number | null,
  lectura: NotificacionesPropias | null,
  pedir: () => Promise<ActionResult<{ total: number }>>,
): number | null {
  const pathname = usePathname();
  const [pedido, setPedido] = useState<{ inicial: number; lectura: NotificacionesPropias | null; total: number } | null>(null);
  const actual = useRef({ inicial, lectura });
  const anterior = useRef(pathname);

  // Declared first, so the effect below reads the current render's values.
  useEffect(() => {
    actual.current = { inicial, lectura };
  }, [inicial, lectura]);

  useEffect(() => {
    // The first render already has the layout's count.
    if (anterior.current === pathname) return;
    anterior.current = pathname;
    const { inicial: base, lectura: de } = actual.current;
    if (base === null) return;
    let vigente = true;
    pedir()
      .then((result) => {
        if (vigente && result.ok && result.data) setPedido({ inicial: base, lectura: de, total: result.data.total });
      })
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [pathname, pedir]);

  if (inicial === null) return null;
  return pedido && pedido.inicial === inicial && pedido.lectura === lectura ? pedido.total : inicial;
}

const pedirPendientes = () => contarPendientesCampana();
const pedirNoLeidas = () => contarNotificacionesSinLeer();

// The Admin's pending approvals. Null: not an Admin.
export function usePendientesAprobacion(inicial: number | null, lectura: NotificacionesPropias | null): number | null {
  return useConteoAlNavegar(inicial, lectura, pedirPendientes);
}

// The caller's own unread notifications; 0 when they could not be read.
export function useNoLeidas(notificaciones: NotificacionesPropias | null): number {
  return useConteoAlNavegar(notificaciones?.noLeidas ?? null, notificaciones, pedirNoLeidas) ?? 0;
}
