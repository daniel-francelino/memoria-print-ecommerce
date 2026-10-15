import { useEffect, useState } from "react";
import type { Supply, Variant } from "@/lib/erp/catalog/types";
import { ActiveStatus } from "@/lib/erp/catalog/types";

export type NewVariantDraft = {
  key: string;
  label: string;
  sku: string;
  optionIds: string[];
  priceCents: number;
  costCents: number | null | undefined;
  supply: Supply;
  leadTimeDays: number | null;
};

let counter = 0;

export function useProductVariants(initial: Variant[]) {
  const [added, setAdded] = useState<NewVariantDraft[]>([]);
  const [statuses, setStatuses] = useState<Record<string, ActiveStatus>>({});
  const [removed, setRemoved] = useState<string[]>([]);

  const signature = initial.map((item) => `${item.id}:${item.status}`).join("|");
  useEffect(() => {
    setAdded([]);
    setStatuses({});
    setRemoved([]);
  }, [signature]);

  const statusOf = (variant: Variant) => statuses[variant.id] ?? variant.status;
  const changedStatus = initial.filter(
    (item) => !removed.includes(item.id) && statusOf(item) !== item.status,
  );

  return {
    added,
    removed,
    changedStatus: changedStatus.map((item) => ({ id: item.id, status: statusOf(item) })),
    statusOf,
    isRemoved: (id: string) => removed.includes(id),
    dirty: added.length > 0 || removed.length > 0 || changedStatus.length > 0,

    savePayload: (productId: string, includeCost: boolean) => ({
      removeIds: removed,
      statuses: changedStatus.map((item) => ({ id: item.id, status: statusOf(item) })),
      added: added.map((item) => ({
        id: null,
        productId,
        sku: item.sku,
        optionIds: item.optionIds,
        priceCents: item.priceCents,
        supply: item.supply,
        leadTimeDays: item.leadTimeDays,
        status: ActiveStatus.Active,
        ...(includeCost ? { costCents: item.costCents ?? null } : {}),
        version: null,
      })),
    }),

    add: (draft: Omit<NewVariantDraft, "key">) =>
      setAdded((current) => [...current, { ...draft, key: `new-${++counter}` }]),
    discardNew: (key: string) => setAdded((current) => current.filter((item) => item.key !== key)),
    toggleStatus: (variant: Variant) =>
      setStatuses((current) => ({
        ...current,
        [variant.id]:
          statusOf(variant) === ActiveStatus.Active ? ActiveStatus.Inactive : ActiveStatus.Active,
      })),
    remove: (id: string) => setRemoved((current) => [...current, id]),
    restore: (id: string) => setRemoved((current) => current.filter((item) => item !== id)),
  };
}

export type ProductVariantsDraft = ReturnType<typeof useProductVariants>;
