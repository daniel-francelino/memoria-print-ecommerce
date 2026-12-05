import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronsUpDown, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/shared/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shared/ui/command";
import { Label } from "@/components/shared/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { searchOrdersForCosts } from "@/lib/erp/costs/costs.functions";
import { QueryKey } from "@/lib/shared/query-keys";
import type { AllocationDraft } from "./expense-form-shared";

export function ExpenseOrderPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: AllocationDraft["order"];
  onChange: (order: AllocationDraft["order"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);

  const { data, isFetching } = useQuery({
    queryKey: [QueryKey.ExpenseOrders, debounced],
    queryFn: () => searchOrdersForCosts({ data: { search: debounced || undefined } }),
    enabled: open,
    placeholderData: keepPreviousData,
  });
  const options = data?.ok ? data.orders : [];

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Encomenda</Label>
      <div className="flex items-center gap-1">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              id={id}
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className="h-11 min-w-0 flex-1 justify-between font-normal md:h-10"
            >
              <span
                className={value ? "truncate text-foreground" : "truncate text-muted-foreground"}
              >
                {value ? value.number : "Selecionar encomenda"}
              </span>
              <ChevronsUpDown aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
            <Command shouldFilter={false}>
              <CommandInput
                value={search}
                onValueChange={setSearch}
                placeholder="Pesquisar pelo número"
                maxLength={40}
              />
              <CommandList className={isFetching ? "opacity-70" : undefined}>
                {data && !data.ok ? (
                  <p className="px-3 py-4 text-sm text-destructive">{data.message}</p>
                ) : (
                  <>
                    <CommandEmpty>Nenhuma encomenda encontrada.</CommandEmpty>
                    <CommandGroup>
                      {options.map((order) => (
                        <CommandItem
                          key={order.id}
                          value={order.id}
                          onSelect={() => {
                            onChange({ id: order.id, number: order.number });
                            setOpen(false);
                            setSearch("");
                          }}
                        >
                          <span>{order.number}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {order.customerName ?? "Sem cliente"}
                          </span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remover encomenda ${value.number}`}
            onClick={() => onChange(null)}
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
