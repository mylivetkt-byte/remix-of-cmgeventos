import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, AlertCircle, ArrowLeft } from "lucide-react";
import { generateAndUploadInvitationPdf } from "@/lib/pdf-generator";
import { DigitalTicketCard, DigitalTicketData } from "@/components/ticket/DigitalTicketCard";

const DownloadInvitation = () => {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [ticket, setTicket] = useState<DigitalTicketData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const fetchRegistration = async () => {
      if (!id) {
        if (isMounted) {
          setError("Enlace inválido");
          setLoading(false);
        }
        return;
      }

      const { data: reg, error: fetchErr } = await supabase
        .from("registrations")
        .select("id, event_id, nombres, apellidos, qr_code, asistio, pdf_url, estado_pago, red_id, cdp_id")
        .eq("id", id)
        .single();

      if (fetchErr || !reg) {
        if (isMounted) {
          setError("Boleta o invitación no encontrada");
          setLoading(false);
        }
        return;
      }

      // Cargar datos del evento
      let eventData: any = null;
      if (reg.event_id) {
        const { data: evt } = await supabase
          .from("events")
          .select("nombre, fecha_evento, lugar_evento, banner_url, logo_url, color_primario, es_de_pago")
          .eq("id", reg.event_id)
          .maybeSingle();
        eventData = evt;
      }

      if (!eventData) {
        const { data: cfg } = await supabase
          .from("event_config")
          .select("nombre_evento, fecha_evento, lugar_evento, logo_url")
          .limit(1)
          .maybeSingle();
        if (cfg) {
          eventData = {
            nombre: cfg.nombre_evento,
            fecha_evento: cfg.fecha_evento,
            lugar_evento: cfg.lugar_evento,
            banner_url: cfg.logo_url,
          };
        }
      }

      // Cargar RED (con color, fallback si la columna color aún no existe en BD) y CDP
      let redNombre: string | null = null;
      let redColor: string | null = null;
      let redOrden: number | null = null;
      if (reg.red_id) {
        const { data: redRow, error: redErr } = await supabase
          .from("catalog_red")
          .select("nombre, color, orden")
          .eq("id", reg.red_id)
          .maybeSingle();
        if (!redErr && redRow) {
          redNombre = redRow.nombre;
          redColor = (redRow as any).color || null;
          redOrden = redRow.orden ?? null;
        } else if (redErr && redErr.message?.includes("color")) {
          const { data: fallbackRed } = await supabase
            .from("catalog_red")
            .select("nombre, orden")
            .eq("id", reg.red_id)
            .maybeSingle();
          if (fallbackRed) {
            redNombre = fallbackRed.nombre;
            redOrden = fallbackRed.orden ?? null;
          }
        }
      }

      let cdpNombre: string | null = null;
      if (reg.cdp_id) {
        const { data: cdpRow } = await supabase
          .from("catalog_cdp")
          .select("nombre")
          .eq("id", reg.cdp_id)
          .maybeSingle();
        if (cdpRow?.nombre) cdpNombre = cdpRow.nombre;
      }

      if (isMounted) {
        setTicket({
          registrationId: reg.id,
          nombres: reg.nombres,
          apellidos: reg.apellidos,
          qrCode: reg.qr_code || reg.id,
          asistio: reg.asistio,
          pdfUrl: reg.pdf_url,
          estadoPago: reg.estado_pago,
          eventName: eventData?.nombre || "Evento CMG",
          eventFecha: eventData?.fecha_evento || null,
          eventLugar: eventData?.lugar_evento || null,
          eventBannerUrl: eventData?.banner_url || eventData?.logo_url || null,
          eventColor: eventData?.color_primario || null,
          esDePago: eventData?.es_de_pago || false,
          redNombre,
          redColor,
          redOrden,
          cdpNombre,
        });
        setLoading(false);
      }

      // Si aún no tiene PDF generado, generarlo en segundo plano
      if (!reg.pdf_url && isMounted) {
        setGenerating(true);
        try {
          const res = await generateAndUploadInvitationPdf(id);
          if (res.success && res.pdfUrl && isMounted) {
            setTicket((prev) => (prev ? { ...prev, pdfUrl: res.pdfUrl } : prev));
          }
        } catch (_) {}
        if (isMounted) setGenerating(false);
      }
    };

    fetchRegistration();

    return () => {
      isMounted = false;
    };
  }, [id]);

  const handleGeneratePdf = async () => {
    if (!id) return;
    setGenerating(true);
    try {
      const res = await generateAndUploadInvitationPdf(id);
      if (res.success && res.pdfUrl) {
        setTicket((prev) => (prev ? { ...prev, pdfUrl: res.pdfUrl } : prev));
      }
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-9 w-9 animate-spin text-teal-600" />
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center px-6 text-center space-y-4">
        <AlertCircle className="h-12 w-12 text-red-500" />
        <h1 className="text-xl font-bold">{error || "Invitación no encontrada"}</h1>
        <p className="text-sm text-slate-500 max-w-sm">
          El enlace puede ser incorrecto o la boleta ya no está disponible.
        </p>
        <Link to="/">
          <Button variant="outline" className="border-slate-300 text-slate-700 hover:bg-slate-100">
            <ArrowLeft className="w-4 h-4 mr-2" /> Ir al inicio
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-900 py-8 px-4 flex flex-col items-center justify-center space-y-5 font-sans">
      <div className="text-center space-y-1">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-slate-500">
          Doxa Eventos • Centro Mundial de Gloria
        </p>
        <h1 className="text-lg font-extrabold text-slate-900">Boleta Digital Oficial</h1>
      </div>

      <DigitalTicketCard
        ticket={ticket}
        generatingPdf={generating}
        onGeneratePdf={handleGeneratePdf}
      />

      <Link to="/" className="text-xs text-slate-500 hover:text-slate-800 transition-colors font-medium">
        ← Volver al catálogo de eventos
      </Link>
    </div>
  );
};

export default DownloadInvitation;
