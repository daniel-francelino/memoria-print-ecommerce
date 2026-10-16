import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { IconButton } from "@/components/shared/admin/icon-button";
import { MoneyField, SelectField, TextField } from "@/components/shared/admin/form-fields";
import { listFairOptions } from "@/lib/erp/fairs/fairs.functions";
import { fairTitle } from "@/lib/erp/fairs/types";
import {
  costComponentLabels,
  expenseNatureLabels,
  type CostComponent,
  ExpenseNature,
} from "@/lib/erp/costs/types";
import { type AllocationDraft, NONE } from "./expense-form-shared";
import { ExpenseOrderPicker } from "./expense-order-picker";
import { QueryKey } from "@/lib/shared/query-keys";

const natureOptions = (Object.keys(expenseNatureLabels) as ExpenseNature[]).map((key) => ({
  value: key,
  label: expenseNatureLabels[key],
}));

const componentOptions = [
  { value: NONE, label: "Sem componente" },
  ...(Object.keys(costComponentLabels) as CostComponent[]).map((key) => ({
    value: key,
    label: costComponentLabels[key],
  })),
];

export function AllocationRow({
  item,
  index,
  onChange,
  onRemove,
}: {
  item: AllocationDraft;
  index: number;
  onChange: (patch: Partial<AllocationDraft>) => void;
  onRemove: () => void;
}) {
  const fairs = useQuery({
    queryKey: [QueryKey.FairOptions],
    queryFn: () => listFairOptions({ data: {} }),
    staleTime: 60_000,
  });
  const fairOptions = [
    { value: NONE, label: "Nenhuma" },
    ...(fairs.data?.ok ? fairs.data.fairs : []).map((option) => ({
      value: option.id,
      label: fairTitle(option),
    })),
  ];

  return (
    <div className="space-y-4 rounded-xl border border-border bg-background p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">Parcela {index + 1}</h3>
        <IconButton
          label={`Remover parcela ${index + 1}`}
          icon={Trash2}
          destructive
          onClick={onRemove}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <MoneyField
          id={`alloc-amount-${item.key}`}
          label="Valor"
          value={item.amount}
          onValueChange={(amount) => onChange({ amount })}
        />
        <SelectField
          id={`alloc-nature-${item.key}`}
          label="Natureza"
          value={item.nature}
          options={natureOptions}
          onValueChange={(value) => onChange({ nature: value as ExpenseNature })}
        />
        {item.nature === ExpenseNature.DirectProduction ? (
          <SelectField
            id={`alloc-component-${item.key}`}
            label="Componente"
            value={item.component}
            options={componentOptions}
            onValueChange={(value) => onChange({ component: value as CostComponent | typeof NONE })}
          />
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          id={`alloc-fair-${item.key}`}
          label="Feira"
          value={item.fair}
          options={fairOptions}
          onValueChange={(fair) => onChange({ fair })}
        />
        <TextField
          id={`alloc-label-${item.key}`}
          label="Lote"
          maxLength={120}
          placeholder="Ex.: Feira de Outubro"
          value={item.label}
          onValueChange={(label) => onChange({ label })}
        />
        <ExpenseOrderPicker
          id={`alloc-order-${item.key}`}
          value={item.order}
          onChange={(order) => onChange({ order })}
        />
      </div>
    </div>
  );
}
