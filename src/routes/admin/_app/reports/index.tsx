import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { ReportFilterBar, type FilterState } from "@/components/reports/filter-bar";
import { OverviewTab } from "@/components/reports/overview-tab";
import { CashTab, ChannelsTab, FairsTab, ProductsTab } from "@/components/reports/tables-tab";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { presets, todayLisbon } from "@/lib/reports/dates";

const AREAS = ["overview", "products", "channels", "fairs", "cash"] as const;
type Area = (typeof AREAS)[number];

type Search = {
  area: Area;
  from: string;
  to: string;
  channel?: string | undefined;
  offer?: "authorial" | "custom" | undefined;
  category?: string | undefined;
  collection?: string | undefined;
  product?: string | undefined;
  productName?: string | undefined;
};

const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

export const Route = createFileRoute("/admin/_app/reports/")({
  head: adminHead("Relatórios"),
  beforeLoad: ({ context }) => requireAction(context, "reports.view"),
  // Filters live in the URL: a report can be shared and survives a refresh.
  validateSearch: (search: Record<string, unknown>): Search => {
    const month = presets[0]!.range(todayLisbon());
    const offer =
      search["offer"] === "authorial" || search["offer"] === "custom" ? search["offer"] : undefined;
    return {
      area: AREAS.includes(search["area"] as Area) ? (search["area"] as Area) : "overview",
      from: isDate(search["from"]) ? search["from"] : month.from,
      to: isDate(search["to"]) ? search["to"] : month.to,
      channel: text(search["channel"]),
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
    offer: filters.offer,
    categoryId: filters.categoryId,
    collectionId: filters.collectionId,
    productId: filters.productId,
  };

  const areas = AREAS.filter((area) => area !== "cash" || can(auth, "payments.view"));

  const update = (next: FilterState) =>
    void navigate({
      replace: true,
      search: (previous) => ({
        ...previous,
        from: next.from,
        to: next.to,
        channel: next.channel,
        offer: next.offer,
        category: next.categoryId,
        collection: next.collectionId,
        product: next.productId,
        productName: next.productName,
      }),
    });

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
      />

      <nav aria-label="Áreas do relatório" className="flex flex-wrap gap-2">
        {areas.map((area) => (
          <button
            key={area}
            type="button"
            aria-current={search.area === area ? "page" : undefined}
            onClick={() =>
              void navigate({ replace: true, search: (previous) => ({ ...previous, area }) })
            }
            className={
              search.area === area
                ? "rounded-full bg-primary px-4 py-1.5 text-sm text-primary-foreground"
                : "rounded-full border border-border bg-card px-4 py-1.5 text-sm text-foreground hover:bg-accent"
            }
          >
            {areaLabels[area]}
          </button>
        ))}
      </nav>

      {invalid ? (
        <p
          className="rounded-xl border border-border bg-accent p-3 text-sm text-foreground"
          role="alert"
        >
          A data final é anterior à inicial. Corrija o período.
        </p>
      ) : search.area === "overview" ? (
        <OverviewTab filters={reportFilters} />
      ) : search.area === "products" ? (
        <ProductsTab filters={reportFilters} />
      ) : search.area === "channels" ? (
        <ChannelsTab filters={reportFilters} />
      ) : search.area === "fairs" ? (
        <FairsTab filters={reportFilters} />
      ) : (
        <CashTab filters={reportFilters} />
      )}
    </div>
  );
}
