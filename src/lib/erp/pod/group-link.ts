import type { ValueOf } from "@/lib/shared/enums";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { Supply } from "@/lib/erp/catalog/types";
import { PRINT_PREFILL_BLEED_PX, proposePrintSpec } from "./file-spec-prefill";
import { mapVariantOptions, type VariantOptionInput } from "./option-mapping";
import {
  POD_SPEC_MAX_BYTES,
  PodInspectKind,
  prepareLinkSpec,
  readSnapshot,
  specTextBytes,
  type PodProductSnapshot,
} from "./product-inspect";
import { suggestProducts } from "./product-suggest";

export const POD_GROUP_LINK_MAX_VARIANTS = 10;
export const POD_GROUP_LINK_DELAY_MS = 500;
export const POD_GROUP_LINK_SIZE_TOLERANCE_MM = 2;
export const POD_GROUP_LINK_FORMATS = ["image/jpeg", "image/png"] as const;
export const POD_GROUP_LINK_DEFAULT_ORIENTATION = "any";

export const GroupLinkSkip = {
  NotExternal: "not_external",
  HasLink: "has_link",
  NoMapping: "no_mapping",
  NoCandidate: "no_candidate",
  Ambiguous: "ambiguous",
  NoSpec: "no_spec",
  UnmappedOption: "unmapped_option",
  SizeMismatch: "size_mismatch",
  SpecTooLarge: "spec_too_large",
  OverLimit: "over_limit",
  NotAttempted: "not_attempted",
} as const;
export type GroupLinkSkip = ValueOf<typeof GroupLinkSkip>;

export const groupLinkSkipLabels: Record<GroupLinkSkip, string> = {
  [GroupLinkSkip.NotExternal]: "Fornecimento não é «Produção externa».",
  [GroupLinkSkip.HasLink]: "Já tem vínculo (nunca é sobrescrito).",
  [GroupLinkSkip.NoMapping]: "As opções não têm correspondência no fornecedor.",
  [GroupLinkSkip.NoCandidate]: "O fornecedor não encontrou nenhum produto.",
  [GroupLinkSkip.Ambiguous]: "Há mais de um produto candidato: escolha na variação.",
  [GroupLinkSkip.NoSpec]: "Não foi possível propor a especificação do arquivo.",
  [GroupLinkSkip.UnmappedOption]:
    "Papel ou gramatura sem correspondência no fornecedor: escolha o produto na variação.",
  [GroupLinkSkip.SizeMismatch]:
    "As dimensões do produto candidato não conferem com o tamanho da variação.",
  [GroupLinkSkip.SpecTooLarge]: "A especificação ficaria grande demais para ser salva.",
  [GroupLinkSkip.OverLimit]: "Fora do limite de variações por execução. Execute de novo.",
  [GroupLinkSkip.NotAttempted]: "Não tentada porque o fornecedor limitou as consultas.",
};

export type GroupLinkVariant = {
  variantId: string;
  sku: string;
  supply: string;
  options: VariantOptionInput[];
  hasLink: boolean;
};

export type GroupLinkOutcome =
  | { kind: "linked"; variantId: string; sku: string; productUid: string }
  | { kind: "skipped"; variantId: string; sku: string; reason: GroupLinkSkip }
  | { kind: "failed"; variantId: string; sku: string; message: string };

export type GroupLinkSummary = {
  linked: Extract<GroupLinkOutcome, { kind: "linked" }>[];
  skipped: Extract<GroupLinkOutcome, { kind: "skipped" }>[];
  failed: Extract<GroupLinkOutcome, { kind: "failed" }>[];
};

export type GroupLinkSaver = (input: {
  variantId: string;
  productUid: string;
  spec: Record<string, unknown>;
}) => Promise<string | null>;

export function summarizeGroupLink(outcomes: readonly GroupLinkOutcome[]): GroupLinkSummary {
  return {
    linked: outcomes.filter((item) => item.kind === "linked"),
    skipped: outcomes.filter((item) => item.kind === "skipped"),
    failed: outcomes.filter((item) => item.kind === "failed"),
  };
}

function sizeMatches(
  snapshot: PodProductSnapshot,
  expected: { widthMm: number; heightMm: number },
): boolean {
  if (snapshot.widthMm === null || snapshot.heightMm === null) return true;
  const actual = [snapshot.widthMm, snapshot.heightMm].sort((a, b) => a - b);
  const wanted = [expected.widthMm, expected.heightMm].sort((a, b) => a - b);
  return actual.every(
    (value, index) => Math.abs(value - (wanted[index] ?? 0)) <= POD_GROUP_LINK_SIZE_TOLERANCE_MM,
  );
}

const defaultSleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export async function runGroupLink(input: {
  provider: PodProvider;
  variants: readonly GroupLinkVariant[];
  save: GroupLinkSaver;
  sleep?: (ms: number) => Promise<void>;
  delayMs?: number;
  maxVariants?: number;
}): Promise<GroupLinkSummary> {
  const sleep = input.sleep ?? defaultSleep;
  const delayMs = input.delayMs ?? POD_GROUP_LINK_DELAY_MS;
  const maxVariants = input.maxVariants ?? POD_GROUP_LINK_MAX_VARIANTS;
  const outcomes: GroupLinkOutcome[] = [];
  const searched = new Map<string, Awaited<ReturnType<typeof suggestProducts>>>();
  let attempts = 0;
  let halted = false;

  const skip = (variant: GroupLinkVariant, reason: GroupLinkSkip) =>
    outcomes.push({ kind: "skipped", variantId: variant.variantId, sku: variant.sku, reason });
  const failed = (variant: GroupLinkVariant, message: string) =>
    outcomes.push({ kind: "failed", variantId: variant.variantId, sku: variant.sku, message });

  for (const variant of input.variants) {
    if (variant.supply !== Supply.External) {
      skip(variant, GroupLinkSkip.NotExternal);
      continue;
    }
    if (variant.hasLink) {
      skip(variant, GroupLinkSkip.HasLink);
      continue;
    }
    const mapping = mapVariantOptions(variant.options);
    if (!mapping.ok) {
      skip(variant, GroupLinkSkip.NoMapping);
      continue;
    }
    if (mapping.unmapped.length > 0) {
      skip(variant, GroupLinkSkip.UnmappedOption);
      continue;
    }
    if (halted) {
      skip(variant, GroupLinkSkip.NotAttempted);
      continue;
    }
    if (attempts >= maxVariants) {
      skip(variant, GroupLinkSkip.OverLimit);
      continue;
    }
    if (attempts > 0) await sleep(delayMs);
    attempts += 1;

    const key = JSON.stringify(mapVariantOptions(variant.options));
    let suggestion = searched.get(key);
    if (!suggestion) {
      suggestion = await suggestProducts(input.provider, variant.options);
      searched.set(key, suggestion);
    }
    if (!suggestion.ok) {
      halted = suggestion.rateLimited;
      failed(variant, suggestion.message);
      continue;
    }
    const [only, ...others] = suggestion.suggestion.candidates;
    if (!only) {
      skip(variant, GroupLinkSkip.NoCandidate);
      continue;
    }
    if (others.length > 0 || suggestion.suggestion.truncated) {
      skip(variant, GroupLinkSkip.Ambiguous);
      continue;
    }

    const prepared = await prepareLinkSpec({
      provider: input.provider,
      productUid: only.productUid,
      spec: {},
      existing: null,
    });
    if (!prepared.ok) {
      failed(variant, prepared.message);
      continue;
    }
    if (prepared.warning) {
      halted = prepared.warningKind === PodInspectKind.RateLimited;
      failed(variant, prepared.warning);
      continue;
    }
    const snapshot = readSnapshot(prepared.spec);
    const size =
      snapshot && snapshot.widthMm !== null && snapshot.heightMm !== null
        ? { widthMm: snapshot.widthMm, heightMm: snapshot.heightMm }
        : suggestion.suggestion.sizeMm;
    if (snapshot && !sizeMatches(snapshot, suggestion.suggestion.sizeMm)) {
      skip(variant, GroupLinkSkip.SizeMismatch);
      continue;
    }
    const proposal = proposePrintSpec(size, snapshot?.orientation);
    if (!proposal) {
      skip(variant, GroupLinkSkip.NoSpec);
      continue;
    }
    const spec = {
      ...prepared.spec,
      width_px: proposal.widthPx,
      height_px: proposal.heightPx,
      bleed_px: PRINT_PREFILL_BLEED_PX,
      orientation: proposal.orientation,
      formats: [...POD_GROUP_LINK_FORMATS],
    };
    if (specTextBytes(spec) > POD_SPEC_MAX_BYTES) {
      skip(variant, GroupLinkSkip.SpecTooLarge);
      continue;
    }
    const error = await input.save({
      variantId: variant.variantId,
      productUid: only.productUid,
      spec,
    });
    if (error) failed(variant, error);
    else
      outcomes.push({
        kind: "linked",
        variantId: variant.variantId,
        sku: variant.sku,
        productUid: only.productUid,
      });
  }
  return summarizeGroupLink(outcomes);
}
