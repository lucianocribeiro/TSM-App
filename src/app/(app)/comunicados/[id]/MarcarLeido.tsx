"use client";

import { useEffect } from "react";
import { marcarComunicadoLeido } from "../actions";

// Marks the open announcement as read, once the page is on screen. A failure
// changes nothing on it: the announcement just stays unread.
export function MarcarLeido({ comunicadoId }: { comunicadoId: string }) {
  useEffect(() => {
    void marcarComunicadoLeido({ comunicadoId }).catch(() => null);
  }, [comunicadoId]);
  return null;
}
