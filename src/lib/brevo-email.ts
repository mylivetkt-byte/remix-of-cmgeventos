import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { formatEventDateTime, formatFullName } from "@/lib/date-utils";
import { getDeepTintHex, getSoftTintHex, hexToRgba, resolveRedColor } from "@/lib/red-color";

async function extractFunctionErrorMessage(error: any): Promise<string> {
  try {
    const ctx = error?.context;
    if (ctx && typeof ctx.json === "function") {
      const parsed = await ctx.json();
      if (parsed?.error) return String(parsed.error);
    }
    if (ctx && typeof ctx.text === "function") {
      const txt = await ctx.text();
      if (txt) return txt;
    }
  } catch (_) {}
  return error?.message || "Error en la función de correo";
}

function replaceEmailPlaceholders(
  template: string,
  params: {
    attendeeFullName: string;
    nombres: string;
    apellidos: string;
    eventName: string;
    eventDateText: string;
    eventTime: string;
    eventPlace: string;
    registrationId: string;
  }
): string {
  const code = params.registrationId.slice(0, 8).toUpperCase();
  return template
    .replace(/{nombre_completo}/gi, params.attendeeFullName)
    .replace(/{nombre_asistente}/gi, params.attendeeFullName)
    .replace(/{asistente}/gi, params.attendeeFullName)
    .replace(/{nombres}/gi, params.nombres || params.attendeeFullName)
    .replace(/{nombre}/gi, params.nombres || params.attendeeFullName)
    .replace(/{apellidos}/gi, params.apellidos || "")
    .replace(/{apellido}/gi, params.apellidos || "")
    .replace(/{evento}/gi, params.eventName)
    .replace(/{nombre_evento}/gi, params.eventName)
    .replace(/{fecha}/gi, params.eventDateText)
    .replace(/{hora}/gi, params.eventTime || "")
    .replace(/{lugar}/gi, params.eventPlace || "")
    .replace(/{codigo}/gi, code)
    .replace(/{codigo_registro}/gi, code);
}

function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Convierte cualquier imagen (URL https o Base64 data:image/...) en una URL pública https://
 * alojada en Supabase Storage para que Gmail la muestre sin recortar el mensaje.
 */
async function ensurePublicBannerUrl(eventId: string | null, rawUrl?: string | null): Promise<string | null> {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;

  try {
    const mime = match[1];
    const base64 = match[2];
    const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });
    const filePath = `banner_${eventId || "default"}.${ext}`;

    const { error } = await supabase.storage
      .from("invitations")
      .upload(filePath, blob, { contentType: mime, upsert: true });

    if (!error) {
      const { data } = supabase.storage.from("invitations").getPublicUrl(filePath);
      if (data?.publicUrl) return `${data.publicUrl}?t=${Date.now()}`;
    }
  } catch (_) {}

  return null;
}

