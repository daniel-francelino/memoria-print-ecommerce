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
  PodStoreCreateInput,
  PodStoreCreateResult,
  PodStoreDeleteResult,
  PodStoreLookup,
  PodStoreProduct,
  PodStorePublishOptions,
  PodStoreUpdateInput,
  PodTemplate,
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
  getTemplate?(templateId: string): Promise<PodTemplate>;
  createStoreProductFromTemplate?(input: PodStoreCreateInput): Promise<PodStoreCreateResult>;
  getStoreProduct?(productId: string): Promise<PodStoreProduct>;
  findStoreProductByTag?(tag: string): Promise<PodStoreLookup>;
  updateStoreProduct?(productId: string, patch: PodStoreUpdateInput): Promise<PodStoreProduct>;
  publishStoreProduct?(
    productId: string,
    options: PodStorePublishOptions,
  ): Promise<PodStoreProduct>;
  disconnectStoreProduct?(productId: string): Promise<PodStoreProduct>;
  deleteStoreProduct?(productId: string): Promise<PodStoreDeleteResult>;
}
