import type { ValueOf } from "@/lib/shared/enums";
import type { Database, Json } from "@/lib/shared/supabase/database.types";

type PublicSchema = Database["public"];

export type PodProviderRow = PublicSchema["Tables"]["pod_providers"]["Row"];
export type PodVariantLinkRow = PublicSchema["Tables"]["pod_variant_links"]["Row"];
export type PodVariantDestinationRow = PublicSchema["Tables"]["pod_variant_destinations"]["Row"];
export type PodCostQuoteRow = PublicSchema["Tables"]["pod_cost_quotes"]["Row"];
export type PodCurrentQuoteRow = PublicSchema["Views"]["pod_cost_quotes_current"]["Row"];

export const PodEnvironment = {
  Sandbox: "sandbox",
  Production: "production",
} as const;
export type PodEnvironment = ValueOf<typeof PodEnvironment>;

export const podEnvironmentLabels: Record<PodEnvironment, string> = {
  [PodEnvironment.Sandbox]: "Teste (sandbox)",
  [PodEnvironment.Production]: "Produção",
};

export const PodLinkStatus = {
  Draft: "draft",
  Verified: "verified",
  Retired: "retired",
} as const;
export type PodLinkStatus = ValueOf<typeof PodLinkStatus>;

export const podLinkStatusLabels: Record<PodLinkStatus, string> = {
  [PodLinkStatus.Draft]: "Rascunho",
  [PodLinkStatus.Verified]: "Verificado",
  [PodLinkStatus.Retired]: "Retirado",
};

export const PodDestinationStatus = {
  Unverified: "unverified",
  Verified: "verified",
  Unavailable: "unavailable",
} as const;
export type PodDestinationStatus = ValueOf<typeof PodDestinationStatus>;

export const podDestinationStatusLabels: Record<PodDestinationStatus, string> = {
  [PodDestinationStatus.Unverified]: "Não verificado",
  [PodDestinationStatus.Verified]: "Verificado",
  [PodDestinationStatus.Unavailable]: "Indisponível",
};

export const POD_COST_PENDING_LABEL = "Por apurar";

export const POD_PRODUCT_UID_MAX = 200;
export const POD_EVIDENCE_MAX = 2000;
export const POD_REGION_MAX = 80;
export const POD_SHIPMENT_METHOD_MAX = 120;
export const POD_QUOTE_REF_MAX = 200;
export const POD_QUOTE_MAX_COUNTRIES = 15;
export const POD_QUOTE_FRESH_MINUTES = 5;

export type PodDestinationView = {
  country: string;
  status: PodDestinationStatus;
  fulfillmentCountry: string | null;
  evidence: string | null;
  verifiedAt: string | null;
  version: number;
};

export type PodLinkView = {
  id: string;
  variantId: string;
  provider: string;
  productUid: string;
  spec: Json;
  status: PodLinkStatus;
  verifiedAt: string | null;
  version: number;
  destinations: PodDestinationView[];
};

export type PodProviderView = {
  code: string;
  name: string;
  active: boolean;
  environment: PodEnvironment;
};

export type PodQuoteView = {
  id: number;
  provider: string;
  productUid: string;
  country: string;
  region: string | null;
  currency: string;
  productCents: number | null;
  shippingCents: number | null;
  shipmentMethod: string | null;
  etaMinDays: number | null;
  etaMaxDays: number | null;
  quoteRef: string | null;
  quotedAt: string;
  validUntil: string | null;
};
