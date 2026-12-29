import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle, MessageCircle, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { DigitalTicketCard, DigitalTicketData } from "@/components/ticket/DigitalTicketCard";
import { generateAndUploadInvitationPdf } from "@/lib/pdf-generator";

interface Props {
  nombres: string;
  pdfUrl: string | null;
  whatsappUrl: string;
  onReset: () => void;
  registrationId: string;
}

export function SuccessScreen({ nombres, whatsappUrl, onReset, registrationId }: Props) {
  const [ticket, setTicket] = useState<DigitalTicketData | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  useEffect(() => {
    let active = true;

    const loadTicketData = async () => {
      const { data: reg } = await supabase
        .from("registrations")
        .select("id, event_id, nombres, apellidos, qr_code, asistio, pdf_url, estado_pago, red_id, cdp_id")
        .eq("id", registrationId)
        .maybeSingle();

      if (!reg || !active) return;

      let eventData: any = null;
      if (reg.event_id) {
        const { data: evt } = await supabase
          .from("events")
          .select("nombre, fecha_evento, lugar_evento, banner_url, logo_url, color_primario, es_de_pago")
          .eq("id", reg.event_id)
          .maybeSingle();
        eventData = evt;
      }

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

      if (active) {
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
      }
    };

    const pollPdf = async () => {
      for (let i = 0; i < 15; i++) {
        if (!active) return;
        const { data } = await supabase
          .from("registrations")
          .select("pdf_url")
          .eq("id", registrationId)
          .single();
        if (data?.pdf_url) {
          if (active) {
            setTicket((prev) => (prev ? { ...prev, pdfUrl: data.pdf_url } : prev));
          }
          return;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    };

    loadTicketData();
    pollPdf();

    return () => {
      active = false;
    };
  }, [registrationId]);

  const handleGeneratePdf = async () => {
    setGeneratingPdf(true);
    try {
      const res = await generateAndUploadInvitationPdf(registrationId);
      if (res.success && res.pdfUrl) {
        setTicket((prev) => (prev ? { ...prev, pdfUrl: res.pdfUrl } : prev));
      }
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center py-6 px-2 text-center animate-fade-in space-y-6">
      <div className="space-y-2">
        <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
          <CheckCircle className="w-9 h-9 text-emerald-700" />
        </div>
        <h2 className="text-2xl font-black font-heading text-slate-900">
          ¡Registro Exitoso!
        </h2>
        <p className="text-sm text-slate-600 max-w-sm mx-auto">
          Gracias, <span className="font-bold text-slate-900">{nombres}</span>. Aquí tienes tu boleta digital identificada con el color de tu RED.
        </p>
      </div>

      {ticket && (
        <DigitalTicketCard
          ticket={ticket}
          generatingPdf={generatingPdf}
          onGeneratePdf={handleGeneratePdf}
          compact
        />
      )}

      <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm">
        <Button size="lg" variant="whatsapp" className="flex-1 rounded-xl font-bold" asChild>
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="mr-2 h-5 w-5" />
            Compartir WhatsApp
          </a>
        </Button>

        <Button size="lg" variant="outline" className="flex-1 rounded-xl font-bold" onClick={onReset}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Nuevo Registro
        </Button>
      </div>
    </div>
  );
}
