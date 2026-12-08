import { Store } from "lucide-react";
import { useState } from "react";
import { InlineNote, QueryGate } from "@/components/erp/catalog/external-supply-parts";
import { GelatoStoreAckDialog } from "@/components/erp/catalog/gelato-store-ack-dialog";
import { GelatoStoreConfirmDialog } from "@/components/erp/catalog/gelato-store-confirm-dialog";
import { GelatoStoreCreateDialog } from "@/components/erp/catalog/gelato-store-create-dialog";
import { GelatoStoreStatusPanel } from "@/components/erp/catalog/gelato-store-status-panel";
import { GelatoStoreVariantChecklist } from "@/components/erp/catalog/gelato-store-variant-checklist";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { useStoreProductView } from "@/hooks/erp/catalog/use-store-product-view";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  STORE_ACTION_ACK_IMAGE_LABEL,
  STORE_ACTION_DELETE_LABEL,
  STORE_ACTION_DISCONNECT_LABEL,
  STORE_ACTION_LINK_LABEL,
  STORE_ACTION_PUBLISH_LABEL,
  STORE_ACTION_RECONCILE_LABEL,
  STORE_ACTION_REFRESH_LABEL,
  STORE_ACTION_UPDATE_LABEL,
  STORE_CARD_EMPTY_NOTE,
  STORE_CARD_LOAD_ERROR_TITLE,
  STORE_CARD_NOTE,
  STORE_CARD_TITLE,
  STORE_CREATE_LABEL,
  STORE_CREATE_NEEDS_VARIANTS_NOTE,
  STORE_LINK_NOT_SYNCED,
  STORE_LINK_SUCCESS,
  StoreConfirmKind,
  StoreRowAction,
  canStoreOperation,
  isActiveStoreRow,
  isStoreRowBusy,
  storeActionAvailability,
} from "@/lib/erp/catalog/gelato-store-view";
import { Supply, type Variant } from "@/lib/erp/catalog/types";
import { StoreOperation } from "@/lib/erp/pod/store-permissions";
import { linkStoreVariants } from "@/lib/erp/pod/store.functions";
import type { StoreProductView } from "@/lib/erp/pod/store-view-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";

