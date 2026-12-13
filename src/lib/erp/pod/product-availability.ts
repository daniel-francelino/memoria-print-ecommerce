import type { ValueOf } from "@/lib/shared/enums";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodStockStatus, type PodRegionStock } from "@/lib/shared/pod/types";
import { classifyInspectError, podInspectMessages, readSnapshot } from "./product-inspect";

export const PodAvailabilityState = {
  NotApplicable: "not_applicable",
  Unknown: "unknown",
  Known: "known",
} as const;
export type PodAvailabilityState = ValueOf<typeof PodAvailabilityState>;

export const podAvailabilityMessages = {
  noLink: "Sem vínculo com o fornecedor: não há disponibilidade para consultar.",
  notChecked:
    "O estoque ainda não foi consultado para este produto. Consulte o produto no vínculo para saber se ele tem estoque limitado.",
  nonStockable: "Produto sem estoque limitado no fornecedor: não há informação de estoque.",
  unknown: "Disponibilidade desconhecida. Isso não significa que há estoque.",
  notConfigured: "A conexão com o fornecedor de impressão não está configurada.",
} as const;

export type PodAvailabilityView = {
  state: PodAvailabilityState;
  message: string | null;
  regions: PodRegionStock[];
};

const unknownView = (message: string): PodAvailabilityView => ({
  state: PodAvailabilityState.Unknown,
  message: `${message} ${podAvailabilityMessages.unknown}`,
  regions: [],
});

const notApplicable = (message: string): PodAvailabilityView => ({
  state: PodAvailabilityState.NotApplicable,
  message,
  regions: [],
});

export async function checkProductAvailability(input: {
  provider: PodProvider | null;
  link: { productUid: string; spec: unknown } | null;
}): Promise<PodAvailabilityView> {
  if (!input.link) return notApplicable(podAvailabilityMessages.noLink);
  const snapshot = readSnapshot(input.link.spec);
  if (!snapshot || snapshot.isStockable === null) {
    return notApplicable(podAvailabilityMessages.notChecked);
  }
  if (!snapshot.isStockable) return notApplicable(podAvailabilityMessages.nonStockable);
  const provider = input.provider;
  if (!provider?.getRegionAvailability) {
    return unknownView(podAvailabilityMessages.notConfigured);
  }
  try {
    const products = await provider.getRegionAvailability([input.link.productUid]);
    const entry = products.find((item) => item.productUid === input.link?.productUid);
    const regions = entry?.regions ?? [];
    const known = regions.some((item) => item.status !== PodStockStatus.Unknown);
    if (!known) return unknownView("");
    return { state: PodAvailabilityState.Known, message: null, regions };
  } catch (error) {
    return unknownView(podInspectMessages[classifyInspectError(error)]);
  }
}
