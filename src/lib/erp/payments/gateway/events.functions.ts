import { createServerFn } from "@tanstack/react-start";
import {
  EVENT_PROCESS_FAILED_MESSAGE,
  reprocessGatewayEvent,
  type ReprocessSummary,
} from "@/lib/erp/payments/gateway/events/reprocess";
import { expireSiblingSessions } from "@/lib/erp/payments/gateway/expire-siblings";
import {
  resolveStripeSecretKey,
  resolveWebhookConfig,
} from "@/lib/erp/payments/gateway/webhook/ingest";
import { gatewayEventsSchema, reprocessEventSchema } from "@/lib/erp/payments/schemas";
import {
  paymentExceptionReasonLabels,
  type GatewayEventRow,
  type PaymentExceptionReason,
} from "@/lib/erp/payments/types";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import type { GatewayEventState } from "@/lib/shared/payments/records";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";

const EVENTS_LIMIT = 100;
const GENERIC_FAILURE_LABEL = "Falha ao processar";

const errorLabelOf = (raw: string | null): string | null => {
  if (raw === null) return null;
  return Object.prototype.hasOwnProperty.call(paymentExceptionReasonLabels, raw)
    ? paymentExceptionReasonLabels[raw as PaymentExceptionReason]
    : GENERIC_FAILURE_LABEL;
};
const EVENTS_LOAD_ERROR = "Não foi possível carregar os eventos do gateway.";

const EVENT_COLUMNS =
  "id, provider, event_id, type, livemode, state, attempts, next_attempt_at, last_error, received_at, processed_at, session_id, payment_id";

export const listGatewayEvents = createServerFn({ method: "GET" })
  .validator(gatewayEventsSchema)
  .handler(async ({ data }): Promise<Result<{ rows: GatewayEventRow[] }>> => {
    const caller = await requireActionServer(Action.Payments.Gateway);
    if (!caller) return denied;

    const base = caller.supabase.from("payment_gateway_events").select(EVENT_COLUMNS);
    const { data: rows, error } = await (data.state ? base.eq("state", data.state) : base)
      .order("received_at", { ascending: false })
      .limit(EVENTS_LIMIT);
    if (error) return fail(error, EVENTS_LOAD_ERROR);
    return {
      ok: true,
      rows: (rows ?? []).map((row) => ({
        id: row.id,
        provider: row.provider,
        eventId: row.event_id,
        type: row.type,
        livemode: row.livemode,
        state: row.state as GatewayEventState,
        attempts: row.attempts,
        nextAttemptAt: row.next_attempt_at,
        errorLabel: errorLabelOf(row.last_error),
        receivedAt: row.received_at,
        processedAt: row.processed_at,
        sessionId: row.session_id,
        paymentId: row.payment_id,
      })),
    };
  });

export const reprocessEvent = createServerFn({ method: "POST" })
  .validator(reprocessEventSchema)
  .handler(async ({ data }): Promise<Result<ReprocessSummary>> => {
    const caller = await requireActionServer(Action.Payments.Gateway);
    if (!caller) return denied;

    let expectedLivemode: boolean;
    try {
      expectedLivemode = resolveWebhookConfig(readProcessEnv).expectedLivemode;
    } catch {
      return fail({ message: EVENT_PROCESS_FAILED_MESSAGE });
    }
    return reprocessGatewayEvent(
      {
        readState: async (eventId) => {
          const { data: row } = await caller.supabase
            .from("payment_gateway_events")
            .select("state")
            .eq("id", eventId)
            .maybeSingle();
          return row ? (row.state as GatewayEventState) : null;
        },
        rpc: (name, args) => serviceRpc(name, args),
        expectedLivemode,
        expireSiblings: (outcome) =>
          expireSiblingSessions(
            createStripeGateway({
              secretKey: resolveStripeSecretKey(readProcessEnv),
              keepOtherLivemode: true,
            }),
            outcome,
          ),
      },
      data.eventId,
    );
  });