async function ensurePublicQrImageUrl(registrationId: string, qrCodeValue: string): Promise<string> {
  try {
    const dataUrl = await QRCode.toDataURL(qrCodeValue, {
      width: 360,
      margin: 1,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    });
    const base64 = dataUrl.split(",")[1];
    if (base64) {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: "image/png" });
      const qrPath = `qr_${registrationId}.png`;
      const { error } = await supabase.storage
        .from("invitations")
        .upload(qrPath, blob, { contentType: "image/png", upsert: true });
      if (!error) {
        const { data } = supabase.storage.from("invitations").getPublicUrl(qrPath);
        if (data?.publicUrl) return `${data.publicUrl}?t=${Date.now()}`;
      }
    }
  } catch (_) {}

  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(qrCodeValue)}`;
}

/**
 * Envía la boleta/invitación por correo mediante Brevo API con la boleta visual completa
 * (imagen del evento en cabecera, color de la RED, QR visible en Gmail y PDF oficial adjunto).
 */
export async function sendInvitationEmailWithFallback(registrationId: string): Promise<void> {
  const { data: secretRow } = await supabase
    .from("app_secrets")
    .select("value")
    .eq("key", "BREVO_API_KEY")
    .maybeSingle();

  const brevoApiKey = secretRow?.value?.trim() || "";

  if (!brevoApiKey) {
    const { error: fnErr } = await supabase.functions.invoke("send-brevo-email", {
      body: { registrationId },
    });
    if (!fnErr) return;
    const detail = await extractFunctionErrorMessage(fnErr);
    throw new Error(detail);
  }

  const { data: reg, error: regErr } = await supabase
    .from("registrations")
    .select("*")
    .eq("id", registrationId)
    .single();

  if (regErr || !reg) {
    throw new Error("Registro no encontrado para enviar correo");
  }

  if (!reg.correo) {
    throw new Error("Este registro no tiene correo electrónico asignado.");
  }

  let eventName = "Evento CMG";
  let emailSubject = "Tu boleta oficial";
  let emailMessage = "Te invitamos a nuestro evento especial.";
  let eventPlace = "";
  let senderEmail = "cmgeventos0@gmail.com";
  let rawImageUrl: string | null = null;
  let eventDateRaw: string | null = null;
  let primaryHex = "#0D9488";

  if (reg.event_id) {
    const { data: evt } = await supabase
      .from("events")
      .select("*")
      .eq("id", reg.event_id)
      .maybeSingle();

    if (evt) {
      eventName = evt.nombre || eventName;
      emailSubject = evt.asunto_correo || `Tu boleta para ${eventName}`;
      emailMessage = evt.mensaje_correo || emailMessage;
      eventPlace = evt.lugar_evento || "";
      senderEmail = evt.correo_remitente || senderEmail;
      rawImageUrl = evt.banner_url || evt.logo_url || null;
      eventDateRaw = evt.fecha_evento || null;
      primaryHex = evt.color_primario || primaryHex;
    }
  } else {
    const { data: config } = await supabase
      .from("event_config")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (config) {
      eventName = config.nombre_evento || eventName;
      emailSubject = config.asunto_correo || `Tu boleta para ${eventName}`;
      emailMessage = config.mensaje_correo || emailMessage;
      eventPlace = config.lugar_evento || "";
      senderEmail = config.correo_remitente || senderEmail;
      rawImageUrl = config.logo_url || null;
      eventDateRaw = config.fecha_evento || null;
    }
  }

  // Obtener RED y CDP para colorear la boleta
  let redName = "";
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
      primaryHex = resolveRedColor({
        redColor: resolvedRed.color,
        redName: resolvedRed.nombre,
        redOrden: resolvedRed.orden,
        fallbackHex: primaryHex,
      });
    }
  }

  let cdpName = "";
  if (reg.cdp_id) {
    const { data: cdpRow } = await supabase
      .from("catalog_cdp")
      .select("nombre")
      .eq("id", reg.cdp_id)
      .maybeSingle();
    if (cdpRow?.nombre) cdpName = cdpRow.nombre;
  }

  const dt = formatEventDateTime(eventDateRaw);
  const eventDateText = dt.fullDateText || dt.eventDate || "";
  const attendeeFullName = formatFullName(reg.nombres, reg.apellidos);
  const formattedMessage = replaceEmailPlaceholders(emailMessage, {
    attendeeFullName,
    nombres: reg.nombres || attendeeFullName,
    apellidos: reg.apellidos || "",
    eventName,
    eventDateText,
    eventTime: dt.eventTime || "",
    eventPlace,
    registrationId,
  });

  const ticketCode = `CMG-${registrationId.slice(0, 8).toUpperCase()}`;
  const ticketUrl = `${window.location.origin}/descargar/${registrationId}`;
  const pdfUrl = reg.pdf_url || ticketUrl;
  const [safeBannerUrl, qrImageUrl] = await Promise.all([
    ensurePublicBannerUrl(reg.event_id, rawImageUrl),
    ensurePublicQrImageUrl(registrationId, reg.qr_code || registrationId),
  ]);

  // Descargar PDF para enviarlo adjunto en el correo
  let pdfAttachments: { content: string; name: string }[] | undefined;
  if (reg.pdf_url) {
    try {
      const pdfRes = await fetch(reg.pdf_url);
      if (pdfRes.ok) {
        const buf = await pdfRes.arrayBuffer();
        const safeName = eventName.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 30) || "Evento";
        pdfAttachments = [
          {
            content: arrayBufferToBase64(buf),
            name: `Boleta_${safeName}_${registrationId.slice(0, 6).toUpperCase()}.pdf`,
          },
        ];
      }
    } catch (_) {}
  }

  const deepHex = getDeepTintHex(primaryHex, 0.30);
  const headerTopHex = getDeepTintHex(primaryHex, 0.25);
  const headerSoftHex = getSoftTintHex(primaryHex, 0.45);
  const cardBgHex = getSoftTintHex(primaryHex, 0.84);
  const gridSoftHex = getSoftTintHex(primaryHex, 0.72);
  const pillBgHex = getSoftTintHex(primaryHex, 0.62);
  const pillTranslucentBg = getSoftTintHex(primaryHex, 0.68);
  const borderHex = getSoftTintHex(primaryHex, 0.38);
  const statusText = reg.asistio ? "Ingresó" : "Activa";
  const statusColor = reg.asistio ? "#0284C7" : "#059669";

  const htmlContent = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${escapeHtml(emailSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:28px 12px;">
  <tr><td align="center">
    <table width="440" cellpadding="0" cellspacing="0" style="max-width:440px;width:100%;background:${cardBgHex};border-radius:22px;overflow:hidden;border:1.5px solid ${borderHex};box-shadow:0 12px 32px rgba(15,23,42,0.10);">
      <!-- CABECERA BOLETA CON IMAGEN DEL EVENTO Y DEGRADADO DE LA RED -->
      ${safeBannerUrl ? `
      <tr>
        <td style="padding:0;background:${headerTopHex};">
          <img src="${escapeHtml(safeBannerUrl)}" alt="${escapeHtml(eventName)}" width="440" style="display:block;width:100%;max-height:210px;object-fit:cover;border:0;">
        </td>
      </tr>` : ""}
      <tr>
        <td style="background:${headerSoftHex};background-image:linear-gradient(180deg,${headerSoftHex} 0%,${cardBgHex} 100%);padding:18px 24px 14px;">
          <div style="margin-bottom:10px;">
            <span style="display:inline-block;background:${pillBgHex};border:1.5px solid ${borderHex};color:${deepHex};font-size:11px;font-weight:800;padding:4px 12px;border-radius:999px;letter-spacing:0.4px;margin-right:6px;">
              ${redName ? `RED ${escapeHtml(redName.toUpperCase())}` : "ENTRADA GENERAL"}
            </span>
            ${cdpName ? `<span style="display:inline-block;background:#ffffff;border:1px solid ${borderHex};color:#334155;font-size:11px;font-weight:700;padding:4px 11px;border-radius:999px;">${escapeHtml(cdpName)}</span>` : ""}
          </div>
          <h1 style="color:#0f172a;margin:0 0 4px;font-size:21px;font-weight:900;line-height:1.25;">${escapeHtml(eventName.toUpperCase())}</h1>
          ${eventDateText ? `<p style="color:#1e293b;margin:0;font-size:13px;font-weight:600;">${escapeHtml(eventDateText)}</p>` : ""}
          ${eventPlace ? `<p style="color:#334155;margin:4px 0 0;font-size:12px;">Lugar: ${escapeHtml(eventPlace)}</p>` : ""}
        </td>
      </tr>

      <!-- MENSAJE -->
      ${formattedMessage ? `
      <tr>
        <td style="padding:4px 24px 12px;">
          <p style="color:#475569;margin:0;font-size:13px;line-height:1.55;">${escapeHtml(formattedMessage)}</p>
        </td>
      </tr>` : ""}

      <!-- CUADRICULA 2x2 -->
      <tr>
        <td style="padding:4px 24px 14px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:${gridSoftHex};border:1px solid ${borderHex};border-radius:14px;">
            <tr>
              <td width="50%" style="padding:14px 12px 8px 14px;vertical-align:top;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">Titular</p>
                <p style="color:#0f172a;margin:0;font-size:14px;font-weight:800;">${escapeHtml(attendeeFullName)}</p>
              </td>
              <td width="50%" style="padding:14px 14px 8px 12px;vertical-align:top;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">RED Ministerial</p>
                <p style="color:${deepHex};margin:0;font-size:14px;font-weight:800;">${escapeHtml(redName || "General")}</p>
              </td>
            </tr>
            <tr>
              <td width="50%" style="padding:6px 12px 14px 14px;vertical-align:top;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">Código Boleta</p>
                <p style="color:#334155;margin:0;font-size:12px;font-weight:700;font-family:monospace;">${ticketCode}</p>
              </td>
              <td width="50%" style="padding:6px 14px 14px 12px;vertical-align:top;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">Estado</p>
                <p style="color:${statusColor};margin:0;font-size:12px;font-weight:800;">● ${statusText}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <!-- CAJA QR -->
      <tr>
        <td style="padding:0 24px 18px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid ${borderHex};border-radius:16px;">
            <tr>
              <td align="center" style="padding:18px 16px;">
                <img src="${escapeHtml(qrImageUrl)}" alt="QR ${ticketCode}" width="180" height="180" style="display:block;width:180px;height:180px;margin:0 auto 12px;">
                <div style="display:inline-block;background:${pillBgHex};border:1px solid ${borderHex};border-radius:999px;padding:5px 14px;">
                  <span style="color:${deepHex};font-size:11px;font-weight:800;">
                    ● ${redName ? `Pase identificado · RED ${escapeHtml(redName)}` : "Pase Digital Oficial"}
                  </span>
                </div>
                <p style="color:#64748b;font-size:11px;margin:8px 0 0;">Presenta este código QR en la entrada del evento</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <!-- BOTONES -->
      <tr>
        <td align="center" style="padding:0 24px 22px;">
          <a href="${escapeHtml(ticketUrl)}" style="display:inline-block;background:${pillTranslucentBg};border:1px solid ${borderHex};color:${deepHex};text-decoration:none;padding:12px 24px;border-radius:12px;font-size:13px;font-weight:800;margin-bottom:8px;">
            🎟️ Abrir Boleta Digital
          </a>
          <br>
          <a href="${escapeHtml(pdfUrl)}" style="color:${deepHex};font-size:12px;font-weight:700;text-decoration:underline;">
            📄 Descargar PDF Oficial
          </a>
          <p style="color:#94a3b8;font-size:10px;margin:12px 0 0;line-height:1.45;">
            Centro Mundial de Gloria • Doxa Eventos<br>
            También encontrarás tu boleta PDF adjunta en este correo.
          </p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const bodyPayload: Record<string, any> = {
    sender: { name: eventName, email: senderEmail },
    to: [{ email: reg.correo.trim(), name: attendeeFullName }],
    subject: emailSubject,
    htmlContent,
  };

  if (pdfAttachments && pdfAttachments.length > 0) {
    bodyPayload.attachment = pdfAttachments;
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": brevoApiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify(bodyPayload),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      `Brevo rechazó el envío (${response.status}): ${result?.message || JSON.stringify(result)}`
    );
  }
}
