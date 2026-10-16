import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Check, Save, Split } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { MoneyField, SelectField } from "@/components/shared/admin/form-fields";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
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
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import {
  findExpenseDuplicates,
  listExpenseCategories,
  saveExpense,
} from "@/lib/erp/costs/costs.functions";
import { listSupplierOptions } from "@/lib/erp/purchases/suppliers.functions";
import { saveExpenseSchema } from "@/lib/erp/costs/schemas";
import { todayLisbon } from "@/lib/erp/reports/dates";
import {
  expenseNatureLabels,
  ExpenseStatus,
  type ExpenseDetail,
  type ExpenseNature,
} from "@/lib/erp/costs/types";
import type { InstallmentDraft } from "@/lib/erp/costs/installments";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { type AllocationDraft, NONE } from "./expense-form-shared";
import { ExpenseInstallmentsSection } from "./expense-installments-section";
import { AllocationRow } from "./expense-form-allocation-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import { bypassUnsavedGuard } from "@/lib/shared/unsaved-guard";
import { QueryKey } from "@/lib/shared/query-keys";

const UNLINKED = "unlinked";

const blankAllocation = (nature: ExpenseNature, amount = ""): AllocationDraft => ({
  key: crypto.randomUUID(),
  amount,
  nature,
  component: NONE,
  order: null,
  fair: NONE,
  label: "",
});

