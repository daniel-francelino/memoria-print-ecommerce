import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import {
  denied,
  fail,
  parseOutput,
  type Failure,
  type Page,
  type Result,
  rangeOf,
} from "@/lib/shared/server-utils";
import { buildNewsletterCsv } from "./newsletter-admin-csv";
import { maskNewsletterEmail } from "./newsletter-admin-mask";
import { collectExportPages } from "./newsletter-admin-paging";
import {
  newsletterAdminExportSchema,
  newsletterAdminFiltersSchema,
  newsletterCountsOutputSchema,
  newsletterExportOutputSchema,
  newsletterRowsOutputSchema,
  type NewsletterCountRow,
  type NewsletterExportRow,
  type NewsletterSubscriberRow,
} from "./newsletter-admin-types";

const HAS_ACTION_RPC = "has_action";
const LIST_ERROR = "Não foi possível carregar os contatos.";
const COUNT_ERROR = "Não foi possível contar os contatos.";
const EXPORT_ERROR = "Não foi possível exportar os contatos.";

type AdminRpc = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

const callRpc = (caller: Caller, name: string, args: Record<string, unknown>) =>
  (caller.supabase as { rpc: AdminRpc }).rpc(name, args);

const listPage = async (
  caller: Caller,
  filters: { status?: string | undefined; locale?: string | undefined },
  limit: number,
  offset: number,
  fallback: string,
) => {
  const { data, error } = await callRpc(caller, "newsletter_admin_list", {
    p_status: filters.status ?? null,
    p_locale: filters.locale ?? null,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) return fail(error, fallback);
  return parseOutput(newsletterRowsOutputSchema, data ?? [], fallback);
};

const toRow = (
  row: {
    email: string;
    status: NewsletterSubscriberRow["status"];
    locale: NewsletterSubscriberRow["locale"];
    source: string;
    created_at: string;
  },
  mask = false,
): NewsletterSubscriberRow => ({
  email: mask ? maskNewsletterEmail(row.email) : row.email,
  status: row.status,
  locale: row.locale,
  source: row.source,
  createdAt: row.created_at,
});

export const listNewsletterSubscribers = createServerFn({ method: "GET" })
  .validator(newsletterAdminFiltersSchema)
  .handler(async ({ data }): Promise<Result<Page<NewsletterSubscriberRow>>> => {
    const caller = await requireActionServer(Action.Newsletter.View);
    if (!caller) return denied;
    const [offset] = rangeOf(data.page, data.pageSize);
    const { data: exportAllowed } = await callRpc(caller, HAS_ACTION_RPC, {
      p_action: Action.Newsletter.Export,
    });
    const mask = exportAllowed !== true;
    const parsed = await listPage(caller, data, data.pageSize, offset, LIST_ERROR);
    if (!parsed.ok) return parsed;
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: parsed.value[0]?.total ?? 0,
      rows: parsed.value.map((row) => toRow(row, mask)),
    };
  });

export const countNewsletterSubscribers = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ rows: NewsletterCountRow[] }>> => {
    const caller = await requireActionServer(Action.Newsletter.View);
    if (!caller) return denied;
    const { data, error } = await callRpc(caller, "newsletter_admin_counts", {});
    if (error) return fail(error, COUNT_ERROR);
    const parsed = parseOutput(newsletterCountsOutputSchema, data ?? [], COUNT_ERROR);
    if (!parsed.ok) return parsed;
    return { ok: true, rows: parsed.value };
  },
);

export const exportNewsletterSubscribers = createServerFn({ method: "POST" })
  .validator(newsletterAdminExportSchema)
  .handler(async ({ data }): Promise<Result<{ csv: string; rows: number }>> => {
    const caller = await requireActionServer(Action.Newsletter.Export);
    if (!caller) return denied;
    const failures: Failure[] = [];
    const collected = await collectExportPages(async (limit, offset) => {
      const { data: rows, error } = await callRpc(caller, "newsletter_admin_export", {
        p_status: data.status ?? null,
        p_locale: data.locale ?? null,
        p_limit: limit,
        p_offset: offset,
      });
      if (error) {
        failures.push(fail(error, EXPORT_ERROR));
        return null;
      }
      const parsed = parseOutput(newsletterExportOutputSchema, rows ?? [], EXPORT_ERROR);
      if (!parsed.ok) {
        failures.push(parsed);
        return null;
      }
      return { rows: parsed.value, total: parsed.value[0]?.total ?? 0 };
    });
    if (!collected) return failures[0] ?? fail({ message: EXPORT_ERROR }, EXPORT_ERROR);
    const list: NewsletterExportRow[] = collected.map((row) => ({
      ...toRow(row),
      consentTextVersion: row.consent_text_version,
      consentedAt: row.consented_at,
      confirmedAt: row.confirmed_at,
    }));
    return { ok: true, csv: buildNewsletterCsv(list), rows: list.length };
  });
