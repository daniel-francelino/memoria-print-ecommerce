import { useQuery } from "@tanstack/react-query";
import { Boxes, CheckCheck, CircleCheck, PackageCheck, PackagePlus, Plus, TriangleAlert, Truck, Undo2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/shared/admin/auth-shell";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { NumberField, TextAreaField } from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { carryFairStock, reinforceFairStock, removeFairPackingItem, reserveFairStock, returnFairStock, saveFairPackingItem, searchStockForFair } from "@/lib/erp/fairs/fairs.functions";
import { packingDifference, type FairDetail, type PackingItem, FairStatus } from "@/lib/erp/fairs/types";
import { formatNumber } from "@/lib/shared/format";
import { AddButton, RemoveButton, Section, useRun } from "./fair-panels-shared";

const qty = (value: number) => formatNumber(value);

const parseQty = (text: string) => Number(text.trim().replace(",", "."));

/** Packing list, reservation, what was taken, reinforcements, return and reconciliation. */
export function FairStock({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const thumbs = useVariantThumbs(
    fair.packing.flatMap((item) => (item.variantId ? [item.variantId] : [])),
  );
  const canPlan = can(auth, "fairs.update") && !["cancelled", "rejected"].includes(fair.status);
  const canStock = can(auth, "stock.adjust");
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [planned, setPlanned] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<
    { name: string; planned: number; available: number }[] | null
  >(null);
  const [carry, setCarry] = useState<Record<string, string> | null>(null);
  const [reinforce, setReinforce] = useState<PackingItem | null>(null);
  const [amount, setAmount] = useState("");
  const [ret, setRet] = useState<Record<string, { returned: string; lost: string }> | null>(null);
  const [note, setNote] = useState("");
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [adding, setAdding] = useState(false);

  const found = useQuery({
    queryKey: ["fair-stock-search", debounced],
    queryFn: () => searchStockForFair({ data: { search: debounced || undefined } }),
    enabled: canPlan && search.length > 0,
  });

  const notReserved = fair.packing.some((item) => !item.isReserved);
  const notCarried = fair.packing.filter((item) => item.isReserved && !item.isCarried);
  const stand = fair.packing.filter((item) => item.isCarried && item.atFair > 0);

  async function addItem() {
    setError(null);
    const value = parseQty(planned);
    if (!picked || !(value > 0)) {
      setError("Escolha o artigo e indique a quantidade prevista.");
      return;
    }
    const ok = await run(
      () =>
        saveFairPackingItem({ data: { fairId: fair.id, stockItemId: picked.id, planned: value } }),
      "Lista atualizada.",
    );
    if (ok) {
      setPicked(null);
      setPlanned("");
      setSearch("");
      setAdding(false);
    }
  }

  function openAdd() {
    setPicked(null);
    setPlanned("");
    setSearch("");
    setError(null);
    setAdding(true);
  }

  async function reserve() {
    const result = await reserveFairStock({
      data: { fairId: fair.id, idempotencyKey: crypto.randomUUID() },
    });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    if ("conflicts" in result.outcome) {
      setConflicts(result.outcome.conflicts);
      return;
    }
    setConflicts(null);
    toast.success(`${result.outcome.reserved} linha(s) reservada(s).`);
    await run(async () => ({ ok: true }));
  }

  return (
    <Section
      title="Estoque da feira"
      icon={Boxes}
      action={canPlan ? <AddButton label="Acrescentar artigo" onClick={openAdd} /> : undefined}
      tip={{
        label: "Sobre o estoque da feira",
        content:
          "Levar artigos para a banca não reduz o estoque físico: a reserva só os tira da disponibilidade dos outros canais. O regresso libera a reserva sem criar entradas.",
      }}
    >
      {fair.packing.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="Nenhum artigo na lista"
          description="Acrescente o que pretende levar. A lista prevista não reserva estoque: a reserva é um passo à parte."
          action={
            canPlan ? (
              <Button type="button" onClick={openAdd}>
                <Plus aria-hidden="true" />
                Acrescentar artigo
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Lista de artigos e reconciliação</caption>
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Artigo
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Previsto
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Levado
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Vendido
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Dev. cliente
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Regresso
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Perdas
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Na banca
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Reconciliação
                </th>
              </tr>
            </thead>
            <tbody>
              {fair.packing.map((item) => {
                const diff = packingDifference(item);
                return (
                  <tr key={item.id} className="border-t border-border">
                    <td className="px-3 py-2 text-foreground">
                      <span className="flex items-center gap-3">
                        {item.variantId ? (
                          <ZoomableThumb
                            url={thumbs[item.variantId]}
                            title={item.name}
                            className="size-10 rounded-md"
                          />
                        ) : null}
                        <span>
                          {item.name}
                          <span className="block text-xs text-muted-foreground">
                            {item.isCarried
                              ? "Levado"
                              : item.isReserved
                                ? "Reservado"
                                : "Só previsto"}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{qty(item.planned)}</td>
                    <td className="px-3 py-2 text-right">
                      {qty(item.carried)}
                      {item.reinforced > 0 ? (
                        <span className="block text-xs text-muted-foreground">
                          +{qty(item.reinforced)} reforço
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right">{qty(item.sold)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.customerReturns)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.returned)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.lost)}</td>
                    <td className="px-3 py-2 text-right">{qty(item.atFair)}</td>
                    <td className="px-3 py-2">
                      {!item.isCarried ? (
                        "—"
                      ) : diff === 0 ? (
                        <Badge
                          variant="outline"
                          className="gap-1.5 border-cacto/40 bg-cacto/10 text-cacto"
                        >
                          <CircleCheck className="size-3" aria-hidden="true" />
                          Certo
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="gap-1.5 border-terracota/40 bg-terracota/10 text-terracota-escura"
                        >
                          <TriangleAlert className="size-3" aria-hidden="true" />
                          Diferença {qty(diff)}
                        </Badge>
                      )}
                    </td>
                    {canPlan && !item.isReserved ? (
                      <td className="px-3 py-2">
                        <RemoveButton
                          label={`Remover ${item.name} da lista`}
                          disabled={busy}
                          onClick={() =>
                            void run(() => removeFairPackingItem({ data: { packId: item.id } }))
                          }
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {fair.packing.length > 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          Como se confere a reconciliação
          <InfoTip label="Como se confere a reconciliação">
            Levado + reforços + devoluções de clientes = vendido + regresso + perdas + ainda na
            banca.
          </InfoTip>
        </p>
      ) : null}

      {conflicts ? (
        <div
          className="rounded-xl border border-border bg-accent p-3 text-sm text-foreground"
          role="alert"
        >
          Nada foi reservado: não há estoque para tudo.
          <ul className="mt-1 list-disc pl-5">
            {conflicts.map((item) => (
              <li key={item.name}>
                {item.name}: previsto {qty(item.planned)}, disponível {qty(item.available)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {canStock &&
        fair.status === FairStatus.Confirmed &&
        notReserved &&
        fair.packing.length > 0 ? (
          <Button type="button" disabled={busy} onClick={() => void reserve()}>
            <PackageCheck aria-hidden="true" />
            Reservar para a feira
          </Button>
        ) : null}
        {canStock && fair.status === FairStatus.Confirmed && notCarried.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCarry(
                Object.fromEntries(
                  notCarried.map((item) => [item.id, String(item.atFair || item.planned)]),
                ),
              );
              setAttempt(crypto.randomUUID());
              setError(null);
            }}
          >
            <Truck aria-hidden="true" />
            Confirmar o que foi levado
          </Button>
        ) : null}
        {canStock &&
        stand.length > 0 &&
        ["confirmed", "held"].includes(fair.status) &&
        !fair.balanceClosedAt ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setRet(
                Object.fromEntries(stand.map((item) => [item.id, { returned: "", lost: "" }])),
              );
              setNote("");
              setAttempt(crypto.randomUUID());
              setError(null);
            }}
          >
            <Undo2 aria-hidden="true" />
            Registrar regresso e perdas
          </Button>
        ) : null}
      </div>

      {canStock &&
      fair.status === FairStatus.Confirmed &&
      fair.packing.some((item) => item.isCarried) ? (
        <div className="flex flex-wrap gap-2">
          {fair.packing
            .filter((item) => item.isCarried)
            .map((item) => (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setReinforce(item);
                  setAmount("");
                  setAttempt(crypto.randomUUID());
                  setError(null);
                }}
              >
                <Plus aria-hidden="true" />
                Reforço: {item.name}
              </Button>
            ))}
        </div>
      ) : null}

      <Dialog open={adding} onOpenChange={(next) => !busy && setAdding(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Acrescentar à lista prevista
            </DialogTitle>
            <DialogDescription>
              Escolha o artigo, a embalagem ou o material e a quantidade que pretende levar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {picked ? (
              <p className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground">
                {picked.name}
                <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(null)}>
                  <X aria-hidden="true" />
                  Trocar
                </Button>
              </p>
            ) : (
              <div className="space-y-2">
                <Input
                  type="search"
                  aria-label="Pesquisar artigo de estoque"
                  placeholder="Pesquisar artigo, embalagem ou material"
                  value={search}
                  autoFocus
                  onChange={(event) => setSearch(event.target.value)}
                />
                {found.isFetching && search.length > 0 ? (
                  <ListSkeleton rows={2} height="h-9" />
                ) : found.data?.ok && found.data.items.length > 0 ? (
                  <ul className="max-h-48 space-y-1 overflow-y-auto">
                    {found.data.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="w-full rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                          onClick={() => setPicked({ id: item.id, name: item.name })}
                        >
                          {item.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : search.length > 0 && found.data?.ok ? (
                  <p className="text-sm text-muted-foreground">Nenhum artigo encontrado.</p>
                ) : null}
              </div>
            )}
            <NumberField
              id="pack-planned"
              label="Quantidade prevista"
              className="w-32"
              value={planned}
              onValueChange={setPlanned}
              disabled={busy}
            />
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setAdding(false)}
            >
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void addItem()}>
              <Plus aria-hidden="true" />
              Acrescentar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={carry !== null} onOpenChange={(next) => !busy && !next && setCarry(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackageCheck className="size-5 text-muted-foreground" aria-hidden="true" />
              Quantidades levadas
            </DialogTitle>
            <DialogDescription>
              Menos do que o reservado liberta a diferença; mais reserva o adicional (se houver
              estoque). Só se confirma uma vez por artigo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {notCarried.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span>
                  {item.name} (reservado {qty(item.atFair)})
                </span>
                <NumberField
                  id={`carry-${item.id}`}
                  ariaLabel={`Quantidade levada de ${item.name}`}
                  className="h-8 pointer-coarse:h-11 w-24"
                  value={carry?.[item.id] ?? ""}
                  onValueChange={(value) =>
                    setCarry((current) => ({ ...(current ?? {}), [item.id]: value }))
                  }
                />
              </div>
            ))}
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setCarry(null)}>
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                const items = notCarried.map((item) => ({
                  itemId: item.id,
                  quantity: parseQty(carry?.[item.id] ?? ""),
                }));
                if (items.some((item) => !(item.quantity >= 0))) {
                  setError("Indique uma quantidade válida em cada linha.");
                  return;
                }
                const result = await carryFairStock({
                  data: { fairId: fair.id, items, idempotencyKey: attempt },
                });
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                toast.success("Quantidades levadas confirmadas.");
                setCarry(null);
                await run(async () => ({ ok: true }));
              }}
            >
              <CheckCheck aria-hidden="true" />
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={reinforce !== null}
        onOpenChange={(next) => !busy && !next && setReinforce(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Reforço de estoque
            </DialogTitle>
            <DialogDescription>
              {reinforce?.name}: quantidade adicional levada para a banca (precisa de estoque
              livre).
            </DialogDescription>
          </DialogHeader>
          <NumberField
            id="reinforce-qty"
            label="Quantidade"
            value={amount}
            onValueChange={setAmount}
          />
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReinforce(null)}>
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                const value = parseQty(amount);
                if (!reinforce || !(value > 0)) {
                  setError("Indique uma quantidade superior a zero.");
                  return;
                }
                const result = await reinforceFairStock({
                  data: {
                    fairId: fair.id,
                    packId: reinforce.id,
                    quantity: value,
                    idempotencyKey: attempt,
                  },
                });
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                toast.success("Reforço registrado.");
                setReinforce(null);
                await run(async () => ({ ok: true }));
              }}
            >
              <Plus aria-hidden="true" />
              Registrar reforço
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={ret !== null} onOpenChange={(next) => !busy && !next && setRet(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Undo2 className="size-5 text-muted-foreground" aria-hidden="true" />
              Regresso e perdas
            </DialogTitle>
            <DialogDescription>
              O regresso à loja liberta a reserva (sem nova entrada). Perdas e danos saem do estoque
              e consomem a reserva.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {stand.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-[1fr_5rem_5rem] items-center gap-2 text-sm"
              >
                <span>
                  {item.name} (na banca {qty(item.atFair)})
                </span>
                <NumberField
                  id={`return-${item.id}`}
                  ariaLabel={`Regresso de ${item.name}`}
                  placeholder="Regresso"
                  value={ret?.[item.id]?.returned ?? ""}
                  onValueChange={(value) =>
                    setRet((current) => ({
                      ...(current ?? {}),
                      [item.id]: { returned: value, lost: current?.[item.id]?.lost ?? "" },
                    }))
                  }
                />
                <NumberField
                  id={`loss-${item.id}`}
                  ariaLabel={`Perdas de ${item.name}`}
                  placeholder="Perdas"
                  value={ret?.[item.id]?.lost ?? ""}
                  onValueChange={(value) =>
                    setRet((current) => ({
                      ...(current ?? {}),
                      [item.id]: { returned: current?.[item.id]?.returned ?? "", lost: value },
                    }))
                  }
                />
              </div>
            ))}
            <TextAreaField
              id="ret-note"
              label="Nota (danos, diferenças…)"
              rows={2}
              maxLength={300}
              value={note}
              onValueChange={setNote}
            />
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setRet(null)}>
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError(null);
                const items = stand
                  .map((item) => ({
                    itemId: item.id,
                    returned: parseQty(ret?.[item.id]?.returned || "0"),
                    lost: parseQty(ret?.[item.id]?.lost || "0"),
                  }))
                  .filter((item) => item.returned > 0 || item.lost > 0);
                if (
                  items.length === 0 ||
                  items.some((item) => Number.isNaN(item.returned) || Number.isNaN(item.lost))
                ) {
                  setError("Indique pelo menos uma quantidade válida.");
                  return;
                }
                const result = await returnFairStock({
                  data: {
                    fairId: fair.id,
                    items,
                    ...(note.trim() ? { note } : {}),
                    idempotencyKey: attempt,
                  },
                });
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                toast.success("Regresso registrado.");
                setRet(null);
                await run(async () => ({ ok: true }));
              }}
            >
              <Undo2 aria-hidden="true" />
              Registrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
