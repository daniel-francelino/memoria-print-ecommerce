import type { ZodIssue } from "zod";
import { useRef, useState, type FormEvent, type HTMLAttributes, type ReactNode } from "react";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { ShopPhoneField } from "@/components/site/shop/shop-phone-field";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { CheckoutAddressCard } from "@/components/site/shop/checkout-address-card";
import { CountrySelect } from "@/components/site/shop/country-select";
import { CheckoutItems } from "@/components/site/shop/checkout-items";
import { CheckoutShippingOptions } from "@/components/site/shop/checkout-shipping-options";
import { CheckoutSubmit } from "@/components/site/shop/checkout-submit";
import { useShippingOptions } from "@/components/site/shop/use-shipping-options";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { shopStickyTopClass } from "@/components/site/shop/shop-styles";
import {
  ADDRESS_CITY_MAX,
  ADDRESS_LINE_MAX,
  ADDRESS_NAME_MAX,
  ADDRESS_POSTAL_MAX,
  ADDRESS_REGION_MAX,
  isRegionRequired,
  type RecipientNames,
} from "@/lib/shared/address/recipient-rules";
import { addressIssueMessage } from "@/lib/site/shop/account/address-form-errors";
import { initialProfileValues, type PhoneEdit } from "@/lib/site/shop/account/account-profile-form";
import type { AccountProfile } from "@/lib/site/shop/account/account-profile-types";
import {
  ACCOUNT_ADDRESSES_MAX,
  accountAddressInputSchema,
  type AccountAddress,
  type AccountAddressInput,
} from "@/lib/site/shop/account/account-addresses-types";
import {
  EMPTY_PROFILE,
  isPhoneValid,
  defaultAddressOf,
  prefillCandidates,
  prefillOnlyOtherCountries,
  prefillValuesOf,
  recipientLabelOf,
  profileSaveOf,
  recipientNamesOf,
  shouldHideRecipientFields,
  shouldOfferProfileSave,
} from "@/lib/site/shop/checkout-prefill";
import {
  isShippingBlocking,
  completeAddressOf,
  selectionOf,
  shipmentOf,
  summaryShippingOf,
  type ShippingPriceChange,
  type ShippingShipment,
  type SummaryShipping,
} from "@/lib/site/shop/checkout-shipping";
import { buildPhone } from "@/lib/shared/phone";
import { settleWithin } from "@/lib/site/shop/settle-within";
import type { Language } from "@/lib/shared/content/types";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import {
  CHECKOUT_FIELD_KEYS,
  type CheckoutFieldKey,
  type ShopTexts,
} from "@/lib/site/shop/shop-texts";
import {
  ATTEMPT_EXPIRED_DIAGNOSTIC,
  checkoutStartSchema,
  type CheckoutStart,
} from "@/lib/site/shop/checkout-types";
import type { CartItem } from "@/lib/site/shop/cart-types";
import type { CheckoutOutcome } from "@/lib/site/shop/checkout";
import type { CurrentTerms } from "@/lib/site/shop/terms.functions";
import { thanksPath } from "@/lib/shared/content/store-paths";

const CHECKBOX_CLASS = "mt-3.5";
const SAVE_PROFILE_ID = "checkout-save-profile";
const SAVE_PROFILE_LABEL_ID = "checkout-save-profile-label";
const SAVE_ADDRESS_ID = "checkout-save-address";
const SAVE_ADDRESS_LABEL_ID = "checkout-save-address-label";
const SAVE_WAIT_MS = 1500;
const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";
const OPTIONAL_FIELDS: ReadonlySet<FieldName> = new Set(["line2"]);
const RECIPIENT_FIELDS: readonly FieldName[] = ["firstName", "lastName"];
const PHONE_FIELD_NAME = "phone";

type FieldName = CheckoutFieldKey;
type Values = Record<FieldName, string>;

const EMPTY_VALUES: Values = {
  firstName: "",
  lastName: "",
  line1: "",
  line2: "",
  postalCode: "",
  city: "",
  region: "",
};

const AUTOCOMPLETE: Record<FieldName, string> = {
  firstName: "given-name",
  lastName: "family-name",
  line1: "address-line1",
  line2: "address-line2",
  postalCode: "postal-code",
  city: "address-level2",
  region: "address-level1",
};

