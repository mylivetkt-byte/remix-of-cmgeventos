import { useState } from "react";
import { es } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { ScheduledEventDate } from "@/integrations/supabase/event-types";
import { formatEventDateTime, getColombiaDateKey, toColombiaISO, toDateTimeLocalInput } from "@/lib/date-utils";
import { CalendarDays, CheckCircle2, Clock, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";

interface EventCalendarEditorProps {
  scheduledDates: ScheduledEventDate[];
  activeEdicion: number;
  activeFechaEvento: string; // formato datetime-local YYYY-MM-DDTHH:mm
  autoAdvance: boolean;
  onChange: (next: {
    scheduledDates: ScheduledEventDate[];
    activeEdicion: number;
    activeFechaEvento: string;
    autoAdvance: boolean;
  }) => void;
}

function parseLocalDateFromKey(dateKey: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return undefined;
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function EventCalendarEditor({
  scheduledDates,
  activeEdicion,
  activeFechaEvento,
  autoAdvance,
  onChange,
}: EventCalendarEditorProps) {
  const [defaultTime, setDefaultTime] = useState<string>(() => {
    if (activeFechaEvento && activeFechaEvento.includes("T")) {
      return activeFechaEvento.slice(11, 16) || "08:00";
    }
    return "08:00";
  });

  const sortedDates = [...scheduledDates].sort((a, b) => a.fecha.localeCompare(b.fecha));

  const scheduledDayObjects = sortedDates
    .map((s) => parseLocalDateFromKey(getColombiaDateKey(s.fecha)))
    .filter((d): d is Date => Boolean(d));

  const activeItem = sortedDates.find((s) => s.edicion === activeEdicion);
  const activeDayObj = activeItem
    ? parseLocalDateFromKey(getColombiaDateKey(activeItem.fecha))
    : parseLocalDateFromKey(activeFechaEvento ? activeFechaEvento.slice(0, 10) : "");

  const handleSelectDay = (day: Date | undefined) => {
    if (!day) return;
    const dateKey = formatDateKey(day);

    const existing = sortedDates.find((s) => getColombiaDateKey(s.fecha) === dateKey);
    if (existing) {
      // Si ya está en el calendario, activarla directamente
      const localInput = toDateTimeLocalInput(existing.fecha) || `${dateKey}T${defaultTime}`;
      onChange({
        scheduledDates: sortedDates,
        activeEdicion: existing.edicion,
        activeFechaEvento: localInput,
        autoAdvance,
      });
      toast.info(`Fecha seleccionada como activa: ${formatEventDateTime(existing.fecha).eventDate}`);
      return;
    }

    const maxEd = sortedDates.reduce((acc, s) => Math.max(acc, s.edicion || 1), activeEdicion || 0);
    const nextEd = sortedDates.length === 0 ? Math.max(1, activeEdicion || 1) : maxEd + 1;
    const localVal = `${dateKey}T${defaultTime || "08:00"}`;
    const isoVal = toColombiaISO(localVal) || localVal;

    const newItem: ScheduledEventDate = {
      id: `${dateKey}-${nextEd}`,
      fecha: isoVal,
      edicion: nextEd,
    };

    const nextList = [...sortedDates, newItem].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const shouldActivate = sortedDates.length === 0 || !activeFechaEvento;

    onChange({
      scheduledDates: nextList,
      activeEdicion: shouldActivate ? newItem.edicion : activeEdicion,
      activeFechaEvento: shouldActivate ? localVal : activeFechaEvento,
      autoAdvance,
    });
    toast.success(`Fecha agregada al calendario: ${formatEventDateTime(isoVal).eventDate}`);
  };

  const handleActivate = (item: ScheduledEventDate) => {
    const localInput = toDateTimeLocalInput(item.fecha) || `${getColombiaDateKey(item.fecha)}T08:00`;
    onChange({
      scheduledDates: sortedDates,
      activeEdicion: item.edicion,
      activeFechaEvento: localInput,
      autoAdvance,
    });
    toast.success(`Fecha activa cambiada a ${formatEventDateTime(item.fecha).eventDate}`);
  };

  const handleUpdateTime = (edicion: number, newTime: string) => {
    const nextList = sortedDates.map((item) => {
      if (item.edicion !== edicion) return item;
      const key = getColombiaDateKey(item.fecha) || item.fecha.slice(0, 10);
      const localVal = `${key}T${newTime || "08:00"}`;
      return { ...item, fecha: toColombiaISO(localVal) || localVal };
    });

    const updatedActive = nextList.find((i) => i.edicion === activeEdicion);
    onChange({
      scheduledDates: nextList,
      activeEdicion,
      activeFechaEvento:
        edicion === activeEdicion && updatedActive
          ? toDateTimeLocalInput(updatedActive.fecha)
          : activeFechaEvento,
      autoAdvance,
    });
  };

  const handleUpdateTitle = (edicion: number, titulo: string) => {
    const nextList = sortedDates.map((item) =>
      item.edicion === edicion ? { ...item, titulo: titulo || undefined } : item
    );
    onChange({
      scheduledDates: nextList,
      activeEdicion,
      activeFechaEvento,
      autoAdvance,
    });
  };

  const handleRemoveDate = (edicion: number) => {
    const nextList = sortedDates.filter((item) => item.edicion !== edicion);
    let nextActiveEd = activeEdicion;
    let nextActiveFecha = activeFechaEvento;

    if (edicion === activeEdicion) {
      const fallback = nextList[0];
      if (fallback) {
        nextActiveEd = fallback.edicion;
        nextActiveFecha = toDateTimeLocalInput(fallback.fecha);
      } else {
        nextActiveFecha = "";
      }
    }

    onChange({
      scheduledDates: nextList,
      activeEdicion: nextActiveEd,
      activeFechaEvento: nextActiveFecha,
      autoAdvance,
    });
  };

  return (
    <div className="bg-slate-50/90 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <Label className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-teal-700" />
            Calendario de Fechas del Evento (durante el año)
          </Label>
          <p className="text-xs text-slate-600 mt-0.5">
            Haz clic en los días del calendario para programar todas las fechas del año en este mismo evento. Cada fecha mantiene sus propios inscritos y reportes separados sin borrar nada.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shrink-0">
          <Clock className="w-3.5 h-3.5 text-teal-700" />
          <span className="text-xs font-bold text-slate-700">Hora por defecto:</span>
          <input
            type="time"
            value={defaultTime}
            onChange={(e) => setDefaultTime(e.target.value)}
            className="text-xs font-bold text-slate-900 bg-transparent outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Calendario Visual */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-2 flex flex-col items-center shadow-2xs">
          <Calendar
            mode="single"
            locale={es}
            selected={activeDayObj}
            onSelect={handleSelectDay}
            modifiers={{ scheduled: scheduledDayObjects }}
            modifiersClassNames={{
              scheduled: "bg-teal-100 text-teal-950 font-extrabold ring-1 ring-teal-400 hover:bg-teal-200",
            }}
            className="rounded-xl"
          />
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-semibold text-slate-600 pb-2 px-2">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-primary inline-block" /> Fecha activa
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-teal-100 ring-1 ring-teal-400 inline-block" /> Programada en calendario
            </span>
          </div>
        </div>

        {/* Lista de Fechas Programadas */}
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
              Fechas Programadas ({sortedDates.length})
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Haz clic en un día del calendario para añadir otra fecha
            </span>
          </div>

          {sortedDates.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-2">
              <Plus className="w-6 h-6 text-teal-600 mx-auto" />
              <p className="text-xs font-bold text-slate-700">
                Aún no hay fechas en el calendario de este evento.
              </p>
              <p className="text-[11px] text-slate-500">
                Selecciona cualquier día en el calendario de la izquierda para agregar la primera fecha.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {sortedDates.map((item) => {
                const isActive = item.edicion === activeEdicion;
                const dateKey = getColombiaDateKey(item.fecha) || item.fecha.slice(0, 10);
                const localInput = toDateTimeLocalInput(item.fecha);
                const timePart = localInput ? localInput.slice(11, 16) : "08:00";
                const readable = formatEventDateTime(item.fecha).eventDate || dateKey;

                return (
                  <div
                    key={`${item.edicion}-${dateKey}`}
                    className={`p-3 rounded-xl border transition-all space-y-2 ${
                      isActive
                        ? "bg-teal-50/90 border-teal-400 shadow-xs"
                        : "bg-white border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900 capitalize truncate">
                          {readable}
                        </span>
                        {isActive && (
                          <Badge className="bg-teal-700 text-white text-[10px] font-extrabold px-2 py-0.5">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Activa ahora
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!isActive && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleActivate(item)}
                            className="h-7 text-[11px] font-bold border-teal-300 text-teal-800 hover:bg-teal-100 rounded-lg"
                          >
                            Activar esta fecha
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => handleRemoveDate(item.edicion)}
                          className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                          title="Quitar fecha del calendario"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4 flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 h-8">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <input
                          type="time"
                          value={timePart}
                          onChange={(e) => handleUpdateTime(item.edicion, e.target.value)}
                          className="text-xs font-semibold text-slate-800 bg-transparent outline-none w-full"
                        />
                      </div>
                      <div className="sm:col-span-8">
                        <Input
                          value={item.titulo || ""}
                          onChange={(e) => handleUpdateTitle(item.edicion, e.target.value)}
                          placeholder="Etiqueta opcional (ej: Retiro Marzo, 2da jornada...)"
                          className="h-8 text-xs bg-white border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Switch de avance automático */}
          <div className="flex items-center justify-between gap-4 bg-white p-3 rounded-xl border border-slate-200 mt-2">
            <div>
              <Label className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-teal-700" />
                Avanzar automáticamente a la siguiente fecha del calendario
              </Label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Cuando termine el día de la fecha activa, el formulario público pasará automáticamente a la próxima fecha programada.
              </p>
            </div>
            <Switch
              checked={autoAdvance}
              onCheckedChange={(val) =>
                onChange({
                  scheduledDates: sortedDates,
                  activeEdicion,
                  activeFechaEvento,
                  autoAdvance: val,
                })
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
