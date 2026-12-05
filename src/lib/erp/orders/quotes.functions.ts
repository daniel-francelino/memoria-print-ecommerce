import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { getPortalClient } from "@/lib/erp/orders/portal-session";
import type {
  OrderQuote,
  PortalQuoteAnswer,
  PortalQuoteResult,
  QuoteResponse,
  QuoteSnapshot,
} from "./quote-types";
import type { RpcName } from "@/lib/shared/supabase/types";
import { logError } from "@/lib/shared/logger";
import { Action } from "@/lib/shared/auth/actions";
import { QuoteStatus } from "./quote-types";
import { QuoteDecision } from "@/lib/erp/orders/quote-types";

const id = z.string().uuid();
const token = z.string().min(16).max(128);

const sendSchema = z.object({
  orderId: id,
  validDays: z.number().int().min(1, "Use de 1 a 60 dias.").max(60, "Use de 1 a 60 dias."),
  paymentNotes: z.string().trim().max(500, "Use no máximo 500 caracteres.").optional(),
});

export const sendOrderQuote = createServerFn({ method: "POST" })
  .validator(sendSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer(Action.Orders.Share);
    if (!caller) return denied;

    const { data: version, error } = await caller.supabase.rpc("send_order_quote", {
      p_order: data.orderId,
      p_valid_days: data.validDays,
      p_payment_notes: data.paymentNotes ?? null,
    });
    if (error) return fail(error, "Não foi possível enviar o orçamento.");
    return { ok: true, version };
  });

export const listOrderQuotes = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: id }))
  .handler(
    async ({ data }): Promise<Result<{ quotes: OrderQuote[]; changedSinceSent: boolean }>> => {
      const caller = await requireActionServer(Action.Orders.Share);
      if (!caller) return denied;

      const [quotes, order] = await Promise.all([
        caller.supabase
          .from("order_quotes")
          .select(
            "id, version, status, valid_until, sent_at, payment_notes, snapshot, order_quote_responses(kind, customer_name, message, created_at)",
          )
          .eq("order_id", data.orderId)
          .order("version", { ascending: false }),
        caller.supabase.from("orders").select("updated_at").eq("id", data.orderId).maybeSingle(),
      ]);
      if (quotes.error) return fail(quotes.error, "Não foi possível carregar o orçamento.");

      const list = (quotes.data ?? []).map((row): OrderQuote => {
        const responses = (row["order_quote_responses"] ?? []) as {
          kind: QuoteResponse["kind"];
          customer_name: string;
          message: string | null;
          created_at: string;
        }[];
        const last = [...responses].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        const status = row["status"] as QuoteStatus;
        const expired = status === QuoteStatus.Sent && new Date(row["valid_until"]) <= new Date();
        return {
          id: row["id"],
          version: row["version"],
          status: expired ? "expired" : status,
          validUntil: row["valid_until"],
          sentAt: row["sent_at"],
          paymentNotes: row["payment_notes"],
          snapshot: row["snapshot"] as QuoteSnapshot,
          response: last
            ? {
                kind: last.kind,
                name: last.customer_name,
                message: last.message,
                at: last.created_at,
              }
            : null,
        };
      });

      const current = list.find((quote) => quote.status !== QuoteStatus.Superseded);
      const updatedAt = order.data?.["updated_at"];
      const changedSinceSent =
        !!current &&
        !!updatedAt &&
        new Date(updatedAt).getTime() > new Date(current.sentAt).getTime() + 2000;

      return { ok: true, quotes: list, changedSinceSent };
    },
  );

const callPublic = async <T>(name: RpcName, args: Record<string, unknown>) => {
  const linkToken = args["p_token"];
  const client =
    typeof linkToken === "string" ? getPortalClient(linkToken) : getSupabaseAnonClient();
  const { data, error } = await client.rpc(name, args as never);
  if (error) {
    logError(`[order-quote] ${name} failed:`, error.message);
    return null;
  }
  return data as T;
};

export const openPortalQuote = createServerFn({ method: "POST" })
  .validator(z.object({ token }))
  .handler(async ({ data }): Promise<PortalQuoteResult | null> =>
    callPublic<PortalQuoteResult>("resolve_order_quote", { p_token: data.token }),
  );

const answerSchema = z.object({
  token,
  quoteId: id,
  kind: z.nativeEnum(QuoteDecision),
  name: z.string().trim().min(1, "Conte como podemos te chamar.").max(60),
  message: z.string().trim().max(2000).optional(),
});

export const respondPortalQuote = createServerFn({ method: "POST" })
  .validator(answerSchema)
  .handler(async ({ data }): Promise<PortalQuoteAnswer | null> =>
    callPublic<PortalQuoteAnswer>("respond_order_quote", {
      p_token: data.token,
      p_quote: data.quoteId,
      p_kind: data.kind,
      p_name: data.name,
      p_message: data.message ?? null,
    }),
  );
