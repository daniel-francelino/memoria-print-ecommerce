import {
  CheckCircle2,
  ListOrdered,
  PackageCheck,
  Palette,
  RefreshCw,
  Send,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { OrderAddItemButton } from "@/components/erp/orders/order-add-item-dialog";
import { IconButton } from "@/components/shared/admin/icon-button";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney } from "@/lib/shared/format";
import {
  advanceOrderItem,
  prepareOrderItem,
  refreshOrderItem,
} from "@/lib/erp/orders/orders.functions";
import {
  activeQuantity,
  isUnpaidOrderStatus,
  lineTotalCents,
  stageLabels,
  type OrderDetail,
  type OrderLine,
  OrderStatus,
  Stage,
} from "@/lib/erp/orders/types";
import { Supply } from "@/lib/erp/catalog/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { PanelTitle } from "./order-panels-shared";
import { useRun } from "@/hooks/shared/use-run";

const lineActions = (line: OrderLine) => {
  const actions: {
    action: Parameters<typeof advanceOrderItem>[0]["data"]["action"];
    label: string;
    icon: LucideIcon;
  }[] = [];
  if (line.stage === Stage.Briefing)
    actions.push({ action: "start_creation", label: "Iniciar criação", icon: Palette });
  if (line.stage === Stage.Creation)
    actions.push({ action: "request_approval", label: "Pedir aprovação", icon: Send });
  if (line.stage === Stage.Approval) {
    actions.push({ action: "approve", label: "Aprovar", icon: CheckCircle2 });
    actions.push({ action: "reject", label: "Pedir ajustes", icon: Undo2 });
  }
  if (line.stage === Stage.Production)
    actions.push({
      action: "complete_production",
      label: "Produção concluída",
      icon: PackageCheck,
    });
  return actions;
};

export function OrderLines({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canWork =
    can(auth, Action.Orders.ChangeStatus) &&
    !isUnpaidOrderStatus(order.status) &&
    order.status !== OrderStatus.Completed &&
    order.status !== OrderStatus.Cancelled;
  const canEditLines =
    can(auth, Action.Orders.Update) &&
    !isUnpaidOrderStatus(order.status) &&
    order.status !== OrderStatus.Draft &&
    order.status !== OrderStatus.Completed &&
    order.status !== OrderStatus.Cancelled;
  const canRefresh = canEditLines && can(auth, Action.Prices.Update);
  const router = useRouter();
  const [refreshing, setRefreshing] = useState<OrderLine | null>(null);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [qty, setQty] = useState<Record<string, string>>({});

  async function refreshLine(line: OrderLine) {
    setRefreshBusy(true);
    const result = await refreshOrderItem({ data: { itemId: line.id, version: order.version } });
    setRefreshBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    toast.success(
      result.priceBefore === result.priceAfter
        ? "O preço da linha já era o atual. Descrição e custo foram atualizados."
        : `Linha atualizada: preço de ${formatMoney(result.priceBefore, order.currency)} para ${formatMoney(result.priceAfter, order.currency)}.`,
    );
    await router.invalidate();
    return true;
  }
  const thumbs = useVariantThumbs(order.lines.map((line) => line.variantId));

  return (
    <SectionCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PanelTitle icon={ListOrdered}>Linhas</PanelTitle>
        {canEditLines ? <OrderAddItemButton order={order} /> : null}
      </div>
      <ul className="space-y-3">
        {order.lines.map((line) => {
          const toPrepare = activeQuantity(line) - line.prepared;
          return (
            <li
              key={line.id}
              className="space-y-2 rounded-xl border border-border bg-background p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-3">
                  <ZoomableThumb
                    url={thumbs[line.variantId]}
                    title={`${line.productName} · ${line.description}`}
                    className="size-14 rounded-lg"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {line.lineNo}. {line.productName} · {line.description}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {line.sku} · {line.supply === Supply.Stock ? "Em estoque" : "Por encomenda"} ·{" "}
                      {formatMoney(lineTotalCents(line), order.currency)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Badge variant="outline">{stageLabels[line.stage]}</Badge>
                  {canRefresh ? (
                    <IconButton
                      label="Atualizar com os valores atuais do produto"
                      icon={RefreshCw}
                      variant="outline"
                      disabled={busy || refreshBusy}
                      onClick={() => setRefreshing(line)}
                    />
                  ) : null}
                  {canWork
                    ? lineActions(line).map((item) => (
                        <IconButton
                          key={item.action}
                          label={item.label}
                          icon={item.icon}
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(() =>
                              advanceOrderItem({ data: { itemId: line.id, action: item.action } }),
                            )
                          }
                        />
                      ))
                    : null}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Pedido {line.quantity}
                {line.cancelled ? ` (cancelado ${line.cancelled})` : ""} · preparado {line.prepared}{" "}
                · enviado {line.shipped} · entregue {line.delivered}
              </p>
              {line.briefing ? (
                <p className="text-sm text-foreground">Briefing: {line.briefing}</p>
              ) : null}
              {line.personalization ? (
                <p className="text-sm text-foreground">Personalização: {line.personalization}</p>
              ) : null}

              {canWork ? (
                <div className="flex flex-wrap items-end gap-2">
                  {line.stage === Stage.Preparation && toPrepare > 0 ? (
                    <div className="flex items-end gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`prep-${line.id}`} className="text-xs">
                          Preparar
                        </Label>
                        <Input
                          id={`prep-${line.id}`}
                          className="h-8 pointer-coarse:h-11 w-20"
                          inputMode="numeric"
                          value={qty[line.id] ?? String(toPrepare)}
                          onChange={(event) =>
                            setQty((current) => ({ ...current, [line.id]: event.target.value }))
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () =>
                              prepareOrderItem({
                                data: {
                                  itemId: line.id,
                                  quantity: Number(qty[line.id] ?? toPrepare),
                                },
                              }),
                            "Preparação registrada.",
                          )
                        }
                      >
                        Marcar preparado
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={refreshing !== null}
        onOpenChange={(open) => {
          if (!open) setRefreshing(null);
        }}
        title="Atualizar com os valores atuais?"
        description={
          refreshing ? (
            <p>
              A linha {refreshing.lineNo} ({refreshing.productName}) volta a usar o preço, a
              descrição e o custo atuais do produto. O total da encomenda e o valor a receber são
              ajustados, e a alteração fica no histórico. O desconto da linha fica, até ao limite do
              novo total.
            </p>
          ) : null
        }
        confirmLabel="Atualizar linha"
        busy={refreshBusy}
        onConfirm={() => (refreshing ? refreshLine(refreshing) : false)}
      />
    </SectionCard>
  );
}
