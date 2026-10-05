import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { CustomerPicker, type PickedCustomer } from "@/components/customers/customer-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/format";
import { setOrderFair } from "@/lib/fairs/fairs.functions";
import { createOrder, searchOrderVariants, updateOrder } from "@/lib/orders/orders.functions";
import { createOrderSchema, updateOrderSchema } from "@/lib/orders/schemas";
import {
  channelLabels,
  deliveryMethodLabels,
  paymentTermsLabels,
  priorityLabels,
  type Assignee,
  type Channel,
  type DeliveryMethod,
  type OrderDetail,
  type PaymentTerms,
  type Priority,
  type VariantChoice,
} from "@/lib/orders/types";

const NONE = "none";

type EditorLine = {
  key: string;
  variantId: string;
  sku: string;
  title: string;
  supply: "stock" | "made_to_order";
  offer: "authorial" | "custom";
  available: number | null;
  referenceCents: number;
  quantity: string;
  price: string;
  discount: string;
  briefing: string;
  personalization: string;
};

const fromChoice = (choice: VariantChoice): EditorLine => ({
  key: crypto.randomUUID(),
  variantId: choice.id,
  sku: choice.sku,
  title: `${choice.productName} · ${choice.label}`,
  supply: choice.supply,
  offer: choice.offer,
  available: choice.available,
  referenceCents: choice.priceCents,
  quantity: "1",
  price: centsToEurosInput(choice.priceCents),
  discount: "",
  briefing: "",
  personalization: "",
});

