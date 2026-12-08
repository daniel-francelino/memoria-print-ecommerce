import type { PrintSizeMm } from "@/lib/erp/pod/file-spec-prefill";

export const POD_MAPPING_CATALOG_UID = "posters";
export const POD_MAPPING_SIZE_ATTRIBUTE = "Tamanho";
export const POD_MAPPING_PAPER_ATTRIBUTE = "Papel";
export const POD_MAPPING_WEIGHT_ATTRIBUTE = "Gramatura";
export const POD_MAPPING_FORMAT_FILTER = "PaperFormat";
export const POD_MAPPING_PAPER_FILTER = "PaperType";
export const POD_SUGGESTION_LIMIT = 20;

type SizeMapping = { gelatoFormat: string; size: PrintSizeMm };

export const POD_SIZE_MAPPING: Readonly<Record<string, SizeMapping>> = {
  A4: { gelatoFormat: "A4", size: { widthMm: 210, heightMm: 297 } },
  A5: { gelatoFormat: "A5", size: { widthMm: 148, heightMm: 210 } },
};

export const POD_PAPER_MAPPING: Readonly<Record<string, string | null>> = {
  "papel couche fosco|250g": null,
  "premium matte paper|200g": "200-gsm-80lb-uncoated",
};

export type VariantOptionInput = { attribute: string; option: string };

export type OptionMappingResult =
  | {
      ok: true;
      catalogUid: string;
      attributeFilters: Record<string, string[]>;
      size: PrintSizeMm;
      unmapped: string[];
    }
  | { ok: false; reason: "no_size" | "size_not_mapped" };

const normalize = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const findOption = (options: readonly VariantOptionInput[], attribute: string) =>
  options.find((item) => normalize(item.attribute) === normalize(attribute))?.option ?? null;

const sizeKey = (raw: string): string => raw.trim().split(/\s+/)[0]?.toUpperCase() ?? "";

function paperTypeOf(paper: string | null, weight: string | null): string | null {
  if (paper === null || weight === null) return null;
  return POD_PAPER_MAPPING[`${normalize(paper)}|${normalize(weight)}`] ?? null;
}

export function mapVariantOptions(options: readonly VariantOptionInput[]): OptionMappingResult {
  const rawSize = findOption(options, POD_MAPPING_SIZE_ATTRIBUTE);
  if (rawSize === null) return { ok: false, reason: "no_size" };
  const size = POD_SIZE_MAPPING[sizeKey(rawSize)];
  if (!size) return { ok: false, reason: "size_not_mapped" };

  const attributeFilters: Record<string, string[]> = {
    [POD_MAPPING_FORMAT_FILTER]: [size.gelatoFormat],
  };
  const unmapped: string[] = [];
  const paper = findOption(options, POD_MAPPING_PAPER_ATTRIBUTE);
  const weight = findOption(options, POD_MAPPING_WEIGHT_ATTRIBUTE);
  const paperType = paperTypeOf(paper, weight);
  if (paperType) attributeFilters[POD_MAPPING_PAPER_FILTER] = [paperType];
  else if (paper !== null || weight !== null) {
    unmapped.push([paper, weight].filter((item) => item !== null).join(" "));
  }
  return {
    ok: true,
    catalogUid: POD_MAPPING_CATALOG_UID,
    attributeFilters,
    size: size.size,
    unmapped,
  };
}
