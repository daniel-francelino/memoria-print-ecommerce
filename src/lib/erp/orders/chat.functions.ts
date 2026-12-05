import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { splitPhone } from "@/lib/shared/phone";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { getPortalClient } from "@/lib/erp/orders/portal-session";
import {
  CHAT_MAX_LENGTH,
  type ChatMessage,
  type ChatTemplate,
  type OrderContact,
  type OrderChat,
  type PortalChatList,
  type PortalChatSend,
} from "./chat-types";
import type { RpcName } from "@/lib/shared/supabase/types";
import { logError } from "@/lib/shared/logger";
import { Action } from "@/lib/shared/auth/actions";

const id = z.string().uuid();
const body = z.string().trim().min(1, "Escreva uma mensagem.").max(CHAT_MAX_LENGTH);
const token = z.string().min(16).max(128);

const listSchema = z.object({ orderId: id, after: z.number().int().min(0).optional() });

export const listOrderChat = createServerFn({ method: "POST" })
  .validator(listSchema)
  .handler(async ({ data }): Promise<Result<{ chat: OrderChat }>> => {
    const caller = await requireActionServer(Action.Orders.Chat);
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
          id: row["id"],
          number: row["number"],
          author: row["author"] as ChatMessage["author"],
          kind: row["kind"] as ChatMessage["kind"],
          body: row["body"],
          customerName: row["customer_name"],
          authorName: names.get(row["author_user_id"] as string) ?? null,
          mine: row["author_user_id"] === caller.userId,
          createdAt: row["created_at"],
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

export const sendOrderChatMessage = createServerFn({ method: "POST" })
  .validator(sendSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Chat);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("chat_team_send", {
      p_order: data.orderId,
      p_kind: data.kind,
      p_body: data.body,
    });
    if (error) return fail(error, "Não foi possível enviar a mensagem.");
    return { ok: true };
  });

export const deleteOrderChatMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id }))
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Chat);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("chat_team_delete", { p_id: data.id });
    if (error) return fail(error, "Não foi possível apagar a mensagem.");
    return { ok: true };
  });

export const markOrderChatRead = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: id }))
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Chat);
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

export const setOrderChatState = createServerFn({ method: "POST" })
  .validator(stateSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Chat);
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

const callPublic = async <T>(name: RpcName, args: Record<string, unknown>) => {
  const linkToken = args["p_token"];
  const client =
    typeof linkToken === "string" ? getPortalClient(linkToken) : getSupabaseAnonClient();
  const { data, error } = await client.rpc(name, args as never);
  if (error) {
    logError(`[order-chat] ${name} failed:`, error.message);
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
  body,
});

export const sendPortalChat = createServerFn({ method: "POST" })
  .validator(portalSendSchema)
  .handler(async ({ data }): Promise<PortalChatSend | null> =>
    callPublic<PortalChatSend>("chat_customer_send", {
      p_token: data.token,
      p_name: null,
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

export const listChatExtras = createServerFn({ method: "POST" }).handler(
  async (): Promise<Result<{ templates: ChatTemplate[]; serviceHours: string }>> => {
    const caller = await requireActionServer(Action.Orders.Chat);
    if (!caller) return denied;

    const [templates, config] = await Promise.all([
      caller.supabase
        .from("order_chat_templates")
        .select("id, title, body")
        .order("sort_order")
        .order("created_at"),
      caller.supabase.from("order_chat_config").select("service_hours").maybeSingle(),
    ]);
    if (templates.error)
      return fail(templates.error, "Não foi possível carregar as respostas prontas.");
    return {
      ok: true,
      templates: (templates.data ?? []).map((row) => ({
        id: row["id"],
        title: row["title"],
        body: row["body"],
      })),
      serviceHours: config.data?.["service_hours"] ?? "",
    };
  },
);

const templateSchema = z.object({
  id: id.optional(),
  title: z.string().trim().min(1, "Dê um título.").max(60, "Use no máximo 60 caracteres."),
  body: z.string().trim().min(1, "Escreva o texto.").max(CHAT_MAX_LENGTH),
});

export const saveChatTemplate = createServerFn({ method: "POST" })
  .validator(templateSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Chat);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("save_order_chat_template", {
      p_id: data.id ?? null,
      p_title: data.title,
      p_body: data.body,
    });
    if (error) return fail(error, "Não foi possível salvar a resposta.");
    return { ok: true };
  });

export const deleteChatTemplate = createServerFn({ method: "POST" })
  .validator(z.object({ id }))
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Chat);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("delete_order_chat_template", { p_id: data.id });
    if (error) return fail(error, "Não foi possível apagar a resposta.");
    return { ok: true };
  });

export const setChatServiceHours = createServerFn({ method: "POST" })
  .validator(
    z.object({
      text: z
        .string()
        .trim()
        .min(1, "Escreva o horário.")
        .max(300, "Use no máximo 300 caracteres."),
    }),
  )
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Chat);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("set_order_chat_hours", { p_text: data.text });
    if (error) return fail(error, "Não foi possível salvar o horário.");
    return { ok: true };
  });

export const getOrderContact = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: id }))
  .handler(async ({ data }): Promise<Result<{ contact: OrderContact }>> => {
    const caller = await requireActionServer(Action.Orders.Chat);
    if (!caller) return denied;

    const { data: row } = await caller.supabase
      .from("orders")
      .select("customers(name, phone, phone_country, email)")
      .eq("id", data.orderId)
      .maybeSingle();
    const raw = row?.["customers"] as unknown as
      | { name: string; phone: string | null; phone_country: string | null; email: string | null }
      | { name: string; phone: string | null; phone_country: string | null; email: string | null }[]
      | null;
    const customer = Array.isArray(raw) ? raw[0] : raw;
    const phone = customer?.phone ? splitPhone(customer.phone, customer.phone_country).phone : null;
    return {
      ok: true,
      contact: { name: customer?.name ?? null, phone, email: customer?.email ?? null },
    };
  });

export const getPortalChatConfig = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ serviceHours: string } | null> =>
    callPublic<{ serviceHours: string }>("chat_public_config", {}),
);
