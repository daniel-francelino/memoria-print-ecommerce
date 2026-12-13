import { InlineNote, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import { DetailRow } from "@/components/shared/admin/detail-row";
import {
  STORE_NEEDS_UPDATE_LABEL,
  STORE_NEEDS_UPDATE_TITLE,
  STORE_STATUS_BUSY_NOTE,
  STORE_STATUS_ERP_LABEL,
  STORE_STATUS_GELATO_LABEL,
  STORE_STATUS_LAST_ERROR_LABEL,
  STORE_STATUS_LINKS_LABEL,
  STORE_STATUS_LINKS_PENDING,
  STORE_STATUS_LINKS_SYNCED,
  STORE_STATUS_OBSERVED_LABEL,
  STORE_STATUS_PRODUCT_ID_LABEL,
  STORE_STATUS_TEMPLATE_ID_LABEL,
  STORE_STATUS_UNKNOWN_NOTE,
  STORE_STATUS_UNKNOWN_VALUE,
  STORE_STATUS_WEBHOOK_LABEL,
  formatStoreTime,
  isStoreRowBusy,
  needsUpdateReasonLabels,
  storeStateLabel,
  storeStateTone,
} from "@/lib/erp/catalog/gelato-store-view";
import { PodStoreState } from "@/lib/erp/pod/store/types";
import type { StoreProductView } from "@/lib/erp/pod/store-view-types";

export function GelatoStoreStatusPanel({ product }: { product: StoreProductView }) {
  const busy = isStoreRowBusy(product, Date.now());
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={storeStateTone(product.state)}>{storeStateLabel(product.state)}</ToneBadge>
        {product.needsUpdate.needsUpdate ? (
          <ToneBadge
            tone="warning"
            title={`${STORE_NEEDS_UPDATE_TITLE}: ${product.needsUpdate.reasons
              .map((reason) => needsUpdateReasonLabels[reason])
              .join(", ")}`}
          >
            {STORE_NEEDS_UPDATE_LABEL}
            {": "}
            {product.needsUpdate.reasons
              .map((reason) => needsUpdateReasonLabels[reason])
              .join(", ")}
          </ToneBadge>
        ) : null}
      </div>
      {busy ? <InlineNote>{STORE_STATUS_BUSY_NOTE}</InlineNote> : null}
      {product.state === PodStoreState.CreateUnknown ? (
        <InlineNote>{STORE_STATUS_UNKNOWN_NOTE}</InlineNote>
      ) : null}
      <dl className="space-y-1.5 text-sm">
        <DetailRow label={STORE_STATUS_ERP_LABEL} value={storeStateLabel(product.state)} />
        <DetailRow
          label={STORE_STATUS_GELATO_LABEL}
          value={product.gelatoStatus ?? STORE_STATUS_UNKNOWN_VALUE}
        />
        {product.lastErrorCode ? (
          <DetailRow
            label={STORE_STATUS_LAST_ERROR_LABEL}
            value={product.lastErrorCode}
            emphasis="warn"
          />
        ) : null}
        <DetailRow
          label={STORE_STATUS_LINKS_LABEL}
          value={product.linksSynced ? STORE_STATUS_LINKS_SYNCED : STORE_STATUS_LINKS_PENDING}
        />
        <DetailRow
          label={STORE_STATUS_OBSERVED_LABEL}
          value={formatStoreTime(product.lastObservedAt)}
        />
        <DetailRow
          label={STORE_STATUS_WEBHOOK_LABEL}
          value={formatStoreTime(product.lastWebhookAt)}
        />
        <DetailRow
          label={STORE_STATUS_TEMPLATE_ID_LABEL}
          value={<span className="break-all">{product.templateId}</span>}
        />
        {product.gelatoProductId ? (
          <DetailRow
            label={STORE_STATUS_PRODUCT_ID_LABEL}
            value={<span className="break-all">{product.gelatoProductId}</span>}
          />
        ) : null}
      </dl>
    </div>
  );
}
