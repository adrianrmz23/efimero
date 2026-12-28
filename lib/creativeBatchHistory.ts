export type CreativeBatchPiece = {
  id: string;
  fileName: string;
  state: "Pendiente de revisión" | "Requiere corrección" | "Aprobada" | "Programada" | "Publicada" | "Error";
  metaId?: string;
  error?: string;
};

export type CreativeBatchRecord = {
  id: string;
  createdAt: string;
  template: string;
  pieces: CreativeBatchPiece[];
};

const storageKey = (pageId: string) => `efimero:creative-history:${pageId}`;
export const CREATIVE_HISTORY_CHANGED = "efimero:creative-history-changed";

function saveHistory(pageId: string, history: CreativeBatchRecord[]) {
  localStorage.setItem(storageKey(pageId), JSON.stringify(history));
  window.dispatchEvent(new CustomEvent(CREATIVE_HISTORY_CHANGED, { detail: pageId }));
}

export function readCreativeHistory(pageId: string): CreativeBatchRecord[] {
  const value = JSON.parse(localStorage.getItem(storageKey(pageId)) || "[]");
  return Array.isArray(value) ? value : [];
}

export function recordCreativeBatch(pageId: string, batch: CreativeBatchRecord) {
  const previous = readCreativeHistory(pageId).filter(record => record.id !== batch.id);
  saveHistory(pageId, [batch, ...previous].slice(0, 30));
}

export function updateCreativePiece(pageId: string, batchId: string, pieceId: string, patch: Partial<CreativeBatchPiece>) {
  const history = readCreativeHistory(pageId);
  const record = history.find(batch => batch.id === batchId);
  const piece = record?.pieces.find(item => item.id === pieceId);
  if (!piece) return;
  Object.assign(piece, patch);
  saveHistory(pageId, history);
}

export function confirmCreativePublications(pageId: string, ids: Set<string>) {
  const history = readCreativeHistory(pageId);
  let confirmed = 0;
  for (const batch of history) {
    for (const piece of batch.pieces) {
      if (piece.state === "Programada" && piece.metaId && ids.has(piece.metaId)) {
        piece.state = "Publicada";
        confirmed++;
      }
    }
  }
  if (confirmed) saveHistory(pageId, history);
  return confirmed;
}
