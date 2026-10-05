import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { FormError } from "@/components/admin/auth-shell";
import { NotificationRow } from "@/components/notifications/notification-item";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dayGroup } from "@/lib/notifications/format";
import { listNotifications, listPreferences } from "@/lib/notifications/notifications.functions";
import type { NotificationFilter } from "@/lib/notifications/types";
import {
  notificationsKey,
  useNotificationActions,
  useNotificationSummary,
} from "@/lib/notifications/use-notifications";

export const Route = createFileRoute("/admin/_app/notifications")({
  component: NotificationsPage,
});

const PAGE_SIZE = 20;
const ALL_KINDS = "all";

function NotificationsPage() {
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [kind, setKind] = useState(ALL_KINDS);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const actions = useNotificationActions();
  const { data: summary } = useNotificationSummary();

  const { data: kinds } = useQuery({
    queryKey: [...notificationsKey, "kinds"],
    queryFn: () => listPreferences(),
  });

  const { data: page } = useQuery({
    queryKey: [...notificationsKey, "list", filter, kind, limit],
    queryFn: () =>
      listNotifications({
        data: { filter, kind: kind === ALL_KINDS ? undefined : kind, limit },
      }),
  });

  const unread = summary?.unread ?? 0;
  const kindOptions = kinds?.ok ? kinds.preferences : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-foreground">Notificações</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unread === 0 ? "Está tudo em dia." : `${unread} por ler.`}
          </p>
        </div>
        {unread > 0 ? (
          <Button variant="outline" onClick={() => void actions.readAll()}>
            Marcar todas como lidas
          </Button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={filter}
          onValueChange={(value) => {
            setFilter(value as NotificationFilter);
            setLimit(PAGE_SIZE);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">Todas</TabsTrigger>
            <TabsTrigger value="unread">Não lidas</TabsTrigger>
            <TabsTrigger value="snoozed">Adiadas</TabsTrigger>
          </TabsList>
        </Tabs>

        {kindOptions.length > 1 ? (
          <Select
            value={kind}
            onValueChange={(value) => {
              setKind(value);
              setLimit(PAGE_SIZE);
            }}
          >
            <SelectTrigger className="w-full sm:w-56" aria-label="Tipo de aviso">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_KINDS}>Todos os tipos</SelectItem>
              {kindOptions.map((option) => (
                <SelectItem key={option.kind} value={option.kind}>
                  {option.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      {!page ? null : !page.ok ? (
        <FormError message={page.message} />
      ) : page.items.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
          {filter === "unread"
            ? "Não há notificações por ler."
            : filter === "snoozed"
              ? "Não há notificações adiadas."
              : "Ainda não há notificações."}
        </p>
      ) : (
        <>
          {[...new Set(page.items.map((item) => dayGroup(item.createdAt)))].map((group) => (
            <section key={group}>
              <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {group}
              </h2>
              <ul className="space-y-2">
                {page.items
                  .filter((item) => dayGroup(item.createdAt) === group)
                  .map((item) => (
                    <NotificationRow
                      key={item.id}
                      item={item}
                      onOpen={(target) => void actions.open(target)}
                      onRead={(id) => void actions.read([id])}
                      onSnooze={(id, until) => void actions.snooze(id, until)}
                    />
                  ))}
              </ul>
            </section>
          ))}

          {page.items.length < page.total ? (
            <div className="text-center">
              <Button variant="outline" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
                Carregar mais
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
