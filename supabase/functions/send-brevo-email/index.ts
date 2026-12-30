import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req: Request) => {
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

    let brevoApiKey = Deno.env.get("BREVO_API_KEY") || "";
    const { data: secretRow } = await supabase
      .from("app_secrets")
      .select("value")
      .eq("key", "BREVO_API_KEY")
      .maybeSingle();
    if (secretRow?.value) brevoApiKey = secretRow.value;

    if (!brevoApiKey) {
      throw new Error("BREVO_API_KEY no configurada");
    }

    const { data: reg, error: regErr } = await supabase
      .from("registrations")
      .select("*")
      .eq("id", registrationId)
      .single();

    if (regErr || !reg) {
      return new Response(JSON.stringify({ error: "Registro no encontrado" }), {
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

    let eventName    = "Evento";
    let emailSubject = "Tu invitación al evento";
    let emailMessage = "Te invitamos a nuestro evento especial.";
    let eventPlace   = "";
    let senderEmail  = "cmgeventos0@gmail.com";
    let logoUrl: string | null = null;
    let eventDate    = "";
    let eventTime    = "";

    let evtFound = false;
    if (reg.event_id) {
      const { data: evt } = await supabase
        .from("events")
        .select("*")
        .eq("id", reg.event_id)
        .maybeSingle();

      if (evt) {
        evtFound     = true;
        eventName    = evt.nombre || "Evento";
        emailSubject = evt.asunto_correo || `Tu invitación a ${eventName}`;
        emailMessage = evt.mensaje_correo || "Te invitamos a nuestro evento especial.";
        eventPlace   = evt.lugar_evento || "";
        senderEmail  = evt.correo_remitente || "cmgeventos0@gmail.com";
        logoUrl      = evt.logo_url || null;

        if (evt.fecha_evento) {
          const dt = formatEventDate(evt.fecha_evento);
          eventDate = dt.dateStr;
          eventTime = dt.timeStr;
        }
      }
    }

    if (!evtFound) {
      const { data: config } = await supabase
        .from("event_config")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (config) {
        eventName    = config.nombre_evento   || "Evento";
        emailSubject = config.asunto_correo   || `Tu invitación a ${eventName}`;
        emailMessage = config.mensaje_correo  || "Te invitamos a nuestro evento especial.";
        eventPlace   = config.lugar_evento    || "";
        senderEmail  = config.correo_remitente || "cmgeventos0@gmail.com";
        logoUrl      = config.logo_url || null;
        if (config.fecha_evento) {
          const dt = formatEventDate(config.fecha_evento);
          eventDate = dt.dateStr;
          eventTime = dt.timeStr;
        }
      }
    }

    const appUrl      = Deno.env.get("APP_URL") || "https://eventos.grupocmg.digital";
    const downloadUrl = `${appUrl}/descargar/${registrationId}`;
    const pdfUrl      = reg.pdf_url || downloadUrl;
    const safeLogoUrl = logoUrl && /^https?:\/\//i.test(logoUrl.trim()) ? logoUrl.trim() : null;
    const ticketCode  = `CMG-${registrationId.slice(0, 8).toUpperCase()}`;

    // Obtener RED y CDP para colorear el correo según la RED
    const RED_PALETTE = ["#2563EB", "#DB2777", "#059669", "#D97706", "#7C3AED", "#DC2626", "#0891B2", "#EA580C", "#4F46E5", "#16A34A"];
    let redName = "";
    let accentHex = "#0D9488";
    if (reg.red_id) {
      const { data: redRow } = await supabase.from("catalog_red").select("nombre, color, orden").eq("id", reg.red_id).maybeSingle();
      if (redRow?.nombre) {
        redName = redRow.nombre;
        accentHex = (redRow as any).color || RED_PALETTE[((redRow.orden || 1) - 1) % RED_PALETTE.length];
      }
    }
    let cdpName = "";
    if (reg.cdp_id) {
      const { data: cdpRow } = await supabase.from("catalog_cdp").select("nombre").eq("id", reg.cdp_id).maybeSingle();
      if (cdpRow?.nombre) cdpName = cdpRow.nombre;
    }

    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(reg.qr_code || registrationId)}`;

    const attendeeFullName = [reg.nombres, reg.apellidos]
      .map((s) => (s ? String(s).trim() : ""))
      .filter((s) => s.length > 0 && s.toLowerCase() !== "null" && s.toLowerCase() !== "undefined")
      .join(" ") || "Estimado(a) Asistente";

    const formattedMessage = emailMessage
      .replace(/{nombre_completo}/gi, attendeeFullName)
      .replace(/{nombre_asistente}/gi, attendeeFullName)
      .replace(/{asistente}/gi, attendeeFullName)
      .replace(/{nombres}/gi, reg.nombres || attendeeFullName)
      .replace(/{nombre}/gi, reg.nombres || attendeeFullName)
      .replace(/{apellidos}/gi, reg.apellidos || "")
      .replace(/{apellido}/gi, reg.apellidos || "")
      .replace(/{evento}/gi, eventName)
      .replace(/{nombre_evento}/gi, eventName)
      .replace(/{fecha}/gi, eventDate ? `${eventDate}${eventTime ? " · " + eventTime : ""}` : "")
      .replace(/{hora}/gi, eventTime || "")
      .replace(/{lugar}/gi, eventPlace || "")
      .replace(/{codigo}/gi, registrationId.slice(0, 8).toUpperCase())
      .replace(/{codigo_registro}/gi, registrationId.slice(0, 8).toUpperCase());

    // ── HTML Boleta Digital Translúcida (sin base64 para que Gmail nunca recorte) ──
    const htmlContent = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${emailSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:28px 12px;">
  <tr><td align="center">
    <table width="440" cellpadding="0" cellspacing="0" style="max-width:440px;width:100%;background:#ffffff;border-radius:22px;overflow:hidden;border:1px solid #cbd5e1;box-shadow:0 12px 32px rgba(15,23,42,0.08);">
      <tr>
        <td style="background:#eef6f4;background-image:linear-gradient(180deg,#e2f1ed 0%,#ffffff 100%);padding:26px 24px 18px;">
          ${safeLogoUrl ? `<img src="${safeLogoUrl}" alt="${eventName}" style="max-height:80px;max-width:100%;border-radius:12px;margin-bottom:14px;display:block;">` : ""}
          <div style="margin-bottom:10px;">
            <span style="display:inline-block;background:#ffffff;border:1px solid ${accentHex};color:${accentHex};font-size:11px;font-weight:800;padding:4px 12px;border-radius:999px;margin-right:6px;">
              ${redName ? `RED ${redName.toUpperCase()}` : "ENTRADA GENERAL"}
            </span>
            ${cdpName ? `<span style="display:inline-block;background:#f1f5f9;border:1px solid #cbd5e1;color:#334155;font-size:11px;font-weight:700;padding:4px 11px;border-radius:999px;">${cdpName}</span>` : ""}
          </div>
          <h1 style="color:#0f172a;margin:0 0 4px;font-size:21px;font-weight:900;line-height:1.25;">${eventName.toUpperCase()}</h1>
          ${eventDate ? `<p style="color:#475569;margin:0;font-size:13px;font-weight:600;">${eventDate}${eventTime ? " · " + eventTime : ""}</p>` : ""}
          ${eventPlace ? `<p style="color:#64748b;margin:4px 0 0;font-size:12px;">Lugar: ${eventPlace}</p>` : ""}
        </td>
      </tr>
      <tr>
        <td style="padding:6px 24px 12px;">
          <p style="color:#475569;margin:0;font-size:13px;line-height:1.55;">${formattedMessage}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:4px 24px 14px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;">
            <tr>
              <td width="50%" style="padding:14px 12px 8px 14px;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">Titular</p>
                <p style="color:#0f172a;margin:0;font-size:14px;font-weight:800;">${attendeeFullName}</p>
              </td>
              <td width="50%" style="padding:14px 14px 8px 12px;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">RED Ministerial</p>
                <p style="color:${accentHex};margin:0;font-size:14px;font-weight:800;">${redName || "General"}</p>
              </td>
            </tr>
            <tr>
              <td width="50%" style="padding:6px 12px 14px 14px;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">Código Boleta</p>
                <p style="color:#334155;margin:0;font-size:12px;font-weight:700;font-family:monospace;">${ticketCode}</p>
              </td>
              <td width="50%" style="padding:6px 14px 14px 12px;">
                <p style="color:#64748b;margin:0 0 2px;font-size:11px;">Estado</p>
                <p style="color:#059669;margin:0;font-size:12px;font-weight:800;">● Activa</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:0 24px 18px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
            <tr>
              <td align="center" style="padding:18px 16px;">
                <img src="${qrImageUrl}" alt="QR ${ticketCode}" width="180" height="180" style="display:block;width:180px;height:180px;margin:0 auto 12px;">
                <p style="color:#64748b;font-size:11px;margin:0;">Presenta este código QR en la entrada del evento</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:0 24px 22px;">
          <a href="${downloadUrl}" style="display:inline-block;background:${accentHex};color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:12px;font-size:13px;font-weight:800;margin-bottom:8px;">
            🎟️ Abrir Boleta Digital
          </a>
          <br>
          <a href="${pdfUrl}" style="color:${accentHex};font-size:12px;font-weight:700;text-decoration:underline;">
            📄 Descargar PDF Oficial
          </a>
          <p style="color:#94a3b8;font-size:10px;margin:12px 0 0;">Centro Mundial de Gloria • Doxa Eventos</p>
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
        "accept": "application/json",
        "api-key": brevoApiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: eventName, email: senderEmail },
        to: [{ email: reg.correo, name: attendeeFullName }],
        subject: emailSubject,
        htmlContent,
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      console.error("Brevo API error:", JSON.stringify(result));
      throw new Error(`Brevo: ${result.message || JSON.stringify(result)}`);
    }

    console.log("✅ Email enviado a:", reg.correo, "evento:", eventName);
    return new Response(
      JSON.stringify({ success: true, messageId: result.messageId }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (err: any) {
    console.error("Error enviando correo:", err.message);
    return new Response(
      JSON.stringify({ error: err.message || "Error interno" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
