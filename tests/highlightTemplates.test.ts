import { describe, expect, it } from "vitest";
import { splitCreativeBatch, type CreativeContent } from "@/lib/creativeStudio";
import { isHighlightKind, splitHighlight } from "@/lib/highlightTemplates";

const defaults: CreativeContent = { kind: "highlightGreen", title: "", body: "", saint: "", intention: "" };

describe("plantillas de Biblia subrayada", () => {
  it("subraya solo el primer párrafo", () => {
    expect(splitHighlight("Uno\ndos\r\n\r\nTres\n \nCuatro")).toEqual({ marked: "Uno\ndos", plain: ["Tres", "Cuatro"] });
    expect(splitHighlight("Solo una frase")).toEqual({ marked: "Solo una frase", plain: [] });
  });
  it("conserva la línea en blanco que separa lo subrayado en un lote", () => {
    const [first, second] = splitCreativeBatch("Salmo 23:1 | Primera frase\n\nTexto normal\n---\nSalmo 27:1 | Otra frase", "highlightGreen", defaults);
    expect(first).toMatchObject({ kind: "highlightGreen", title: "Salmo 23:1", body: "Primera frase\n\nTexto normal" });
    expect(second.body).toBe("Otra frase");
  });
  it("reconoce solo sus plantillas", () => {
    expect(isHighlightKind("highlightPink")).toBe(true);
    expect(isHighlightKind("photo")).toBe(false);
    expect(isHighlightKind("toString")).toBe(false);
  });
});
