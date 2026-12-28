"use client";

import { useEffect, useState } from "react";
import { confirmCreativePublications, CREATIVE_HISTORY_CHANGED, readCreativeHistory, type CreativeBatchRecord } from "@/lib/creativeBatchHistory";

export default function CreativeBatchHistory({ pageId }: { pageId: string }) {
  const [batches, setBatches] = useState<CreativeBatchRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || !pageId) return;
    function load() {
      try { setBatches(readCreativeHistory(pageId)); }
      catch { setNotice("No se pudo abrir el historial de este navegador."); }
    }
    function onHistoryChange(event: Event) {
      if ((event as CustomEvent<string>).detail === pageId) load();
    }
    load();
    window.addEventListener(CREATIVE_HISTORY_CHANGED, onHistoryChange);
    return () => window.removeEventListener(CREATIVE_HISTORY_CHANGED, onHistoryChange);
  }, [open, pageId]);

  async function refresh() {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(`/api/meta/published-ids?pageId=${encodeURIComponent(pageId)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const confirmed = confirmCreativePublications(pageId, new Set<string>(data.ids));
      setBatches(readCreativeHistory(pageId));
      setNotice(confirmed ? `Publicaciones confirmadas en Facebook: ${confirmed}.` : "Sin nuevas coincidencias entre las últimas 100 publicaciones de Facebook.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo actualizar el historial.");
    } finally {
      setBusy(false);
    }
  }

  return <details className="studioCard" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><strong>Historial de lotes</strong></summary>
    {open && <>
      {batches.length ? <>
        <button type="button" className="uiBtn uiBtnSecondary" disabled={busy || !batches.some(batch => batch.pieces.some(piece => piece.state === "Programada"))} onClick={() => void refresh()}>
          {busy ? "Consultando Facebook…" : "Verificar publicaciones en Facebook"}
        </button>
        {batches.map(batch => <details key={batch.id}>
          <summary>{batch.template} · {new Date(batch.createdAt).toLocaleString("es-MX")} · {batch.pieces.length} imágenes</summary>
          <ol>{batch.pieces.map(piece => <li key={piece.id}>{piece.fileName} · <strong>{piece.state}</strong>{piece.error && ` · ${piece.error}`}</li>)}</ol>
        </details>)}
      </> : <p>Los lotes que generes para esta página aparecerán aquí.</p>}
      {notice && <p role="status">{notice}</p>}
    </>}
  </details>;
}
