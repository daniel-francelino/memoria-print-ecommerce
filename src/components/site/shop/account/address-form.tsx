import { Check, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { CountrySelect } from "@/components/site/shop/country-select";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { ZodIssue } from "zod";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  ACCOUNT_ADDRESS_LABEL_MAX,
  accountAddressInputSchema,
  type AccountAddress,
  type AccountAddressInput,
} from "@/lib/site/shop/account/account-addresses-types";
import {
  ADDRESS_COUNTRY_FIELD,
  addressIssueMessage,
} from "@/lib/site/shop/account/address-form-errors";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";

const DEFAULT_COUNTRY = "PT";
const NAME_MAX = 120;
const CITY_MAX = 80;
const POSTAL_MAX = 20;
const LABEL_HINT_ID = "checkout-label-hint";

const FieldName = {
  Label: "label",
  Name: "name",
  Line1: "line1",
  Line2: "line2",
  City: "city",
  Region: "region",
  PostalCode: "postalCode",
  Country: ADDRESS_COUNTRY_FIELD,
} as const;
type FieldName = (typeof FieldName)[keyof typeof FieldName];

const FIELD_ORDER: readonly FieldName[] = [
  FieldName.Name,
  FieldName.Line1,
  FieldName.Line2,
  FieldName.PostalCode,
  FieldName.City,
  FieldName.Region,
  FieldName.Country,
  FieldName.Label,
];

type Values = Record<FieldName, string>;
type Errors = Partial<Record<FieldName, string>>;

const emptyValues = (): Values => ({
  label: "",
  name: "",
  line1: "",
  line2: "",
  city: "",
  region: "",
  postalCode: "",
  country: "",
});

const valuesOf = (address: AccountAddress | null): Values =>
  address
    ? {
        label: address.label ?? "",
        name: address.name,
        line1: address.line1,
        line2: address.line2 ?? "",
        city: address.city,
        region: address.region ?? "",
        postalCode: address.postalCode,
        country: address.country,
      }
    : emptyValues();

const fieldOf = (value: unknown): FieldName | null =>
  Object.values(FieldName).find((name) => name === value) ?? null;

const focusField = (form: HTMLFormElement | null, name: FieldName) => {
  form?.querySelector<HTMLInputElement>(`[name="${name}"]`)?.focus();
};

const focusFirstInvalid = (form: HTMLFormElement | null, errors: Errors) => {
  const first = FIELD_ORDER.find((name) => errors[name]);
  if (first) focusField(form, first);
};

const errorsOf = (issues: ZodIssue[], texts: ShopTexts["addresses"]): Errors => {
  const found: Errors = {};
  for (const issue of issues) {
    const name = fieldOf(issue.path[0]);
    if (name && !found[name]) found[name] = addressIssueMessage(issue, texts.errors, texts.invalid);
  }
  return found;
};

type FieldOptions = {
  required?: boolean;
  maxLength: number;
  autoComplete: string;
  enterKeyHint: "next" | "done";
  autoCapitalize?: string;
  hint?: string;
};

