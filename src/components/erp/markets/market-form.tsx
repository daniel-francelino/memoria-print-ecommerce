import { useRouter } from "@tanstack/react-router";
import { Banknote, Globe, Lock, Save, StickyNote } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/shared/admin/auth-shell";
import { FieldGroup } from "@/components/shared/admin/field-group";
import {
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { saveMarket } from "@/lib/erp/markets/markets.functions";
import { saveMarketSchema } from "@/lib/erp/markets/schemas";
import type { MarketDetail } from "@/lib/erp/markets/types";
import { Offer, offerLabels } from "@/lib/shared/enums";
import { isGateLocked } from "@/lib/shared/markets/rules";
import {
  dutyModeLabels,
  marginKindLabels,
  shippingModeLabels,
  taxModeLabels,
} from "@/lib/shared/markets/types";

const NONE = "none";

const csv = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
const orNull = (value: string) => value.trim() || null;
const selectOrNull = (value: string) => (value === NONE ? null : value);
const numberOrNull = (value: string) => (value.trim() === "" ? null : Number(value));
const digits = (value: string) => value.replace(/\D/g, "");

const optional = (labels: Record<string, string>) => [
  { value: NONE, label: "A definir" },
  ...Object.entries(labels).map(([value, label]) => ({ value, label })),
];

export function MarketForm({ market, readOnly }: { market: MarketDetail; readOnly: boolean }) {
  const router = useRouter();
  const form = useFormSubmit();
  const locked = isGateLocked(market.state);

  const [name, setName] = useState(market.name);
  const [currency, setCurrency] = useState(market.currency);
  const [defaultLocale, setDefaultLocale] = useState(market.defaultLocale ?? "");
  const [locales, setLocales] = useState(market.locales.join(", "));
  const [urlPrefix, setUrlPrefix] = useState(market.urlPrefix ?? "");
  const [offers, setOffers] = useState<string[]>(market.offers);
  const [taxMode, setTaxMode] = useState(market.taxMode ?? NONE);
  const [dutyMode, setDutyMode] = useState(market.dutyMode ?? NONE);
  const [shippingMode, setShippingMode] = useState(market.shippingMode ?? NONE);
  const [marginKind, setMarginKind] = useState(market.minMarginKind ?? NONE);
  const [marginValue, setMarginValue] = useState(String(market.minMarginValue ?? ""));
  const [weeklyCap, setWeeklyCap] = useState(String(market.weeklyOrderCap ?? ""));
  const [paymentMethods, setPaymentMethods] = useState(market.paymentMethods.join(", "));
  const [notes, setNotes] = useState(market.notes ?? "");

  const disabled = form.busy || readOnly;
  const gateDisabled = disabled || locked;

  function toggleOffer(offer: string, checked: boolean) {
    setOffers((current) =>
      checked ? [...current, offer] : current.filter((item) => item !== offer),
    );
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const base = { name, url_prefix: orNull(urlPrefix), notes: orNull(notes) };
    const gate = {
      currency: currency.trim().toUpperCase(),
      default_locale: orNull(defaultLocale),
      locales: csv(locales),
      offers,
      tax_mode: selectOrNull(taxMode),
      duty_mode: selectOrNull(dutyMode),
      shipping_mode: selectOrNull(shippingMode),
      min_margin_kind: selectOrNull(marginKind),
      min_margin_value: numberOrNull(marginValue),
      weekly_order_cap: numberOrNull(weeklyCap),
      payment_methods: csv(paymentMethods),
    };
    void form.submit(
      saveMarketSchema,
      { id: market.id, version: market.version, patch: locked ? base : { ...base, ...gate } },
      (data) => saveMarket({ data }),
      async () => {
        toast.success("Mercado salvo.");
        await router.invalidate();
      },
    );
  }

  return (
    <SectionCard as="form" ref={form.formRef} onSubmit={onSubmit} noValidate className="space-y-6">
      {locked ? (
        <p className="flex items-start gap-2 rounded-xl border border-border bg-muted p-3 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Com o mercado em piloto ou aberto, só o nome, o prefixo do endereço e as notas se editam.
          Para mudar moeda, idiomas, impostos, margem ou limites, pause o mercado antes.
        </p>
      ) : null}

      <FieldGroup legend="Identificação" icon={Globe} variant="section" disabled={disabled}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="market-name"
            label="Nome"
            required
            maxLength={80}
            error={form.errors["name"]}
            value={name}
            onValueChange={setName}
          />
          <TextField
            id="market-prefix"
            label="Prefixo do endereço"
            maxLength={40}
            placeholder="pt"
            error={form.errors["url_prefix"]}
            value={urlPrefix}
            onValueChange={setUrlPrefix}
          />
        </div>
      </FieldGroup>

      <FieldGroup
        legend="Moeda e idiomas"
        icon={Banknote}
        variant="section"
        disabled={gateDisabled}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            id="market-currency"
            label="Moeda"
            maxLength={3}
            error={form.errors["currency"]}
            value={currency}
            onValueChange={setCurrency}
          />
          <TextField
            id="market-locale"
            label="Idioma principal"
            maxLength={5}
            placeholder="pt-BR"
            error={form.errors["default_locale"]}
            value={defaultLocale}
            onValueChange={setDefaultLocale}
          />
          <TextField
            id="market-locales"
            label="Idiomas oferecidos"
            hint="Separe com vírgulas."
            error={form.errors["locales"]}
            value={locales}
            onValueChange={setLocales}
          />
        </div>
        <FieldGroup legend="Ofertas" gap="sm" disabled={gateDisabled}>
          <div className="flex flex-wrap gap-4">
            {Object.values(Offer).map((offer) => (
              <div key={offer} className="flex items-center gap-2">
                <Checkbox
                  id={`market-offer-${offer}`}
                  checked={offers.includes(offer)}
                  onCheckedChange={(checked) => toggleOffer(offer, checked === true)}
                />
                <Label htmlFor={`market-offer-${offer}`}>{offerLabels[offer]}</Label>
              </div>
            ))}
          </div>
        </FieldGroup>
      </FieldGroup>

      <FieldGroup legend="Regras de venda" icon={Lock} variant="section" disabled={gateDisabled}>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField
            id="market-tax"
            label="Impostos"
            value={taxMode}
            onValueChange={setTaxMode}
            options={optional(taxModeLabels)}
            disabled={gateDisabled}
          />
          <SelectField
            id="market-duty"
            label="Direitos aduaneiros"
            value={dutyMode}
            onValueChange={setDutyMode}
            options={optional(dutyModeLabels)}
            disabled={gateDisabled}
          />
          <SelectField
            id="market-shipping"
            label="Frete"
            value={shippingMode}
            onValueChange={setShippingMode}
            options={optional(shippingModeLabels)}
            disabled={gateDisabled}
          />
          <SelectField
            id="market-margin-kind"
            label="Margem mínima"
            value={marginKind}
            onValueChange={setMarginKind}
            options={optional(marginKindLabels)}
            disabled={gateDisabled}
          />
          <NumberField
            id="market-margin-value"
            label="Valor da margem"
            tip={{
              label: "Sobre o valor da margem",
              content:
                "Em pontos base para porcentagem (2500 equivale a 25%) ou em centavos para valor fixo.",
            }}
            value={marginValue}
            onValueChange={(value) => setMarginValue(digits(value))}
            error={form.errors["min_margin_value"]}
            disabled={gateDisabled}
          />
          <NumberField
            id="market-weekly-cap"
            label="Teto de pedidos por semana"
            value={weeklyCap}
            onValueChange={(value) => setWeeklyCap(digits(value))}
            error={form.errors["weekly_order_cap"]}
            disabled={gateDisabled}
          />
        </div>
        <TextField
          id="market-payments"
          label="Métodos de pagamento"
          hint="Separe com vírgulas."
          error={form.errors["payment_methods"]}
          value={paymentMethods}
          onValueChange={setPaymentMethods}
          disabled={gateDisabled}
        />
      </FieldGroup>

      <FieldGroup legend="Notas" icon={StickyNote} variant="section" disabled={disabled}>
        <TextAreaField
          id="market-notes"
          label="Notas internas"
          rows={4}
          maxLength={1000}
          error={form.errors["notes"]}
          value={notes}
          onValueChange={setNotes}
          disabled={disabled}
        />
      </FieldGroup>

      <FormError message={form.error} />
      {readOnly ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy}>
            <Save className="size-4" aria-hidden="true" />
            Salvar
          </Button>
        </div>
      )}
    </SectionCard>
  );
}
