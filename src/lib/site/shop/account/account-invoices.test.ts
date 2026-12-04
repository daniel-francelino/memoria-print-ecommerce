import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  runGetAccountInvoiceUrl,
  runListAccountInvoices,
  type AccountInvoicesDeps,
} from "@/lib/site/shop/account/account-invoices";
import {
  ACCOUNT_INVOICE_URL_SECONDS,
  AccountInvoicesFailure,
  getAccountInvoiceUrlSchema,
  listAccountInvoicesSchema,
} from "@/lib/site/shop/account/account-invoices-types";

const IP = "ab".repeat(32);
const DOC = "11111111-1111-4111-8111-111111111111";
const item = { id: DOC, kind: "invoice", series: "A", number: "7", issuedAt: "2027-01-02" };
const note = { ...item, kind: "credit_note", number: "8" };

const makeDeps = (answer: unknown, overrides: Partial<AccountInvoicesDeps> = {}) => {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => answer);
  const deps: AccountInvoicesDeps = {
    rpc,
    allowed: vi.fn(async () => true),
    tokenHash: async (token) => `\\xhash-${token}`,
    fail: vi.fn(),
    signUrl: vi.fn(async () => "https://signed.example/doc"),
    ...overrides,
  };
  return { deps, rpc };
};

describe("runListAccountInvoices", () => {
  const input = { number: "MP-1" };

  it("sends only the hashed token and the order number", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", items: [item, note] });
    expect(await runListAccountInvoices(deps, IP, "tok", input)).toEqual({
      ok: true,
      items: [item, note],
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerInvoicesList, {
      p_token_hash: "\\xhash-tok",
      p_number: "MP-1",
    });
  });

  it("returns an empty list as is (setting off or foreign order)", async () => {
    const { deps } = makeDeps({ status: "ok", items: [] });
    expect(await runListAccountInvoices(deps, IP, "tok", input)).toEqual({ ok: true, items: [] });
  });

  it("fails without a cookie and does not call the database", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", items: [] });
    expect((await runListAccountInvoices(deps, IP, null, input)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails when rate limited", async () => {
    const { deps, rpc } = makeDeps(
      { status: "ok", items: [] },
      { allowed: vi.fn(async () => false) },
    );
    expect((await runListAccountInvoices(deps, IP, "tok", input)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(deps.fail).toHaveBeenCalledWith(AccountInvoicesFailure.RateLimited);
  });

  it("rejects answers carrying extra fields such as a storage path", async () => {
    const { deps } = makeDeps({ status: "ok", items: [{ ...item, path: "orders/x.pdf" }] });
    expect((await runListAccountInvoices(deps, IP, "tok", input)).ok).toBe(false);
  });

  it("fails on no session and on database errors without logging details", async () => {
    expect(
      (await runListAccountInvoices(makeDeps({ status: "none" }).deps, IP, "t", input)).ok,
    ).toBe(false);
    const { deps } = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("boom with a@b.pt");
      }),
    });
    expect((await runListAccountInvoices(deps, IP, "tok", input)).ok).toBe(false);
    expect(deps.fail).toHaveBeenCalledWith(AccountInvoicesFailure.ListFailed);
  });
});

