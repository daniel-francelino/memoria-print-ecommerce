import type {
  OrderDeliveryAddress,
  OrderPayment,
} from "@/lib/site/shop/account/account-orders-types";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";

type DetailTexts = ShopTexts["account"]["orderDetail"];

export const PaymentMethod = {
  Card: "card",
  Mbway: "mbway",
  Transfer: "transfer",
  Other: "other",
} as const;

export const paymentMethodLabel = (method: string | null, texts: DetailTexts): string => {
  const labels = texts.paymentMethods;
  if (method === PaymentMethod.Card) return labels.card;
  if (method === PaymentMethod.Mbway) return labels.mbway;
  if (method === PaymentMethod.Transfer) return labels.transfer;
  return labels.other;
};

export const paymentDetail = (payment: OrderPayment, texts: DetailTexts): string | null => {
  if (!payment.last4) return null;
  return texts.paymentCard(
    payment.brand ?? paymentMethodLabel(payment.method, texts),
    payment.last4,
  );
};

export const addressLines = (address: OrderDeliveryAddress, countryName: string): string[] =>
  [
    address.name,
    address.line1,
    address.line2,
    `${address.postalCode} ${address.city}`.trim(),
    address.region,
    countryName,
  ].filter((line): line is string => Boolean(line && line.trim()));

export const countryNameOf = (code: string, language: string): string => {
  try {
    return new Intl.DisplayNames([language], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
};

export const showTax = (taxCents: number): boolean => taxCents > 0;
