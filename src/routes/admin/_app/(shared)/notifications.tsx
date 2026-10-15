import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { BellOff, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { NotificationRow } from "@/components/shared/notifications/notification-item";
import { Button } from "@/components/shared/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { dayGroup } from "@/lib/shared/notifications/format";
import { listNotifications, listPreferences } from "@/lib/shared/notifications/notifications.functions";
import { NotificationFilter } from "@/lib/shared/notifications/types";
import {
  notificationsKey,
  useNotificationActions,
  useNotificationSummary,
} from "@/lib/shared/notifications/use-notifications";

export const Route = createFileRoute("/admin/_app/(shared)/notifications")({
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

  const {
    data: page,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: [...notificationsKey, "list", filter, kind, limit],
    queryFn: () =>
      listNotifications({
        data: { filter, kind: kind === ALL_KINDS ? undefined : kind, limit },
      }),
    placeholderData: keepPreviousData,
  });

  const unread = summary?.unread ?? 0;
  const kindOptions = kinds?.ok ? kinds.preferences : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notificações"
        description={unread === 0 ? "Está tudo em dia." : `${unread} por ler.`}
        actions={
          unread > 0 ? (
            <Button variant="outline" onClick={() => void actions.readAll()}>
              Marcar todas como lidas
            </Button>
          ) : null
        }
      />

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

      {isLoading ? (
        <ListSkeleton rows={4} height="h-20" />
      ) : !page || !page.ok ? (
        <EmptyState
          icon={TriangleAlert}
          title="Não foi possível carregar as notificações"
          description={page?.ok === false ? page.message : "Verifique sua conexão e tente de novo."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : page.items.length === 0 ? (
        <EmptyState
          icon={BellOff}
          title={
            filter === NotificationFilter.Unread
              ? "Não há notificações por ler"
              : filter === NotificationFilter.Snoozed
                ? "Não há notificações adiadas"
                : "Ainda não há notificações"
          }
          description="Os avisos de pedidos de acesso, entregas, feiras e estoque aparecem aqui."
        />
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
              <Button
                variant="outline"
                disabled={isFetching}
                onClick={() => setLimit((current) => current + PAGE_SIZE)}
              >
                {isFetching ? "Carregando…" : "Carregar mais"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
