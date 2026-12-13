import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodProduct } from "@/lib/shared/pod/types";
import {
  POD_SUGGESTION_LIMIT,
  mapVariantOptions,
  type OptionMappingResult,
  type VariantOptionInput,
} from "./option-mapping";
import { PodInspectKind, classifyInspectError, podInspectMessages } from "./product-inspect";

export const POD_OPTIONS_LOAD_FAILED_MESSAGE = "Não foi possível carregar as opções da variação.";

export const PodSuggestIssue = {
  NoSize: "no_size",
  SizeNotMapped: "size_not_mapped",
  Unsupported: "unsupported",
} as const;
export type PodSuggestIssue = (typeof PodSuggestIssue)[keyof typeof PodSuggestIssue];

export const podSuggestMessages: Record<PodSuggestIssue, string> = {
  [PodSuggestIssue.NoSize]:
    "A variação não tem a opção «Tamanho», necessária para sugerir um produto.",
  [PodSuggestIssue.SizeNotMapped]:
    "O tamanho desta variação não tem correspondência configurada no fornecedor.",
  [PodSuggestIssue.Unsupported]: "O fornecedor não permite sugerir produtos.",
};

export type PodProductCandidate = {
  productUid: string;
  title: string | null;
  attributes: Record<string, string>;
  widthMm: number | null;
  heightMm: number | null;
  orientation: string | null;
};

export type PodSuggestion = {
  candidates: PodProductCandidate[];
  truncated: boolean;
  filters: Record<string, string[]>;
  unmapped: string[];
  sizeMm: { widthMm: number; heightMm: number };
};

export type PodSuggestResult =
  | { ok: true; suggestion: PodSuggestion }
  | { ok: false; message: string; notFound: boolean; rateLimited: boolean };

export function toCandidate(product: PodProduct): PodProductCandidate {
  return {
    productUid: product.productUid,
    title: product.title,
    attributes: product.attributes ?? {},
    widthMm: product.dimensionsMm?.widthMm ?? null,
    heightMm: product.dimensionsMm?.heightMm ?? null,
    orientation: product.orientation ?? null,
  };
}

export function mappingIssue(mapping: Extract<OptionMappingResult, { ok: false }>) {
  return mapping.reason === "no_size" ? PodSuggestIssue.NoSize : PodSuggestIssue.SizeNotMapped;
}

export async function suggestProducts(
  provider: PodProvider,
  options: readonly VariantOptionInput[],
): Promise<PodSuggestResult> {
  const mapping = mapVariantOptions(options);
  if (!mapping.ok) {
    return {
      ok: false,
      message: podSuggestMessages[mappingIssue(mapping)],
      notFound: false,
      rateLimited: false,
    };
  }
  if (!provider.searchProducts) {
    return {
      ok: false,
      message: podSuggestMessages[PodSuggestIssue.Unsupported],
      notFound: false,
      rateLimited: false,
    };
  }
  try {
    const products = await provider.searchProducts({
      catalogUid: mapping.catalogUid,
      attributeFilters: mapping.attributeFilters,
      limit: POD_SUGGESTION_LIMIT + 1,
    });
    const seen = new Set<string>();
    const unique = products.filter(
      (item) => !seen.has(item.productUid) && seen.add(item.productUid),
    );
    return {
      ok: true,
      suggestion: {
        candidates: unique.slice(0, POD_SUGGESTION_LIMIT).map(toCandidate),
        truncated: unique.length > POD_SUGGESTION_LIMIT,
        filters: mapping.attributeFilters,
        unmapped: mapping.unmapped,
        sizeMm: mapping.size,
      },
    };
  } catch (error) {
    const kind = classifyInspectError(error);
    return {
      ok: false,
      message: podInspectMessages[kind],
      notFound: kind === PodInspectKind.NotFound,
      rateLimited: kind === PodInspectKind.RateLimited,
    };
  }
}
