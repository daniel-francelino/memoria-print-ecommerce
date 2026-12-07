import { docImages, richTranslatableSchema, type RichTranslatable } from "./richtext";
import type { JsonValue } from "./types";

export const PRODUCT_DESCRIPTION_MAX = 4000;

const NO_IMAGES_MESSAGE = "A descrição do print não aceita imagens.";

export const productDescriptionSchema = richTranslatableSchema(
  PRODUCT_DESCRIPTION_MAX,
  true,
).refine(
  (value) => [value.pt, value.en, value.es].every((doc) => docImages(doc).length === 0),
  NO_IMAGES_MESSAGE,
);

export const serializeDescription = (value: RichTranslatable): JsonValue =>
  JSON.parse(JSON.stringify(value));

export const readDescription = (value: JsonValue | null | undefined): RichTranslatable | null => {
  const parsed = productDescriptionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
