import { createServerFn } from "@tanstack/react-start";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { buildNewsletterDeps } from "@/lib/site/shop/newsletter-deps.server";
import {
  runGetAccountNewsletter,
  runNewsletterConfirm,
  runNewsletterJoin,
  runNewsletterUnsubscribe,
  runSetAccountNewsletter,
} from "@/lib/site/shop/newsletter";
import {
  NewsletterAccountSetStatus,
  NewsletterAccountState,
  NewsletterConfirmStatus,
  NewsletterJoinStatus,
  NewsletterUnsubscribeStatus,
  joinNewsletterSchema,
  newsletterTokenSchema,
  newsletterUnsubscribeTokenSchema,
  setAccountNewsletterSchema,
  type ConfirmNewsletterOutput,
  type GetAccountNewsletterOutput,
  type JoinNewsletterOutput,
  type SetAccountNewsletterOutput,
  type UnsubscribeNewsletterOutput,
} from "@/lib/site/newsletter/newsletter-types";
import { clientIp, isSameOrigin } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";

const ipHashOf = async (): Promise<string | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  return ip ? hashIp(ip) : null;
};

export const joinNewsletter = createServerFn({ method: "POST" })
  .validator(joinNewsletterSchema)
  .handler(async ({ data }): Promise<JoinNewsletterOutput> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { status: NewsletterJoinStatus.Invalid };
    return runNewsletterJoin(buildNewsletterDeps(), { ipHash }, data);
  });

export const confirmNewsletter = createServerFn({ method: "POST" })
  .validator(newsletterTokenSchema)
  .handler(async ({ data }): Promise<ConfirmNewsletterOutput> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { status: NewsletterConfirmStatus.Invalid };
    return runNewsletterConfirm(buildNewsletterDeps(), { ipHash }, data.token);
  });

export const unsubscribeNewsletter = createServerFn({ method: "POST" })
  .validator(newsletterUnsubscribeTokenSchema)
  .handler(async ({ data }): Promise<UnsubscribeNewsletterOutput> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { status: NewsletterUnsubscribeStatus.Invalid };
    return runNewsletterUnsubscribe(buildNewsletterDeps(), { ipHash }, data.token);
  });

export const getAccountNewsletter = createServerFn({ method: "POST" }).handler(
  async (): Promise<GetAccountNewsletterOutput> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { status: NewsletterAccountState.SignedOut };
    return runGetAccountNewsletter(buildNewsletterDeps(), ipHash, readAccountToken());
  },
);

export const setAccountNewsletter = createServerFn({ method: "POST" })
  .validator(setAccountNewsletterSchema)
  .handler(async ({ data }): Promise<SetAccountNewsletterOutput> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { status: NewsletterAccountSetStatus.Invalid };
    return runSetAccountNewsletter(buildNewsletterDeps(), ipHash, readAccountToken(), data);
  });
