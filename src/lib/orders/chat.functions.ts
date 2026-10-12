import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/auth/server-guards";
import { denied, fail, type Result } from "@/lib/server-utils";
import { getSupabaseAnonClient } from "@/lib/supabase/anon";

import {
  CHAT_MAX_LENGTH,
  type ChatMessage,
  type OrderChat,
  type PortalChatList,
  type PortalChatSend,
} from "./chat-types";

const id = z.string().uuid();
const body = z.string().trim().min(1, "Escreva uma mensagem.").max(CHAT_MAX_LENGTH);
const token = z.string().min(16).max(128);

// The team -------------------------------------------------------------------

const listSchema = z.object({ orderId: id, after: z.number().int().min(0).optional() });

/**
 * The conversation of an order. Without `after` the latest messages come; with it, only the newer
 * ones (the page asks every few seconds). Needs `orders.chat`.
 */
export const listOrderChat = createServerFn({ method: "POST" })
  .validator(listSchema)
  .handler(async ({ data }): Promise<Result<{ chat: OrderChat }>> => {
    const caller = await requireActionServer("orders.chat");
    if (!caller) return denied;

    let query = caller.supabase
      .from("order_messages")
      .select(
        "id, number, author, kind, body, customer_name, author_user_id, created_at, deleted_at",
      )
      .eq("order_id", data.orderId);
    query =
      data.after !== undefined
        ? query.gt("number", data.after).order("number").limit(200)
        : query.order("number", { ascending: false }).limit(100);

    const [messages, settings, reads, people] = await Promise.all([
      query,
      caller.supabase
        .from("order_chat_settings")
        .select("muted, blocked, closed_at")
        .eq("order_id", data.orderId)
        .maybeSingle(),
      caller.supabase
        .from("order_message_reads")
        .select("side, last_read_number")
        .eq("order_id", data.orderId),
      caller.supabase.rpc("order_assignees"),
    ]);
    if (messages.error) return fail(messages.error, "Não foi possível carregar a conversa.");

    const names = new Map(
      ((people.data ?? []) as { id: string; name: string }[]).map((person) => [
        person.id,
        person.name,
      ]),
    );
    const rows = [...(messages.data ?? [])];
    if (data.after === undefined) rows.reverse();

    const readOf = (side: string) =>
      Number((reads.data ?? []).find((row) => row["side"] === side)?.["last_read_number"] ?? 0);

    return {
      ok: true,
      chat: {
        messages: rows.map((row): ChatMessage => ({
          id: row["id"] as string,
          number: row["number"] as number,
          author: row["author"] as ChatMessage["author"],
          kind: row["kind"] as ChatMessage["kind"],
          body: row["body"] as string,
          customerName: row["customer_name"] as string | null,
          authorName: names.get(row["author_user_id"] as string) ?? null,
          mine: row["author_user_id"] === caller.userId,
          createdAt: row["created_at"] as string,
          deleted: row["deleted_at"] !== null,
        })),
        settings: {
          muted: settings.data?.["muted"] === true,
          blocked: settings.data?.["blocked"] === true,
          closed: !!settings.data?.["closed_at"],
        },
        customerRead: readOf("customer"),
        teamRead: readOf("team"),
      },
    };
  });

const sendSchema = z.object({
  orderId: id,
  kind: z.enum(["message", "internal_note"]),
  body,
});

/** Answers the customer, or leaves a note only the team sees. Needs `orders.chat`. */
export const sendOrderChatMessage = createServerFn({ method: "POST" })
  .validator(sendSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.chat");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("chat_team_send", {
      p_order: data.orderId,
      p_kind: data.kind,
      p_body: data.body,
    });
    if (error) return fail(error, "Não foi possível enviar a mensagem.");
    return { ok: true };
  });

/** The author can delete their own message for 5 minutes. */
export const deleteOrderChatMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id }))
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.chat");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("chat_team_delete", { p_id: data.id });
    if (error) return fail(error, "Não foi possível apagar a mensagem.");
    return { ok: true };
  });

export const markOrderChatRead = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: id }))
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.chat");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("chat_team_mark_read", {
      p_order: data.orderId,
      p_number: null,
    });
    if (error) return fail(error);
    return { ok: true };
  });

const stateSchema = z.object({
  orderId: id,
  muted: z.boolean().optional(),
  blocked: z.boolean().optional(),
  closed: z.boolean().optional(),
});

/** Mutes, blocks or closes the conversation; what is left out stays as it was. */
export const setOrderChatState = createServerFn({ method: "POST" })
  .validator(stateSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.chat");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("chat_set_state", {
      p_order: data.orderId,
      p_muted: data.muted ?? null,
      p_blocked: data.blocked ?? null,
      p_closed: data.closed ?? null,
    });
    if (error) return fail(error, "Não foi possível salvar.");
    return { ok: true };
  });

// The customer -----------------------------------------------------------------

/**
 * What the customer can do in the conversation. No session: the database functions validate the
 * secret code themselves and return only what the customer may read.
 */
const callPublic = async <T>(name: string, args: Record<string, unknown>) => {
  const { data, error } = await getSupabaseAnonClient().rpc(name, args);
  if (error) {
    console.error(`[order-chat] ${name} failed:`, error.message);
    return null;
  }
  return data as T;
};

const portalListSchema = z.object({
  token,
  after: z.number().int().min(0).optional(),
  before: z.number().int().min(1).optional(),
});

export const listPortalChat = createServerFn({ method: "POST" })
  .validator(portalListSchema)
  .handler(async ({ data }): Promise<PortalChatList | null> =>
    callPublic<PortalChatList>("chat_customer_list", {
      p_token: data.token,
      p_after: data.after ?? 0,
      p_before: data.before ?? null,
      p_limit: 30,
    }),
  );

const portalSendSchema = z.object({
  token,
  name: z.string().trim().min(1, "Conte como podemos te chamar.").max(60),
  body,
});

export const sendPortalChat = createServerFn({ method: "POST" })
  .validator(portalSendSchema)
  .handler(async ({ data }): Promise<PortalChatSend | null> =>
    callPublic<PortalChatSend>("chat_customer_send", {
      p_token: data.token,
      p_name: data.name,
      p_body: data.body,
    }),
  );

export const markPortalChatRead = createServerFn({ method: "POST" })
  .validator(z.object({ token, number: z.number().int().min(0) }))
  .handler(async ({ data }): Promise<null> => {
    await callPublic<null>("chat_customer_mark_read", {
      p_token: data.token,
      p_number: data.number,
    });
    return null;
  });
