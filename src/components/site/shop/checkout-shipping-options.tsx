import { FieldGroup } from "@/components/shared/admin/field-group";
import { ShopError } from "@/components/site/shop/shop-states";
import {
  shopButtonContentClass,
  shopRadioClass,
  shopSkeletonClass,
  siteFocusRingClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import {
  activeOptionOf,
  deliveryDateOf,
  ShippingOptionsKind,
  type ShippingOptionsState,
  type ShippingPriceChange,
} from "@/lib/site/shop/checkout-shipping";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  ShippingUnavailableReason,
  type ShippingOption,
} from "@/lib/site/shop/shipping-quote-types";

const RADIO_NAME = "shipping-method";
const SKELETON_ROWS = [0, 1];
const SECTION_CLASS = "bg-areia-clara pt-4";

const etaOf = (option: ShippingOption, texts: ShopTexts["shipping"]) => {
  const max = option.etaMax ?? option.etaMin;
  if (max === null) return null;
  return option.etaMin === null ? texts.etaUpTo(max) : texts.eta(option.etaMin, max);
};

const unavailableMessage = (reason: ShippingUnavailableReason, texts: ShopTexts["shipping"]) => {
  if (reason === ShippingUnavailableReason.NoSingleQuote) return texts.noSingleQuote;
  if (reason === ShippingUnavailableReason.CartBlocked) return texts.cartBlocked;
  return texts.unavailable;
};

function ShippingSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-3">
        {SKELETON_ROWS.map((row) => (
          <div
            key={row}
            className="flex min-h-11 items-center justify-between gap-4 rounded-md border border-borda px-3 py-2"
          >
            <div className="flex flex-1 flex-col gap-2">
              <div className={cn(shopSkeletonClass, "h-4 w-1/2")} />
              <div className={cn(shopSkeletonClass, "h-3 w-1/3")} />
            </div>
            <div className={cn(shopSkeletonClass, "h-4 w-14")} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CheckoutShippingOptions({
  state,
  selectedMethod,
  onSelect,
  onRetry,
  priceChange = null,
  onConfirmChange,
  disabled = false,
}: {
  state: ShippingOptionsState;
  selectedMethod: string | null;
  onSelect: (method: string) => void;
  onRetry: () => void;
  priceChange?: ShippingPriceChange | null;
  onConfirmChange?: (() => void) | undefined;
  disabled?: boolean;
}) {
  const allTexts = useShopTexts();
  const language = useShopLanguage();
  const texts = allTexts.shipping;
  if (state.kind === ShippingOptionsKind.Off) return null;

  const body = (() => {
    if (state.kind === ShippingOptionsKind.NeedsAddress) {
      return (
        <p role="status" className="text-sm text-tinta-suave">
          {texts.needsAddress}
        </p>
      );
    }
    if (state.kind === ShippingOptionsKind.Loading)
      return <ShippingSkeleton label={texts.loading} />;
    if (state.kind === ShippingOptionsKind.Error) {
      return <ShopError message={texts.error} onRetry={onRetry} />;
    }
    if (state.kind === ShippingOptionsKind.Unavailable) {
      return <ShopError message={unavailableMessage(state.reason, texts)} onRetry={onRetry} />;
    }
    const active = activeOptionOf(state.options, selectedMethod);
    const today = new Date();
    return (
      <div className="flex flex-col gap-3">
        {priceChange ? (
          <div role="alert" className="flex flex-col items-start gap-2 text-sm">
            <p className="text-terracota-escura">{texts.confirmChanged}</p>
            <p className="text-tinta">
              {texts.priceChanged(
                formatMoney(priceChange.previousCents, state.currency),
                formatMoney(priceChange.currentCents, state.currency),
              )}
            </p>
            <button
              type="button"
              onClick={onConfirmChange}
              className={siteButtonClass("sm", shopButtonContentClass)}
            >
              {texts.confirmButton}
            </button>
          </div>
        ) : null}
        <div role="radiogroup" aria-label={texts.optionsLabel} className="flex flex-col gap-3">
          {state.options.map((option, index) => {
            const eta = etaOf(option, texts);
            const delivery = deliveryDateOf(option, today, language);
            const checked = option.method === active?.method;
            const id = `${RADIO_NAME}-${index}`;
            return (
              <label
                key={option.method}
                htmlFor={id}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm",
                  checked ? "border-tinta" : "border-borda",
                )}
              >
                <input
                  id={id}
                  type="radio"
                  name={RADIO_NAME}
                  value={option.method}
                  checked={checked}
                  onChange={() => onSelect(option.method)}
                  className={cn(shopRadioClass, siteFocusRingClass)}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium text-tinta">
                    {option.name ?? texts.fallbackName(index + 1)}
                  </span>
                  {eta ? <span className="text-tinta-suave">{eta}</span> : null}
                  {delivery ? (
                    <span className="text-tinta-suave">{texts.delivery(delivery)}</span>
                  ) : null}
                </span>
                <span className="font-semibold tabular-nums text-tinta">
                  {formatMoney(option.shippingCents, state.currency)}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  })();

  return (
    <FieldGroup
      legend={texts.title}
      variant="boxed"
      disabled={disabled}
      className={SECTION_CLASS}
      bodyClassName="grid gap-4"
    >
      {body}
    </FieldGroup>
  );
}
