import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getReportOptions, searchReportProducts } from "@/lib/reports/reports.functions";
import { presets, todayLisbon } from "@/lib/reports/dates";
import type { ReportFilters } from "@/lib/reports/types";

const ALL = "all";

export type FilterState = ReportFilters & { productName?: string | undefined };

/** Filters of the reports. They live in the URL; the parent owns the state and the navigation. */
export function ReportFilterBar({
  value,
  onChange,
  hideChannel = false,
  hideArticleFilters = false,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  hideChannel?: boolean;
  hideArticleFilters?: boolean;
}) {
  const options = useQuery({
    queryKey: ["report-options"],
    queryFn: () => getReportOptions(),
    staleTime: 300_000,
  });
  const opts = options.data?.ok
    ? options.data.options
    : { channels: [], categories: [], collections: [] };

  const [productSearch, setProductSearch] = useState("");
  const debounced = useDebouncedValue(productSearch.trim(), 300);
  const products = useQuery({
    queryKey: ["report-products", debounced],
    queryFn: () => searchReportProducts({ data: { search: debounced || undefined } }),
    enabled: productSearch.length > 0,
  });

  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });

  return (
    <section
      aria-label="Filtros"
      className="space-y-3 rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => (
          <Button
            key={preset.key}
            type="button"
            size="sm"
            variant="outline"
            onClick={() => set(preset.range(todayLisbon()))}
          >
            {preset.label}
          </Button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="rep-from">Desde</Label>
          <Input
            id="rep-from"
            type="date"
            value={value.from}
            onChange={(event) => event.target.value && set({ from: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rep-to">Até (inclusive)</Label>
          <Input
            id="rep-to"
            type="date"
            value={value.to}
            onChange={(event) => event.target.value && set({ to: event.target.value })}
          />
        </div>

        {!hideChannel ? (
          <div className="space-y-1.5">
            <Label htmlFor="rep-channel">Canal</Label>
            <Select
              value={value.channel ?? ALL}
              onValueChange={(next) => set({ channel: next === ALL ? undefined : next })}
            >
              <SelectTrigger id="rep-channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os canais</SelectItem>
                {opts.channels.map((item) => (
                  <SelectItem key={item.key} value={item.key}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {!hideArticleFilters ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="rep-offer">Oferta</Label>
              <Select
                value={value.offer ?? ALL}
                onValueChange={(next) =>
                  set({ offer: next === ALL ? undefined : (next as "authorial" | "custom") })
                }
              >
                <SelectTrigger id="rep-offer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Autoral e personalizada</SelectItem>
                  <SelectItem value="authorial">Autoral</SelectItem>
                  <SelectItem value="custom">Personalizada</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-category">Categoria</Label>
              <Select
                value={value.categoryId ?? ALL}
                onValueChange={(next) => set({ categoryId: next === ALL ? undefined : next })}
              >
                <SelectTrigger id="rep-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas as categorias</SelectItem>
                  {opts.categories.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-collection">Coleção</Label>
              <Select
                value={value.collectionId ?? ALL}
                onValueChange={(next) => set({ collectionId: next === ALL ? undefined : next })}
              >
                <SelectTrigger id="rep-collection">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas as coleções</SelectItem>
                  {opts.collections.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-product">Produto</Label>
              {value.productId ? (
                <div className="flex items-center gap-2 text-sm">
                  <span className="truncate text-foreground">
                    {value.productName ?? "Produto escolhido"}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => set({ productId: undefined, productName: undefined })}
                  >
                    Retirar
                  </Button>
                </div>
              ) : (
                <>
                  <Input
                    id="rep-product"
                    type="search"
                    placeholder="Pesquisar produto"
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                  />
                  {products.data?.ok && products.data.products.length > 0 ? (
                    <ul className="max-h-32 space-y-1 overflow-y-auto">
                      {products.data.products.map((product) => (
                        <li key={product.id}>
                          <button
                            type="button"
                            className="w-full rounded-md border border-border px-2 py-1 text-left text-xs hover:bg-accent"
                            onClick={() => {
                              set({ productId: product.id, productName: product.name });
                              setProductSearch("");
                            }}
                          >
                            {product.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
