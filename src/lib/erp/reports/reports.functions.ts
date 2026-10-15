import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, parseOutput, type Page, type Result } from "@/lib/shared/server-utils";

import {
  cashflowSchema,
  channelsSchema,
  exportItemsSchema,
  fairsSchema,
  filterOptionsSchema,
  productSearchSchema,
  reportFiltersSchema,
  seriesSchema,
  topItemsSchema,
} from "./schemas";
import type {
  CashPoint,
  ChannelRow,
  FairRow,
  FilterOptions,
  Group,
  Overview,
  ReportFilters,
  SeriesPoint,
  TopItem,
} from "./types";

/**
 * Every report is computed in the database and returns a few rows (a summary, one row per bucket or
 * channel, or one page of a ranking), so the 1000-row limit of the API is never reached. Permissions
 * are checked here and again inside the functions.
 */

const num = (value: unknown) => Number(value ?? 0);
const numOrNull = (value: unknown) =>
  value === null || value === undefined ? null : Number(value);

const params = (filters: ReportFilters) => ({
  p_from: filters.from,
  p_to: filters.to,
  p_channel: filters.channel ?? null,
  p_offer: filters.offer ?? null,
  p_category: filters.categoryId ?? null,
  p_collection: filters.collectionId ?? null,
  p_product: filters.productId ?? null,
});

const REPORT_ERROR = "Não foi possível calcular o relatório.";

export const getReportOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ options: FilterOptions }>> => {
    const caller = await requireActionServer("reports.view");
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("report_filter_options");
    if (error) return fail(error, REPORT_ERROR);
    const parsed = parseOutput(filterOptionsSchema, data, "Não foi possível carregar os filtros.");
    if (!parsed.ok) return parsed;
    return { ok: true, options: parsed.value };
  },
);

export const searchReportProducts = createServerFn({ method: "GET" })
  .validator(productSearchSchema)
  .handler(async ({ data }): Promise<Result<{ products: { id: string; name: string }[] }>> => {
    const caller = await requireActionServer("reports.view");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("report_search_products", {
      p_search: data.search ?? "",
    });
    if (error) return fail(error, REPORT_ERROR);
    return { ok: true, products: rows ?? [] };
  });

export const getOverview = createServerFn({ method: "GET" })
  .validator(reportFiltersSchema)
  .handler(async ({ data }): Promise<Result<{ overview: Overview }>> => {
    const caller = await requireActionServer("reports.view");
    if (!caller) return denied;
    const { data: overview, error } = await caller.supabase.rpc("report_overview", params(data));
    if (error) return fail(error, REPORT_ERROR);
    return { ok: true, overview: overview as Overview };
  });

export const getSeries = createServerFn({ method: "GET" })
  .validator(seriesSchema)
  .handler(async ({ data }): Promise<Result<{ points: SeriesPoint[] }>> => {
    const caller = await requireActionServer("reports.view");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("report_series", {
      ...params(data),
      p_bucket: data.bucket,
    });
    if (error) return fail(error, REPORT_ERROR);
    return {
      ok: true,
      points: (rows ?? []).map((row) => ({
        bucket: String(row["bucket"]).slice(0, 10),
        sales: num(row["sales"]),
        netCents: num(row["net_cents"]),
        units: num(row["units"]),
        costCents: numOrNull(row["cost_cents"]),
      })),
    };
  });

const toTopItem = (row: Record<string, unknown>): TopItem => ({
  key: row["group_key"] as string,
  label: row["label"] as string,
  units: num(row["units"]),
  revenueCents: num(row["revenue_cents"]),
  costCents: numOrNull(row["cost_cents"]),
  costMissing: row["cost_missing"] === null ? null : Boolean(row["cost_missing"]),
});

const topItemsPage = async (
  caller: NonNullable<Awaited<ReturnType<typeof requireActionServer>>>,
  filters: ReportFilters,
  group: Group,
  order: "units" | "revenue",
  limit: number,
  offset: number,
) => {
  const { data: rows, error } = await caller.supabase.rpc("report_top_items", {
    ...params(filters),
    p_group: group,
    p_order: order,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) return { error };
  const list = rows ?? [];
  return { items: list.map(toTopItem), total: num(list[0]?.["total_rows"]) };
};

export const getTopItems = createServerFn({ method: "GET" })
  .validator(topItemsSchema)
  .handler(async ({ data }): Promise<Result<Page<TopItem>>> => {
    const caller = await requireActionServer("reports.view");
    if (!caller) return denied;
    const result = await topItemsPage(
      caller,
      data,
      data.group,
      data.order,
      data.pageSize,
      (data.page - 1) * data.pageSize,
    );
    if ("error" in result && result.error) return fail(result.error, REPORT_ERROR);
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      rows: result.items ?? [],
      total: result.total ?? 0,
    };
  });

