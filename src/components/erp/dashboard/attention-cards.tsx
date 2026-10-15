import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlarmClock,
  ArrowRight,
  Boxes,
  CircleCheck,
  FileClock,
  OctagonAlert,
  PackageSearch,
  Truck,
  Palette,
  Receipt,
  Tent,
  Undo2,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  BlockEmpty,
  BlockError,
  BlockSkeleton,
  DashboardBlock,
  LIVE,
  clockTime,
  plural,
} from "@/components/erp/dashboard/dashboard-block";
import { getAttention } from "@/lib/erp/dashboard/dashboard.functions";
import { NotificationSeverity } from "@/lib/shared/notifications/types";

type Severity = "urgent" | "warning" | "info";

const severityStyle: Record<Severity, { box: string; icon: string; word: string }> = {
  urgent: {
    box: "border-terracota/40 bg-terracota/10",
    icon: "text-terracota-escura",
    word: "Urgente",
  },
  warning: { box: "border-amarelo/50 bg-amarelo/10", icon: "text-foreground", word: "Atenção" },
  info: { box: "border-azul/30 bg-azul/10", icon: "text-azul", word: "Para ver" },
};

type CardDef = {
  key: string;
  severity: Severity;
  icon: LucideIcon;
  count: number;
  /** "entrega em atraso" / "entregas em atraso" */
  one: string;
  many: string;
  hint?: string;
  /** Renders the link, so each destination stays typed against the routes. */
  link: (className: string, children: ReactNode) => ReactNode;
};