export function ExpenseForm({ expense }: { expense?: ExpenseDetail }) {
  const router = useRouter();
  const auth = useAuth();
  const form = useFormSubmit();
  const confirmed = expense?.status === ExpenseStatus.Confirmed;
  const categories = useQuery({
    queryKey: [QueryKey.ExpenseCategories],
    queryFn: () => listExpenseCategories(),
  });

  const [description, setDescription] = useState(expense?.description ?? "");
  const [nature, setNature] = useState<ExpenseNature>(expense?.nature ?? "general");
  const [categoryId, setCategoryId] = useState(expense?.categoryId ?? NONE);
  const [amount, setAmount] = useState(centsToEurosInput(expense?.amountCents));
  const [occurredOn, setOccurredOn] = useState(expense?.occurredOn ?? todayLisbon());
  const [dueOn, setDueOn] = useState(expense?.dueOn ?? "");
  const [supplier, setSupplier] = useState(expense?.supplier ?? "");
  const [supplierId, setSupplierId] = useState(expense?.supplierId ?? NONE);
  const [reference, setReference] = useState(expense?.reference ?? "");
  const suppliers = useQuery({
    queryKey: [QueryKey.Suppliers, "options"],
    queryFn: () => listSupplierOptions(),
  });
  const registered = suppliers.data?.ok ? suppliers.data.suppliers : null;
  const unlinkedSupplier = supplierId === NONE && supplier !== "";
  const supplierOptions = [
    { value: NONE, label: "Sem fornecedor" },
    ...(registered ?? []).map((item) => ({ value: item.id, label: item.name })),
    ...(supplierId !== NONE && !registered?.some((item) => item.id === supplierId)
      ? [{ value: supplierId, label: supplier }]
      : []),
    ...(unlinkedSupplier ? [{ value: UNLINKED, label: `${supplier} (não cadastrado)` }] : []),
  ];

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
  const [installments, setInstallments] = useState<InstallmentDraft[]>(
    () =>
      expense?.installments.map((item) => ({
        key: item.id,
        id: item.id,
        amount: centsToEurosInput(item.amountCents),
        dueOn: item.dueOn,
        paidOn: item.paidOn,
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
    queryKey: [QueryKey.ExpenseDuplicates, debouncedRef, expense?.id],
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
      dueOn: installments.length > 0 ? null : dueOn || null,
      installments: installments.map((item) => ({
        ...(item.id ? { id: item.id } : {}),
        amountCents: parseEurosToCents(item.amount) ?? Number.NaN,
        dueOn: item.dueOn,
      })),
      supplierId: supplierId === NONE ? null : supplierId,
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
        toast.success(
          confirmed ? "Alterações salvas." : confirm ? "Despesa confirmada." : "Rascunho salvo.",
        );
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
    <SectionCard as="form" className="space-y-5" ref={form.formRef} onSubmit={onSubmit} noValidate>
      {/* eslint-disable-next-line no-restricted-syntax -- a fieldset without a legend: it only disables its fields */}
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
              onValueChange={(value) => {
                setNature(value as ExpenseNature);
                setAllocations((current) =>
                  current.map((row) => ({ ...row, nature: value as ExpenseNature })),
                );
                setDirty(true);
              }}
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
            disabled={confirmed}
            hint={confirmed ? "Travado: para mudar o valor, anule e registre outra." : undefined}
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
          {installments.length === 0 ? (
            <DatePickerField
              id="expense-due"
              label="Vencimento "
              clearable
              value={dueOn}
              onChange={touch(setDueOn)}
            />
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {registered ? (
            <SelectField
              id="expense-supplier"
              label="Fornecedor"
              value={unlinkedSupplier ? UNLINKED : supplierId}
              options={supplierOptions}
              onValueChange={(value) => {
                if (value === UNLINKED) return;
                setSupplierId(value);
                setSupplier(registered.find((item) => item.id === value)?.name ?? "");
                setDirty(true);
              }}
            />
          ) : (
            <Field
              id="expense-supplier"
              label="Fornecedor "
              maxLength={120}
              value={supplier}
              onChange={(event) => {
                setSupplierId(NONE);
                touch(setSupplier)(event.target.value);
              }}
            />
          )}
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

      {/* eslint-disable-next-line no-restricted-syntax -- a fieldset without a legend: it only disables its fields */}
      <fieldset disabled={disabled} className="space-y-3">
        <legend className="font-display text-lg text-foreground">Pagamento ao fornecedor</legend>
        <ExpenseInstallmentsSection
          expenseId={expense?.id}
          installments={installments}
          onChange={touch(setInstallments)}
          totalCents={totalCents}
          firstDue={dueOn || occurredOn}
          canPay={confirmed && can(auth, Action.Expenses.Pay)}
          unsaved={dirty}
        />
      </fieldset>

      {/* eslint-disable-next-line no-restricted-syntax -- a fieldset without a legend: it only disables its fields */}
      <fieldset disabled={disabled} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <legend className="font-display text-lg text-foreground">Destino</legend>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox
              checked={split}
              onCheckedChange={(checked) => {
                const next = checked === true;
                setSplit(next);
                setDirty(true);
                if (next && allocations.length === 0) {
                  setAllocations([blankAllocation(nature, amount)]);
                }
              }}
            />
            Repartir por encomendas, feiras ou lotes
          </label>
        </div>

        {split ? (
          <div className="space-y-3">
            {allocations.map((item, index) => (
              <AllocationRow
                key={item.key}
                item={item}
                index={index}
                nature={nature}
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
                Acrescentar destino
              </Button>
              <span
                className={splitTotal === totalCents ? "text-foreground" : "text-destructive"}
                aria-live="polite"
              >
                Destinos: {formatMoney(splitTotal)} de{" "}
                {typeof totalCents === "number" ? formatMoney(totalCents) : "—"}
              </span>
            </div>
            {form.errors["allocations"] ? (
              <p className="text-xs text-destructive">{form.errors["allocations"]}</p>
            ) : null}
          </div>
        ) : (
          <EmptyState
            icon={Split}
            title="Sem repartição"
            description="O valor todo conta para a natureza escolhida. Marque «Repartir» para dividir entre encomendas, feiras ou lotes."
          />
        )}
      </fieldset>

      <FormError message={form.error} />

      <div className="flex flex-wrap justify-end gap-2">
        {confirmed ? (
          <Button type="submit" loading={disabled}>
            <Save aria-hidden="true" />
            Salvar alterações
          </Button>
        ) : (
          <>
            <Button type="submit" variant="outline" loading={disabled}>
              <Save aria-hidden="true" />
              Salvar rascunho
            </Button>
            <Button type="button" disabled={disabled} onClick={() => submit(true)}>
              <Check aria-hidden="true" />
              Salvar e confirmar
            </Button>
          </>
        )}
      </div>
    </SectionCard>
  );
}
