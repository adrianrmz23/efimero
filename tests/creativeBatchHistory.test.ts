import { afterEach, expect, it, vi } from "vitest";
import { confirmCreativePublications, readCreativeHistory, recordCreativeBatch, updateCreativePiece } from "@/lib/creativeBatchHistory";

afterEach(() => vi.unstubAllGlobals());

it("tracks each piece through retry and confirms publication only on its own page and Meta ID", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal("window", new EventTarget());
  recordCreativeBatch("page-a", {
    id: "batch", template: "Versículo", createdAt: "2026-11-24T12:00:00Z",
    pieces: [{ id: "piece", fileName: "verse.jpg", state: "Aprobada" }],
  });
  updateCreativePiece("page-a", "batch", "piece", { state: "Error", error: "Meta rechazó la hora" });
  expect(readCreativeHistory("page-a")[0].pieces[0].state).toBe("Error");
  updateCreativePiece("page-a", "batch", "piece", { state: "Programada", metaId: "101", error: undefined });
  expect(confirmCreativePublications("page-b", new Set(["101"]))).toBe(0);
  expect(confirmCreativePublications("page-a", new Set(["102"]))).toBe(0);
  expect(confirmCreativePublications("page-a", new Set(["101"]))).toBe(1);
  expect(readCreativeHistory("page-a")[0].pieces[0]).toMatchObject({ state: "Publicada", metaId: "101" });
});
