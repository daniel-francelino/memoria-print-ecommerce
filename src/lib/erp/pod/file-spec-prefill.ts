import type { PrintOrientation } from "@/lib/erp/pod/file-spec";

export const PRINT_PREFILL_DPI = 300;
export const PRINT_PREFILL_BLEED_PX = 0;
export const PRINT_PREFILL_MIN_PX = 1;
export const PRINT_PREFILL_MAX_PX = 999_999;
export const MM_PER_INCH = 25.4;

export const ProviderOrientation = {
  Vertical: "ver",
  Horizontal: "hor",
} as const;

export type PrintSizeMm = { widthMm: number; heightMm: number };

export type PrintSpecProposal = {
  widthPx: number;
  heightPx: number;
  orientation: PrintOrientation;
  dpi: number;
};

export function mmToPx(mm: number, dpi: number = PRINT_PREFILL_DPI): number | null {
  if (!Number.isFinite(mm) || !Number.isFinite(dpi) || mm <= 0 || dpi <= 0) return null;
  const px = Math.round((mm / MM_PER_INCH) * dpi);
  return px >= PRINT_PREFILL_MIN_PX && px <= PRINT_PREFILL_MAX_PX ? px : null;
}

export function orientationOf(widthMm: number, heightMm: number): PrintOrientation {
  if (widthMm === heightMm) return "square";
  return heightMm > widthMm ? "portrait" : "landscape";
}

export function applyProviderOrientation(
  size: PrintSizeMm,
  providerOrientation: string | null | undefined,
): PrintSizeMm {
  const shortSide = Math.min(size.widthMm, size.heightMm);
  const longSide = Math.max(size.widthMm, size.heightMm);
  if (providerOrientation === ProviderOrientation.Vertical) {
    return { widthMm: shortSide, heightMm: longSide };
  }
  if (providerOrientation === ProviderOrientation.Horizontal) {
    return { widthMm: longSide, heightMm: shortSide };
  }
  return size;
}

export function proposePrintSpec(
  size: PrintSizeMm,
  providerOrientation?: string | null,
  dpi: number = PRINT_PREFILL_DPI,
): PrintSpecProposal | null {
  const oriented = applyProviderOrientation(size, providerOrientation);
  const widthPx = mmToPx(oriented.widthMm, dpi);
  const heightPx = mmToPx(oriented.heightMm, dpi);
  if (widthPx === null || heightPx === null) return null;
  return {
    widthPx,
    heightPx,
    orientation: orientationOf(oriented.widthMm, oriented.heightMm),
    dpi,
  };
}
