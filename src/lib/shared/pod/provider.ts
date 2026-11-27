import type { PodProduct, PodQuote, PodQuoteInput } from "@/lib/shared/pod/types";

export interface PodProvider {
  readonly provider: "gelato";
  getProduct(productUid: string): Promise<PodProduct>;
  listDestinations?(productUid: string): Promise<string[]>;
  quote(input: PodQuoteInput): Promise<PodQuote[]>;
}
