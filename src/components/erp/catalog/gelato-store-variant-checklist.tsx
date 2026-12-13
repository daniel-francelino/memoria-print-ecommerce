import { useQuery } from "@tanstack/react-query";
import { InlineNote, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import {
  STORE_MANUAL_STEPS_TITLE,
  STORE_VARIANTS_NOTE,
  STORE_VARIANTS_TITLE,
  STORE_VARIANT_CONNECTION_LABEL,
  STORE_VARIANT_LINKED,
  STORE_VARIANT_LINK_LABEL,
  STORE_VARIANT_NOT_LINKED,
  STORE_VARIANT_READINESS_DENIED,
  STORE_VARIANT_READINESS_LOADING,
  STORE_VARIANT_READINESS_UNAVAILABLE,
  STORE_VARIANT_READY,
  STORE_VARIANT_UNKNOWN_LABEL,
  connectionLabel,
  manualStepsFor,
  readinessGapLines,
  readinessGapUnion,
} from "@/lib/erp/catalog/gelato-store-view";
import type { Variant } from "@/lib/erp/catalog/types";
import { getVariantPodReadiness } from "@/lib/erp/pod/links.functions";
import { PodStoreVariantConnection } from "@/lib/erp/pod/store/types";
import type { StoreVariantView } from "@/lib/erp/pod/store-view-types";
import { QueryKey } from "@/lib/shared/query-keys";

function connectionTone(value: string) {
  if (value === PodStoreVariantConnection.Connected) return "success";
  if (value === PodStoreVariantConnection.NotConnected) return "warning";
  return "neutral";
}

function ReadinessLines({ variantId, enabled }: { variantId: string; enabled: boolean }) {
  const query = useQuery({
    queryKey: [QueryKey.PodStoreReadiness, variantId],
    queryFn: () => getVariantPodReadiness({ data: { variantId } }),
    enabled,
  });
  if (!enabled) return <InlineNote>{STORE_VARIANT_READINESS_DENIED}</InlineNote>;
  if (query.isPending) return <InlineNote>{STORE_VARIANT_READINESS_LOADING}</InlineNote>;
  if (query.isError || !query.data?.ok) {
    return <InlineNote>{STORE_VARIANT_READINESS_UNAVAILABLE}</InlineNote>;
  }
  const gaps = readinessGapUnion(query.data.countries);
  if (gaps.length === 0) return <InlineNote>{STORE_VARIANT_READY}</InlineNote>;
  const steps = manualStepsFor(gaps);
  return (
    <div className="space-y-1">
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        {readinessGapLines(gaps).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {steps.length > 0 ? (
        <p className="text-xs text-foreground">
          {STORE_MANUAL_STEPS_TITLE}: {steps.join(", ")}.
        </p>
      ) : null}
    </div>
  );
}

export function GelatoStoreVariantChecklist({
  storeVariants,
  variants,
  readinessAllowed,
}: {
  storeVariants: StoreVariantView[];
  variants: Variant[];
  readinessAllowed: boolean;
}) {
  const labelOf = (variantId: string) => {
    const found = variants.find((item) => item.id === variantId);
    return found ? `${found.sku} ${found.label}`.trim() : STORE_VARIANT_UNKNOWN_LABEL;
  };
  return (
    <section className="space-y-2" aria-label={STORE_VARIANTS_TITLE}>
      <h3 className="text-sm font-medium text-foreground">{STORE_VARIANTS_TITLE}</h3>
      <InlineNote>{STORE_VARIANTS_NOTE}</InlineNote>
      <ul className="space-y-2">
        {storeVariants.map((item) => (
          <li key={item.id} className="space-y-1.5 rounded-xl border border-border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words font-medium text-foreground">
                {labelOf(item.variantId)}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <ToneBadge tone={connectionTone(item.connectionStatus)}>
                  {STORE_VARIANT_CONNECTION_LABEL}: {connectionLabel(item.connectionStatus)}
                </ToneBadge>
                <ToneBadge tone={item.linkId ? "success" : "neutral"}>
                  {STORE_VARIANT_LINK_LABEL}:{" "}
                  {item.linkId ? STORE_VARIANT_LINKED : STORE_VARIANT_NOT_LINKED}
                </ToneBadge>
              </div>
            </div>
            <ReadinessLines variantId={item.variantId} enabled={readinessAllowed} />
          </li>
        ))}
      </ul>
    </section>
  );
}
