import { normalizarBusqueda } from "@/lib/cuentas/listado";

// Pure helpers shared by the receipts Admin modules (Carga, Estado de
// firmas, "Descargar todos"). No I/O and no account module, so a caller that
// must not load the account lookup (the ZIP route, CR-9) can use them.

export type PersonaOrdenable = { nombres: string | null; apellido: string | null; email: string | null };

// By surname, then first names, then the shown name (es-AR, accents ignored).
export function ordenarPersonas<T extends PersonaOrdenable>(personas: readonly T[]): T[] {
  const clave = (p: PersonaOrdenable) =>
    [p.apellido, p.nombres, p.email].map((parte) => normalizarBusqueda(parte ?? "") || "￿");
  return [...personas].sort((a, b) => {
    const [ka, kb] = [clave(a), clave(b)];
    for (let i = 0; i < ka.length; i++) {
      const orden = ka[i].localeCompare(kb[i], "es-AR");
      if (orden !== 0) return orden;
    }
    return 0;
  });
}

// Letters and digits only (accents dropped, anything else a single "-"), so
// the name is safe in a Content-Disposition header and a ZIP entry on every
// system.
export function parteAscii(texto: string | null | undefined): string {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
