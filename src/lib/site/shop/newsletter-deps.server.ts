import { newsletterUnsubscribeSecretOf } from "@/lib/shared/email/newsletter-unsubscribe-token";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import { byteaOf, newCartToken, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import type { NewsletterDeps } from "@/lib/site/shop/newsletter";
import { allowed } from "@/lib/site/shop/rate-limit";

const UNSUBSCRIBE_SECRET_ENV = "IP_HASH_SECRET";

export const buildNewsletterDeps = (): NewsletterDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  hmac: async (value) => (await hashIp(value)) ?? "",
  unsubscribeSecret: () =>
    newsletterUnsubscribeSecretOf(readProcessEnv(UNSUBSCRIBE_SECRET_ENV), import.meta.env.PROD),
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  newToken: newCartToken,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
});
