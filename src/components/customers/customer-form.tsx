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
import {
  createCustomer,
  findCustomerMatches,
  updateCustomer,
} from "@/lib/customers/customers.functions";
import { customerFormSchema } from "@/lib/customers/schemas";
import type { Customer, CustomerMatch, CustomerSource } from "@/lib/customers/types";

import { DuplicateDialog } from "./duplicate-dialog";

const NO_SOURCE = "none";

/**
 * Customer record. Only the name is required. When creating, a shared email or phone shows
 * the possible duplicates first (nothing is merged automatically).
 */
export function CustomerForm({
  customer,
  sources,
  readOnly = false,
  onSaved,
  onStateChange,
  id,
}: {
  customer?: Customer;
  sources: CustomerSource[];
  readOnly?: boolean;
  /** Runs after saving (in a side panel); without it a new customer opens its own page. */
  onSaved?: () => void | Promise<void>;
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  /** Form id, so a button outside it (the panel footer) can submit it. */
  id?: string;
}) {
  const router = useRouter();
  const form = useFormSubmit();

  const [name, setName] = useState(customer?.name ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [recipient, setRecipient] = useState(customer?.address.recipient ?? "");
  const [line1, setLine1] = useState(customer?.address.line1 ?? "");
  const [line2, setLine2] = useState(customer?.address.line2 ?? "");
  const [postalCode, setPostalCode] = useState(customer?.address.postalCode ?? "");
  const [city, setCity] = useState(customer?.address.city ?? "");
  const [country, setCountry] = useState(customer?.address.country ?? "");
  const [sourceId, setSourceId] = useState(customer?.sourceId ?? NO_SOURCE);
  const [sourceRef, setSourceRef] = useState(customer?.sourceRef ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");

  const [matches, setMatches] = useState<CustomerMatch[] | null>(null);
  const [creating, setCreating] = useState(false);

  const current = [
    name,
    email,
    phone,
    recipient,
    line1,
    line2,
    postalCode,
    city,
    country,
    sourceId,
    sourceRef,
    notes,
  ]
    .map((value) => value.trim())
    .join("\u0000");
  const initial = [
    customer?.name,
    customer?.email,
    customer?.phone,
    customer?.address.recipient,
    customer?.address.line1,
    customer?.address.line2,
    customer?.address.postalCode,
    customer?.address.city,
    customer?.address.country,
    customer?.sourceId ?? NO_SOURCE,
    customer?.sourceRef,
    customer?.notes,
  ]
    .map((value) => (value ?? "").trim())
    .join("\u0000");
  const dirty = customer ? current !== initial : name.trim() !== "" || email !== "" || phone !== "";
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  const values = () => ({
    name,
    email,
    phone,
    addressRecipient: recipient,
    addressLine1: line1,
    addressLine2: line2,
    postalCode,
    city,
    country,
    sourceId: sourceId === NO_SOURCE ? null : sourceId,
    sourceRef,
    notes,
  });

  async function create(duplicateReason?: string) {
    await form.submit(
      customerFormSchema,
      values(),
      (data) =>
        createCustomer({ data: { ...data, ...(duplicateReason ? { duplicateReason } : {}) } }),
      async (result) => {
        toast.success("Cliente criado.");
        if (onSaved) {
          await onSaved();
          return;
        }
        bypassUnsavedGuard();
        await router.navigate({
          to: "/admin/customers/$customerId",
          params: { customerId: result.id },
        });
      },
    );
    setCreating(false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();

    if (customer) {
      void form.submit(
        customerFormSchema,
        values(),
        (data) => updateCustomer({ data: { ...data, id: customer.id } }),
        async () => {
          toast.success("Cliente guardado.");
          if (onSaved) {
            await onSaved();
            return;
          }
          await router.invalidate();
        },
      );
      return;
    }

    // Look for a customer with the same contact before creating another one.
    const parsed = customerFormSchema.safeParse(values());
    if (parsed.success && (parsed.data.email || parsed.data.phone)) {
      const found = await findCustomerMatches({
        data: {
          ...(parsed.data.email ? { email: parsed.data.email } : {}),
          ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
        },
      });
      if (found.ok && found.matches.length > 0) {
        setMatches(found.matches);
        return;
      }
    }
    await create();
  }

  const disabled = readOnly || form.busy;

  return (
    <>
      <form
        id={id}
        ref={form.formRef}
        onSubmit={(event) => void onSubmit(event)}
        noValidate
        className={id ? "space-y-6" : "space-y-6 rounded-2xl border border-border bg-card p-5"}
      >
        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="sr-only">Contacto</legend>
          <Field
            id="customer-name"
            label="Nome"
            required
            error={form.errors["name"]}
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="customer-email"
              label="Email"
              type="email"
              error={form.errors["email"]}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <Field
              id="customer-phone"
              label="Telemóvel"
              hint="Com indicativo, por exemplo +351 912 345 678."
              error={form.errors["phone"]}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
        </fieldset>

        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="text-sm font-medium text-foreground">Morada principal</legend>
          <p className="-mt-2 text-xs text-muted-foreground">
            Opcional. Só é obrigatória para encomendas com envio, e cada encomenda guarda a sua
            cópia.
          </p>
          <Field
            id="customer-recipient"
            label="Destinatário"
            value={recipient}
            onChange={(event) => setRecipient(event.target.value)}
          />
          <Field
            id="customer-line1"
            label="Morada"
            value={line1}
            onChange={(event) => setLine1(event.target.value)}
          />
          <Field
            id="customer-line2"
            label="Complemento"
            value={line2}
            onChange={(event) => setLine2(event.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              id="customer-postal"
              label="Código postal"
              value={postalCode}
              onChange={(event) => setPostalCode(event.target.value)}
            />
            <Field
              id="customer-city"
              label="Localidade"
              value={city}
              onChange={(event) => setCity(event.target.value)}
            />
            <Field
              id="customer-country"
              label="País"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
            />
          </div>
        </fieldset>

        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="sr-only">Origem e notas</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="customer-source">Origem</Label>
              <Select value={sourceId} onValueChange={setSourceId}>
                <SelectTrigger id="customer-source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_SOURCE}>Sem origem</SelectItem>
                  {sources.map((source) => (
                    <SelectItem key={source.id} value={source.id}>
                      {source.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Field
              id="customer-source-ref"
              label="Referência da origem"
              hint="Por exemplo, a feira onde nos conheceu."
              value={sourceRef}
              onChange={(event) => setSourceRef(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="customer-notes">Notas internas</Label>
            <Textarea
              id="customer-notes"
              value={notes}
              maxLength={2000}
              rows={3}
              onChange={(event) => setNotes(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Apenas o que ajuda no atendimento. Não guarde aqui dados que não sejam necessários.
            </p>
          </div>
        </fieldset>

        <FormError message={form.error} />

        {readOnly || id ? null : (
          <div className="flex justify-end">
            <Button type="submit" disabled={form.busy || creating || (!!customer && !dirty)}>
              <Save aria-hidden="true" />
              {form.busy ? "A salvar…" : "Salvar"}
            </Button>
          </div>
        )}
      </form>

      <DuplicateDialog
        open={matches !== null}
        matches={matches ?? []}
        busy={creating}
        onCancel={() => setMatches(null)}
        onCreateAnyway={(reason) => {
          setCreating(true);
          void create(reason).finally(() => setMatches(null));
        }}
      />
    </>
  );
}
