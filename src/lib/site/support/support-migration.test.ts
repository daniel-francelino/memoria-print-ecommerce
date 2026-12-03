import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Action } from "@/lib/shared/auth/actions";
import { EmailTemplate } from "@/lib/shared/email/types";
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_ATTACHMENT_MAX_PER_ACCOUNT,
  SUPPORT_HIDDEN_CHARACTER_CLASS,
  SUPPORT_ATTACHMENT_MAX_PER_TICKET,
  SUPPORT_BODY_MAX,
  SUPPORT_MAX_CUSTOMER_MESSAGES,
  SUPPORT_MAX_OPEN_TICKETS,
  SUPPORT_NOTE_MAX,
  SUPPORT_REOPEN_WINDOW_DAYS,
  SUPPORT_SUBJECT_MAX,
  SupportCategory,
  SupportRequestKind,
  SupportStatus,
} from "./support-types";

const MIGRATION = "supabase/migrations/20270202001700_support_tickets.sql";
const sql = readFileSync(MIGRATION, "utf8").replace(/^--.*$/gm, "");

const functionBody = (name: string) => {
  const start = sql.indexOf(`create function public.${name}(`);
  expect(start).toBeGreaterThan(-1);
  const end = sql.indexOf("end $$;", start);
  return sql.slice(start, end);
};

const CUSTOMER_FUNCTIONS = [
  "customer_support_create",
  "customer_support_list",
  "customer_support_get",
  "customer_support_reply",
  "customer_support_close",
  "customer_support_attachment_get",
];

const TABLES = [
  "support_tickets",
  "support_messages",
  "support_ticket_notes",
  "support_ticket_events",
  "support_ticket_attachments",
  "support_attachment_purge",
];

