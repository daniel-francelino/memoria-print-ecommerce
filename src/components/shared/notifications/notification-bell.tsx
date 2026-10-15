import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { dayGroup } from "@/lib/shared/notifications/format";
import {
  useNotificationActions,
  useNotificationSummary,
} from "@/lib/shared/notifications/use-notifications";

import { NotificationRow } from "./notification-item";

/** Bell with the unread counter and a panel with the latest notifications. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { data } = useNotificationSummary();
  const actions = useNotificationActions();

  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];
  const groups = [...new Set(items.map((item) => dayGroup(item.createdAt)))];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `Notificações (${unread} por ler)` : "Notificações"}
        >
          <Bell className="size-5" />
          {unread > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-medium leading-5 text-primary-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="font-medium text-foreground">Notificações</p>
          {unread > 0 ? (
            <button
              type="button"
              className="text-xs text-primary underline-offset-4 hover:underline"
              onClick={() => void actions.readAll()}
            >
              Marcar todas como lidas
            </button>
          ) : null}
        </div>

        <div className="max-h-96 overflow-y-auto p-3">
          {items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Sem notificações por agora.
            </p>
          ) : (
            groups.map((group) => (
              <section key={group} className="mb-3 last:mb-0">
                <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {group}
                </h3>
                <ul className="space-y-2">
                  {items
                    .filter((item) => dayGroup(item.createdAt) === group)
                    .map((item) => (
                      <NotificationRow
                        key={item.id}
                        item={item}
                        onOpen={(target) => {
                          setOpen(false);
                          void actions.open(target);
                        }}
                        onRead={(id) => void actions.read([id])}
                        onSnooze={(id, until) => void actions.snooze(id, until)}
                      />
                    ))}
                </ul>
              </section>
            ))
          )}
        </div>

        <div className="border-t border-border px-4 py-2 text-center">
          <Link
            to="/admin/notifications"
            className="text-sm text-primary underline-offset-4 hover:underline"
            onClick={() => setOpen(false)}
          >
            Ver todas
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
