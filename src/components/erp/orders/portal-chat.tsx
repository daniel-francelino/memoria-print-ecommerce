import { MessageCircle, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChatThread, type ThreadItem } from "@/components/erp/orders/chat-thread";
import { Button } from "@/components/shared/ui/button";
import { Textarea } from "@/components/shared/ui/textarea";
import {
  CHAT_MAX_LENGTH,
  ChatAuthor,
  ChatKind,
  portalClosedText,
  portalSendFailure,
  type PortalChatClosedReason,
  type PortalChatMessage,
} from "@/lib/erp/orders/chat-types";
import {
  getPortalChatConfig,
  listPortalChat,
  markPortalChatRead,
  sendPortalChat,
} from "@/lib/erp/orders/chat.functions";
import { SectionCard } from "@/components/shared/admin/section-card";
import { attempt } from "@/lib/shared/attempt";

const FAST_MS = 5_000;
const SLOW_MS = 30_000;

type Pending = { id: number; body: string; status: "sending" | "failed"; error?: string };

const isVisible = () => document.visibilityState === "visible";

const readKey = (token: string) => `memoria-print:chat-read:${token.slice(0, 16)}`;
const readStored = (token: string) => {
  try {
    return Number(window.localStorage.getItem(readKey(token)) ?? 0) || 0;
  } catch {
    return 0;
  }
};
const storeRead = (token: string, number: number) => {
  attempt(() => {
    window.localStorage.setItem(readKey(token), String(number));
  });
};

const merge = (current: PortalChatMessage[], incoming: PortalChatMessage[]) => {
  const byNumber = new Map(current.map((message) => [message.number, message]));
  for (const message of incoming) byNumber.set(message.number, message);
  return [...byNumber.values()].sort((a, b) => a.number - b.number);
};

