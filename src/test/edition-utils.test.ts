import { describe, it, expect } from "vitest";
import {
  resolveTargetEdition,
  getEditionNumbersList,
  formatEditionLabel,
  resolveEffectiveEventState,
  formatShortEventDate,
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

  it("formatea etiqueta de edición con fecha real y título programado", () => {
    const scheduled = [
      { id: "1", fecha: "2026-08-15T08:00:00-05:00", edicion: 2, titulo: "Retiro Agosto" },
    ];
    expect(formatEditionLabel(2, "2026-08-15", scheduled)).toContain("Retiro Agosto");
    expect(formatEditionLabel(null, null)).toBe("Fecha #1");
    expect(formatShortEventDate("2026-08-15")).toContain("2026");
  });

  it("avanza automáticamente a la siguiente fecha programada si avance_automatico está activo", () => {
    const evt = {
      fecha_evento: "2020-01-10T08:00:00-05:00",
      edicion_actual: 1,
      avance_automatico: true,
      fechas_programadas: [
        { id: "1", fecha: "2020-01-10T08:00:00-05:00", edicion: 1, titulo: "Pasado" },
        { id: "2", fecha: "2099-07-18T08:00:00-05:00", edicion: 2, titulo: "Futuro" },
      ],
    };
    const resolved = resolveEffectiveEventState(evt);
    expect(resolved.effectiveEdicion).toBe(2);
    expect(resolved.effectiveTitulo).toBe("Futuro");
  });

  it("extrae la fecha YYYY-MM-DD en zona horaria Colombia", () => {
    expect(getColombiaDateKey("2026-08-15T20:00:00-05:00")).toBe("2026-08-15");
    expect(getColombiaDateKey("2026-08-16T02:00:00Z")).toBe("2026-08-15");
    expect(getColombiaDateKey("")).toBe("");
  });
});