const FIELD_TYPE: Record<FieldName, string> = {
  firstName: "text",
  lastName: "text",
  line1: "text",
  line2: "text",
  postalCode: "text",
  city: "text",
  region: "text",
};

const INPUT_MODE: Record<FieldName, HTMLAttributes<HTMLInputElement>["inputMode"]> = {
  firstName: "text",
  lastName: "text",
  line1: "text",
  line2: "text",
  postalCode: "text",
  city: "text",
  region: "text",
};

const ENTER_KEY_HINT: Record<FieldName, HTMLAttributes<HTMLInputElement>["enterKeyHint"]> = {
  firstName: "next",
  lastName: "next",
  line1: "next",
  line2: "next",
  postalCode: "next",
  city: "next",
  region: "done",
};

const MAX_LENGTH: Partial<Record<FieldName, number>> = {
  firstName: ADDRESS_NAME_MAX,
  lastName: ADDRESS_NAME_MAX,
  line1: ADDRESS_LINE_MAX,
  line2: ADDRESS_LINE_MAX,
  postalCode: ADDRESS_POSTAL_MAX,
  city: ADDRESS_CITY_MAX,
  region: ADDRESS_REGION_MAX,
};

const maxLengthOf = (name: FieldName) => MAX_LENGTH[name];

const optional = (value: string) => (value.trim() ? value : undefined);

const buildInput = (
  values: Values,
  country: string,
  terms: CurrentTerms,
  attemptId: string,
  language: Language,
  customer: { phone: string },
  shipment: ShippingShipment | undefined,
): unknown => ({
  attemptId,
  language,
  termsVersionId: terms.id,
  termsAccepted: true,
  customer: { phone: optional(customer.phone) },
  shipTo: {
    firstName: values.firstName,
    lastName: values.lastName,
    line1: values.line1,
    line2: optional(values.line2),
    city: values.city,
    region: optional(values.region),
    postalCode: values.postalCode,
    country,
  },
  ...(shipment ? { shipment } : {}),
});

const isFieldName = (value: string): value is FieldName =>
  (CHECKOUT_FIELD_KEYS as readonly string[]).includes(value);

const errorsOf = (error: { issues: ZodIssue[] }, texts: ShopTexts, values: Values) => {
  const errors: Partial<Record<FieldName, string>> = {};
  for (const issue of error.issues) {
    const leaf = String(issue.path[issue.path.length - 1]);
    if (!isFieldName(leaf) || errors[leaf]) continue;
    const empty = values[leaf].trim() === "";
    errors[leaf] =
      leaf === "postalCode" && empty
        ? texts.checkout.postalCodeRequired
        : addressIssueMessage(issue, texts.addresses.errors, texts.checkout.invalidField);
  }
  return { errors };
};

const isStripeUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === STRIPE_CHECKOUT_HOST;
  } catch {
    return false;
  }
};

const focusId = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

const focusPhone = () =>
  requestAnimationFrame(() => document.getElementsByName(PHONE_FIELD_NAME)[0]?.focus());

const FIELD_ORDER = CHECKOUT_FIELD_KEYS;
const DELIVERY_FIELDS: readonly FieldName[] = FIELD_ORDER.filter(
  (name) => !RECIPIENT_FIELDS.includes(name),
);
const FULL_WIDTH_FIELDS: ReadonlySet<FieldName> = new Set(["line1", "line2", "region"]);
const SECTION_CLASS = "bg-areia-clara";
const GRID_CLASS = "grid gap-4 sm:grid-cols-2";
const NO_ADDRESSES: readonly AccountAddress[] = [];

