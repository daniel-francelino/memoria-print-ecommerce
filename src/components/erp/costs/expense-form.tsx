import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Check, Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { MoneyField } from "@/components/shared/admin/form-fields";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { bypassUnsavedGuard, useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import {
  findExpenseDuplicates,
  listExpenseCategories,
  saveExpense,
  searchOrdersForCosts,
} from "@/lib/erp/costs/costs.functions";
import { saveExpenseSchema } from "@/lib/erp/costs/schemas";
import { listFairOptions } from "@/lib/erp/fairs/fairs.functions";
import { fairTitle } from "@/lib/erp/fairs/types";
import { todayLisbon } from "@/lib/erp/reports/dates";
import {
  costComponentLabels,
  expenseNatureLabels,
  type CostComponent,
  type ExpenseDetail,
  ExpenseNature,
} from "@/lib/erp/costs/types";

const NONE = "none";

type AllocationDraft = {
  key: string;
  amount: string;
  nature: ExpenseNature;
  component: CostComponent | typeof NONE;
  order: { id: string; number: string } | null;
  fair: string;
  label: string;
};

const blankAllocation = (nature: ExpenseNature, amount = ""): AllocationDraft => ({
  key: crypto.randomUUID(),
  amount,
  nature,
  component: NONE,
  order: null,
  fair: NONE,
  label: "",
});

/** Creates or edits an expense draft; the parts of a split always have to add up to the document. */
export function ExpenseForm({ expense }: { expense?: ExpenseDetail }) {
  const router = useRouter();
  const form = useFormSubmit();
  const categories = useQuery({
    queryKey: ["expense-categories"],
    queryFn: () => listExpenseCategories(),
  });

  const [description, setDescription] = useState(expense?.description ?? "");
  const [nature, setNature] = useState<ExpenseNature>(expense?.nature ?? "general");
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? NONE);
  const [amount, setAmount] = useState(centsToEurosInput(expense?.amountCents));
  const [occurredOn, setOccurredOn] = useState(expense?.occurredOn ?? todayLisbon());
  const [dueOn, setDueOn] = useState(expense?.dueOn ?? "");
  const [supplier, setSupplier] = useState(expense?.supplier ?? "");
  const [reference, setReference] = useState(expense?.reference ?? "");
  const [split, setSplit] = useState(
    () =>
      (expense?.allocations.length ?? 0) > 1 ||
      expense?.allocations.some((item) => item.orderId || item.targetLabel) === true,
  );
  const [allocations, setAllocations] = useState<AllocationDraft[]>(
    () =>
      expense?.allocations.map((item) => ({
        key: item.id,
        amount: centsToEurosInput(item.amountCents),
        nature: item.nature,
        component: item.component ?? NONE,
        order:
          item.orderId && item.orderNumber ? { id: item.orderId, number: item.orderNumber } : null,
        fair: item.fairId ?? NONE,
        label: item.targetLabel ?? "",
      })) ?? [],
  );
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);

  const touch =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setDirty(true);
    };

  const debouncedRef = useDebouncedValue(`${supplier}|${reference}`, 500);
  const duplicates = useQuery({
    queryKey: ["expense-duplicates", debouncedRef, expense?.id],
    queryFn: () =>
      findExpenseDuplicates({
        data: { supplier, reference, ...(expense ? { excludeId: expense.id } : {}) },
      }),
    enabled: supplier.trim() !== "" && reference.trim() !== "",
  });

  const totalCents = parseEurosToCents(amount);
  const splitTotal = allocations.reduce((sum, item) => {
    const cents = parseEurosToCents(item.amount);
    return sum + (typeof cents === "number" ? cents : 0);
  }, 0);

  function submit(confirm: boolean) {
    const values = {
      ...(expense ? { id: expense.id } : {}),
      description,
      nature,
      categoryId: categoryId === NONE ? null : categoryId,
      amountCents: totalCents ?? Number.NaN,
      occurredOn,
      dueOn: dueOn || null,
      ...(supplier.trim() ? { supplier } : {}),
      ...(reference.trim() ? { reference } : {}),
      allocations: split
        ? allocations.map((item) => ({
            amountCents: parseEurosToCents(item.amount) ?? Number.NaN,
            nature: item.nature,
            ...(item.component !== NONE ? { component: item.component } : {}),
            ...(item.order ? { orderId: item.order.id } : {}),
            ...(item.fair !== NONE ? { fairId: item.fair } : {}),
            ...(item.label.trim() ? { targetLabel: item.label.trim() } : {}),
          }))
        : [],
      confirm,
    };

    void form.submit(
      saveExpenseSchema,
      values,
      (data) => saveExpense({ data }),
      async (result) => {
        toast.success(confirm ? "Despesa confirmada." : "Rascunho salvo.");
        bypassUnsavedGuard();
        setDirty(false);
        if (expense) await router.invalidate();
        else
          await router.navigate({
            to: "/admin/expenses/$expenseId",
            params: { expenseId: result.id },
          });
      },
    );
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit(false);
  };

  const disabled = form.busy;

  return (
    <form
      ref={form.formRef}
      onSubmit={onSubmit}
      noValidate
      className="space-y-5 rounded-2xl border border-border bg-card p-5"
    >
      <fieldset disabled={disabled} className="space-y-4">
        <Field
          id="expense-description"
          label="Descrição"
          maxLength={200}
          error={form.errors["description"]}
          value={description}
          onChange={(event) => touch(setDescription)(event.target.value)}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="expense-nature">Natureza</Label>
            <Select
              value={nature}
              onValueChange={touch((value) => setNature(value as ExpenseNature))}
            >
              <SelectTrigger id="expense-nature">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(expenseNatureLabels) as ExpenseNature[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {expenseNatureLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="expense-category">Categoria</Label>
            <Select value={categoryId} onValueChange={touch(setCategoryId)}>
              <SelectTrigger id="expense-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sem categoria</SelectItem>
                {(categories.data?.ok ? categories.data.categories : []).map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <MoneyField
            id="expense-amount"
            label="Valor "
            required
            error={form.errors["amountCents"]}
            value={amount}
            onValueChange={touch(setAmount)}
          />
          <DatePickerField
            id="expense-date"
            label="Data da despesa"
            required
            error={form.errors["occurredOn"]}
            value={occurredOn}
            onChange={touch(setOccurredOn)}
          />
          <DatePickerField
            id="expense-due"
            label="Vencimento "
            clearable
            value={dueOn}
            onChange={touch(setDueOn)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="expense-supplier"
            label="Fornecedor "
            maxLength={120}
            value={supplier}
            onChange={(event) => touch(setSupplier)(event.target.value)}
          />
          <Field
            id="expense-reference"
            label="Referência do documento "
            maxLength={120}
            value={reference}
            onChange={(event) => touch(setReference)(event.target.value)}
          />
        </div>
        {duplicates.data?.ok && duplicates.data.matches.length > 0 ? (
          <p className="rounded-lg bg-accent p-3 text-sm text-foreground" role="status">
            Já existe uma despesa deste fornecedor com a mesma referência:{" "}
            {duplicates.data.matches
              .map((item) => `${item.description} (${formatMoney(item.amountCents)})`)
              .join("; ")}
            . Confirme que não é um duplicado.
          </p>
        ) : null}
      </fieldset>

      <fieldset disabled={disabled} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <legend className="font-display text-lg text-foreground">Destino</legend>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={split}
              onChange={(event) => {
                setSplit(event.target.checked);
                setDirty(true);
                if (event.target.checked && allocations.length === 0) {
                  setAllocations([blankAllocation(nature, amount)]);
                }
              }}
            />
            Repartir por encomendas, feiras ou lotes
          </label>
        </div>

        {split ? (
          <div className="space-y-3">
            {allocations.map((item) => (
              <AllocationRow
                key={item.key}
                item={item}
                onChange={(patch) => {
                  setAllocations((current) =>
                    current.map((row) => (row.key === item.key ? { ...row, ...patch } : row)),
                  );
                  setDirty(true);
                }}
                onRemove={() => {
                  setAllocations((current) => current.filter((row) => row.key !== item.key));
                  setDirty(true);
                }}
              />
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const left =
                    typeof totalCents === "number" ? Math.max(totalCents - splitTotal, 0) : 0;
                  setAllocations((current) => [
                    ...current,
                    blankAllocation(nature, left > 0 ? centsToEurosInput(left) : ""),
                  ]);
                  setDirty(true);
                }}
              >
                Acrescentar parcela
              </Button>
              <span
                className={splitTotal === totalCents ? "text-foreground" : "text-destructive"}
                aria-live="polite"
              >
                Parcelas: {formatMoney(splitTotal)} de{" "}
                {typeof totalCents === "number" ? formatMoney(totalCents) : "—"}
              </span>
            </div>
            {form.errors["allocations"] ? (
              <p className="text-xs text-destructive">{form.errors["allocations"]}</p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Sem repartição, o valor todo conta para a natureza escolhida.
          </p>
        )}
      </fieldset>

      <FormError message={form.error} />

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="submit" variant="outline" disabled={disabled}>
          <Save aria-hidden="true" />
          {disabled ? "Salvando…" : "Salvar rascunho"}
        </Button>
        <Button type="button" disabled={disabled} onClick={() => submit(true)}>
          <Check aria-hidden="true" />
          Salvar e confirmar
        </Button>
      </div>
    </form>
  );
}

function AllocationRow({
  item,
  onChange,
  onRemove,
}: {
  item: AllocationDraft;
  onChange: (patch: Partial<AllocationDraft>) => void;
  onRemove: () => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const fairs = useQuery({
    queryKey: ["fair-options"],
    queryFn: () => listFairOptions({ data: {} }),
    staleTime: 60_000,
  });
  const orders = useQuery({
    queryKey: ["expense-orders", debounced],
    queryFn: () => searchOrdersForCosts({ data: { search: debounced || undefined } }),
    enabled: search.length > 0,
  });

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={`alloc-amount-${item.key}`}>Valor </Label>
          <Input
            id={`alloc-amount-${item.key}`}
            inputMode="decimal"
            value={item.amount}
            onChange={(event) => onChange({ amount: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`alloc-nature-${item.key}`}>Natureza</Label>
          <Select
            value={item.nature}
            onValueChange={(value) => onChange({ nature: value as ExpenseNature })}
          >
            <SelectTrigger id={`alloc-nature-${item.key}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(expenseNatureLabels) as ExpenseNature[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {expenseNatureLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {item.nature === ExpenseNature.DirectProduction ? (
          <div className="space-y-1.5">
            <Label htmlFor={`alloc-component-${item.key}`}>Componente</Label>
            <Select
              value={item.component}
              onValueChange={(value) =>
                onChange({ component: value as CostComponent | typeof NONE })
              }
            >
              <SelectTrigger id={`alloc-component-${item.key}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sem componente</SelectItem>
                {(Object.keys(costComponentLabels) as CostComponent[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {costComponentLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`alloc-fair-${item.key}`}>Feira</Label>
          <Select value={item.fair} onValueChange={(value) => onChange({ fair: value })}>
            <SelectTrigger id={`alloc-fair-${item.key}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Nenhuma</SelectItem>
              {(fairs.data?.ok ? fairs.data.fairs : []).map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {fairTitle(option)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`alloc-label-${item.key}`}>Lote </Label>
          <Input
            id={`alloc-label-${item.key}`}
            maxLength={120}
            value={item.label}
            placeholder="Ex.: Feira de Outubro"
            onChange={(event) => onChange({ label: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`alloc-order-${item.key}`}>Encomenda</Label>
          {item.order ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-foreground">{item.order.number}</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onChange({ order: null })}
              >
                Remover
              </Button>
            </div>
          ) : (
            <>
              <Input
                id={`alloc-order-${item.key}`}
                type="search"
                placeholder="Pesquisar pelo número"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {orders.data?.ok && orders.data.orders.length > 0 ? (
                <ul className="max-h-32 space-y-1 overflow-y-auto">
                  {orders.data.orders.map((order) => (
                    <li key={order.id}>
                      <button
                        type="button"
                        className="w-full rounded-md border border-border px-2 py-1 text-left text-xs hover:bg-accent"
                        onClick={() => {
                          onChange({ order: { id: order.id, number: order.number } });
                          setSearch("");
                        }}
                      >
                        {order.number} · {order.customerName ?? "Sem cliente"}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </div>
      </div>

      <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
        Remover parcela
      </Button>
    </div>
  );
}
