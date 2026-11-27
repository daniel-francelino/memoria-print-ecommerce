export const PRINT_FORMATS = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type PrintFormat = (typeof PRINT_FORMATS)[number];

export const PRINT_ORIENTATIONS = ["any", "portrait", "landscape", "square"] as const;
export type PrintOrientation = (typeof PRINT_ORIENTATIONS)[number];

export const PRINT_SPEC_DEFAULTS = {
  bleedPx: 0,
  orientation: "any" as PrintOrientation,
  formats: ["image/jpeg", "image/png"] as readonly PrintFormat[],
};

export const PRINT_REJECT_REASONS = [
  "spec_incomplete",
  "format_not_allowed",
  "width_below_min",
  "height_below_min",
  "orientation_mismatch",
  "unreadable",
  "too_large",
] as const;
export type PrintRejectReason = (typeof PRINT_REJECT_REASONS)[number];

export type PrintSpec = {
  widthPx: number | null;
  heightPx: number | null;
  bleedPx: number | null;
  orientation: PrintOrientation | null;
  formats: PrintFormat[] | null;
};

export type PrintImage = { mime: string; width: number | null; height: number | null };

export type PrintCheck =
  | { ok: true }
  | {
      ok: false;
      reason: PrintRejectReason;
      requiredWidth: number | null;
      requiredHeight: number | null;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const boundedInt = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;

const formatsOf = (value: unknown): PrintFormat[] | null => {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) return null;
  const allowed: readonly unknown[] = PRINT_FORMATS;
  if (!value.every((item) => allowed.includes(item))) return null;
  return [...new Set(value as PrintFormat[])].sort();
};

export const normalizePrintSpec = (raw: unknown): PrintSpec => {
  const spec = isRecord(raw) ? raw : {};
  const orientation = (PRINT_ORIENTATIONS as readonly unknown[]).includes(spec["orientation"])
    ? (spec["orientation"] as PrintOrientation)
    : null;
  return {
    widthPx: boundedInt(spec["width_px"], 1, 999_999),
    heightPx: boundedInt(spec["height_px"], 1, 999_999),
    bleedPx:
      "bleed_px" in spec ? boundedInt(spec["bleed_px"], 0, 9999) : PRINT_SPEC_DEFAULTS.bleedPx,
    orientation: "orientation" in spec ? orientation : PRINT_SPEC_DEFAULTS.orientation,
    formats:
      "formats" in spec ? formatsOf(spec["formats"]) : [...PRINT_SPEC_DEFAULTS.formats].sort(),
  };
};

export const requiredPrintSize = (spec: PrintSpec) =>
  spec.widthPx === null || spec.heightPx === null || spec.bleedPx === null
    ? null
    : {
        width: spec.widthPx + 2 * spec.bleedPx,
        height: spec.heightPx + 2 * spec.bleedPx,
      };

export const checkPrintFile = (spec: PrintSpec, image: PrintImage): PrintCheck => {
  const required = requiredPrintSize(spec);
  const reject = (reason: PrintRejectReason): PrintCheck => ({
    ok: false,
    reason,
    requiredWidth: required?.width ?? null,
    requiredHeight: required?.height ?? null,
  });

  if (!required || spec["orientation"] === null || spec["formats"] === null) {
    return reject("spec_incomplete");
  }
  if (!(spec["formats"] as string[]).includes(image.mime)) return reject("format_not_allowed");
  if (image.width === null || image.height === null) return { ok: true };
  if (image.width < required.width) return reject("width_below_min");
  if (image.height < required.height) return reject("height_below_min");
  if (spec["orientation"] === "portrait" && image.height <= image.width) {
    return reject("orientation_mismatch");
  }
  if (spec["orientation"] === "landscape" && image.width <= image.height) {
    return reject("orientation_mismatch");
  }
  if (spec["orientation"] === "square" && image.width !== image.height) {
    return reject("orientation_mismatch");
  }
  return { ok: true };
};
