import {
  CheckCircle2,
  ListOrdered,
  PackageCheck,
  Palette,
  Send,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/shared/admin/icon-button";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney } from "@/lib/shared/format";
import { advanceOrderItem, prepareOrderItem } from "@/lib/erp/orders/orders.functions";
import {
  activeQuantity,
  lineTotalCents,
  stageLabels,
  type OrderDetail,
  type OrderLine,
  OrderStatus,
  Stage,
} from "@/lib/erp/orders/types";
import { Supply } from "@/lib/erp/catalog/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { PanelTitle, useRun } from "./order-panels-shared";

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

/** Lines of a confirmed order: stage, quantities and the next step of each one. */
export function OrderLines({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const canWork =
    can(auth, "orders.change_status") &&
    order.status !== OrderStatus.Completed &&
    order.status !== OrderStatus.Cancelled;
  const [qty, setQty] = useState<Record<string, string>>({});
  const thumbs = useVariantThumbs(order.lines.map((line) => line.variantId));

  return (
    <SectionCard className="space-y-3">
      <PanelTitle icon={ListOrdered}>Linhas</PanelTitle>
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
                      {formatMoney(lineTotalCents(line))}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Badge variant="outline">{stageLabels[line.stage]}</Badge>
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
    </SectionCard>
  );
}
