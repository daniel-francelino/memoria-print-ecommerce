import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, MoreHorizontal, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";

import { IconButton } from "@/components/admin/icon-button";
import { ChatThread, type ThreadItem } from "@/components/orders/chat-thread";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import {
  CHAT_DELETE_WINDOW_MS,
  CHAT_MAX_LENGTH,
  ChatAuthor,
  ChatKind,
  type ChatMessage,
} from "@/lib/orders/chat-types";
import {
  deleteOrderChatMessage,
  listOrderChat,
  markOrderChatRead,
  sendOrderChatMessage,
  setOrderChatState,
} from "@/lib/orders/chat.functions";
import { OrderStatus, type OrderDetail } from "@/lib/orders/types";

type Mode = "message" | "internal_note";

/** The conversation of the order: what the customer writes on the tracking page and the answers. */
export function OrderChatPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const key = ["order-chat", order.id];
  const canChat = can(auth, "orders.chat");
  const cancelled = order.status === OrderStatus.Cancelled;

  const [mode, setMode] = useState<Mode>("message");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastCount = useRef(0);

  const query = useQuery({
    queryKey: key,
    queryFn: () => listOrderChat({ data: { orderId: order.id } }),
    enabled: canChat,
    // A new message shows up within seconds; nothing to ask for while the tab is in the background.
    refetchInterval: () => (document.visibilityState === "visible" ? 5000 : false),
    refetchOnWindowFocus: true,
  });
  const chat = query.data?.ok ? query.data.chat : null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const unread = chat
    ? chat.messages.filter(
        (message) =>
          message.author === ChatAuthor.Customer &&
          !message.deleted &&
          message.number > chat.teamRead,
      ).length
    : 0;

  // Reading the panel marks the messages as read.
  useEffect(() => {
    const element = sectionRef.current;
    if (!element || !chat || unread === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((entry) => entry.isIntersecting) &&
          document.visibilityState === "visible"
        ) {
          observer.disconnect();
          void markOrderChatRead({ data: { orderId: order.id } }).then(refresh);
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(element);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat?.teamRead, unread, order.id]);

  // The latest message stays in view.
  const count = chat?.messages.length ?? 0;
  useEffect(() => {
    if (count > lastCount.current) {
      const list = listRef.current;
      if (list) list.scrollTop = list.scrollHeight;
    }
    lastCount.current = count;
  }, [count]);

  if (!canChat) return null;

  async function send() {
    const body = text.trim();
    if (busy || !body) return;
    setBusy(true);
    try {
      const result = await sendOrderChatMessage({ data: { orderId: order.id, kind: mode, body } });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setText("");
      await refresh();
    } catch {
      toast.error("Não foi possível enviar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(message: ChatMessage) {
    const result = await deleteOrderChatMessage({ data: { id: message.id } });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    await refresh();
  }

  async function setState(change: { muted?: boolean; blocked?: boolean; closed?: boolean }) {
    const result = await setOrderChatState({ data: { orderId: order.id, ...change } });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    await refresh();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter breaks the line.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  const now = Date.now();
  const lastTeamNumber = chat
    ? Math.max(
        0,
        ...chat.messages
          .filter(
            (message) =>
              message.author === ChatAuthor.Team &&
              message.kind === ChatKind.Message &&
              !message.deleted,
          )
          .map((message) => message.number),
      )
    : 0;

  const items: ThreadItem[] = (chat?.messages ?? []).map((message): ThreadItem => {
    const common = { key: message.id, at: message.createdAt };
    if (message.deleted) {
      return {
        ...common,
        side: message.author === ChatAuthor.Customer ? "other" : "mine",
        text: "Mensagem apagada",
        struck: true,
      };
    }
    if (message.kind === ChatKind.Event) return { ...common, side: "system", text: message.body };
    if (message.author === ChatAuthor.Customer) {
      return {
        ...common,
        side: "other",
        text: message.body,
        name: message.customerName ?? "Cliente",
      };
    }
    if (message.author === ChatAuthor.System) {
      return { ...common, side: "system", text: message.body };
    }
    const deletable =
      message.mine && now - new Date(message.createdAt).getTime() < CHAT_DELETE_WINDOW_MS;
    return {
      ...common,
      side: message.kind === ChatKind.InternalNote ? "note" : "mine",
      text: message.body,
      name:
        message.kind === ChatKind.InternalNote
          ? `Nota interna${message.authorName ? ` · ${message.authorName}` : ""}`
          : (message.authorName ?? null),
      status:
        message.kind === ChatKind.Message &&
        message.number === lastTeamNumber &&
        chat &&
        chat.customerRead >= message.number
          ? "Vista pelo cliente"
          : undefined,
      action: deletable ? (
        <IconButton
          label="Apagar mensagem"
          icon={Trash2}
          destructive
          onClick={() => void remove(message)}
        />
      ) : undefined,
    };
  });

  return (
    <section
      ref={sectionRef}
      className="space-y-3 rounded-2xl border border-border bg-card p-5"
      aria-label="Conversa"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <MessageCircle className="size-5 text-muted-foreground" aria-hidden="true" />
          Conversa
          {unread > 0 ? (
            <Badge>
              {unread} nova{unread === 1 ? "" : "s"}
            </Badge>
          ) : null}
        </h2>
        <div className="flex items-center gap-2">
          {chat?.settings.muted ? <Badge variant="outline">Silenciada</Badge> : null}
          {chat?.settings.blocked ? <Badge variant="outline">Link bloqueado</Badge> : null}
          {chat?.settings.closed ? <Badge variant="outline">Encerrada</Badge> : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="Opções da conversa">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Conversa</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={chat?.settings.muted ?? false}
                onCheckedChange={(checked) => void setState({ muted: checked === true })}
              >
                Silenciar notificações
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={chat?.settings.blocked ?? false}
                onCheckedChange={(checked) => void setState({ blocked: checked === true })}
              >
                Bloquear o cliente de escrever
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={chat?.settings.closed ?? false}
                onCheckedChange={(checked) => void setState({ closed: checked === true })}
              >
                Encerrar a conversa
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        O cliente escreve pela página do pedido (botão «Compartilhar com o cliente»). Ele vê as
        respostas como «Memoria Print». As notas internas ficam só para a equipe.
      </p>

      {query.isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : query.data && !query.data.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {query.data.message}
        </p>
      ) : (
        <div
          ref={listRef}
          className="max-h-96 overflow-y-auto rounded-xl border border-border bg-background p-3"
        >
          <ChatThread
            items={items}
            empty={
              <p className="py-6 text-center text-sm text-muted-foreground">
                Ainda não há mensagens. Quando o cliente abrir o link e escrever, aparece aqui.
              </p>
            }
          />
        </div>
      )}

      {cancelled ? (
        <p className="text-sm text-muted-foreground">
          Esta encomenda foi cancelada: a conversa fica só para leitura.
        </p>
      ) : (
        <div className="space-y-2">
          <div role="group" aria-label="Tipo de mensagem" className="flex gap-1">
            <Button
              type="button"
              size="sm"
              variant={mode === "message" ? "default" : "outline"}
              aria-pressed={mode === "message"}
              onClick={() => setMode("message")}
            >
              Responder ao cliente
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "internal_note" ? "default" : "outline"}
              aria-pressed={mode === "internal_note"}
              onClick={() => setMode("internal_note")}
            >
              Nota interna
            </Button>
          </div>
          <div className="flex items-end gap-2">
            <Textarea
              aria-label={mode === "message" ? "Resposta ao cliente" : "Nota interna"}
              placeholder={
                mode === "message"
                  ? "Escreva a resposta ao cliente"
                  : "Anote algo só para a equipe (o cliente não vê)"
              }
              rows={2}
              maxLength={CHAT_MAX_LENGTH}
              value={text}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={onKeyDown}
              className={mode === "internal_note" ? "border-amarelo bg-amarelo/10" : undefined}
            />
            <Button type="button" disabled={busy || text.trim() === ""} onClick={() => void send()}>
              <Send aria-hidden="true" />
              {busy ? "Enviando…" : mode === "message" ? "Enviar" : "Anotar"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
