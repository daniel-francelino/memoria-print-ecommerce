/** SKUs follow MP-{ARTE}-{TAMANHO}-{PAPEL}-{GRAMATURA}, where ARTE is the code generated for the product. */
export const SKU_PREFIX = "MP";
const MAX_LENGTH = 40;

/** An option picked for a variation, with the name of the attribute it belongs to. */
export type SkuOption = { attributeName: string; code: string };

/** Letters and digits only, upper case, without accents: "Offset 170g" -> "OFFSET170G". */
const clean = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

/** The slots of the pattern, in order, and the attribute names that fill each one. */
const SLOTS: RegExp[] = [/tamanho|formato|size/i, /papel/i, /gramatura/i];

/**
 * Suggests a SKU: `MP-{ARTE}-{TAMANHO}-{PAPEL}-{GRAMATURA}`. Size, paper and weight are recognised by the name of
 * the attribute; any other attribute (frame, finish…) goes after them in the category's order, so that two
 * variations that differ only in it do not end up with the same SKU. A slot with no option chosen is left out.
 */
export function suggestSku(artCode: string, options: SkuOption[], fallbackName = ""): string {
  const art = clean(artCode) || clean(fallbackName).slice(0, 6);
  const used = new Set<number>();

  const slotted = SLOTS.map((pattern) => {
    const index = options.findIndex(
      (option, i) => !used.has(i) && pattern.test(option.attributeName),
    );
    if (index === -1) return "";
    used.add(index);
    return clean(options[index]?.code ?? "");
  });
  const rest = options.filter((_, i) => !used.has(i)).map((option) => clean(option.code));

  return [SKU_PREFIX, art, ...slotted, ...rest]
    .filter(Boolean)
    .join("-")
    .slice(0, MAX_LENGTH)
    .replace(/-$/, "");
}
