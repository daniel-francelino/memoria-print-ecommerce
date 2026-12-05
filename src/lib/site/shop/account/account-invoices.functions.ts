import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runGetAccountInvoiceUrl,
  runListAccountInvoices,
  type AccountInvoicesDeps,
} from "@/lib/site/shop/account/account-invoices";
import {
  ACCOUNT_INVOICE_DOWNLOAD_NAME,
  getAccountInvoiceUrlSchema,
  listAccountInvoicesSchema,
  type AccountInvoiceUrlOutcome,
  type AccountInvoicesOutcome,
} from "@/lib/site/shop/account/account-invoices-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import { signSupportUrl } from "@/lib/site/shop/support/support-storage";

const LOG_TAG = "account_invoices";

const buildDeps = (): AccountInvoicesDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  fail: (reason) => logError(LOG_TAG, reason),
  signUrl: (path, seconds) => signSupportUrl(path, seconds, ACCOUNT_INVOICE_DOWNLOAD_NAME),
});

const ipHashOf = async (): Promise<string | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  return ip ? hashIp(ip) : null;
};

export const listAccountInvoices = createServerFn({ method: "POST" })
  .validator(listAccountInvoicesSchema)
  .handler(async ({ data }): Promise<AccountInvoicesOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false };
    return runListAccountInvoices(buildDeps(), ipHash, readAccountToken(), data);
  });

export const getAccountInvoiceUrl = createServerFn({ method: "POST" })
  .validator(getAccountInvoiceUrlSchema)
  .handler(async ({ data }): Promise<AccountInvoiceUrlOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false };
    return runGetAccountInvoiceUrl(buildDeps(), ipHash, readAccountToken(), data);
  });
