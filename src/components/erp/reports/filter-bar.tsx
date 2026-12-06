import type { Offer } from "@/lib/erp/catalog/types";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { SelectField } from "@/components/shared/admin/form-fields";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { getReportOptions, searchReportProducts } from "@/lib/erp/reports/reports.functions";
import { presets, todayLisbon } from "@/lib/erp/reports/dates";
import type { ReportFilters } from "@/lib/erp/reports/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { CURRENCY } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const ALL = "all";

export type FilterState = ReportFilters & { productName?: string | undefined };

export function ReportFilterBar({
  value,
  onChange,
  hideChannel = false,
  hideArticleFilters = false,
  hideCurrency = false,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  hideChannel?: boolean;
  hideArticleFilters?: boolean;
  hideCurrency?: boolean;
}) {
  const options = useQuery({
    queryKey: [QueryKey.ReportOptions],
    queryFn: () => getReportOptions(),
    staleTime: 300_000,
  });
  const opts = options.data?.ok
    ? options.data.options
    : { channels: [], categories: [], collections: [], currencies: [], baseCurrency: CURRENCY };

  const [productSearch, setProductSearch] = useState("");
  const debounced = useDebouncedValue(productSearch.trim(), 300);
  const products = useQuery({
    queryKey: [QueryKey.ReportProducts, debounced],
    queryFn: () => searchReportProducts({ data: { search: debounced || undefined } }),
    enabled: productSearch.length > 0,
  });

  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });

  return (
    <SectionCard padding="sm" className="space-y-3" aria-label="Filtros">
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
        <DatePickerField
          id="rep-from"
          label="Desde"
          required
          value={value.from}
          onChange={(from) => set({ from })}
        />
        <DatePickerField
          id="rep-to"
          label="Até (inclusive)"
          required
          value={value.to}
          onChange={(to) => set({ to })}
        />

        {!hideCurrency && opts.currencies.length > 1 ? (
          <SelectField
            id="rep-currency"
            label="Moeda"
            value={value.currency ?? opts.currencies[0] ?? ""}
            onValueChange={(next) =>
              set({ currency: next === opts.currencies[0] ? undefined : next })
            }
            options={opts.currencies.map((code) => ({ value: code, label: code }))}
          />
        ) : null}

        {!hideChannel ? (
          <SelectField
            id="rep-channel"
            label="Canal"
            value={value.channel ?? ALL}
            onValueChange={(next) => set({ channel: next === ALL ? undefined : next })}
            options={[
              { value: ALL, label: "Todos os canais" },
              ...opts.channels.map((item) => ({ value: item.key, label: item.name })),
            ]}
          />
        ) : null}

        {!hideArticleFilters ? (
          <>
            <SelectField
              id="rep-offer"
              label="Oferta"
              value={value.offer ?? ALL}
              onValueChange={(next) => set({ offer: next === ALL ? undefined : (next as Offer) })}
              options={[
                { value: ALL, label: "Autoral e personalizada" },
                { value: "authorial", label: "Autoral" },
                { value: "custom", label: "Personalizada" },
                { value: "resale", label: "Revenda" },
              ]}
            />
            <SelectField
              id="rep-category"
              label="Categoria"
              value={value.categoryId ?? ALL}
              onValueChange={(next) => set({ categoryId: next === ALL ? undefined : next })}
              options={[
                { value: ALL, label: "Todas as categorias" },
                ...opts.categories.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
            <SelectField
              id="rep-collection"
              label="Coleção"
              value={value.collectionId ?? ALL}
              onValueChange={(next) => set({ collectionId: next === ALL ? undefined : next })}
              options={[
                { value: ALL, label: "Todas as coleções" },
                ...opts.collections.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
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
                    Remover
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
    </SectionCard>
  );
}
