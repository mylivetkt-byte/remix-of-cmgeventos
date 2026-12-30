import jsPDF from "jspdf";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { formatEventDateTime, formatFullName } from "@/lib/date-utils";
import { resolveRedColor } from "@/lib/red-color";

type RGB = [number, number, number];

function hexToRgb(hex: string, fallback: RGB): RGB {
  try {
    let clean = hex.replace("#", "").trim();
    if (clean.length === 3) clean = clean.split("").map((c) => c + c).join("");
    if (clean.length !== 6) return fallback;
    const n = parseInt(clean, 16);
    if (isNaN(n)) return fallback;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } catch {
    return fallback;
  }
}

function mixRgb(a: RGB, b: RGB, ratioB: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * ratioB),
    Math.round(a[1] + (b[1] - a[1]) * ratioB),
    Math.round(a[2] + (b[2] - a[2]) * ratioB),
  ];
}

function roundedRect(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  style: "F" | "S" | "FD" | "DF" = "F"
) {
  doc.roundedRect(x, y, w, h, r, r, style);
}

export interface GeneratePdfResult {
  success: boolean;
  pdfUrl?: string;
  error?: string;
}

/**
 * Genera y sube el pase PDF oficial con el diseño tipo Boleta Digital y el color translúcido/desvaneciente de la RED.
 */
