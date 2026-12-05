import { useQuery } from "@tanstack/react-query";
import { CircleDashed, Clock, Link2, ShieldAlert, Undo2, type LucideIcon } from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";
import { Button } from "@/components/shared/ui/button";
import { PaymentExceptionsList } from "./payment-exceptions";
import { getGatewayIndicator } from "@/lib/erp/payments/links.functions";
import {
  GatewayIndicator,
  gatewayIndicatorLabels,
  paymentSessionStateLabels,
} from "@/lib/erp/payments/types";
import { formatDateTime } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const LOADING_LABEL = "Carregando o pagamento por link…";
const LOAD_ERROR = "Não foi possível carregar o pagamento por link.";

const styles: Record<GatewayIndicator, { icon: LucideIcon; tone: StatusTone }> = {
  [GatewayIndicator.Idle]: { icon: CircleDashed, tone: "neutral" },
  [GatewayIndicator.Awaiting]: { icon: Clock, tone: "warning" },
  [GatewayIndicator.Exception]: { icon: ShieldAlert, tone: "negative" },
  [GatewayIndicator.Refunding]: { icon: Undo2, tone: "info" },
  [GatewayIndicator.Disputed]: { icon: ShieldAlert, tone: "negative" },
};

export function GatewayIndicatorCard({ receivableId }: { receivableId: string }) {
  const query = useQuery({
    queryKey: [QueryKey.PaymentGatewayIndicator, receivableId],
    queryFn: () => getGatewayIndicator({ data: { receivableId } }),
  });

  if (query.isPending) return <p className="text-xs text-muted-foreground">{LOADING_LABEL}</p>;
  if (query.isError || (query.data && !query.data.ok)) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <p className="text-destructive">{LOAD_ERROR}</p>
        <Button type="button" size="sm" variant="ghost" onClick={() => void query.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const data = query.data?.ok ? query.data.indicator : null;
  if (!data || data.indicator === GatewayIndicator.Idle) return null;
  const style = styles[data.indicator];

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Link2 className="size-4 text-azul" aria-hidden="true" />
          Pagamento por link
        </h3>
        <StatusBadge tone={style.tone} icon={style.icon}>
          {gatewayIndicatorLabels[data.indicator]}
        </StatusBadge>
      </div>

      <ul className="space-y-1 text-sm text-muted-foreground">
        {data.sessionState ? (
          <li>
            {paymentSessionStateLabels[data.sessionState]}
            {data.sessionExpiresAt ? ` · vale até ${formatDateTime(data.sessionExpiresAt)}` : ""}
          </li>
        ) : null}
        {data.openRefunds > 0 ? <li>Reembolsos em andamento: {data.openRefunds}</li> : null}
        {data.openDisputes > 0 ? <li>Disputas abertas: {data.openDisputes}</li> : null}
        {data.lostDisputes > 0 ? <li>Disputas perdidas: {data.lostDisputes}</li> : null}
      </ul>

      {data.openExceptions > 0 ? <PaymentExceptionsList receivableId={receivableId} /> : null}
    </div>
  );
}
