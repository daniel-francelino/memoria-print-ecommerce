import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_INVOICE_URL_SECONDS,
  AccountInvoiceDocumentStatus,
  AccountInvoicesFailure,
  AccountInvoicesStatus,
  accountInvoiceDocumentAnswerSchema,
  accountInvoicesAnswerSchema,
  type AccountInvoiceUrlOutcome,
  type AccountInvoicesOutcome,
  type GetAccountInvoiceUrl,
  type ListAccountInvoices,
} from "@/lib/site/shop/account/account-invoices-types";

const HOUR = "1 hour";
const SCOPE_LIST = "acct-inv";
const SCOPE_URL = "acct-inv-url";
const LIST_PER_IP = 240;
const URL_PER_IP = 60;

export type AccountInvoicesDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  tokenHash: (token: string) => Promise<string>;
  fail: (reason: string) => void;
  signUrl: (path: string, seconds: number) => Promise<string | null>;
};

const listFailure = (): AccountInvoicesOutcome => ({ ok: false });
const urlFailure = (): AccountInvoiceUrlOutcome => ({ ok: false });

const withinLimit = async (
  deps: AccountInvoicesDeps,
  scope: string,
  ipHash: string,
  limit: number,
) => {
  if (await deps.allowed(`${scope}:ip:${ipHash}`, limit, HOUR)) return true;
  deps.fail(AccountInvoicesFailure.RateLimited);
  return false;
};

export const runListAccountInvoices = async (
  deps: AccountInvoicesDeps,
  ipHash: string,
  token: string | null,
  input: ListAccountInvoices,
): Promise<AccountInvoicesOutcome> => {
  if (!token) return listFailure();
  if (!(await withinLimit(deps, SCOPE_LIST, ipHash, LIST_PER_IP))) return listFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerInvoicesList, {
      p_token_hash: await deps.tokenHash(token),
      p_number: input.number,
    });
    const parsed = accountInvoicesAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountInvoicesStatus.Ok) return listFailure();
    return { ok: true, items: parsed.data.items };
  } catch {
    deps.fail(AccountInvoicesFailure.ListFailed);
    return listFailure();
  }
};

export const runGetAccountInvoiceUrl = async (
  deps: AccountInvoicesDeps,
  ipHash: string,
  token: string | null,
  input: GetAccountInvoiceUrl,
): Promise<AccountInvoiceUrlOutcome> => {
  if (!token) return urlFailure();
  if (!(await withinLimit(deps, SCOPE_URL, ipHash, URL_PER_IP))) return urlFailure();
  let path: string;
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerInvoiceDocument, {
      p_token_hash: await deps.tokenHash(token),
      p_number: input.number,
      p_document: input.document,
    });
    const parsed = accountInvoiceDocumentAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountInvoiceDocumentStatus.Ok) {
      return urlFailure();
    }
    path = parsed.data.path;
  } catch {
    deps.fail(AccountInvoicesFailure.DocumentFailed);
    return urlFailure();
  }
  try {
    const url = await deps.signUrl(path, ACCOUNT_INVOICE_URL_SECONDS);
    if (!url) {
      deps.fail(AccountInvoicesFailure.SignFailed);
      return urlFailure();
    }
    return { ok: true, url };
  } catch {
    deps.fail(AccountInvoicesFailure.SignFailed);
    return urlFailure();
  }
};
