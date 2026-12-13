import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { funnelRangeOf, funnelReportSchema, type FunnelReport } from "./funnel-types";

const LOAD_ERROR = "Não foi possível carregar o funil da loja.";
const PARSE_FAILED = "funnel parse failed";

export const getShopFunnel = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ report: FunnelReport }>> => {
    const caller = await requireActionServer(Action.Shop.View);
    if (!caller) return denied;
    const range = funnelRangeOf(new Date());
    const { data, error } = await caller.supabase.rpc("shop_analytics_report", {
      p_from: range.from,
      p_to: range.to,
    });
    if (error) return fail(error, LOAD_ERROR);
    const parsed = funnelReportSchema.safeParse(data);
    if (!parsed.success) {
      logError(PARSE_FAILED);
      return { ok: false, code: "unavailable", message: LOAD_ERROR };
    }
    return { ok: true, report: parsed.data };
  },
);
