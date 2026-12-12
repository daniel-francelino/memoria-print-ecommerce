import {
  ShippingQuoteStatus,
  type ShippingOption,
  type ShippingQuoteView,
  type ShippingUnavailableReason,
} from "@/lib/site/shop/shipping-quote-types";

export const ShippingOptionsKind = {
  Off: "off",
  Loading: "loading",
  Error: "error",
  Unavailable: "unavailable",
  Ready: "ready",
} as const;
export type ShippingOptionsKind = (typeof ShippingOptionsKind)[keyof typeof ShippingOptionsKind];

export type ShippingOptionsState =
  | { kind: typeof ShippingOptionsKind.Off }
  | { kind: typeof ShippingOptionsKind.Loading }
  | { kind: typeof ShippingOptionsKind.Error }
  | { kind: typeof ShippingOptionsKind.Unavailable; reason: ShippingUnavailableReason }
  | { kind: typeof ShippingOptionsKind.Ready; currency: string; options: ShippingOption[] };

export type ShippingSelection = { method: string; shippingCents: number };

export type ShippingPriceChange = { previousCents: number; currentCents: number };

export const SummaryShippingKind = {
  Selected: "selected",
  Pending: "pending",
  Unavailable: "unavailable",
} as const;

export type SummaryShipping =
  | { kind: typeof SummaryShippingKind.Selected; cents: number }
  | { kind: typeof SummaryShippingKind.Pending }
  | { kind: typeof SummaryShippingKind.Unavailable };

export const cheapestOptionOf = (options: readonly ShippingOption[]): ShippingOption | null =>
  options.reduce<ShippingOption | null>(
    (best, option) => (best === null || option.shippingCents < best.shippingCents ? option : best),
    null,
  );

export const activeOptionOf = (
  options: readonly ShippingOption[],
  method: string | null,
): ShippingOption | null =>
  options.find((option) => option.method === method) ?? cheapestOptionOf(options);

export const shippingStateOf = (
  enabled: boolean,
  query: { isPending: boolean; isError: boolean; data?: ShippingQuoteView | undefined },
): ShippingOptionsState => {
  if (!enabled) return { kind: ShippingOptionsKind.Off };
  if (query.isError) return { kind: ShippingOptionsKind.Error };
  const quote = query.data;
  if (query.isPending || !quote) return { kind: ShippingOptionsKind.Loading };
  if (quote.status === ShippingQuoteStatus.Disabled) return { kind: ShippingOptionsKind.Off };
  if (quote.status === ShippingQuoteStatus.Unavailable) {
    return { kind: ShippingOptionsKind.Unavailable, reason: quote.reason };
  }
  return { kind: ShippingOptionsKind.Ready, currency: quote.currency, options: quote.options };
};

export const selectionOf = (
  state: ShippingOptionsState,
  method: string | null,
): ShippingSelection | null => {
  if (state.kind !== ShippingOptionsKind.Ready) return null;
  const option = activeOptionOf(state.options, method);
  return option ? { method: option.method, shippingCents: option.shippingCents } : null;
};

export const isShippingBlocking = (
  state: ShippingOptionsState,
  priceChange: ShippingPriceChange | null,
): boolean =>
  state.kind !== ShippingOptionsKind.Off &&
  (state.kind !== ShippingOptionsKind.Ready || priceChange !== null);

export const summaryShippingOf = (
  state: ShippingOptionsState,
  selection: ShippingSelection | null,
): SummaryShipping | undefined => {
  if (state.kind === ShippingOptionsKind.Off) return undefined;
  if (selection) return { kind: SummaryShippingKind.Selected, cents: selection.shippingCents };
  if (state.kind === ShippingOptionsKind.Loading) return { kind: SummaryShippingKind.Pending };
  return { kind: SummaryShippingKind.Unavailable };
};
