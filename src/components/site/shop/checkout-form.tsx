import { useRef, useState, type FormEvent, type HTMLAttributes } from "react";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { ShopPhoneField } from "@/components/site/shop/shop-phone-field";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import {
  shopButtonContentClass,
  shopControlClass,
  shopInlineLinkClass,
} from "@/components/site/shop/shop-styles";
import { initialProfileValues, type PhoneEdit } from "@/lib/site/shop/account/account-profile-form";
import type { AccountProfile } from "@/lib/site/shop/account/account-profile-types";
import type { AccountAddress } from "@/lib/site/shop/account/account-addresses-types";
import {
  EMPTY_PROFILE,
  isPhoneValid,
  pickAddress,
  pickedAfterEdit,
  prefillCandidates,
  prefillLabelOf,
  prefillOnlyOtherCountries,
  prefillTitleOf,
  profileNameOf,
  profileSaveOf,
  shouldOfferProfileSave,
} from "@/lib/site/shop/checkout-prefill";
import { buildPhone } from "@/lib/shared/phone";
import { settleWithin } from "@/lib/site/shop/settle-within";
import type { Language } from "@/lib/shared/content/types";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  CHECKOUT_FIELD_KEYS,
  type CheckoutFieldKey,
  type ShopTexts,
} from "@/lib/site/shop/shop-texts";
import { checkoutStartSchema, type CheckoutStart } from "@/lib/site/shop/checkout-types";
import type { CheckoutOutcome } from "@/lib/site/shop/checkout";
import type { CurrentTerms } from "@/lib/site/shop/terms.functions";
import { LegalPage, localizedLegalPath } from "@/lib/shared/legal-paths";
import { thanksPath } from "@/lib/shared/content/store-paths";

const TERMS_ERROR_ID = "checkout-terms-error";
const TERMS_FIELD_ID = "checkout-terms";
const TERMS_LABEL_ID = "checkout-terms-label";
const TERMS_CHECKBOX_CLASS = "mt-3.5";
const SAVE_PROFILE_ID = "checkout-save-profile";
const SAVE_PROFILE_LABEL_ID = "checkout-save-profile-label";
const SAVE_WAIT_MS = 1500;
const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";
const OPTIONAL_FIELDS: ReadonlySet<FieldName> = new Set(["line2", "region"]);
const PHONE_FIELD_NAME = "phone";

type FieldName = CheckoutFieldKey;
type Values = Record<FieldName, string>;

const EMPTY_VALUES: Values = {
  name: "",
  line1: "",
  line2: "",
  postalCode: "",
  city: "",
  region: "",
};

const AUTOCOMPLETE: Record<FieldName, string> = {
  name: "name",
  line1: "address-line1",
  line2: "address-line2",
  postalCode: "postal-code",
  city: "address-level2",
  region: "address-level1",
};

const FIELD_TYPE: Record<FieldName, string> = {
  name: "text",
  line1: "text",
  line2: "text",
  postalCode: "text",
  city: "text",
  region: "text",
};

const INPUT_MODE: Record<FieldName, HTMLAttributes<HTMLInputElement>["inputMode"]> = {
  name: "text",
  line1: "text",
  line2: "text",
  postalCode: "text",
  city: "text",
  region: "text",
};

const ENTER_KEY_HINT: Record<FieldName, HTMLAttributes<HTMLInputElement>["enterKeyHint"]> = {
  name: "next",
  line1: "next",
  line2: "next",
  postalCode: "next",
  city: "next",
  region: "done",
};

const optional = (value: string) => (value.trim() ? value : undefined);

const buildInput = (
  values: Values,
  country: string,
  terms: CurrentTerms,
  attemptId: string,
  language: Language,
  customer: { name: string; phone: string },
): unknown => ({
  attemptId,
  language,
  termsVersionId: terms.id,
  termsAccepted: true,
  customer: { name: customer.name, phone: optional(customer.phone) },
  shipTo: {
    name: values.name,
    line1: values.line1,
    line2: optional(values.line2),
    city: values.city,
    region: optional(values.region),
    postalCode: values.postalCode,
    country,
  },
});

const isFieldName = (value: string): value is FieldName =>
  (CHECKOUT_FIELD_KEYS as readonly string[]).includes(value);

const messageOf = (field: FieldName, value: string, texts: ShopTexts["checkout"]) => {
  const empty = value.trim() === "";
  if (field === "postalCode") return empty ? texts.postalCodeRequired : texts.postalCodeInvalid;
  return empty ? texts.required : texts.invalidField;
};