describe("support tickets migration", () => {
  it.each(TABLES)("%s has RLS on, no policy and no grants", (table) => {
    expect(sql).toContain(`alter table public.${table} enable row level security;`);
    expect(sql).toContain(
      `revoke all on table public.${table} from public, anon, authenticated, service_role;`,
    );
    expect(sql).not.toMatch(new RegExp(`grant [^;]*on table public\\.${table}`, "i"));
  });

  it("creates no policy", () => {
    expect(sql).not.toMatch(/create policy/i);
  });

  it.each(CUSTOMER_FUNCTIONS)("%s resolves the account from the token hash", (name) => {
    const body = functionBody(name);
    expect(body).toContain("security definer set search_path = public, pg_temp");
    expect(body).not.toMatch(/p_account/);
  });

  it.each(CUSTOMER_FUNCTIONS)(
    "%s is revoked from public roles and granted to service_role only",
    (name) => {
      const revoke = new RegExp(
        `revoke all on function public\\.${name}\\([^)]*\\) from public, anon, authenticated;`,
      );
      const grant = new RegExp(
        `grant execute on function public\\.${name}\\([^)]*\\) to service_role;`,
      );
      expect(sql).toMatch(revoke);
      expect(sql).toMatch(grant);
      expect(sql).not.toMatch(
        new RegExp(
          `grant execute on function public\\.${name}\\([^)]*\\) to [^;]*(anon|authenticated|public)`,
        ),
      );
    },
  );

  it("registers every customer function and purge function in ServiceRpc", () => {
    const serviceSource = readFileSync("src/lib/shared/supabase/service.server.ts", "utf8");
    for (const name of [
      ...CUSTOMER_FUNCTIONS,
      "support_attachments_purge_list",
      "support_attachments_purge_done",
      "support_attachments_purge_failed",
    ]) {
      expect(serviceSource).toContain(`"${name}"`);
      expect(sql).toMatch(new RegExp(`create function public\\.${name}\\(`));
    }
  });

  it("never reads notes, assignee, staff user or secrets in a customer function", () => {
    for (const name of CUSTOMER_FUNCTIONS) {
      const body = functionBody(name);
      expect(body).not.toMatch(/support_ticket_notes/);
      expect(body).not.toMatch(/assignee/);
      expect(body).not.toMatch(/author_user_id/);
      expect(body).not.toMatch(/to_jsonb|row_to_json/i);
    }
    expect(functionBody("customer_support_get")).not.toMatch(/storage_path/);
    expect(functionBody("customer_support_list")).not.toMatch(/storage_path/);
  });

  it("scopes every ticket lookup to the session account", () => {
    for (const name of [
      "customer_support_get",
      "customer_support_reply",
      "customer_support_close",
      "customer_support_attachment_get",
    ]) {
      expect(functionBody(name)).toMatch(/account_id = v_account/);
    }
    expect(functionBody("customer_support_list")).toMatch(/t\.account_id = v_account/);
  });

  it("validates the order number as customer_order_get does", () => {
    const body = functionBody("customer_support_create");
    expect(body).toContain("public.shop_checkouts c");
    expect(body).toContain("lower(c.customer_email) = v_email");
    expect(body).toContain("'not_found'");
  });

  it("enforces the caps in SQL", () => {
    expect(sql).toContain(`>= ${SUPPORT_MAX_OPEN_TICKETS} then`);
    expect(functionBody("customer_support_create")).toContain("status <> 'closed') >= 5");
    expect(functionBody("customer_support_reply")).toContain(
      `author_kind = 'customer') >= ${SUPPORT_MAX_CUSTOMER_MESSAGES}`,
    );
    expect(functionBody("customer_support_reply")).toContain(
      `+ v_count > ${SUPPORT_ATTACHMENT_MAX_PER_TICKET}`,
    );
    expect(functionBody("customer_support_reply")).toContain(
      `interval '${SUPPORT_REOPEN_WINDOW_DAYS} days'`,
    );
    expect(sql).toContain(`position between 1 and ${SUPPORT_ATTACHMENT_MAX_COUNT}`);
    expect(sql).toContain(`size_bytes between 1 and ${SUPPORT_ATTACHMENT_MAX_BYTES}`);
    expect(sql).toContain(`char_length(subject) between 3 and ${SUPPORT_SUBJECT_MAX}`);
    expect(sql).toContain(`char_length(body) between 1 and ${SUPPORT_BODY_MAX}`);
    expect(sql).toContain(`char_length(body) between 1 and ${SUPPORT_NOTE_MAX}`);
    expect(sql).toContain("jsonb_array_length(p_items) > 3");
  });

  it("keeps the enum lists in step with the TypeScript constants", () => {
    const list = (values: string[]) => values.map((value) => `'${value}'`).join(", ");
    expect(sql).toContain(`category in (${list(Object.values(SupportCategory))})`);
    expect(sql).toContain(`request_kind in (${list(Object.values(SupportRequestKind))})`);
    expect(sql).toContain(`status in (${list(Object.values(SupportStatus))})`);
    expect(sql).toContain("mime in ('image/jpeg', 'image/png', 'image/webp')");
  });

  it("inserts the three permissions and gives them to no role", () => {
    for (const key of [Action.Support.View, Action.Support.Reply, Action.Support.Close]) {
      expect(sql).toContain(`('${key}', 'support'`);
    }
    expect(sql).not.toMatch(/role_actions|role_permissions|insert into public\.roles/i);
  });

  it("enqueues only recipient, locale and ticket number", () => {
    for (const [name, template] of [
      ["support_notify_received", EmailTemplate.SupportReceived],
      ["support_notify_reply", EmailTemplate.SupportReply],
    ]) {
      const body = functionBody(name as string);
      expect(body).toContain(`'template', '${template}'`);
      expect(body).toContain("'ticketNumber'");
      expect(body).not.toMatch(/subject|\bbody\b/);
    }
    expect(sql).toMatch(
      /revoke all on function public\.support_notify_reply\(uuid\) from public, anon, authenticated, service_role;/,
    );
    expect(sql).toMatch(
      /revoke all on function public\.support_notify_received\(uuid\) from public, anon, authenticated, service_role;/,
    );
  });

  it("redacts, detaches and queues files on account erasure without replacing the erase function", () => {
    expect(sql).not.toMatch(/function public\.customer_account_erase/);
    const body = functionBody("support_account_erasure");
    const begin = body.indexOf("begin");
    expect(body.slice(begin + 5).trimStart()).toMatch(
      /^perform 1 from public\.support_tickets where account_id = old\.id for update;/,
    );
    expect(body).toContain("update public.support_messages");
    expect(body).toContain("update public.support_ticket_notes");
    expect(body).toContain("insert into public.support_attachment_purge");
    expect(body).toContain("delete from public.support_ticket_attachments");
    expect(body).toContain("account_id = null");
    expect(body).toContain("subject = 'redacted'");
    expect(body).toContain("'support_received', 'support_reply'");
    expect(sql).toMatch(
      /create trigger customer_accounts_support_erasure\s+before delete on public\.customer_accounts/,
    );
  });

  it("caps live attachments per account under the account lock", () => {
    for (const name of ["customer_support_create", "customer_support_reply"]) {
      const body = functionBody(name);
      expect(body).toContain(`> ${SUPPORT_ATTACHMENT_MAX_PER_ACCOUNT} then`);
      expect(body).toContain("x.account_id = v_account");
    }
    expect(functionBody("customer_support_create").indexOf("for update")).toBeLessThan(
      functionBody("customer_support_create").indexOf(`> ${SUPPORT_ATTACHMENT_MAX_PER_ACCOUNT}`),
    );
  });

  it("rejects hidden characters in subjects and file names with the TypeScript class", () => {
    const pattern = `!~ '[${SUPPORT_HIDDEN_CHARACTER_CLASS}]'`;
    expect(sql).toContain(`subject !~ '[${SUPPORT_HIDDEN_CHARACTER_CLASS}]'`);
    expect(sql).toContain(`original_name ${pattern}`);
    expect(functionBody("support_attachments_valid")).toContain(
      `~ '[${SUPPORT_HIDDEN_CHARACTER_CLASS}]'`,
    );
    expect(functionBody("customer_support_create")).toContain(
      `v_subject ~ '[${SUPPORT_HIDDEN_CHARACTER_CLASS}]'`,
    );
  });

  it("answers invalid for an impossible cursor date", () => {
    const body = functionBody("customer_support_list");
    expect(body).toContain("when datetime_field_overflow or invalid_datetime_format then");
  });

  it("orders the purge queue by attempts and records failed paths", () => {
    expect(sql).toContain("attempts     int not null default 0");
    expect(functionBody("support_attachments_purge_list")).toContain("order by attempts, id");
    expect(functionBody("support_attachments_purge_failed")).toContain("attempts = attempts + 1");
  });

  it("keeps the ticket skeleton when the account goes away", () => {
    expect(sql).toContain(
      "account_id       uuid references public.customer_accounts (id) on delete set null",
    );
  });
});
