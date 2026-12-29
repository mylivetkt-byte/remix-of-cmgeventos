import { describe, it, expect } from "vitest";
import { resolveRedColor, getContrastTextHex, getSoftTintHex, getDeepTintHex } from "@/lib/red-color";
import { buildCatalogImportPreview, normalizeHexColor } from "@/lib/catalog-excel";

describe("red-color & catalog_red color", () => {
  it("usa el color explícito de la RED si es válido", () => {
    expect(
      resolveRedColor({ redColor: "#db2777", redName: "Rohi", redOrden: 2 })
    ).toBe("#DB2777");
  });

  it("asigna un color consistente por orden o nombre si la RED no tiene color en BD", () => {
    const byOrder = resolveRedColor({ redName: "Elohim", redOrden: 1 });
    expect(byOrder).toBe("#2563EB");

    const byName1 = resolveRedColor({ redName: "Shaddai" });
    const byName2 = resolveRedColor({ redName: "Shaddai" });
    expect(byName1).toBe(byName2);
    expect(byName1).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("calcula texto de contraste adecuado sobre fondos claros y oscuros", () => {
    expect(getContrastTextHex("#1E3A8A")).toBe("#FFFFFF");
    expect(getContrastTextHex("#FDE047")).toBe("#0F172A");
    expect(getSoftTintHex("#2563EB", 0.85)).toMatch(/^#[0-9A-F]{6}$/);
    expect(getDeepTintHex("#2563EB", 0.25)).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("normaliza colores hexadecimales e importa color en catalog_red", () => {
    expect(normalizeHexColor("2563eb")).toBe("#2563EB");
    expect(normalizeHexColor("#abc")).toBe("#AABBCC");

    const preview = buildCatalogImportPreview(
      [
        ["nombre", "color", "orden", "activo"],
        ["Elohim", "#2563EB", "1", "SI"],
        ["Rohi", "", "2", "SI"],
      ],
      "catalog_red",
      []
    );

    expect(preview.rows[0].color).toBe("#2563EB");
    expect(preview.rows[1].color).toMatch(/^#[0-9A-F]{6}$/);
  });
});
