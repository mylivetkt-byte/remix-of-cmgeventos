import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Plus,
  Pencil,
  Trash2,
  FileText,
  Heart,
  User,
  Home,
  Network,
  MapPin,
  ListFilter,
  FileSpreadsheet,
  Upload,
  Download,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  CatalogTable,
  CatalogItem,
  CatalogImportPreview,
  parseCatalogExcelFile,
  downloadCatalogExcel,
  normalizeCatalogKey,
  RED_COLOR_PALETTE,
  getDefaultRedColorByIndex,
  normalizeHexColor,
} from "@/lib/catalog-excel";

const CATALOGS: { table: CatalogTable; label: string; icon: React.ReactNode }[] = [
  { table: "catalog_tipo_documento", label: "Tipo de Documento", icon: <FileText className="w-3.5 h-3.5" /> },
  { table: "catalog_estado_civil", label: "Estado Civil", icon: <Heart className="w-3.5 h-3.5" /> },
  { table: "catalog_sexo", label: "Sexo", icon: <User className="w-3.5 h-3.5" /> },
  { table: "catalog_cdp", label: "Casa de Paz (CDP)", icon: <Home className="w-3.5 h-3.5" /> },
  { table: "catalog_red", label: "RED Ministerial", icon: <Network className="w-3.5 h-3.5" /> },
  { table: "catalog_barrio", label: "Barrio", icon: <MapPin className="w-3.5 h-3.5" /> },
];