export function AddressForm({
  address,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  address: AccountAddress | null;
  busy: boolean;
  error: string | null;
  onSubmit: (input: AccountAddressInput) => void;
  onCancel: () => void;
}) {
  const texts = useShopTexts().addresses;
  const { market } = useSelectedMarket();
  const [values, setValues] = useState<Values>(() => valuesOf(address));
  const [errors, setErrors] = useState<Errors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const heading = address ? texts.editTitle : texts.addTitle;
  const countryValue = values.country || (market?.countryCode ?? DEFAULT_COUNTRY).toUpperCase();
  useBusyFocusReturn(busy);

  useEffect(() => {
    focusField(formRef.current, FieldName.Name);
  }, []);

  const change = (field: FieldName, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const parsed = accountAddressInputSchema.safeParse({
      ...values,
      country: countryValue.trim().toUpperCase(),
    });
    if (!parsed.success) {
      const found = errorsOf(parsed.error.issues, texts);
      setErrors(found);
      focusFirstInvalid(formRef.current, found);
      return;
    }
    onSubmit(parsed.data);
  };

  const field = (name: FieldName, label: string, options: FieldOptions) => {
    const hintProps = options.hint
      ? {
          hint: (
            <p id={LABEL_HINT_ID} className="text-sm text-tinta-suave">
              {options.hint}
            </p>
          ),
          "aria-describedby": errors[name]
            ? `${LABEL_HINT_ID} checkout-${name}-error`
            : LABEL_HINT_ID,
        }
      : {};
    return (
      <CheckoutField
        name={name}
        label={options.required ? label : `${label} ${texts.optional}`}
        value={values[name]}
        onChange={(event) => change(name, event.target.value)}
        required={options.required}
        aria-required={options.required ? true : undefined}
        maxLength={options.maxLength}
        autoComplete={options.autoComplete}
        autoCapitalize={options.autoCapitalize ?? "sentences"}
        spellCheck={false}
        enterKeyHint={options.enterKeyHint}
        error={errors[name]}
        {...hintProps}
      />
    );
  };

  return (
    <form
      ref={formRef}
      method="post"
      noValidate
      onSubmit={submit}
      aria-label={heading}
      aria-busy={busy}
      className="flex flex-col gap-4 rounded-2xl border border-borda bg-areia-clara p-5 sm:p-6"
    >
      <h2 className="font-display text-xl text-tinta">{heading}</h2>
      <FieldGroup legend={heading} hideLegend disabled={busy} bodyClassName="flex flex-col gap-4">
        {field(FieldName.Name, texts.fields.name, {
          required: true,
          maxLength: NAME_MAX,
          autoComplete: "name",
          enterKeyHint: "next",
        })}
        {field(FieldName.Line1, texts.fields.line1, {
          required: true,
          maxLength: NAME_MAX,
          autoComplete: "address-line1",
          enterKeyHint: "next",
        })}
        {field(FieldName.Line2, texts.fields.line2, {
          maxLength: NAME_MAX,
          autoComplete: "address-line2",
          enterKeyHint: "next",
        })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field(FieldName.PostalCode, texts.fields.postalCode, {
            required: true,
            maxLength: POSTAL_MAX,
            autoComplete: "postal-code",
            autoCapitalize: "characters",
            enterKeyHint: "next",
          })}
          {field(FieldName.City, texts.fields.city, {
            required: true,
            maxLength: CITY_MAX,
            autoComplete: "address-level2",
            enterKeyHint: "next",
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field(FieldName.Region, texts.fields.region, {
            maxLength: CITY_MAX,
            autoComplete: "address-level1",
            enterKeyHint: "next",
          })}
          <CountrySelect
            name={FieldName.Country}
            value={countryValue}
            onChange={(code) => change(FieldName.Country, code)}
            marketCode={market?.countryCode}
            required
            error={errors[FieldName.Country]}
          />
        </div>
        {field(FieldName.Label, texts.fields.label, {
          maxLength: ACCOUNT_ADDRESS_LABEL_MAX,
          autoComplete: "off",
          enterKeyHint: "done",
          hint: texts.fields.labelHint,
        })}
        <AccountMessage message={error} kind={AccountMessageKind.Error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="submit"
            disabled={busy}
            className={cn(siteButtonClass("md", shopButtonContentClass), "w-full sm:w-auto")}
          >
            {busy ? <BusySpinner /> : <Check className={shopButtonIconClass} aria-hidden />}
            {busy ? texts.saving : texts.save}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={cn(shopSecondaryButtonClass, shopButtonContentClass, "w-full sm:w-auto")}
          >
            <X className={shopButtonIconClass} aria-hidden />
            {texts.cancel}
          </button>
        </div>
      </FieldGroup>
    </form>
  );
}
