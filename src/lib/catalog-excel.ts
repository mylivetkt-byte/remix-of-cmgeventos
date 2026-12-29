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
}

export interface ParsedCatalogRow {
  rowNumber: number;
  nombre: string;
  orden: number;
  activo: boolean;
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
      RED_HEADERS.includes(cell)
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

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const nombre = String(row[nameIdx] ?? "").trim();
    if (!nombre) continue;

    const normName = normalizeCatalogKey(nombre);
    const rawOrder = orderIdx >= 0 ? Number(String(row[orderIdx] ?? "").trim()) : NaN;
    const orden = Number.isFinite(rawOrder) && rawOrder > 0 ? Math.round(rawOrder) : nextOrder++;
    const activo = activeIdx >= 0 ? parseBooleanCell(String(row[activeIdx] ?? "")) : true;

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
  const headers = isCdp ? ["nombre", "red_ministerial", "orden", "activo"] : ["nombre", "orden", "activo"];

  let rows: (string | number)[][];

  if (mode === "export" && items.length > 0) {
    rows = items.map((item) => {
      const base: (string | number)[] = [item.nombre];
      if (isCdp) {
        const redName = redItems.find((r) => r.id === item.red_id)?.nombre || "";
        base.push(redName);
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
        ["Red Jóvenes", 1, "SI"],
        ["Red Familias", 2, "SI"],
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
