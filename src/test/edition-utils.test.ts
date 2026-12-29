import { describe, it, expect } from "vitest";
import {
  resolveTargetEdition,
  getEditionNumbersList,
  formatEditionLabel,
} from "@/lib/edition-utils";
import { getColombiaDateKey } from "@/lib/date-utils";

describe("edition-utils & date-utils", () => {
  const sampleEvents = [
    { id: "evt-1", nombre: "Retiro", slug: "retiro", edicion_actual: 3 },
    { id: "evt-2", nombre: "Conferencia", slug: "conferencia", edicion_actual: null },
  ];

  it("resuelve la edición objetivo para evento y filtro", () => {
    expect(resolveTargetEdition("all", "current", sampleEvents)).toBeNull();
    expect(resolveTargetEdition("evt-1", "all", sampleEvents)).toBeNull();
    expect(resolveTargetEdition("evt-1", "current", sampleEvents)).toBe(3);
    expect(resolveTargetEdition("evt-2", "current", sampleEvents)).toBe(1);
    expect(resolveTargetEdition("evt-1", "2", sampleEvents)).toBe(2);
  });

  it("genera lista descendente de ediciones", () => {
    expect(getEditionNumbersList(3)).toEqual([3, 2, 1]);
    expect(getEditionNumbersList(0)).toEqual([1]);
  });

  it("formatea etiqueta de edición con o sin fecha", () => {
    expect(formatEditionLabel(2, "2026-08-15")).toBe("Ed. #2 (2026-08-15)");
    expect(formatEditionLabel(null, null)).toBe("Ed. #1");
  });

  it("extrae la fecha YYYY-MM-DD en zona horaria Colombia", () => {
    expect(getColombiaDateKey("2026-08-15T20:00:00-05:00")).toBe("2026-08-15");
    expect(getColombiaDateKey("2026-08-16T02:00:00Z")).toBe("2026-08-15");
    expect(getColombiaDateKey("")).toBe("");
  });
});
