import { z } from "zod";
import { errorLabel, logError } from "@/lib/shared/logger";
import type { JobHandler } from "@/lib/shared/jobs/runner";
import { createEcbFxProvider } from "@/lib/shared/fx/ecb/ecb-provider.server";
import { ECB_BASE_CURRENCY } from "@/lib/shared/fx/ecb/endpoints";
import type { FxRateProvider } from "@/lib/shared/fx/types";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const FX_REFRESH_JOB_KIND = "fx.refresh";
const LOG_TAG = "fx_refresh";
const MISSING_ERROR = "fx_rate_missing";
const RECORD_FAILED_ERROR = "fx_record_failed";

const targetsSchema = z.array(z.string().regex(/^[A-Z]{3}$/));

export const createFxRefreshHandler =
  (resolveProvider: () => FxRateProvider = () => createEcbFxProvider()): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const targets = targetsSchema.parse(await rpc(ServiceRpc.FxRefreshTargets, {}));
    const quotes = targets.filter((code) => code !== ECB_BASE_CURRENCY);
    if (quotes.length === 0) return;
    const batch = await resolveProvider().fetchRates(
      { base: ECB_BASE_CURRENCY, quotes },
      job.signal,
    );
    let failed = false;
    for (const rate of batch.rates) {
      job.signal.throwIfAborted();
      try {
        await rpc(ServiceRpc.FxRateRecordService, {
          p_base: rate.base,
          p_quote: rate.quote,
          p_rate_micro: rate.rateMicro,
          p_as_of: batch.asOf,
          p_source: batch.source,
        });
      } catch (error) {
        if (job.signal.aborted) throw error;
        failed = true;
        logError(LOG_TAG, RECORD_FAILED_ERROR, rate.quote, errorLabel(error));
      }
    }
    if (batch.missing.length > 0) logError(LOG_TAG, MISSING_ERROR, batch.missing.join(","));
    if (failed) throw new Error(RECORD_FAILED_ERROR);
    if (batch.missing.length > 0) throw new Error(MISSING_ERROR);
  };
