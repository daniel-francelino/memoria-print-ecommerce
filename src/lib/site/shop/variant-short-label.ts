const LABEL_SEPARATOR = " · ";
const SIZE_ATTRIBUTES: readonly string[] = ["tamanho", "size", "tamaño"];

type VariantOption = { attribute: string; option: string };

export const variantShortLabel = (options: readonly VariantOption[]): string => {
  const size = options.find((entry) =>
    SIZE_ATTRIBUTES.includes(entry.attribute.trim().toLowerCase()),
  );
  if (size) return size.option;
  return options.map((entry) => entry.option).join(LABEL_SEPARATOR);
};
