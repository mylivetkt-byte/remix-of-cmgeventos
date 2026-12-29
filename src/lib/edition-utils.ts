import { supabase } from "@/integrations/supabase/client";

export interface EditionEventSummary {
  id: string;
  nombre: string;
  slug: string | null;
  fecha_evento?: string | null;
  edicion_actual?: number | null;
  es_de_pago?: boolean | null;
  precio?: number | null;
}

/**
 * Carga la lista de eventos incluyendo edicion_actual, con fallback si la columna aún no existe en Supabase.
 */
export async function fetchEventsWithEdition(): Promise<EditionEventSummary[]> {
  const { data, error } = await supabase
    .from("events")
    .select("id, nombre, slug, fecha_evento, edicion_actual, es_de_pago, precio")
    .order("created_at", { ascending: false });

  if (!error && data) {
    return data as EditionEventSummary[];
  }

  const fallback = await supabase
    .from("events")
    .select("id, nombre, slug, fecha_evento, es_de_pago, precio")
    .order("created_at", { ascending: false });

  return (fallback.data || []).map((e: any) => ({
    ...e,
    edicion_actual: 1,
  }));
}

/**
 * Determina el número de edición objetivo según el evento y filtro seleccionado.
 */
export function resolveTargetEdition(
  filterEvent: string,
  filterEdition: string,
  events?: EditionEventSummary[]
): number | null {
  if (filterEvent === "all" || filterEdition === "all") return null;
  if (filterEdition === "current") {
    const evt = events?.find((e) => e.id === filterEvent);
    return evt?.edicion_actual ?? 1;
  }
  const parsed = Number(filterEdition);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Aplica filtro de rango de fechas sobre created_at en zona horaria Colombia (-05:00).
 */
export function applyDateRangeFilter<T>(query: T, dateFrom?: string, dateTo?: string): T {
  let q: any = query;
  if (dateFrom) {
    q = q.gte("created_at", `${dateFrom}T00:00:00-05:00`);
  }
  if (dateTo) {
    q = q.lte("created_at", `${dateTo}T23:59:59-05:00`);
  }
  return q as T;
}

/**
 * Ejecuta una consulta sobre registrations filtrando por edición si aplica, con fallback si edicion_numero aún no existe.
 */
export async function executeWithEditionFallback<T>(
  buildQuery: (editionNumber: number | null) => Promise<{ data: T | null; error: any; count?: number | null }>,
  targetEdition: number | null
): Promise<{ data: T | null; error: any; count?: number | null }> {
  const res = await buildQuery(targetEdition);
  if (res.error && targetEdition !== null && res.error.message?.includes("edicion_numero")) {
    return buildQuery(null);
  }
  return res;
}

export function getEditionNumbersList(currentEdition: number): number[] {
  const maxEd = Math.max(1, currentEdition || 1);
  return Array.from({ length: maxEd }, (_, i) => maxEd - i);
}

export function formatEditionLabel(edicionNumero?: number | null, edicionFecha?: string | null): string {
  const num = edicionNumero || 1;
  return edicionFecha ? `Ed. #${num} (${edicionFecha})` : `Ed. #${num}`;
}
