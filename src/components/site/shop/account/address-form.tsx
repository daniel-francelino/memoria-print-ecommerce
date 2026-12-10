import { useEffect, useRef, useState, type FormEvent } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import {
  shopButtonContentClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  ACCOUNT_ADDRESS_LABEL_MAX,
  accountAddressInputSchema,
  type AccountAddress,
  type AccountAddressInput,
} from "@/lib/site/shop/account/account-addresses-types";

const COUNTRY_LENGTH = 2;
const NAME_MAX = 120;
const CITY_MAX = 80;
const POSTAL_MAX = 20;

const FieldName = {
  Label: "label",
  Name: "name",
  Line1: "line1",
  Line2: "line2",
  City: "city",
  Region: "region",
  PostalCode: "postalCode",
  Country: "country",
} as const;
type FieldName = (typeof FieldName)[keyof typeof FieldName];

type Values = Record<FieldName, string>;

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

const focusFirstInvalid = (form: HTMLFormElement | null, fields: ReadonlySet<FieldName>) => {
  const first = Object.values(FieldName).find((name) => fields.has(name));
  if (!first) return;
  form?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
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
  const [values, setValues] = useState<Values>(() => valuesOf(address));
  const [invalid, setInvalid] = useState<ReadonlySet<FieldName>>(new Set());
  const formRef = useRef<HTMLFormElement>(null);
  const heading = address ? texts.editTitle : texts.addTitle;
  useBusyFocusReturn(busy);

  useEffect(() => {
    formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);

  const change = (field: FieldName, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setInvalid((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const parsed = accountAddressInputSchema.safeParse({
      ...values,
      country: values.country.trim().toUpperCase(),
    });
    if (!parsed.success) {
      const fields = new Set(
        parsed.error.issues.map((issue) => fieldOf(issue.path[0])).filter((f) => f !== null),
      );
      setInvalid(fields);
      focusFirstInvalid(formRef.current, fields);
      return;
    }
    onSubmit(parsed.data);
  };

  const field = (
    name: FieldName,
    label: string,
    options: {
      required?: boolean;
      maxLength: number;
      autoComplete: string;
    },
  ) => (
    <CheckoutField
      name={name}
      label={options.required ? label : `${label} ${texts.optional}`}
      value={values[name]}
      onChange={(event) => change(name, event.target.value)}
      required={options.required}
      maxLength={options.maxLength}
      autoComplete={options.autoComplete}
      error={invalid.has(name) ? texts.invalid : undefined}
    />
  );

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
        {field(FieldName.Label, texts.fields.label, {
          maxLength: ACCOUNT_ADDRESS_LABEL_MAX,
          autoComplete: "off",
        })}
        {field(FieldName.Name, texts.fields.name, {
          required: true,
          maxLength: NAME_MAX,
          autoComplete: "name",
        })}
        {field(FieldName.Line1, texts.fields.line1, {
          required: true,
          maxLength: NAME_MAX,
          autoComplete: "address-line1",
        })}
        {field(FieldName.Line2, texts.fields.line2, {
          maxLength: NAME_MAX,
          autoComplete: "address-line2",
        })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field(FieldName.PostalCode, texts.fields.postalCode, {
            required: true,
            maxLength: POSTAL_MAX,
            autoComplete: "postal-code",
          })}
          {field(FieldName.City, texts.fields.city, {
            required: true,
            maxLength: CITY_MAX,
            autoComplete: "address-level2",
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field(FieldName.Region, texts.fields.region, {
            maxLength: CITY_MAX,
            autoComplete: "address-level1",
          })}
          <div className="flex flex-col gap-1">
            {field(FieldName.Country, texts.fields.country, {
              required: true,
              maxLength: COUNTRY_LENGTH,
              autoComplete: "country",
            })}
            <p className="text-sm text-tinta-suave">{texts.fields.countryHint}</p>
          </div>
        </div>
        <AccountMessage message={error} kind={AccountMessageKind.Error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="submit"
            disabled={busy}
            className={cn(siteButtonClass("md", shopButtonContentClass), "w-full sm:w-auto")}
          >
            {busy ? <BusySpinner /> : null}
            {busy ? texts.saving : texts.save}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={cn(shopSecondaryButtonClass, "w-full sm:w-auto")}
          >
            {texts.cancel}
          </button>
        </div>
      </FieldGroup>
    </form>
  );
}
