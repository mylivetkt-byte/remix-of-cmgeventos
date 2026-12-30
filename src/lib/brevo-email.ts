import { supabase } from "@/integrations/supabase/client";
import { formatEventDateTime, formatFullName } from "@/lib/date-utils";
import { getDeepTintHex, hexToRgba, resolveRedColor } from "@/lib/red-color";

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

/**
 * Envía la boleta/invitación por correo usando primero la Edge Function `send-brevo-email`,
 * y si la Edge Function falla (por ejemplo si aún no ha sido redesplegada en Supabase),
 * realiza el envío directo mediante Brevo API usando la clave guardada en `app_secrets`.
 */
export async function sendInvitationEmailWithFallback(registrationId: string): Promise<void> {
  // 1. Intentar vía Edge Function
  const { error: fnErr } = await supabase.functions.invoke("send-brevo-email", {
    body: { registrationId },
  });

  if (!fnErr) return;

  const fnErrorDetail = await extractFunctionErrorMessage(fnErr);

  // 2. Respaldo directo con Brevo API usando BREVO_API_KEY de app_secrets
  const { data: secretRow, error: secretErr } = await supabase
    .from("app_secrets")
    .select("value")
    .eq("key", "BREVO_API_KEY")
    .maybeSingle();

  const brevoApiKey = secretRow?.value?.trim() || "";
  if (secretErr || !brevoApiKey) {
    throw new Error(
      `${fnErrorDetail}. Además no hay BREVO_API_KEY configurada en WhatsApp & Brevo.`
    );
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
  let emailSubject = "Tu invitación al evento";
  let emailMessage = "Te invitamos a nuestro evento especial.";
  let eventPlace = "";
  let senderEmail = "cmgeventos0@gmail.com";
  let logoUrl: string | null = null;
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
      logoUrl = evt.banner_url || evt.logo_url || null;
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
      logoUrl = config.logo_url || null;
      eventDateRaw = config.fecha_evento || null;
    }
  }

  // Color de la RED si aplica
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

  const ticketUrl = `${window.location.origin}/descargar/${registrationId}`;
  const pdfUrl = reg.pdf_url || ticketUrl;
  const deepHex = getDeepTintHex(primaryHex, 0.22);
  const softHeaderBg = hexToRgba(primaryHex, 0.14);
  const softGridBg = hexToRgba(primaryHex, 0.06);
  const softBorder = hexToRgba(primaryHex, 0.25);

  const htmlContent = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${emailSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6f9;padding:32px 16px;">
  <tr><td align="center">
    <table width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid ${softBorder};box-shadow:0 12px 32px rgba(15,23,42,0.08);">
      <tr>
        <td style="background:${softHeaderBg};padding:30px 32px 24px;">
          ${logoUrl ? `<img src="${logoUrl}" alt="${eventName}" style="max-height:72px;max-width:200px;margin-bottom:14px;display:block;border-radius:10px;">` : ""}
          ${redName ? `<span style="display:inline-block;background:#ffffff;border:1px solid ${softBorder};color:${deepHex};font-size:11px;font-weight:800;padding:4px 12px;border-radius:999px;letter-spacing:0.5px;margin-bottom:10px;">RED ${redName.toUpperCase()}</span>` : ""}
          <h1 style="color:#0f172a;margin:4px 0 4px;font-size:22px;font-weight:800;line-height:1.25;">${eventName.toUpperCase()}</h1>
          ${eventDateText ? `<p style="color:#475569;margin:0;font-size:13px;font-weight:600;">${eventDateText}</p>` : ""}
        </td>
      </tr>
      <tr>
        <td style="padding:28px 32px;">
          <p style="color:#64748b;margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;">Titular de la boleta</p>
          <h2 style="color:${deepHex};margin:0 0 16px;font-size:22px;font-weight:800;">${attendeeFullName}</h2>
          <p style="color:#334155;line-height:1.7;margin:0 0 22px;font-size:14px;">${formattedMessage}</p>

          <table width="100%" cellpadding="0" cellspacing="0" style="background:${softGridBg};border:1px solid ${softBorder};border-radius:12px;margin-bottom:24px;">
            <tr><td style="padding:16px 18px;">
              ${eventDateText ? `<p style="color:#1e293b;margin:0 0 6px;font-size:13px;"><strong>📅 Fecha:</strong> ${eventDateText}</p>` : ""}
              ${eventPlace ? `<p style="color:#1e293b;margin:0 0 6px;font-size:13px;"><strong>📍 Lugar:</strong> ${eventPlace}</p>` : ""}
              <p style="color:#1e293b;margin:0;font-size:13px;"><strong>🎟️ Código Boleta:</strong> <span style="font-family:monospace;">CMG-${registrationId.slice(0, 8).toUpperCase()}</span></p>
            </td></tr>
          </table>

          <table width="100%" cellpadding="0" cellspacing="0">
            <tr><td align="center" style="padding:4px 0 16px;">
              <a href="${ticketUrl}" style="display:inline-block;background:${deepHex};color:#ffffff;text-decoration:none;padding:14px 34px;border-radius:12px;font-size:14px;font-weight:700;">
                🎟️ Ver mi Boleta Digital y QR
              </a>
            </td></tr>
            <tr><td align="center" style="padding-bottom:10px;">
              <a href="${pdfUrl}" style="color:${deepHex};font-size:12px;font-weight:700;text-decoration:underline;">
                📄 Descargar PDF Oficial
              </a>
            </td></tr>
          </table>

          <p style="color:#94a3b8;font-size:11px;text-align:center;margin:16px 0 0;line-height:1.5;">
            Si el botón no abre, copia este enlace:<br>
            <a href="${ticketUrl}" style="color:${deepHex};word-break:break-all;">${ticketUrl}</a>
          </p>
        </td>
      </tr>
      <tr>
        <td style="background:#f8fafc;padding:16px 32px;text-align:center;border-top:1px solid #e2e8f0;">
          <p style="color:#64748b;margin:0;font-size:11px;font-weight:600;">Centro Mundial de Gloria • Doxa Eventos</p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": brevoApiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: { name: eventName, email: senderEmail },
      to: [{ email: reg.correo.trim(), name: attendeeFullName }],
      subject: emailSubject,
      htmlContent,
    }),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      `Brevo rechazó el envío (${response.status}): ${result?.message || JSON.stringify(result)}`
    );
  }
}