describe("runGetAccountInvoiceUrl", () => {
  const input = { number: "MP-1", document: DOC };

  it("signs the resolved path for 300 seconds and returns only the url", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", path: "orders/secret.pdf" });
    expect(await runGetAccountInvoiceUrl(deps, IP, "tok", input)).toEqual({
      ok: true,
      url: "https://signed.example/doc",
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerInvoiceDocument, {
      p_token_hash: "\\xhash-tok",
      p_number: "MP-1",
      p_document: DOC,
    });
    expect(deps.signUrl).toHaveBeenCalledWith("orders/secret.pdf", 300);
    expect(ACCOUNT_INVOICE_URL_SECONDS).toBe(300);
  });

  it("does not sign when the owner check fails or the answer is not ok", async () => {
    for (const answer of [{ status: "not_found" }, { status: "none" }, { status: "x" }]) {
      const { deps } = makeDeps(answer);
      expect((await runGetAccountInvoiceUrl(deps, IP, "tok", input)).ok).toBe(false);
      expect(deps.signUrl).not.toHaveBeenCalled();
    }
  });

  it("fails closed when storage is unavailable or signing throws", async () => {
    const answer = { status: "ok", path: "orders/secret.pdf" };
    const none = makeDeps(answer, { signUrl: vi.fn(async () => null) });
    expect((await runGetAccountInvoiceUrl(none.deps, IP, "tok", input)).ok).toBe(false);
    expect(none.deps.fail).toHaveBeenCalledWith(AccountInvoicesFailure.SignFailed);
    const thrown = makeDeps(answer, {
      signUrl: vi.fn(async () => {
        throw new Error("orders/secret.pdf");
      }),
    });
    expect((await runGetAccountInvoiceUrl(thrown.deps, IP, "tok", input)).ok).toBe(false);
  });

  it("fails without a cookie and when rate limited", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", path: "p" });
    expect((await runGetAccountInvoiceUrl(deps, IP, null, input)).ok).toBe(false);
    const limited = makeDeps({ status: "ok", path: "p" }, { allowed: vi.fn(async () => false) });
    expect((await runGetAccountInvoiceUrl(limited.deps, IP, "tok", input)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(limited.rpc).not.toHaveBeenCalled();
  });
});

describe("input schemas", () => {
  it("validates order number and document id", () => {
    expect(listAccountInvoicesSchema.safeParse({ number: "MP-1" }).success).toBe(true);
    expect(getAccountInvoiceUrlSchema.safeParse({ number: "MP-1", document: DOC }).success).toBe(
      true,
    );
    expect(getAccountInvoiceUrlSchema.safeParse({ number: "MP-1", document: "../x" }).success).toBe(
      false,
    );
    expect(getAccountInvoiceUrlSchema.safeParse({ number: "", document: DOC }).success).toBe(false);
  });
});

const MIGRATION = "supabase/migrations/20270202002100_customer_invoices.sql";
const sql = readFileSync(MIGRATION, "utf8").replace(/^--.*$/gm, "");

const functionBody = (name: string) => {
  const start = sql.indexOf(`create function public.${name}(`);
  expect(start).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf("end $$;", start));
};

describe("customer invoices migration", () => {
  const list = functionBody("customer_invoices_list");
  const document = functionBody("customer_invoice_document");

  it("reads the setting before the session or any data", () => {
    for (const body of [list, document]) {
      const setting = body.indexOf("customer_invoices_enabled");
      expect(setting).toBeGreaterThan(-1);
      expect(setting).toBeLessThan(body.indexOf("customer_session_account(p_token_hash)"));
      expect(body.indexOf("if not v_enabled")).toBeLessThan(body.indexOf("shop_invoices"));
    }
  });

  it("is off when the setting row is missing", () => {
    expect(list).toContain("coalesce((select s.customer_invoices_enabled");
    expect(list).toContain(", false)");
  });

  it("checks ownership by the verified e-mail like customer_order_get", () => {
    for (const body of [list, document]) {
      expect(body).toContain("lower(c.customer_email) = v_email");
      expect(body).toContain("customer_session_account(p_token_hash)");
    }
  });

  it("excludes voided rows and non-team or removed attachments", () => {
    for (const body of [list, document]) {
      expect(body).toContain("i.voided_at is null");
      expect(body).toContain("a.status = 'active'");
      expect(body).toContain("a.source = 'team'");
      expect(body).toContain("a.mime = 'application/pdf'");
    }
  });

  it("never returns a storage path from the list", () => {
    expect(list).not.toMatch(/storage_key|thumb_key|display_key|'path'|issuer_ref|void_reason/);
    expect(list).toContain("'kind', i.kind");
  });

  it("returns the key only from the document resolver, after the owner check", () => {
    expect(document).toContain("a.storage_key");
    expect(document.indexOf("a.storage_key")).toBeGreaterThan(document.indexOf("v_order is null"));
    expect(document).toContain("i.order_id = v_order");
  });

  it("contains no tax wording", () => {
    expect(sql).not.toMatch(/iva|vat|certificad|tax|fiscal/i);
  });

  it("is service role only", () => {
    for (const signature of [
      "customer_invoices_list(bytea, text)",
      "customer_invoice_document(bytea, text, uuid)",
    ]) {
      expect(sql).toContain(
        `revoke all on function public.${signature} from public, anon, authenticated;`,
      );
      expect(sql).toContain(`grant execute on function public.${signature} to service_role;`);
    }
    expect(sql).not.toMatch(/to (anon|authenticated|public)\b/);
  });

  it("does not redefine the settings function or touch existing tables", () => {
    expect(sql).not.toMatch(
      /shop_settings_set|alter table|create table|insert into|update public/i,
    );
  });
});
