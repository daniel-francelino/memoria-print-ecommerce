import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Bell,
  BellOff,
  Clock,
  Info,
  Lock,
  LockOpen,
  Mail,
  MessageCircle,
  MessageSquareText,
  MoreHorizontal,
  Send,
  StickyNote,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";

import { IconButton } from "@/components/shared/admin/icon-button";
import { ChatThread, type ThreadItem } from "@/components/erp/orders/chat-thread";
import {
  InternalNoteDialog,
  ServiceHoursDialog,
  TemplatesDialog,
} from "@/components/erp/orders/order-chat-extras";
import { WhatsAppIcon } from "@/components/shared/icons/whatsapp-icon";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { Textarea } from "@/components/shared/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  CHAT_DELETE_WINDOW_MS,
  CHAT_MAX_LENGTH,
  ChatAuthor,
  ChatKind,
  fillTemplate,
  type ChatMessage,
  type ChatTemplate,
} from "@/lib/erp/orders/chat-types";
import {
  deleteOrderChatMessage,
  getOrderContact,
  listChatExtras,
  listOrderChat,
  markOrderChatRead,
  sendOrderChatMessage,
  setOrderChatState,
} from "@/lib/erp/orders/chat.functions";
import { getOrderPortalLink } from "@/lib/erp/orders/portal.functions";
import { portalUrlOf } from "@/lib/erp/orders/portal-types";
import { formatDate } from "@/lib/shared/format";
import { OrderStatus, type OrderDetail } from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";

