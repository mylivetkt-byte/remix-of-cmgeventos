import { describe, it, expect } from "vitest";
import { buildCatalogImportPreview, normalizeCatalogKey } from "@/lib/catalog-excel";

describe("catalog-excel", () => {
  it("normaliza textos ignorando tildes y mayúsculas", () => {
    expect(normalizeCatalogKey("  Cédula de Ciudadanía ")).toBe("cedula de ciudadania");
  });

  it("detecta nuevos, existentes y duplicados en archivo con encabezados", () => {
    const existing = [
      { id: "1", nombre: "Cabecera del Llano", activo: true, orden: 1 },
    ];

    const preview = buildCatalogImportPreview(
      [
        ["nombre", "orden", "activo"],
        ["Cabecera del Llano", "1", "SI"],
        ["Provenza", "2", "SI"],
        ["provenza", "3", "SI"],
        ["Sotomayor", "", "NO"],
      ],
      "catalog_barrio",
      existing
    );

    expect(preview.existingCount).toBe(1);
    expect(preview.newCount).toBe(2);
    expect(preview.duplicateInFileCount).toBe(1);
    expect(preview.rows[1].status).toBe("new");
    expect(preview.rows[3].activo).toBe(false);
    expect(preview.rows[3].orden).toBe(2);
  });

  it("asocia REDs existentes e identifica REDs faltantes para CDP", () => {
    const reds = [{ id: "red-1", nombre: "Red Jóvenes", activo: true, orden: 1 }];

    const preview = buildCatalogImportPreview(
      [
        ["nombre", "red_ministerial", "orden", "activo"],
        ["CDP Norte", "Red Jovenes", "1", "SI"],
        ["CDP Sur", "Red Familias", "2", "SI"],
      ],
      "catalog_cdp",
      [],
      reds
    );

    expect(preview.rows[0].matchedRedId).toBe("red-1");
    expect(preview.rows[1].matchedRedId).toBeNull();
    expect(preview.missingReds).toEqual(["Red Familias"]);
  });

  it("soporta archivos de una sola columna sin encabezado", () => {
    const preview = buildCatalogImportPreview(
      [["Masculino"], ["Femenino"]],
      "catalog_sexo",
      []
    );

    expect(preview.newCount).toBe(2);
    expect(preview.rows.map((r) => r.nombre)).toEqual(["Masculino", "Femenino"]);
  });
});
