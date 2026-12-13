import type { Language } from "@/lib/shared/content/types";
import { isRegionRequired } from "@/lib/shared/address/recipient-rules";
import {
  ShippingQuoteStatus,
  type ShippingOption,
  type ShippingQuoteView,
  type ShippingUnavailableReason,
} from "@/lib/site/shop/shipping-quote-types";

export const ShippingOptionsKind = {
  Off: "off",
  NeedsAddress: "needs_address",
  Loading: "loading",
  Error: "error",
  Unavailable: "unavailable",
  Ready: "ready",
} as const;
export type ShippingOptionsKind = (typeof ShippingOptionsKind)[keyof typeof ShippingOptionsKind];

export type ShippingOptionsState =
  | { kind: typeof ShippingOptionsKind.Off }
  | { kind: typeof ShippingOptionsKind.NeedsAddress }
  | { kind: typeof ShippingOptionsKind.Loading }
  | { kind: typeof ShippingOptionsKind.Error }
  | { kind: typeof ShippingOptionsKind.Unavailable; reason: ShippingUnavailableReason }
  | { kind: typeof ShippingOptionsKind.Ready; currency: string; options: ShippingOption[] };

export type ShippingSelection = { method: string; shippingCents: number };

export type ShippingShipment = { method: string; expectedShippingCents: number };

export type ShippingAddress = {
  country: string;
  firstName: string;
  lastName: string;
  line1: string;
  city: string;
  postalCode: string;
  region?: string;
};

export const shipmentOf = (selection: ShippingSelection | null): ShippingShipment | undefined =>
  selection
    ? { method: selection.method, expectedShippingCents: selection.shippingCents }
    : undefined;

const filled = (value: string | undefined) => (value ?? "").trim();

export const completeAddressOf = (address: ShippingAddress): ShippingAddress | null => {
  const firstName = filled(address.firstName);
  const lastName = filled(address.lastName);
  const line1 = filled(address.line1);
  const city = filled(address.city);
  const postalCode = filled(address.postalCode);
  if (!firstName || !lastName || !line1 || !city || !postalCode || !filled(address.country)) {
    return null;
  }
  const region = filled(address.region);
  if (isRegionRequired(address.country) && !region) return null;
  return {
    country: address.country,
    firstName,
    lastName,
    line1,
    city,
    postalCode,
    ...(region ? { region } : {}),
  };
};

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
  mode: { enabled: boolean; hasAddress: boolean },
  query: { isPending: boolean; isError: boolean; data?: ShippingQuoteView | undefined },
): ShippingOptionsState => {
  if (!mode.enabled) return { kind: ShippingOptionsKind.Off };
  if (!mode.hasAddress) return { kind: ShippingOptionsKind.NeedsAddress };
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
  state.kind !== ShippingOptionsKind.NeedsAddress &&
  state.kind !== ShippingOptionsKind.Error &&
  (state.kind !== ShippingOptionsKind.Ready || priceChange !== null);

export const summaryShippingOf = (
  state: ShippingOptionsState,
  selection: ShippingSelection | null,
): SummaryShipping | undefined => {
  if (state.kind === ShippingOptionsKind.Off) return undefined;
  if (state.kind === ShippingOptionsKind.NeedsAddress) return undefined;
  if (selection) return { kind: SummaryShippingKind.Selected, cents: selection.shippingCents };
  if (state.kind === ShippingOptionsKind.Loading) return { kind: SummaryShippingKind.Pending };
  return { kind: SummaryShippingKind.Unavailable };
};

const SATURDAY = 6;
const SUNDAY = 0;

export const addBusinessDays = (today: Date, businessDays: number): Date => {
  const result = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let remaining = Math.max(0, Math.floor(businessDays));
  while (remaining > 0) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== SATURDAY && day !== SUNDAY) remaining -= 1;
  }
  return result;
};

const DATE_LOCALES: Record<Language, string> = { pt: "pt-PT", en: "en-GB", es: "es" };

export const deliveryDateOf = (
  option: Pick<ShippingOption, "etaMin" | "etaMax">,
  today: Date,
  language: Language,
): string | null => {
  const days = option.etaMax ?? option.etaMin;
  if (days === null) return null;
  return new Intl.DateTimeFormat(DATE_LOCALES[language], {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(addBusinessDays(today, days));
};
