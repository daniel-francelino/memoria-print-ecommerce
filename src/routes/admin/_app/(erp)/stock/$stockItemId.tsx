import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter, useRouterState } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  Boxes,
  History as HistoryIcon,
  Info,
  Lock,
  PackageCheck,
  SearchX,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { ListSkeleton, PageSkeleton } from "@/components/shared/admin/skeletons";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { MovementForm } from "@/components/erp/stock/movement-form";
import { StockItemForm } from "@/components/erp/stock/item-form";
import { StockItemActions } from "@/components/erp/stock/stock-item-actions";
import { StockAvailabilityBadge } from "@/components/erp/stock/stock-availability-badge";
import { Button } from "@/components/shared/ui/button";
import { DateRangePicker } from "@/components/shared/ui/date-range-picker";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Textarea } from "@/components/shared/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useStockHasMovements } from "@/hooks/erp/stock/use-stock-has-movements";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { ALL, type All } from "@/lib/shared/enums";
import { formatDateTime } from "@/lib/shared/format";
import {
  getStockItem,
  listMovements,
  listReservations,
  reverseMovement,
} from "@/lib/erp/stock/stock.functions";
import {
  MovementKind,
  StockKind,
  StockStatus,
  formatQuantity,
  movementKindLabels,
  stockKindLabels,
  type Movement,
  type StockItem,
} from "@/lib/erp/stock/types";

export const Route = createFileRoute("/admin/_app/(erp)/stock/$stockItemId")({
  head: adminHead("Item de estoque"),
  beforeLoad: ({ context }) => requireAction(context, "stock.view"),
  loader: async ({ params }) => ({
    item: await getStockItem({ data: { id: params.stockItemId } }),
    reservations: await listReservations({ data: { id: params.stockItemId } }),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: StockItemPage,
});

function StockItemPage() {
  const { item: result, reservations } = Route.useLoaderData();
  const auth = useAuth();
  // True while a movement is being saved and the numbers reload.
  const [refreshing, setRefreshing] = useState(false);

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Item indisponível"
        message={result.message}
        backTo="/admin/stock/products"
        backLabel="Voltar ao estoque"
      />
    );
  }

  const { item, variant } = result;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8">
      <PageHeader
        title={item.name}
        description={
          variant
            ? `${stockKindLabels[item.kind]} · variação ${variant.sku} (${variant.productName})`
            : stockKindLabels[item.kind]
        }
        breadcrumbs={[
          { label: "Operação" },
          { label: "Stock" },
          item.kind === StockKind.FinishedProduct
            ? { label: "Produtos", to: "/admin/stock/products" }
            : { label: "Materiais", to: "/admin/stock/materials" },
          { label: item.name },
        ]}
        actions={<ItemHeaderActions item={item} />}
      />

      {item.tracked ? <Summary item={item} loading={refreshing} /> : null}

      {item.tracked && can(auth, "stock.adjust") && item.status === StockStatus.Active ? (
        <MovementForm item={item} onRefreshingChange={setRefreshing} />
      ) : null}

      <ItemDataSection
        item={item}
        readOnly={!can(auth, "stock.manage_items")}
        showCost={can(auth, "costs.manage") && item.kind !== StockKind.FinishedProduct}
      />

      {item.tracked ? (
        <>
          <Reservations
            item={item}
            reservations={reservations.ok ? reservations.reservations : []}
            loading={refreshing}
          />
          <History item={item} loading={refreshing} />
        </>
      ) : null}
    </div>
  );
}

function ItemHeaderActions({ item }: { item: StockItem }) {
  const hasMovements = useStockHasMovements(item.id);
  return (
    <>
      <StockAvailabilityBadge item={item} />
      <StockItemActions item={item} hasMovements={hasMovements} />
    </>
  );
}

