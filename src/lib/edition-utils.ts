import { supabase } from "@/integrations/supabase/client";
import { ScheduledEventDate } from "@/integrations/supabase/event-types";
import { getColombiaDateKey } from "@/lib/date-utils";

export interface EditionEventSummary {
  id: string;
  nombre: string;
  slug: string | null;
  fecha_evento?: string | null;
  lugar_evento?: string | null;
  banner_url?: string | null;
  logo_url?: string | null;
  color_primario?: string | null;
  edicion_actual?: number | null;
  fechas_programadas?: ScheduledEventDate[] | null;
  avance_automatico?: boolean | null;
  es_de_pago?: boolean | null;
  precio?: number | null;
}

export interface EventDateBucket {
  edicion: number;
  fechaKey: string;
  label: string;
  titulo?: string;
  count: number;
  isCurrent: boolean;
}

/**
 * Carga la lista de eventos incluyendo calendario y edición actual, con fallback si las columnas aún no existen en Supabase.
 */
export async function fetchEventsWithEdition(): Promise<EditionEventSummary[]> {
  const { data, error } = await supabase
    .from("events")
    .select("id, nombre, slug, fecha_evento, lugar_evento, banner_url, logo_url, color_primario, edicion_actual, fechas_programadas, avance_automatico, es_de_pago, precio")
    .order("created_at", { ascending: false });

  if (!error && data) {
    return (data as any[]).map((e) => ({
      ...e,
      fechas_programadas: Array.isArray(e.fechas_programadas) ? e.fechas_programadas : [],
    }));
  }

  const fallback = await supabase
    .from("events")
    .select("id, nombre, slug, fecha_evento, lugar_evento, banner_url, logo_url, color_primario, es_de_pago, precio")
    .order("created_at", { ascending: false });

  return (fallback.data || []).map((e: any) => ({
    ...e,
    edicion_actual: 1,
    fechas_programadas: [],
    avance_automatico: false,
  }));
}

/**
 * Formatea una fecha YYYY-MM-DD o ISO en formato corto legible en español (ej: "Sáb 15 mar 2026").
 */
export function formatShortEventDate(dateStr?: string | null): string {
  const key = getColombiaDateKey(dateStr) || (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim()) ? dateStr.trim() : "");
  if (!key) return "Sin fecha definida";

  try {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 17, 0, 0));
    const text = dt.toLocaleDateString("es-CO", {
      timeZone: "America/Bogota",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
  } catch {
    return key;
  }
}

/**
 * Resuelve qué fecha y edición está vigente para un evento (soportando avance automático por calendario).
 */
export function resolveEffectiveEventState<T extends {
  fecha_evento?: string | null;
  edicion_actual?: number | null;
  fechas_programadas?: ScheduledEventDate[] | null;
  avance_automatico?: boolean | null;
}>(event: T): { effectiveFecha: string | null; effectiveEdicion: number; effectiveTitulo?: string } {
  const currentEd = event.edicion_actual ?? 1;
  const scheduled = Array.isArray(event.fechas_programadas)
    ? [...event.fechas_programadas].sort((a, b) => a.fecha.localeCompare(b.fecha))
    : [];

  if (!scheduled.length) {
    return { effectiveFecha: event.fecha_evento || null, effectiveEdicion: currentEd };
  }

  const activeItem = scheduled.find((s) => s.edicion === currentEd) || scheduled[0];

  if (event.avance_automatico) {
    const todayKey = getColombiaDateKey(new Date().toISOString());
    const activeKey = getColombiaDateKey(activeItem.fecha);
    if (activeKey && todayKey && activeKey < todayKey) {
      const nextUpcoming = scheduled.find((s) => getColombiaDateKey(s.fecha) >= todayKey);
      if (nextUpcoming) {
        return {
          effectiveFecha: nextUpcoming.fecha,
          effectiveEdicion: nextUpcoming.edicion,
          effectiveTitulo: nextUpcoming.titulo,
        };
      }
    }
  }

  return {
    effectiveFecha: event.fecha_evento || activeItem.fecha,
    effectiveEdicion: currentEd,
    effectiveTitulo: activeItem.titulo,
  };
}

/**
 * Construye las opciones reales de fechas/ediciones de un evento combinando su calendario y los registros históricos en BD.
 */
