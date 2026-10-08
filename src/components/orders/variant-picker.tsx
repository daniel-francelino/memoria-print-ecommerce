import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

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
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatMoney } from "@/lib/format";
import { searchOrderVariants } from "@/lib/orders/orders.functions";
import type { VariantChoice } from "@/lib/orders/types";
import { Supply } from "@/lib/catalog/types";

/** Searches active variations and adds one to the order. */
export function VariantPicker({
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
                        {variant.sku} ·{" "}
                        {variant.supply === Supply.Stock ? "Em stock" : "Por encomenda"}
                        {variant.supply === Supply.Stock && variant.available !== null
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
