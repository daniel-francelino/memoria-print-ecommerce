import { useQuery } from "@tanstack/react-query";
import { ChartColumn, TriangleAlert } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui/table";
import { formatMoneyIn } from "@/lib/erp/markets/pricing-view";
import { getOpsPanels } from "@/lib/erp/pod/ops-panels.functions";
import {
  OPS_PANEL_DAYS,
  POD_QUALITY_ALERT_PER_100,
  conversionBpsOf,
  conversionInconsistentOf,
  divergenceAlertDestinationsOf,
  marginBpsOf,
  pluralOf,
  problemsPer100Of,
  qualityAlertOf,
  type DivergenceDestination,
  type OpsPanels,
} from "@/lib/erp/pod/ops-panels-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

const TITLE = "Painéis por destino";
const DESCRIPTION = `Últimos ${OPS_PANEL_DAYS} dias, por país de entrega. Cada moeda aparece separada: nada é somado entre moedas.`;
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar os painéis de operação.";
const EMPTY = "Sem dados no período.";
const MARGIN_TITLE = "Margem por destino";
const MARGIN_NOTE =
  "Receita reconhecida na entrega, sem impostos, menos reembolsos, disputas perdidas e o custo de todas as tentativas de produção. O frete conta como receita: decisão do dono ainda pendente. O custo cobrado e a estimativa por cotação aparecem em colunas separadas. Reimpressões têm coluna própria e a receita conta uma vez, na primeira entrega. Sem margem quando as moedas diferem ou falta custo.";
const CONVERSION_COUNTRY_NOTE =
  " O país dos visitantes é o escolhido no site; o dos pedidos é o da entrega, e podem diferir.";
const CONVERSION_TITLE = "Conversão por destino";
const CONVERSION_NOTE =
  "Conversão = pagos sobre checkouts iniciados, ambos dos checkouts da loja criados no período (mesma população e mesma janela de dias UTC inteiros, hoje incluído). Pago é o checkout que está pago agora; os não pagos incluem checkouts aguardando pagamento. Visitantes e pedidos pagos são informativos: visitantes só contam com consentimento.";
const CONVERSION_FLAG = " (!) pagos acima dos iniciados: dados inconsistentes";
const QUALITY_TITLE = "Qualidade e entrega por destino";
const DIVERGENCE_TITLE = "Divergência de custo";
const DIVERGENCE_NOTE =
  "Custo cobrado pela Gelato contra a cotação usada na venda. Mostra só pedidos com os dois valores.";
const DIVERGENCE_ALERT = "Alerta: a Gelato cobrou acima da cotação em";
const DIVERGENCE_GAP =
  "Ainda não há registro do custo real da Gelato nestes pedidos. Sem ele, não há divergência para mostrar.";
const NO_VALUE = "—";
const ALERT_LABEL = "Alerta";
const OK_LABEL = "Dentro do limite";
const COUNTRIES_SEPARATOR = ", ";
const PERCENT_DIGITS = 1;
const PERCENT_FACTOR = 100;

const percentOfBps = (bps: number | null) =>
  bps === null ? NO_VALUE : `${(bps / PERCENT_FACTOR).toFixed(PERCENT_DIGITS)}%`;

const qualityNote = `Pedidos com reimpressão ou ocorrência de entrega, por ${PERCENT_FACTOR} pedidos. Acima de ${POD_QUALITY_ALERT_PER_100}, pausar o mercado e revisar.`;

const withoutActualLabel = (count: number) =>
  `${count} ${pluralOf(count, "tentativa", "tentativas")} de produção sem custo real registrado.`;
const withoutQuoteLabel = (count: number) =>
  `${count} ${pluralOf(count, "tentativa", "tentativas")} sem cotação aplicável.`;
const alertLineOf = (destination: DivergenceDestination) =>
  `${destination.country_code} (+${formatMoneyIn(destination.diff_cents, destination.currency)})`;

const Heading = ({ title, note }: { title: string; note: string }) => (
  <div className="mb-2">
    <h3 className="text-sm font-semibold">{title}</h3>
    <p className="text-xs text-muted-foreground">{note}</p>
  </div>
);

