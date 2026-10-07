import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { centsToEurosInput, parseEurosToCents } from "@/lib/format";
import { supplierFormSchema } from "@/lib/purchases/schemas";
import { saveSupplier } from "@/lib/purchases/suppliers.functions";
import { supplierKindLabels, type Supplier, type SupplierKind } from "@/lib/purchases/types";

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
        toast.success(supplier ? "Fornecedor guardado." : "Fornecedor criado.");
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
        <legend className="sr-only">Fornecedor</legend>
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Field
            id="supplier-name"
            label="Nome"
            required
            error={form.errors["name"]}
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="space-y-1.5">
            <Label htmlFor="supplier-kind">Tipo</Label>
            <Select value={kind} onValueChange={(value) => setKind(value as SupplierKind)}>
              <SelectTrigger id="supplier-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(supplierKindLabels) as SupplierKind[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {supplierKindLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4" disabled={disabled}>
        <legend className="text-sm font-medium text-foreground">Contactos</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="supplier-contact"
            label="Pessoa de contacto"
            value={contactName}
            onChange={(event) => setContactName(event.target.value)}
          />
          <Field
            id="supplier-phone"
            label="Telefone"
            error={form.errors["phone"]}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
          <Field
            id="supplier-email"
            label="Email"
            type="email"
            error={form.errors["email"]}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Field
            id="supplier-website"
            label="Site ou loja online"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>
        <Field
          id="supplier-address"
          label="Morada"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
        <Field
          id="supplier-tax"
          label="NIF"
          hint="Opcional."
          value={taxId}
          maxLength={20}
          onChange={(event) => setTaxId(event.target.value)}
        />
      </fieldset>

      <fieldset className="space-y-4" disabled={disabled}>
        <legend className="text-sm font-medium text-foreground">Condições habituais</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="supplier-lead"
            label="Prazo de entrega (dias)"
            inputMode="numeric"
            hint="Serve para sugerir a data prevista de uma compra."
            error={form.errors["leadTimeDays"]}
            value={leadTime}
            onChange={(event) => setLeadTime(event.target.value)}
          />
          <Field
            id="supplier-payment"
            label="Prazo de pagamento (dias)"
            inputMode="numeric"
            error={form.errors["paymentTermsDays"]}
            value={paymentTerms}
            onChange={(event) => setPaymentTerms(event.target.value)}
          />
          <Field
            id="supplier-min"
            label="Encomenda mínima (€)"
            inputMode="decimal"
            error={form.errors["minOrderCents"]}
            value={minOrder}
            onChange={(event) => setMinOrder(event.target.value)}
          />
          <Field
            id="supplier-free"
            label="Portes grátis a partir de (€)"
            inputMode="decimal"
            error={form.errors["freeShippingCents"]}
            value={freeShipping}
            onChange={(event) => setFreeShipping(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="supplier-notes">Notas</Label>
          <Textarea
            id="supplier-notes"
            value={notes}
            maxLength={1000}
            rows={3}
            onChange={(event) => setNotes(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Horário, quem atende, como encomendar. Se o fornecedor for uma pessoa, guarde só o
            necessário.
          </p>
        </div>
      </fieldset>

      <FormError message={form.error} />

      {readOnly || id ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.busy || (!!supplier && !dirty)}>
            <Save aria-hidden="true" />
            {form.busy ? "A salvar…" : "Salvar"}
          </Button>
        </div>
      )}
    </form>
  );
}
