import {
  Archive,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  ImagePlus,
  MessageCircle,
  Package,
  Truck,
  UserPlus,
} from "lucide-react";
import type { ComponentType } from "react";

import { Button } from "@/components/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import { formatWhen } from "@/lib/shared/notifications/format";
import {
  isUnread,
  type NotificationItem,
  NotificationSeverity,
} from "@/lib/shared/notifications/types";
import { cn } from "@/lib/shared/utils";
import { LOCALE } from "@/lib/shared/format";

const icons: Record<string, ComponentType<{ className?: string }>> = {
  access: UserPlus,
  order: Package,
  payment: CreditCard,
  supply: Truck,
  stock: Archive,
  fair: CalendarClock,
  calendar: Clock,
};

/** What the customer does on the order page has its own icon, ahead of the one of the module. */
const kindIcons: Record<string, ComponentType<{ className?: string }>> = {
  "order.customer_message": MessageCircle,
  "order.customer_response": CheckCircle2,
  "order.customer_upload": ImagePlus,
};

const severityColor: Record<NotificationSeverity, string> = {
  [NotificationSeverity.Info]: "text-azul",
  [NotificationSeverity.Warning]: "text-amarelo",
  [NotificationSeverity.Urgent]: "text-terracota-escura",
};

export function NotificationRow({
  item,
  onOpen,
  onRead,
  onSnooze,
}: {
  item: NotificationItem;
  onOpen: (item: NotificationItem) => void;
  onRead: (id: string) => void;
  onSnooze: (id: string, until: "tomorrow" | "week") => void;
}) {
  const unread = isUnread(item);
  const Icon = kindIcons[item.kind] ?? icons[item.kind.split(".")[0] ?? ""] ?? Bell;
  const snoozed = item.snoozedUntil && new Date(item.snoozedUntil).getTime() > Date.now();

  return (
    <li
      className={cn(
        "flex gap-3 rounded-lg border border-border p-3",
        unread ? "bg-card" : "bg-background",
        item.status === "resolved" && "opacity-70",
      )}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", severityColor[item.severity])} aria-hidden />

      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onOpen(item)} className="block w-full text-left">
          <p className={cn("text-sm text-foreground", unread && "font-medium")}>
            {unread ? (
              <span
                className="mr-2 inline-block size-2 rounded-full bg-primary align-middle"
                role="img"
                aria-label="Não lida"
              />
            ) : null}
            {item.title}
          </p>
          {item.body ? <p className="mt-0.5 text-sm text-muted-foreground">{item.body}</p> : null}
        </button>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{formatWhen(item.createdAt)}</span>
          {item.status === "resolved" ? <span>Resolvida</span> : null}
          {snoozed ? (
            <span>Adiada até {new Date(item.snoozedUntil ?? "").toLocaleDateString(LOCALE)}</span>
          ) : null}

          {item.status === "active" ? (
            <span className="ml-auto flex items-center gap-1">
              {unread ? (
                <Button variant="ghost" size="sm" className="px-2" onClick={() => onRead(item.id)}>
                  Marcar como lida
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="px-2">
                    Adiar
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => onSnooze(item.id, "tomorrow")}>
                    Lembrar amanhã
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onSnooze(item.id, "week")}>
                    Lembrar daqui a 1 semana
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
