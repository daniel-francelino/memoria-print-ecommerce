import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { clientEventsReportSchema, type ClientEventsReport } from "./client-types";
import { analyticsPeriodInput, analyticsRangeOf } from "./traffic-types";

const CLIENT_EVENTS_ERROR = "Não foi possível carregar os visitantes com consentimento.";
const PARSE_FAILED = "analytics client events report parse failed";

export const getClientEventsReport = createServerFn({ method: "GET" })
  .validator(analyticsPeriodInput)
  .handler(async ({ data }): Promise<Result<{ report: ClientEventsReport }>> => {
    const caller = await requireActionServer(Action.Shop.View);
    if (!caller) return denied;
    const range = analyticsRangeOf(new Date(), data.days);
    const { data: payload, error } = await caller.supabase.rpc("shop_client_events_report", {
      p_from: range.from,
      p_to: range.to,
    });
    if (error) return fail(error, CLIENT_EVENTS_ERROR);
    const parsed = clientEventsReportSchema.safeParse(payload);
    if (!parsed.success) {
      logError(PARSE_FAILED);
      return { ok: false, code: "unavailable", message: CLIENT_EVENTS_ERROR };
    }
    return { ok: true, report: parsed.data };
  });