export async function fetchEventDateBuckets(
  eventObj?: EditionEventSummary | null
): Promise<EventDateBucket[]> {
  if (!eventObj) return [];

  const effective = resolveEffectiveEventState(eventObj);
  const currentEd = effective.effectiveEdicion;
  const scheduled = Array.isArray(eventObj.fechas_programadas) ? eventObj.fechas_programadas : [];

  const buckets = new Map<number, EventDateBucket>();

  // 1. Sembrar desde el calendario programado del evento
  for (const s of scheduled) {
    const fKey = getColombiaDateKey(s.fecha) || s.fecha.slice(0, 10);
    buckets.set(s.edicion, {
      edicion: s.edicion,
      fechaKey: fKey,
      label: formatShortEventDate(fKey),
      titulo: s.titulo,
      count: 0,
      isCurrent: s.edicion === currentEd,
    });
  }

  // Asegurar que la edición actual siempre aparezca aunque no esté en fechas_programadas
  if (!buckets.has(currentEd)) {
    const fKey = getColombiaDateKey(effective.effectiveFecha || eventObj.fecha_evento);
    buckets.set(currentEd, {
      edicion: currentEd,
      fechaKey: fKey,
      label: formatShortEventDate(fKey),
      count: 0,
      isCurrent: true,
    });
  }

  // 2. Consultar registros reales en Supabase para contar asistentes y descubrir fechas históricas
  const { data: regRows, error } = await supabase
    .from("registrations")
    .select("edicion_numero, edicion_fecha, created_at")
    .eq("event_id", eventObj.id);

  if (!error && regRows) {
    for (const r of regRows as any[]) {
      const edNum = Number(r.edicion_numero || 1);
      const fallbackDate = getColombiaDateKey(r.created_at);
      const fKey = r.edicion_fecha || fallbackDate;

      const existing = buckets.get(edNum);
      if (existing) {
        existing.count += 1;
        if (!existing.fechaKey && fKey) {
          existing.fechaKey = fKey;
          existing.label = formatShortEventDate(fKey);
        }
      } else {
        buckets.set(edNum, {
          edicion: edNum,
          fechaKey: fKey,
          label: formatShortEventDate(fKey),
          count: 1,
          isCurrent: edNum === currentEd,
        });
      }
    }
  } else {
    // Fallback si edicion_numero aún no existe en BD
    const { count } = await supabase
      .from("registrations")
      .select("*", { count: "exact", head: true })
      .eq("event_id", eventObj.id);
    const cur = buckets.get(currentEd);
    if (cur) cur.count = count || 0;
  }

  return Array.from(buckets.values()).sort((a, b) => {
    if (a.fechaKey && b.fechaKey && a.fechaKey !== b.fechaKey) {
      return b.fechaKey.localeCompare(a.fechaKey);
    }
    return b.edicion - a.edicion;
  });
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
    if (!evt) return 1;
    return resolveEffectiveEventState(evt).effectiveEdicion;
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

export function formatEditionLabel(
  edicionNumero?: number | null,
  edicionFecha?: string | null,
  scheduledDates?: ScheduledEventDate[] | null
): string {
  const num = edicionNumero || 1;
  const matched = scheduledDates?.find((s) => s.edicion === num);
  const dateKey = edicionFecha || (matched ? getColombiaDateKey(matched.fecha) : "");
  const dateText = dateKey ? formatShortEventDate(dateKey) : `Fecha #${num}`;
  return matched?.titulo ? `${dateText} · ${matched.titulo}` : dateText;
}

/**
 * Inserta un registro reintentando automáticamente si alguna columna opcional aún no existe en la BD de Supabase.
 */
export async function insertRegistrationWithFallback(
  table: "registrations" | "retiro_sanidad_registrations",
  payload: Record<string, any>
): Promise<{ data: any; error: any }> {
  const currentPayload: Record<string, any> = { ...payload };
  let lastRes = await supabase.from(table).insert(currentPayload as any).select().single();

  let attempts = 0;
  while (lastRes.error && attempts < 10) {
    attempts++;
    const msg = String(lastRes.error.message || "");
    const matchSchemaCache = msg.match(/Could not find the '([^']+)' column/);
    const matchPgColumn = msg.match(/column "?([a-zA-Z0-9_]+)"? (?:of relation|does not exist)/i);
    const missingCol = matchSchemaCache?.[1] || matchPgColumn?.[1];

    if (missingCol && Object.prototype.hasOwnProperty.call(currentPayload, missingCol)) {
      delete currentPayload[missingCol];
      lastRes = await supabase.from(table).insert(currentPayload as any).select().single();
    } else {
      break;
    }
  }

  return lastRes;
}