/** The four balances. While a movement is saved they show skeletons with the same height, so nothing jumps. */
function Summary({ item, loading }: { item: StockItem; loading: boolean }) {
  const cells = [
    { label: "Físico", value: item.physical, icon: Boxes },
    { label: "Reservado", value: item.reserved, icon: Lock },
    { label: "Disponível", value: item.available, icon: PackageCheck },
    { label: "Mínimo", value: item.minQuantity, icon: ArrowDownToLine },
  ];
  // Any other change that reloads the item (editing the minimum, inactivating it) also shows the skeletons.
  const reloading = useRouterState({ select: (state) => state.isLoading });
  if (loading || reloading) {
    return (
      <div
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        role="status"
        aria-busy="true"
        aria-label="Atualizando o estoque"
      >
        {cells.map((cell) => (
          <Skeleton key={cell.label} className="h-[4.5rem] w-full rounded-2xl" />
        ))}
      </div>
    );
  }
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cells.map((cell) => (
        <div
          key={cell.label}
          className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-argila">
            <cell.icon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{cell.label}</dt>
            <dd className="text-lg font-medium text-foreground">
              {formatQuantity(cell.value, item.unit)}
            </dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

/**
 * Name, unit and minimum of the item, with its reference cost, in one card. The unit is locked after
 * the first movement. An item without counting explains, in a tooltip, how to ask for a restock.
 */
function ItemDataSection({
  item,
  readOnly,
  showCost,
}: {
  item: StockItem;
  readOnly: boolean;
  showCost: boolean;
}) {
  const hasMovements = useStockHasMovements(item.id);
  // Finished products show the image of their variation (it is edited there, never here).
  const thumbs = useVariantThumbs(item.variantId ? [item.variantId] : []);
  const thumb = item.variantId ? (thumbs[item.variantId] ?? null) : null;
  return (
    <section
      aria-labelledby="stock-manage"
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <h2
        id="stock-manage"
        className="flex items-center gap-2 font-display text-xl text-foreground"
      >
        <Info className="size-5 text-muted-foreground" aria-hidden="true" />
        Dados do item
        {item.tracked ? null : (
          <InfoTip label="Sobre a contagem">
            Este item não tem contagem de quantidades: não há saldo nem aviso de estoque baixo.{" "}
            {item.buyFlaggedAt
              ? "Está marcado como «a comprar» e aparece na lista de compras até chegar."
              : "Use «Preciso de comprar» no cabeçalho quando for preciso repor."}
          </InfoTip>
        )}
      </h2>
      <StockItemForm
        key={item.id}
        bare
        withCost={showCost}
        item={item}
        unitLocked={hasMovements}
        readOnly={readOnly}
        {...(item.variantId ? { image: { url: thumb } } : {})}
      />
    </section>
  );
}

const originLabels: Record<string, string> = { order: "Encomenda", fair: "Feira" };

function Reservations({
  item,
  reservations,
  loading,
}: {
  item: StockItem;
  loading: boolean;
  reservations: {
    id: string;
    originType: string;
    originId: string;
    quantityRemaining: number;
    quantityInitial: number;
  }[];
}) {
  return (
    <section aria-labelledby="stock-reservations" className="space-y-3">
      <h2
        id="stock-reservations"
        className="flex items-center gap-2 font-display text-xl text-foreground"
      >
        <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
        Reservas ativas
      </h2>
      {loading ? (
        <ListSkeleton rows={2} height="h-12" />
      ) : reservations.length === 0 ? (
        <EmptyState
          icon={Lock}
          title="Não há reservas ativas"
          description="Quando uma encomenda ou feira reservar este item, aparece aqui."
        />
      ) : (
        <ul className="space-y-2">
          {reservations.map((reservation) => (
            <li
              key={reservation.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm"
            >
              <span className="text-foreground">
                {originLabels[reservation.originType] ?? reservation.originType}
                {reservation.originType === "order" ? (
                  <Link
                    to="/admin/orders/$orderId"
                    params={{ orderId: reservation.originId }}
                    className="ml-2 text-primary underline-offset-4 hover:underline"
                  >
                    Abrir
                  </Link>
                ) : null}
              </span>
              <span className="text-muted-foreground">
                {formatQuantity(reservation.quantityRemaining, item.unit)} de{" "}
                {formatQuantity(reservation.quantityInitial, item.unit)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const PAGE_SIZE = 10;

function History({ item, loading }: { item: StockItem; loading: boolean }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState<string>(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [reversing, setReversing] = useState<Movement | null>(null);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["stock", "movements", item.id, kind, from, to, debounced, page],
    queryFn: () =>
      listMovements({
        data: {
          itemId: item.id,
          page,
          pageSize: PAGE_SIZE,
          kind: kind as MovementKind | All,
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          ...(debounced ? { search: debounced } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });

  const reset = () => setPage(1);
  const filtered = kind !== ALL || from !== "" || to !== "" || debounced !== "";
  const canReverse = can(auth, "stock.adjust");

  return (
    <section aria-labelledby="stock-history" className="space-y-3">
      <h2
        id="stock-history"
        className="flex items-center gap-2 font-display text-xl text-foreground"
      >
        <HistoryIcon className="size-5 text-muted-foreground" aria-hidden="true" />
        Histórico de movimentos
      </h2>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <ListFilters
          groups={[
            {
              id: "movement-kind",
              label: "Tipo de movimento",
              value: kind,
              defaultValue: ALL,
              options: [
                { value: ALL, label: "Todos os tipos" },
                ...(Object.keys(movementKindLabels) as MovementKind[]).map((key) => ({
                  value: key,
                  label: movementKindLabels[key],
                })),
              ],
              onChange: (value) => {
                setKind(value);
                reset();
              },
            },
          ]}
          extraActive={(from ? 1 : 0) + (to ? 1 : 0)}
          onClear={() => {
            setFrom("");
            setTo("");
            reset();
          }}
        >
          <DateRangePicker
            id="movement-period"
            label="Período"
            value={{ from, to }}
            onChange={(range) => {
              setFrom(range.from);
              setTo(range.to);
              reset();
            }}
          />
        </ListFilters>
        <Input
          type="search"
          value={search}
          placeholder="Pesquisar no motivo"
          aria-label="Pesquisar no motivo"
          className="sm:w-64"
          maxLength={80}
          onChange={(event) => {
            setSearch(event.target.value);
            reset();
          }}
        />
      </div>

      {isLoading || loading ? (
        <ListSkeleton rows={3} height="h-12" />
      ) : !data || !data.ok ? (
        <p className="text-sm text-destructive">
          {data?.ok === false ? data.message : "Não foi possível carregar o histórico."}
        </p>
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon={filtered ? SearchX : ArrowLeftRight}
          title={filtered ? "Sem movimentos para estes filtros" : "Ainda não há movimentos"}
          description={
            filtered
              ? "Tente outro tipo, outro período ou outro termo."
              : "As entradas, saídas e contagens deste item ficam registradas aqui."
          }
        />
      ) : (
        <ul className={isFetching ? "space-y-2 opacity-70" : "space-y-2"}>
          {data.rows.map((movement) => (
            <li
              key={movement.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm"
            >
              <span className="min-w-0">
                <span className="font-medium text-foreground">
                  {movementKindLabels[movement.kind]}
                </span>
                <span className="ml-2 text-foreground">
                  {movement.quantity > 0 ? "+" : ""}
                  {formatQuantity(movement.quantity, item.unit)}
                </span>
                {movement.countedQuantity !== null ? (
                  <span className="ml-2 text-muted-foreground">
                    (contado {formatQuantity(movement.countedQuantity, item.unit)})
                  </span>
                ) : null}
                <span className="block text-xs text-muted-foreground">
                  {movement.reason} · {formatDateTime(movement.occurredAt)}
                  {movement.originType ? " · automático" : ""}
                  {movement.isReversed ? " · estornado" : ""}
                </span>
              </span>
              {canReverse &&
              !movement.originType &&
              movement.kind !== MovementKind.Reversal &&
              !movement.isReversed ? (
                <Button variant="ghost" size="sm" onClick={() => setReversing(movement)}>
                  <Undo2 aria-hidden="true" />
                  Estornar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {data?.ok && data.total > 0 ? (
        <PaginationBar
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={setPage}
          disabled={isFetching}
        />
      ) : null}

      <ReverseDialog
        movement={reversing}
        unit={item.unit}
        onClose={() => setReversing(null)}
        onDone={async () => {
          setReversing(null);
          await Promise.all([
            router.invalidate(),
            queryClient.invalidateQueries({ queryKey: ["stock"] }),
          ]);
        }}
      />
    </section>
  );
}

function ReverseDialog({
  movement,
  unit,
  onClose,
  onDone,
}: {
  movement: Movement | null;
  unit: StockItem["unit"];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!movement) return;
    setError(null);
    setBusy(true);
    const res = await reverseMovement({ data: { movementId: movement.id, reason } });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    toast.success("Movimento estornado.");
    setReason("");
    await onDone();
  }

  return (
    <Dialog open={movement !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Undo2 className="size-5 text-muted-foreground" aria-hidden="true" />
            Estornar movimento?
          </DialogTitle>
          <DialogDescription>
            {movement
              ? `Cria um movimento que compensa ${movementKindLabels[movement.kind].toLowerCase()} de ${formatQuantity(movement.quantity, unit)} (${movement.reason}). O original não se altera.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <TextAreaField
          id="reverse-reason"
          label="Motivo"
          value={reason}
          rows={2}
          maxLength={300}
          disabled={busy}
          onValueChange={setReason}
        />
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button
            type="button"
            disabled={busy || reason.trim() === ""}
            onClick={() => void submit()}
          >
            <Undo2 aria-hidden="true" />
            {busy ? "Estornando…" : "Estornar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
