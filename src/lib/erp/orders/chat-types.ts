export const CHAT_MAX_LENGTH = 2000;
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

export type ChatMessage = {
  id: string;
  number: number;
  author: ChatAuthor;
  kind: ChatKind;
  body: string;
  customerName: string | null;
  authorName: string | null;
  mine: boolean;
  createdAt: string;
  deleted: boolean;
};

export type ChatSettings = { muted: boolean; blocked: boolean; closed: boolean };

export type OrderChat = {
  messages: ChatMessage[];
  settings: ChatSettings;
  customerRead: number;
  teamRead: number;
};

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

export type ChatTemplate = { id: string; title: string; body: string };

export type TemplateValues = { cliente: string; numero: string; prazo: string };

export const TEMPLATE_FIELDS = ["cliente", "numero", "prazo"] as const;

export const fillTemplate = (body: string, values: TemplateValues) =>
  body.replace(/\{(cliente|numero|prazo)\}/g, (_, field: keyof TemplateValues) => values[field]);

export type OrderContact = { name: string | null; phone: string | null; email: string | null };