function AttentionCard({ card }: { card: CardDef }) {
  const style = severityStyle[card.severity];
  const Icon = card.icon;
  return card.link(
    `group flex items-center gap-3 rounded-2xl border p-4 transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 ${style.box}`,
    <>
      <Icon className={`size-6 shrink-0 ${style.icon}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium text-muted-foreground">{style.word}</span>
        <span className="block font-medium text-foreground">
          {plural(card.count, card.one, card.many)}
        </span>
        {card.hint ? (
          <span className="block text-xs text-muted-foreground">{card.hint}</span>
        ) : null}
      </span>
      <ArrowRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </>,
  );
}

/**
 * What is still unresolved right now, one card per situation, only those with something to show. Every
 * card opens the list narrowed to the same records it counted.
 */
export function AttentionCards({ pendingUsers }: { pendingUsers: number }) {
  const query = useQuery({
    queryKey: ["dashboard", "attention"],
    queryFn: () => getAttention(),
    ...LIVE,
  });

  if (query.isPending) {
    return (
      <DashboardBlock id="dash-attention" title="Precisa de atenção">
        <BlockSkeleton rows={4} />
      </DashboardBlock>
    );
  }
  if (!query.data?.ok) {
    return (
      <DashboardBlock id="dash-attention" title="Precisa de atenção">
        <BlockError
          message={query.data?.message ?? "Não foi possível carregar este bloco."}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </DashboardBlock>
    );
  }

  const a = query.data.attention;
  const cards: CardDef[] = [];
  const add = (card: CardDef | null) => card && cards.push(card);

  add(
    a.ordersOverdue
      ? {
          key: "orders-overdue",
          severity: NotificationSeverity.Urgent,
          icon: AlarmClock,
          count: a.ordersOverdue,
          one: "entrega em atraso",
          many: "entregas em atraso",
          link: (className, children) => (
            <Link to="/admin/orders" search={{ focus: "overdue" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.receivablesOverdue
      ? {
          key: "receivables-overdue",
          severity: NotificationSeverity.Urgent,
          icon: Wallet,
          count: a.receivablesOverdue,
          one: "conta com prestação vencida",
          many: "contas com prestações vencidas",
          link: (className, children) => (
            <Link to="/admin/payments" search={{ overdue: true }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.ordersBlocked
      ? {
          key: "orders-blocked",
          severity: NotificationSeverity.Warning,
          icon: OctagonAlert,
          count: a.ordersBlocked,
          one: "encomenda bloqueada",
          many: "encomendas bloqueadas",
          link: (className, children) => (
            <Link to="/admin/orders" search={{ focus: "blocked" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.ordersApproval
      ? {
          key: "orders-approval",
          severity: NotificationSeverity.Warning,
          icon: Palette,
          count: a.ordersApproval,
          one: "encomenda com arte por aprovar",
          many: "encomendas com arte por aprovar",
          link: (className, children) => (
            <Link to="/admin/orders" search={{ focus: "approval" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.stockLow
      ? {
          key: "stock-low",
          severity: NotificationSeverity.Warning,
          icon: Boxes,
          count: a.stockLow,
          one: "item com estoque baixo",
          many: "itens com estoque baixo",
          ...(a.stockEmpty ? { hint: `${a.stockEmpty} sem disponibilidade` } : {}),
          link: (className, children) => (
            <Link
              to="/admin/stock/materials"
              search={{ availability: "low" }}
              className={className}
            >
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.purchaseNeeds
      ? {
          key: "purchase-needs",
          severity: NotificationSeverity.Warning,
          icon: PackageSearch,
          count: a.purchaseNeeds,
          one: "item por comprar",
          many: "itens por comprar",
          link: (className, children) => (
            <Link to="/admin/purchases/needs" className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.purchasesLate
      ? {
          key: "purchases-late",
          severity: NotificationSeverity.Urgent,
          icon: Truck,
          count: a.purchasesLate,
          one: "compra com a chegada em atraso",
          many: "compras com a chegada em atraso",
          link: (className, children) => (
            <Link to="/admin/purchases" search={{ focus: "late" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.refundsPending
      ? {
          key: "refunds-pending",
          severity: NotificationSeverity.Warning,
          icon: Undo2,
          count: a.refundsPending,
          one: "reembolso por devolver",
          many: "reembolsos por devolver",
          link: (className, children) => (
            <Link to="/admin/payments" search={{ tab: "to_refund" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.fairsPacking
      ? {
          key: "fairs-packing",
          severity: NotificationSeverity.Warning,
          icon: Tent,
          count: a.fairsPacking,
          one: "feira próxima com preparação por fechar",
          many: "feiras próximas com preparação por fechar",
          link: (className, children) => (
            <Link to="/admin/fairs" search={{ focus: "packing" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.fairsBalance
      ? {
          key: "fairs-balance",
          severity: NotificationSeverity.Info,
          icon: Receipt,
          count: a.fairsBalance,
          one: "feira sem balanço",
          many: "feiras sem balanço",
          link: (className, children) => (
            <Link to="/admin/fairs" search={{ focus: "balance" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.ordersStale
      ? {
          key: "orders-stale",
          severity: NotificationSeverity.Info,
          icon: FileClock,
          count: a.ordersStale,
          one: "rascunho de encomenda parado",
          many: "rascunhos de encomenda parados",
          hint: "há mais de 14 dias",
          link: (className, children) => (
            <Link to="/admin/orders" search={{ focus: "stale" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    a.expensesStale
      ? {
          key: "expenses-stale",
          severity: NotificationSeverity.Info,
          icon: FileClock,
          count: a.expensesStale,
          one: "rascunho de despesa parado",
          many: "rascunhos de despesa parados",
          hint: "há mais de 7 dias",
          link: (className, children) => (
            <Link to="/admin/expenses" search={{ focus: "stale" }} className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );
  add(
    pendingUsers > 0
      ? {
          key: "access-requests",
          severity: NotificationSeverity.Info,
          icon: UserPlus,
          count: pendingUsers,
          one: "pedido de acesso por analisar",
          many: "pedidos de acesso por analisar",
          link: (className, children) => (
            <Link to="/admin/users" className={className}>
              {children}
            </Link>
          ),
        }
      : null,
  );

  // Nothing can be shown to this person: the block does not exist for them.
  const seesAnything = Object.keys(a).some((key) => key !== "generatedAt") || pendingUsers > 0;
  if (!seesAnything) return null;

  return (
    <DashboardBlock
      id="dash-attention"
      title="Precisa de atenção"
      action={
        a.generatedAt ? (
          <span className="text-xs text-muted-foreground">
            Atualizado às {clockTime(a.generatedAt)}
          </span>
        ) : null
      }
    >
      {cards.length === 0 ? (
        <BlockEmpty icon={CircleCheck}>Tudo em dia. Sem atrasos nem bloqueios.</BlockEmpty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {cards.map((card) => (
            <AttentionCard key={card.key} card={card} />
          ))}
        </div>
      )}
    </DashboardBlock>
  );
}
