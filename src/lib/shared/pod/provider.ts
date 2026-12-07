import type {
  PodCreateOrderResult,
  PodOrder,
  PodOrderInput,
  PodProduct,
  PodProductAvailability,
  PodProductSearchInput,
  PodQuote,
  PodQuoteInput,
  PodReferenceLookup,
} from "@/lib/shared/pod/types";

export interface PodProvider {
  readonly provider: "gelato";
  getProduct(productUid: string): Promise<PodProduct>;
  getRegionAvailability?(productUids: string[]): Promise<PodProductAvailability[]>;
  searchProducts?(input: PodProductSearchInput): Promise<PodProduct[]>;
  listDestinations?(productUid: string): Promise<string[]>;
  quote(input: PodQuoteInput): Promise<PodQuote[]>;
  validateOrderInput?(input: PodOrderInput): void;
  createOrder(input: PodOrderInput): Promise<PodCreateOrderResult>;
  getOrder(externalId: string): Promise<PodOrder>;
  findOrderByReference(referenceId: string): Promise<PodReferenceLookup>;
  cancelOrder(externalId: string): Promise<PodOrder>;
}
