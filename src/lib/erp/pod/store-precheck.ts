import { isDescriptionEmpty, isDescriptionTooLong } from "@/lib/erp/pod/store-description";
import {
  ImageCandidateStatus,
  type ImageCandidateEvaluation,
  type ImageIssue,
} from "@/lib/erp/pod/store-image-candidates";

export const STORE_TITLE_MAX = 140;

export const StoreIssueCode = {
  NoImage: "no_image",
  ImageNotSelected: "image_not_selected",
  ImageInvalid: "image_invalid",
  ImageWarning: "image_warning",
  NoTitle: "no_title",
  TitleTooLong: "title_too_long",
  DescriptionEmpty: "description_empty",
  DescriptionTooLong: "description_too_long",
  TemplateUnreadable: "template_unreadable",
  PlaceholderMissing: "placeholder_missing",
  PlaceholderMultiple: "placeholder_multiple",
  VariantUnmapped: "variant_unmapped",
  VariantNotExternal: "variant_not_external",
  PaperMismatch: "paper_mismatch",
  LinkConflict: "link_conflict",
  AlreadyCreated: "already_created",
  NoVariants: "no_variants",
} as const;
export type StoreIssueCode = (typeof StoreIssueCode)[keyof typeof StoreIssueCode];

export const StoreIssueSeverity = { Blocker: "blocker", Warning: "warning" } as const;
export type StoreIssueSeverity = (typeof StoreIssueSeverity)[keyof typeof StoreIssueSeverity];

export type StoreIssue = {
  code: StoreIssueCode;
  severity: StoreIssueSeverity;
  variantId: string | null;
  imageIssues: ImageIssue[];
};

export type TemplateAttributes = Readonly<Record<string, string | readonly string[]>>;

export type StorePrecheckVariant = {
  variantId: string;
  supplyExternal: boolean;
  mapped: boolean;
  placeholderCount: number;
  paperFilters: Readonly<Record<string, readonly string[]>> | null;
  templateAttributes: TemplateAttributes | null;
  linkConflict: boolean;
};

export type StorePrecheckInput = {
  title: string;
  description: string | null;
  productImageCount: number;
  imageEvaluation: ImageCandidateEvaluation | null;
  templateReadable: boolean;
  alreadyCreated: boolean;
  variants: readonly StorePrecheckVariant[];
};

export type StorePrecheckResult = {
  ok: boolean;
  issues: StoreIssue[];
  blockers: StoreIssue[];
  warnings: StoreIssue[];
};

const normalize = (value: string) => value.trim().toLowerCase();

const attributeValues = (value: string | readonly string[] | undefined): string[] => {
  if (value === undefined) return [];
  return (typeof value === "string" ? [value] : [...value]).map(normalize);
};

export function paperMatchesTemplate(
  filters: Readonly<Record<string, readonly string[]>> | null,
  attributes: TemplateAttributes | null,
): boolean {
  if (filters === null || attributes === null) return false;
  return Object.entries(filters).every(([name, accepted]) => {
    const present = attributeValues(attributes[name]);
    return accepted.some((value) => present.includes(normalize(value)));
  });
}

const make = (
  code: StoreIssueCode,
  severity: StoreIssueSeverity,
  variantId: string | null = null,
  imageIssues: ImageIssue[] = [],
): StoreIssue => ({ code, severity, variantId, imageIssues });

export function runStorePrecheck(input: StorePrecheckInput): StorePrecheckResult {
  const issues: StoreIssue[] = [];
  const blocker = StoreIssueSeverity.Blocker;
  const warning = StoreIssueSeverity.Warning;

  if (input.alreadyCreated) issues.push(make(StoreIssueCode.AlreadyCreated, blocker));

  if (input.title.trim().length === 0) issues.push(make(StoreIssueCode.NoTitle, blocker));
  else if (input.title.length > STORE_TITLE_MAX) {
    issues.push(make(StoreIssueCode.TitleTooLong, blocker));
  }

  if (isDescriptionEmpty(input.description)) {
    issues.push(make(StoreIssueCode.DescriptionEmpty, warning));
  } else if (isDescriptionTooLong(input.description)) {
    issues.push(make(StoreIssueCode.DescriptionTooLong, blocker));
  }

  if (input.productImageCount === 0) issues.push(make(StoreIssueCode.NoImage, blocker));
  else if (input.imageEvaluation === null) {
    issues.push(make(StoreIssueCode.ImageNotSelected, blocker));
  } else if (input.imageEvaluation.status === ImageCandidateStatus.Fail) {
    issues.push(make(StoreIssueCode.ImageInvalid, blocker, null, input.imageEvaluation.issues));
  } else if (input.imageEvaluation.status === ImageCandidateStatus.Warn) {
    issues.push(make(StoreIssueCode.ImageWarning, warning, null, input.imageEvaluation.issues));
  }

  if (!input.templateReadable) issues.push(make(StoreIssueCode.TemplateUnreadable, blocker));
  if (input.variants.length === 0) issues.push(make(StoreIssueCode.NoVariants, blocker));

  for (const variant of input.variants) {
    const id = variant.variantId;
    if (!variant.supplyExternal) issues.push(make(StoreIssueCode.VariantNotExternal, blocker, id));
    if (!variant.mapped) {
      issues.push(make(StoreIssueCode.VariantUnmapped, blocker, id));
      continue;
    }
    if (variant.placeholderCount === 0) {
      issues.push(make(StoreIssueCode.PlaceholderMissing, blocker, id));
    } else if (variant.placeholderCount > 1) {
      issues.push(make(StoreIssueCode.PlaceholderMultiple, blocker, id));
    }
    if (!paperMatchesTemplate(variant.paperFilters, variant.templateAttributes)) {
      issues.push(make(StoreIssueCode.PaperMismatch, blocker, id));
    }
    if (variant.linkConflict) issues.push(make(StoreIssueCode.LinkConflict, blocker, id));
  }

  const blockers = issues.filter((item) => item.severity === blocker);
  const warnings = issues.filter((item) => item.severity === warning);
  return { ok: blockers.length === 0, issues, blockers, warnings };
}
