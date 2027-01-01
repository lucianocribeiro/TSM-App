"use client";

import { useSyncExternalStore } from "react";

const sinCambios = () => () => {};
const conVisor = () => navigator.pdfViewerEnabled ?? true;
const enServidor = () => null;

// F3-09: a PDF in a frame (the page's policy refuses <object>). A browser
// with no PDF viewer would download the file by itself as soon as the page
// opens, so it gets the text instead. Unknown on the server: an empty box of
// the same height until the browser answers.
export function VistaPdf({ url, titulo, sinVista }: { url: string; titulo: string; sinVista: string }) {
  const visor = useSyncExternalStore(sinCambios, conVisor, enServidor);
  if (visor === false) return <p className="p-4 text-[12.5px] italic text-ink-soft">{sinVista}</p>;
  return visor ? <iframe src={url} title={titulo} className="h-[480px] w-full" /> : <div className="h-[480px] w-full" />;
}