export const getChannels = createServerFn({ method: "GET" })
  .validator(channelsSchema)
  .handler(async ({ data }): Promise<Result<{ rows: ChannelRow[] }>> => {
    const caller = await requireActionServer("reports.view");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("report_channels", {
      p_from: data.from,
      p_to: data.to,
      p_offer: data.offer ?? null,
      p_category: data.categoryId ?? null,
      p_collection: data.collectionId ?? null,
      p_product: data.productId ?? null,
    });
    if (error) return fail(error, REPORT_ERROR);
    return {
      ok: true,
      rows: (rows ?? []).map((row) => ({
        channel: row["channel"],
        name: row["name"],
        sales: num(row["sales"]),
        netCents: num(row["net_cents"]),
        units: num(row["units"]),
        costCents: numOrNull(row["cost_cents"]),
        costMissing: row["cost_missing"] === null ? null : Boolean(row["cost_missing"]),
      })),
    };
  });

export const getFairs = createServerFn({ method: "GET" })
  .validator(fairsSchema)
  .handler(async ({ data }): Promise<Result<Page<FairRow>>> => {
    const caller = await requireActionServer("reports.view");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("report_fairs", {
      p_from: data.from,
      p_to: data.to,
      p_limit: data.pageSize,
      p_offset: (data.page - 1) * data.pageSize,
    });
    if (error) return fail(error, REPORT_ERROR);
    const list = rows ?? [];
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: num(list[0]?.["total_rows"]),
      rows: list.map((row) => ({
        label: row["label"],
        sales: num(row["sales"]),
        netCents: num(row["net_cents"]),
        costCents: numOrNull(row["cost_cents"]),
        expensesCents: numOrNull(row["expenses_cents"]),
        resultCents: numOrNull(row["result_cents"]),
        costMissing: row["cost_missing"] === null ? null : Boolean(row["cost_missing"]),
      })),
    };
  });

export const getCashflow = createServerFn({ method: "GET" })
  .validator(cashflowSchema)
  .handler(async ({ data }): Promise<Result<{ points: CashPoint[] }>> => {
    const caller = await requireActionServer(["reports.view", "payments.view"]);
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("report_cashflow", {
      p_from: data.from,
      p_to: data.to,
      p_bucket: data.bucket,
    });
    if (error) return fail(error, REPORT_ERROR);
    return {
      ok: true,
      points: (rows ?? []).map((row) => ({
        bucket: String(row["bucket"]).slice(0, 10),
        receiptsCents: num(row["receipts_cents"]),
        refundsCents: num(row["refunds_cents"]),
        reversalsCents: num(row["reversals_cents"]),
        netCents: num(row["net_cents"]),
        supplierNetCents: numOrNull(row["supplier_net_cents"]),
      })),
    };
  });

// CSV export ---------------------------------------------------------------------------------------------

/** Lets spreadsheets open the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);
const PAGE = 200;
const MAX_PAGES = 50;

/** Cells that a spreadsheet could read as a formula are neutralised. */
const cell = (value: string | number | null) => {
  if (value === null) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const euros = (cents: number | null) => (cents === null ? null : (cents / 100).toFixed(2));

/**
 * The ranking, page by page from the database, as CSV. Same query and permissions as the screen; costs only
 * when the caller may see them. Stops at 10 000 rows and says so in the file and in the result.
 */
export const exportTopItems = createServerFn({ method: "POST" })
  .validator(exportItemsSchema)
  .handler(async ({ data }): Promise<Result<{ csv: string; rows: number; truncated: boolean }>> => {
    const caller = await requireActionServer(["reports.view", "data.export"]);
    if (!caller) return denied;

    const all: TopItem[] = [];
    let total = 0;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await topItemsPage(caller, data, data.group, data.order, PAGE, page * PAGE);
      if ("error" in result && result.error) return fail(result.error, REPORT_ERROR);
      all.push(...(result.items ?? []));
      total = result.total ?? 0;
      if (all.length >= total || (result.items ?? []).length < PAGE) break;
    }
    const truncated = all.length < total;
    const withCost = all.some((item) => item.costCents !== null || item.costMissing !== null);

    const header = ["Posição", "Designação", "Unidades líquidas", "Vendas líquidas (EUR)"];
    if (withCost) header.push("Custo (EUR)", "Custo por apurar");
    const lines = [
      `# Produtos mais vendidos por ${data.group} (ordenado por ${data.order === "units" ? "unidades" : "receita"})`,
      `# Período ${data.from} a ${data.to}; canal ${data.channel ?? "todos"}; oferta ${data.offer ?? "todas"}`,
      `# Extraído em ${new Date().toISOString()}; versão de cálculo v1${truncated ? `; LISTA TRUNCADA em ${all.length} de ${total} linhas` : ""}`,
      header.map(cell).join(","),
      ...all.map((item, index) =>
        [
          index + 1,
          item.label,
          item.units,
          euros(item.revenueCents),
          ...(withCost ? [euros(item.costCents), item.costMissing ? "sim" : "não"] : []),
        ]
          .map((value) => cell(value))
          .join(","),
      ),
    ];
    return { ok: true, csv: `${BOM}${lines.join("\r\n")}\r\n`, rows: all.length, truncated };
  });