const errorsOf = (
  error: { issues: { path: PropertyKey[] }[] },
  texts: ShopTexts["checkout"],
  values: Values,
) => {
  const errors: Partial<Record<FieldName, string>> = {};
  for (const issue of error.issues) {
    const leaf = String(issue.path[issue.path.length - 1]);
    if (isFieldName(leaf)) errors[leaf] = messageOf(leaf, values[leaf], texts);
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
const DELIVERY_FIELDS: readonly FieldName[] = FIELD_ORDER.filter((name) => name !== "name");
const FULL_WIDTH_FIELDS: ReadonlySet<FieldName> = new Set(["name", "line1", "line2", "region"]);
const SECTION_CLASS = "bg-areia-clara pt-4";
const GRID_CLASS = "grid gap-4 sm:grid-cols-2";
const SAVED_ADDRESS_ID = "checkout-saved-address";
const NO_ADDRESSES: readonly AccountAddress[] = [];

export function CheckoutForm({
  country,
  countryName,
  terms,
  savedAddresses = NO_ADDRESSES,
  profile = EMPTY_PROFILE,
  onSaveProfile,
  submitBlocked = false,
  onSubmit,
}: {
  country: string;
  countryName: string;
  terms: CurrentTerms | null;
  savedAddresses?: readonly AccountAddress[];
  profile?: AccountProfile;
  onSaveProfile?: ((profile: AccountProfile) => Promise<boolean>) | undefined;
  submitBlocked?: boolean;
  onSubmit: (input: CheckoutStart) => Promise<CheckoutOutcome>;
}) {
  const allTexts = useShopTexts();
  const language = useShopLanguage();
  const texts = allTexts.checkout;
  const flow = allTexts.payFlow;
  const [values, setValues] = useState<Values>({
    ...EMPTY_VALUES,
    name: profileNameOf(profile),
  });
  const showName = profile.name === null;
  const showPhone = profile.phone === null;
  const [phoneEdit, setPhoneEdit] = useState<PhoneEdit>(() => {
    const initial = initialProfileValues(profile, country);
    return { country: initial.country, national: "" };
  });
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const phoneValue = buildPhone(phoneEdit.national, phoneEdit.country);
  const [nameFromAddress, setNameFromAddress] = useState(false);
  const offerSave =
    shouldOfferProfileSave(profile, onSaveProfile !== undefined) &&
    !(nameFromAddress && !showPhone);
  const [saveChecked, setSaveChecked] = useState(true);
  const [saveFailed, setSaveFailed] = useState(false);
  const profileSaved = useRef(false);
  const saveInFlight = useRef<Promise<boolean> | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [acceptedTermsId, setAcceptedTermsId] = useState(terms?.id ?? null);
  if ((terms?.id ?? null) !== acceptedTermsId) {
    setAcceptedTermsId(terms?.id ?? null);
    setAccepted(false);
  }
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [termsError, setTermsError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickedAddress, setPickedAddress] = useState("");
  const [addressNote, setAddressNote] = useState("");
  const attempt = useRef({ key: "", id: "" });
  const candidates = prefillCandidates(savedAddresses, country);

  const selectAddress = (id: string) => {
    const result = pickAddress(values, candidates, id);
    setPickedAddress(result.picked);
    const picked = candidates.find((address) => address.id === result.picked);
    setAddressNote(picked ? allTexts.checkoutAddresses.filled(prefillLabelOf(picked)) : "");
    if (picked?.name) setNameFromAddress(true);
    if (result.picked) {
      setValues(result.values);
      setErrors({});
    }
  };

  const attemptFor = (key: string) => {
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    return attempt.current.id;
  };

  const startProfileSave = (): Promise<boolean> => {
    if (saveInFlight.current) return saveInFlight.current;
    const payload =
      offerSave && saveChecked && !profileSaved.current
        ? profileSaveOf(
            { name: nameFromAddress ? "" : values.name, phone: phoneValue },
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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || submitBlocked) return;
    setMessage(null);
    if (!terms) return setMessage(texts.termsUnavailable);
    setTermsError(accepted ? null : texts.termsRequired);
    const customer = {
      name: profile.name ?? values.name,
      phone: showPhone ? phoneValue : (profile.phone ?? ""),
    };
    const key = JSON.stringify([values, customer, country, terms.id]);
    const parsed = checkoutStartSchema.safeParse(
      buildInput(values, country, terms, attemptFor(key), language, customer),
    );
    const found = parsed.success ? null : errorsOf(parsed.error, texts, values);
    const phoneProblem =
      showPhone && !isPhoneValid(phoneValue, phoneEdit.country)
        ? allTexts.account.settings.profile.phoneInvalid
        : undefined;
    setErrors(found?.errors ?? {});
    setPhoneError(phoneProblem);
    const invalid = !parsed.success || Boolean(phoneProblem) || !accepted;
    if (invalid) setMessage(texts.formInvalid);
    const first = FIELD_ORDER.find((name) => found?.errors[name]);
    if (invalid && phoneProblem && first !== "name") return focusPhone();
    if (invalid) {
      return focusId(
        first ? `checkout-${first}` : accepted ? "checkout-form-alert" : TERMS_FIELD_ID,
      );
    }
    setBusy(true);
    setSaveFailed(false);
    const save = startProfileSave();
    try {
      const outcome = await onSubmit(parsed.data);
      if (outcome.ok && outcome.url === null) {
        await settleWithin(save, SAVE_WAIT_MS, true);
        return window.location.assign(thanksPath(language));
      }
      if (outcome.ok && outcome.url !== null && isStripeUrl(outcome.url)) {
        await settleWithin(save, SAVE_WAIT_MS, true);
        return window.location.assign(outcome.url);
      }
      setMessage(outcome.ok ? texts.genericError : outcome.message);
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

  const fieldOf = (name: FieldName) => (
    <CheckoutField
      key={name}
      name={name}
      wrapperClassName={FULL_WIDTH_FIELDS.has(name) ? "sm:col-span-2" : undefined}
      label={texts.fields[name]}
      type={FIELD_TYPE[name]}
      inputMode={INPUT_MODE[name]}
      enterKeyHint={ENTER_KEY_HINT[name]}
      autoComplete={AUTOCOMPLETE[name]}
      required={!OPTIONAL_FIELDS.has(name)}
      value={values[name]}
      error={errors[name]}
      onChange={(event) => {
        setValues({ ...values, [name]: event.target.value });
        if (name === "name") setNameFromAddress(false);
        const nextPicked = pickedAfterEdit(pickedAddress, name);
        if (pickedAddress && !nextPicked) setAddressNote(allTexts.checkoutAddresses.reverted);
        setPickedAddress(nextPicked);
      }}
    />
  );

  return (
    <form onSubmit={submit} aria-busy={busy} className="flex min-w-0 flex-col gap-6" noValidate>
      {showName || showPhone ? (
        <FieldGroup
          legend={flow.contactTitle}
          variant="boxed"
          disabled={busy}
          className={SECTION_CLASS}
          bodyClassName={GRID_CLASS}
        >
          {showName ? fieldOf("name") : null}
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
                className={TERMS_CHECKBOX_CLASS}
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
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor={SAVED_ADDRESS_ID}>{allTexts.checkoutAddresses.label}</Label>
            <select
              id={SAVED_ADDRESS_ID}
              className={shopControlClass}
              value={pickedAddress}
              onChange={(event) => selectAddress(event.target.value)}
            >
              <option value="">{allTexts.checkoutAddresses.manual}</option>
              {candidates.map((address) => (
                <option key={address.id} value={address.id}>
                  {prefillTitleOf(address)}
                </option>
              ))}
            </select>
            <p role="status" aria-live="polite" className="text-sm text-tinta-suave">
              {addressNote}
            </p>
          </div>
        ) : null}
        {prefillOnlyOtherCountries(savedAddresses, country) ? (
          <p className="text-sm text-tinta-suave sm:col-span-2">
            {allTexts.checkoutAddresses.otherCountry}
          </p>
        ) : null}
        {DELIVERY_FIELDS.map(fieldOf)}
        <CheckoutField
          name="country"
          wrapperClassName="sm:col-span-2"
          label={texts.country}
          value={`${countryName} (${country})`}
          readOnly
        />
      </FieldGroup>
      <FieldGroup
        legend={flow.termsTitle}
        variant="boxed"
        disabled={busy}
        className={SECTION_CLASS}
      >
        <label
          htmlFor={TERMS_FIELD_ID}
          className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-tinta-suave"
        >
          <Checkbox
            id={TERMS_FIELD_ID}
            aria-labelledby={TERMS_LABEL_ID}
            className={TERMS_CHECKBOX_CLASS}
            checked={accepted}
            onCheckedChange={(value) => setAccepted(value === true)}
            aria-invalid={termsError ? true : undefined}
            aria-describedby={termsError ? TERMS_ERROR_ID : undefined}
          />
          <span id={TERMS_LABEL_ID} className="flex-1 py-3">
            {texts.termsText}
            {terms ? ` (${texts.termsVersion} ${terms.versionLabel})` : ""}{" "}
            <a
              href={localizedLegalPath(language, LegalPage.Terms)}
              target="_blank"
              rel="noopener noreferrer"
              className={shopInlineLinkClass}
            >
              {texts.termsLink}
            </a>
          </span>
        </label>
        {termsError ? (
          <p id={TERMS_ERROR_ID} className="mt-2 text-sm text-terracota-escura">
            {termsError}
          </p>
        ) : null}
      </FieldGroup>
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
      {terms?.madeToOrderSummary || terms?.withdrawalSummary ? (
        <div className="flex flex-col gap-1 text-sm text-tinta-suave">
          {terms.madeToOrderSummary ? (
            <p className="line-clamp-2">{terms.madeToOrderSummary}</p>
          ) : null}
          {terms.withdrawalSummary ? (
            <p className="line-clamp-2">{terms.withdrawalSummary}</p>
          ) : null}
        </div>
      ) : null}
      <p className="text-sm text-tinta-suave">{flow.trust}</p>
      <button
        type="submit"
        disabled={busy || submitBlocked || !terms}
        className={siteButtonClass("lg", shopButtonContentClass)}
      >
        {busy ? <BusySpinner /> : null}
        {busy ? texts.sending : texts.submit}
      </button>
    </form>
  );
}
