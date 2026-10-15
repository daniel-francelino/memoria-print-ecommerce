import { useRouter } from "@tanstack/react-router";
import { Contact, Handshake, Save, Store, type LucideIcon } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import {
  MoneyField,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { centsToEurosInput, maskEmail, parseEurosToCents } from "@/lib/shared/format";
import { supplierFormSchema } from "@/lib/erp/purchases/schemas";
import { saveSupplier } from "@/lib/erp/purchases/suppliers.functions";
import { supplierKindLabels, type Supplier, type SupplierKind } from "@/lib/erp/purchases/types";

/** Title of a block of the form: an icon, the name and, when it helps, a tooltip. */
function Legend({
  icon: Icon,
  tip,
  children,
}: {
  icon: LucideIcon;
  tip?: { label: string; content: ReactNode };
  children: ReactNode;
}) {
  return (
    <legend className="flex items-center gap-2 text-sm font-medium text-foreground">
      <Icon className="size-4 text-argila" aria-hidden="true" />
      {children}
      {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
    </legend>
  );
}

const numberOrUndefined = (text: string) => (text.trim() === "" ? undefined : Number(text.trim()));

/** Supplier record: contacts and the usual conditions. Only the name is required. */
export function SupplierForm({
  supplier,
  readOnly = false,
  onSaved,
  onStateChange,
  id,
}: {
  supplier?: Supplier;
  readOnly?: boolean;
  /** Runs after saving (in a side panel); without it a new supplier opens its own page. */
  onSaved?: (createdId?: string) => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();

  const [name, setName] = useState(supplier?.name ?? "");
  const [kind, setKind] = useState<SupplierKind>(supplier?.kind ?? "other");
  const [contactName, setContactName] = useState(supplier?.contactName ?? "");
  const [email, setEmail] = useState(supplier?.email ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [website, setWebsite] = useState(supplier?.website ?? "");
  const [address, setAddress] = useState(supplier?.address ?? "");
  const [taxId, setTaxId] = useState(supplier?.taxId ?? "");
  const [leadTime, setLeadTime] = useState(supplier?.leadTimeDays?.toString() ?? "");
  const [minOrder, setMinOrder] = useState(centsToEurosInput(supplier?.minOrderCents));
  const [freeShipping, setFreeShipping] = useState(centsToEurosInput(supplier?.freeShippingCents));
  const [paymentTerms, setPaymentTerms] = useState(supplier?.paymentTermsDays?.toString() ?? "");
  const [notes, setNotes] = useState(supplier?.notes ?? "");

  const current = [
    name,
    kind,
    contactName,
    email,
    phone,
    website,
    address,
    taxId,
    leadTime,
    minOrder,
    freeShipping,
    paymentTerms,
    notes,
  ]
    .map((value) => value.trim())
    .join("\u0000");
  const initial = [
    supplier?.name,
    supplier?.kind ?? "other",
    supplier?.contactName,
    supplier?.email,
    supplier?.phone,
    supplier?.website,
    supplier?.address,
    supplier?.taxId,
    supplier?.leadTimeDays?.toString(),
    centsToEurosInput(supplier?.minOrderCents),
    centsToEurosInput(supplier?.freeShippingCents),
    supplier?.paymentTermsDays?.toString(),
    supplier?.notes,
  ]
    .map((value) => (value ?? "").trim())
    .join("\u0000");
  const dirty = supplier ? current !== initial : name.trim() !== "";
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  const money = (text: string) => {
    if (text.trim() === "") return undefined;
    return parseEurosToCents(text) ?? Number.NaN;
  };

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      supplierFormSchema,
      {
        name,
        kind,
        contactName,
        email,
        phone,
        address,
        website,
        taxId,
        leadTimeDays: numberOrUndefined(leadTime),
        minOrderCents: money(minOrder),
        freeShippingCents: money(freeShipping),
        paymentTermsDays: numberOrUndefined(paymentTerms),
        notes,
      },
      (data) => saveSupplier({ data: { ...data, ...(supplier ? { id: supplier.id } : {}) } }),
      async (result) => {
        toast.success(supplier ? "Fornecedor salvo." : "Fornecedor criado.");
        if (onSaved) {
          await onSaved(supplier ? undefined : result.id);
          return;
        }
        if (supplier) {
          await router.invalidate();
          return;
        }
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/suppliers/$supplierId",
          params: { supplierId: result.id },
        });
      },
    );
  }

  const disabled = readOnly || form.busy;

  return (
    <form
      id={id}
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className={id ? "space-y-6" : "space-y-6 rounded-2xl border border-border bg-card p-5"}
    >
      <fieldset className="space-y-4" disabled={disabled}>
        <Legend icon={Store}>Fornecedor</Legend>
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <TextField
            id="supplier-name"
            label="Nome"
            required
            error={form.errors["name"]}
            value={name}
            maxLength={120}
            onValueChange={setName}
          />
          <SelectField
            id="supplier-kind"
            label="Tipo"
            value={kind}
            onValueChange={(value) => setKind(value as SupplierKind)}
            options={Object.entries(supplierKindLabels).map(([value, label]) => ({ value, label }))}
            disabled={disabled}
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4" disabled={disabled}>
        <Legend icon={Contact}>Contatos</Legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="supplier-contact"
            label="Pessoa de contato"
            value={contactName}
            onValueChange={setContactName}
          />
          <TextField
            id="supplier-phone"
            label="Telefone"
            type="tel"
            inputMode="tel"
            placeholder="+351 912 345 678"
            error={form.errors["phone"]}
            tip={{
              label: "Sobre o telefone",
              content: "Comece pelo código do país (+351 para Portugal, +55 para o Brasil).",
            }}
            value={phone}
            onValueChange={setPhone}
          />
          <TextField
            id="supplier-email"
            label="Email"
            type="email"
            inputMode="email"
            placeholder="nome@exemplo.com"
            error={form.errors["email"]}
            value={email}
            onValueChange={(value) => setEmail(maskEmail(value))}
          />
          <TextField
            id="supplier-website"
            label="Site"
            placeholder="https://"
            value={website}
            onValueChange={(value) => setWebsite(value.replace(/\s/g, ""))}
          />
        </div>
        <TextField
          id="supplier-address"
          label="Endereço"
          autoComplete="off"
          value={address}
          onValueChange={setAddress}
        />
        <TextField
          id="supplier-tax"
          label="NIF"
          inputMode="numeric"
          tip={{
            label: "Sobre o NIF",
            content: "Opcional. O número de contribuinte do fornecedor.",
          }}
          value={taxId}
          maxLength={20}
          onValueChange={setTaxId}
        />
      </fieldset>

      <fieldset className="space-y-4" disabled={disabled}>
        <Legend icon={Handshake}>Condições habituais</Legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="supplier-lead"
            label="Prazo de entrega (dias)"
            tip={{
              label: "Sobre o prazo de entrega",
              content: "Serve para sugerir a data prevista de uma compra.",
            }}
            value={leadTime}
            onValueChange={setLeadTime}
            disabled={disabled}
          />
          <NumberField
            id="supplier-payment"
            label="Prazo de pagamento (dias)"
            error={form.errors["paymentTermsDays"]}
            value={paymentTerms}
            onValueChange={setPaymentTerms}
            disabled={disabled}
          />
          <MoneyField
            id="supplier-min"
            label="Pedido mínimo "
            error={form.errors["minOrderCents"]}
            value={minOrder}
            onValueChange={setMinOrder}
            disabled={disabled}
          />
          <MoneyField
            id="supplier-free"
            label="Frete grátis a partir de "
            error={form.errors["freeShippingCents"]}
            value={freeShipping}
            onValueChange={setFreeShipping}
            disabled={disabled}
          />
        </div>
        <TextAreaField
          id="supplier-notes"
          label="Notas"
          tip={{
            label: "Sobre as notas",
            content:
              "Horário, quem atende, como encomendar. Se o fornecedor for uma pessoa, salve só o necessário.",
          }}
          value={notes}
          maxLength={1000}
          rows={3}
          onValueChange={setNotes}
          disabled={disabled}
        />
      </fieldset>

      <FormError message={form.error} />

      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!supplier && !dirty)} loading={form.busy} loadingLabel="Salvando…">
            <Save aria-hidden="true" />
            Salvar
          </Button>
        </div>
      )}
    </form>
  );
}
