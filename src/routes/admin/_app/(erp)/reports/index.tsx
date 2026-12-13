import { Offer } from "@/lib/erp/catalog/types";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ReportFilterBar, type FilterState } from "@/components/erp/reports/filter-bar";
import { ReportCurrencyProvider } from "@/components/erp/reports/report-currency";
import { useQuery } from "@tanstack/react-query";
import { getReportOptions } from "@/lib/erp/reports/reports.functions";
import { QueryKey } from "@/lib/shared/query-keys";
import { CURRENCY } from "@/lib/shared/format";
import { OverviewTab } from "@/components/erp/reports/overview-tab";
import { CashTab, ChannelsTab, FairsTab, ProductsTab } from "@/components/erp/reports/tables-tab";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { thisMonth, todayLisbon } from "@/lib/erp/reports/dates";

const AREAS = ["overview", "products", "channels", "fairs", "cash"] as const;
type Area = (typeof AREAS)[number];

type Search = {
  area: Area;
  from: string;
  to: string;
  channel?: string | undefined;
  currency?: string | undefined;
  offer?: Offer | undefined;
  category?: string | undefined;
  collection?: string | undefined;
  product?: string | undefined;
  productName?: string | undefined;
};

const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

export const Route = createFileRoute("/admin/_app/(erp)/reports/")({
  head: adminHead("Relatórios"),
  beforeLoad: ({ context }) => requireAction(context, Action.Reports.View),
  validateSearch: (search: Record<string, unknown>): Search => {
    const month = thisMonth(todayLisbon());
    const offer = Object.values(Offer).find((value) => value === search["offer"]);
    return {
      area: AREAS.includes(search["area"] as Area) ? (search["area"] as Area) : "overview",
      from: isDate(search["from"]) ? search["from"] : month.from,
      to: isDate(search["to"]) ? search["to"] : month.to,
      channel: text(search["channel"]),
      currency: text(search["currency"]),
      offer,
      category: text(search["category"]),
      collection: text(search["collection"]),
      product: text(search["product"]),
      productName: text(search["productName"]),
    };
  },
  component: ReportsPage,
});

const areaLabels: Record<Area, string> = {
  overview: "Visão geral",
  products: "Produtos",
  channels: "Canais",
  fairs: "Feiras",
  cash: "Recebimentos",
};

function ReportsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const auth = useAuth();

  const filters: FilterState = {
    from: search.from,
    to: search.to,
    channel: search.channel,
    currency: search.currency,
    offer: search.offer,
    categoryId: search.category,
    collectionId: search.collection,
    productId: search.product,
    productName: search.productName,
  };
  const reportFilters = {
    from: filters.from,
    to: filters.to,
    channel: filters.channel,
    currency: filters.currency,
    offer: filters.offer,
    categoryId: filters.categoryId,
    collectionId: filters.collectionId,
    productId: filters.productId,
  };

  const areas = AREAS.filter((area) => area !== "cash" || can(auth, Action.Payments.View));

  const update = (next: FilterState) =>
    void navigate({
      replace: true,
      search: (previous) => ({
        ...previous,
        from: next.from,
        to: next.to,
        channel: next.channel,
        currency: next.currency,
        offer: next.offer,
        category: next.categoryId,
        collection: next.collectionId,
        product: next.productId,
        productName: next.productName,
      }),
    });

  const options = useQuery({
    queryKey: [QueryKey.ReportOptions],
    queryFn: () => getReportOptions(),
    staleTime: 300_000,
  });
  const baseCurrency = options.data?.ok ? options.data.options.baseCurrency : CURRENCY;

  const invalid = search.to < search.from;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Relatórios"
        description="Vendas, produtos mais vendidos, custos e resultado de gestão. Cálculo feito na base de dados; sem valor fiscal."
        breadcrumbs={[{ label: "Finanças" }, { label: "Relatórios" }]}
      />

      <ReportFilterBar
        value={filters}
        onChange={update}
        hideChannel={
          search.area === "channels" || search.area === "fairs" || search.area === "cash"
        }
        hideArticleFilters={search.area === "fairs" || search.area === "cash"}
        hideCurrency={search.area === "fairs"}
      />

      <Tabs
        value={search.area}
        onValueChange={(area) =>
          void navigate({
            replace: true,
            search: (previous) => ({ ...previous, area: area as Area }),
          })
        }
      >
        <TabsList className="h-auto flex-wrap justify-start" aria-label="Áreas do relatório">
          {areas.map((area) => (
            <TabsTrigger key={area} value={area}>
              {areaLabels[area]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {invalid ? (
        <p
          className="rounded-xl border border-border bg-accent p-3 text-sm text-foreground"
          role="alert"
        >
          A data final é anterior à inicial. Corrija o período.
        </p>
      ) : search.area === "fairs" ? (
        <FairsTab filters={reportFilters} />
      ) : (
        <ReportCurrencyProvider value={search.currency ?? baseCurrency}>
          {search.area === "overview" ? (
            <OverviewTab filters={reportFilters} />
          ) : search.area === "products" ? (
            <ProductsTab filters={reportFilters} />
          ) : search.area === "channels" ? (
            <ChannelsTab filters={reportFilters} />
          ) : (
            <CashTab filters={reportFilters} />
          )}
        </ReportCurrencyProvider>
      )}
    </div>
  );
}