export function CatalogManager() {
  const [selected, setSelected] = useState<CatalogTable>("catalog_tipo_documento");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [formName, setFormName] = useState("");
  const [formOrden, setFormOrden] = useState(0);
  const [formActivo, setFormActivo] = useState(true);
  const [formRedId, setFormRedId] = useState<string>("");
  const [formColor, setFormColor] = useState<string>("#2563EB");

  // Estados de importación Excel
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importPreview, setImportPreview] = useState<CatalogImportPreview | null>(null);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [autoCreateMissingReds, setAutoCreateMissingReds] = useState(true);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: [selected, "admin"],
    queryFn: async () => {
      const { data, error } = await supabase.from(selected).select("*").order("orden");
      if (error) throw error;
      return data as CatalogItem[];
    },
  });

  const redQuery = useQuery({
    queryKey: ["catalog_red", "admin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("catalog_red").select("*").order("orden");
      if (error) throw error;
      return data as CatalogItem[];
    },
  });

  const isMissingColumnError = (err: any, columnName: string) =>
    Boolean(err?.message && err.message.includes(columnName) && (err.message.includes("schema cache") || err.message.includes("column")));

  const upsert = useMutation({
    mutationFn: async () => {
      const basePayload: any = { nombre: formName, orden: formOrden, activo: formActivo };
      const payload: any = { ...basePayload };
      if (selected === "catalog_cdp") {
        payload.red_id = formRedId || null;
      } else if (selected === "catalog_red") {
        payload.color = normalizeHexColor(formColor) || "#2563EB";
      }

      if (editing) {
        const { error } = await supabase.from(selected).update(payload).eq("id", editing.id);
        if (error && selected === "catalog_cdp" && isMissingColumnError(error, "red_id")) {
          const retry = await supabase.from(selected).update(basePayload).eq("id", editing.id);
          if (retry.error) throw retry.error;
          toast.warning("Guardado sin RED asociada: ejecuta el SQL para agregar la columna red_id en catalog_cdp.");
          return;
        }
        if (error && selected === "catalog_red" && isMissingColumnError(error, "color")) {
          const retry = await supabase.from(selected).update(basePayload).eq("id", editing.id);
          if (retry.error) throw retry.error;
          toast.warning("Guardado sin color: ejecuta el SQL 20261229_catalog_red_color.sql para guardar colores en RED.");
          return;
        }
        if (error) throw error;
      } else {
        const { error } = await supabase.from(selected).insert(payload);
        if (error && selected === "catalog_cdp" && isMissingColumnError(error, "red_id")) {
          const retry = await supabase.from(selected).insert(basePayload);
          if (retry.error) throw retry.error;
          toast.warning("Guardado sin RED asociada: ejecuta el SQL para agregar la columna red_id en catalog_cdp.");
          return;
        }
        if (error && selected === "catalog_red" && isMissingColumnError(error, "color")) {
          const retry = await supabase.from(selected).insert(basePayload);
          if (retry.error) throw retry.error;
          toast.warning("Guardado sin color: ejecuta el SQL 20261229_catalog_red_color.sql para guardar colores en RED.");
          return;
        }
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Actualizado correctamente" : "Creado correctamente");
      queryClient.invalidateQueries({ queryKey: [selected, "admin"] });
      queryClient.invalidateQueries({ queryKey: [selected] });
      if (selected === "catalog_cdp") {
        queryClient.invalidateQueries({ queryKey: ["catalog_cdp_with_red"] });
      }
      setDialogOpen(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(selected).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Eliminado correctamente");
      queryClient.invalidateQueries({ queryKey: [selected, "admin"] });
      queryClient.invalidateQueries({ queryKey: [selected] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const openNew = () => {
    setEditing(null);
    setFormName("");
    setFormOrden((query.data?.length || 0) + 1);
    setFormActivo(true);
    setFormRedId("");
    setFormColor(getDefaultRedColorByIndex(query.data?.length || 0));
    setDialogOpen(true);
  };

  const openEdit = (item: CatalogItem) => {
    setEditing(item);
    setFormName(item.nombre);
    setFormOrden(item.orden);
    setFormActivo(item.activo);
    setFormRedId(item.red_id || "");
    setFormColor(normalizeHexColor(item.color) || getDefaultRedColorByIndex(Math.max(0, (item.orden || 1) - 1)));
    setDialogOpen(true);
  };

  const activeCatalogObj = CATALOGS.find((c) => c.table === selected);

  const resetImportModal = () => {
    setImportFileName("");
    setImportPreview(null);
    setUpdateExisting(false);
    setAutoCreateMissingReds(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const preview = await parseCatalogExcelFile(
        file,
        selected,
        query.data || [],
        redQuery.data || []
      );
      setImportFileName(file.name);
      setImportPreview(preview);
    } catch (err: any) {
      toast.error(err?.message || "No se pudo leer el archivo Excel");
      resetImportModal();
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;

    const toInsertRows = importPreview.rows.filter((r) => r.status === "new");
    const toUpdateRows = updateExisting ? importPreview.rows.filter((r) => r.status === "existing") : [];

    if (toInsertRows.length === 0 && toUpdateRows.length === 0) {
      toast.info("No hay registros nuevos para importar");
      return;
    }

    setImporting(true);
    try {
      // Construir mapa actualizado de REDs (y crear las faltantes si aplica)
      const redMap = new Map<string, string>();
      for (const r of redQuery.data || []) {
        redMap.set(normalizeCatalogKey(r.nombre), r.id);
      }

      let createdRedsCount = 0;
      if (selected === "catalog_cdp" && autoCreateMissingReds && importPreview.missingReds.length > 0) {
        const existingRedCount = redQuery.data?.length || 0;
        let nextRedOrder = (redQuery.data?.reduce((m, r) => Math.max(m, Number(r.orden || 0)), 0) || 0) + 1;
        const redPayloads = importPreview.missingReds.map((nombre, idx) => ({
          nombre,
          orden: nextRedOrder++,
          activo: true,
          color: getDefaultRedColorByIndex(existingRedCount + idx),
        }));
        let { data: createdReds, error: redErr } = await supabase
          .from("catalog_red")
          .insert(redPayloads)
          .select();
        if (redErr && isMissingColumnError(redErr, "color")) {
          const legacyRedPayloads = redPayloads.map(({ color: _c, ...rest }) => rest);
          const retryReds = await supabase.from("catalog_red").insert(legacyRedPayloads).select();
          createdReds = retryReds.data;
          redErr = retryReds.error;
        }
        if (redErr) throw redErr;
        for (const cr of (createdReds || []) as CatalogItem[]) {
          redMap.set(normalizeCatalogKey(cr.nombre), cr.id);
          createdRedsCount++;
        }
      }

      let skippedRedAssociation = false;
      let skippedRedColor = false;

      if (toInsertRows.length > 0) {
        const insertPayloads = toInsertRows.map((r) => {
          const item: Record<string, any> = {
            nombre: r.nombre,
            orden: r.orden,
            activo: r.activo,
          };
          if (selected === "catalog_cdp") {
            const resolvedRedId = r.redNombre
              ? redMap.get(normalizeCatalogKey(r.redNombre)) ?? r.matchedRedId ?? null
              : null;
            item.red_id = resolvedRedId;
          } else if (selected === "catalog_red" && r.color) {
            item.color = r.color;
          }
          return item;
        });

        const { error: insertErr } = await supabase.from(selected).insert(insertPayloads as any);
        if (insertErr && selected === "catalog_cdp" && isMissingColumnError(insertErr, "red_id")) {
          skippedRedAssociation = true;
          const legacyPayloads = insertPayloads.map(({ red_id: _r, ...rest }) => rest);
          const { error: retryErr } = await supabase.from(selected).insert(legacyPayloads as any);
          if (retryErr) throw retryErr;
        } else if (insertErr && selected === "catalog_red" && isMissingColumnError(insertErr, "color")) {
          skippedRedColor = true;
          const legacyPayloads = insertPayloads.map(({ color: _c, ...rest }) => rest);
          const { error: retryErr } = await supabase.from(selected).insert(legacyPayloads as any);
          if (retryErr) throw retryErr;
        } else if (insertErr) {
          throw insertErr;
        }
      }

      let updatedCount = 0;
      for (const r of toUpdateRows) {
        if (!r.existingId) continue;
        const baseUpdate: Record<string, any> = {
          nombre: r.nombre,
          orden: r.orden,
          activo: r.activo,
        };
        const updatePayload: Record<string, any> = { ...baseUpdate };
        if (selected === "catalog_cdp" && r.redNombre && !skippedRedAssociation) {
          const resolvedRedId = redMap.get(normalizeCatalogKey(r.redNombre)) ?? r.matchedRedId ?? null;
          if (resolvedRedId) updatePayload.red_id = resolvedRedId;
        } else if (selected === "catalog_red" && r.color && !skippedRedColor) {
          updatePayload.color = r.color;
        }
        const { error: updErr } = await supabase
          .from(selected)
          .update(updatePayload)
          .eq("id", r.existingId);
        if (updErr && selected === "catalog_cdp" && isMissingColumnError(updErr, "red_id")) {
          skippedRedAssociation = true;
          const { error: retryUpdErr } = await supabase
            .from(selected)
            .update(baseUpdate)
            .eq("id", r.existingId);
          if (retryUpdErr) throw retryUpdErr;
        } else if (updErr && selected === "catalog_red" && isMissingColumnError(updErr, "color")) {
          skippedRedColor = true;
          const { error: retryUpdErr } = await supabase
            .from(selected)
            .update(baseUpdate)
            .eq("id", r.existingId);
          if (retryUpdErr) throw retryUpdErr;
        } else if (updErr) {
          throw updErr;
        }
        updatedCount++;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [selected, "admin"] }),
        queryClient.invalidateQueries({ queryKey: [selected] }),
        queryClient.invalidateQueries({ queryKey: ["catalog_cdp_with_red"] }),
        queryClient.invalidateQueries({ queryKey: ["catalog_red", "admin"] }),
        queryClient.invalidateQueries({ queryKey: ["catalog_red"] }),
      ]);

      const parts = [];
      if (toInsertRows.length > 0) parts.push(`${toInsertRows.length} creados`);
      if (updatedCount > 0) parts.push(`${updatedCount} actualizados`);
      if (createdRedsCount > 0) parts.push(`${createdRedsCount} REDs creadas`);
      toast.success(`Importación completada: ${parts.join(", ")}`);
      if (skippedRedAssociation) {
        toast.warning("Falta la columna red_id en catalog_cdp: se crearon los CDPs y las REDs, pero ejecuta la migración SQL para vincular cada CDP con su RED.");
      }
      if (skippedRedColor) {
        toast.warning("Falta la columna color en catalog_red: ejecuta 20261229_catalog_red_color.sql para guardar colores.");
      }

      setImportOpen(false);
      resetImportModal();
    } catch (err: any) {
      toast.error("Error al importar Excel: " + (err?.message || "Verifica el archivo"));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-slate-900 font-sans pb-8">
      {/* Selector de Catálogo estilo Menú Nav Sub-pestañas Limpias (iglesiacmg.lovable.app) */}
      <div className="bg-white border border-slate-200 p-2 rounded-2xl shadow-xs flex gap-2 flex-wrap">
        {CATALOGS.map((c) => {
          const isSelected = selected === c.table;
          return (
            <button
              key={c.table}
              onClick={() => {
                setSelected(c.table);
                resetImportModal();
              }}
              className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 ${
                isSelected
                  ? "bg-teal-100/90 text-teal-950 shadow-xs border border-teal-200/80 font-extrabold"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-semibold"
              }`}
            >
              {c.icon}
              <span>{c.label}</span>
            </button>
          );
        })}
      </div>

      {/* Cabecera y Botones Nuevo / Excel */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <ListFilter className="w-6 h-6 text-teal-700" />
          <h2 className="font-heading font-black text-xl text-slate-900">
            {activeCatalogObj?.label}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              downloadCatalogExcel(selected, activeCatalogObj?.label || "Catalogo", query.data || [], redQuery.data || [], "template")
            }
            className="border-slate-300 text-slate-700 hover:bg-slate-100 font-bold rounded-xl text-xs sm:text-sm"
          >
            <Download className="w-4 h-4 mr-1.5 text-teal-700" /> Plantilla Excel
          </Button>
          {(query.data?.length || 0) > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCatalogExcel(selected, activeCatalogObj?.label || "Catalogo", query.data || [], redQuery.data || [], "export")
              }
              className="border-slate-300 text-slate-700 hover:bg-slate-100 font-bold rounded-xl text-xs sm:text-sm"
            >
              <FileSpreadsheet className="w-4 h-4 mr-1.5 text-emerald-700" /> Exportar Excel
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              resetImportModal();
              setImportOpen(true);
            }}
            className="border-teal-400 bg-teal-50 text-teal-900 hover:bg-teal-100 font-extrabold rounded-xl text-xs sm:text-sm"
          >
            <Upload className="w-4 h-4 mr-1.5 text-teal-700" /> Importar Excel
          </Button>
          <Button size="sm" onClick={openNew} className="bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl shadow-xs px-4 py-2 text-sm">
            <Plus className="w-4 h-4 mr-1.5 text-teal-200" /> Agregar Registro
          </Button>
        </div>
      </div>

      {/* Tabla con Estilo Blanco Pulcro y Gris Claro (Legibilidad 14px) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <Table>
          <TableHeader className="bg-slate-50 text-slate-700 border-b border-slate-200">
            <TableRow className="border-slate-200 hover:bg-slate-50">
              <TableHead className="text-slate-800 font-extrabold text-sm py-3.5">Nombre</TableHead>
              {selected === "catalog_cdp" && <TableHead className="text-teal-800 font-extrabold text-sm py-3.5">RED Asociada</TableHead>}
              {selected === "catalog_red" && <TableHead className="text-teal-800 font-extrabold text-sm py-3.5">Color Boleta</TableHead>}
              <TableHead className="text-slate-800 font-extrabold text-sm py-3.5">Orden</TableHead>
              <TableHead className="text-slate-800 font-extrabold text-sm py-3.5">Estado</TableHead>
              <TableHead className="text-slate-800 font-extrabold text-sm py-3.5 text-right pr-6">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data?.map((item, idx) => (
              <TableRow key={item.id} className="hover:bg-slate-50/70 border-slate-100 transition-colors">
                <TableCell className="font-bold text-slate-900 text-sm py-3">{item.nombre}</TableCell>
                {selected === "catalog_cdp" && (
                  <TableCell className="text-slate-700 font-medium text-sm py-3">
                    {(() => {
                      const matchedRed = redQuery.data?.find((r) => r.id === item.red_id);
                      if (!matchedRed) return "—";
                      const redColor = normalizeHexColor(matchedRed.color);
                      return (
                        <span className="inline-flex items-center gap-2 font-semibold">
                          {redColor && (
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: redColor }}
                            />
                          )}
                          {matchedRed.nombre}
                        </span>
                      );
                    })()}
                  </TableCell>
                )}
                {selected === "catalog_red" && (
                  <TableCell className="py-3">
                    {(() => {
                      const c = normalizeHexColor(item.color) || getDefaultRedColorByIndex(idx);
                      return (
                        <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-bold border border-slate-200 bg-slate-50">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: c }}
                          />
                          <span className="font-mono text-slate-700">{c}</span>
                        </span>
                      );
                    })()}
                  </TableCell>
                )}
                <TableCell className="text-slate-800 font-semibold text-sm py-3">{item.orden}</TableCell>
                <TableCell className="py-3">
                  <Badge className={item.activo ? "bg-teal-600 text-white font-bold text-xs" : "bg-slate-200 text-slate-700 font-bold text-xs"}>
                    {item.activo ? "Activo" : "Inactivo"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right pr-4">
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(item)} className="h-8 w-8 text-emerald-800 hover:bg-emerald-100">
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => remove.mutate(item.id)} className="h-8 w-8 text-red-600 hover:bg-red-50">
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {query.data?.length === 0 && (
              <TableRow>
                <TableCell colSpan={selected === "catalog_cdp" ? 5 : 4} className="text-center py-8 text-xs text-emerald-700 font-medium">
                  No hay registros creados en este catálogo todavía.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Modal de Crear / Editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md bg-white border-emerald-200 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading font-extrabold text-emerald-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-amber-600" />
              {editing ? "Editar Registro" : "Nuevo Registro"} — {activeCatalogObj?.label}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-emerald-950">Nombre *</Label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ej: CÉDULA DE CIUDADANÍA / RED DE JÓVENES"
                className="bg-white border-emerald-300 text-xs font-semibold text-emerald-950"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-emerald-950">Orden de Visualización</Label>
              <Input
                type="number"
                value={formOrden}
                onChange={(e) => setFormOrden(Number(e.target.value))}
                className="bg-white border-emerald-300 text-xs font-semibold text-emerald-950"
              />
            </div>
            <div className="flex items-center justify-between bg-emerald-50 p-3 rounded-xl border border-emerald-200">
              <Label className="text-xs font-semibold text-emerald-950">Estado Activo</Label>
              <Switch checked={formActivo} onCheckedChange={setFormActivo} />
            </div>

            {selected === "catalog_red" && (
              <div className="space-y-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <Label className="text-xs font-bold text-emerald-950">Color de la RED en Boletas</Label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    value={normalizeHexColor(formColor) || "#2563EB"}
                    onChange={(e) => setFormColor(e.target.value.toUpperCase())}
                    className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
                  />
                  <Input
                    value={formColor}
                    onChange={(e) => setFormColor(e.target.value)}
                    placeholder="#2563EB"
                    className="bg-white border-emerald-300 text-xs font-mono font-bold text-emerald-950"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {RED_COLOR_PALETTE.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setFormColor(c.hex)}
                      title={c.name}
                      className={`w-6 h-6 rounded-full border-2 transition-transform ${
                        normalizeHexColor(formColor) === c.hex ? "border-slate-900 scale-110" : "border-white shadow-xs"
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            {selected === "catalog_cdp" && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-emerald-950">RED Ministerial Asociada</Label>
                <Select value={formRedId} onValueChange={setFormRedId}>
                  <SelectTrigger className="bg-white border-emerald-300 text-xs font-semibold text-emerald-950">
                    <SelectValue placeholder="Seleccionar RED" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-emerald-200">
                    {redQuery.data?.filter((r) => r.activo).map((r) => (
                      <SelectItem key={r.id} value={r.id}>{r.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="border-emerald-300 text-emerald-900">
              Cancelar
            </Button>
            <Button onClick={() => upsert.mutate()} disabled={!formName.trim()} className="bg-emerald-800 hover:bg-emerald-900 text-white font-bold">
              {editing ? "Guardar Cambios" : "Crear Registro"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Importación desde Excel */}
      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open);
          if (!open) resetImportModal();
        }}
      >
        <DialogContent className="max-w-3xl sm:w-[95vw] max-h-[90vh] flex flex-col bg-white border-slate-200 rounded-2xl">
          <DialogHeader className="shrink-0">
            <DialogTitle className="font-heading font-extrabold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-teal-700" />
              Importar {activeCatalogObj?.label} desde Excel (.xlsx / .csv)
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs text-slate-700">
              <p className="font-bold text-slate-900">Formato del archivo Excel:</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  Columna obligatoria: <code className="font-mono font-bold text-teal-800">nombre</code> (o una lista simple en la primera columna).
                </li>
                <li>
                  Columnas opcionales: <code className="font-mono font-bold text-teal-800">orden</code> (número) y <code className="font-mono font-bold text-teal-800">activo</code> (<code className="font-mono">SI</code> / <code className="font-mono">NO</code>).
                </li>
                {selected === "catalog_cdp" && (
                  <li>
                    Para <strong>Casa de Paz (CDP)</strong> puedes incluir la columna <code className="font-mono font-bold text-teal-800">red_ministerial</code> con el nombre de la RED asociada.
                  </li>
                )}
                {selected === "catalog_red" && (
                  <li>
                    Para <strong>RED Ministerial</strong> puedes incluir la columna <code className="font-mono font-bold text-teal-800">color</code> en formato hex (ej. <code className="font-mono">#2563EB</code>). Si la omites, se asignará un color distinto automáticamente.
                  </li>
                )}
              </ul>
              <div className="pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadCatalogExcel(selected, activeCatalogObj?.label || "Catalogo", query.data || [], redQuery.data || [], "template")
                  }
                  className="h-8 text-xs font-bold border-teal-300 text-teal-900 bg-white hover:bg-teal-50"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" /> Descargar Plantilla Excel de Ejemplo
                </Button>
              </div>
            </div>

            {/* Selector de archivo */}
            <div className="relative border-2 border-dashed border-teal-300 rounded-2xl p-6 bg-teal-50/40 hover:bg-teal-50/80 transition-colors text-center">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleExcelFileSelect}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
              />
              <Upload className="w-8 h-8 text-teal-700 mx-auto mb-2" />
              <p className="text-sm font-extrabold text-slate-900">
                {importFileName ? `Archivo cargado: ${importFileName}` : "Haz clic o arrastra tu archivo .xlsx, .xls o .csv"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Se mostrará una vista previa antes de guardar en el catálogo
              </p>
            </div>

            {/* Vista Previa */}
            {importPreview && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-teal-700 text-white font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> {importPreview.newCount} nuevos
                  </Badge>
                  {importPreview.existingCount > 0 && (
                    <Badge className="bg-amber-100 text-amber-950 border border-amber-300 font-bold">
                      {importPreview.existingCount} ya existen en este catálogo
                    </Badge>
                  )}
                  {importPreview.duplicateInFileCount > 0 && (
                    <Badge className="bg-slate-200 text-slate-800 font-bold">
                      {importPreview.duplicateInFileCount} repetidos dentro del Excel (omitidos)
                    </Badge>
                  )}
                </div>

                {importPreview.existingCount > 0 && (
                  <div className="flex items-center justify-between bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <div>
                      <Label className="text-xs font-extrabold text-amber-950">
                        Actualizar los {importPreview.existingCount} registros ya existentes
                      </Label>
                      <p className="text-[11px] text-amber-800">
                        Si está desactivado, solo se agregarán los nuevos y se conservarán intactos los existentes.
                      </p>
                    </div>
                    <Switch checked={updateExisting} onCheckedChange={setUpdateExisting} />
                  </div>
                )}

                {selected === "catalog_cdp" && importPreview.missingReds.length > 0 && (
                  <div className="flex items-center justify-between gap-4 bg-teal-50 border border-teal-200 rounded-xl p-3">
                    <div className="space-y-0.5">
                      <Label className="text-xs font-extrabold text-teal-950 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        Crear automáticamente {importPreview.missingReds.length} RED(s) nuevas detectadas
                      </Label>
                      <p className="text-[11px] text-teal-800">
                        {importPreview.missingReds.join(", ")}
                      </p>
                    </div>
                    <Switch checked={autoCreateMissingReds} onCheckedChange={setAutoCreateMissingReds} />
                  </div>
                )}

                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                  <Table className="text-xs">
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead className="font-bold">Fila</TableHead>
                        <TableHead className="font-bold">Nombre</TableHead>
                        {selected === "catalog_cdp" && <TableHead className="font-bold">RED</TableHead>}
                        {selected === "catalog_red" && <TableHead className="font-bold">Color</TableHead>}
                        <TableHead className="font-bold">Orden</TableHead>
                        <TableHead className="font-bold">Estado</TableHead>
                        <TableHead className="font-bold">Acción</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {importPreview.rows.map((r) => (
                        <TableRow key={`${r.rowNumber}-${r.nombre}`}>
                          <TableCell className="text-slate-500 font-mono">{r.rowNumber}</TableCell>
                          <TableCell className="font-bold text-slate-900">{r.nombre}</TableCell>
                          {selected === "catalog_cdp" && (
                            <TableCell className="text-slate-700">{r.redNombre || "—"}</TableCell>
                          )}
                          {selected === "catalog_red" && (
                            <TableCell>
                              <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                                <span
                                  className="w-3 h-3 rounded-full border border-black/15"
                                  style={{ backgroundColor: r.color || "#2563EB" }}
                                />
                                {r.color || "Auto"}
                              </span>
                            </TableCell>
                          )}
                          <TableCell>{r.orden}</TableCell>
                          <TableCell>{r.activo ? "Activo" : "Inactivo"}</TableCell>
                          <TableCell>
                            {r.status === "new" && (
                              <Badge className="bg-teal-600 text-white text-[10px]">Nuevo</Badge>
                            )}
                            {r.status === "existing" && (
                              <Badge className="bg-amber-100 text-amber-900 text-[10px]">
                                {updateExisting ? "Actualizar" : "Omitir (existe)"}
                              </Badge>
                            )}
                            {r.status === "duplicate_in_file" && (
                              <Badge variant="secondary" className="text-[10px]">Repetido en archivo</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="shrink-0 gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setImportOpen(false);
                resetImportModal();
              }}
              className="border-slate-300 text-slate-700"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleConfirmImport}
              disabled={
                importing ||
                !importPreview ||
                (importPreview.newCount === 0 && (!updateExisting || importPreview.existingCount === 0))
              }
              className="bg-teal-700 hover:bg-teal-800 text-white font-bold"
            >
              {importing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
              {importing
                ? "Importando..."
                : `Importar (${
                    (importPreview?.newCount || 0) + (updateExisting ? importPreview?.existingCount || 0 : 0)
                  })`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
