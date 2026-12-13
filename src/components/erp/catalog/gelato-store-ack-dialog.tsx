import { ImageIcon } from "lucide-react";
import { useId, useState } from "react";
import { GelatoStoreImagePicker } from "@/components/erp/catalog/gelato-store-image-picker";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  GELATO_STORE_REASON_MAX_LENGTH,
  STORE_ACK_CONFIRM_LABEL,
  STORE_ACK_DESCRIPTION,
  STORE_ACK_NEEDS_IMAGE_ERROR,
  STORE_ACK_SUCCESS,
  STORE_ACK_TITLE,
  STORE_REASON_LABEL,
  isReasonValid,
} from "@/lib/erp/catalog/gelato-store-view";
import { ackStoreImage } from "@/lib/erp/pod/store.functions";
import type { StoreProductView } from "@/lib/erp/pod/store-view-types";

export function GelatoStoreAckDialog({
  open,
  onOpenChange,
  product,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: StoreProductView;
  onDone: () => Promise<void>;
}) {
  const baseId = useId();
  const { busy, run } = useServerAction();
  const [imageVersionId, setImageVersionId] = useState("");
  const [reason, setReason] = useState("");
  const templateVariantId = product.variants[0]?.templateVariantId ?? "";
  const ready = imageVersionId !== "" && isReasonValid(reason);

  const submit = async () => {
    const done = await run(
      () =>
        ackStoreImage({
          data: {
            id: product.id,
            version: product.version,
            imageVersionId,
            reason: reason.trim(),
          },
        }),
      { success: STORE_ACK_SUCCESS },
    );
    await onDone();
    if (done) onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={ImageIcon}
      title={STORE_ACK_TITLE}
      description={STORE_ACK_DESCRIPTION}
      busy={busy}
      submitLabel={STORE_ACK_CONFIRM_LABEL}
      submitDisabled={!ready}
      onSubmit={submit}
      size="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
    >
      {templateVariantId ? (
        <GelatoStoreImagePicker
          productId={product.productId}
          templateId={product.templateId}
          templateVariantId={templateVariantId}
          value={imageVersionId}
          onChange={setImageVersionId}
          disabled={busy}
        />
      ) : null}
      {imageVersionId === "" ? (
        <p className="text-xs text-muted-foreground">{STORE_ACK_NEEDS_IMAGE_ERROR}</p>
      ) : null}
      <TextAreaField
        id={`${baseId}-reason`}
        label={STORE_REASON_LABEL}
        value={reason}
        onValueChange={setReason}
        maxLength={GELATO_STORE_REASON_MAX_LENGTH}
        rows={3}
        disabled={busy}
      />
    </FormDialog>
  );
}
