import { parseSpreadsheetFile } from "@/lib/whatsapp-crm";

export type CatalogTable =
  | "catalog_tipo_documento"
  | "catalog_estado_civil"
  | "catalog_sexo"
  | "catalog_cdp"
  | "catalog_red"
  | "catalog_barrio";

export interface CatalogItem {
  id: string;
  nombre: string;
  activo: boolean;
  orden: number;
  red_id?: string | null;
  color?: string | null;
}

export const RED_COLOR_PALETTE: { name: string; hex: string }[] = [
  { name: "Azul Real", hex: "#2563EB" },
  { name: "Magenta", hex: "#DB2777" },
  { name: "Esmeralda", hex: "#059669" },
  { name: "Ámbar", hex: "#D97706" },
  { name: "Violeta", hex: "#7C3AED" },
  { name: "Rojo", hex: "#DC2626" },
  { name: "Turquesa", hex: "#0891B2" },
  { name: "Naranja", hex: "#EA580C" },
  { name: "Índigo", hex: "#4F46E5" },
  { name: "Verde", hex: "#16A34A" },
];

export function getDefaultRedColorByIndex(index: number): string {
  const safe = Math.abs(index) % RED_COLOR_PALETTE.length;
  return RED_COLOR_PALETTE[safe].hex;
}

export function normalizeHexColor(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = String(raw).trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toUpperCase()}`;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    const c = clean.slice(1).split("").map((x) => x + x).join("");
    return `#${c.toUpperCase()}`;
  }
  return null;
}

export interface ParsedCatalogRow {
  rowNumber: number;
  nombre: string;
  orden: number;
  activo: boolean;
  color?: string;
  redNombre?: string;
  matchedRedId?: string | null;
  existingId?: string | null;
  status: "new" | "existing" | "duplicate_in_file";
}

export interface CatalogImportPreview {
  rows: ParsedCatalogRow[];
  newCount: number;
  existingCount: number;
  duplicateInFileCount: number;
  missingReds: string[];
}

export function normalizeCatalogKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeader(value: string): string {
  return normalizeCatalogKey(value).replace(/[_-]+/g, " ");
}

const NAME_HEADERS = [
  "nombre",
  "nombres",
  "name",
  "descripcion",
  "titulo",
  "valor",
  "item",
  "cdp",
  "red",
  "barrio",
  "tipo documento",
  "estado civil",
  "sexo",
];
const ORDER_HEADERS = ["orden", "order", "posicion", "nro", "numero"];
const ACTIVE_HEADERS = ["activo", "active", "estado", "habilitado"];
const RED_HEADERS = ["red ministerial", "red asociada", "nombre red", "red"];
const COLOR_HEADERS = ["color", "hex", "color hex", "color red"];

function findCol(headers: string[], candidates: string[]): number {
  const norm = headers.map(normalizeHeader);
  for (const c of candidates) {
    const idx = norm.indexOf(c);
    if (idx >= 0) return idx;
  }
  for (let i = 0; i < norm.length; i++) {
    if (candidates.some((c) => norm[i].includes(c))) return i;
  }
  return -1;
}

function parseBooleanCell(raw: string | undefined): boolean {
  if (raw === undefined || raw === null || String(raw).trim() === "") return true;
  const norm = normalizeCatalogKey(String(raw));
  if (["no", "false", "0", "inactivo", "inactiva", "n"].includes(norm)) return false;
  return true;
}

function looksLikeHeaderRow(firstRow: string[]): boolean {
  const norm = firstRow.map(normalizeHeader);
  return norm.some(
    (cell) =>
      NAME_HEADERS.includes(cell) ||
      ORDER_HEADERS.includes(cell) ||
      ACTIVE_HEADERS.includes(cell) ||
      RED_HEADERS.includes(cell) ||
      COLOR_HEADERS.includes(cell)
  );
}

