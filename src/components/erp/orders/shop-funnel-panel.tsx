import { useQuery } from "@tanstack/react-query";
import { Funnel } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui/table";
import { getShopFunnel } from "@/lib/erp/analytics/funnel.functions";
import {
  FUNNEL_BASIS_POINTS,
  FUNNEL_DAYS,
  abandonedOf,
  funnelRowsOf,
  funnelTotalOf,
  paidExceedsStartedOf,
  ratioBps,
  type FunnelRow,
} from "@/lib/erp/analytics/funnel-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

const TITLE = "Funil da loja";
const DESCRIPTION = `Últimos ${FUNNEL_DAYS} dias UTC inteiros (hoje incluído), por país do mercado. Apenas contagens agregadas feitas pelo servidor: sem cookies, sem IP e sem identificar visitantes.`;
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar o funil da loja.";
const EMPTY = "Sem dados no período.";
const NOTE =
  "Visualizações de produto ainda não são contadas: a loja não registra eventos do navegador antes de um aviso de consentimento. Checkouts iniciados e pagos vêm dos checkouts da loja criados no período (mesma população): pago é o checkout que está pago agora. Abandonados = iniciados menos pagos e inclui checkouts aguardando pagamento.";
const COUNTERS_SINCE_PREFIX = "Contagem de adições à sacola desde";
const COUNTERS_NONE = "Ainda não há adições à sacola contadas.";
const QUALITY_FLAG =
  "Atenção: há mais pagos do que checkouts iniciados. Os dados estão inconsistentes e precisam de verificação.";
const QUALITY_MARK = " (!)";
const NO_VALUE = "—";
const TOTAL_LABEL = "Total";
const PERCENT_DIGITS = 1;
const PERCENT_FACTOR = FUNNEL_BASIS_POINTS / 100;

const percentOfBps = (bps: number | null) =>
  bps === null ? NO_VALUE : `${(bps / PERCENT_FACTOR).toFixed(PERCENT_DIGITS)}%`;

function FunnelLine({ label, row }: { label: string; row: FunnelRow }) {
  return (
    <TableRow>
      <TableCell>
        {label}
        {paidExceedsStartedOf(row) ? QUALITY_MARK : ""}
      </TableCell>
      <TableCell className="text-right">{row.productViews}</TableCell>
      <TableCell className="text-right">{row.addToBag}</TableCell>
      <TableCell className="text-right">{row.checkoutBegin}</TableCell>
      <TableCell className="text-right">{row.paid}</TableCell>
      <TableCell className="text-right">{abandonedOf(row)}</TableCell>
      <TableCell className="text-right">
        {percentOfBps(ratioBps(row.addToBag, row.productViews))}
      </TableCell>
      <TableCell className="text-right">
        {percentOfBps(ratioBps(row.checkoutBegin, row.addToBag))}
      </TableCell>
      <TableCell className="text-right">
        {percentOfBps(ratioBps(row.paid, row.checkoutBegin))}
      </TableCell>
    </TableRow>
  );
}

function FunnelTable({ rows }: { rows: FunnelRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <>
      {rows.some(paidExceedsStartedOf) ? (
        <p className="mb-2 text-sm text-destructive">{QUALITY_FLAG}</p>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>País</TableHead>
            <TableHead className="text-right">Visualizações</TableHead>
            <TableHead className="text-right">Na sacola</TableHead>
            <TableHead className="text-right">Checkout iniciado</TableHead>
            <TableHead className="text-right">Pago</TableHead>
            <TableHead className="text-right">Abandonados</TableHead>
            <TableHead className="text-right">Visualização → sacola</TableHead>
            <TableHead className="text-right">Sacola → checkout</TableHead>
            <TableHead className="text-right">Checkout → pago</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <FunnelLine key={row.countryCode} label={row.countryCode} row={row} />
          ))}
          {rows.length > 1 ? <FunnelLine label={TOTAL_LABEL} row={funnelTotalOf(rows)} /> : null}
        </TableBody>
      </Table>
    </>
  );
}

const countersNoteOf = (since: string | null) =>
  since === null ? COUNTERS_NONE : `${COUNTERS_SINCE_PREFIX} ${since}.`;

export function ShopFunnelPanel() {
  const auth = useAuth();
  const enabled = can(auth, Action.Shop.View);
  const query = useQuery({
    queryKey: [QueryKey.ShopFunnel],
    queryFn: () => getShopFunnel(),
    enabled,
  });
  if (!enabled) return null;

  const body = () => {
    if (query.isPending) return <p className="text-sm text-muted-foreground">{LOADING}</p>;
    if (query.isError) return <p className="text-sm text-destructive">{LOAD_ERROR}</p>;
    if (!query.data.ok) return <p className="text-sm text-destructive">{query.data.message}</p>;
    return (
      <>
        <p className="mb-4 text-xs text-muted-foreground">
          {countersNoteOf(query.data.report.counters_since)}
        </p>
        <FunnelTable rows={funnelRowsOf(query.data.report.rows)} />
      </>
    );
  };

  return (
    <SectionCard title={TITLE} icon={Funnel}>
      <p className="mb-2 text-sm text-muted-foreground">{DESCRIPTION}</p>
      <p className="mb-4 text-xs text-muted-foreground">{NOTE}</p>
      {body()}
    </SectionCard>
  );
}
