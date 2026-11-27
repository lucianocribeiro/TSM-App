import type { ActionResult } from "@/lib/action-result";

// "Ver" in a new tab (CR-8, D6), browser only. The signed URL comes from a
// Server Action, after the click: a tab opened then would be blocked, so the
// tab opens at the click (blank), its opener is dropped (noopener), and once
// the URL arrives the tab follows a rel="noopener noreferrer" link of its
// own, so the signed URL is opened with no opener and no Referer. On failure
// the blank tab is closed and the error comes back for the screen to show.
// When the browser refused the tab, the URL opens in this one.
export async function abrirEnPestana(obtener: () => Promise<ActionResult<{ url: string }>>, porDefecto: string): Promise<string | null> {
  const pestana = window.open("", "_blank");
  if (pestana) pestana.opener = null;
  let result: ActionResult<{ url: string }>;
  try {
    result = await obtener();
  } catch {
    result = { ok: false, error: porDefecto };
  }
  if (!result.ok || !result.data) {
    pestana?.close();
    return result.ok ? porDefecto : result.error;
  }
  if (!pestana) {
    window.location.assign(result.data.url);
    return null;
  }
  const enlace = pestana.document.createElement("a");
  enlace.href = result.data.url;
  enlace.rel = "noopener noreferrer";
  pestana.document.body.appendChild(enlace);
  enlace.click();
  return null;
}
