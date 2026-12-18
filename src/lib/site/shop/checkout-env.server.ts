import { getRequestUrl } from "@tanstack/react-start/server";
import {
  inspectStripeEnv,
  resolveExpectedLivemode,
} from "@/lib/shared/payments/stripe/environment";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { readProcessEnv } from "@/lib/shared/supabase/service.server";
import { CheckoutDiagnostic } from "@/lib/site/shop/checkout";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;

export const buildGateway = () => {
  try {
    return createStripeGateway({ secretKey: resolveExpectedLivemode(readProcessEnv).secretKey });
  } catch {
    return null;
  }
};

export const configDiagnostic = (gatewayReady: boolean): string => {
  if (gatewayReady) return CheckoutDiagnostic.SiteUrl;
  const inspected = inspectStripeEnv(readProcessEnv);
  return `${CheckoutDiagnostic.GatewayConfig}:${"issue" in inspected ? inspected.issue : "init_failed"}`;
};

export const siteOrigin = (): string | null => {
  const configured = readProcessEnv(SITE_URL_ENV);
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      return null;
    }
  }
  return IS_PROD ? null : getRequestUrl().origin;
};
