import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  analyticsPeriodInput,
  analyticsRangeOf,
  bagCountryReportSchema,
  type BagCountryReport,
} from "./traffic-types";

const BAG_COUNTRY_ERROR = "Não foi possível carregar o interesse por país.";
const PARSE_FAILED = "analytics bag country report parse failed";

export const getBagCountryReport = createServerFn({ method: "GET" })
  .validator(analyticsPeriodInput)
  .handler(async ({ data }): Promise<Result<{ report: BagCountryReport }>> => {
    const caller = await requireActionServer(Action.Shop.View);
    if (!caller) return denied;
    const range = analyticsRangeOf(new Date(), data.days);
    const { data: payload, error } = await caller.supabase.rpc("shop_bag_country_report", {
      p_from: range.from,
      p_to: range.to,
    });
    if (error) return fail(error, BAG_COUNTRY_ERROR);
    const parsed = bagCountryReportSchema.safeParse(payload);
    if (!parsed.success) {
      logError(PARSE_FAILED);
      return { ok: false, code: "unavailable", message: BAG_COUNTRY_ERROR };
    }
    return { ok: true, report: parsed.data };
  });