export function ProductGelatoStoreCard({
  productId,
  productName,
  variants,
}: {
  productId: string;
  productName: string;
  variants: Variant[];
}) {
  const auth = useAuth();
  const viewAllowed = can(auth, Action.Pod.View);
  const { query, refresh } = useStoreProductView(productId, viewAllowed);
  const link = useServerAction();
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmKind, setConfirmKind] = useState<StoreConfirmKind | null>(null);
  const [ackOpen, setAckOpen] = useState(false);

  if (!viewAllowed) return null;

  const allowed = (operation: StoreOperation) => canStoreOperation(auth, operation);
  const readinessAllowed =
    can(auth, Action.Pod.View) && can(auth, Action.Costs.View) && can(auth, Action.Markets.View);
  const hasExternalVariant = variants.some((item) => item.supply === Supply.External);

  const renderRow = (product: StoreProductView) => {
    const available = storeActionAvailability({
      state: product.state,
      linksSynced: product.linksSynced,
      hasRemoteId: product.gelatoProductId !== null,
      busy: isStoreRowBusy(product, Date.now()),
      needsUpdateReasons: product.needsUpdate.reasons,
      allowed,
    });
    const runLink = () =>
      link.run(
        async () => {
          const result = await linkStoreVariants({
            data: { id: product.id, version: product.version },
          });
          return result.ok && !result.linksSynced
            ? { ok: false as const, code: "unavailable" as const, message: STORE_LINK_NOT_SYNCED }
            : result;
        },
        { success: STORE_LINK_SUCCESS, after: refresh },
      );
    const actions: {
      key: StoreRowAction;
      label: string;
      onClick: () => void;
      destructive?: true;
    }[] = [
      {
        key: StoreRowAction.Refresh,
        label: STORE_ACTION_REFRESH_LABEL,
        onClick: () => setConfirmKind(StoreConfirmKind.Refresh),
      },
      {
        key: StoreRowAction.Reconcile,
        label: STORE_ACTION_RECONCILE_LABEL,
        onClick: () => setConfirmKind(StoreConfirmKind.Reconcile),
      },
      {
        key: StoreRowAction.LinkVariants,
        label: STORE_ACTION_LINK_LABEL,
        onClick: () => void runLink(),
      },
      {
        key: StoreRowAction.Publish,
        label: STORE_ACTION_PUBLISH_LABEL,
        onClick: () => setConfirmKind(StoreConfirmKind.Publish),
      },
      {
        key: StoreRowAction.Update,
        label: STORE_ACTION_UPDATE_LABEL,
        onClick: () => setConfirmKind(StoreConfirmKind.Update),
      },
      {
        key: StoreRowAction.AckImage,
        label: STORE_ACTION_ACK_IMAGE_LABEL,
        onClick: () => setAckOpen(true),
      },
      {
        key: StoreRowAction.Disconnect,
        label: STORE_ACTION_DISCONNECT_LABEL,
        onClick: () => setConfirmKind(StoreConfirmKind.Disconnect),
      },
      {
        key: StoreRowAction.Delete,
        label: STORE_ACTION_DELETE_LABEL,
        onClick: () => setConfirmKind(StoreConfirmKind.Delete),
        destructive: true,
      },
    ];
    return (
      <div key={product.id} className="space-y-4">
        <GelatoStoreStatusPanel product={product} />
        <div className="flex flex-wrap items-center gap-2">
          {actions
            .filter((item) => available[item.key])
            .map((item) => (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant={item.destructive ? "destructive" : "outline"}
                disabled={link.busy}
                onClick={item.onClick}
              >
                {item.label}
              </Button>
            ))}
        </div>
        <GelatoStoreVariantChecklist
          storeVariants={product.variants}
          variants={variants}
          readinessAllowed={readinessAllowed}
        />
        {confirmKind ? (
          <GelatoStoreConfirmDialog
            open
            onOpenChange={(next) => !next && setConfirmKind(null)}
            kind={confirmKind}
            product={product}
            productName={productName}
            onDone={refresh}
          />
        ) : null}
        {ackOpen ? (
          <GelatoStoreAckDialog open onOpenChange={setAckOpen} product={product} onDone={refresh} />
        ) : null}
      </div>
    );
  };

  return (
    <SectionCard title={STORE_CARD_TITLE} icon={Store}>
      <InlineNote>{STORE_CARD_NOTE}</InlineNote>
      <QueryGate
        result={query.data}
        isError={query.isError}
        onRetry={() => query.refetch()}
        errorTitle={STORE_CARD_LOAD_ERROR_TITLE}
      >
        {(data) => {
          const rows = data.products.filter((item) => isActiveStoreRow(item.state));
          const canCreate = allowed(StoreOperation.Create);
          return (
            <div className="space-y-4">
              {rows.map(renderRow)}
              {rows.length === 0 ? <InlineNote>{STORE_CARD_EMPTY_NOTE}</InlineNote> : null}
              {rows.length === 0 && canCreate ? (
                <div className="space-y-2">
                  {hasExternalVariant ? null : (
                    <InlineNote>{STORE_CREATE_NEEDS_VARIANTS_NOTE}</InlineNote>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={!hasExternalVariant}
                    onClick={() => setCreateOpen(true)}
                  >
                    {STORE_CREATE_LABEL}
                  </Button>
                </div>
              ) : null}
            </div>
          );
        }}
      </QueryGate>
      {createOpen ? (
        <GelatoStoreCreateDialog
          open
          onOpenChange={setCreateOpen}
          productId={productId}
          variants={variants}
          onCreated={refresh}
        />
      ) : null}
    </SectionCard>
  );
}
