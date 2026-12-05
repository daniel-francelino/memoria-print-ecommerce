export const SKU_PREFIX = "MP";
const MAX_LENGTH = 40;

export type SkuOption = { attributeName: string; code: string };

const clean = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const SLOTS: RegExp[] = [/tamanho|formato|size/i, /papel/i, /gramatura/i];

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