export function CheckoutForm({
  country,
  countryName,
  items,
  currency,
  terms,
  savedAddresses = NO_ADDRESSES,
  profile = EMPTY_PROFILE,
  onSaveProfile,
  onSaveAddress,
  submitBlocked = false,
  quoteEnabled = true,
  shippingPriceChange = null,
  onConfirmShippingChange,
  onSubmit,
  summary,
}: {
  country: string;
  countryName: string;
  items: CartItem[];
  currency: string;
  terms: CurrentTerms | null;
  savedAddresses?: readonly AccountAddress[];
  profile?: AccountProfile;
  onSaveProfile?: ((profile: AccountProfile) => Promise<boolean>) | undefined;
  onSaveAddress?: ((input: AccountAddressInput) => Promise<boolean>) | undefined;
  submitBlocked?: boolean;
  quoteEnabled?: boolean;
  shippingPriceChange?: ShippingPriceChange | null;
  onConfirmShippingChange?: (() => void) | undefined;
  onSubmit: (input: CheckoutStart) => Promise<CheckoutOutcome>;
  summary: (action: ReactNode, shipping: SummaryShipping | undefined) => ReactNode;
}) {
  const allTexts = useShopTexts();
  const language = useShopLanguage();
  const texts = allTexts.checkout;
  const flow = allTexts.payFlow;
  const [values, setValues] = useState<Values>(EMPTY_VALUES);
  const [nameEdit, setNameEdit] = useState<RecipientNames | null>(null);
  const showPhone = profile.phone === null;
  const [phoneEdit, setPhoneEdit] = useState<PhoneEdit>(() => {
    const initial = initialProfileValues(profile, country);
    return { country: initial.country, national: "" };
  });
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const phoneValue = buildPhone(phoneEdit.national, phoneEdit.country);
  const [choice, setChoice] = useState<string | null>(null);
  const candidates = prefillCandidates(savedAddresses, country);
  const selected =
    choice === null
      ? defaultAddressOf(candidates)
      : (candidates.find((a) => a.id === choice) ?? null);
  const names = nameEdit ?? recipientNamesOf(profile);
  const hideRecipient = shouldHideRecipientFields(profile, nameEdit !== null);
  const offerSave = shouldOfferProfileSave(profile, onSaveProfile !== undefined);
  const [saveChecked, setSaveChecked] = useState(true);
  const [saveFailed, setSaveFailed] = useState(false);
  const profileSaved = useRef(false);
  const saveInFlight = useRef<Promise<boolean> | null>(null);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [chosenCountry, setChosenCountry] = useState(country);
  const [countryError, setCountryError] = useState<string | undefined>();
  const [saveAddressChoice, setSaveAddressChoice] = useState<boolean | null>(null);
  const addressSaved = useRef(false);
  const offerSaveAddress =
    !selected && onSaveAddress !== undefined && savedAddresses.length < ACCOUNT_ADDRESSES_MAX;
  const saveAddressChecked = saveAddressChoice ?? savedAddresses.length === 0;
  const [shippingChoice, setShippingChoice] = useState<string | null>(null);
  const quoteAddress = completeAddressOf(
    selected
      ? { ...prefillValuesOf(selected), ...names, country: selected.country }
      : { ...values, ...names, country: chosenCountry },
  );
  const quote = useShippingOptions({ address: quoteAddress, enabled: quoteEnabled });
  const shippingSelection = selectionOf(quote.state, shippingChoice);
  const shippingBlocked = isShippingBlocking(quote.state, shippingPriceChange);
  const formBlocked = submitBlocked || shippingBlocked;
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef({ key: "", id: "" });

  const attemptFor = (key: string) => {
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    return attempt.current.id;
  };

  const startProfileSave = (): Promise<boolean> => {
    if (saveInFlight.current) return saveInFlight.current;
    const payload =
      offerSave && saveChecked && !profileSaved.current
        ? profileSaveOf(
            { firstName: names.firstName, lastName: names.lastName, phone: phoneValue },
            profile,
            phoneEdit.country,
          )
        : null;
    if (!payload || !onSaveProfile) return Promise.resolve(true);
    const started = onSaveProfile(payload)
      .catch(() => false)
      .then((saved) => {
        profileSaved.current ||= saved;
        saveInFlight.current = null;
        return saved;
      });
    saveInFlight.current = started;
    return started;
  };

  const noteSave = async (save: Promise<boolean>) => {
    if (!(await settleWithin(save, SAVE_WAIT_MS, true))) setSaveFailed(true);
  };

  const saveAddressOnce = async (address: AccountAddressInput) => {
    if (!onSaveAddress || addressSaved.current) return;
    const saved = await settleWithin(onSaveAddress(address), SAVE_WAIT_MS, false);
    addressSaved.current ||= saved;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || formBlocked) return;
    setMessage(null);
    if (!terms) return setMessage(texts.termsUnavailable);
    const shipValues = {
      ...(selected ? { ...values, ...prefillValuesOf(selected) } : values),
      ...names,
    };
    const customer = {
      phone: showPhone ? phoneValue : (profile.phone ?? ""),
    };
    const shipCountry = selected ? selected.country : chosenCountry;
    const countryProblem =
      shipCountry.toUpperCase() === country.toUpperCase()
        ? undefined
        : texts.countryMismatch(countryName);
    const key = JSON.stringify([shipValues, customer, shipCountry, terms.id, shippingSelection]);
    const parsed = checkoutStartSchema.safeParse(
      buildInput(
        shipValues,
        shipCountry,
        terms,
        attemptFor(key),
        language,
        customer,
        shipmentOf(shippingSelection),
      ),
    );
    const found = parsed.success ? null : errorsOf(parsed.error, allTexts, shipValues);
    const phoneProblem =
      showPhone && !isPhoneValid(phoneValue, phoneEdit.country)
        ? allTexts.account.settings.profile.phoneInvalid
        : undefined;
    setErrors(found?.errors ?? {});
    setPhoneError(phoneProblem);
    setCountryError(countryProblem);
    const invalid = !parsed.success || Boolean(phoneProblem) || Boolean(countryProblem);
    if (invalid) setMessage(texts.formInvalid);
    const first = FIELD_ORDER.find((name) => found?.errors[name]);
    if (invalid && phoneProblem && !first) return focusPhone();
    if (invalid) {
      return focusId(first ? `checkout-${first}` : "checkout-form-alert");
    }
    setBusy(true);
    setSaveFailed(false);
    const save = startProfileSave();
    const addressPayload =
      offerSaveAddress && saveAddressChecked
        ? accountAddressInputSchema.safeParse(parsed.data.shipTo)
        : null;
    const settleSaves = async () => {
      await settleWithin(save, SAVE_WAIT_MS, true);
      if (addressPayload?.success) await saveAddressOnce(addressPayload.data);
    };
    try {
      const outcome = await onSubmit(parsed.data);
      if (outcome.ok && outcome.url === null) {
        await settleSaves();
        return window.location.assign(thanksPath(language));
      }
      if (outcome.ok && outcome.url !== null && isStripeUrl(outcome.url)) {
        await settleSaves();
        return window.location.assign(outcome.url);
      }
      const expired =
        !outcome.ok && "diagnostic" in outcome && outcome.diagnostic === ATTEMPT_EXPIRED_DIAGNOSTIC;
      if (expired) attempt.current = { key: "", id: "" };
      setMessage(
        outcome.ok ? texts.genericError : expired ? texts.attemptExpired : outcome.message,
      );
      focusId("checkout-form-alert");
      void noteSave(save);
    } catch {
      setMessage(texts.genericError);
      focusId("checkout-form-alert");
      void noteSave(save);
    } finally {
      setBusy(false);
    }
  };

  const regionRequired = isRegionRequired(selected ? selected.country : chosenCountry);
  const isRequired = (name: FieldName) =>
    !OPTIONAL_FIELDS.has(name) && (name !== "region" || regionRequired);
  const fieldOf = (name: FieldName) => (
    <CheckoutField
      key={name}
      name={name}
      wrapperClassName={FULL_WIDTH_FIELDS.has(name) ? "sm:col-span-2" : undefined}
      label={name === "region" && regionRequired ? texts.regionRequiredLabel : texts.fields[name]}
      maxLength={maxLengthOf(name)}
      type={FIELD_TYPE[name]}
      inputMode={INPUT_MODE[name]}
      enterKeyHint={ENTER_KEY_HINT[name]}
      autoComplete={AUTOCOMPLETE[name]}
      required={isRequired(name)}
      value={RECIPIENT_FIELDS.includes(name) ? names[name as keyof RecipientNames] : values[name]}
      error={errors[name]}
      onChange={(event) => {
        if (RECIPIENT_FIELDS.includes(name)) {
          setNameEdit({ ...names, [name]: event.target.value });
        } else {
          setValues({ ...values, [name]: event.target.value });
        }
      }}
    />
  );

  return (
    <form
      onSubmit={submit}
      aria-busy={busy}
      className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start"
      noValidate
    >
      <div className="flex min-w-0 flex-col gap-6">
        {showPhone || offerSave ? (
          <FieldGroup
            legend={flow.contactTitle}
            variant="boxed"
            disabled={busy}
            className={SECTION_CLASS}
            bodyClassName={GRID_CLASS}
          >
            {showPhone ? (
              <div className="sm:col-span-2">
                <ShopPhoneField
                  name={PHONE_FIELD_NAME}
                  label={allTexts.account.settings.profile.phone}
                  countryLabel={allTexts.account.settings.profile.phoneCountry}
                  country={phoneEdit.country}
                  value={phoneEdit.national}
                  onChange={(next) => {
                    setPhoneEdit(next);
                    setPhoneError(undefined);
                  }}
                  error={phoneError}
                />
              </div>
            ) : null}
            {offerSave ? (
              <label
                htmlFor={SAVE_PROFILE_ID}
                className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-tinta-suave sm:col-span-2"
              >
                <Checkbox
                  id={SAVE_PROFILE_ID}
                  aria-labelledby={SAVE_PROFILE_LABEL_ID}
                  className={CHECKBOX_CLASS}
                  checked={saveChecked}
                  onCheckedChange={(value) => setSaveChecked(value === true)}
                />
                <span id={SAVE_PROFILE_LABEL_ID} className="flex flex-1 flex-col py-3">
                  <span>{texts.saveToAccount}</span>
                  <span>{texts.saveToAccountHint}</span>
                </span>
              </label>
            ) : null}
          </FieldGroup>
        ) : null}
        <FieldGroup
          legend={flow.deliveryTitle}
          variant="boxed"
          disabled={busy}
          className={SECTION_CLASS}
          bodyClassName={GRID_CLASS}
        >
          {candidates.length > 0 ? (
            <CheckoutAddressCard
              addresses={candidates}
              selected={selected}
              recipient={recipientLabelOf(names)}
              countryName={countryName}
              onSelect={(id) => {
                setChoice(id);
                setNameEdit(null);
                setErrors({});
              }}
            />
          ) : null}
          {prefillOnlyOtherCountries(savedAddresses, country) ? (
            <p className="text-sm text-tinta-suave sm:col-span-2">
              {allTexts.checkoutAddresses.otherCountry}
            </p>
          ) : null}
          {hideRecipient ? null : RECIPIENT_FIELDS.map(fieldOf)}
          {selected ? null : DELIVERY_FIELDS.map(fieldOf)}
          {selected ? null : (
            <div className="sm:col-span-2">
              <CountrySelect
                name="country"
                value={chosenCountry}
                onChange={(code) => {
                  setChosenCountry(code);
                  setCountryError(undefined);
                }}
                marketCode={country}
                required
                disabled={busy}
                error={countryError}
              />
            </div>
          )}
          {offerSaveAddress ? (
            <label
              htmlFor={SAVE_ADDRESS_ID}
              className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-tinta-suave sm:col-span-2"
            >
              <Checkbox
                id={SAVE_ADDRESS_ID}
                aria-labelledby={SAVE_ADDRESS_LABEL_ID}
                className={CHECKBOX_CLASS}
                checked={saveAddressChecked}
                onCheckedChange={(value) => setSaveAddressChoice(value === true)}
              />
              <span id={SAVE_ADDRESS_LABEL_ID} className="flex-1 py-3">
                {texts.saveAddress}
              </span>
            </label>
          ) : null}
        </FieldGroup>
        <CheckoutShippingOptions
          state={quote.state}
          selectedMethod={shippingChoice}
          onSelect={setShippingChoice}
          onRetry={quote.refetch}
          priceChange={shippingPriceChange}
          onConfirmChange={onConfirmShippingChange}
          disabled={busy}
        />
        <CheckoutItems items={items} currency={currency} />
        {message ? (
          <p
            id="checkout-form-alert"
            tabIndex={-1}
            role="alert"
            className="text-sm text-terracota-escura"
          >
            {message}
          </p>
        ) : null}
        <p role="status" className={saveFailed ? "text-sm text-tinta-suave" : "sr-only"}>
          {saveFailed ? texts.saveToAccountFailed : null}
        </p>
        <CheckoutSubmit busy={busy} disabled={busy || formBlocked || !terms} />
      </div>
      <div className={cn("order-first lg:order-last lg:sticky", shopStickyTopClass)}>
        {summary(
          <CheckoutSubmit busy={busy} disabled={busy || formBlocked || !terms} />,
          summaryShippingOf(quote.state, shippingSelection),
        )}
      </div>
    </form>
  );
}
