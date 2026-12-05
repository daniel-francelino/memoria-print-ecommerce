import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";

const LOG_TAG = "expire_siblings";
const EXPIRE_FAILED = "expire_sibling_failed";
const EXPIRE_KEY_PREFIX = "expire:";

const expiredSessionsSchema = z.object({
  expired_sessions: z
    .array(
      z.object({
        session_id: z.string().nullish(),
        external_id: z.string().nullish(),
      }),
    )
    .nullish(),
});

export async function expireSiblingSessions(
  gateway: Pick<PaymentGateway, "expireSession">,
  outcome: unknown,
): Promise<void> {
  const parsed = expiredSessionsSchema.safeParse(outcome);
  const entries = parsed.success ? (parsed.data.expired_sessions ?? []) : [];
  for (const entry of entries) {
    if (!entry.external_id) continue;
    try {
      await gateway.expireSession(entry.external_id, `${EXPIRE_KEY_PREFIX}${entry.external_id}`);
    } catch {
      logError(LOG_TAG, EXPIRE_FAILED, entry.session_id ?? null);
    }
  }
}
