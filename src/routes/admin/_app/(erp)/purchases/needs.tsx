import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { CircleCheck, Plus, ShoppingBasket, ShoppingCart, Store, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { IconButton } from "@/components/shared/admin/icon-button";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney } from "@/lib/shared/format";
import { listNeeds, savePurchase, setBuyFlag } from "@/lib/erp/purchases/purchases.functions";
import type { Need } from "@/lib/erp/purchases/types";
import { formatQuantity, type StockUnit } from "@/lib/erp/stock/types";

export const Route = createFileRoute("/admin/_app/(erp)/purchases/needs")({
  head: adminHead("O que falta comprar"),
  beforeLoad: ({ context }) => requireAction(context, "supply.view"),
  component: NeedsPage,
});

const NEEDS_KEY = ["purchase-needs"] as const;
const NONE = "none";

function NeedsPage() {
  const auth = useAuth();
  const query = useQuery({
    queryKey: NEEDS_KEY,
    queryFn: () => listNeeds(),
    refetchOnWindowFocus: true,
  });

  const needs = query.data?.ok ? query.data.needs : [];
  const groups = new Map<string, { id: string | null; name: string; rows: Need[] }>();
  for (const need of needs) {
    const id = need.supplierId ?? NONE;
    const group = groups.get(id) ?? {
      id: need.supplierId,
      name: need.supplierName ?? "Sem fornecedor",
      rows: [],
    };
    group.rows.push(need);
    groups.set(id, group);
  }
  // Suppliers first (by name), the items nobody sells last.
  const ordered = [...groups.values()].sort(
    (a, b) => Number(a.id === null) - Number(b.id === null) || a.name.localeCompare(b.name, "pt"),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="O que falta comprar"
        description="Itens abaixo do mínimo (contando o que já vem a caminho) e os que alguém marcou como «a comprar»."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Compras", to: "/admin/purchases" },
          { label: "O que falta comprar" },
        ]}
        actions={
          can(auth, "supply.manage") ? (
            <Button asChild variant="outline">
              <Link to="/admin/purchases/new">
                <Plus aria-hidden="true" />
                Nova compra
              </Link>
            </Button>
          ) : undefined
        }
      />

      {query.isLoading ? (
        <ListSkeleton rows={3} height="h-28" />
      ) : !query.data?.ok ? (
        <EmptyState
          title="Não foi possível calcular"
          description={query.data?.message ?? "Tente novamente."}
          action={<Button onClick={() => void query.refetch()}>Tentar novamente</Button>}
        />
      ) : needs.length === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title="Nada por comprar"
          description="Tudo o que tem mínimo está acima dele, ou já foi pedido. Quando alguém marcar um item como «a comprar», ele aparece aqui."
        />
      ) : (
        <div className="space-y-6">
          {ordered.map((group) => (
            <Group key={group.id ?? NONE} group={group} />
          ))}
        </div>
      )}
    </div>
  );
}

function Group({ group }: { group: { id: string | null; name: string; rows: Need[] } }) {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const canCreate = can(auth, "supply.manage") && group.id !== null;

  async function createPurchase() {
    if (busy || !group.id) return;
    setBusy(true);
    const result = await savePurchase({
      data: {
        supplierId: group.id,
        expectedOn: null,
        placedVia: null,
        shippingCents: 0,
        lines: group.rows.map((need) => ({
          stockItemId: need.itemId,
          supplierItemId: need.supplierItemId,
          description: need.supplierItemName ?? need.name,
          unitLabel: need.unitLabel,
          unitFactor: need.unitFactor,
          quantity: need.suggested,
          unitPriceCents: need.priceCents,
        })),
      },
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success("Rascunho criado. Revise as quantidades antes de pedir.");
    await queryClient.invalidateQueries({ queryKey: NEEDS_KEY });
    await router.navigate({
      to: "/admin/purchases/$purchaseId",
      params: { purchaseId: result.id },
    });
  }

  return (
    <section
      aria-label={group.name}
      className="space-y-3 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <Store className="size-5 text-argila" aria-hidden="true" />
          {group.id ? (
            <Link
              to="/admin/suppliers/$supplierId"
              params={{ supplierId: group.id }}
              className="underline-offset-4 hover:underline"
            >
              {group.name}
            </Link>
          ) : (
            group.name
          )}
        </h2>
        {canCreate ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => void createPurchase()}>
            <ShoppingBasket aria-hidden="true" />
            {busy ? "Criando…" : "Criar compra"}
          </Button>
        ) : group.id === null ? (
          <InfoTip label="Itens sem fornecedor">
            Associe estes itens a um fornecedor para poder criar a compra.
          </InfoTip>
        ) : null}
      </div>

      <ul className="divide-y divide-border">
        {group.rows.map((need) => (
          <NeedRow key={need.itemId} need={need} />
        ))}
      </ul>
    </section>
  );
}

function NeedRow({ need }: { need: Need }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const unit = need.unit as StockUnit;
  const canFlag = can(auth, "supply.manage") || can(auth, "stock.adjust");

  async function clearFlag() {
    if (busy) return;
    setBusy(true);
    const result = await setBuyFlag({ data: { itemId: need.itemId, flag: false } });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success("Marca removida.");
    await queryClient.invalidateQueries({ queryKey: NEEDS_KEY });
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <div className="min-w-0">
        <p className="font-medium text-foreground">
          <Link
            to="/admin/stock/$stockItemId"
            params={{ stockItemId: need.itemId }}
            className="underline-offset-4 hover:underline"
          >
            {need.name}
          </Link>
          {need.flaggedAt ? (
            <Badge
              variant="outline"
              className="ml-2 gap-1.5 border-amarelo/50 bg-amarelo/10 font-normal"
            >
              <ShoppingCart className="size-3" aria-hidden="true" />
              Marcado para comprar
            </Badge>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {need.tracked && need.available !== null
            ? `Disponível ${formatQuantity(need.available, unit)} · mínimo ${formatQuantity(need.minQuantity, unit)}${
                need.incoming > 0 ? ` · a chegar ${formatQuantity(need.incoming, unit)}` : ""
              }`
            : "Sem contagem de estoque"}
        </p>
      </div>
      <div className="flex items-center gap-3 text-foreground">
        <span>
          Pedir {String(need.suggested).replace(".", ",")} {need.unitLabel}
          {need.priceCents !== null ? (
            <span className="ml-1 text-muted-foreground">
              ({formatMoney(need.priceCents)} cada)
            </span>
          ) : null}
        </span>
        {need.flaggedAt && canFlag ? (
          <IconButton
            label={`Não preciso mais comprar ${need.name}`}
            icon={X}
            disabled={busy}
            onClick={() => void clearFlag()}
          />
        ) : null}
      </div>
    </li>
  );
}
