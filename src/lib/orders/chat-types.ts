/** Longest message, in characters (also enforced by the database). */
export const CHAT_MAX_LENGTH = 2000;
/** How long the author can delete a team message, in milliseconds. */
export const CHAT_DELETE_WINDOW_MS = 5 * 60_000;

export const ChatAuthor = {
  Customer: "customer",
  Team: "team",
  System: "system",
} as const;
export type ChatAuthor = (typeof ChatAuthor)[keyof typeof ChatAuthor];

export const ChatKind = {
  Message: "message",
  InternalNote: "internal_note",
  Event: "event",
} as const;
export type ChatKind = (typeof ChatKind)[keyof typeof ChatKind];

/** A message as the team sees it: with the internal notes and who wrote each answer. */
export type ChatMessage = {
  id: string;
  number: number;
  author: ChatAuthor;
  kind: ChatKind;
  body: string;
  /** Name the customer typed (customer messages only). */
  customerName: string | null;
  /** Person of the team who wrote it (team messages only). */
  authorName: string | null;
  /** Written by the person looking at it: the only ones that can be deleted. */
  mine: boolean;
  createdAt: string;
  deleted: boolean;
};

export type ChatSettings = { muted: boolean; blocked: boolean; closed: boolean };

/** The conversation of an order for the team. */
export type OrderChat = {
  messages: ChatMessage[];
  settings: ChatSettings;
  /** Last message number the customer has seen. */
  customerRead: number;
  /** Last message number the team has read. */
  teamRead: number;
};

/** A message as the customer sees it: nothing about who answered for the team. */
export type PortalChatMessage = {
  number: number;
  author: ChatAuthor;
  kind: ChatKind;
  body: string;
  name: string | null;
  at: string;
};

export type PortalChatClosedReason = "cancelled" | "ended" | "closed" | "blocked";

export type PortalChatList =
  | {
      state: "ok";
      messages: PortalChatMessage[];
      closedReason: PortalChatClosedReason | null;
      teamRead: number;
      lastNumber: number;
    }
  | { state: "unavailable" };

export type PortalChatSend =
  | { state: "ok"; message: PortalChatMessage }
  | {
      state:
        | "unavailable"
        | "closed"
        | "blocked"
        | "rate_limited"
        | "wait_reply"
        | "invalid"
        | "name_required";
    };

/** What to tell the customer when a message was not accepted. */
export const portalSendFailure: Record<Exclude<PortalChatSend["state"], "ok">, string> = {
  unavailable: "Este link não está mais disponível.",
  closed: "Esta conversa está encerrada. Para outro assunto, fale com a gente por WhatsApp.",
  blocked: "Não é possível enviar mensagens por este link. Fale com a gente por WhatsApp.",
  rate_limited: "Muitas mensagens em pouco tempo. Tente de novo em alguns minutos.",
  wait_reply: "Já recebemos as suas mensagens. Aguarde a resposta da equipe antes de enviar outra.",
  invalid: "Escreva uma mensagem de até 2.000 caracteres.",
  name_required: "Conte como podemos te chamar.",
};

export const portalClosedText: Record<PortalChatClosedReason, string> = {
  cancelled: "Esta encomenda foi cancelada. Para outro assunto, fale com a gente por WhatsApp.",
  ended: "Esta conversa foi encerrada. Para outro assunto, fale com a gente por WhatsApp.",
  closed: "Esta conversa foi encerrada. Para outro assunto, fale com a gente por WhatsApp.",
  blocked: "Não é possível enviar mensagens por este link. Fale com a gente por WhatsApp.",
};

/** A ready answer the team reuses; `{cliente}`, `{numero}` and `{prazo}` are filled in per order. */
export type ChatTemplate = { id: string; title: string; body: string };

/** What the answer can say about the order it is for. */
export type TemplateValues = { cliente: string; numero: string; prazo: string };

export const TEMPLATE_FIELDS = ["cliente", "numero", "prazo"] as const;

/** Fills the placeholders of a ready answer with the data of the order. */
export const fillTemplate = (body: string, values: TemplateValues) =>
  body.replace(/\{(cliente|numero|prazo)\}/g, (_, field: keyof TemplateValues) => values[field]);

/** Where the customer can be reached, for the notice sent by hand. */
export type OrderContact = { name: string | null; phone: string | null; email: string | null };
