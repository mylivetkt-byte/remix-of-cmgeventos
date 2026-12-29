import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { es } from "date-fns/locale";
import { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarDays, X } from "lucide-react";
import {
  EditionEventSummary,
  fetchEventDateBuckets,
  formatShortEventDate,
} from "@/lib/edition-utils";

interface EventDateFilterBarProps {
  filterEvent: string;
  selectedEvent?: EditionEventSummary | null;
  filterEdition: string;
  onFilterEditionChange: (value: string) => void;
  dateFrom: string;
  dateTo: string;
  onDateRangeChange: (from: string, to: string) => void;
}

function parseLocalDate(key?: string): Date | undefined {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return undefined;
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function toKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function EventDateFilterBar({
  filterEvent,
  selectedEvent,
  filterEdition,
  onFilterEditionChange,
  dateFrom,
  dateTo,
  onDateRangeChange,
}: EventDateFilterBarProps) {
  const [open, setOpen] = useState(false);
  const [rangeState, setRangeState] = useState<DateRange | undefined>(() => {
    const f = parseLocalDate(dateFrom);
    const t = parseLocalDate(dateTo);
    return f ? { from: f, to: t } : undefined;
  });

  useEffect(() => {
    const f = parseLocalDate(dateFrom);
    const t = parseLocalDate(dateTo);
    setRangeState(f ? { from: f, to: t } : undefined);
  }, [dateFrom, dateTo]);

  const { data: buckets } = useQuery({
    queryKey: [
      "event_date_buckets",
      filterEvent,
      selectedEvent?.edicion_actual,
      selectedEvent?.fecha_evento,
      JSON.stringify(selectedEvent?.fechas_programadas || []),
    ],
    enabled: filterEvent !== "all" && Boolean(selectedEvent),
    queryFn: () => fetchEventDateBuckets(selectedEvent),
  });

  const markedDates = (buckets || [])
    .map((b) => parseLocalDate(b.fechaKey))
    .filter((d): d is Date => Boolean(d));

  const handleCalendarSelect = (next: DateRange | undefined) => {
    setRangeState(next);
    if (!next?.from) {
      onDateRangeChange("", "");
      return;
    }
    const fromKey = toKey(next.from);
    const toDateKey = next.to ? toKey(next.to) : fromKey;
    onDateRangeChange(fromKey, toDateKey);
  };

  const currentBucket = buckets?.find((b) => b.isCurrent);

  const rangeButtonLabel = (() => {
    if (dateFrom && dateTo && dateFrom !== dateTo) {
      return `${formatShortEventDate(dateFrom)} → ${formatShortEventDate(dateTo)}`;
    }
    if (dateFrom) {
      return formatShortEventDate(dateFrom);
    }
    return "Calendario de fechas";
  })();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Selector por fecha real del evento (cuando hay un evento seleccionado) */}
      {filterEvent !== "all" && (
        <Select value={filterEdition} onValueChange={onFilterEditionChange}>
          <SelectTrigger className="w-full sm:w-72 bg-white border-teal-400 font-bold text-teal-950">
            <SelectValue placeholder="Seleccionar fecha del evento" />
          </SelectTrigger>
          <SelectContent className="bg-white border-teal-200 max-h-80">
            <SelectItem value="current">
              ✨ Fecha Actual:{" "}
              {currentBucket
                ? `${currentBucket.label}${currentBucket.titulo ? ` · ${currentBucket.titulo}` : ""} (${currentBucket.count})`
                : formatShortEventDate(selectedEvent?.fecha_evento)}
            </SelectItem>

            {(buckets || []).map((b) => (
              <SelectItem key={`${b.edicion}-${b.fechaKey}`} value={String(b.edicion)}>
                📅 {b.label}
                {b.titulo ? ` · ${b.titulo}` : ""} ({b.count} reg.)
              </SelectItem>
            ))}

            <SelectItem value="all">📚 Todas las fechas (Histórico)</SelectItem>
          </SelectContent>
        </Select>
      )}

      {/* Botón con Calendario Visual */}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={`h-10 px-3 bg-white border-emerald-300 text-xs font-bold flex items-center gap-2 ${
              dateFrom ? "border-teal-600 bg-teal-50 text-teal-950" : "text-emerald-950"
            }`}
          >
            <CalendarDays className="w-4 h-4 text-teal-700 shrink-0" />
            <span className="truncate max-w-[220px]">{rangeButtonLabel}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-3 bg-white border-slate-200 shadow-xl rounded-2xl" align="end">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs font-extrabold text-slate-900">
                Buscar por fecha o rango en calendario
              </span>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setRangeState(undefined);
                    onDateRangeChange("", "");
                  }}
                  className="text-[11px] font-bold text-red-600 hover:underline flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" /> Limpiar
                </button>
              )}
            </div>

            <Calendar
              mode="range"
              locale={es}
              selected={rangeState}
              onSelect={handleCalendarSelect}
              modifiers={{ hasEvent: markedDates }}
              modifiersClassNames={{
                hasEvent: "bg-teal-100 text-teal-950 font-extrabold ring-1 ring-teal-400",
              }}
              numberOfMonths={1}
            />

            {buckets && buckets.length > 0 && (
              <div className="border-t border-slate-100 pt-2 space-y-1.5 max-w-[280px]">
                <p className="text-[11px] font-bold text-slate-500">
                  Fechas registradas de este evento:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {buckets.map((b) => (
                    <button
                      key={`pill-${b.edicion}-${b.fechaKey}`}
                      type="button"
                      onClick={() => {
                        onFilterEditionChange(String(b.edicion));
                        onDateRangeChange("", "");
                        setOpen(false);
                      }}
                      className={`text-[11px] px-2 py-1 rounded-lg font-bold border transition-colors ${
                        (filterEdition === String(b.edicion) || (filterEdition === "current" && b.isCurrent))
                          ? "bg-teal-700 text-white border-teal-700"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50"
                      }`}
                    >
                      {b.label} ({b.count})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {(dateFrom || dateTo) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setRangeState(undefined);
            onDateRangeChange("", "");
          }}
          className="h-9 px-2 text-xs text-red-600 hover:bg-red-50 font-bold"
          title="Quitar filtro de calendario"
        >
          <X className="w-3.5 h-3.5 mr-1" /> Quitar fecha
        </Button>
      )}
    </div>
  );
}