/** Draft of an order: header, customer and lines. Creates when there is no `order`. */
export function OrderEditor({
  order,
  assignees,
  defaultResponsibleId,
  fairId,
}: {
  order?: OrderDetail;
  assignees: Assignee[];
  defaultResponsibleId: string | null;
  /** Order captured at a fair: the edition is attached right after the draft is created. */
  fairId?: string | undefined;
}) {
  const router = useRouter();
  const auth = useAuth();
  const form = useFormSubmit();
  const canPrice = can(auth, "prices.update");
  const canDiscount = can(auth, "sales.apply_discount");

  const [customer, setCustomer] = useState<PickedCustomer | null>(order?.customer ?? null);
  const [channel, setChannel] = useState<Channel>(order?.channel ?? "direct");
  const [dueDate, setDueDate] = useState(order?.dueDate ?? "");
  const [responsibleId, setResponsibleId] = useState(
    order?.responsibleId ?? defaultResponsibleId ?? NONE,
  );
  const [priority, setPriority] = useState<Priority>(order?.priority ?? "normal");
  const [delivery, setDelivery] = useState<DeliveryMethod>(order?.deliveryMethod ?? "pickup");
  const [terms, setTerms] = useState<PaymentTerms | typeof NONE>(order?.paymentTerms ?? NONE);
  const [deposit, setDeposit] = useState(centsToEurosInput(order?.depositCents ?? 0));
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [lines, setLines] = useState<EditorLine[]>(
    () =>
      order?.lines.map((line) => ({
        key: line.id,
        variantId: line.variantId,
        sku: line.sku,
        title: `${line.productName} · ${line.description}`,
        supply: line.supply,
        offer: line.offer,
        available: null,
        referenceCents: line.unitPriceCents,
        quantity: String(line.quantity),
        price: centsToEurosInput(line.unitPriceCents),
        discount: line.discountCents ? centsToEurosInput(line.discountCents) : "",
        briefing: line.briefing ?? "",
        personalization: line.personalization ?? "",
      })) ?? [],
  );
  const [picking, setPicking] = useState(false);
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);

  // Any edit makes the draft dirty (the form is small enough to not need field-by-field diffs).
  const touch =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setDirty(true);
    };

  const totals = lines.reduce((sum, line) => {
    const quantity = Number(line.quantity);
    const price = parseEurosToCents(line.price);
    const discount = parseEurosToCents(line.discount) ?? 0;
    if (!Number.isInteger(quantity) || typeof price !== "number") return sum;
    return sum + quantity * price - (typeof discount === "number" ? discount : 0);
  }, 0);

  function onSubmit(event: FormEvent) {
    event.preventDefault();

    const items = lines.map((line) => {
      const price = parseEurosToCents(line.price);
      const discount = parseEurosToCents(line.discount);
      return {
        variantId: line.variantId,
        quantity: Number(line.quantity),
        ...(canPrice || price !== line.referenceCents
          ? { unitPriceCents: price ?? Number.NaN }
          : {}),
        ...(canDiscount
          ? { discountCents: discount === undefined ? Number.NaN : (discount ?? 0) }
          : {}),
        briefing: line.briefing,
        personalization: line.personalization,
      };
    });

    const depositCents = parseEurosToCents(deposit);
    const values = {
      customerId: customer?.id ?? null,
      channel,
      dueDate: dueDate || null,
      responsibleId: responsibleId === NONE ? null : responsibleId,
      priority,
      notes,
      deliveryMethod: delivery,
      depositCents: depositCents ?? 0,
      paymentTerms: terms === NONE ? null : terms,
      items,
    };

    if (order) {
      void form.submit(
        updateOrderSchema,
        { ...values, id: order.id, version: order.version },
        (data) => updateOrder({ data }),
        async () => {
          toast.success("Rascunho guardado.");
          setDirty(false);
          await router.invalidate();
        },
      );
      return;
    }

    void form.submit(
      createOrderSchema,
      values,
      (data) => createOrder({ data }),
      async (result) => {
        if (fairId) {
          const linked = await setOrderFair({ data: { orderId: result.id, fairId } });
          if (!linked.ok) toast.error(linked.message);
        }
        toast.success("Rascunho criado.");
        bypassUnsavedGuard();
        await router.navigate({ to: "/admin/orders/$orderId", params: { orderId: result.id } });
      },
    );
  }

  const disabled = form.busy;

  return (
    <form
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className="space-y-6 rounded-2xl border border-border bg-card p-5"
    >
      <fieldset disabled={disabled} className="space-y-4">
        <legend className="font-display text-xl text-foreground">Pedido</legend>
        <CustomerPicker
          value={customer}
          onChange={touch(setCustomer)}
          disabled={disabled}
          error={form.errors["customerId"]}
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="order-channel">Canal de origem</Label>
            <Select value={channel} onValueChange={touch((value) => setChannel(value as Channel))}>
              <SelectTrigger id="order-channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(channelLabels) as Channel[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {channelLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Field
            id="order-due"
            label="Prazo prometido"
            type="date"
            error={form.errors["dueDate"]}
            value={dueDate}
            onChange={(event) => touch(setDueDate)(event.target.value)}
          />
          <div className="space-y-1.5">
            <Label htmlFor="order-responsible">Responsável</Label>
            <Select value={responsibleId} onValueChange={touch(setResponsibleId)}>
              <SelectTrigger id="order-responsible">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Por indicar</SelectItem>
                {assignees.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="order-priority">Prioridade</Label>
            <Select
              value={priority}
              onValueChange={touch((value) => setPriority(value as Priority))}
            >
              <SelectTrigger id="order-priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(priorityLabels) as Priority[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {priorityLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="order-delivery">Entrega</Label>
            <Select
              value={delivery}
              onValueChange={touch((value) => setDelivery(value as DeliveryMethod))}
            >
              <SelectTrigger id="order-delivery">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(deliveryMethodLabels) as DeliveryMethod[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {deliveryMethodLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="order-terms">Condições de pagamento</Label>
            <Select
              value={terms}
              onValueChange={touch((value) => setTerms(value as PaymentTerms | typeof NONE))}
            >
              <SelectTrigger id="order-terms">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Por indicar</SelectItem>
                {(Object.keys(paymentTermsLabels) as PaymentTerms[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {paymentTermsLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Field
            id="order-deposit"
            label="Sinal acordado (€)"
            inputMode="decimal"
            hint="Apenas registado: o recebimento chega com os Pagamentos."
            error={form.errors["depositCents"]}
            value={deposit}
            onChange={(event) => touch(setDeposit)(event.target.value)}
          />
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-3">
        <legend className="font-display text-xl text-foreground">Linhas</legend>

        {lines.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            Ainda não há linhas. Acrescente os artigos pedidos.
          </p>
        ) : (
          <ul className="space-y-3">
            {lines.map((line, index) => (
              <li
                key={line.key}
                className="space-y-3 rounded-xl border border-border bg-background p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">{line.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {line.sku} · {line.supply === "stock" ? "Em stock" : "Por encomenda"}
                      {line.supply === "stock" && line.available !== null
                        ? ` · disponível ${line.available}`
                        : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setLines((current) => current.filter((item) => item.key !== line.key));
                      setDirty(true);
                    }}
                  >
                    Retirar
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field
                    id={`line-qty-${line.key}`}
                    label="Quantidade"
                    inputMode="numeric"
                    error={form.errors["items"] ?? undefined}
                    value={line.quantity}
                    onChange={(event) => {
                      const value = event.target.value;
                      setLines((current) =>
                        current.map((item) =>
                          item.key === line.key ? { ...item, quantity: value } : item,
                        ),
                      );
                      setDirty(true);
                    }}
                  />
                  <Field
                    id={`line-price-${line.key}`}
                    label="Preço unitário (€)"
                    inputMode="decimal"
                    hint={canPrice ? "Pode ajustar o preço." : "Preço do catálogo."}
                    disabled={!canPrice}
                    value={line.price}
                    onChange={(event) => {
                      const value = event.target.value;
                      setLines((current) =>
                        current.map((item) =>
                          item.key === line.key ? { ...item, price: value } : item,
                        ),
                      );
                      setDirty(true);
                    }}
                  />
                  <Field
                    id={`line-discount-${line.key}`}
                    label="Desconto (€)"
                    inputMode="decimal"
                    hint={canDiscount ? "Do total da linha." : "Sem permissão para descontos."}
                    disabled={!canDiscount}
                    value={line.discount}
                    onChange={(event) => {
                      const value = event.target.value;
                      setLines((current) =>
                        current.map((item) =>
                          item.key === line.key ? { ...item, discount: value } : item,
                        ),
                      );
                      setDirty(true);
                    }}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`line-briefing-${line.key}`}>
                      {line.offer === "custom"
                        ? "Briefing (memória, referências, instruções)"
                        : "Notas da linha"}
                    </Label>
                    <Textarea
                      id={`line-briefing-${line.key}`}
                      rows={2}
                      maxLength={2000}
                      value={line.briefing}
                      onChange={(event) => {
                        const value = event.target.value;
                        setLines((current) =>
                          current.map((item) =>
                            item.key === line.key ? { ...item, briefing: value } : item,
                          ),
                        );
                        setDirty(true);
                      }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`line-person-${line.key}`}>Personalização</Label>
                    <Textarea
                      id={`line-person-${line.key}`}
                      rows={2}
                      maxLength={1000}
                      value={line.personalization}
                      onChange={(event) => {
                        const value = event.target.value;
                        setLines((current) =>
                          current.map((item) =>
                            item.key === line.key ? { ...item, personalization: value } : item,
                          ),
                        );
                        setDirty(true);
                      }}
                    />
                  </div>
                </div>
                <span className="sr-only">Linha {index + 1}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="outline" onClick={() => setPicking(true)}>
            Adicionar artigo
          </Button>
          <p className="text-sm text-foreground" aria-live="polite">
            Total do acordo: <strong>{formatMoney(totals)}</strong>
          </p>
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="space-y-1.5">
        <Label htmlFor="order-notes">Notas internas</Label>
        <Textarea
          id="order-notes"
          rows={3}
          maxLength={2000}
          value={notes}
          onChange={(event) => touch(setNotes)(event.target.value)}
        />
      </fieldset>

      <FormError message={form.error} />

      <Button type="submit" disabled={disabled}>
        {disabled ? "A guardar…" : order ? "Guardar rascunho" : "Criar rascunho"}
      </Button>

      <VariantPicker
        open={picking}
        onOpenChange={setPicking}
        onPick={(choice) => {
          setLines((current) => [...current, fromChoice(choice)]);
          setDirty(true);
        }}
      />
    </form>
  );
}

/** Searches active variations and adds one to the order. */
function VariantPicker({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (choice: VariantChoice) => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);

  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  const { data, isFetching } = useQuery({
    queryKey: ["order-variants", debounced],
    queryFn: () => searchOrderVariants({ data: { search: debounced || undefined } }),
    enabled: open,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adicionar artigo</DialogTitle>
          <DialogDescription>Pesquise por produto ou SKU.</DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          value={search}
          autoFocus
          placeholder="Pesquisar artigo"
          aria-label="Pesquisar artigo"
          maxLength={80}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ul
          className={
            isFetching
              ? "max-h-72 space-y-1 overflow-y-auto opacity-70"
              : "max-h-72 space-y-1 overflow-y-auto"
          }
        >
          {data && !data.ok ? <li className="text-sm text-destructive">{data.message}</li> : null}
          {data?.ok && data.variants.length === 0 ? (
            <li className="py-4 text-center text-sm text-muted-foreground">
              Nenhum artigo encontrado.
            </li>
          ) : null}
          {data?.ok
            ? data.variants.map((variant) => (
                <li key={variant.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(variant);
                      onOpenChange(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-foreground">
                        {variant.productName} · {variant.label}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {variant.sku} · {variant.supply === "stock" ? "Em stock" : "Por encomenda"}
                        {variant.supply === "stock" && variant.available !== null
                          ? ` · disponível ${variant.available}`
                          : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-foreground">
                      {formatMoney(variant.priceCents)}
                    </span>
                  </button>
                </li>
              ))
            : null}
        </ul>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
