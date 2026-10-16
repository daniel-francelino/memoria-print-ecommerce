import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ClipboardCheck,
  PackageCheck,
  PlayCircle,
  ShoppingBag,
  Tent,
  Truck,
  type LucideIcon,
} from "lucide-react";
import {
  BlockEmpty,
  BlockError,
  BlockSkeleton,
  DashboardBlock,
  LIVE,
} from "@/components/erp/dashboard/dashboard-block";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getPipeline } from "@/lib/erp/dashboard/dashboard.functions";
import { PipelineStatus } from "@/lib/erp/dashboard/types";
import { formatDate } from "@/lib/shared/format";
import { orderStatusLabels } from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { QueryKey } from "@/lib/shared/query-keys";

const STATES: PipelineStatus[] = [
  PipelineStatus.Confirmed,
  PipelineStatus.InProgress,
  PipelineStatus.Ready,
  PipelineStatus.Delivering,
];

const stateIcons: Record<(typeof STATES)[number], LucideIcon> = {
  [PipelineStatus.Confirmed]: ClipboardCheck,
  [PipelineStatus.InProgress]: PlayCircle,
  [PipelineStatus.Ready]: PackageCheck,
  [PipelineStatus.Delivering]: Truck,
};

export function PipelineCard() {
  const auth = useAuth();
  const query = useQuery({
    queryKey: [QueryKey.Dashboard, "pipeline"],
    queryFn: () => getPipeline(),
    ...LIVE,
  });

  if (query.isPending) {
    return (
      <DashboardBlock id="dash-pipeline" title="Em andamento">
        <BlockSkeleton rows={2} height="h-36" stack />
      </DashboardBlock>
    );
  }
  if (!query.data?.ok) {
    return (
      <DashboardBlock id="dash-pipeline" title="Em andamento">
        <BlockError
          message={query.data?.message ?? "Não foi possível carregar este bloco."}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </DashboardBlock>
    );
  }

  const { orders, fair } = query.data.pipeline;
  if (!orders && fair === undefined) return null;

  const total = orders ? STATES.reduce((sum, state) => sum + (orders[state] ?? 0), 0) : 0;

  return (
    <DashboardBlock id="dash-pipeline" title="Em andamento">
      <div className="space-y-3">
        {orders ? (
          <SectionCard padding="sm" as="div" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                <ShoppingBag className="size-4 text-muted-foreground" aria-hidden="true" />
                Encomendas em andamento
              </p>
              <span className="text-2xl font-medium text-foreground">{total}</span>
            </div>
            {total === 0 ? (
              <BlockEmpty icon={ShoppingBag} framed={false} className="min-h-28 py-4">
                Não há encomendas em andamento.
              </BlockEmpty>
            ) : (
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {STATES.map((state) => {
                  const Icon = stateIcons[state];
                  return (
                    <div key={state} className="flex items-center justify-between gap-2">
                      <dt className="flex items-center gap-1.5 text-muted-foreground">
                        <Icon className="size-4" aria-hidden="true" />
                        {orderStatusLabels[state]}
                      </dt>
                      <dd className="font-medium text-foreground">{orders[state] ?? 0}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
            <Link
              to="/admin/orders"
              className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
            >
              Ver encomendas <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </SectionCard>
        ) : null}

        {fair !== undefined ? (
          <SectionCard padding="sm" as="div" className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Tent className="size-4 text-muted-foreground" aria-hidden="true" />
              {fair?.ongoing ? "Feira a decorrer" : "Próxima feira"}
            </p>
            {fair ? (
              <>
                <p className="text-foreground">
                  {fair.name}
                  {fair.edition ? ` — ${fair.edition}` : ""}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatDate(fair.startsOn)}
                  {fair.endsOn && fair.endsOn !== fair.startsOn
                    ? ` a ${formatDate(fair.endsOn)}`
                    : ""}
                  {fair.venueName ? ` · ${fair.venueName}` : ""}
                </p>
                <div className="flex flex-wrap gap-3 text-sm">
                  <Link
                    to="/admin/fairs/$fairId"
                    params={{ fairId: fair.id }}
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    Abrir feira <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                  {fair.ongoing && can(auth, Action.Sales.Create) ? (
                    <Link
                      to="/admin/sales/new"
                      search={{ fair: fair.id }}
                      className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                    >
                      Vender na banca <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </>
            ) : (
              <BlockEmpty icon={Tent} framed={false} className="min-h-28 py-4">
                Não há feiras confirmadas por vir.
              </BlockEmpty>
            )}
          </SectionCard>
        ) : null}
      </div>
    </DashboardBlock>
  );
}
