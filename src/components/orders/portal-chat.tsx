import { MessageCircle, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import { Field } from "@/components/admin/auth-shell";
import { ChatThread, type ThreadItem } from "@/components/orders/chat-thread";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { readCustomerName, saveCustomerName } from "@/lib/orders/chat-name";
import {
  CHAT_MAX_LENGTH,
  ChatAuthor,
  ChatKind,
  portalClosedText,
  portalSendFailure,
  type PortalChatClosedReason,
  type PortalChatMessage,
} from "@/lib/orders/chat-types";
import { listPortalChat, markPortalChatRead, sendPortalChat } from "@/lib/orders/chat.functions";

const FAST_MS = 5_000;
const SLOW_MS = 30_000;

type Pending = { id: number; body: string; status: "sending" | "failed"; error?: string };

const isVisible = () => document.visibilityState === "visible";

/** Messages by number, oldest first, without repeats. */
const merge = (current: PortalChatMessage[], incoming: PortalChatMessage[]) => {
  const byNumber = new Map(current.map((message) => [message.number, message]));
  for (const message of incoming) byNumber.set(message.number, message);
  return [...byNumber.values()].sort((a, b) => a.number - b.number);
};

/**
 * The conversation of the order on the tracking page. It asks for what is new every few seconds
 * while the page is open (slower in the background), keeps what the person typed when sending
 * fails, and shows "(1)" in the tab title for an answer that arrived while they were elsewhere.
 */
export function PortalChat({ token }: { token: string }) {
  const [messages, setMessages] = useState<PortalChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failedLoad, setFailedLoad] = useState(false);
  const [closedReason, setClosedReason] = useState<PortalChatClosedReason | null>(null);
  const [teamRead, setTeamRead] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [away, setAway] = useState(0);

  const lastNumber = useRef(0);
  const readUpTo = useRef(0);
  const pendingId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const baseTitle = useRef("");

  useEffect(() => setName(readCustomerName()), []);
  useEffect(() => {
    baseTitle.current = document.title;
    return () => {
      document.title = baseTitle.current;
    };
  }, []);

  /** Tells the team the customer has seen everything so far (only while the tab is in view). */
  const markRead = useCallback(
    (upTo: number) => {
      if (upTo <= readUpTo.current || !isVisible()) return;
      readUpTo.current = upTo;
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

      if (mode === "poll" && fromTeam && !isVisible()) setAway((count) => count + 1);
      if (mode !== "older") markRead(lastNumber.current);
    },
    [token, markRead],
  );

  const messagesRef = useRef<PortalChatMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    void load("first");
  }, [load]);

  // New messages: every few seconds while in view, slowly in the background.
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

  // Coming back to the tab: read what arrived and clear the "(1)".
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

  // The latest message stays in view.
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
    async (item: Pending, sender: string) => {
      setPending((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, status: "sending" as const } : entry,
        ),
      );
      let result;
      try {
        result = await sendPortalChat({ data: { token, name: sender, body: item.body } });
      } catch {
        result = null;
      }

      if (result?.state === "ok") {
        setPending((current) => current.filter((entry) => entry.id !== item.id));
        setMessages((current) => merge(current, [result.message]));
        lastNumber.current = Math.max(lastNumber.current, result.message.number);
        readUpTo.current = Math.max(readUpTo.current, result.message.number);
        return;
      }
      const reason = result
        ? portalSendFailure[result.state as keyof typeof portalSendFailure]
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
    const sender = name.trim();
    if (!body) return;
    if (!sender) {
      setError("Conte como podemos te chamar.");
      return;
    }
    setError(null);
    saveCustomerName(sender);
    // The text leaves the box at once; if sending fails it stays in the list to try again.
    const item: Pending = { id: pendingId.current++, body, status: "sending" };
    setPending((current) => [...current, item]);
    setText("");
    void deliver(item, sender);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter breaks the line.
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
            onClick={() => void deliver(item, name.trim() || readCustomerName())}
          >
            Tentar de novo
          </button>
        ) : undefined,
    })),
  ];

  return (
    <section className="space-y-3" aria-label="Conversa">
      <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
        <MessageCircle className="size-5 text-muted-foreground" aria-hidden="true" />
        Conversa
      </h2>

      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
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
            {!name.trim() || error ? (
              <Field
                id="chat-name"
                label="Como podemos te chamar?"
                maxLength={60}
                autoComplete="given-name"
                error={error ?? undefined}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            ) : null}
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
              Respondemos assim que possível. Para algo urgente, use o WhatsApp.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
