import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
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
import { searchOrdersForCosts } from "@/lib/erp/costs/costs.functions";
import { listFairOptions } from "@/lib/erp/fairs/fairs.functions";
import { fairTitle } from "@/lib/erp/fairs/types";
import {
  costComponentLabels,
  expenseNatureLabels,
  type CostComponent,
  ExpenseNature,
} from "@/lib/erp/costs/types";
import { type AllocationDraft, NONE } from "./expense-form-shared";
import { QueryKey } from "@/lib/shared/query-keys";

export function AllocationRow({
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
    queryKey: [QueryKey.FairOptions],
    queryFn: () => listFairOptions({ data: {} }),
    staleTime: 60_000,
  });
  const orders = useQuery({
    queryKey: [QueryKey.ExpenseOrders, debounced],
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
