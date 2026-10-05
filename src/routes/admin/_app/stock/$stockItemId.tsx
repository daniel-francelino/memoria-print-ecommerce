import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { PageSkeleton } from "@/components/admin/skeletons";
import { StockCostCard } from "@/components/costs/cost-cards";
import { MovementForm } from "@/components/stock/movement-form";
import { StockItemForm } from "@/components/stock/item-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDateTime } from "@/lib/format";
import {
  deleteStockItem,
  getStockItem,
  listMovements,
  listReservations,
  reverseMovement,
  setStockItemStatus,
} from "@/lib/stock/stock.functions";
import {
  availabilityLabel,
  formatQuantity,
  movementKindLabels,
  stockKindLabels,
  type Movement,
  type MovementKind,
  type StockItem,
} from "@/lib/stock/types";

export const Route = createFileRoute("/admin/_app/stock/$stockItemId")({
  head: adminHead("Item de stock"),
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

  if (!result.ok) {
    return (
      <EmptyState
        title="Item indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/stock">Voltar ao stock</Link>
          </Button>
        }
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
          { label: "Stock", to: "/admin/stock" },
          { label: item.name },
        ]}
        actions={<Badge variant="outline">{availabilityLabel(item)}</Badge>}
      />

      <Summary item={item} />

      {can(auth, "stock.adjust") && item.status === "active" ? <MovementForm item={item} /> : null}

      {can(auth, "stock.manage_items") ? <ManageSection item={item} /> : null}
      {can(auth, "costs.manage") && item.kind !== "finished_product" ? (
        <StockCostCard itemId={item.id} />
      ) : null}

      <Reservations item={item} reservations={reservations.ok ? reservations.reservations : []} />
      <History item={item} />
    </div>
  );
}

function Summary({ item }: { item: StockItem }) {
  const cells = [
    { label: "Físico", value: item.physical },
    { label: "Reservado", value: item.reserved },
    { label: "Disponível", value: item.available },
    { label: "Mínimo", value: item.minQuantity },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cells.map((cell) => (
        <div key={cell.label} className="rounded-2xl border border-border bg-card p-4">
          <dt className="text-xs text-muted-foreground">{cell.label}</dt>
          <dd className="mt-1 text-lg font-medium text-foreground">
            {formatQuantity(cell.value, item.unit)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ManageSection({ item }: { item: StockItem }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"status" | "delete" | null>(null);
  const inactive = item.status === "inactive";

  // The unit is locked after the first movement; the physical balance tells us if there were any.
  const { data: moves } = useQuery({
    queryKey: ["stock", "has-movements", item.id],
    queryFn: () => listMovements({ data: { itemId: item.id, page: 1, pageSize: 1, kind: "all" } }),
  });
  const hasMovements = moves?.ok ? moves.total > 0 : true;

  async function changeStatus() {
    setBusy(true);
    const res = await setStockItemStatus({
      data: { id: item.id, status: inactive ? "active" : "inactive" },
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(inactive ? "Item reativado." : "Item inativado.");
    await router.invalidate();
    return true;
  }

  async function remove() {
    setBusy(true);
    const res = await deleteStockItem({ data: { id: item.id } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(`Item «${item.name}» eliminado.`);
    await router.navigate({ to: "/admin/stock" });
    return true;
  }

  return (
    <section aria-labelledby="stock-manage" className="space-y-4">
      <h2 id="stock-manage" className="font-display text-xl text-foreground">
        Gerir item
      </h2>
      <StockItemForm key={item.id} item={item} unitLocked={hasMovements} />

      <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">
          Inativar exige stock físico zero e sem reservas. Eliminar só é possível se o item nunca
          teve movimentos nem reservas.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setConfirm("status")}>
            {inactive ? "Reativar item" : "Inativar item"}
          </Button>
          {item.kind !== "finished_product" ? (
            <Button variant="outline" disabled={busy} onClick={() => setConfirm("delete")}>
              Eliminar item
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirm === "status"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive={!inactive}
        busy={busy}
        title={inactive ? "Reativar item?" : "Inativar item?"}
        description={
          <p>
            {inactive
              ? `«${item.name}» volta a aceitar movimentos.`
              : `«${item.name}» deixa de aceitar movimentos e o aviso de stock baixo é encerrado.`}
          </p>
        }
        confirmLabel={inactive ? "Reativar" : "Inativar"}
        onConfirm={changeStatus}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Eliminar item?"
        description={<p>«{item.name}» será eliminado de forma definitiva.</p>}
        confirmLabel="Eliminar item"
        onConfirm={remove}
      />
    </section>
  );
}

const originLabels: Record<string, string> = { order: "Encomenda", fair: "Feira" };

function Reservations({
  item,
  reservations,
}: {
  item: StockItem;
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
      <h2 id="stock-reservations" className="font-display text-xl text-foreground">
        Reservas ativas
      </h2>
      {reservations.length === 0 ? (
        <p className="text-sm text-muted-foreground">Não há reservas ativas.</p>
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
const ALL = "all";

function History({ item }: { item: StockItem }) {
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
          kind: kind as MovementKind | "all",
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          ...(debounced ? { search: debounced } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });

  const reset = () => setPage(1);
  const canReverse = can(auth, "stock.adjust");

  return (
    <section aria-labelledby="stock-history" className="space-y-3">
      <h2 id="stock-history" className="font-display text-xl text-foreground">
        Histórico de movimentos
      </h2>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Select
          value={kind}
          onValueChange={(value) => {
            setKind(value);
            reset();
          }}
        >
          <SelectTrigger className="sm:w-40" aria-label="Tipo de movimento">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os tipos</SelectItem>
            {(Object.keys(movementKindLabels) as MovementKind[]).map((key) => (
              <SelectItem key={key} value={key}>
                {movementKindLabels[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="date"
          value={from}
          aria-label="Desde"
          className="sm:w-40"
          onChange={(event) => {
            setFrom(event.target.value);
            reset();
          }}
        />
        <Input
          type="date"
          value={to}
          aria-label="Até"
          className="sm:w-40"
          onChange={(event) => {
            setTo(event.target.value);
            reset();
          }}
        />
        <Input
          type="search"
          value={search}
          placeholder="Pesquisar no motivo"
          aria-label="Pesquisar no motivo"
          className="sm:w-56"
          maxLength={80}
          onChange={(event) => {
            setSearch(event.target.value);
            reset();
          }}
        />
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar…</p>
      ) : !data || !data.ok ? (
        <p className="text-sm text-destructive">
          {data?.ok === false ? data.message : "Não foi possível carregar o histórico."}
        </p>
      ) : data.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sem movimentos para estes filtros.</p>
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
              movement.kind !== "reversal" &&
              !movement.isReversed ? (
                <Button variant="ghost" size="sm" onClick={() => setReversing(movement)}>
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
          <DialogTitle>Estornar movimento?</DialogTitle>
          <DialogDescription>
            {movement
              ? `Cria um movimento que compensa ${movementKindLabels[movement.kind].toLowerCase()} de ${formatQuantity(movement.quantity, unit)} (${movement.reason}). O original não se altera.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="reverse-reason">Motivo</Label>
          <Textarea
            id="reverse-reason"
            value={reason}
            rows={2}
            maxLength={300}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={busy || reason.trim() === ""}
            onClick={() => void submit()}
          >
            {busy ? "A estornar…" : "Estornar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