/** The conversation of the order: what the customer writes on the tracking page and the answers. */
export function OrderChatPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const key = ["order-chat", order.id];
  const canChat = can(auth, "orders.chat");
  const cancelled = order.status === OrderStatus.Cancelled;

  const [noting, setNoting] = useState(false);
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

  // Ready answers and the service-hours text, shared by the whole team.
  const extrasKey = ["order-chat-extras"];
  const extrasQuery = useQuery({
    queryKey: extrasKey,
    queryFn: () => listChatExtras(),
    enabled: canChat,
    staleTime: 60_000,
  });
  const templates = extrasQuery.data?.ok ? extrasQuery.data.templates : [];
  const serviceHours = extrasQuery.data?.ok ? extrasQuery.data.serviceHours : "";
  const refreshExtras = () => queryClient.invalidateQueries({ queryKey: extrasKey });
  const [managing, setManaging] = useState(false);
  const [editingHours, setEditingHours] = useState(false);

  // To tell the customer by hand (WhatsApp or e-mail): who they are and the link of the order.
  const contactQuery = useQuery({
    queryKey: ["order-contact", order.id],
    queryFn: () => getOrderContact({ data: { orderId: order.id } }),
    enabled: canChat,
    staleTime: 60_000,
  });
  const contact = contactQuery.data?.ok ? contactQuery.data.contact : null;
  const canShare = can(auth, "orders.share");
  const linkQuery = useQuery({
    queryKey: ["order-portal-link", order.id],
    queryFn: () => getOrderPortalLink({ data: { orderId: order.id } }),
    enabled: canChat && canShare,
    staleTime: 30_000,
  });
  const portalLink = linkQuery.data?.ok ? linkQuery.data.link : null;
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
      const result = await sendOrderChatMessage({
        data: { orderId: order.id, kind: "message", body },
      });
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

  const firstName = (order.customer?.name ?? "").trim().split(/\s+/)[0] ?? "";
  const values = {
    cliente: firstName || "tudo bem",
    numero: order.number,
    prazo: order.dueDate ? formatDate(order.dueDate) : "a combinar",
  };

  /** Puts a ready answer in the box, after what is already typed; the person reviews and sends. */
  function insertTemplate(template: ChatTemplate) {
    const filled = fillTemplate(template.body, values);
    setText((current) => (current.trim() ? `${current.trimEnd()}\n\n${filled}` : filled));
  }

  // A notice by hand: opens WhatsApp or the e-mail with the message and the link already written.
  const noticeUrl = portalLink ? portalUrlOf(window.location.origin, portalLink.token) : null;
  const noticeText = `Oi, ${firstName || "tudo bem"}! Tem novidade no seu pedido ${order.number}. Acompanhe por aqui: ${noticeUrl ?? ""}
Senha: ${portalLink?.password ?? ""}`;
  const noticeWhy = !noticeUrl
    ? "Crie o link em «Compartilhar com o cliente» primeiro."
    : undefined;

  function notifyByWhatsapp() {
    const digits = (contact?.phone ?? "").replace(/\D/g, "");
    if (!digits || !noticeUrl) return;
    window.open(
      `https://wa.me/${digits}?text=${encodeURIComponent(noticeText)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function notifyByEmail() {
    if (!contact?.email || !noticeUrl) return;
    const subject = `Novidade no seu pedido ${order.number}`;
    window.location.href = `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(noticeText)}`;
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
    <SectionCard
      className="space-y-3"
      ref={sectionRef}

      aria-label="Conversa"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <MessageCircle className="size-5 text-muted-foreground" aria-hidden="true" />
          Conversa
          <TooltipProvider delayDuration={250}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Como funciona a conversa"
                  className="rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Info className="size-4" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs text-sm font-normal">
                O cliente escreve pela página do pedido (botão «Compartilhar com o cliente»). Ele vê
                as respostas como «Memoria Print». As notas internas ficam só para a equipe.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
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
              <DropdownMenuItem onSelect={() => void setState({ muted: !chat?.settings.muted })}>
                {chat?.settings.muted ? (
                  <Bell aria-hidden="true" />
                ) : (
                  <BellOff aria-hidden="true" />
                )}
                {chat?.settings.muted ? "Reativar notificações" : "Silenciar notificações"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => void setState({ blocked: !chat?.settings.blocked })}
              >
                {chat?.settings.blocked ? (
                  <UserCheck aria-hidden="true" />
                ) : (
                  <Ban aria-hidden="true" />
                )}
                {chat?.settings.blocked
                  ? "Liberar o cliente para escrever"
                  : "Bloquear o cliente de escrever"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void setState({ closed: !chat?.settings.closed })}>
                {chat?.settings.closed ? (
                  <LockOpen aria-hidden="true" />
                ) : (
                  <Lock aria-hidden="true" />
                )}
                {chat?.settings.closed ? "Reabrir a conversa" : "Encerrar a conversa"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setManaging(true)}>
                <MessageSquareText aria-hidden="true" />
                Respostas prontas…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setEditingHours(true)}>
                <Clock aria-hidden="true" />
                Horário de atendimento…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Avisar o cliente</DropdownMenuLabel>
              <DropdownMenuItem
                disabled={!contact?.phone || !noticeUrl}
                title={noticeWhy ?? (contact?.phone ? undefined : "O cliente não tem telefone.")}
                onSelect={notifyByWhatsapp}
              >
                <WhatsAppIcon className="size-4" />
                Por WhatsApp
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!contact?.email || !noticeUrl}
                title={noticeWhy ?? (contact?.email ? undefined : "O cliente não tem e-mail.")}
                onSelect={notifyByEmail}
              >
                <Mail aria-hidden="true" />
                Por e-mail
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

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
        <div className="flex items-end gap-2">
          <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
            <IconButton
              label="Nota interna (só a equipe vê)"
              icon={StickyNote}
              variant="outline"
              onClick={() => setNoting(true)}
            />
            <DropdownMenu>
              <TooltipProvider delayDuration={250}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label="Respostas prontas"
                      >
                        <MessageSquareText aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>Respostas prontas</TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <DropdownMenuContent align="start" className="max-h-72 w-72 overflow-y-auto">
                {templates.length === 0 ? (
                  <DropdownMenuLabel>Nenhuma resposta pronta</DropdownMenuLabel>
                ) : (
                  templates.map((template) => (
                    <DropdownMenuItem key={template.id} onSelect={() => insertTemplate(template)}>
                      {template.title}
                    </DropdownMenuItem>
                  ))
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setManaging(true)}>
                  Gerir respostas…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <Textarea
            aria-label="Mensagem para o cliente"
            placeholder="Escreva a mensagem para o cliente"
            rows={2}
            maxLength={CHAT_MAX_LENGTH}
            value={text}
            disabled={busy}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <Button
            type="button"
            disabled={busy || text.trim() === ""}
            onClick={() => void send()}
            loading={busy}
          >
            <Send aria-hidden="true" />
            Enviar
          </Button>
        </div>
      )}

      <InternalNoteDialog
        open={noting}
        orderId={order.id}
        onClose={() => setNoting(false)}
        onSaved={refresh}
      />
      <TemplatesDialog
        open={managing}
        templates={templates}
        onClose={() => setManaging(false)}
        onChanged={refreshExtras}
      />
      <ServiceHoursDialog
        open={editingHours}
        current={serviceHours}
        onClose={() => setEditingHours(false)}
        onSaved={refreshExtras}
      />
    </SectionCard>
  );
}
