import { createServerFn } from "@tanstack/react-start";
import type { ZodType, ZodTypeDef } from "zod";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  analyticsPeriodInput,
  analyticsRangeOf,
  itemsReportSchema,
  sourcesReportSchema,
  trafficReportSchema,
  type ItemsReport,
  type RenderStatus,
  type SourcesReport,
  type TrafficReport,
} from "./traffic-types";

const TRAFFIC_ERROR = "Não foi possível carregar o tráfego da loja.";
const SOURCES_ERROR = "Não foi possível carregar as origens da loja.";
const ITEMS_ERROR = "Não foi possível carregar os produtos e coleções.";
const STATUS_ERROR = "Não foi possível carregar o estado da contagem.";
const PARSE_FAILED = "analytics report parse failed";

type ReportName = "shop_traffic_report" | "shop_sources_report" | "shop_items_report";

const loadReport = async <T>(
  name: ReportName,
  schema: ZodType<T, ZodTypeDef, unknown>,
  days: number,
  message: string,
): Promise<Result<{ report: T }>> => {
  const caller = await requireActionServer(Action.Shop.View);
  if (!caller) return denied;
  const range = analyticsRangeOf(new Date(), days);
  const { data, error } = await caller.supabase.rpc(name, { p_from: range.from, p_to: range.to });
  if (error) return fail(error, message);
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    logError(PARSE_FAILED);
    return { ok: false, code: "unavailable", message };
  }
  return { ok: true, report: parsed.data };
};

export const getTrafficReport = createServerFn({ method: "GET" })
  .validator(analyticsPeriodInput)
  .handler(async ({ data }): Promise<Result<{ report: TrafficReport }>> =>
    loadReport("shop_traffic_report", trafficReportSchema, data.days, TRAFFIC_ERROR),
  );

export const getSourcesReport = createServerFn({ method: "GET" })
  .validator(analyticsPeriodInput)
  .handler(async ({ data }): Promise<Result<{ report: SourcesReport }>> =>
    loadReport("shop_sources_report", sourcesReportSchema, data.days, SOURCES_ERROR),
  );

export const getItemsReport = createServerFn({ method: "GET" })
  .validator(analyticsPeriodInput)
  .handler(async ({ data }): Promise<Result<{ report: ItemsReport }>> =>
    loadReport("shop_items_report", itemsReportSchema, data.days, ITEMS_ERROR),
  );

export const getRenderStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ status: RenderStatus }>> => {
    const caller = await requireActionServer(Action.Shop.View);
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("shop_settings")
      .select("analytics_render_enabled")
      .maybeSingle();
    if (error) return fail(error, STATUS_ERROR);
    return { ok: true, status: { enabled: data?.analytics_render_enabled === true } };
  },
);
