import { RED_COLOR_PALETTE, normalizeHexColor } from "@/lib/catalog-excel";

/**
 * Resuelve el color hexadecimal de una RED Ministerial.
 * Si la RED ya tiene color guardado en BD lo usa; si no, asigna uno determinista por orden/nombre.
 */
export function resolveRedColor(options: {
  redColor?: string | null;
  redName?: string | null;
  redOrden?: number | null;
  fallbackHex?: string | null;
}): string {
  const explicit = normalizeHexColor(options.redColor);
  if (explicit) return explicit;

  if (options.redOrden && options.redOrden > 0) {
    return RED_COLOR_PALETTE[(options.redOrden - 1) % RED_COLOR_PALETTE.length].hex;
  }

  if (options.redName && options.redName.trim()) {
    const clean = options.redName.trim().toLowerCase();
    let hash = 0;
    for (let i = 0; i < clean.length; i++) {
      hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
    }
    return RED_COLOR_PALETTE[hash % RED_COLOR_PALETTE.length].hex;
  }

  return normalizeHexColor(options.fallbackHex) || "#0D9488";
}

/**
 * Determina si un color hexadecimal es claro para elegir texto oscuro o blanco encima.
 */
export function getContrastTextHex(bgHex: string): "#0F172A" | "#FFFFFF" {
  const clean = (normalizeHexColor(bgHex) || "#0D9488").slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65 ? "#0F172A" : "#FFFFFF";
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = (normalizeHexColor(hex) || "#0D9488").slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Mezcla un color con blanco para lograr tonos luminosos/suaves ideales sobre fondos oscuros translúcidos.
 */
export function getSoftTintHex(hex: string, whiteRatio = 0.48): string {
  const clean = (normalizeHexColor(hex) || "#0D9488").slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * whiteRatio);
  const toHex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0");
  return `#${toHex(mix(r))}${toHex(mix(g))}${toHex(mix(b))}`.toUpperCase();
}

/**
 * Oscurece ligeramente un color para mantener alto contraste de texto sobre fondos claros translúcidos.
 */
export function getDeepTintHex(hex: string, blackRatio = 0.25): string {
  const clean = (normalizeHexColor(hex) || "#0D9488").slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mix = (c: number) => Math.round(c * (1 - blackRatio));
  const toHex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0");
  return `#${toHex(mix(r))}${toHex(mix(g))}${toHex(mix(b))}`.toUpperCase();
}
