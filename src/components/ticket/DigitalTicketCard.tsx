import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Check, Copy, Download, Loader2, ShieldCheck } from "lucide-react";
import { formatEventDateTime, formatFullName } from "@/lib/date-utils";
import { getDeepTintHex, getSoftTintHex, hexToRgba, resolveRedColor } from "@/lib/red-color";
import { toast } from "sonner";

export interface DigitalTicketData {
  registrationId: string;
  nombres?: string | null;
  apellidos?: string | null;
  qrCode?: string | null;
  asistio?: boolean | null;
  pdfUrl?: string | null;
  estadoPago?: string | null;
  eventName?: string | null;
  eventFecha?: string | null;
  eventLugar?: string | null;
  eventBannerUrl?: string | null;
  eventColor?: string | null;
  esDePago?: boolean | null;
  redNombre?: string | null;
  redColor?: string | null;
  redOrden?: number | null;
  cdpNombre?: string | null;
}

interface DigitalTicketCardProps {
  ticket: DigitalTicketData;
  generatingPdf?: boolean;
  onGeneratePdf?: () => void;
  showShareLinkButton?: boolean;
  compact?: boolean;
}

export function DigitalTicketCard({
  ticket,
  generatingPdf = false,
  onGeneratePdf,
  showShareLinkButton = true,
  compact = false,
}: DigitalTicketCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const accentHex = resolveRedColor({
    redColor: ticket.redColor,
    redName: ticket.redNombre,
    redOrden: ticket.redOrden,
    fallbackHex: ticket.eventColor || "#0D9488",
  });
  const deepAccentHex = getDeepTintHex(accentHex, 0.28);
  const softBgHex = getSoftTintHex(accentHex, 0.72);
  const cardBgHex = getSoftTintHex(accentHex, 0.85);

  const attendeeName = formatFullName(ticket.nombres, ticket.apellidos);
  const dt = formatEventDateTime(ticket.eventFecha);
  const dateText = dt.fullDateText || dt.eventDate || "Evento CMG";
  const ticketCode = `CMG-${ticket.registrationId.slice(0, 8).toUpperCase()}`;
  const qrPayload = ticket.qrCode || ticket.registrationId;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: 440,
      margin: 1,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [qrPayload]);

  const handleCopyLink = () => {
    const url = `${window.location.origin}/descargar/${ticket.registrationId}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    toast.success("Enlace de boleta copiado");
    setTimeout(() => setCopied(false), 2000);
  };

  const bannerSrc = ticket.eventBannerUrl || "/images/default_event_banner.jpg";

  return (
    <div
      className={`relative w-full mx-auto rounded-3xl overflow-hidden shadow-xl border text-slate-900 ${
        compact ? "max-w-sm" : "max-w-[395px]"
      }`}
      style={{
        backgroundColor: cardBgHex,
        borderColor: hexToRgba(accentHex, 0.45),
        boxShadow: `0 22px 48px -14px ${hexToRgba(accentHex, 0.30)}`,
      }}
    >
      {/* Cabecera: Banner completo arriba con desvanecimiento suave hacia el fondo de la tarjeta */}
      <div className="relative h-44 w-full overflow-hidden">
        <img
          src={bannerSrc}
          alt={ticket.eventName || "Evento"}
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-20"
          style={{
            background: `linear-gradient(180deg, transparent 0%, ${hexToRgba(cardBgHex, 0.72)} 55%, ${cardBgHex} 100%)`,
          }}
        />
      </div>

      {/* Contenido centrado igual a la referencia */}
      <div className="relative z-10 px-5 -mt-2 pb-5 space-y-4">
        {/* Separador dorado sutil */}
        <div className="flex items-center justify-center gap-2">
          <span className="h-[1px] w-12 bg-amber-500/45" />
          <span className="text-[10px] text-amber-600/80">✦</span>
          <span className="h-[1px] w-12 bg-amber-500/45" />
        </div>

        {/* RED • CDP, Título, Fecha y Lugar centrados */}
        <div className="text-center space-y-1">
          <p className="text-xs font-extrabold tracking-wide" style={{ color: deepAccentHex }}>
            {ticket.redNombre ? `RED ${ticket.redNombre.toUpperCase()}` : "ENTRADA GENERAL"}
            {ticket.cdpNombre && (
              <span className="font-semibold italic text-slate-600"> • {ticket.cdpNombre}</span>
            )}
          </p>

          <h2 className="text-2xl font-serif font-black tracking-wide text-amber-800/90 uppercase leading-tight">
            {ticket.eventName || "Evento CMG"}
          </h2>

          <p className="text-xs text-slate-700 font-semibold italic capitalize">
            {dateText}
          </p>
          {ticket.eventLugar && (
            <p className="text-[11px] text-slate-600 font-medium">
              Lugar: {ticket.eventLugar}
            </p>
          )}
        </div>

        {/* Cuadrícula 2x2 translúcida con divisor vertical */}
        <div
          className="rounded-2xl p-4 grid grid-cols-2 gap-x-4 gap-y-3 border relative"
          style={{
            background: `linear-gradient(135deg, ${hexToRgba(accentHex, 0.16)} 0%, ${softBgHex} 100%)`,
            borderColor: hexToRgba(accentHex, 0.35),
          }}
        >
          <div className="border-r pr-3" style={{ borderColor: hexToRgba(accentHex, 0.22) }}>
            <p className="text-[11px] text-slate-500 font-medium italic">Titular</p>
            <p className="text-sm font-extrabold text-amber-900 leading-snug break-words uppercase">
              {attendeeName}
            </p>
          </div>

          <div className="pl-1">
            <p className="text-[11px] text-slate-500 font-medium italic">Red Ministerial</p>
            <p className="text-sm font-extrabold italic leading-snug" style={{ color: deepAccentHex }}>
              {ticket.redNombre || "General"}
            </p>
          </div>

          <div className="border-r pr-3" style={{ borderColor: hexToRgba(accentHex, 0.22) }}>
            <p className="text-[11px] text-slate-500 font-medium italic">Código Boleta:</p>
            <p className="text-xs font-mono font-bold text-slate-800 tracking-wide">
              {ticketCode}
            </p>
          </div>

          <div className="pl-1">
            <p className="text-[11px] text-slate-500 font-medium italic">Estado:</p>
            {ticket.asistio ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-sky-100 text-sky-700">
                <span>●</span> Ingresó
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100/90 text-emerald-700">
                <span>●</span> Activo
              </span>
            )}
          </div>
        </div>

        {/* Caja Blanca con Código QR */}
        <div
          className="bg-white rounded-2xl p-4 flex flex-col items-center text-center border"
          style={{ borderColor: hexToRgba(accentHex, 0.20) }}
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR ${ticketCode}`}
              className="w-48 h-48 object-contain"
            />
          ) : (
            <div className="w-48 h-48 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
            </div>
          )}

          <div
            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border"
            style={{
              backgroundColor: hexToRgba(accentHex, 0.22),
              borderColor: hexToRgba(accentHex, 0.45),
              color: deepAccentHex,
            }}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: accentHex }}
            />
            {ticket.redNombre ? `Pase identificado · RED ${ticket.redNombre}` : "Pase Digital Oficial"}
          </div>

          <p className="text-[11px] text-slate-500 mt-1.5 font-medium flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
            Presenta este código QR en la entrada del evento
          </p>
        </div>

        {/* Acciones inferiores */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          {showShareLinkButton && (
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyLink}
              className="bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 text-xs font-bold h-10 rounded-xl"
            >
              {copied ? <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 mr-1.5" />}
              {copied ? "Copiado" : "Copiar Enlace"}
            </Button>
          )}

          {ticket.pdfUrl ? (
            <Button
              type="button"
              variant="outline"
              asChild
              className={`text-xs font-extrabold h-10 rounded-xl transition-all hover:brightness-95 ${
                showShareLinkButton ? "" : "col-span-2"
              }`}
              style={{
                backgroundColor: hexToRgba(accentHex, 0.26),
                borderColor: hexToRgba(accentHex, 0.50),
                color: deepAccentHex,
              }}
            >
              <a href={ticket.pdfUrl} target="_blank" rel="noopener noreferrer">
                <Download className="w-3.5 h-3.5 mr-1.5" />
                PDF Oficial
              </a>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={onGeneratePdf}
              disabled={generatingPdf || !onGeneratePdf}
              className={`text-xs font-extrabold h-10 rounded-xl transition-all hover:brightness-95 ${
                showShareLinkButton ? "" : "col-span-2"
              }`}
              style={{
                backgroundColor: hexToRgba(accentHex, 0.26),
                borderColor: hexToRgba(accentHex, 0.50),
                color: deepAccentHex,
              }}
            >
              {generatingPdf ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 mr-1.5" />
              )}
              {generatingPdf ? "Generando PDF..." : "PDF Oficial"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
