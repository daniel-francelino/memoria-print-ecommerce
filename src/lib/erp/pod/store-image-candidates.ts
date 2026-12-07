import { MM_PER_INCH } from "@/lib/erp/pod/file-spec-prefill";

export const STORE_PRINT_DPI = 300;
export const STORE_ASPECT_TOLERANCE = 0.02;
export const STORE_ALLOWED_MIMES: readonly string[] = ["image/jpeg", "image/png"];
const CEIL_EPSILON = 1e-9;

export const ImageIssueCode = {
  NotInProduct: "image_not_in_product",
  Format: "image_format",
  WidthBelow: "image_width_below",
  HeightBelow: "image_height_below",
  Aspect: "image_aspect",
  Orientation: "image_orientation",
  DimensionsMissing: "image_dimensions_missing",
  AreaInvalid: "image_area_invalid",
} as const;
export type ImageIssueCode = (typeof ImageIssueCode)[keyof typeof ImageIssueCode];

export const ImageIssueSeverity = { Blocker: "blocker", Warning: "warning" } as const;
export type ImageIssueSeverity = (typeof ImageIssueSeverity)[keyof typeof ImageIssueSeverity];

export const ImageCandidateStatus = { Pass: "pass", Fail: "fail", Warn: "warn" } as const;
export type ImageCandidateStatus = (typeof ImageCandidateStatus)[keyof typeof ImageCandidateStatus];

export type PrintAreaMm = { widthMm: number; heightMm: number };
export type RequiredPx = { width: number; height: number };

export type ImageCandidateInput = {
  versionId: string;
  mime: string;
  widthPx: number | null;
  heightPx: number | null;
  belongsToProduct: boolean;
};

export type ImageIssue = {
  code: ImageIssueCode;
  severity: ImageIssueSeverity;
  requiredPx: number | null;
  actualPx: number | null;
};

export type ImageCandidateEvaluation = {
  versionId: string;
  status: ImageCandidateStatus;
  issues: ImageIssue[];
  required: RequiredPx | null;
  dpi: number;
};

export function mmToRequiredPx(mm: number, dpi: number = STORE_PRINT_DPI): number | null {
  if (!Number.isFinite(mm) || !Number.isFinite(dpi) || mm <= 0 || dpi <= 0) return null;
  return Math.ceil((mm / MM_PER_INCH) * dpi - CEIL_EPSILON);
}

export function requiredPx(area: PrintAreaMm, dpi: number = STORE_PRINT_DPI): RequiredPx | null {
  const width = mmToRequiredPx(area.widthMm, dpi);
  const height = mmToRequiredPx(area.heightMm, dpi);
  return width === null || height === null ? null : { width, height };
}

const isPositive = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value > 0;

const issue = (
  code: ImageIssueCode,
  severity: ImageIssueSeverity,
  requiredValue: number | null = null,
  actualValue: number | null = null,
): ImageIssue => ({ code, severity, requiredPx: requiredValue, actualPx: actualValue });

function checkDimensions(
  widthPx: number,
  heightPx: number,
  area: PrintAreaMm,
  base: RequiredPx,
): { required: RequiredPx; issues: ImageIssue[] } {
  const issues: ImageIssue[] = [];
  const areaPortrait = area.heightMm > area.widthMm;
  const areaLandscape = area.widthMm > area.heightMm;
  const rotated = (areaPortrait && widthPx > heightPx) || (areaLandscape && heightPx > widthPx);
  const required = rotated ? { width: base.height, height: base.width } : base;
  if (rotated) issues.push(issue(ImageIssueCode.Orientation, ImageIssueSeverity.Warning));
  if (widthPx < required.width) {
    issues.push(
      issue(ImageIssueCode.WidthBelow, ImageIssueSeverity.Blocker, required.width, widthPx),
    );
  }
  if (heightPx < required.height) {
    issues.push(
      issue(ImageIssueCode.HeightBelow, ImageIssueSeverity.Blocker, required.height, heightPx),
    );
  }
  const imageRatio = Math.max(widthPx, heightPx) / Math.min(widthPx, heightPx);
  const areaRatio = Math.max(area.widthMm, area.heightMm) / Math.min(area.widthMm, area.heightMm);
  if (Math.abs(imageRatio / areaRatio - 1) > STORE_ASPECT_TOLERANCE) {
    issues.push(issue(ImageIssueCode.Aspect, ImageIssueSeverity.Warning));
  }
  return { required, issues };
}

export function evaluateImageCandidate(
  candidate: ImageCandidateInput,
  area: PrintAreaMm,
  dpi: number = STORE_PRINT_DPI,
): ImageCandidateEvaluation {
  const issues: ImageIssue[] = [];
  const base = requiredPx(area, dpi);
  let required = base;

  if (!candidate.belongsToProduct) {
    issues.push(issue(ImageIssueCode.NotInProduct, ImageIssueSeverity.Blocker));
  }
  if (!STORE_ALLOWED_MIMES.includes(candidate.mime)) {
    issues.push(issue(ImageIssueCode.Format, ImageIssueSeverity.Blocker));
  }
  if (!base) {
    issues.push(issue(ImageIssueCode.AreaInvalid, ImageIssueSeverity.Blocker));
  } else if (!isPositive(candidate.widthPx) || !isPositive(candidate.heightPx)) {
    issues.push(issue(ImageIssueCode.DimensionsMissing, ImageIssueSeverity.Blocker));
  } else {
    const sized = checkDimensions(candidate.widthPx, candidate.heightPx, area, base);
    required = sized.required;
    issues.push(...sized.issues);
  }

  const hasBlocker = issues.some((item) => item.severity === ImageIssueSeverity.Blocker);
  const status = hasBlocker
    ? ImageCandidateStatus.Fail
    : issues.length > 0
      ? ImageCandidateStatus.Warn
      : ImageCandidateStatus.Pass;
  return { versionId: candidate.versionId, status, issues, required, dpi };
}

export function isSelectableCandidate(evaluation: ImageCandidateEvaluation): boolean {
  return evaluation.status !== ImageCandidateStatus.Fail;
}
