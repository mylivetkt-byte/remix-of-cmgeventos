import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { jsPDF } from "https://esm.sh/jspdf@2.5.2";
import QRCode from "https://esm.sh/qrcode@1.5.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

type RGB = [number, number, number];

function rr(doc: any, x: number, y: number, w: number, h: number, r: number, style: string) {
  doc.roundedRect(x, y, w, h, r, r, style);
}

function hexToRgb(hex: string | null | undefined, defaultRgb: RGB): RGB {
  if (!hex) return defaultRgb;
  let clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    clean = clean.split("").map((c) => c + c).join("");
  }
  if (clean.length !== 6) return defaultRgb;
  const num = parseInt(clean, 16);
  if (isNaN(num)) return defaultRgb;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(a: RGB, b: RGB, ratioB: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * ratioB),
    Math.round(a[1] + (b[1] - a[1]) * ratioB),
    Math.round(a[2] + (b[2] - a[2]) * ratioB),
  ];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { registrationId } = await req.json();
    if (!registrationId) {
      return new Response(JSON.stringify({ error: "registrationId required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase    = createClient(supabaseUrl, serviceKey);

    const { data: reg, error: regErr } = await supabase
      .from("registrations")
      .select("*")
      .eq("id", registrationId)
      .single();

    if (regErr || !reg) {
      return new Response(JSON.stringify({ error: "Registration not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

function formatEventDate(fechaStr?: string | null): { dateStr: string; timeStr: string; fullStr: string } {
  if (!fechaStr || typeof fechaStr !== "string" || !fechaStr.trim()) {
    return { dateStr: "", timeStr: "", fullStr: "" };
  }
  const clean = fechaStr.trim();
  try {
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      const [y, m, d] = clean.split("-").map(Number);
      const dateObj = new Date(Date.UTC(y, m - 1, d, 17, 0, 0)); // 12:00 mediodía en Colombia
      let formatted = dateObj.toLocaleDateString("es-CO", {
        timeZone: "America/Bogota",
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      });
      if (formatted) formatted = formatted.charAt(0).toUpperCase() + formatted.slice(1);
      return { dateStr: formatted, timeStr: "", fullStr: formatted };
    }

    let parseable = clean;
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(clean)) {
      parseable = clean.replace(" ", "T");
      if (!clean.includes("Z") && !clean.includes("+") && !clean.includes("-", 10)) {
        parseable = `${parseable.length === 16 ? parseable + ":00" : parseable}-05:00`;
      }
    }

    const dateObj = new Date(parseable);
    if (isNaN(dateObj.getTime())) {
      return { dateStr: clean, timeStr: "", fullStr: clean };
    }

    let formattedDate = dateObj.toLocaleDateString("es-CO", {
      timeZone: "America/Bogota",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    if (formattedDate) formattedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);

    const timeFormatter = new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    const formattedTime = timeFormatter.format(dateObj).replace(/\u00a0/g, " ");

    const fullStr = formattedTime ? `${formattedDate} • ${formattedTime}` : formattedDate;
    return { dateStr: formattedDate, timeStr: formattedTime, fullStr };
  } catch {
    return { dateStr: clean, timeStr: "", fullStr: clean };
  }
}

    // ── Datos del Evento ─────────────────────────────────────────────
    let eventName    = "Evento CMG";
    let eventPlace   = "";
    let eventDate    = "";
    let eventTime    = "";
    let eventImage: string | null = null;
    let primaryHex   = "#0B4A34";
    let secondaryHex = "#D4AF37";
    let emailMessage = "Te invitamos cordialmente a este evento especial.";

    let evtFound = false;
    let evt: any = null;
    if (reg.event_id) {
      const { data: evtRow } = await supabase.from("events").select("*").eq("id", reg.event_id).maybeSingle();
      if (evtRow) {
        evt          = evtRow;
        evtFound     = true;
        eventName    = evt.nombre || "Evento CMG";
        eventPlace   = evt.lugar_evento || "";
        eventImage   = evt.banner_url || evt.logo_url || null;
        primaryHex   = evt.color_primario || primaryHex;
        secondaryHex = evt.color_secundario || secondaryHex;
        emailMessage = evt.mensaje_correo || emailMessage;
        if (evt.fecha_evento) {
          const dt = formatEventDate(evt.fecha_evento);
          eventDate = dt.dateStr;
          eventTime = dt.timeStr;
        }
      }
    }

    if (!evtFound) {
      const { data: config } = await supabase.from("event_config").select("*").limit(1).maybeSingle();
      if (config) {
        eventName    = config.nombre_evento || eventName;
        eventPlace   = config.lugar_evento  || eventPlace;
        eventImage   = config.logo_url || eventImage;
        emailMessage = config.mensaje_correo || emailMessage;
        if (config.fecha_evento) {
          const dt = formatEventDate(config.fecha_evento);
          eventDate = dt.dateStr;
          eventTime = dt.timeStr;
        }
      }
    }

    // ── Obtener RED y CDP para colorear la boleta según la RED ──────
    const RED_PALETTE = ["#2563EB", "#DB2777", "#059669", "#D97706", "#7C3AED", "#DC2626", "#0891B2", "#EA580C", "#4F46E5", "#16A34A"];
    let redName = "";
    let cdpName = "";

    if (reg.red_id) {
      const { data: redRow, error: redErr } = await supabase
        .from("catalog_red")
        .select("nombre, color, orden")
        .eq("id", reg.red_id)
        .maybeSingle();
      let resolvedRed: any = redRow;
      if (redErr && redErr.message?.includes("color")) {
        const fb = await supabase.from("catalog_red").select("nombre, orden").eq("id", reg.red_id).maybeSingle();
        resolvedRed = fb.data;
      }
      if (resolvedRed?.nombre) {
        redName = resolvedRed.nombre;
        if (resolvedRed.color) {
          primaryHex = resolvedRed.color;
        } else if (resolvedRed.orden && resolvedRed.orden > 0) {
          primaryHex = RED_PALETTE[(resolvedRed.orden - 1) % RED_PALETTE.length];
        } else {
          let h = 0;
          for (let i = 0; i < redName.length; i++) h = (h * 31 + redName.charCodeAt(i)) >>> 0;
          primaryHex = RED_PALETTE[h % RED_PALETTE.length];
        }
      }
    }

    if (reg.cdp_id) {
      const { data: cdpRow } = await supabase.from("catalog_cdp").select("nombre").eq("id", reg.cdp_id).maybeSingle();
      if (cdpRow?.nombre) cdpName = cdpRow.nombre;
    }

    // ── Colores Dinámicos Translúcidos por RED ─────────────────────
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

    // ── QR Code ──────────────────────────────────────────────────────
    const qrDataUrl = await QRCode.toDataURL(registrationId, {
      width: 500,
      margin: 1,
      color: { dark: "#0F172A", light: "#ffffff" },
    });

    // ── Cargar imagen del evento (si existe) ────────────────────────
    let eventImgBytes: Uint8Array | null = null;
    let eventImgFmt = "PNG";
    if (eventImage) {
      try {
        const imgRes = await fetch(eventImage);
        if (imgRes.ok) {
          eventImgBytes = new Uint8Array(await imgRes.arrayBuffer());
          const ct = imgRes.headers.get("content-type") || "image/png";
          eventImgFmt = ct.includes("png") ? "PNG" : "JPEG";
        }
      } catch (_) {}
    }

    // ══════════════════════════════════════════════════════════════
    // BOLETA DIGITAL PDF (A5 — Diseño limpio con tonos translúcidos por RED)
    // ══════════════════════════════════════════════════════════════
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a5" });
    const W = doc.internal.pageSize.getWidth();   // 148
    const H = doc.internal.pageSize.getHeight();  // 210
    const CX = W / 2;

    doc.setFillColor(...PAGE_BG);
    doc.rect(0, 0, W, H, "F");

    const TX = 14, TY = 10, TW = W - 28, TH = H - 20; // 120 x 190
    doc.setFillColor(...CARD_BG);
    rr(doc, TX, TY, TW, TH, 7, "F");

    // ── CABECERA CON DEGRADADO DESVANECIENTE Y BANNER SUAVE ─────────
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

    const imgAreaH = eventImgBytes ? 34 : 10;
    const headerH = imgAreaH + 22 + titleLines.length * 5.2 + (placeLineText ? 4.5 : 0);

    doc.setFillColor(...BANNER_TOP);
    rr(doc, TX, TY, TW, headerH, 7, "F");
    doc.rect(TX, TY + headerH - 8, TW, 8, "F");

    if (eventImgBytes) {
      try {
        doc.setGState(new (doc as any).GState({ opacity: 0.90 }));
        doc.addImage(eventImgBytes, eventImgFmt, TX, TY, TW, imgAreaH + 8);
        doc.setGState(new (doc as any).GState({ opacity: 1 }));
      } catch (_) {}
    }

    const fadeSteps = 24;
    const fadeStartY = TY + (eventImgBytes ? Math.max(12, imgAreaH - 12) : 2);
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

    // Dos badges translúcidos estilo Boleta
    let cursorY = TY + imgAreaH - 2;
    const pill1Text = redName ? `RED ${redName.toUpperCase()}` : "ENTRADA GENERAL";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    const pill1W = Math.min(innerW * 0.58, Math.max(26, doc.getTextWidth(pill1Text) + 9));
    doc.setFillColor(...PILL_BG);
    doc.setDrawColor(...PILL_BORDER);
    doc.setLineWidth(0.35);
    rr(doc, innerX, cursorY, pill1W, 6.2, 3.1, "FD");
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
      rr(doc, pill2X, cursorY, pill2W, 6.2, 3.1, "FD");
      doc.setTextColor(...TEXT_BODY);
      doc.text(doc.splitTextToSize(pill2Text, pill2W - 4)[0], pill2X + pill2W / 2, cursorY + 4.3, { align: "center" });
    }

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

    // ── CUADRÍCULA 2x2 TRANSLÚCIDA ──────────────────────────────────
    const gridY = TY + headerH + 2;
    const fullName = [reg.nombres, reg.apellidos]
      .map((s) => (s ? String(s).trim() : ""))
      .filter((s) => s.length > 0 && s.toLowerCase() !== "null" && s.toLowerCase() !== "undefined")
      .join(" ") || "Asistente";
    const colW = (innerW - 10) / 2;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    const nameLines = doc.splitTextToSize(fullName, colW).slice(0, 2);
    const redLabel = redName || "General";
    const redLines = doc.splitTextToSize(redLabel, colW).slice(0, 2);
    const row1H = Math.max(nameLines.length, redLines.length) * 3.9 + 5;

    const isPaidEvent = Boolean(evt?.es_de_pago && (Number(evt?.precio || 0) > 0));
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
    rr(doc, innerX, gridY, innerW, gridH, 4, "FD");

    const col1X = innerX + 5;
    const col2X = innerX + innerW / 2 + 2;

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
    rr(doc, innerX, qrBoxY, innerW, qrBoxH, 4.5, "FD");

    const pillH = 6.2;
    const qrSize = Math.min(46, qrBoxH - pillH - 15);
    const qrX = CX - qrSize / 2;
    const qrY = qrBoxY + Math.max(4, (qrBoxH - qrSize - pillH - 9) / 2);
    doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize);

    const qrPillY = qrY + qrSize + 3;
    const qrPillLabel = redName ? `Pase identificado · RED ${redName}` : "Pase Digital Oficial";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    const qrPillW = Math.min(innerW - 10, Math.max(44, doc.getTextWidth(qrPillLabel) + 12));
    const qrPillX = CX - qrPillW / 2;

    doc.setFillColor(...QR_PILL_BG);
    doc.setDrawColor(...QR_PILL_BORDER);
    doc.setLineWidth(0.3);
    rr(doc, qrPillX, qrPillY, qrPillW, pillH, 3.1, "FD");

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
    rr(doc, TX, TY, TW, TH, 7, "S");

    // ── Guardar y Subir PDF ──────────────────────────────────────
    const pdfBytes = new Uint8Array(doc.output("arraybuffer"));
    const fileName = `invitation_${registrationId}.pdf`;

    const { error: uploadErr } = await supabase.storage
      .from("invitations")
      .upload(fileName, pdfBytes, { contentType: "application/pdf", upsert: true });

    if (uploadErr) {
      return new Response(JSON.stringify({ error: "Failed to upload PDF" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: urlData } = supabase.storage.from("invitations").getPublicUrl(fileName);
    const pdfUrl = urlData.publicUrl;

    await supabase
      .from("registrations")
      .update({ pdf_url: pdfUrl, qr_code: registrationId })
      .eq("id", registrationId);

    try {
      await supabase.functions.invoke("send-brevo-email", { body: { registrationId } });
    } catch (_) {}

    try {
      await supabase.functions.invoke("send-whatsapp", { body: { registrationId } });
    } catch (_) {}

    return new Response(
      JSON.stringify({ success: true, pdfUrl, qrCode: registrationId }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (err: any) {
    console.error("Error generating invitation:", err);
    return new Response(
      JSON.stringify({ error: err.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
