import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  DIVERGENCE_ALERT_BPS,
  DIVERGENCE_ALERT_MIN_CENTS,
  OPS_PANEL_DAYS,
  conversionRowsSchema,
  divergenceSchema,
  marginRowsSchema,
  qualityRowsSchema,
  type OpsPanels,
} from "./ops-panels-types";

const LOAD_ERROR = "Não foi possível carregar os painéis de operação.";

const requireViewer = async () => {
  const viewer = await requireActionServer(Action.Shop.View);
  if (!viewer) return null;
  return requireActionServer(Action.Pod.View);
};

export const getOpsPanels = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ panels: OpsPanels }>> => {
    const caller = await requireViewer();
    if (!caller) return denied;
    const args = { p_days: OPS_PANEL_DAYS };
    const divergenceArgs = {
      ...args,
      p_min_bps: DIVERGENCE_ALERT_BPS,
      p_min_cents: DIVERGENCE_ALERT_MIN_CENTS,
    };

    const [margin, conversion, quality, divergence] = await Promise.all([
      caller.supabase.rpc("ops_panel_margin", args),
      caller.supabase.rpc("ops_panel_conversion", args),
      caller.supabase.rpc("ops_panel_quality", args),
      caller.supabase.rpc("ops_panel_cost_divergence", divergenceArgs),
    ]);
    const failed = [margin, conversion, quality, divergence].find((result) => result.error);
    if (failed?.error) return fail(failed.error, LOAD_ERROR);

    try {
      return {
        ok: true,
        panels: {
          margin: marginRowsSchema.parse(margin.data),
          conversion: conversionRowsSchema.parse(conversion.data),
          quality: qualityRowsSchema.parse(quality.data),
          divergence: divergenceSchema.parse(divergence.data),
        },
      };
    } catch (error) {
      logError("ops panels parse failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: LOAD_ERROR };
    }
  },
);
