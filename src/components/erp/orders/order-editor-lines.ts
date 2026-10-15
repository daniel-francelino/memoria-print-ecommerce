import type { Offer } from "@/lib/erp/catalog/types";
import { centsToEurosInput, parseEurosToCents } from "@/lib/shared/format";
import type { OrderDetail, VariantChoice } from "@/lib/erp/orders/types";

/** A line while it is being edited: amounts are the masked euro strings, not cents. */
export type EditorLine = {
  key: string;
  variantId: string;
  sku: string;
  title: string;
  supply: "stock" | "made_to_order";
  offer: Offer;
  available: number | null;
  referenceCents: number;
  quantity: string;
  price: string;
  discount: string;
  briefing: string;
  personalization: string;
};

export const lineFromChoice = (choice: VariantChoice): EditorLine => ({
  key: crypto.randomUUID(),
  variantId: choice.id,
  sku: choice.sku,
  title: `${choice.productName} · ${choice.label}`,
  supply: choice.supply,
  offer: choice.offer,
  available: choice.available,
  referenceCents: choice.priceCents,
  quantity: "1",
  price: centsToEurosInput(choice.priceCents),
  discount: "",
  briefing: "",
  personalization: "",
});

export const lineFromOrder = (line: OrderDetail["lines"][number]): EditorLine => ({
  key: line.id,
  variantId: line.variantId,
  sku: line.sku,
  title: `${line.productName} · ${line.description}`,
  supply: line.supply,
  offer: line.offer,
  available: null,
  referenceCents: line.unitPriceCents,
  quantity: String(line.quantity),
  price: centsToEurosInput(line.unitPriceCents),
  discount: line.discountCents ? centsToEurosInput(line.discountCents) : "",
  briefing: line.briefing ?? "",
  personalization: line.personalization ?? "",
});

/** Sum of the lines that parse; invalid ones are skipped (the server reports them on save). */
export const linesTotal = (lines: EditorLine[]) =>
  lines.reduce((sum, line) => {
    const quantity = Number(line.quantity);
    const price = parseEurosToCents(line.price);
    const discount = parseEurosToCents(line.discount) ?? 0;
    if (!Number.isInteger(quantity) || typeof price !== "number") return sum;
    return sum + quantity * price - (typeof discount === "number" ? discount : 0);
  }, 0);

/** Lines as the server expects them; price and discount are only sent when the user may set them. */
export const linesToItems = (lines: EditorLine[], can: { price: boolean; discount: boolean }) =>
  lines.map((line) => {
    const price = parseEurosToCents(line.price);
    const discount = parseEurosToCents(line.discount);
    return {
      variantId: line.variantId,
      quantity: Number(line.quantity),
      ...(can.price || price !== line.referenceCents
        ? { unitPriceCents: price ?? Number.NaN }
        : {}),
      ...(can.discount
        ? { discountCents: discount === undefined ? Number.NaN : (discount ?? 0) }
        : {}),
      briefing: line.briefing,
      personalization: line.personalization,
    };
  });
