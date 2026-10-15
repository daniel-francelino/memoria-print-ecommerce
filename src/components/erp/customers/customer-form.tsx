import { useRouter } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { SelectField, TextAreaField, TextField } from "@/components/shared/admin/form-fields";
import { CountryField } from "@/components/shared/admin/country-field";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { PhoneField } from "@/components/shared/admin/phone-field";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { lookupPostalCode } from "@/lib/shared/address/address.functions";
import { maskPostalCode, postalKindOf } from "@/lib/shared/address/postal-code";
import {
  createCustomer,
  findCustomerMatches,
  updateCustomer,
} from "@/lib/erp/customers/customers.functions";
import { customerFormSchema } from "@/lib/erp/customers/schemas";
import type { Customer, CustomerMatch, CustomerSource } from "@/lib/erp/customers/types";
import { maskEmail, maskInstagram } from "@/lib/shared/format";
import { splitPhone } from "@/lib/shared/phone";

import { DuplicateDialog } from "./duplicate-dialog";

const NO_SOURCE = "none";

/** The address the last postal-code lookup filled in, to refill only what the person did not change. */
type Filled = { line1: string; city: string; country: string };

/**
 * Customer record. Only the name is required. When creating, a shared email or phone shows
 * the possible duplicates first (nothing is merged automatically). A complete postal code (CEP or
 * Portuguese código postal) fills in the street, city and country.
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
  // The number is kept in the international format; older numbers are read with their country.
  const [initialPhone] = useState(() => splitPhone(customer?.phone, customer?.phoneCountry));
  const [phone, setPhone] = useState(initialPhone.phone);
  const [instagram, setInstagram] = useState(customer?.instagram ?? "");
  const [birthDate, setBirthDate] = useState(customer?.birthDate ?? "");
  const [phoneCountry, setPhoneCountry] = useState<string>(initialPhone.country);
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

  const [looking, setLooking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const line1Input = useRef<HTMLInputElement>(null);
  const filled = useRef<Filled | null>(null);
  /** Only the answer to the latest lookup counts. */
  const lookupId = useRef(0);

  const current = [
    name,
    email,
    phone,
    phone ? phoneCountry : "",
    instagram,
    birthDate,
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
    initialPhone.phone,
    initialPhone.phone ? initialPhone.country : "",
    customer?.instagram,
    customer?.birthDate,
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
  const dirty = customer
    ? current !== initial
    : name.trim() !== "" || email !== "" || phone !== "" || instagram !== "";
  useUnsavedChanges(dirty);
  useEffect(() => {
    onStateChange?.({ dirty, busy: form.busy });
  }, [dirty, form.busy, onStateChange]);

  const values = () => ({
    name,
    email,
    phone,
    phoneCountry: phone ? phoneCountry : "",
    instagram,
    birthDate,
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

  /** Fills the street, city and country from a complete postal code, never over what was typed by hand. */
  async function fillFromPostalCode(code: string) {
    const ticket = ++lookupId.current;
    setLookupError(null);
    setLooking(true);
    const result = await lookupPostalCode({ data: { postalCode: code } });
    if (ticket !== lookupId.current) return;
    setLooking(false);
    if (!result.ok) {
      setLookupError(result.message);
      return;
    }

    const previous = filled.current;
    const street = result.address.street ? `${result.address.street}, ` : "";
    const next: Filled = {
      line1: street,
      city: result.address.city,
      country: result.address.country,
    };
    // A field is refilled when it is empty or still holds what the previous lookup put there.
    const refill = (value: string, before: string | undefined) =>
      value.trim() === "" || value === before;
    if (street && refill(line1, previous?.line1)) setLine1(next.line1);
    if (refill(city, previous?.city)) setCity(next.city);
    if (refill(country, previous?.country)) setCountry(next.country);
    filled.current = next;

    // The number comes next: leave the cursor at the end of the street.
    if (street) {
      requestAnimationFrame(() => {
        const input = line1Input.current;
        if (!input) return;
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      });
    }
  }

  function onPostalCodeChange(typed: string) {
    const masked = maskPostalCode(typed);
    setPostalCode(masked);
    setLookupError(null);
    if (postalKindOf(masked)) void fillFromPostalCode(masked);
    else lookupId.current += 1;
  }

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
          toast.success("Cliente salvo.");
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
          <legend className="sr-only">Contato</legend>
          <TextField
            id="customer-name"
            label="Nome"
            required
            error={form.errors["name"]}
            value={name}
            maxLength={120}
            autoComplete="off"
            onValueChange={setName}
          />
          <div className="grid gap-4">
            <TextField
              id="customer-email"
              label="Email"
              type="email"
              inputMode="email"
              error={form.errors["email"]}
              value={email}
              placeholder="nome@exemplo.com"
              tip={{
                label: "Sobre o email",
                content: "Usamos para avisar o cliente e para reconhecer quem já está registrado.",
              }}
              onValueChange={(value) => setEmail(maskEmail(value))}
            />
            <PhoneField
              id="customer-phone"
              label="Celular"
              error={form.errors["phone"]}
              value={phone}
              country={phoneCountry}
              tip={{
                label: "Sobre o celular",
                content:
                  "Escolha o país e digite só o número: o código do país entra sozinho e o número é formatado como naquele país.",
              }}
              onChange={(next) => {
                setPhone(next.phone);
                setPhoneCountry(next.country);
              }}
            />
            <TextField
              id="customer-instagram"
              label="Instagram"
              error={form.errors["instagram"]}
              value={instagram}
              placeholder="usuario"
              autoComplete="off"
              tip={{
                label: "Sobre o Instagram",
                content:
                  "O usuário, sem o @. Serve de contato quando a encomenda chega pelo Instagram e o cliente não tem email ou celular.",
              }}
              onValueChange={(value) => setInstagram(maskInstagram(value))}
            />
            <DatePickerField
              id="customer-birth-date"
              label="Aniversário"
              value={birthDate}
              onChange={setBirthDate}
              error={form.errors["birthDate"]}
              clearable
              yearRange={{ from: 1920, to: new Date().getFullYear() }}
              tip={{
                label: "Sobre o aniversário",
                content: "Opcional. Serve para lembrar de avisar o cliente no dia do aniversário.",
              }}
            />
          </div>
        </fieldset>

        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            Endereço principal
            <InfoTip label="Sobre o endereço">
              Só é obrigatório para pedidos com envio, e cada pedido salva a sua própria cópia.
            </InfoTip>
          </legend>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr]">
            <TextField
              id="customer-postal"
              label="Código postal"
              inputMode="numeric"
              autoComplete="postal-code"
              value={postalCode}
              placeholder="0000-000"
              error={lookupError ?? undefined}
              hint={looking ? "Buscando o endereço…" : undefined}
              tip={{
                label: "Sobre o código postal",
                content:
                  "Digite o código completo (Portugal: 4000-322, Brasil: 01001-000) e preenchemos a rua, a cidade e o país. Depois é só acrescentar o número.",
              }}
              onValueChange={onPostalCodeChange}
            />
            <TextField
              id="customer-line1"
              label="Endereço"
              inputRef={line1Input}
              autoComplete="address-line1"
              placeholder="Rua, número"
              value={line1}
              maxLength={160}
              onValueChange={setLine1}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="customer-line2"
              label="Complemento"
              autoComplete="address-line2"
              value={line2}
              maxLength={160}
              tip={{
                label: "Sobre o complemento",
                content: "Andar, apartamento, bloco ou ponto de referência. Ajuda o transportador.",
              }}
              onValueChange={setLine2}
            />
            <TextField
              id="customer-recipient"
              label="Destinatário"
              value={recipient}
              maxLength={120}
              tip={{
                label: "Sobre o destinatário",
                content:
                  "Quem recebe a encomenda, quando não é o próprio cliente (por exemplo, um presente).",
              }}
              onValueChange={setRecipient}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="customer-city"
              label="Cidade"
              autoComplete="address-level2"
              value={city}
              maxLength={80}
              onValueChange={setCity}
            />
            <CountryField
              id="customer-country"
              label="País"
              value={country}
              onValueChange={setCountry}
            />
          </div>
        </fieldset>

        <fieldset className="space-y-4" disabled={disabled}>
          <legend className="sr-only">Origem e notas</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="customer-source"
              label="Origem"
              value={sourceId}
              onValueChange={setSourceId}
              tip={{
                label: "Sobre a origem",
                content:
                  "De onde o cliente veio: feira, Instagram, site ou indicação. Serve para ver o que traz clientes.",
              }}
              options={[
                { value: NO_SOURCE, label: "Sem origem" },
                ...sources.map((source) => ({ value: source.id, label: source.name })),
              ]}
            />
            <TextField
              id="customer-source-ref"
              label="Referência da origem"
              value={sourceRef}
              maxLength={120}
              placeholder="Ex.: Feira de Artesanato do Porto"
              tip={{
                label: "Sobre a referência da origem",
                content: "O detalhe da origem: o nome da feira, de quem indicou ou do post.",
              }}
              onValueChange={setSourceRef}
            />
          </div>
          <TextAreaField
            id="customer-notes"
            label="Notas internas"
            value={notes}
            maxLength={2000}
            rows={3}
            tip={{
              label: "Sobre as notas",
              content:
                "Só o que ajuda no atendimento. Não salve aqui dados que não sejam necessários.",
            }}
            onValueChange={setNotes}
          />
        </fieldset>

        <FormError message={form.error} />

        {readOnly || id ? null : (
          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={form.busy || creating || (!!customer && !dirty)}
              loading={form.busy}
            >
              <Save aria-hidden="true" />
              Salvar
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
