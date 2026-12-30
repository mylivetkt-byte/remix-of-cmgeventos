import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { LogOut, Database, Rocket, Users, Settings, List, Search, Download, QrCode, Trash2, Trash, Pencil, MessageCircle, Mail, UserCheck, UserX, RefreshCw, LayoutDashboard, Sparkles, Globe, ShieldCheck, ChevronLeft, ChevronRight, ChevronDown, Menu, UserPlus, Send, Bot, Home, Building2, Eye, ExternalLink, Copy, Check, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { CatalogManager } from "@/components/admin/CatalogManager";
import { CasaDePazRequestsManager } from "@/components/admin/CasaDePazRequestsManager";
import { EventConfigManager } from "@/components/admin/EventConfigManager";
import { AttendanceReport } from "@/components/admin/AttendanceReport";
import { DashboardStats } from "@/components/admin/DashboardStats";
import { WhatsAppCrm } from "@/components/admin/WhatsAppCrm";
import { WhatsAppManager } from "@/components/admin/WhatsAppManager";
import { WhatsAppChat, loadStoredChats, saveStoredChats, loadStoredMessagesMap, saveStoredMessagesMap } from "@/components/admin/chat/WhatsAppChat";
import { ChatbotManager } from "@/components/admin/ChatbotManager";
import { WhatsAppContacts, StoredContact } from "@/components/admin/WhatsAppContacts";
import { EventManager } from "@/components/admin/EventManager";
import { EventDateFilterBar } from "@/components/admin/EventDateFilterBar";
import { UserManager } from "@/components/admin/UserManager";
import { DigitalTicketCard } from "@/components/ticket/DigitalTicketCard";
import { AuditorioManager } from "@/components/admin/AuditorioManager";
import { MantenimientoMigracionModal } from "@/components/admin/MantenimientoMigracionModal";
import { PinAdminModal } from "@/components/admin/PinAdminModal";
import { AsistenteRestauracionModal } from "@/components/admin/AsistenteRestauracionModal";
import { UserRole, ROLE_LABELS, ROLE_PERMISSIONS_MAP } from "@/integrations/supabase/user-role-types";
import { useCatalog } from "@/hooks/useCatalogs";
import { sendCheckInWhatsAppNotification } from "@/lib/whatsapp-bot";
import { formatEventDateTime, formatFullName } from "@/lib/date-utils";
import { generateAndUploadInvitationPdf } from "@/lib/pdf-generator";
import { sendInvitationEmailWithFallback } from "@/lib/brevo-email";
import {
  fetchEventsWithEdition,
  resolveTargetEdition,
  applyDateRangeFilter,
  executeWithEditionFallback,
  formatEditionLabel,
} from "@/lib/edition-utils";
import { toast } from "sonner";

type Tab = "dashboard" | "eventos" | "registros" | "asistencia" | "catalogos" | "casas_de_paz" | "whatsapp" | "usuarios" | "crm" | "chat" | "contactos" | "chatbot" | "auditorio";

function csvCell(val: unknown): string {
  const str = val == null ? "" : String(val);
  if (str.includes(";") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
function buildCSV(headers: string[], rows: unknown[][]): string {
  return [headers.map(csvCell).join(";"), ...rows.map((r) => r.map(csvCell).join(";"))].join("\n");
}
function downloadCSV(content: string, filename: string) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

const HEADERS = [
  "EVENTO", "FECHA_EVENTO_EDICION", "NOMBRES", "APELLIDOS", "EDAD", "DOC_ID", "NUM_DOC",
  "TELEFONO", "CORREO", "DIRECCION", "BARRIO", "FECHA_NACIMIENTO",
  "EST_CIVIL", "SEXO", "RED", "CDP", "INVITADO_POR", "ASISTIO", "FECHA_REGISTRO",
];

const AdminDashboard = () => {
  const { user, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [modalMantenimiento, setModalMantenimiento] = useState(false);
  const [modalAsistente, setModalAsistente] = useState(false);
  const [modalPinOpen, setModalPinOpen] = useState(false);
  const [pinMotivo, setPinMotivo] = useState("");
  const [pinAccionPendiente, setPinAccionPendiente] = useState<(() => void) | null>(null);

  const ejecutarAccionProtegida = (accion: () => void, motivo: string) => {
    setPinMotivo(motivo);
    setPinAccionPendiente(() => accion);
    setModalPinOpen(true);
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [currentRole, setCurrentRole] = useState<UserRole>("super_admin");
  const [search, setSearch] = useState("");
  const [filterEvent, setFilterEvent] = useState<string>("all");
  const [filterEdition, setFilterEdition] = useState<string>("current");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [filterRed, setFilterRed] = useState<string>("all");
  const [filterCdp, setFilterCdp] = useState<string>("all");
  const [filterPayment, setFilterPayment] = useState<string>("all");
  const [registrosSubmenuOpen, setRegistrosSubmenuOpen] = useState(true);
  const [asistenciaSubmenuOpen, setAsistenciaSubmenuOpen] = useState(true);

  const [editReg, setEditReg] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [selectedChatContact, setSelectedChatContact] = useState<{ name: string; phone: string } | null>(null);
  const [crmContacts, setCrmContacts] = useState<any[]>([]);

  // Estados para Visor de Pase / Invitación
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [viewerReg, setViewerReg] = useState<any>(null);
  const [viewerMode, setViewerMode] = useState<"digital" | "pdf">("digital");
  const [generatingSinglePdf, setGeneratingSinglePdf] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Estados para Modal de Progreso de Regeneración
  const [isRegenerateModalOpen, setIsRegenerateModalOpen] = useState(false);
  const [regenProgress, setRegenProgress] = useState<{
    current: number;
    total: number;
    currentPerson: string;
    currentEvent: string;
    success: number;
    failed: number;
    isComplete: boolean;
  }>({
    current: 0,
    total: 0,
    currentPerson: "",
    currentEvent: "",
    success: 0,
    failed: 0,
    isComplete: false,
  });
  const abortRegenRef = useRef(false);

  // Estados para Modal de Control de Pagos
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentReg, setPaymentReg] = useState<any>(null);
  const [paymentState, setPaymentState] = useState<string>("Pendiente");
  const [montoPagado, setMontoPagado] = useState<number>(0);
  const [montoPendiente, setMontoPendiente] = useState<number>(0);
  const [notasPago, setNotasPago] = useState<string>("");
  const [comprobanteUrl, setComprobanteUrl] = useState<string>("");
  const [savingPayment, setSavingPayment] = useState(false);

  const reds      = useCatalog("catalog_red");
  const cdps      = useCatalog("catalog_cdp");
  const tiposDocs = useCatalog("catalog_tipo_documento");
  const estadosCiviles = useCatalog("catalog_estado_civil");
  const sexos     = useCatalog("catalog_sexo");

  const allTabs: { id: Tab; label: string; icon: React.ReactNode; roles: UserRole[] }[] = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="w-5 h-5" />, roles: ["super_admin", "coordinador", "validador", "lider_red"] },
    { id: "eventos", label: "Eventos", icon: <Sparkles className="w-5 h-5" />, roles: ["super_admin", "coordinador"] },
    { id: "registros", label: "Registros", icon: <Users className="w-5 h-5" />, roles: ["super_admin", "coordinador", "lider_red"] },
    { id: "asistencia", label: "Asistencia", icon: <QrCode className="w-5 h-5" />, roles: ["super_admin", "coordinador"] },
    { id: "catalogos", label: "Catálogos", icon: <List className="w-5 h-5" />, roles: ["super_admin"] },
    { id: "casas_de_paz", label: "Casas de Paz (Leads)", icon: <Home className="w-5 h-5 text-emerald-600" />, roles: ["super_admin", "coordinador", "lider_red"] },
    { id: "usuarios", label: "Usuarios & Roles", icon: <ShieldCheck className="w-5 h-5" />, roles: ["super_admin"] },
    { id: "whatsapp", label: "WhatsApp & Brevo", icon: <MessageCircle className="w-5 h-5" />, roles: ["super_admin"] },
    { id: "contactos", label: "Agenda Contactos", icon: <Users className="w-5 h-5" />, roles: ["super_admin"] },
    { id: "crm", label: "Envío Masivo", icon: <Send className="w-5 h-5" />, roles: ["super_admin"] },
    { id: "chat", label: "Chat WhatsApp", icon: <MessageCircle className="w-5 h-5" />, roles: ["super_admin"] },
    { id: "chatbot", label: "Chatbot IA 24/7", icon: <Bot className="w-5 h-5 text-teal-600" />, roles: ["super_admin", "coordinador"] },
    { id: "auditorio", label: "Auditorio", icon: <Building2 className="w-5 h-5 text-amber-600" />, roles: ["super_admin", "coordinador"] },
  ];

  // Sincronizar rol según usuario logueado
  useEffect(() => {
    if (!user) return;
    try {
      const saved = localStorage.getItem("cmg_admin_users");
      const list = saved ? JSON.parse(saved) : [];
      const matched = list.find((u: any) => u.email.toLowerCase() === user.email?.toLowerCase());
      if (matched) {
        setCurrentRole(matched.rol);
        const allowed = allTabs.filter((t) => t.roles.includes(matched.rol)).map((t) => t.id);
        if (!allowed.includes(tab)) {
          setTab(allowed[0] || "dashboard");
        }
      } else {
        const emailLower = user.email?.toLowerCase() || "";
        let resolvedRole: UserRole = "super_admin";
        if (emailLower.includes("coordinacion")) resolvedRole = "coordinador";
        else if (emailLower.includes("logistica")) resolvedRole = "validador";
        else if (emailLower.includes("lider")) resolvedRole = "lider_red";
        
        setCurrentRole(resolvedRole);
        const allowed = allTabs.filter((t) => t.roles.includes(resolvedRole)).map((t) => t.id);
        if (!allowed.includes(tab)) {
          setTab(allowed[0] || "dashboard");
        }
      }
    } catch (e) {}
  }, [user]);

  const currentUserObj = (() => {
    try {
      const saved = localStorage.getItem("cmg_admin_users");
      const list = saved ? JSON.parse(saved) : [];
      const found = list.find((u: any) => u.email.toLowerCase() === user?.email?.toLowerCase());
      if (found) return found;
    } catch (e) {}
    
    // Fallback con formato amigable
    let name = "Administrador";
    if (user?.email) {
      const prefix = user.email.split("@")[0] || "";
      name = prefix.charAt(0).toUpperCase() + prefix.slice(1);
    }
    return {
      nombre_completo: name,
      rol: currentRole,
      email: user?.email || "admin@cmgeventos.org",
    };
  })();

  const permissions = ROLE_PERMISSIONS_MAP[currentRole];

  const navigate = useNavigate();

  const tabs = allTabs.filter((t) => t.roles.includes(currentRole));
  const activeTabObj = allTabs.find((t) => t.id === tab);

  const eventsList = useQuery({
    queryKey: ["admin_events_filter_list"],
    queryFn: fetchEventsWithEdition,
  });

  const handleEventFilterChange = (newEventId: string) => {
    setFilterEvent(newEventId);
    setFilterEdition("current");
  };

  const selectedEventObj = eventsList.data?.find((e) => e.id === filterEvent);
  const targetEdition = resolveTargetEdition(filterEvent, filterEdition, eventsList.data);

  const registrations = useQuery({
    queryKey: ["admin_registrations", search, filterEvent, filterEdition, targetEdition, dateFrom, dateTo, filterRed, filterCdp, filterPayment],
    queryFn: async () => {
    const res = await executeWithEditionFallback(async (editionNum) => {
        let q = supabase.from("registrations").select(`
          *, events(nombre), catalog_tipo_documento(nombre), catalog_estado_civil(nombre),
          catalog_sexo(nombre), catalog_cdp(nombre), catalog_red(nombre, color, orden)
        `).order("created_at", { ascending: false });
        if (search) q = q.or(`nombres.ilike.%${search}%,apellidos.ilike.%${search}%,numero_documento.ilike.%${search}%,correo.ilike.%${search}%`);
        if (filterEvent !== "all") q = q.eq("event_id", filterEvent);
        if (editionNum !== null) q = q.eq("edicion_numero", editionNum);
        q = applyDateRangeFilter(q, dateFrom, dateTo);
        if (filterRed !== "all") q = q.eq("red_id", filterRed);
        if (filterCdp !== "all") q = q.eq("cdp_id", filterCdp);
        if (filterPayment !== "all") q = q.eq("estado_pago", filterPayment);
        return await q;
      }, targetEdition);

      if (res.error && res.error.message?.includes("color")) {
        const legacyRes = await executeWithEditionFallback(async (editionNum) => {
          let q = supabase.from("registrations").select(`
            *, events(nombre), catalog_tipo_documento(nombre), catalog_estado_civil(nombre),
            catalog_sexo(nombre), catalog_cdp(nombre), catalog_red(nombre, orden)
          `).order("created_at", { ascending: false });
          if (search) q = q.or(`nombres.ilike.%${search}%,apellidos.ilike.%${search}%,numero_documento.ilike.%${search}%,correo.ilike.%${search}%`);
          if (filterEvent !== "all") q = q.eq("event_id", filterEvent);
          if (editionNum !== null) q = q.eq("edicion_numero", editionNum);
          q = applyDateRangeFilter(q, dateFrom, dateTo);
          if (filterRed !== "all") q = q.eq("red_id", filterRed);
          if (filterCdp !== "all") q = q.eq("cdp_id", filterCdp);
          if (filterPayment !== "all") q = q.eq("estado_pago", filterPayment);
          return await q;
        }, targetEdition);
        if (legacyRes.error) throw legacyRes.error;
        return legacyRes.data || [];
      }

      if (res.error) throw res.error;
      return res.data || [];
    },
  });

  const data = registrations.data ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin_registrations"] });

  // Eliminar uno
  const deleteOne = async (id: string) => {
    const { error } = await supabase.from("registrations").delete().eq("id", id);
    if (error) { toast.error("Error al eliminar: " + error.message); return; }
    toast.success("Registro eliminado");
    refresh();
  };

  // Eliminar registros (delimitado por evento y edición si hay un evento seleccionado)
  const deleteAll = async () => {
    const res = await executeWithEditionFallback(async (editionNum) => {
      let q = supabase.from("registrations").delete();
      if (filterEvent !== "all") {
        q = q.eq("event_id", filterEvent);
        if (editionNum !== null) q = q.eq("edicion_numero", editionNum);
      } else {
        q = q.neq("id", "00000000-0000-0000-0000-000000000000");
      }
      q = applyDateRangeFilter(q, dateFrom, dateTo);
      return await q;
    }, targetEdition);

    if (res.error) { toast.error("Error al eliminar: " + res.error.message); return; }

    const activeEvtName = selectedEventObj?.nombre;
    toast.success(
      filterEvent !== "all"
        ? `Registros de "${activeEvtName}"${targetEdition !== null ? ` (Edición #${targetEdition})` : ""} eliminados con éxito`
        : "Todos los registros de todos los eventos eliminados"
    );
    refresh();
  };

  // Abrir edición
  const openEdit = (r: any) => {
    setEditReg(r);
    setEditForm({
      nombres:          r.nombres          ?? "",
      apellidos:        r.apellidos        ?? "",
      telefono:         r.telefono         ?? "",
      correo:           r.correo           ?? "",
      direccion:        r.direccion        ?? "",
      barrio:           r.barrio           ?? "",
      numero_documento: r.numero_documento ?? "",
      fecha_nacimiento: r.fecha_nacimiento ?? "",
      nombre_invitador: r.nombre_invitador ?? "",
      red_id:           r.red_id           ?? "",
      cdp_id:           r.cdp_id           ?? "",
      tipo_documento_id: r.tipo_documento_id ?? "",
      estado_civil_id:  r.estado_civil_id  ?? "",
      sexo_id:          r.sexo_id          ?? "",
    });
  };

  // Guardar edición
  const saveEdit = async () => {
    if (!editReg) return;
    setSaving(true);
    const { error } = await supabase.from("registrations").update(editForm).eq("id", editReg.id);
    setSaving(false);
    if (error) { toast.error("Error al guardar: " + error.message); return; }
    toast.success("Registro actualizado");
    setEditReg(null);
    refresh();
  };

  // Reenviar Email
  const resendEmail = async (r: any) => {
    if (!r.correo) {
      toast.error("Este registro no tiene correo electrónico asignado.");
      return;
    }
    const toastId = toast.loading(`Enviando invitación por correo a ${r.correo}...`);
    try {
      // Regenerar siempre el PDF para asegurar que adjunta la boleta actualizada con el diseño y RED vigentes
      const res = await generateAndUploadInvitationPdf(r.id);
      if (!res.success && !r.pdf_url) {
        throw new Error(res.error || "Error generando pase");
      }
      await sendInvitationEmailWithFallback(r.id);
      toast.success(`Invitación enviada exitosamente a ${r.correo}`, { id: toastId });
      refresh();
    } catch (err: any) {
      toast.error("Error al reenviar correo: " + (err.message || "Error desconocido"), { id: toastId });
    }
  };

  // Abrir Modal de Pagos
  const openPaymentModal = (r: any) => {
    setPaymentReg(r);
    const evtObj = eventsList.data?.find((e: any) => e.id === r.event_id);
    const evtPrice = (evtObj as any)?.precio || 0;
    const initialPaid = Number(r.monto_pagado || 0);
    const initialPend = Number(r.monto_pendiente ?? Math.max(0, evtPrice - initialPaid));
    
    setPaymentState(
      r.estado_pago || (initialPaid >= evtPrice && evtPrice > 0 ? "Pagado Completo" : initialPaid > 0 ? "Abonado" : "Pendiente")
    );
    setMontoPagado(initialPaid);
    setMontoPendiente(initialPend);
    setNotasPago(r.notas_pago || "");
    setComprobanteUrl(r.comprobante_pago_url || "");
    setIsPaymentModalOpen(true);
  };

  // Guardar Pago
  const handleSavePayment = async () => {
    if (!paymentReg) return;
    setSavingPayment(true);
    try {
      const { error } = await supabase
        .from("registrations")
        .update({
          estado_pago: paymentState,
          monto_pagado: Number(montoPagado),
          monto_pendiente: Number(montoPendiente),
          notas_pago: notasPago,
          comprobante_pago_url: comprobanteUrl || null,
        })
        .eq("id", paymentReg.id);

      if (error) throw error;

      toast.success(`Pago actualizado para ${paymentReg.nombres}`);
      setIsPaymentModalOpen(false);
      refresh();
    } catch (err: any) {
      toast.error("Error al guardar pago: " + err.message);
    } finally {
      setSavingPayment(false);
    }
  };

  // Check-in manual
  const checkInManual = async (r: any) => {
    const yaAsistio = r.asistio;
    const { error } = await supabase
      .from("registrations")
      .update({
        asistio: !yaAsistio,
        fecha_asistencia: !yaAsistio ? new Date().toISOString() : null,
      })
      .eq("id", r.id);
    if (error) { toast.error("Error: " + error.message); return; }
    toast.success(!yaAsistio ? `✅ Check-in registrado para ${r.nombres}` : `↩️ Check-in revertido para ${r.nombres}`);

    if (!yaAsistio && r.telefono && r.event_id) {
      sendCheckInWhatsAppNotification({
        phone: r.telefono,
        nombres: r.nombres,
        apellidos: r.apellidos,
        eventId: r.event_id,
        eventName: (r as any).catalog_event?.nombre || "Evento",
      }).catch((e) => console.warn("WhatsApp checkin notification error:", e));
    }

    refresh();
  };

  // Reenviar WhatsApp
  const sendWhatsApp = async (r: any) => {
    try {
      const { data: waUrl }   = await supabase.from("app_secrets").select("value").eq("key", "WA_SERVER_URL").maybeSingle();
      const { data: waToken } = await supabase.from("app_secrets").select("value").eq("key", "WA_API_TOKEN").maybeSingle();

      if (!waUrl?.value || !waToken?.value) {
        toast.error("Servidor WhatsApp no configurado. Ve a la pestaña WhatsApp.");
        return;
      }
      if (!r.telefono) {
        toast.error("Este registro no tiene teléfono");
        return;
      }

      const downloadUrl = `${window.location.origin}/descargar/${r.id}`;

      // Obtener configuración del evento del registro o de event_config
      let eventData: any = null;
      if (r.event_id) {
        const { data: ev } = await supabase
          .from("events")
          .select("nombre, fecha_evento, lugar_evento, mensaje_whatsapp")
          .eq("id", r.event_id)
          .maybeSingle();
        if (ev) eventData = ev;
      }

      if (!eventData) {
        const { data: evConfig } = await supabase
          .from("event_config")
          .select("nombre_evento, fecha_evento, lugar_evento, mensaje_whatsapp")
          .limit(1)
          .maybeSingle();
        if (evConfig) {
          eventData = {
            nombre: evConfig.nombre_evento,
            fecha_evento: evConfig.fecha_evento,
            lugar_evento: evConfig.lugar_evento,
            mensaje_whatsapp: evConfig.mensaje_whatsapp,
          };
        }
      }

      const attendeeFullName = formatFullName(r.nombres, r.apellidos);
      const dt = formatEventDateTime(eventData?.fecha_evento);
      const eventDate = dt.eventDate;
      const eventTime = dt.eventTime;
      const eventName = eventData?.nombre || (r as any).catalog_event?.nombre || "Evento";
      const eventPlace = eventData?.lugar_evento || "";

      let message = "";
      if (eventData?.mensaje_whatsapp && eventData.mensaje_whatsapp.trim() !== "") {
        let template = eventData.mensaje_whatsapp;
        template = template
          .replace(/{nombre_completo}/gi, attendeeFullName)
          .replace(/{nombre_asistente}/gi, attendeeFullName)
          .replace(/{asistente}/gi, attendeeFullName)
          .replace(/{nombres}/gi, r.nombres || attendeeFullName)
          .replace(/{nombre}/gi, r.nombres || attendeeFullName)
          .replace(/{apellidos}/gi, r.apellidos || "")
          .replace(/{apellido}/gi, r.apellidos || "")
          .replace(/{evento}/gi, eventName)
          .replace(/{nombre_evento}/gi, eventName)
          .replace(/{fecha}/gi, dt.fullDateText || eventDate)
          .replace(/{fecha_evento}/gi, eventDate || "")
          .replace(/{hora}/gi, eventTime || "")
          .replace(/{hora_evento}/gi, eventTime || "")
          .replace(/{lugar}/gi, eventPlace || "")
          .replace(/{lugar_evento}/gi, eventPlace || "")
          .replace(/{documento}/gi, r.numero_documento || "")
          .replace(/{numero_documento}/gi, r.numero_documento || "")
          .replace(/{cedula}/gi, r.numero_documento || "")
          .replace(/{codigo}/gi, (r.id || "").slice(0, 8).toUpperCase())
          .replace(/{codigo_registro}/gi, (r.id || "").slice(0, 8).toUpperCase())
          .replace(/{id}/gi, r.id || "");

        if (/{enlace}|{link}|{url}/i.test(template)) {
          message = template
            .replace(/{enlace}/gi, downloadUrl)
            .replace(/{link}/gi, downloadUrl)
            .replace(/{url}/gi, downloadUrl);
        } else {
          message = `${template.trim()}\n\n📄 *Descarga tu invitación a ${eventName} aquí:*\n${downloadUrl}`;
        }
      } else {
        const lines = [
          `🎉 *${eventName.toUpperCase()}*`,
          ``,
          `Hola *${attendeeFullName}*,`,
          `¡Tu invitación está lista! 🎊`,
          ``,
        ];
        if (eventDate)  lines.push(`📅 *Fecha:* ${dt.fullDateText || eventDate}`);
        if (eventPlace) lines.push(`📍 *Lugar:* ${eventPlace}`);
        lines.push(``, `📄 *Descarga tu invitación:*`, downloadUrl);
        message = lines.join("\n");
      }

      const cleanPhone = (r.telefono || "").replace(/[^\d]/g, "");
      const serverUrl = waUrl.value.replace(/\/$/, "");
      const res = await fetch(`${serverUrl}/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${waToken.value}`,
        },
        body: JSON.stringify({ phone: cleanPhone, message }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success(`WhatsApp reenviado a ${r.telefono}`);
        try {
          const cleanPhone = r.telefono.replace(/[^\d]/g, "");
          const nowTs = Math.floor(Date.now() / 1000);
          const fullName = `${r.nombres || ""} ${r.apellidos || ""}`.trim() || cleanPhone;

          const existingChats = loadStoredChats();
          const exists = existingChats.some((c) => c.id === cleanPhone);
          let updatedChats: any[];
          if (exists) {
            updatedChats = existingChats.map((c) =>
              c.id === cleanPhone ? { ...c, name: fullName, lastMessage: message, timestamp: nowTs } : c
            );
          } else {
            updatedChats = [{ id: cleanPhone, name: fullName, lastMessage: message, timestamp: nowTs }, ...existingChats];
          }
          saveStoredChats(updatedChats);

          const currentMap = loadStoredMessagesMap();
          const prevMsgs = currentMap[cleanPhone] || [];
          const newMsg = {
            id: `send-${Date.now()}`,
            fromMe: true,
            body: message,
            timestamp: nowTs,
          };
          saveStoredMessagesMap({ ...currentMap, [cleanPhone]: [...prevMsgs, newMsg] });
        } catch (_) {}
      } else {
        toast.error("Error: " + (data.error || "No se pudo enviar"));
      }
    } catch (err: any) {
      toast.error("Error: " + err.message);
    }
  };

  // Abrir visor de invitación
  const openInvitationViewer = (r: any) => {
    setViewerReg(r);
    setViewerMode("digital");
    setIsViewerOpen(true);
    setCopiedLink(false);
  };

  // Regenerar pase individual desde el visor
  const handleRegenerateSinglePdf = async (regId: string) => {
    setGeneratingSinglePdf(true);
    try {
      const res = await generateAndUploadInvitationPdf(regId);
      if (!res.success) throw new Error(res.error || "Error al regenerar");
      toast.success("Pase PDF regenerado correctamente");
      if (res.pdfUrl) {
        setViewerReg((prev: any) => prev ? { ...prev, pdf_url: res.pdfUrl } : null);
      }
      refresh();
    } catch (err: any) {
      toast.error("Error al regenerar: " + (err.message || "Error desconocido"));
    } finally {
      setGeneratingSinglePdf(false);
    }
  };

  // Regenerar todos los PDFs con seguimiento de progreso en tiempo real
  const regenerateAllPDFs = async () => {
    if (data.length === 0) return;
    abortRegenRef.current = false;
    setIsRegenerateModalOpen(true);
    setRegenerating(true);

    const total = data.length;
    let successCount = 0;
    let failedCount = 0;

    setRegenProgress({
      current: 0,
      total,
      currentPerson: "",
      currentEvent: "",
      success: 0,
      failed: 0,
      isComplete: false,
    });

    for (let i = 0; i < total; i++) {
      if (abortRegenRef.current) {
        toast.message("Regeneración pausada / cancelada");
        break;
      }

      const r = data[i];
      const personName = `${r.nombres || ""} ${r.apellidos || ""}`.trim() || "Asistente";
      const evtName = eventsList.data?.find((e) => e.id === r.event_id)?.nombre || "Evento General";

      setRegenProgress((prev) => ({
        ...prev,
        current: i + 1,
        currentPerson: personName,
        currentEvent: evtName,
      }));

      try {
        const res = await generateAndUploadInvitationPdf(r.id);
        if (!res.success) failedCount++;
        else successCount++;
      } catch {
        failedCount++;
      }

      setRegenProgress((prev) => ({
        ...prev,
        success: successCount,
        failed: failedCount,
      }));
    }

    setRegenProgress((prev) => ({
      ...prev,
      isComplete: true,
    }));
    setRegenerating(false);
    toast.success(`Proceso finalizado: ${successCount} exitosos, ${failedCount} fallidos`);
    refresh();
  };

  const getRow = (r: typeof data[0]) => {
    const evtObj = eventsList.data?.find((e) => e.id === r.event_id);
    return [
      (r as any).events?.nombre ?? evtObj?.nombre ?? "Evento General",
      formatEditionLabel((r as any).edicion_numero, (r as any).edicion_fecha, evtObj?.fechas_programadas),
      r.nombres,
      r.apellidos,
      r.edad,
      (r as any).catalog_tipo_documento?.nombre ?? "",
      r.numero_documento,
      r.telefono,
      r.correo,
      r.direccion,
      r.barrio,
      r.fecha_nacimiento,
      (r as any).catalog_estado_civil?.nombre ?? "",
      (r as any).catalog_sexo?.nombre ?? "",
      (r as any).catalog_red?.nombre ?? "",
      (r as any).catalog_cdp?.nombre ?? "",
      r.nombre_invitador ?? "",
      r.asistio ? "SÍ" : "NO",
      new Date(r.created_at).toLocaleString("es-CO"),
    ];
  };

  return (
    <div className="min-h-screen text-slate-900 font-sans bg-slate-50 selection:bg-teal-200 flex flex-col md:flex-row relative">
      {/* TELÓN DE FONDO (BACKDROP) MÓVIL */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40 md:hidden transition-opacity duration-300"
        />
      )}

      {/* SIDEBAR LATERAL COLAPSABLE (Móvil + Desktop) */}
      <aside
        className={`fixed left-0 top-0 bottom-0 z-50 bg-white border-r border-slate-200/80 flex flex-col justify-between shadow-lg md:shadow-xs transition-transform md:transition-all duration-300 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${collapsed ? "md:w-20" : "md:w-64"} w-72`}
      >
        {/* Cabecera del Sidebar */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-5 h-5 text-teal-700" />
            </div>
            {(!collapsed || mobileMenuOpen) && (
              <div className="truncate">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-heading font-black text-sm text-slate-900 tracking-tight truncate">
                    Doxa Eventos
                  </h1>
                </div>
                <p className="text-[10px] text-slate-500 font-medium truncate">Centro Mundial de Gloria</p>
              </div>
            )}
          </div>

          {/* Botón Colapsar / Expandir (O Cerrar en Móvil) */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileMenuOpen(false);
              } else {
                setCollapsed(!collapsed);
              }
            }}
            className="h-8 w-8 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg shrink-0"
            title={collapsed ? "Expandir menú" : "Colapsar menú"}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </Button>
        </div>

        {/* Lista de Navegación de Pestañas */}
        <div className="p-3 space-y-1 flex-1 overflow-y-auto">
          {(!collapsed || mobileMenuOpen) && (
            <p className="text-xs font-extrabold text-slate-400 uppercase tracking-wider px-3.5 mb-2.5">
              Comunidad / Admin
            </p>
          )}

          {tabs.map((t) => {
            const isActive = tab === t.id;
            const isRegistros = t.id === "registros";
            const isAsistencia = t.id === "asistencia";

            if (isRegistros) {
              return (
                <div key={t.id} className="space-y-1">
                  <button
                    onClick={() => {
                      setTab("registros");
                      setRegistrosSubmenuOpen(!registrosSubmenuOpen);
                    }}
                    title={collapsed ? t.label : undefined}
                    className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive
                        ? "bg-teal-100/90 text-teal-950 shadow-xs border border-teal-200/80 font-extrabold"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
                    } ${collapsed && !mobileMenuOpen ? "justify-center px-0" : ""}`}
                  >
                    <div className="flex items-center gap-3.5 truncate">
                      <div className={`${isActive ? "text-teal-900" : "text-slate-500"}`}>{t.icon}</div>
                      {(!collapsed || mobileMenuOpen) && <span className="truncate">{t.label}</span>}
                    </div>
                    {(!collapsed || mobileMenuOpen) && (
                      <div className="text-slate-400">
                        {registrosSubmenuOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </div>
                    )}
                  </button>

                  {/* Sub-menú desplegable de eventos en Registros */}
                  {registrosSubmenuOpen && (!collapsed || mobileMenuOpen) && (
                    <div className="pl-6 space-y-1 border-l-2 border-teal-200/60 ml-4 py-1 animate-fade-in">
                      <button
                        onClick={() => {
                          setTab("registros");
                          handleEventFilterChange("all");
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
                          isActive && filterEvent === "all"
                            ? "bg-teal-700 text-white font-extrabold shadow-2xs"
                            : "text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <span>📊 Todos los Registros</span>
                      </button>

                      {eventsList.data?.map((evt) => {
                        const isEvtActive = isActive && filterEvent === evt.id;
                        return (
                          <button
                            key={evt.id}
                            onClick={() => {
                              setTab("registros");
                              handleEventFilterChange(evt.id);
                              setMobileMenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-between gap-1.5 ${
                              isEvtActive
                                ? "bg-teal-700 text-white font-extrabold shadow-2xs"
                                : "text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            <span className="truncate">{evt.nombre}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            if (isAsistencia) {
              return (
                <div key={t.id} className="space-y-1">
                  <button
                    onClick={() => {
                      setTab("asistencia");
                      setAsistenciaSubmenuOpen(!asistenciaSubmenuOpen);
                    }}
                    title={collapsed ? t.label : undefined}
                    className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive
                        ? "bg-teal-100/90 text-teal-950 shadow-xs border border-teal-200/80 font-extrabold"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
                    } ${collapsed && !mobileMenuOpen ? "justify-center px-0" : ""}`}
                  >
                    <div className="flex items-center gap-3.5 truncate">
                      <div className={`${isActive ? "text-teal-900" : "text-slate-500"}`}>{t.icon}</div>
                      {(!collapsed || mobileMenuOpen) && <span className="truncate">{t.label}</span>}
                    </div>
                    {(!collapsed || mobileMenuOpen) && (
                      <div className="text-slate-400">
                        {asistenciaSubmenuOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </div>
                    )}
                  </button>

                  {/* Sub-menú desplegable de eventos en Asistencia */}
                  {asistenciaSubmenuOpen && (!collapsed || mobileMenuOpen) && (
                    <div className="pl-6 space-y-1 border-l-2 border-teal-200/60 ml-4 py-1 animate-fade-in">
                      <button
                        onClick={() => {
                          setTab("asistencia");
                          setFilterEvent("all");
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
                          isActive && filterEvent === "all"
                            ? "bg-teal-700 text-white font-extrabold shadow-2xs"
                            : "text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <span>📊 Toda la Asistencia</span>
                      </button>

                      {eventsList.data?.map((evt) => {
                        const isEvtActive = isActive && filterEvent === evt.id;
                        return (
                          <button
                            key={evt.id}
                            onClick={() => {
                              setTab("asistencia");
                              setFilterEvent(evt.id);
                              setMobileMenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-between gap-1.5 ${
                              isEvtActive
                                ? "bg-teal-700 text-white font-extrabold shadow-2xs"
                                : "text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            <span className="truncate">{evt.nombre}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  setMobileMenuOpen(false);
                }}
                title={collapsed ? t.label : undefined}
                className={`w-full flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? "bg-teal-100/90 text-teal-950 shadow-xs border border-teal-200/80 font-extrabold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
                } ${collapsed && !mobileMenuOpen ? "justify-center px-0" : ""}`}
              >
                <div className={`${isActive ? "text-teal-900" : "text-slate-500"}`}>{t.icon}</div>
                {(!collapsed || mobileMenuOpen) && <span className="truncate">{t.label}</span>}
              </button>
            );
          })}

          
          {/* SECCIÓN MANTENIMIENTO, RESETEO & BD */}
          <div className="pt-4 my-2 border-t border-slate-100">
            {(!collapsed || mobileMenuOpen) && (
              <p className="text-xs font-extrabold text-slate-400 uppercase tracking-wider px-3.5 mb-2.5">
                Mantenimiento & BD
              </p>
            )}

            <button
              onClick={() => {
                setModalMantenimiento(true);
                setMobileMenuOpen(false);
              }}
              title={collapsed ? "Mantenimiento, Reseteo & BD" : undefined}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-black text-amber-950 bg-amber-50/80 hover:bg-amber-100 hover:text-amber-900 border border-amber-200/70 transition-all cursor-pointer ${
                collapsed && !mobileMenuOpen ? "justify-center px-0" : ""
              }`}
            >
              <div className="flex items-center gap-3.5 truncate">
                <Database className="w-5 h-5 text-amber-600 shrink-0" />
                {(!collapsed || mobileMenuOpen) && <span className="truncate">Mantenimiento & BD</span>}
              </div>
              {(!collapsed || mobileMenuOpen) && (
                <span className="text-[10px] bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded font-black uppercase">
                  Panel
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setModalAsistente(true);
                setMobileMenuOpen(false);
              }}
              title={collapsed ? "Asistente Restauración (4 Pasos)" : undefined}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-black text-teal-950 bg-teal-50/80 hover:bg-teal-100 hover:text-teal-900 border border-teal-200/70 transition-all mt-1.5 cursor-pointer ${
                collapsed && !mobileMenuOpen ? "justify-center px-0" : ""
              }`}
            >
              <div className="flex items-center gap-3.5 truncate">
                <Rocket className="w-5 h-5 text-teal-600 shrink-0" />
                {(!collapsed || mobileMenuOpen) && <span className="truncate">Asistente BD (4 Pasos)</span>}
              </div>
              {(!collapsed || mobileMenuOpen) && (
                <span className="text-[10px] bg-teal-200 text-teal-900 px-1.5 py-0.5 rounded font-black uppercase">
                  Wizard
                </span>
              )}
            </button>
          </div>

          <div className="pt-4 my-2 border-t border-slate-100">
            {(!collapsed || mobileMenuOpen) && (
              <p className="text-xs font-extrabold text-slate-400 uppercase tracking-wider px-3.5 mb-2.5">
                Accesos Rápidos
              </p>
            )}

            <button
              onClick={() => {
                navigate("/");
                setMobileMenuOpen(false);
              }}
              title={collapsed ? "Sitio Público" : undefined}
              className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all ${
                collapsed && !mobileMenuOpen ? "justify-center px-0" : ""
              }`}
            >
              <Globe className="w-5 h-5 text-teal-600 shrink-0" />
              {(!collapsed || mobileMenuOpen) && <span className="truncate">Sitio Público</span>}
            </button>

            <button
              onClick={() => {
                navigate("/checkin");
                setMobileMenuOpen(false);
              }}
              title={collapsed ? "Escáner Puerta" : undefined}
              className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all mt-1 ${
                collapsed && !mobileMenuOpen ? "justify-center px-0" : ""
              }`}
            >
              <QrCode className="w-5 h-5 text-teal-600 shrink-0" />
              {(!collapsed || mobileMenuOpen) && <span className="truncate">Escáner Puerta</span>}
            </button>

            <a
              href="/manual-usuario.html"
              target="_blank"
              rel="noreferrer"
              title={collapsed ? "Manual Web" : undefined}
              className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100/80 border border-teal-200/80 transition-all mt-2.5 shadow-2xs ${
                collapsed && !mobileMenuOpen ? "justify-center px-0" : ""
              }`}
            >
              <Sparkles className="w-5 h-5 text-teal-700 shrink-0" />
              {(!collapsed || mobileMenuOpen) && <span className="truncate font-extrabold text-teal-950">Manual Web</span>}
            </a>
          </div>
        </div>

        {/* Footer del Sidebar (Cuenta y Salir) */}
        <div className="p-3 border-t border-slate-100 bg-slate-50/50">
          <button
            onClick={signOut}
            title={collapsed ? "Cerrar Sesión" : undefined}
            className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-red-600 hover:bg-red-50 transition-all ${
              collapsed && !mobileMenuOpen ? "justify-center px-0" : ""
            }`}
          >
            <LogOut className="w-5 h-5 shrink-0 text-red-500" />
            {(!collapsed || mobileMenuOpen) && <span className="truncate">Cerrar Sesión</span>}
          </button>
        </div>
      </aside>

      {/* ÁREA DE CONTENIDO PRINCIPAL */}
      <div className={`flex-1 transition-all duration-300 w-full ${collapsed ? "md:ml-20" : "md:ml-64"} ml-0`}>
        {/* Cabecera Superior del Área de Contenido */}
        <header className="border-b border-slate-200/80 bg-white sticky top-0 z-30 shadow-xs h-16 px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {/* Botón Menú Hamburguesa para Celulares */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden h-10 w-10 text-slate-700 hover:bg-slate-100 rounded-xl shrink-0"
              title="Abrir Menú"
            >
              <Menu className="w-5 h-5 text-teal-700" />
            </Button>

            <h2 className="font-heading font-extrabold text-base sm:text-xl text-slate-900 flex items-center gap-2 truncate">
              {activeTabObj?.icon}
              <span className="truncate">
                {activeTabObj?.label}
                {filterEvent !== "all" && (tab === "registros" || tab === "asistencia") && (
                  <span className="text-teal-700 font-extrabold ml-1">
                    · {eventsList.data?.find((e) => e.id === filterEvent)?.nombre}
                  </span>
                )}
              </span>
            </h2>
            {filterEvent !== "all" && (tab === "registros" || tab === "asistencia") ? (
              <Badge className="bg-teal-700 text-white font-extrabold text-[10px] sm:text-xs px-2.5 py-0.5 shrink-0 shadow-xs">
                {eventsList.data?.find((e) => e.id === filterEvent)?.nombre}
              </Badge>
            ) : (
              <Badge className="bg-teal-50 text-teal-900 border-teal-200 text-[10px] sm:text-xs font-bold px-2 sm:px-2.5 py-0.5 shrink-0">
                Admin
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Distintivo de Usuario Logueado */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/80 px-2.5 py-1 rounded-2xl shadow-xs">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-teal-600 text-white font-extrabold text-xs flex items-center justify-center shadow-xs shrink-0 select-none">
                {currentUserObj.nombre_completo.substring(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-black text-slate-900 leading-none">
                  {currentUserObj.nombre_completo}
                </p>
                <p className="text-[10px] text-slate-500 font-bold mt-0.5 leading-none">
                  {ROLE_LABELS[currentRole]?.label || "Super Admin"}
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/")}
              className="border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs sm:text-sm font-semibold rounded-xl hidden md:flex items-center gap-1.5 px-3 py-2"
            >
              <Globe className="w-4 h-4 text-teal-600" /> Ver Sitio
            </Button>
          </div>
        </header>

        {/* Barra de Pestañas Deslizable Horizontal en Móviles */}
        <div className="flex md:hidden overflow-x-auto p-2.5 bg-white border-b border-slate-200 gap-1.5 scrollbar-none shadow-2xs">
          {tabs.map((t) => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all ${
                  isActive
                    ? "bg-teal-700 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Vista del Módulo Seleccionado */}
        <main className="p-3 sm:p-6 max-w-7xl mx-auto space-y-6">

        {tab === "eventos" && <div className="animate-fade-in pb-8"><EventManager /></div>}
        {tab === "asistencia" && (
          <div className="animate-fade-in pb-8">
            <AttendanceReport filterEvent={filterEvent} onFilterEventChange={handleEventFilterChange} />
          </div>
        )}

        {tab === "registros" && (
          <div className="space-y-4 animate-fade-in pb-8">
            {/* Cabecera del Modo Evento Aislado si aplica */}
            {filterEvent !== "all" && (
              <div className="bg-teal-700 text-white p-3.5 rounded-2xl flex items-center justify-between shadow-md">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                  <span className="text-xs sm:text-sm font-extrabold">
                    Módulo Aislado del Evento: <span className="underline underline-offset-4 font-black">{selectedEventObj?.nombre}</span>
                    {targetEdition !== null && (
                      <span className="ml-2 bg-white/20 px-2 py-0.5 rounded-full text-[11px]">
                        📅 {formatEditionLabel(targetEdition, null, selectedEventObj?.fechas_programadas)}
                      </span>
                    )}
                  </span>
                </div>
                <Button variant="ghost" size="sm" onClick={() => handleEventFilterChange("all")} className="text-white hover:bg-teal-800 text-xs font-bold px-3 py-1 rounded-xl">
                  ✕ Ver Todos los Registros
                </Button>
              </div>
            )}

            {/* Filtros */}
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input placeholder="Buscar por nombre, documento, correo..." value={search}
                  onChange={(e) => setSearch(e.target.value)} className="pl-9 bg-white border-emerald-300" />
              </div>
              <Select value={filterEvent} onValueChange={handleEventFilterChange}>
                <SelectTrigger className="w-52 bg-white border-emerald-300 font-bold text-emerald-950">
                  <SelectValue placeholder="Filtrar por Evento" />
                </SelectTrigger>
                <SelectContent className="bg-white border-emerald-200">
                  <SelectItem value="all">📊 Todos los Eventos</SelectItem>
                  {eventsList.data?.map((evt) => (
                    <SelectItem key={evt.id} value={evt.id}>{evt.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <EventDateFilterBar
                filterEvent={filterEvent}
                selectedEvent={selectedEventObj}
                filterEdition={filterEdition}
                onFilterEditionChange={setFilterEdition}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onDateRangeChange={(from, to) => {
                  setDateFrom(from);
                  setDateTo(to);
                }}
              />
              <Select value={filterRed} onValueChange={setFilterRed}>
                <SelectTrigger className="w-44 bg-white border-emerald-300"><SelectValue placeholder="Filtrar por RED" /></SelectTrigger>
                <SelectContent className="bg-white border-emerald-200">
                  <SelectItem value="all">Todas las RED</SelectItem>
                  {reds.data?.map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filterCdp} onValueChange={setFilterCdp}>
                <SelectTrigger className="w-44 bg-white border-emerald-300"><SelectValue placeholder="Filtrar por CDP" /></SelectTrigger>
                <SelectContent className="bg-white border-emerald-200">
                  <SelectItem value="all">Todos los CDP</SelectItem>
                  {cdps.data?.map((c) => <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={filterPayment} onValueChange={setFilterPayment}>
                <SelectTrigger className="w-48 bg-white border-amber-400 font-bold text-amber-950">
                  <SelectValue placeholder="Estado de Pago" />
                </SelectTrigger>
                <SelectContent className="bg-white border-amber-200">
                  <SelectItem value="all">💰 Todas las Finanzas</SelectItem>
                  <SelectItem value="Pagado Completo">🟢 Pagados Completo</SelectItem>
                  <SelectItem value="Abonado">🟡 Abonados (Parcial)</SelectItem>
                  <SelectItem value="Pendiente">🔴 Pendientes de Pago</SelectItem>
                  <SelectItem value="Becado">🎓 Becados / Exentos</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Stats, exports y eliminar delimitado */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-700">
                {data.length} registro(s) {filterEvent !== "all" ? `en ${eventsList.data?.find((e) => e.id === filterEvent)?.nombre}` : "totales"}
              </span>
              <div className="flex gap-2 flex-wrap">
                <Button variant="outline" size="sm" onClick={() => downloadCSV(buildCSV(HEADERS, data.map(getRow)), "registros.csv")}>
                  <Download className="w-4 h-4 mr-1" /> Registros (.csv)
                </Button>
                <Button variant="outline" size="sm" onClick={() => {
                  const map: Record<string, number> = {};
                  data.forEach((r) => { const k = (r as any).catalog_cdp?.nombre ?? "Sin CDP"; map[k] = (map[k] ?? 0) + 1; });
                  downloadCSV(buildCSV(["CDP", "Total"], Object.entries(map).sort((a, b) => b[1] - a[1])), "consolidado_cdp.csv");
                }}>
                  <Download className="w-4 h-4 mr-1" /> Por CDP
                </Button>
                <Button variant="outline" size="sm" onClick={() => {
                  const map: Record<string, number> = {};
                  data.forEach((r) => { const k = (r as any).catalog_red?.nombre ?? "Sin RED"; map[k] = (map[k] ?? 0) + 1; });
                  downloadCSV(buildCSV(["RED", "Total"], Object.entries(map).sort((a, b) => b[1] - a[1])), "consolidado_red.csv");
                }}>
                  <Download className="w-4 h-4 mr-1" /> Por RED
                </Button>

                {data.length > 0 && (
                  <Button variant="outline" size="sm" onClick={regenerateAllPDFs} disabled={regenerating}>
                    <RefreshCw className={`w-4 h-4 mr-1 ${regenerating ? "animate-spin" : ""}`} />
                    {regenerating ? "Regenerando..." : "Regenerar PDFs"}
                  </Button>
                )}

                {/* Eliminar delimitado por evento */}
                {data.length > 0 && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="sm" className="font-bold">
                        <Trash className="w-4 h-4 mr-1" />
                        {filterEvent !== "all"
                          ? `Eliminar registros de ${eventsList.data?.find((e) => e.id === filterEvent)?.nombre}`
                          : "Eliminar todos los registros de todos los eventos"
                        }
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle className="text-xl font-bold text-red-600">
                          {filterEvent !== "all"
                            ? `¿Eliminar inscritos de "${eventsList.data?.find((e) => e.id === filterEvent)?.nombre}"?`
                            : "⚠️ ¿ELIMINAR REGISTROS DE TODOS LOS EVENTOS?"
                          }
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-sm font-medium text-slate-700">
                          {filterEvent !== "all"
                            ? `Esta acción eliminará únicamente los ${data.length} participantes del evento "${eventsList.data?.find((e) => e.id === filterEvent)?.nombre}". Los demás eventos NO se verán afectados. No se puede deshacer.`
                            : `⚠️ ATENCIÓN: Se eliminarán ${data.length} registros pertenecientes a TODOS los eventos del sistema. Esta acción no se puede deshacer.`
                          }
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel className="font-bold">Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={deleteAll} className="bg-destructive text-white font-extrabold hover:bg-destructive/90">
                          Sí, eliminar {filterEvent !== "all" ? "estos registros" : "todos"}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            </div>

            {/* Tarjetas de registros */}
            <div className="space-y-3">
              {data.map((r) => {
                const initials = `${r.nombres?.[0] ?? ""}${r.apellidos?.[0] ?? ""}`.toUpperCase();
                const cdp      = (r as any).catalog_cdp?.nombre;
                const red      = (r as any).catalog_red?.nombre;
                const sexo     = (r as any).catalog_sexo?.nombre;
                const ecivil   = (r as any).catalog_estado_civil?.nombre;
                const tdoc     = (r as any).catalog_tipo_documento?.nombre;
                const avatarColors = ["#16a34a","#0d9488","#2563eb","#7c3aed","#dc2626","#ea580c","#ca8a04","#0891b2"];
                const avatarColor  = avatarColors[(r.nombres?.charCodeAt(0) ?? 0) % avatarColors.length];

                return (
                  <div key={r.id}
                    className={`rounded-2xl overflow-hidden shadow-md transition-all duration-200
                      ${r.asistio
                        ? "bg-gradient-to-r from-green-900/40 to-green-800/20 border border-green-500/40"
                        : "bg-gradient-to-r from-slate-800/80 to-slate-700/40 border border-slate-600/40 hover:border-slate-500/60 hover:shadow-lg"
                      }`}>

                    {/* Franja superior de color */}
                    <div className="h-1 w-full" style={{ backgroundColor: avatarColor }} />

                    <div className="p-4">
                      <div className="flex items-start gap-4">

                        {/* Avatar grande */}
                        <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-base font-bold text-white flex-shrink-0 shadow-lg"
                          style={{ backgroundColor: avatarColor }}>
                          {initials}
                        </div>

                        {/* Contenido */}
                        <div className="flex-1 min-w-0">

                          {/* Fila 1: nombre + evento + asistencia */}
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-bold text-base text-white">{r.nombres} {r.apellidos}</span>
                            <span className="bg-amber-400/90 text-slate-950 font-extrabold text-[11px] px-2.5 py-0.5 rounded-full shadow-sm">
                              {eventsList.data?.find((e) => e.id === r.event_id)?.nombre ?? "Evento General"}
                            </span>
                            <span className="bg-slate-700 text-teal-200 border border-teal-500/40 font-bold text-[10px] px-2 py-0.5 rounded-full">
                              📅 {formatEditionLabel((r as any).edicion_numero, (r as any).edicion_fecha, eventsList.data?.find((e) => e.id === r.event_id)?.fechas_programadas)}
                            </span>
                            {r.asistio
                              ? <span className="inline-flex items-center gap-1 bg-green-500 text-white text-xs px-2 py-0.5 rounded-full font-semibold shadow">
                                  <UserCheck className="w-3 h-3" /> Asistió
                                </span>
                              : <span className="inline-flex items-center gap-1 bg-slate-600 text-slate-300 text-xs px-2 py-0.5 rounded-full">
                                  Pendiente
                                </span>
                            }
                            {(() => {
                              const currentEvt = eventsList.data?.find((e) => e.id === r.event_id);
                              const isPaidEvent = Boolean(currentEvt?.es_de_pago && (Number(currentEvt?.precio || 0) > 0));

                              if (!isPaidEvent) {
                                return (
                                  <span className="inline-flex items-center gap-1 bg-teal-900/50 text-teal-300 border border-teal-700/40 text-[11px] px-2.5 py-0.5 rounded-full font-semibold">
                                    🆓 Gratuito
                                  </span>
                                );
                              }

                              if (r.estado_pago === "Pagado Completo" || r.estado_pago === "pagado") {
                                return (
                                  <span className="inline-flex items-center gap-1 bg-emerald-600 text-white text-xs px-2.5 py-0.5 rounded-full font-bold shadow">
                                    🟢 Pagado Completo
                                  </span>
                                );
                              }
                              if (r.estado_pago === "Abonado") {
                                return (
                                  <span className="inline-flex items-center gap-1 bg-amber-400 text-slate-950 text-xs px-2.5 py-0.5 rounded-full font-black shadow">
                                    🟡 Abonado (${Number(r.monto_pagado || 0).toLocaleString("es-CO")})
                                  </span>
                                );
                              }
                              if (r.estado_pago === "Becado") {
                                return (
                                  <span className="inline-flex items-center gap-1 bg-purple-600 text-white text-xs px-2.5 py-0.5 rounded-full font-bold shadow">
                                    🎓 Becado / Exento
                                  </span>
                                );
                              }
                              return (
                                <span className="inline-flex items-center gap-1 bg-rose-950/70 text-rose-300 border border-rose-800/60 text-xs px-2 py-0.5 rounded-full font-medium">
                                  🔴 Pendiente Pago
                                </span>
                              );
                            })()}
                            <span className="text-xs text-slate-400 ml-auto">{new Date(r.created_at).toLocaleDateString("es-CO")}</span>
                          </div>

                          {/* Fila 2: contacto */}
                          <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2">
                            <span className="text-xs text-slate-300 flex items-center gap-1">📱 <span className="font-medium">{r.telefono}</span></span>
                            <span className="text-xs text-slate-300 flex items-center gap-1">🪪 {tdoc} <span className="font-medium">{r.numero_documento}</span></span>
                            <span className="text-xs text-slate-300 flex items-center gap-1 max-w-[220px] truncate">✉️ {r.correo}</span>
                          </div>

                          {/* Fila 3: datos personales */}
                          <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2">
                            {r.edad && <span className="text-xs text-slate-400">🎂 <span className="text-slate-200">{r.edad} años</span></span>}
                            {sexo   && <span className="text-xs text-slate-400">⚧ <span className="text-slate-200">{sexo}</span></span>}
                            {ecivil && <span className="text-xs text-slate-400">💍 <span className="text-slate-200">{ecivil}</span></span>}
                            {r.barrio && <span className="text-xs text-slate-400">📍 <span className="text-slate-200">{r.barrio}</span></span>}
                          </div>

                          {/* Fila 4: CDP, RED, invitador + botones a la derecha */}
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            {cdp && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg"
                                style={{ backgroundColor: "#1e3a5f", color: "#60a5fa", border: "1px solid #2563eb55" }}>
                                🏠 {cdp}
                              </span>
                            )}
                            {red && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg"
                                style={{ backgroundColor: "#3b1f5e", color: "#c084fc", border: "1px solid #7c3aed55" }}>
                                🌐 {red}
                              </span>
                            )}
                            {r.nombre_invitador && (
                              <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg"
                                style={{ backgroundColor: "#1c3a2e", color: "#6ee7b7", border: "1px solid #16a34a44" }}>
                                👤 {r.nombre_invitador}
                              </span>
                            )}
                            {/* Botones al final de la fila */}
                            <div className="ml-auto flex gap-1.5 flex-shrink-0">
                              <button onClick={() => openInvitationViewer(r)} title="Ver Pase Oficial / Invitación PDF"
                                className="w-8 h-8 rounded-lg flex items-center justify-center bg-teal-600 hover:bg-teal-500 text-white shadow transition-colors">
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {Boolean(eventsList.data?.find((e) => e.id === r.event_id)?.es_de_pago) && (
                                <button onClick={() => openPaymentModal(r)} title="Registrar / Editar Pago"
                                  className="h-8 px-2.5 rounded-lg flex items-center gap-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow transition-colors">
                                  💰 Pago
                                </button>
                              )}
                              <button onClick={() => openEdit(r)} title="Editar"
                                className="w-8 h-8 rounded-lg flex items-center justify-center bg-blue-600 hover:bg-blue-500 text-white shadow transition-colors">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => checkInManual(r)} title={r.asistio ? "Revertir asistencia" : "Marcar asistencia"}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center text-white shadow transition-colors
                                  ${r.asistio ? "bg-green-600 hover:bg-green-500" : "bg-slate-600 hover:bg-green-600"}`}>
                                {r.asistio ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                              </button>
                              <button onClick={() => resendEmail(r)} title="Reenviar correo"
                                className="w-8 h-8 rounded-lg flex items-center justify-center bg-amber-600 hover:bg-amber-500 text-white shadow transition-colors">
                                <Mail className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => sendWhatsApp(r)} title="Reenviar WhatsApp"
                                className="w-8 h-8 rounded-lg flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 text-white shadow transition-colors">
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <button title="Eliminar"
                                    className="w-8 h-8 rounded-lg flex items-center justify-center bg-red-700 hover:bg-red-600 text-white shadow transition-colors">
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>¿Eliminar registro?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Se eliminará el registro de <strong>{r.nombres} {r.apellidos}</strong>. No se puede deshacer.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction onClick={() => deleteOne(r.id)} className="bg-destructive text-white hover:bg-destructive/90">
                                      Eliminar
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {!data.length && (
                <div className="text-center text-slate-400 py-16 rounded-2xl border border-slate-700 bg-slate-800/30">
                  <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No hay registros aún</p>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "dashboard" && (
          <div className="animate-fade-in pb-8">
            <DashboardStats />
          </div>
        )}
        {tab === "catalogos" && <CatalogManager />}
        {tab === "casas_de_paz" && <div className="animate-fade-in pb-8"><CasaDePazRequestsManager /></div>}
        {tab === "usuarios" && <div className="animate-fade-in pb-8"><UserManager /></div>}
        {tab === "whatsapp" && <div className="animate-fade-in pb-8"><WhatsAppManager /></div>}
        {tab === "contactos" && (
          <div className="animate-fade-in pb-8">
            <WhatsAppContacts
              onOpenChatWithContact={(c) => {
                setSelectedChatContact(c);
                setTab("chat");
              }}
              onSendContactsToCrm={(list) => {
                setCrmContacts(
                  list.map((s, i) => ({
                    id: `contact-${s.id}-${i}`,
                    nombre: s.nombre,
                    telefono: s.telefono,
                    telefonoRaw: s.telefono,
                    extra: { correo: s.correo || "", categoria: s.categoria || "" },
                    status: "pending",
                  }))
                );
                setTab("crm");
              }}
            />
          </div>
        )}
        {tab === "crm" && <div className="animate-fade-in pb-8"><WhatsAppCrm initialContacts={crmContacts} /></div>}
        {tab === "chat" && <div className="animate-fade-in pb-8"><WhatsAppChat selectedContact={selectedChatContact} /></div>}
        {tab === "chatbot" && <div className="animate-fade-in pb-8"><ChatbotManager /></div>}
        {tab === "auditorio" && <div className="animate-fade-in pb-8"><AuditorioManager /></div>}
        </main>
      </div>

      {/* Modal de edición (Amplio y cómodo) */}
      <Dialog open={!!editReg} onOpenChange={(o) => !o && setEditReg(null)}>
        <DialogContent className="max-w-3xl w-[95vw] bg-white border border-slate-200 text-slate-900 max-h-[92vh] overflow-y-auto rounded-3xl p-6 sm:p-8 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl sm:text-2xl font-black font-heading text-slate-900 flex items-center gap-2">
              <Pencil className="w-5 h-5 text-teal-600" />
              Editar Registro — {editReg?.nombres} {editReg?.apellidos}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-3">

            {/* Texto simples */}
            {[
              { field: "nombres",           label: "Nombres",          span: false },
              { field: "apellidos",         label: "Apellidos",        span: false },
              { field: "telefono",          label: "Teléfono / WhatsApp", span: false },
              { field: "fecha_nacimiento",  label: "Fecha Nacimiento", span: false },
              { field: "numero_documento",  label: "N° Documento",     span: false },
              { field: "barrio",            label: "Barrio",           span: false },
              { field: "correo",            label: "Correo Electrónico", span: true  },
              { field: "direccion",         label: "Dirección Residencia", span: true  },
              { field: "nombre_invitador",  label: "Invitado Por (Persona que lo invitó)", span: true },
            ].map(({ field, label, span }) => (
              <div key={field} className={span ? "sm:col-span-2" : ""}>
                <Label className="text-sm font-bold text-slate-900 mb-1.5 block">{label}</Label>
                <Input
                  value={editForm[field] || ""}
                  onChange={(e) => setEditForm({ ...editForm, [field]: e.target.value })}
                  className="h-11 text-sm font-semibold border-slate-300 rounded-xl bg-white text-slate-900"
                />
              </div>
            ))}

            {/* Selects de catálogos */}
            <div>
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Tipo Documento</Label>
              <select value={editForm.tipo_documento_id || ""} onChange={(e) => setEditForm({ ...editForm, tipo_documento_id: e.target.value })}
                className="w-full h-11 text-sm font-semibold rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">— Seleccionar —</option>
                {tiposDocs.data?.map((t: any) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Estado Civil</Label>
              <select value={editForm.estado_civil_id || ""} onChange={(e) => setEditForm({ ...editForm, estado_civil_id: e.target.value })}
                className="w-full h-11 text-sm font-semibold rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">— Seleccionar —</option>
                {estadosCiviles.data?.map((t: any) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Sexo</Label>
              <select value={editForm.sexo_id || ""} onChange={(e) => setEditForm({ ...editForm, sexo_id: e.target.value })}
                className="w-full h-11 text-sm font-semibold rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">— Seleccionar —</option>
                {sexos.data?.map((t: any) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">RED</Label>
              <select value={editForm.red_id || ""} onChange={(e) => setEditForm({ ...editForm, red_id: e.target.value })}
                className="w-full h-11 text-sm font-semibold rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">— Seleccionar —</option>
                {reds.data?.map((t: any) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Casa de Paz (CDP)</Label>
              <select value={editForm.cdp_id || ""} onChange={(e) => setEditForm({ ...editForm, cdp_id: e.target.value })}
                className="w-full h-11 text-sm font-semibold rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">— Seleccionar —</option>
                {cdps.data?.map((t: any) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <Button variant="outline" onClick={() => setEditReg(null)} className="border-slate-300 text-slate-700 font-bold px-6 py-2.5 text-sm rounded-xl">
              Cancelar
            </Button>
            <Button onClick={saveEdit} disabled={saving} className="bg-teal-700 hover:bg-teal-800 text-white font-extrabold px-8 py-2.5 text-sm sm:text-base rounded-xl shadow-md">
              {saving ? "Guardando..." : "Guardar Cambios"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Registro y Control de Pagos */}
      <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
        <DialogContent className="max-w-lg w-[95vw] bg-white border border-slate-200 text-slate-900 rounded-3xl p-6 sm:p-8 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl sm:text-2xl font-black font-heading text-slate-900 flex items-center gap-2">
              💰 Control de Pago — {paymentReg?.nombres} {paymentReg?.apellidos}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {/* Estado de Pago */}
            <div>
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Estado Financiero de Inscripción</Label>
              <select
                value={paymentState}
                onChange={(e) => {
                  const newState = e.target.value;
                  setPaymentState(newState);
                  const evtPrice = (eventsList.data?.find((ev: any) => ev.id === paymentReg?.event_id) as any)?.precio || 0;
                  if (newState === "Pagado Completo" && evtPrice > 0) {
                    setMontoPagado(evtPrice);
                    setMontoPendiente(0);
                  } else if (newState === "Becado") {
                    setMontoPagado(0);
                    setMontoPendiente(0);
                  } else if (newState === "Pendiente") {
                    setMontoPagado(0);
                    setMontoPendiente(evtPrice);
                  }
                }}
                className="w-full h-11 text-sm font-bold rounded-xl border border-amber-300 bg-amber-50/50 px-3 text-slate-900"
              >
                <option value="Pendiente">🔴 Pendiente (Sin Pago)</option>
                <option value="Abonado">🟡 Abonado (Pago Parcial)</option>
                <option value="Pagado Completo">🟢 Pagado Completo (100%)</option>
                <option value="Becado">🎓 Becado / Exento de Pago</option>
              </select>
            </div>

            {/* Monto Abonado / Pagado */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Monto Abonado ($ COP)</Label>
                <Input
                  type="number"
                  value={montoPagado}
                  onChange={(e) => {
                    const paid = Number(e.target.value);
                    setMontoPagado(paid);
                    const evtPrice = (eventsList.data?.find((ev: any) => ev.id === paymentReg?.event_id) as any)?.precio || 0;
                    setMontoPendiente(Math.max(0, evtPrice - paid));
                  }}
                  className="h-11 text-sm font-bold border-slate-300 rounded-xl bg-white text-slate-900"
                />
              </div>

              <div>
                <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Saldo Pendiente ($ COP)</Label>
                <Input
                  type="number"
                  value={montoPendiente}
                  onChange={(e) => setMontoPendiente(Number(e.target.value))}
                  className="h-11 text-sm font-bold border-slate-300 rounded-xl bg-slate-50 text-slate-900"
                />
              </div>
            </div>

            {/* Observaciones / Notas de Pago */}
            <div>
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">Notas de Pago / Transferencia</Label>
              <Input
                placeholder="Ej. Transferencia Nequi #98421, Pago en efectivo presencial..."
                value={notasPago}
                onChange={(e) => setNotasPago(e.target.value)}
                className="h-11 text-sm font-semibold border-slate-300 rounded-xl bg-white text-slate-900"
              />
            </div>

            {/* URL o Enlace del Comprobante */}
            <div>
              <Label className="text-sm font-bold text-slate-900 mb-1.5 block">URL o Link del Comprobante / Recibo</Label>
              <Input
                placeholder="https://... URL de la imagen del comprobante"
                value={comprobanteUrl}
                onChange={(e) => setComprobanteUrl(e.target.value)}
                className="h-11 text-sm font-semibold border-slate-300 rounded-xl bg-white text-slate-900"
              />
              {comprobanteUrl && (
                <a
                  href={comprobanteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-bold text-teal-700 underline mt-1.5 inline-block"
                >
                  🔗 Ver Comprobante de Pago Cargado
                </a>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <Button variant="outline" onClick={() => setIsPaymentModalOpen(false)} className="border-slate-300 text-slate-700 font-bold px-6 py-2.5 text-sm rounded-xl">
              Cancelar
            </Button>
            <Button onClick={handleSavePayment} disabled={savingPayment} className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-8 py-2.5 text-sm sm:text-base rounded-xl shadow-md">
              {savingPayment ? "Guardando..." : "Guardar Estado de Pago"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── MODAL VISOR DE INVITACIÓN / PASE OFICIAL ── */}
      <Dialog open={isViewerOpen} onOpenChange={setIsViewerOpen}>
        <DialogContent className="max-w-2xl bg-white border-slate-200 text-slate-900 rounded-2xl shadow-2xl p-6">
          <DialogHeader className="border-b border-slate-200 pb-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-teal-100 flex items-center justify-center text-teal-800">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-bold text-slate-900">
                    Pase de Entrada Oficial
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    {viewerReg ? `${viewerReg.nombres || ""} ${viewerReg.apellidos || ""}` : ""} · Doc: {viewerReg?.numero_documento || "N/A"}
                  </DialogDescription>
                </div>
              </div>
              {viewerReg?.event_id && (
                <span className="bg-amber-100 text-amber-900 font-extrabold text-xs px-3 py-1 rounded-full border border-amber-300">
                  {eventsList.data?.find((e) => e.id === viewerReg.event_id)?.nombre || "Evento General"}
                </span>
              )}
            </div>
          </DialogHeader>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setViewerMode("digital")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                viewerMode === "digital"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              🎟️ Boleta Digital (Color RED)
            </button>
            <button
              type="button"
              onClick={() => setViewerMode("pdf")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                viewerMode === "pdf"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              📄 PDF Oficial
            </button>
          </div>

          <div className="py-3 max-h-[65vh] overflow-y-auto">
            {viewerMode === "digital" && viewerReg ? (
              (() => {
                const evtObj = eventsList.data?.find((e) => e.id === viewerReg.event_id);
                const redObj = (viewerReg as any).catalog_red;
                const cdpObj = (viewerReg as any).catalog_cdp;
                return (
                  <div className="bg-slate-100 p-4 sm:p-6 rounded-2xl">
                    <DigitalTicketCard
                      ticket={{
                        registrationId: viewerReg.id,
                        nombres: viewerReg.nombres,
                        apellidos: viewerReg.apellidos,
                        qrCode: viewerReg.qr_code || viewerReg.id,
                        asistio: viewerReg.asistio,
                        pdfUrl: viewerReg.pdf_url,
                        estadoPago: viewerReg.estado_pago,
                        eventName: evtObj?.nombre || (viewerReg as any).events?.nombre || "Evento CMG",
                        eventFecha: evtObj?.fecha_evento || null,
                        eventLugar: evtObj?.lugar_evento || null,
                        eventBannerUrl: evtObj?.banner_url || evtObj?.logo_url || null,
                        eventColor: evtObj?.color_primario || null,
                        esDePago: evtObj?.es_de_pago || false,
                        redNombre: redObj?.nombre || null,
                        redColor: redObj?.color || null,
                        redOrden: redObj?.orden ?? null,
                        cdpNombre: cdpObj?.nombre || null,
                      }}
                      generatingPdf={generatingSinglePdf}
                      onGeneratePdf={() => handleRegenerateSinglePdf(viewerReg.id)}
                      showShareLinkButton={false}
                      compact
                    />
                  </div>
                );
              })()
            ) : viewerReg?.pdf_url ? (
              <div className="relative rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shadow-inner flex flex-col items-center justify-center">
                <iframe
                  key={viewerReg.pdf_url}
                  src={`${viewerReg.pdf_url}#toolbar=0&navpanes=0`}
                  title="Pase PDF"
                  className="w-full h-[480px] rounded-xl bg-white"
                />
              </div>
            ) : (
              <div className="py-12 px-4 text-center rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center">
                <AlertTriangle className="w-10 h-10 text-amber-500 mb-3" />
                <p className="font-bold text-slate-800 text-base mb-1">El pase PDF aún no ha sido generado</p>
                <p className="text-xs text-slate-500 mb-4">Haz clic abajo para generar el pase oficial inmediatamente.</p>
                <Button
                  onClick={() => viewerReg && handleRegenerateSinglePdf(viewerReg.id)}
                  disabled={generatingSinglePdf}
                  className="bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl"
                >
                  <RefreshCw className={`w-4 h-4 mr-2 ${generatingSinglePdf ? "animate-spin" : ""}`} />
                  {generatingSinglePdf ? "Generando pase..." : "Generar Pase Ahora"}
                </Button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2 pt-3 border-t border-slate-200">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!viewerReg) return;
                  const link = `${window.location.origin}/descargar/${viewerReg.id}`;
                  navigator.clipboard.writeText(link);
                  setCopiedLink(true);
                  toast.success("Enlace copiado al portapapeles");
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="text-xs font-semibold rounded-xl border-slate-300"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 mr-1 text-green-600" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                {copiedLink ? "Copiado" : "Copiar Enlace"}
              </Button>

              {viewerReg?.pdf_url && (
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="text-xs font-semibold rounded-xl border-slate-300 text-teal-800 hover:text-teal-900"
                >
                  <a href={viewerReg.pdf_url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-3.5 h-3.5 mr-1" />
                    Abrir PDF
                  </a>
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => viewerReg && handleRegenerateSinglePdf(viewerReg.id)}
                disabled={generatingSinglePdf}
                className="text-xs font-semibold rounded-xl border-slate-300 text-slate-700"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${generatingSinglePdf ? "animate-spin" : ""}`} />
                {generatingSinglePdf ? "Regenerando..." : "Regenerar Pase"}
              </Button>
              <Button
                size="sm"
                onClick={() => viewerReg && sendWhatsApp(viewerReg)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm"
              >
                <MessageCircle className="w-3.5 h-3.5 mr-1" />
                Enviar WhatsApp
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── MODAL DE PROGRESO DE REGENERACIÓN EN TIEMPO REAL ── */}
      <Dialog open={isRegenerateModalOpen} onOpenChange={(open) => {
        if (!regenerating) setIsRegenerateModalOpen(open);
      }}>
        <DialogContent className="max-w-lg bg-white border-slate-200 text-slate-900 rounded-2xl shadow-2xl p-6">
          <DialogHeader className="border-b border-slate-200 pb-3">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${regenProgress.isComplete ? "bg-emerald-100 text-emerald-700" : "bg-teal-100 text-teal-800"}`}>
                {regenProgress.isComplete ? <CheckCircle2 className="w-6 h-6" /> : <RefreshCw className={`w-5 h-5 ${regenerating ? "animate-spin" : ""}`} />}
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-slate-900">
                  {regenProgress.isComplete ? "Pases Regenerados Exitosamente" : "Regenerando Pases Oficiales"}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  {regenProgress.isComplete
                    ? "Se han actualizado todos los pases con la fecha, hora y configuración actual."
                    : "Actualizando archivos PDF con los datos y diseño corregidos..."}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="py-4 space-y-4">
            {/* Barra de progreso */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
                <span>Progreso ({regenProgress.current} de {regenProgress.total})</span>
                <span>{regenProgress.total > 0 ? Math.round((regenProgress.current / regenProgress.total) * 100) : 0}%</span>
              </div>
              <div className="w-full bg-slate-200 h-3.5 rounded-full overflow-hidden p-0.5 border border-slate-300">
                <div
                  className="bg-gradient-to-r from-teal-600 to-emerald-500 h-full rounded-full transition-all duration-300 shadow-sm"
                  style={{ width: `${regenProgress.total > 0 ? Math.min(100, Math.round((regenProgress.current / regenProgress.total) * 100)) : 0}%` }}
                />
              </div>
            </div>

            {/* Asistente actual siendo modificado */}
            {!regenProgress.isComplete && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs animate-fade-in">
                <div className="flex items-center gap-2 text-teal-800 font-bold">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Modificando pase de:</span>
                </div>
                <p className="font-extrabold text-sm text-slate-900 pl-5">
                  {regenProgress.currentPerson || "Preparando lote..."}
                </p>
                <p className="text-slate-500 pl-5 text-[11px]">
                  Evento: <span className="font-semibold text-slate-700">{regenProgress.currentEvent}</span>
                </p>
              </div>
            )}

            {/* Estadísticas de estado */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                <p className="text-xs font-bold text-emerald-800">✅ Exitosos</p>
                <p className="text-xl font-extrabold text-emerald-900">{regenProgress.success}</p>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-center">
                <p className="text-xs font-bold text-rose-800">❌ Fallidos / Omitidos</p>
                <p className="text-xl font-extrabold text-rose-900">{regenProgress.failed}</p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            {regenerating ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  abortRegenRef.current = true;
                }}
                className="font-bold text-xs rounded-xl"
              >
                Pausar / Cancelar
              </Button>
            ) : (
              <Button
                onClick={() => setIsRegenerateModalOpen(false)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-6 rounded-xl"
              >
                Cerrar
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL MANTENIMIENTO, RESETEO & MIGRACIÓN (6 PESTAÑAS) */}
      <MantenimientoMigracionModal
        open={modalMantenimiento}
        onOpenChange={setModalMantenimiento}
        adminNombre={currentUserObj?.nombre || "SUPER ADMIN"}
        onDatosActualizados={() => {
          queryClient.invalidateQueries();
        }}
      />

      {/* MODAL ASISTENTE DE RESTAURACIÓN & SETUP (4 PASOS) */}
      <AsistenteRestauracionModal
        open={modalAsistente}
        onOpenChange={setModalAsistente}
      />

      {/* MODAL DE SEGURIDAD: AUTORIZACIÓN POR CONTRASEÑA O PIN */}
      <PinAdminModal
        open={modalPinOpen}
        onOpenChange={setModalPinOpen}
        motivo={pinMotivo}
        onAutorizado={() => {
          if (pinAccionPendiente) {
            const fn = pinAccionPendiente;
            setPinAccionPendiente(null);
            fn();
          }
        }}
      />
    </div>
  );
};

export default AdminDashboard;