/**
 * Convierte filas de un archivo Excel/CSV en registros listos para previsualizar e importar al catálogo.
 */
export function buildCatalogImportPreview(
  rawRows: string[][],
  catalogTable: CatalogTable,
  existingItems: CatalogItem[],
  redItems: CatalogItem[] = []
): CatalogImportPreview {
  const nonEmptyRows = rawRows.filter((r) => r.some((cell) => String(cell ?? "").trim().length > 0));
  if (nonEmptyRows.length === 0) {
    throw new Error("El archivo está vacío");
  }

  const hasHeader = looksLikeHeaderRow(nonEmptyRows[0].map((c) => String(c ?? "")));
  const headers = hasHeader ? nonEmptyRows[0].map((c) => String(c ?? "").trim()) : [];
  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;

  if (dataRows.length === 0) {
    throw new Error("El archivo no contiene filas de datos debajo de los encabezados");
  }

  const nameIdx = hasHeader ? Math.max(0, findCol(headers, NAME_HEADERS)) : 0;
  const orderIdx = hasHeader ? findCol(headers, ORDER_HEADERS) : -1;
  const activeIdx = hasHeader ? findCol(headers, ACTIVE_HEADERS) : -1;
  const redIdx = hasHeader && catalogTable === "catalog_cdp" ? findCol(headers, RED_HEADERS) : -1;
  const colorIdx = hasHeader && catalogTable === "catalog_red" ? findCol(headers, COLOR_HEADERS) : -1;

  const existingByNorm = new Map<string, CatalogItem>();
  let maxOrder = 0;
  for (const item of existingItems) {
    existingByNorm.set(normalizeCatalogKey(item.nombre), item);
    if (Number(item.orden) > maxOrder) maxOrder = Number(item.orden);
  }

  const redByNorm = new Map<string, CatalogItem>();
  for (const red of redItems) {
    redByNorm.set(normalizeCatalogKey(red.nombre), red);
  }

  const seenInFile = new Set<string>();
  const missingRedsSet = new Map<string, string>();
  const parsed: ParsedCatalogRow[] = [];

  let nextOrder = maxOrder + 1;
  let newRedCounter = existingItems.length;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const nombre = String(row[nameIdx] ?? "").trim();
    if (!nombre) continue;

    const normName = normalizeCatalogKey(nombre);
    const rawOrder = orderIdx >= 0 ? Number(String(row[orderIdx] ?? "").trim()) : NaN;
    const orden = Number.isFinite(rawOrder) && rawOrder > 0 ? Math.round(rawOrder) : nextOrder++;
    const activo = activeIdx >= 0 ? parseBooleanCell(String(row[activeIdx] ?? "")) : true;

    let color: string | undefined;
    if (catalogTable === "catalog_red") {
      const rawColor = colorIdx >= 0 ? normalizeHexColor(String(row[colorIdx] ?? "")) : null;
      color = rawColor || getDefaultRedColorByIndex(newRedCounter++);
    }

    let redNombre: string | undefined;
    let matchedRedId: string | null = null;
    if (catalogTable === "catalog_cdp" && redIdx >= 0) {
      const rawRed = String(row[redIdx] ?? "").trim();
      if (rawRed) {
        redNombre = rawRed;
        const normRed = normalizeCatalogKey(rawRed);
        const foundRed = redByNorm.get(normRed);
        if (foundRed) {
          matchedRedId = foundRed.id;
        } else if (!missingRedsSet.has(normRed)) {
          missingRedsSet.set(normRed, rawRed);
        }
      }
    }

    let status: ParsedCatalogRow["status"] = "new";
    let existingId: string | null = null;

    if (seenInFile.has(normName)) {
      status = "duplicate_in_file";
    } else {
      seenInFile.add(normName);
      const existing = existingByNorm.get(normName);
      if (existing) {
        status = "existing";
        existingId = existing.id;
      }
    }

    parsed.push({
      rowNumber: (hasHeader ? 2 : 1) + i,
      nombre,
      orden,
      activo,
      color,
      redNombre,
      matchedRedId,
      existingId,
      status,
    });
  }

  if (parsed.length === 0) {
    throw new Error("No se encontraron nombres válidos en el archivo");
  }

  return {
    rows: parsed,
    newCount: parsed.filter((r) => r.status === "new").length,
    existingCount: parsed.filter((r) => r.status === "existing").length,
    duplicateInFileCount: parsed.filter((r) => r.status === "duplicate_in_file").length,
    missingReds: Array.from(missingRedsSet.values()),
  };
}

