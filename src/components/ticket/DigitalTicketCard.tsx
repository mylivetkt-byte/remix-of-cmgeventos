import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Check, Copy, Download, Loader2, ShieldCheck } from "lucide-react";
import { formatEventDateTime, formatFullName } from "@/lib/date-utils";
import { getSoftTintHex, hexToRgba, resolveRedColor } from "@/lib/red-color";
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
  const softTextHex = getSoftTintHex(accentHex, 0.52);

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
      className={`relative w-full mx-auto rounded-3xl overflow-hidden shadow-2xl border backdrop-blur-md transition-all text-white ${
        compact ? "max-w-sm" : "max-w-[390px]"
      }`}
      style={{
        background: `linear-gradient(180deg, #191A2B 0%, #141522 55%, #11121D 100%)`,
        borderColor: hexToRgba(accentHex, 0.28),
        boxShadow: `0 24px 60px -15px ${hexToRgba(accentHex, 0.26)}`,
      }}
    >
      {/* Resplandor superior translúcido desvaneciente del color de la RED */}
      <div
        className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-[120%] h-44 blur-2xl opacity-55"
        style={{
          background: `radial-gradient(ellipse at top, ${hexToRgba(accentHex, 0.45)} 0%, ${hexToRgba(accentHex, 0.12)} 50%, transparent 80%)`,
        }}
      />

      {/* Cabecera con banner del evento + degradado desvaneciente */}
      <div className="relative h-44 w-full overflow-hidden flex flex-col justify-end p-5">
        <img
          src={bannerSrc}
          alt={ticket.eventName || "Evento"}
          className="absolute inset-0 w-full h-full object-cover opacity-35 scale-105"
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(180deg, ${hexToRgba(accentHex, 0.16)} 0%, rgba(20,21,34,0.68) 48%, #141522 100%)`,
          }}
        />

        {/* Badges translúcidos estilo Boletería */}
        <div className="relative z-10 flex flex-wrap items-center gap-2 mb-2.5">
          <span
            className="px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wide backdrop-blur-md border"
            style={{
              backgroundColor: hexToRgba(accentHex, 0.22),
              borderColor: hexToRgba(accentHex, 0.42),
              color: softTextHex,
            }}
          >
            {ticket.redNombre ? `RED ${ticket.redNombre}` : "ENTRADA GENERAL"}
          </span>

          {ticket.cdpNombre && (
            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-white/10 text-slate-200 border border-white/15 backdrop-blur-md">
              {ticket.cdpNombre}
            </span>
          )}
        </div>

        {/* Título y Fecha */}
        <div className="relative z-10 space-y-0.5">
          <h2 className="text-xl font-black tracking-tight text-white uppercase leading-tight line-clamp-2">
            {ticket.eventName || "Evento CMG"}
          </h2>
          <p className="text-xs text-slate-300/90 font-medium capitalize">
            {dateText}
          </p>
        </div>
      </div>

      {/* Cuerpo con cuadrícula de datos translúcida */}
      <div className="relative z-10 px-5 pt-2 pb-5 space-y-4">
        <div
          className="rounded-2xl p-4 grid grid-cols-2 gap-x-4 gap-y-3 border backdrop-blur-sm"
          style={{
            background: `linear-gradient(135deg, ${hexToRgba(accentHex, 0.08)} 0%, rgba(255,255,255,0.025) 100%)`,
            borderColor: hexToRgba(accentHex, 0.18),
          }}
        >
          <div>
            <p className="text-[11px] text-slate-400 font-medium">Titular</p>
            <p className="text-sm font-extrabold text-white leading-snug break-words">
              {attendeeName}
            </p>
          </div>

          <div>
            <p className="text-[11px] text-slate-400 font-medium">RED Ministerial</p>
            <p className="text-sm font-extrabold leading-snug" style={{ color: softTextHex }}>
              {ticket.redNombre || "General"}
            </p>
          </div>

          <div>
            <p className="text-[11px] text-slate-400 font-medium">Código Boleta</p>
            <p className="text-xs font-mono font-bold text-slate-200 tracking-wide">
              {ticketCode}
            </p>
          </div>

          <div>
            <p className="text-[11px] text-slate-400 font-medium">Estado</p>
            {ticket.asistio ? (
              <p className="text-xs font-extrabold text-sky-400 flex items-center gap-1">
                <span>●</span> Ingresó
              </p>
            ) : (
              <p className="text-xs font-extrabold text-emerald-400 flex items-center gap-1">
                <span>●</span> Activa
              </p>
            )}
          </div>
        </div>

        {/* Caja Blanca con Código QR */}
        <div className="bg-white rounded-2xl p-4 flex flex-col items-center text-center shadow-inner">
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
              backgroundColor: hexToRgba(accentHex, 0.10),
              borderColor: hexToRgba(accentHex, 0.22),
              color: accentHex,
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

        {/* Acciones inferiores translúcidas */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          {showShareLinkButton && (
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyLink}
              className="bg-white/[0.04] hover:bg-white/[0.10] border-white/15 text-slate-200 text-xs font-bold h-10 rounded-xl backdrop-blur-sm"
            >
              {copied ? <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 mr-1.5" />}
              {copied ? "Copiado" : "Copiar Enlace"}
            </Button>
          )}

          {ticket.pdfUrl ? (
            <Button
              type="button"
              variant="outline"
              asChild
              className={`text-xs font-extrabold h-10 rounded-xl backdrop-blur-sm transition-all hover:brightness-110 ${
                showShareLinkButton ? "" : "col-span-2"
              }`}
              style={{
                backgroundColor: hexToRgba(accentHex, 0.16),
                borderColor: hexToRgba(accentHex, 0.36),
                color: softTextHex,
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
              className={`text-xs font-extrabold h-10 rounded-xl backdrop-blur-sm transition-all hover:brightness-110 ${
                showShareLinkButton ? "" : "col-span-2"
              }`}
              style={{
                backgroundColor: hexToRgba(accentHex, 0.16),
                borderColor: hexToRgba(accentHex, 0.36),
                color: softTextHex,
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
