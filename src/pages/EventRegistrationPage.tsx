import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useEventBySlug, useEventFields } from "@/hooks/useEvents";
import { RegistrationForm } from "@/components/registration/RegistrationForm";
import { DynamicRegistrationForm } from "@/components/registration/DynamicRegistrationForm";
import { RetiroSanidadForm } from "@/components/registration/RetiroSanidadForm";
import { SuccessScreen } from "@/components/registration/SuccessScreen";
import { SplashScreen } from "@/components/SplashScreen";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Calendar, MapPin, Ticket, AlertCircle, Sparkles } from "lucide-react";
import { formatEventDateTime } from "@/lib/date-utils";
import { resolveEffectiveEventState } from "@/lib/edition-utils";

interface SuccessData {
  nombres: string;
  pdfUrl: string | null;
  registrationId: string;
}

export const EventRegistrationPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const { data: event, isLoading, isError } = useEventBySlug(slug);
  const { data: fieldConfigs } = useEventFields(event?.id);
  const [successData, setSuccessData] = useState<SuccessData | null>(null);

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return null;
    const dt = formatEventDateTime(dateStr);
    return dt.fullDateText || dt.eventDate;
  };

  const effectiveState = event ? resolveEffectiveEventState(event) : { effectiveFecha: null, effectiveEdicion: 1 };
  const effectiveEventFecha = effectiveState.effectiveFecha || event?.fecha_evento;

  const getWhatsAppUrl = () => {
    if (!successData || !event) return "";
    const dt = formatEventDateTime(effectiveEventFecha);
    const downloadUrl = `${window.location.origin}/descargar/${successData.registrationId}`;
    const rawMsg = event.mensaje_whatsapp || "Hola, aquí está mi invitación al evento.";
    
    let text = rawMsg
      .replace(/{nombres}/gi, successData.nombres || "")
      .replace(/{nombre}/gi, successData.nombres || "")
      .replace(/{nombre_completo}/gi, successData.nombres || "")
      .replace(/{asistente}/gi, successData.nombres || "")
      .replace(/{evento}/gi, event.nombre || "Evento")
      .replace(/{nombre_evento}/gi, event.nombre || "Evento")
      .replace(/{fecha}/gi, dt.fullDateText || dt.eventDate)
      .replace(/{fecha_evento}/gi, dt.eventDate || "")
      .replace(/{hora}/gi, dt.eventTime || "")
      .replace(/{hora_evento}/gi, dt.eventTime || "")
      .replace(/{lugar}/gi, event.lugar_evento || "")
      .replace(/{lugar_evento}/gi, event.lugar_evento || "")
      .replace(/{codigo}/gi, (successData.registrationId || "").slice(0, 8).toUpperCase())
      .replace(/{codigo_registro}/gi, (successData.registrationId || "").slice(0, 8).toUpperCase())
      .replace(/{id}/gi, successData.registrationId || "");

    if (/{enlace}|{link}|{url}/i.test(text)) {
      text = text
        .replace(/{enlace}/gi, downloadUrl)
        .replace(/{link}/gi, downloadUrl)
        .replace(/{url}/gi, downloadUrl);
    } else {
      text = `${text.trim()}\n\n📄 *Descarga tu invitación:* ${downloadUrl}`;
    }

    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-emerald-600" />
      </div>
    );
  }

  if (isError || !event) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center text-emerald-950">
        <AlertCircle className="w-14 h-14 text-amber-600 mb-3" />
        <h2 className="text-2xl font-bold font-heading mb-2">Evento no encontrado</h2>
        <p className="text-emerald-800 text-sm mb-6 max-w-md">
          El evento al que intentas acceder no se encuentra activo en este momento.
        </p>
        <Link to="/">
          <Button className="bg-emerald-800 hover:bg-emerald-900 text-white">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Volver al catálogo
          </Button>
        </Link>
      </div>
    );
  }

  const isDefaultEvent = !event.slug || event.slug === "evento-principal" || event.slug === "evento-default";
  const isRetiroSanidad = event.slug ? event.slug.includes("retiro-sanidad") : false;

  const mensajePersonalizado = (event as any).mensaje_personalizado as string | null;
  const proteccionDatos = (event as any).proteccion_datos as string | null;
  const rawBloques = (event as any).bloques_orden;
  const bloques: string[] = Array.isArray(rawBloques) && rawBloques.length
    ? rawBloques
    : ["mensaje", "formulario", "proteccion"];


  return (
    <div className="min-h-screen py-8 px-4 flex flex-col items-center justify-between font-sans bg-slate-50 text-slate-900 selection:bg-teal-200">
      {/* Intro Animada con Logo Metálico DOXA EVENTOS */}
      <SplashScreen subtitle={`Cargando formulario de ${event?.nombre || "registro"}...`} />

      {/* Botón superior de volver */}
      <div className="w-full max-w-3xl mx-auto flex items-center justify-between mb-6">
        <Link to="/">
          <Button variant="outline" size="sm" className="bg-white border-slate-200 text-slate-700 hover:bg-slate-100 shadow-xs font-semibold rounded-xl text-xs sm:text-sm px-4 py-2">
            <ArrowLeft className="w-4 h-4 mr-2 text-teal-600" />
            Ver Catálogo de Eventos
          </Button>
        </Link>

        {event.es_de_pago ? (
          <Badge className="bg-amber-400 text-slate-950 border-amber-300 font-black px-4 py-1.5 text-xs sm:text-sm shadow-xs rounded-xl">
            Entrada: {new Intl.NumberFormat("es-CO", { style: "currency", currency: event.moneda || "COP", maximumFractionDigits: 0 }).format(event.precio || 0)}
          </Badge>
        ) : (
          <Badge className="bg-teal-100 text-teal-950 border-teal-200 font-extrabold px-4 py-1.5 text-xs sm:text-sm shadow-xs rounded-xl flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-teal-700" />
            Registro Gratuito
          </Badge>
        )}
      </div>

      {/* Contenedor principal de Evento */}
      <div className="w-full max-w-3xl mx-auto space-y-6">
        {/* Banner Ilustrado del Evento (Ajuste Perfecto Completo) */}
        <div className="rounded-3xl overflow-hidden shadow-xs border border-slate-200/80 bg-white relative">
          <div className="h-80 md:h-[440px] w-full relative flex items-end p-6 md:p-8 overflow-hidden bg-slate-900">
            {/* Fondo difuminado para bordes */}
            <img
              src={event.banner_url || event.logo_url || '/images/default_event_banner.jpg'}
              alt=""
              className="absolute inset-0 w-full h-full object-cover blur-xl opacity-45 scale-110 pointer-events-none"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-black/20" />

            {/* Imagen Principal Adaptable Completa */}
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <img
                src={event.banner_url || event.logo_url || '/images/default_event_banner.jpg'}
                alt={event.nombre}
                className="max-h-full max-w-full object-contain drop-shadow-2xl rounded-2xl"
              />
            </div>

            <div className="relative z-10 flex items-center gap-4 text-white">
              {event.logo_url && event.banner_url && event.logo_url !== event.banner_url && (
                <img
                  src={event.logo_url}
                  alt={event.nombre}
                  className="h-16 w-16 md:h-20 md:w-20 rounded-2xl object-contain bg-white p-1.5 border-2 border-teal-500 shadow-xl shrink-0"
                />
              )}

              <div className="bg-slate-950/70 backdrop-blur-md p-4 rounded-2xl border border-white/10">
                <h1 className="text-xl md:text-3xl font-black font-heading leading-tight text-white">
                  {event.nombre}
                </h1>
                <p className="text-xs sm:text-sm text-teal-300 font-bold mt-0.5">Centro Mundial de Gloria</p>
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8 bg-white space-y-4">
            {event.descripcion && (
              <p className="text-sm md:text-base text-slate-700 leading-relaxed font-medium">{event.descripcion}</p>
            )}

            {/* Instrucciones de Pago */}
            {event.es_de_pago && (
              <div className="bg-amber-50/90 p-5 rounded-2xl border border-amber-200 space-y-2 text-sm text-amber-950 shadow-xs">
                <div className="font-extrabold flex items-center gap-2 text-amber-900 text-base">
                  <Ticket className="w-5 h-5 text-amber-700" />
                  Instrucciones de Pago ({new Intl.NumberFormat("es-CO", { style: "currency", currency: event.moneda || "COP", maximumFractionDigits: 0 }).format(event.precio || 0)})
                </div>
                {event.instrucciones_pago ? (
                  <p className="whitespace-pre-line text-slate-800 leading-relaxed font-medium">{event.instrucciones_pago}</p>
                ) : (
                  <p className="text-slate-600 font-medium">Realiza tu transferencia a las cuentas oficiales de la iglesia para confirmar tu boleta.</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-900 font-bold pt-1">
              {effectiveEventFecha && (
                <div className="flex items-center gap-2 bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200">
                  <Calendar className="w-4 h-4 text-teal-700" />
                  <span className="capitalize">{formatDate(effectiveEventFecha)}</span>
                </div>
              )}
              {event.lugar_evento && (
                <div className="flex items-center gap-2 bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200">
                  <MapPin className="w-4 h-4 text-teal-700" />
                  <span>{event.lugar_evento}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {bloques.map((bloque) => {
          if (bloque === "mensaje") {
            if (!mensajePersonalizado) return null;
            return (
              <div key="mensaje" className="bg-teal-50 border border-teal-200 rounded-3xl p-6 md:p-8 shadow-xs">
                <p className="whitespace-pre-line text-sm md:text-base text-slate-800 leading-relaxed font-medium">
                  {mensajePersonalizado}
                </p>
              </div>
            );
          }

          if (bloque === "proteccion") {
            if (!proteccionDatos) return null;
            return (
              <div key="proteccion" className="bg-slate-100 border border-slate-200 rounded-3xl p-6 md:p-8 shadow-xs">
                <h2 className="text-sm font-extrabold text-slate-900 mb-2 uppercase tracking-wide">
                  Protección de datos
                </h2>
                <p className="whitespace-pre-line text-xs md:text-sm text-slate-600 leading-relaxed">
                  {proteccionDatos}
                </p>
              </div>
            );
          }

          return (
            <div key="formulario" className="bg-white rounded-3xl p-6 md:p-10 shadow-xs border border-slate-200/80">
              {successData ? (
                <SuccessScreen
                  nombres={successData.nombres}
                  pdfUrl={successData.pdfUrl}
                  whatsappUrl={getWhatsAppUrl()}
                  onReset={() => setSuccessData(null)}
                  registrationId={successData.registrationId}
                />
              ) : (fieldConfigs && fieldConfigs.length > 0) ? (
                <DynamicRegistrationForm
                  eventId={event.id}
                  edicionActual={effectiveState.effectiveEdicion}
                  eventFecha={effectiveEventFecha}
                  onSuccess={setSuccessData}
                />
              ) : isRetiroSanidad ? (
                <RetiroSanidadForm
                  eventId={event.id}
                  edicionActual={effectiveState.effectiveEdicion}
                  eventFecha={effectiveEventFecha}
                  onSuccess={setSuccessData}
                />
              ) : (
                <DynamicRegistrationForm
                  eventId={event.id}
                  edicionActual={effectiveState.effectiveEdicion}
                  eventFecha={effectiveEventFecha}
                  onSuccess={setSuccessData}
                />
              )}
            </div>
          );
        })}
      </div>

      <footer className="mt-10 text-center text-xs sm:text-sm text-slate-500 font-semibold">
        Doxa Eventos • Centro Mundial de Gloria
      </footer>
    </div>
  );
};

export default EventRegistrationPage;
