import { useRef, useState, type FormEvent } from "react";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { siteButtonClass } from "@/lib/site/button-class";
import { checkoutStartSchema, type CheckoutStart } from "@/lib/site/shop/checkout-types";
import type { CheckoutOutcome } from "@/lib/site/shop/checkout";
import type { CurrentTerms } from "@/lib/site/shop/terms.functions";

const THANKS_PATH = "/shop/thanks";
const SUBMIT_LABEL = "Ir para o pagamento";
const SENDING_LABEL = "Abrindo o pagamento…";
const INVALID_FIELD = "Confira este campo.";
const EMAIL_INVALID = "Confira o e-mail: ele precisa ter o formato nome@exemplo.com.";
const TERMS_REQUIRED = "Para continuar, aceite os termos de compra.";
const TERMS_UNAVAILABLE = "Os termos de compra não estão disponíveis agora. Tente mais tarde.";
const GENERIC_ERROR = "Não foi possível abrir o pagamento. Tente de novo; sua sacola foi mantida.";
const TERMS_PATH = "/termos";
const TERMS_LINK_LABEL = "Ler os termos";
const TERMS_ERROR_ID = "checkout-terms-error";
const TERMS_FIELD_ID = "checkout-terms";
const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";
const FORM_INVALID = "Revise os campos destacados antes de continuar.";
const TERMS_TEXT = "Li e aceito os termos de compra";
const TERMS_VERSION_PREFIX = "versão";
const COUNTRY_LABEL = "País de entrega";
const FIELD_LABELS = {
  email: "E-mail",
  name: "Nome completo",
  phone: "Telefone (opcional)",
  line1: "Endereço",
  line2: "Complemento (opcional)",
  postalCode: "Código postal",
  city: "Cidade",
  region: "Estado ou região (opcional)",
} as const;

type FieldName = keyof typeof FIELD_LABELS;
type Values = Record<FieldName, string>;

const EMPTY_VALUES: Values = {
  email: "",
  name: "",
  phone: "",
  line1: "",
  line2: "",
  postalCode: "",
  city: "",
  region: "",
};

const AUTOCOMPLETE: Record<FieldName, string> = {
  email: "email",
  name: "name",
  phone: "tel",
  line1: "address-line1",
  line2: "address-line2",
  postalCode: "postal-code",
  city: "address-level2",
  region: "address-level1",
};

const FIELD_TYPE: Record<FieldName, string> = {
  email: "email",
  name: "text",
  phone: "tel",
  line1: "text",
  line2: "text",
  postalCode: "text",
  city: "text",
  region: "text",
};

const optional = (value: string) => (value.trim() ? value : undefined);

const buildInput = (
  values: Values,
  country: string,
  terms: CurrentTerms,
  attemptId: string,
): unknown => ({
  attemptId,
  termsVersionId: terms.id,
  termsAccepted: true,
  customer: { email: values.email, name: values.name, phone: optional(values.phone) },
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

const isFieldName = (value: string): value is FieldName => value in FIELD_LABELS;

const errorsOf = (error: { issues: { path: PropertyKey[] }[] }) => {
  const errors: Partial<Record<FieldName, string>> = {};
  for (const issue of error.issues) {
    const leaf = String(issue.path[issue.path.length - 1]);
    if (isFieldName(leaf)) errors[leaf] = leaf === "email" ? EMAIL_INVALID : INVALID_FIELD;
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

const FIELD_ORDER: FieldName[] = [
  "email",
  "name",
  "phone",
  "line1",
  "line2",
  "postalCode",
  "city",
  "region",
];

export function CheckoutForm({
  country,
  countryName,
  terms,
  onSubmit,
}: {
  country: string;
  countryName: string;
  terms: CurrentTerms | null;
  onSubmit: (input: CheckoutStart) => Promise<CheckoutOutcome>;
}) {
  const [values, setValues] = useState<Values>(EMPTY_VALUES);
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [termsError, setTermsError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef({ key: "", id: "" });

  const attemptFor = (key: string) => {
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    return attempt.current.id;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    if (!terms) return setMessage(TERMS_UNAVAILABLE);
    setTermsError(accepted ? null : TERMS_REQUIRED);
    const key = JSON.stringify([values, country, terms.id]);
    const parsed = checkoutStartSchema.safeParse(
      buildInput(values, country, terms, attemptFor(key)),
    );
    const found = parsed.success ? null : errorsOf(parsed.error);
    setErrors(found?.errors ?? {});
    if (!parsed.success || !accepted) {
      setMessage(FORM_INVALID);
      const first = FIELD_ORDER.find((name) => found?.errors[name]);
      focusId(first ? `checkout-${first}` : accepted ? "checkout-form-alert" : TERMS_FIELD_ID);
      return;
    }
    setBusy(true);
    try {
      const outcome = await onSubmit(parsed.data);
      if (outcome.ok && outcome.url === null) return window.location.assign(THANKS_PATH);
      if (outcome.ok && outcome.url !== null && isStripeUrl(outcome.url)) {
        return window.location.assign(outcome.url);
      }
      setMessage(outcome.ok ? GENERIC_ERROR : outcome.message);
      focusId("checkout-form-alert");
    } catch {
      setMessage(GENERIC_ERROR);
      focusId("checkout-form-alert");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {FIELD_ORDER.map((name) => (
        <CheckoutField
          key={name}
          name={name}
          label={FIELD_LABELS[name]}
          type={FIELD_TYPE[name]}
          autoComplete={AUTOCOMPLETE[name]}
          required={!FIELD_LABELS[name].includes("opcional")}
          value={values[name]}
          error={errors[name]}
          onChange={(event) => setValues({ ...values, [name]: event.target.value })}
        />
      ))}
      <CheckoutField
        name="country"
        label={COUNTRY_LABEL}
        value={`${countryName} (${country})`}
        readOnly
      />
      <div className="flex items-start gap-3">
        <Checkbox
          id={TERMS_FIELD_ID}
          checked={accepted}
          onCheckedChange={(value) => setAccepted(value === true)}
          aria-invalid={termsError ? true : undefined}
          aria-describedby={termsError ? TERMS_ERROR_ID : undefined}
        />
        <Label htmlFor={TERMS_FIELD_ID} className="text-sm font-normal text-tinta-suave">
          {TERMS_TEXT}
          {terms ? ` (${TERMS_VERSION_PREFIX} ${terms.versionLabel})` : ""}{" "}
          <a href={TERMS_PATH} target="_blank" rel="noopener noreferrer" className="underline">
            {TERMS_LINK_LABEL}
          </a>
        </Label>
      </div>
      {termsError ? (
        <p id={TERMS_ERROR_ID} className="text-sm text-terracota">
          {termsError}
        </p>
      ) : null}
      {message ? (
        <p id="checkout-form-alert" tabIndex={-1} role="alert" className="text-sm text-terracota">
          {message}
        </p>
      ) : null}
      <button type="submit" disabled={busy || !terms} className={siteButtonClass("lg")}>
        {busy ? SENDING_LABEL : SUBMIT_LABEL}
      </button>
    </form>
  );
}
