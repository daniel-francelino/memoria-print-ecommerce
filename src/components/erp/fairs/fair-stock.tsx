import { Boxes, PackageCheck, Plus, Truck, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { removeFairPackingItem, reserveFairStock } from "@/lib/erp/fairs/fairs.functions";
import { type FairDetail, type PackingItem, FairStatus } from "@/lib/erp/fairs/types";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";

import { AddButton, Section, useRun } from "./fair-panels-shared";
import { FairStockAddDialog } from "./fair-stock-add-dialog";
import { FairStockCarryDialog } from "./fair-stock-carry-dialog";
import { FairStockReinforceDialog } from "./fair-stock-reinforce-dialog";
import { FairStockReturnDialog } from "./fair-stock-return-dialog";
import { qty } from "./fair-stock-shared";
import { FairStockTable } from "./fair-stock-table";

type Conflict = { name: string; planned: number; available: number };

/** Packing list, reservation, what was taken, reinforcements, return and reconciliation. */
export function FairStock({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const thumbs = useVariantThumbs(
    fair.packing.flatMap((item) => (item.variantId ? [item.variantId] : [])),
  );
  const canPlan = can(auth, "fairs.update") && !["cancelled", "rejected"].includes(fair.status);
  const canStock = can(auth, "stock.adjust");
  const confirmed = fair.status === FairStatus.Confirmed;
  const [adding, setAdding] = useState(false);
  const [carrying, setCarrying] = useState(false);
  const [returning, setReturning] = useState(false);
  const [reinforce, setReinforce] = useState<PackingItem | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);

  const notReserved = fair.packing.some((item) => !item.isReserved);
  const notCarried = fair.packing.filter((item) => item.isReserved && !item.isCarried);
  const carried = fair.packing.filter((item) => item.isCarried);
  const stand = carried.filter((item) => item.atFair > 0);
  const refresh = () => run(async () => ({ ok: true }));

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
    await refresh();
  }

  return (
    <Section
      title="Estoque da feira"
      icon={Boxes}
      action={
        canPlan ? (
          <AddButton label="Acrescentar artigo" onClick={() => setAdding(true)} />
        ) : undefined
      }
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
              <Button type="button" onClick={() => setAdding(true)}>
                <Plus aria-hidden="true" />
                Acrescentar artigo
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <FairStockTable
            packing={fair.packing}
            thumbs={thumbs}
            canRemove={canPlan}
            busy={busy}
            onRemove={(item) =>
              void run(() => removeFairPackingItem({ data: { packId: item.id } }))
            }
          />
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Como se confere a reconciliação
            <InfoTip label="Como se confere a reconciliação">
              Levado + reforços + devoluções de clientes = vendido + regresso + perdas + ainda na
              banca.
            </InfoTip>
          </p>
        </>
      )}

      {conflicts ? <ReserveConflicts conflicts={conflicts} /> : null}

      <div className="flex flex-wrap gap-2">
        {canStock && confirmed && notReserved && fair.packing.length > 0 ? (
          <Button type="button" disabled={busy} onClick={() => void reserve()}>
            <PackageCheck aria-hidden="true" />
            Reservar para a feira
          </Button>
        ) : null}
        {canStock && confirmed && notCarried.length > 0 ? (
          <Button type="button" variant="outline" onClick={() => setCarrying(true)}>
            <Truck aria-hidden="true" />
            Confirmar o que foi levado
          </Button>
        ) : null}
        {canStock &&
        stand.length > 0 &&
        ["confirmed", "held"].includes(fair.status) &&
        !fair.balanceClosedAt ? (
          <Button type="button" variant="outline" onClick={() => setReturning(true)}>
            <Undo2 aria-hidden="true" />
            Registrar regresso e perdas
          </Button>
        ) : null}
      </div>

      {canStock && confirmed && carried.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {carried.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setReinforce(item)}
            >
              <Plus aria-hidden="true" />
              Reforço: {item.name}
            </Button>
          ))}
        </div>
      ) : null}

      <FairStockAddDialog
        fairId={fair.id}
        open={adding}
        onOpenChange={setAdding}
        busy={busy}
        run={run}
      />
      <FairStockCarryDialog
        fairId={fair.id}
        items={notCarried}
        open={carrying}
        onOpenChange={setCarrying}
        busy={busy}
        onDone={refresh}
      />
      <FairStockReinforceDialog
        fairId={fair.id}
        item={reinforce}
        onClose={() => setReinforce(null)}
        busy={busy}
        onDone={refresh}
      />
      <FairStockReturnDialog
        fairId={fair.id}
        items={stand}
        open={returning}
        onOpenChange={setReturning}
        busy={busy}
        onDone={refresh}
      />
    </Section>
  );
}

/** Why nothing was reserved: the items the stock cannot cover. */
function ReserveConflicts({ conflicts }: { conflicts: Conflict[] }) {
  return (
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
  );
}
