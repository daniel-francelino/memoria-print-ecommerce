import { useQuery } from "@tanstack/react-query";
import { useEffect, useId } from "react";
import { InlineNote, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import { Label } from "@/components/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/shared/ui/radio-group";
import { Skeleton } from "@/components/shared/ui/skeleton";
import {
  STORE_IMAGE_ALT_PREFIX,
  STORE_IMAGE_EMPTY_NOTE,
  STORE_IMAGE_GROUP_LABEL,
  STORE_IMAGE_LOAD_FAILED,
  STORE_IMAGE_NO_THUMB,
  STORE_IMAGE_REQUIRED_LABEL,
  STORE_IMAGE_SIZE_LABEL,
  formatPx,
  imageIssueLines,
  imageStatusLabels,
  imageStatusTones,
} from "@/lib/erp/catalog/gelato-store-view";
import { listStoreImageCandidates } from "@/lib/erp/pod/store.functions";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";

export function GelatoStoreImagePicker({
  productId,
  templateId,
  templateVariantId,
  value,
  onChange,
  disabled = false,
}: {
  productId: string;
  templateId: string;
  templateVariantId: string;
  value: string;
  onChange: (versionId: string) => void;
  disabled?: boolean;
}) {
  const groupId = useId();
  const query = useQuery({
    queryKey: [QueryKey.PodStoreImages, productId, templateId, templateVariantId],
    queryFn: () => listStoreImageCandidates({ data: { productId, templateId, templateVariantId } }),
    refetchOnWindowFocus: false,
    retry: false,
  });

  const candidates = query.data?.ok ? query.data.candidates : null;

  useEffect(() => {
    if (!candidates || value === "") return;
    const current = candidates.find((item) => item.versionId === value);
    if (!current || !current.selectable) onChange("");
  }, [candidates, value, onChange]);

  if (query.isPending) {
    return (
      <div className="space-y-2" aria-busy="true" aria-live="polite">
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <p role="alert" className="text-xs text-destructive">
        {STORE_IMAGE_LOAD_FAILED}
      </p>
    );
  }
  if (!query.data.ok) {
    return (
      <p role="alert" className="text-xs text-destructive">
        {query.data.message}
      </p>
    );
  }
  if (query.data.candidates.length === 0) return <InlineNote>{STORE_IMAGE_EMPTY_NOTE}</InlineNote>;

  return (
    <RadioGroup
      aria-label={STORE_IMAGE_GROUP_LABEL}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      className="grid-cols-1 gap-2 md:grid-cols-2"
    >
      {query.data.candidates.map((item, index) => {
        const itemId = `${groupId}-${item.versionId}`;
        const reasons = imageIssueLines(item.evaluation.issues, item.evaluation.dpi);
        const required = item.evaluation.required;
        return (
          <div
            key={item.versionId}
            className={cn(
              "flex gap-3 rounded-xl border border-border p-3",
              value === item.versionId ? "border-primary bg-muted" : "",
              item.selectable ? "" : "opacity-80",
            )}
          >
            <RadioGroupItem
              id={itemId}
              value={item.versionId}
              disabled={disabled || !item.selectable}
              className="mt-1 shrink-0"
            />
            <Label htmlFor={itemId} className="flex min-w-0 flex-1 gap-3 font-normal">
              {item.thumbUrl ? (
                <img
                  src={item.thumbUrl}
                  alt={`${STORE_IMAGE_ALT_PREFIX} ${index + 1}`}
                  loading="lazy"
                  className="size-16 shrink-0 rounded-md border border-border object-cover"
                />
              ) : (
                <span className="flex size-16 shrink-0 items-center justify-center rounded-md border border-dashed border-border p-1 text-center text-xs text-muted-foreground">
                  {STORE_IMAGE_NO_THUMB}
                </span>
              )}
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex flex-wrap items-center gap-2">
                  <ToneBadge tone={imageStatusTones[item.evaluation.status]}>
                    {imageStatusLabels[item.evaluation.status]}
                  </ToneBadge>
                </span>
                <span className="block text-xs text-muted-foreground">
                  {STORE_IMAGE_SIZE_LABEL}: {formatPx(item.widthPx, item.heightPx)}
                </span>
                {required ? (
                  <span className="block text-xs text-muted-foreground">
                    {STORE_IMAGE_REQUIRED_LABEL}: {formatPx(required.width, required.height)}
                  </span>
                ) : null}
                {reasons.map((reason) => (
                  <span
                    key={reason}
                    className={cn(
                      "block text-xs",
                      item.selectable ? "text-muted-foreground" : "text-destructive",
                    )}
                  >
                    {reason}
                  </span>
                ))}
              </span>
            </Label>
          </div>
        );
      })}
    </RadioGroup>
  );
}
