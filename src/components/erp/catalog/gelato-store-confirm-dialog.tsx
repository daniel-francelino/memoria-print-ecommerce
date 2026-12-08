import { CloudUpload, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { InlineNote } from "@/components/erp/catalog/external-supply-parts";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { TextAreaField, TextField } from "@/components/shared/admin/form-fields";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  GELATO_STORE_REASON_MAX_LENGTH,
  ReasonMode,
  STORE_NAME_CONFIRM_ERROR,
  STORE_NAME_CONFIRM_LABEL,
  STORE_OPEN_ORDERS_NOTE,
  STORE_OPEN_ORDERS_TITLE,
  STORE_REASON_LABEL,
  STORE_REASON_OPTIONAL_NOTE,
  STORE_REASON_REQUIRED_ERROR,
  StoreConfirmKind,
  isNameConfirmed,
  isOpenOrdersMessage,
  isReasonValid,
  reasonModeFor,
  storeConfirmText,
} from "@/lib/erp/catalog/gelato-store-view";
import {
  deleteStoreProduct,
  disconnectStoreProduct,
  publishStoreProduct,
  reconcileStoreProduct,
  refreshStoreProduct,
  updateStoreProduct,
} from "@/lib/erp/pod/store.functions";
import type { StoreProductView } from "@/lib/erp/pod/store-view-types";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

export function GelatoStoreConfirmDialog({
  open,
  onOpenChange,
  kind,
  product,
  productName,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: StoreConfirmKind;
  product: StoreProductView;
  productName: string;
  onDone: () => Promise<void>;
}) {
  const baseId = useId();
  const { busy, run } = useServerAction();
  const text = storeConfirmText[kind];
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [openOrders, setOpenOrders] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const baseMode = reasonModeFor(kind, product.state);
  const mode = openOrders ? ReasonMode.Required : baseMode;
  const reasonText = reason.trim();
  const reasonPart = reasonText.length > 0 ? { reason: reasonText } : {};

  const call = (): Promise<Outcome> => {
    const id = product.id;
    const version = product.version;
    switch (kind) {
      case StoreConfirmKind.Publish:
        return publishStoreProduct({ data: { id, version } });
      case StoreConfirmKind.Update:
        return updateStoreProduct({ data: { id, version } });
      case StoreConfirmKind.Refresh:
        return refreshStoreProduct({ data: { id } });
      case StoreConfirmKind.Reconcile:
        return reconcileStoreProduct({ data: { id, ...reasonPart } });
      case StoreConfirmKind.Disconnect:
        return disconnectStoreProduct({ data: { id, version, ...reasonPart } });
      case StoreConfirmKind.Delete:
        return deleteStoreProduct({ data: { id, version, ...reasonPart } });
    }
  };

  const nameOk = !text.typeToConfirm || isNameConfirmed(typed, productName);
  const reasonOk = mode === ReasonMode.Required ? isReasonValid(reason) : true;
  const reasonShort = reasonText.length > 0 && !isReasonValid(reason);

  const submit = async () => {
    if (mode === ReasonMode.Required && !isReasonValid(reason)) {
      setError(STORE_REASON_REQUIRED_ERROR);
      return;
    }
    if (reasonShort) {
      setError(STORE_REASON_REQUIRED_ERROR);
      return;
    }
    setError(null);
    const done = await run(
      async () => {
        const result = await call();
        if (result.ok) return result;
        setOpenOrders(isOpenOrdersMessage(result.message));
        setError(result.message);
        return result;
      },
      { success: text.success },
    );
    await onDone();
    if (done) onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={kind === StoreConfirmKind.Delete ? Trash2 : CloudUpload}
      title={text.title}
      description={text.description}
      busy={busy}
      destructive={text.destructive}
      submitLabel={text.confirmLabel}
      submitDisabled={!nameOk || !reasonOk}
      onSubmit={submit}
    >
      {text.warnings.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {text.warnings.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {openOrders ? (
        <div role="alert" className="space-y-1 rounded-xl border border-destructive/50 p-3 text-sm">
          <p className="font-medium text-destructive">{STORE_OPEN_ORDERS_TITLE}</p>
          <p className="text-muted-foreground">{STORE_OPEN_ORDERS_NOTE}</p>
        </div>
      ) : null}
      {mode !== ReasonMode.None ? (
        <div className="space-y-1.5">
          <TextAreaField
            id={`${baseId}-reason`}
            label={mode === ReasonMode.Required ? `${STORE_REASON_LABEL} *` : STORE_REASON_LABEL}
            value={reason}
            onValueChange={setReason}
            maxLength={GELATO_STORE_REASON_MAX_LENGTH}
            rows={3}
            disabled={busy}
          />
          {mode === ReasonMode.Optional && kind !== StoreConfirmKind.Reconcile ? (
            <InlineNote>{STORE_REASON_OPTIONAL_NOTE}</InlineNote>
          ) : null}
        </div>
      ) : null}
      {text.typeToConfirm ? (
        <TextField
          id={`${baseId}-name`}
          label={STORE_NAME_CONFIRM_LABEL}
          value={typed}
          onValueChange={setTyped}
          disabled={busy}
          error={typed !== "" && !nameOk ? STORE_NAME_CONFIRM_ERROR : undefined}
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </FormDialog>
  );
}