const Empty = () => <p className="text-sm text-muted-foreground">{EMPTY}</p>;

function MarginTable({ rows }: { rows: OpsPanels["margin"] }) {
  if (rows.length === 0) return <Empty />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>País</TableHead>
          <TableHead>Moeda</TableHead>
          <TableHead className="text-right">Entregues</TableHead>
          <TableHead className="text-right">Em produção</TableHead>
          <TableHead className="text-right">Receita</TableHead>
          <TableHead className="text-right">Reembolsos e disputas</TableHead>
          <TableHead className="text-right">Custo cobrado</TableHead>
          <TableHead className="text-right">Custo estimado</TableHead>
          <TableHead className="text-right">Reimpressões</TableHead>
          <TableHead className="text-right">Margem</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={`${row.country_code}-${row.order_currency}-${row.cost_currency}`}>
            <TableCell>{row.country_code}</TableCell>
            <TableCell>
              {row.order_currency === row.cost_currency
                ? row.order_currency
                : `${row.order_currency} / ${row.cost_currency}`}
            </TableCell>
            <TableCell className="text-right">{row.delivered_orders}</TableCell>
            <TableCell className="text-right">{row.in_production}</TableCell>
            <TableCell className="text-right">
              {formatMoneyIn(row.revenue_cents, row.order_currency)}
            </TableCell>
            <TableCell className="text-right">
              {formatMoneyIn(row.refunded_cents + row.lost_dispute_cents, row.order_currency)}
            </TableCell>
            <TableCell className="text-right">
              {formatMoneyIn(row.billed_cents, row.cost_currency)}
            </TableCell>
            <TableCell className="text-right">
              {formatMoneyIn(row.expected_cents, row.cost_currency)}
              {row.estimated_orders > 0 ? ` (${row.estimated_orders})` : ""}
              {row.unknown_cost_orders > 0
                ? ` ${row.unknown_cost_orders} ${pluralOf(row.unknown_cost_orders, "pedido", "pedidos")} sem custo conhecido`
                : ""}
            </TableCell>
            <TableCell className="text-right">
              {formatMoneyIn(row.reprint_cost_cents, row.cost_currency)}
              {row.reprint_attempts > 0 ? ` (${row.reprint_attempts})` : ""}
            </TableCell>
            <TableCell className="text-right">
              {row.margin_cents === null
                ? NO_VALUE
                : `${formatMoneyIn(row.margin_cents, row.order_currency)} (${percentOfBps(marginBpsOf(row))})`}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const CONVERSION_LEGEND =
  "Checkouts pagos: checkouts do período que estão pagos. Encomendas pagas: encomendas com pagamento confirmado.";

function ConversionTable({ rows }: { rows: OpsPanels["conversion"] }) {
  if (rows.length === 0) return <Empty />;
  return (
    <>
      <p className="mb-2 text-xs text-muted-foreground">{CONVERSION_LEGEND}</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>País</TableHead>
            <TableHead className="text-right">Visitantes (consentimento)</TableHead>
            <TableHead className="text-right">Checkouts iniciados</TableHead>
            <TableHead className="text-right">Checkouts pagos</TableHead>
            <TableHead className="text-right">Encomendas pagas</TableHead>
            <TableHead className="text-right">Conversão</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.country_code}>
              <TableCell>{row.country_code}</TableCell>
              <TableCell className="text-right">{row.visitors}</TableCell>
              <TableCell className="text-right">{row.checkouts}</TableCell>
              <TableCell className="text-right">{row.paid_counted}</TableCell>
              <TableCell className="text-right">{row.paid_orders}</TableCell>
              <TableCell className="text-right">
                {percentOfBps(conversionBpsOf(row))}
                {conversionInconsistentOf(row) ? CONVERSION_FLAG : ""}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

function QualityTable({ rows }: { rows: OpsPanels["quality"] }) {
  if (rows.length === 0) return <Empty />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>País</TableHead>
          <TableHead className="text-right">Pedidos</TableHead>
          <TableHead className="text-right">Reimpressões</TableHead>
          <TableHead className="text-right">Com ocorrência</TableHead>
          <TableHead className="text-right">Por {PERCENT_FACTOR}</TableHead>
          <TableHead>Situação</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.country_code}>
            <TableCell>{row.country_code}</TableCell>
            <TableCell className="text-right">{row.orders}</TableCell>
            <TableCell className="text-right">{row.reprints}</TableCell>
            <TableCell className="text-right">{row.exceptions}</TableCell>
            <TableCell className="text-right">
              {problemsPer100Of(row)?.toFixed(PERCENT_DIGITS) ?? NO_VALUE}
            </TableCell>
            <TableCell>{qualityAlertOf(row) ? ALERT_LABEL : OK_LABEL}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function DivergenceBlock({ data }: { data: OpsPanels["divergence"] }) {
  const alerts = divergenceAlertDestinationsOf(data.destinations);
  return (
    <div className="space-y-2">
      {alerts.length > 0 ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {DIVERGENCE_ALERT} {alerts.map(alertLineOf).join(COUNTRIES_SEPARATOR)}.
        </p>
      ) : null}
      {data.without_actual > 0 ? (
        <p className="text-xs text-muted-foreground">
          {withoutActualLabel(data.without_actual)} {DIVERGENCE_GAP}
        </p>
      ) : null}
      {data.without_quote > 0 ? (
        <p className="text-xs text-muted-foreground">{withoutQuoteLabel(data.without_quote)}</p>
      ) : null}
      {data.rows.length === 0 ? (
        <Empty />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Pedido</TableHead>
              <TableHead>Tentativa</TableHead>
              <TableHead>País</TableHead>
              <TableHead className="text-right">Cotação</TableHead>
              <TableHead className="text-right">Cobrado</TableHead>
              <TableHead className="text-right">Diferença</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.map((row) => (
              <TableRow key={`${row.order_number}-${row.attempt_no}`}>
                <TableCell>{row.order_number}</TableCell>
                <TableCell>{row.attempt_no}</TableCell>
                <TableCell>{row.country_code}</TableCell>
                <TableCell className="text-right">
                  {formatMoneyIn(row.expected_cents, row.currency)}
                </TableCell>
                <TableCell className="text-right">
                  {formatMoneyIn(row.billed_cents, row.currency)}
                </TableCell>
                <TableCell className="text-right">
                  {formatMoneyIn(row.diff_cents, row.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export function OrderOpsPanels() {
  const auth = useAuth();
  const enabled = can(auth, Action.Shop.View) && can(auth, Action.Pod.View);
  const query = useQuery({
    queryKey: [QueryKey.OpsPanels],
    queryFn: () => getOpsPanels(),
    enabled,
  });
  if (!enabled) return null;

  const body = () => {
    if (query.isPending) return <p className="text-sm text-muted-foreground">{LOADING}</p>;
    if (query.isError) return <p className="text-sm text-destructive">{LOAD_ERROR}</p>;
    if (!query.data.ok) return <p className="text-sm text-destructive">{query.data.message}</p>;
    const { panels } = query.data;
    return (
      <div className="space-y-6">
        <div>
          <Heading title={MARGIN_TITLE} note={MARGIN_NOTE} />
          <MarginTable rows={panels.margin} />
        </div>
        <div>
          <Heading title={CONVERSION_TITLE} note={`${CONVERSION_NOTE}${CONVERSION_COUNTRY_NOTE}`} />
          <ConversionTable rows={panels.conversion} />
        </div>
        <div>
          <Heading title={QUALITY_TITLE} note={qualityNote} />
          <QualityTable rows={panels.quality} />
        </div>
        <div>
          <Heading title={DIVERGENCE_TITLE} note={DIVERGENCE_NOTE} />
          <DivergenceBlock data={panels.divergence} />
        </div>
      </div>
    );
  };

  return (
    <SectionCard title={TITLE} icon={ChartColumn}>
      <p className="mb-4 text-sm text-muted-foreground">{DESCRIPTION}</p>
      {body()}
    </SectionCard>
  );
}