export function PortalChat({
  token,
  active,
  onUnreadChange,
}: {
  token: string;
  active: boolean;
  onUnreadChange?: (count: number) => void;
}) {
  const [messages, setMessages] = useState<PortalChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failedLoad, setFailedLoad] = useState(false);
  const [closedReason, setClosedReason] = useState<PortalChatClosedReason | null>(null);
  const [teamRead, setTeamRead] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState("");
  const [away, setAway] = useState(0);

  const [serviceHours, setServiceHours] = useState("");
  const lastNumber = useRef(0);
  const readUpTo = useRef(readStored(token));
  const [readNumber, setReadNumber] = useState(() => readStored(token));
  const activeRef = useRef(active);
  const pendingId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const baseTitle = useRef("");

  useEffect(() => {
    void getPortalChatConfig()
      .then((config) => setServiceHours(config?.serviceHours ?? ""))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    baseTitle.current = document.title;
    return () => {
      document.title = baseTitle.current;
    };
  }, []);

  const markRead = useCallback(
    (upTo: number) => {
      if (upTo <= readUpTo.current || !isVisible() || !activeRef.current) return;
      readUpTo.current = upTo;
      setReadNumber(upTo);
      storeRead(token, upTo);
      void markPortalChatRead({ data: { token, number: upTo } }).catch(() => undefined);
    },
    [token],
  );

  const load = useCallback(
    async (mode: "first" | "poll" | "older") => {
      const first = mode === "first";
      const oldest = mode === "older" ? (messagesRef.current[0]?.number ?? 0) : 0;
      let result;
      try {
        result = await listPortalChat({
          data: {
            token,
            ...(mode === "poll" ? { after: lastNumber.current } : {}),
            ...(mode === "older" && oldest > 1 ? { before: oldest } : {}),
          },
        });
      } catch {
        if (first) setFailedLoad(true);
        return;
      }
      if (!result || result.state !== "ok") {
        if (first) setFailedLoad(true);
        return;
      }
      setFailedLoad(false);
      setLoaded(true);
      setClosedReason(result.closedReason);
      setTeamRead(result.teamRead);
      if (mode !== "poll")
        setHasMore(result.messages.length >= 30 && (result.messages[0]?.number ?? 1) > 1);

      const incoming = result.messages;
      if (incoming.length === 0) return;
      const newest = incoming[incoming.length - 1]?.number ?? 0;
      const fromTeam = incoming.some(
        (message) => message.author !== ChatAuthor.Customer && message.number > lastNumber.current,
      );
      if (mode !== "older" && newest > lastNumber.current) lastNumber.current = newest;
      setMessages((current) => merge(current, incoming));

      if (mode === "poll" && fromTeam && (!isVisible() || !activeRef.current)) {
        setAway((count) => count + 1);
      }
      if (mode !== "older") markRead(lastNumber.current);
    },
    [token, markRead],
  );

  const unread = messages.filter(
    (message) => message.author === ChatAuthor.Team && message.number > readNumber,
  ).length;
  useEffect(() => {
    onUnreadChange?.(unread);
  }, [unread, onUnreadChange]);

  const messagesRef = useRef<PortalChatMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    void load("first");
  }, [load]);

  useEffect(() => {
    if (!loaded) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      void load("poll").finally(() => {
        timer = setTimeout(tick, isVisible() ? FAST_MS : SLOW_MS);
      });
    };
    timer = setTimeout(tick, isVisible() ? FAST_MS : SLOW_MS);
    return () => clearTimeout(timer);
  }, [loaded, load]);

  useEffect(() => {
    activeRef.current = active;
    if (!active) return;
    setAway(0);
    markRead(lastNumber.current);
  }, [active, markRead]);

  useEffect(() => {
    const onVisible = () => {
      if (!isVisible()) return;
      setAway(0);
      markRead(lastNumber.current);
      void load("poll");
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load, markRead]);

  useEffect(() => {
    document.title = away > 0 ? `(${away}) ${baseTitle.current}` : baseTitle.current;
  }, [away]);

  const total = messages.length + pending.length;
  const lastTotal = useRef(0);
  useEffect(() => {
    if (total > lastTotal.current) {
      const list = listRef.current;
      if (list) list.scrollTop = list.scrollHeight;
    }
    lastTotal.current = total;
  }, [total]);

  const deliver = useCallback(
    async (item: Pending) => {
      setPending((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, status: "sending" as const } : entry,
        ),
      );
      let result;
      try {
        result = await sendPortalChat({ data: { token, body: item.body } });
      } catch {
        result = null;
      }

      if (result?.state === "ok") {
        setPending((current) => current.filter((entry) => entry.id !== item.id));
        setMessages((current) => merge(current, [result.message]));
        lastNumber.current = Math.max(lastNumber.current, result.message.number);
        readUpTo.current = Math.max(readUpTo.current, result.message.number);
        setReadNumber(readUpTo.current);
        storeRead(token, readUpTo.current);
        return;
      }
      const reason = result
        ? portalSendFailure[result.state]
        : "Não foi possível enviar. Verifique sua conexão e tente de novo.";
      setPending((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, status: "failed" as const, error: reason } : entry,
        ),
      );
    },
    [token],
  );

  function send() {
    const body = text.trim();
    if (!body) return;
    const item: Pending = { id: pendingId.current++, body, status: "sending" };
    setPending((current) => [...current, item]);
    setText("");
    void deliver(item);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  const lastOwn = [...messages].reverse().find((message) => message.author === ChatAuthor.Customer);

  const items: ThreadItem[] = [
    ...messages.map((message): ThreadItem => {
      const common = { key: `m${message.number}`, at: message.at };
      if (message.kind === ChatKind.Event) return { ...common, side: "system", text: message.body };
      if (message.author === ChatAuthor.System) {
        return { ...common, side: "other", text: message.body, name: "Memoria Print" };
      }
      if (message.author === ChatAuthor.Customer) {
        return {
          ...common,
          side: "mine",
          text: message.body,
          status:
            lastOwn?.number === message.number && teamRead >= message.number
              ? "Vista pela equipe"
              : undefined,
        };
      }
      return { ...common, side: "other", text: message.body, name: "Memoria Print" };
    }),
    ...pending.map((item): ThreadItem => ({
      key: `p${item.id}`,
      side: "mine",
      text: item.body,
      at: new Date().toISOString(),
      status:
        item.status === "sending" ? (
          "Enviando…"
        ) : (
          <span className="text-destructive">{item.error ?? "Não enviada."}</span>
        ),
      action:
        item.status === "failed" ? (
          <button
            type="button"
            className="underline hover:text-foreground"
            onClick={() => void deliver(item)}
          >
            Tentar de novo
          </button>
        ) : undefined,
    })),
  ];

  return (
    <section className="space-y-3" aria-label="Conversa">
      <h2 className="flex items-center gap-2 heading-card text-foreground">
        <MessageCircle className="size-5 text-muted-foreground" aria-hidden="true" />
        Conversa
      </h2>

      <SectionCard padding="sm" as="div" className="space-y-3">
        {!loaded ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {failedLoad ? (
              <>
                Não foi possível abrir a conversa.{" "}
                <button type="button" className="underline" onClick={() => void load("first")}>
                  Tentar de novo
                </button>
              </>
            ) : (
              "Abrindo a conversa…"
            )}
          </p>
        ) : (
          <div
            ref={listRef}
            className="max-h-96 overflow-y-auto rounded-xl border border-border bg-background p-3"
          >
            {hasMore ? (
              <div className="pb-2 text-center">
                <Button type="button" variant="ghost" size="sm" onClick={() => void load("older")}>
                  Ver mensagens anteriores
                </Button>
              </div>
            ) : null}
            <ChatThread items={items} />
          </div>
        )}

        {loaded && closedReason ? (
          <p className="text-sm text-muted-foreground">{portalClosedText[closedReason]}</p>
        ) : loaded ? (
          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <Textarea
                aria-label="Escreva uma mensagem"
                placeholder="Escreva uma mensagem"
                rows={2}
                maxLength={CHAT_MAX_LENGTH}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={onKeyDown}
              />
              <Button type="button" disabled={text.trim() === ""} onClick={send}>
                <Send aria-hidden="true" />
                Enviar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {serviceHours || "Respondemos assim que possível. Para algo urgente, use o WhatsApp."}
            </p>
          </div>
        ) : null}
      </SectionCard>
    </section>
  );
}
