import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  analyticsRangeOf,
  cityPeriodInput,
  cityReportSchema,
  type CityReport,
} from "./traffic-types";

const CITY_ERROR = "Não foi possível carregar as cidades.";
const PARSE_FAILED = "analytics city report parse failed";

export const getCityReport = createServerFn({ method: "GET" })
  .validator(cityPeriodInput)
  .handler(async ({ data }): Promise<Result<{ report: CityReport }>> => {
    const caller = await requireActionServer(Action.Shop.View);
    if (!caller) return denied;
    const range = analyticsRangeOf(new Date(), data.days);
    const { data: payload, error } = await caller.supabase.rpc("shop_city_report", {
      p_from: range.from,
      p_to: range.to,
      p_country: data.country,
    });
    if (error) return fail(error, CITY_ERROR);
    const parsed = cityReportSchema.safeParse(payload);
    if (!parsed.success) {
      logError(PARSE_FAILED);
      return { ok: false, code: "unavailable", message: CITY_ERROR };
    }
    return { ok: true, report: parsed.data };
  });