export async function parseCatalogExcelFile(
  file: File,
  catalogTable: CatalogTable,
  existingItems: CatalogItem[],
  redItems: CatalogItem[] = []
): Promise<CatalogImportPreview> {
  const rawRows = await parseSpreadsheetFile(file);
  return buildCatalogImportPreview(rawRows, catalogTable, existingItems, redItems);
}

/**
 * Descarga una plantilla Excel (.xlsx) para el catálogo indicado o exporta sus registros actuales.
 */
export async function downloadCatalogExcel(
  catalogTable: CatalogTable,
  catalogLabel: string,
  items: CatalogItem[],
  redItems: CatalogItem[],
  mode: "template" | "export"
): Promise<void> {
  const XLSX = await import("xlsx");

  const isCdp = catalogTable === "catalog_cdp";
  const isRed = catalogTable === "catalog_red";
  const headers = isCdp
    ? ["nombre", "red_ministerial", "orden", "activo"]
    : isRed
    ? ["nombre", "color", "orden", "activo"]
    : ["nombre", "orden", "activo"];

  let rows: (string | number)[][];

  if (mode === "export" && items.length > 0) {
    rows = items.map((item, idx) => {
      const base: (string | number)[] = [item.nombre];
      if (isCdp) {
        const redName = redItems.find((r) => r.id === item.red_id)?.nombre || "";
        base.push(redName);
      }
      if (isRed) {
        base.push(item.color || getDefaultRedColorByIndex(idx));
      }
      base.push(item.orden, item.activo ? "SI" : "NO");
      return base;
    });
  } else {
    const sampleRed = redItems[0]?.nombre || "Red 1";
    const examples: Record<CatalogTable, (string | number)[][]> = {
      catalog_tipo_documento: [
        ["Cédula de Ciudadanía", 1, "SI"],
        ["Tarjeta de Identidad", 2, "SI"],
      ],
      catalog_estado_civil: [
        ["Soltero(a)", 1, "SI"],
        ["Casado(a)", 2, "SI"],
      ],
      catalog_sexo: [
        ["Masculino", 1, "SI"],
        ["Femenino", 2, "SI"],
      ],
      catalog_cdp: [
        ["CDP Norte 1", sampleRed, 1, "SI"],
        ["CDP Sur 2", sampleRed, 2, "SI"],
      ],
      catalog_red: [
        ["Elohim", "#2563EB", 1, "SI"],
        ["Rohi", "#DB2777", 2, "SI"],
        ["Nissi", "#059669", 3, "SI"],
        ["Adonai", "#D97706", 4, "SI"],
        ["Shaddai", "#7C3AED", 5, "SI"],
        ["Jireh", "#DC2626", 6, "SI"],
      ],
      catalog_barrio: [
        ["Cabecera del Llano", 1, "SI"],
        ["Provenza", 2, "SI"],
      ],
    };
    rows = examples[catalogTable];
  }

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const workbook = XLSX.utils.book_new();
  const safeSheet = catalogLabel.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Catalogo";
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);

  const safeFile = catalogTable.replace("catalog_", "");
  const suffix = mode === "export" ? "exportado" : "plantilla";
  XLSX.writeFile(workbook, `catalogo_${safeFile}_${suffix}.xlsx`);
}