export async function generateAndUploadInvitationPdf(registrationId: string): Promise<GeneratePdfResult> {
  try {
    // 1. Obtener datos del registro
    const { data: reg, error: regErr } = await supabase
      .from("registrations")
      .select("*")
      .eq("id", registrationId)
      .single();

    if (regErr || !reg) {
      throw new Error("Registro no encontrado");
    }

    // 2. Obtener datos del evento o de event_config
    let eventName = "Evento CMG";
    let eventPlace = "";
    let eventDate = "";
    let eventTime = "";
    let eventImage: string | null = null;
    let primaryHex = "#0D9488";
    let isPaidEvent = false;

    if (reg.event_id) {
      const { data: evt } = await supabase
        .from("events")
        .select("*")
        .eq("id", reg.event_id)
        .maybeSingle();

      if (evt) {
        eventName = evt.nombre || eventName;
        eventPlace = evt.lugar_evento || "";
        eventImage = evt.banner_url || evt.logo_url || null;
        primaryHex = evt.color_primario || primaryHex;
        isPaidEvent = Boolean(evt.es_de_pago && Number(evt.precio || 0) > 0);

        if (evt.fecha_evento) {
          const dt = formatEventDateTime(evt.fecha_evento);
          eventDate = dt.eventDate;
          eventTime = dt.eventTime;
        }
      }
    }

    if (!reg.event_id || !eventName) {
      const { data: config } = await supabase.from("event_config").select("*").limit(1).maybeSingle();
      if (config) {
        eventName = config.nombre_evento || eventName;
        eventPlace = config.lugar_evento || eventPlace;
        eventImage = config.logo_url || eventImage;
        if (config.fecha_evento) {
          const dt = formatEventDateTime(config.fecha_evento);
          eventDate = dt.eventDate;
          eventTime = dt.eventTime;
        }
      }
    }

    // 2b. Obtener RED y CDP del registro para colorear la boleta según la RED
    let redName = "";
    let redColorHex: string | null = null;
    let redOrden: number | null = null;
    let cdpName = "";

    if (reg.red_id) {
      const { data: redRow, error: redErr } = await supabase
        .from("catalog_red")
        .select("nombre, color, orden")
        .eq("id", reg.red_id)
        .maybeSingle();

      if (!redErr && redRow) {
        redName = redRow.nombre || "";
        redColorHex = (redRow as any).color || null;
        redOrden = redRow.orden ?? null;
      } else if (redErr && redErr.message?.includes("color")) {
        const { data: fallbackRed } = await supabase
          .from("catalog_red")
          .select("nombre, orden")
          .eq("id", reg.red_id)
          .maybeSingle();
        if (fallbackRed) {
          redName = fallbackRed.nombre || "";
          redOrden = fallbackRed.orden ?? null;
        }
      }
    }

    if (reg.cdp_id) {
      const { data: cdpRow } = await supabase
        .from("catalog_cdp")
        .select("nombre")
        .eq("id", reg.cdp_id)
        .maybeSingle();
      if (cdpRow?.nombre) cdpName = cdpRow.nombre;
    }

    if (redName) {
      primaryHex = resolveRedColor({
        redColor: redColorHex,
        redName,
        redOrden,
        fallbackHex: primaryHex,
      });
    }

    // Paleta translúcida / desvaneciente clara con presencia marcada de la RED
    const WHITE: RGB = [255, 255, 255];
    const BLACK: RGB = [15, 23, 42];
    const ACCENT = hexToRgb(primaryHex, [13, 148, 136]);
    const DEEP_ACCENT = mixRgb(ACCENT, BLACK, 0.28);
    const PAGE_BG = mixRgb(ACCENT, WHITE, 0.88);
    const CARD_BG = mixRgb(ACCENT, WHITE, 0.84);
    const CARD_BORDER = mixRgb(ACCENT, WHITE, 0.38);
    const BANNER_TOP = mixRgb(ACCENT, WHITE, 0.45);
    const PILL_BG = mixRgb(ACCENT, WHITE, 0.62);
    const PILL_BORDER = mixRgb(ACCENT, WHITE, 0.35);
    const GRID_BG = mixRgb(ACCENT, WHITE, 0.72);
    const GRID_BORDER = mixRgb(ACCENT, WHITE, 0.45);
    const QR_PILL_BG = mixRgb(ACCENT, WHITE, 0.74);
    const QR_PILL_BORDER = mixRgb(ACCENT, WHITE, 0.45);
    const TEXT_DARK: RGB = [15, 23, 42];
    const TEXT_MUTED: RGB = [100, 116, 139];
    const TEXT_BODY: RGB = [51, 65, 85];

    // 3. Generar QR Code
    const qrDataUrl = await QRCode.toDataURL(registrationId, {
      width: 500,
      margin: 1,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    });

    // 4. Descargar imagen del evento si existe (soporta URL https o data:image/...)
    let eventImgDataUrl: string | null = null;
    let eventImgFormat: "PNG" | "JPEG" = "JPEG";
    if (eventImage) {
      if (eventImage.startsWith("data:image/")) {
        eventImgDataUrl = eventImage;
        eventImgFormat = eventImage.includes("image/png") ? "PNG" : "JPEG";
      } else {
        try {
          const imgRes = await fetch(eventImage);
          if (imgRes.ok) {
            const blob = await imgRes.blob();
            const reader = new FileReader();
            eventImgDataUrl = await new Promise((resolve) => {
              reader.onloadend = () => resolve(reader.result as string);
              reader.readAsDataURL(blob);
            });
            const ct = imgRes.headers.get("content-type") || "image/jpeg";
            eventImgFormat = ct.includes("png") ? "PNG" : "JPEG";
          }
        } catch (_) {}
      }
    }

    // 5. Construir PDF en tamaño A5 con diseño tipo Boleta Digital (fondo claro + tonos translúcidos de la RED)
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a5" });
    const W = doc.internal.pageSize.getWidth(); // 148
    const H = doc.internal.pageSize.getHeight(); // 210
    const CX = W / 2;

    // Fondo de página suave tintado con la RED
    doc.setFillColor(...PAGE_BG);
    doc.rect(0, 0, W, H, "F");

    // Tarjeta principal con tinte translúcido de la RED
    const TX = 14, TY = 10, TW = W - 28, TH = H - 20; // 120 x 190
    doc.setFillColor(...CARD_BG);
    roundedRect(doc, TX, TY, TW, TH, 7, "F");

    // ── CABECERA CON IMAGEN VISIBLE ARRIBA + DEGRADADO DESVANECIENTE ──
    const PAD = 8;
    const innerX = TX + PAD;
    const innerW = TW - PAD * 2;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    const titleLines = doc.splitTextToSize(eventName.toUpperCase(), innerW).slice(0, 2);
    const dateLineText = eventDate
      ? `${eventDate.charAt(0).toUpperCase() + eventDate.slice(1)}${eventTime ? " • " + eventTime : ""}`
      : "Evento CMG";
    const placeLineText = eventPlace ? doc.splitTextToSize(`Lugar: ${eventPlace}`, innerW)[0] : "";

    const imgAreaH = eventImgDataUrl ? 34 : 10;
    const headerH = imgAreaH + 22 + titleLines.length * 5.2 + (placeLineText ? 4.5 : 0);

    // Fondo superior tintado suave con el color de la RED
    doc.setFillColor(...BANNER_TOP);
    roundedRect(doc, TX, TY, TW, headerH, 7, "F");
    doc.rect(TX, TY + headerH - 8, TW, 8, "F");

    // Imagen del evento nítida en la parte superior de la boleta
    if (eventImgDataUrl) {
      try {
        doc.setGState(new (doc as any).GState({ opacity: 0.90 }));
        doc.addImage(eventImgDataUrl, eventImgFormat, TX, TY, TW, imgAreaH + 8);
        doc.setGState(new (doc as any).GState({ opacity: 1 }));
      } catch (_) {}
    }

    // Degradado desvaneciente solo en la parte inferior del banner hacia el color de tarjeta (mantiene la foto arriba visible)
    const fadeSteps = 24;
    const fadeStartY = TY + (eventImgDataUrl ? Math.max(12, imgAreaH - 12) : 2);
    const fadeH = TY + headerH - fadeStartY;
    for (let s = 0; s < fadeSteps; s++) {
      const ratio = s / (fadeSteps - 1);
      const stepColor = mixRgb(BANNER_TOP, CARD_BG, ratio);
      const sy = fadeStartY + (fadeH * s) / fadeSteps;
      const sh = fadeH / fadeSteps + 0.35;
      try {
        doc.setGState(new (doc as any).GState({ opacity: ratio < 0.45 ? 0.25 + ratio * 1.4 : 0.90 + (ratio - 0.45) * 0.18 }));
      } catch (_) {}
      doc.setFillColor(...stepColor);
      doc.rect(TX + 0.2, sy, TW - 0.4, sh, "F");
    }
    try {
      doc.setGState(new (doc as any).GState({ opacity: 1 }));
    } catch (_) {}

    // Dos badges translúcidos estilo Boleta (RED + CDP/Pase)
    let cursorY = TY + imgAreaH - 2;
    const pill1Text = redName ? `RED ${redName.toUpperCase()}` : "ENTRADA GENERAL";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    const pill1W = Math.min(innerW * 0.58, Math.max(26, doc.getTextWidth(pill1Text) + 9));
    doc.setFillColor(...PILL_BG);
    doc.setDrawColor(...PILL_BORDER);
    doc.setLineWidth(0.35);
    roundedRect(doc, innerX, cursorY, pill1W, 6.2, 3.1, "FD");
    doc.setTextColor(...DEEP_ACCENT);
    doc.text(doc.splitTextToSize(pill1Text, pill1W - 5)[0], innerX + pill1W / 2, cursorY + 4.3, { align: "center" });

    const pill2Text = cdpName ? cdpName : "PASE OFICIAL";
    const pill2MaxW = innerW - pill1W - 3;
    if (pill2MaxW >= 22) {
      const pill2W = Math.min(pill2MaxW, Math.max(24, doc.getTextWidth(pill2Text) + 8));
      const pill2X = innerX + pill1W + 3;
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      roundedRect(doc, pill2X, cursorY, pill2W, 6.2, 3.1, "FD");
      doc.setTextColor(...TEXT_BODY);
      doc.text(doc.splitTextToSize(pill2Text, pill2W - 4)[0], pill2X + pill2W / 2, cursorY + 4.3, { align: "center" });
    }

    // Título del evento y fecha/hora (alineado a la izquierda como la boleta original)
    cursorY += 12.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...TEXT_DARK);
    doc.text(titleLines, innerX, cursorY);
    cursorY += titleLines.length * 5.2 + 0.5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(doc.splitTextToSize(dateLineText, innerW)[0], innerX, cursorY);

    if (placeLineText) {
      cursorY += 4.2;
      doc.setFontSize(7.3);
      doc.text(placeLineText, innerX, cursorY);
    }

    // ── CUADRÍCULA 2x2 TRANSLÚCIDA (Titular / RED / Código / Estado) ──
    const gridY = TY + headerH + 2;
    const fullName = formatFullName(reg.nombres, reg.apellidos);
    const colW = (innerW - 10) / 2;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    const nameLines = doc.splitTextToSize(fullName, colW).slice(0, 2);
    const redLabel = redName || "General";
    const redLines = doc.splitTextToSize(redLabel, colW).slice(0, 2);
    const row1H = Math.max(nameLines.length, redLines.length) * 3.9 + 5;

    let payText = "";
    if (isPaidEvent) {
      const payState = reg.estado_pago || "Pendiente";
      if (payState === "Pagado Completo" || payState === "pagado") payText = "Pago completo";
      else if (payState === "Abonado") {
        const pend = Number(reg.monto_pendiente || 0);
        payText = `Abonado${pend > 0 ? ` · Saldo $${pend.toLocaleString("es-CO")}` : ""}`;
      } else if (payState === "Becado") payText = "Becado";
      else payText = "Pago pendiente";
    }

    const gridH = 5 + row1H + 12 + (payText ? 5 : 0);
    doc.setFillColor(...GRID_BG);
    doc.setDrawColor(...GRID_BORDER);
    doc.setLineWidth(0.35);
    roundedRect(doc, innerX, gridY, innerW, gridH, 4, "FD");

    const col1X = innerX + 5;
    const col2X = innerX + innerW / 2 + 2;

    // Fila 1: Titular | RED Ministerial
    const r1Y = gridY + 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.6);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("Titular", col1X, r1Y);
    doc.text("RED Ministerial", col2X, r1Y);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DARK);
    doc.text(nameLines, col1X, r1Y + 4);
    doc.setTextColor(...DEEP_ACCENT);
    doc.text(redLines, col2X, r1Y + 4);

    // Fila 2: Código Boleta | Estado
    const r2Y = r1Y + row1H + 2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.6);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("Código Boleta", col1X, r2Y);
    doc.text("Estado", col2X, r2Y);

    doc.setFont("courier", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_BODY);
    doc.text(`CMG-${registrationId.slice(0, 8).toUpperCase()}`, col1X, r2Y + 4);

    const statusColor: RGB = reg.asistio ? [2, 132, 199] : [5, 150, 105];
    doc.setFillColor(...statusColor);
    doc.circle(col2X + 1.2, r2Y + 3.1, 1, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...statusColor);
    doc.text(reg.asistio ? "Ingresó" : "Activa", col2X + 3.4, r2Y + 4);

    if (payText) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(...DEEP_ACCENT);
      doc.text(payText, col1X, r2Y + 9);
    }

    // ── CAJA BLANCA DEL QR + PÍLDORA TRANSLÚCIDA ───────────────────
    const footerH = 10;
    const footerY = TY + TH - footerH;
    const qrBoxY = gridY + gridH + 4.5;
    const qrBoxH = Math.max(54, footerY - qrBoxY - 2);

    doc.setFillColor(...WHITE);
    doc.setDrawColor(...GRID_BORDER);
    doc.setLineWidth(0.35);
    roundedRect(doc, innerX, qrBoxY, innerW, qrBoxH, 4.5, "FD");

    const pillH = 6.2;
    const qrSize = Math.min(46, qrBoxH - pillH - 15);
    const qrX = CX - qrSize / 2;
    const qrY = qrBoxY + Math.max(4, (qrBoxH - qrSize - pillH - 9) / 2);
    doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize);

    // Píldora translúcida debajo del QR (igual a la boleta original)
    const qrPillY = qrY + qrSize + 3;
    const qrPillLabel = redName ? `Pase identificado · RED ${redName}` : "Pase Digital Oficial";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    const qrPillW = Math.min(innerW - 10, Math.max(44, doc.getTextWidth(qrPillLabel) + 12));
    const qrPillX = CX - qrPillW / 2;

    doc.setFillColor(...QR_PILL_BG);
    doc.setDrawColor(...QR_PILL_BORDER);
    doc.setLineWidth(0.3);
    roundedRect(doc, qrPillX, qrPillY, qrPillW, pillH, 3.1, "FD");

    doc.setFillColor(...ACCENT);
    doc.circle(qrPillX + 4.2, qrPillY + pillH / 2, 1.1, "F");
    doc.setTextColor(...DEEP_ACCENT);
    doc.text(doc.splitTextToSize(qrPillLabel, qrPillW - 9)[0], qrPillX + 7, qrPillY + 4.2);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.4);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("Presenta este código QR en la entrada del evento", CX, qrPillY + pillH + 4.4, { align: "center" });

    // ── PIE DE TARJETA Y BORDE EXTERIOR SUAVE ──────────────────────
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("Centro Mundial de Gloria  •  Doxa Eventos", CX, footerY + 5.5, { align: "center" });

    doc.setDrawColor(...CARD_BORDER);
    doc.setLineWidth(0.5);
    roundedRect(doc, TX, TY, TW, TH, 7, "S");

    // 6. Subir PDF generado a Supabase Storage
    const pdfBlob = doc.output("blob");
    const fileName = `invitation_${registrationId}.pdf`;

    const { error: uploadErr } = await supabase.storage
      .from("invitations")
      .upload(fileName, pdfBlob, {
        contentType: "application/pdf",
        upsert: true,
      });

    if (uploadErr) {
      throw uploadErr;
    }

    const { data: urlData } = supabase.storage.from("invitations").getPublicUrl(fileName);
    const pdfUrl = `${urlData.publicUrl}?t=${Date.now()}`;

    await supabase
      .from("registrations")
      .update({ pdf_url: pdfUrl, qr_code: registrationId })
      .eq("id", registrationId);

    return { success: true, pdfUrl };
  } catch (err: any) {
    console.error("Error al generar PDF:", err);
    return { success: false, error: err.message || "Error desconocido" };
  }
}
