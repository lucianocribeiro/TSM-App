"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { ActionResult } from "@/lib/action-result";

type BorrarComunicadoProps = {
  comunicadoId: string;
  // The button's accessible name, when its text is not enough.
  label?: string;
  textos: { abrir: string; title: string; body: string; confirmar: string; enviando: string; volver: string; fallo: string };
  borrar: (input: { comunicadoId: string }) => Promise<ActionResult>;
  // Where to go once it is deleted.
  destino: string;
};

// The delete button and its confirmation. The texts and the action come from
// a server component that only an Admin gets (./SoloAdmin.tsx).
export function BorrarComunicado({ comunicadoId, label, textos, borrar, destino }: BorrarComunicadoProps) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [borrando, startTransition] = useTransition();

  function confirmar() {
    setError(null);
    startTransition(async () => {
      const result = await borrar({ comunicadoId }).catch(() => null);
      if (!result?.ok) {
        setError(result?.error ?? textos.fallo);
        return;
      }
      setAbierto(false);
      router.push(destino);
      // The menu's count, and the list when it is this same page.
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        aria-label={label}
        onClick={() => {
          setError(null);
          setAbierto(true);
        }}
      >
        {textos.abrir}
      </Button>
      <Dialog
        open={abierto}
        onClose={() => setAbierto(false)}
        dismissible={!borrando}
        title={textos.title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAbierto(false)} disabled={borrando}>
              {textos.volver}
            </Button>
            <Button onClick={confirmar} disabled={borrando}>
              {borrando ? textos.enviando : textos.confirmar}
            </Button>
          </>
        }
      >
        <p>{textos.body}</p>
        {error ? (
          <p role="alert" className="text-[14px] text-accent-deep">
            {error}
          </p>
        ) : null}
      </Dialog>
    </>
  );
}
