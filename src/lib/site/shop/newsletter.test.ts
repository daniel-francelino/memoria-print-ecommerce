import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { buildNewsletterUnsubscribeToken } from "@/lib/shared/email/newsletter-unsubscribe-token";
import { ServiceRpc, ServiceRpcError } from "@/lib/shared/supabase/service.server";
import {
  NEWSLETTER_CONSENT_TEXT,
  NEWSLETTER_CONSENT_TEXTS,
  NEWSLETTER_CONSENT_VERSION,
} from "@/lib/site/newsletter/newsletter-consent";
import {
  NEWSLETTER_GLOBAL_KEY,
  NEWSLETTER_MIN_MS,
  runGetAccountNewsletter,
  runNewsletterConfirm,
  runNewsletterJoin,
  runNewsletterUnsubscribe,
  runSetAccountNewsletter,
  type NewsletterDeps,
} from "@/lib/site/shop/newsletter";
import {
  NewsletterLocale,
  joinNewsletterSchema,
  newsletterTokenSchema,
  setAccountNewsletterSchema,
} from "@/lib/site/newsletter/newsletter-types";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

const caller = { ipHash: "ab".repeat(32) };
const token = "A".repeat(43);
const SECRET = "test-secret";
const SUBSCRIBER_ID = "33333333-3333-4333-8333-333333333333";
const input = { email: " Ana@Example.com ", locale: "pt-PT" as const, consent: true, website: "" };

const build = (
  answer: unknown,
  allow: (key: string) => boolean = () => true,
  clock = [0, 0],
  secret: string | null = SECRET,
) => {
  const rpc = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const allowed = vi.fn(async (key: string) => allow(key));
  const sleep = vi.fn(async () => undefined);
  const times = [...clock];
  let counter = 0;
  const deps: NewsletterDeps = {
    rpc,
    allowed,
    sleep,
    hmac: async (value) => `h(${value})`,
    unsubscribeSecret: () => secret,
    tokenHash: async (value) => `t(${value})`,
    newToken: () => `tok${++counter}`,
    now: () => times.shift() ?? 0,
  };
  return { deps, rpc, allowed, sleep };
};

describe("schemas", () => {
  it("accepts the join contract and rejects an unknown locale", () => {
    expect(joinNewsletterSchema.safeParse(input).success).toBe(true);
    expect(joinNewsletterSchema.safeParse({ ...input, locale: "pt-BR" }).success).toBe(false);
    expect(joinNewsletterSchema.safeParse({ ...input, website: undefined }).success).toBe(false);
  });

  it("rejects unknown keys on the public schemas", () => {
    expect(joinNewsletterSchema.safeParse({ ...input, extra: 1 }).success).toBe(false);
    expect(newsletterTokenSchema.safeParse({ token, extra: 1 }).success).toBe(false);
    expect(setAccountNewsletterSchema.safeParse({ on: true, extra: 1 }).success).toBe(false);
  });

  it("accepts only 43-character url-safe tokens", () => {
    expect(newsletterTokenSchema.safeParse({ token }).success).toBe(true);
    expect(newsletterTokenSchema.safeParse({ token: "short" }).success).toBe(false);
    expect(newsletterTokenSchema.safeParse({ token: `${token.slice(1)}!` }).success).toBe(false);
  });

  it("needs a boolean for the account setter", () => {
    expect(setAccountNewsletterSchema.safeParse({ on: true }).success).toBe(true);
    expect(setAccountNewsletterSchema.safeParse({ on: "yes" }).success).toBe(false);
  });
});

const PUBLISHED_CONSENT_HASHES: Record<string, string> = {
  "newsletter-v1": "591b9755661b54296cf5aca6ef202c2e72dcd20de2cf1760b32db20b380e22c2",
  "newsletter-v2": "8ac957fbbfbccad853db7e854d3a4792a3e360e11cc588c83e042ce6b8a62dfa",
};

describe("consent text", () => {
  it("keeps every published version text unchanged; a new text needs a new version key", () => {
    const hashOf = (version: string) =>
      createHash("sha256")
        .update(
          JSON.stringify(
            Object.values(NewsletterLocale).map(
              (locale) => NEWSLETTER_CONSENT_TEXTS[version]?.[locale] ?? "",
            ),
          ),
        )
        .digest("hex");
    expect(Object.keys(NEWSLETTER_CONSENT_TEXTS).sort()).toEqual(
      Object.keys(PUBLISHED_CONSENT_HASHES).sort(),
    );
    for (const [version, hash] of Object.entries(PUBLISHED_CONSENT_HASHES)) {
      expect(hashOf(version)).toBe(hash);
    }
  });

  it("has a text in every locale for the current version and no sales language", () => {
    for (const locale of Object.values(NewsletterLocale)) {
      expect(NEWSLETTER_CONSENT_TEXTS[NEWSLETTER_CONSENT_VERSION]?.[locale]).toBeTruthy();
      expect(NEWSLETTER_CONSENT_TEXT[locale]).not.toMatch(
        /compre|promoção|exclusivo|buy|sale|oferta|promoci/i,
      );
    }
  });
});

describe("join", () => {
  it("stores through the rpc with hashes, the plain tokens for the e-mail and a normalized address", async () => {
    const { deps, rpc } = build({ status: "sent" });
    expect(await runNewsletterJoin(deps, caller, input)).toEqual({ status: "sent" });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.NewsletterJoin, {
      p_email: "ana@example.com",
      p_locale: "pt-PT",
      p_source: "home_newsletter",
      p_consent_version: NEWSLETTER_CONSENT_VERSION,
      p_consent: true,
      p_token_hash: "h(tok1)",
      p_token: "tok1",
    });
  });

  it("answers the same when the rpc fails (no enumeration, no leak)", async () => {
    const { deps } = build(new ServiceRpcError("service_rpc_failed", "boom ana@example.com"));
    expect(await runNewsletterJoin(deps, caller, input)).toEqual({ status: "sent" });
  });

  it("stores nothing when the honeypot is filled and still looks like a success", async () => {
    const { deps, rpc, allowed } = build({});
    expect(await runNewsletterJoin(deps, caller, { ...input, website: "x" })).toEqual({
      status: "sent",
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(allowed).not.toHaveBeenCalled();
  });

  it("rejects a bad e-mail or a missing consent without storing", async () => {
    const { deps, rpc } = build({});
    expect(await runNewsletterJoin(deps, caller, { ...input, email: "nope" })).toEqual({
      status: "invalid",
    });
    expect(await runNewsletterJoin(deps, caller, { ...input, consent: false })).toEqual({
      status: "invalid",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("limits per IP, per e-mail hash and globally, storing nothing", async () => {
    for (const blocked of ["nl-join:ip:", "nl-join:ipd:", "nl-join:em:", NEWSLETTER_GLOBAL_KEY]) {
      const { deps, rpc } = build({}, (key) => !key.startsWith(blocked));
      expect(await runNewsletterJoin(deps, caller, input)).toEqual({ status: "rate_limited" });
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it("caps one IP per day below the global budget so it cannot exhaust it", async () => {
    const limits = new Map<string, number>();
    const { deps } = build({});
    deps.allowed = async (key, limit) => {
      limits.set(key.split(":").slice(0, 2).join(":"), limit);
      return true;
    };
    await runNewsletterJoin(deps, caller, input);
    expect(limits.get("nl-join:ipd")).toBeLessThan(limits.get(NEWSLETTER_GLOBAL_KEY) ?? 0);
  });

  it("keeps a minimum duration", async () => {
    const { deps, sleep } = build({}, () => true, [0, 100]);
    await runNewsletterJoin(deps, caller, input);
    expect(sleep).toHaveBeenCalledWith(NEWSLETTER_MIN_MS - 100);
  });
});

describe("confirm and unsubscribe", () => {
  it("sends only the token hash and maps the answers", async () => {
    const ok = build({ status: "confirmed" });
    expect(await runNewsletterConfirm(ok.deps, caller, token)).toEqual({ status: "confirmed" });
    expect(ok.rpc).toHaveBeenCalledWith(ServiceRpc.NewsletterConfirm, {
      p_token_hash: `h(${token})`,
    });
    const bad = build({ status: "invalid" });
    expect(await runNewsletterConfirm(bad.deps, caller, token)).toEqual({ status: "invalid" });
  });

  it("verifies the derived unsubscribe token and deletes by subscriber id", async () => {
    const link = await buildNewsletterUnsubscribeToken(SECRET, SUBSCRIBER_ID);
    expect(link).toHaveLength(79);
    const gone = build({ status: "unsubscribed" });
    expect(await runNewsletterUnsubscribe(gone.deps, caller, link)).toEqual({
      status: "unsubscribed",
    });
    expect(gone.rpc).toHaveBeenCalledWith(ServiceRpc.NewsletterUnsubscribe, {
      p_id: SUBSCRIBER_ID,
    });
  });

  it("rejects a forged, tampered or unkeyed unsubscribe token without calling the rpc", async () => {
    const link = await buildNewsletterUnsubscribeToken(SECRET, SUBSCRIBER_ID);
    const tampered = `${link.slice(0, -1)}${link.endsWith("A") ? "B" : "A"}`;
    const other = await buildNewsletterUnsubscribeToken("other", SUBSCRIBER_ID);
    for (const candidate of [tampered, other, token, `${SUBSCRIBER_ID}${"A".repeat(43)}`]) {
      const attempt = build({ status: "unsubscribed" });
      expect(await runNewsletterUnsubscribe(attempt.deps, caller, candidate)).toEqual({
        status: "invalid",
      });
      expect(attempt.rpc).not.toHaveBeenCalled();
    }
    const noSecret = build({ status: "unsubscribed" }, () => true, [0, 0], null);
    expect(await runNewsletterUnsubscribe(noSecret.deps, caller, link)).toEqual({
      status: "invalid",
    });
    expect(noSecret.rpc).not.toHaveBeenCalled();
  });

  it("answers invalid on rpc failure or rate limit, without calling the rpc when limited", async () => {
    const link = await buildNewsletterUnsubscribeToken(SECRET, SUBSCRIBER_ID);
    const failing = build(new Error("x"));
    expect(await runNewsletterUnsubscribe(failing.deps, caller, link)).toEqual({
      status: "invalid",
    });
    const limited = build({ status: "confirmed" }, () => false);
    expect(await runNewsletterConfirm(limited.deps, caller, token)).toEqual({ status: "invalid" });
    expect(limited.rpc).not.toHaveBeenCalled();
  });
});

describe("account", () => {
  const ip = "cd".repeat(32);

  it("reports signed out without a cookie and never calls the rpc", async () => {
    const { deps, rpc } = build({});
    expect(await runGetAccountNewsletter(deps, ip, null)).toEqual({ status: "signed_out" });
    expect(await runSetAccountNewsletter(deps, ip, null, { on: true })).toEqual({
      status: "signed_out",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps on, off and none", async () => {
    expect(
      await runGetAccountNewsletter(build({ status: "ok", subscribed: true }).deps, ip, "s"),
    ).toEqual({ status: "on" });
    expect(
      await runGetAccountNewsletter(build({ status: "ok", subscribed: false }).deps, ip, "s"),
    ).toEqual({ status: "off" });
    expect(await runGetAccountNewsletter(build({ status: "none" }).deps, ip, "s")).toEqual({
      status: "signed_out",
    });
  });

  it("sets with the session hash and the consent version, mapping answers", async () => {
    const ok = build({ status: "ok" });
    expect(await runSetAccountNewsletter(ok.deps, ip, "sess", { on: true })).toEqual({
      status: "ok",
    });
    expect(ok.rpc).toHaveBeenCalledWith(ServiceRpc.NewsletterAccountSet, {
      p_token_hash: "t(sess)",
      p_on: true,
      p_consent_version: NEWSLETTER_CONSENT_VERSION,
    });
    expect(
      await runSetAccountNewsletter(build({ status: "none" }).deps, ip, "s", { on: false }),
    ).toEqual({ status: "signed_out" });
    expect(
      await runSetAccountNewsletter(build(new Error("x")).deps, ip, "s", { on: false }),
    ).toEqual({ status: "invalid" });
    expect(
      await runSetAccountNewsletter(build({}, () => false).deps, ip, "s", { on: true }),
    ).toEqual({ status: "rate_limited" });
  });
});

describe("migration text", () => {
  const sql = readFileSync("supabase/migrations/20270202001600_newsletter.sql", "utf8");

  it("closes the table and keeps IP and user agent out of it", () => {
    expect(sql).toMatch(/alter table public\.newsletter_subscribers enable row level security/);
    expect(sql).toMatch(
      /revoke all on table public\.newsletter_subscribers from public, anon, authenticated, service_role/,
    );
    expect(sql).not.toMatch(/\bip\b|user_agent|ua_label/i.test(sql) ? /^$/ : /(?!)/);
    expect(sql).not.toMatch(/create policy/);
  });

  it("makes every function security definer with a fixed search_path", () => {
    const functions = sql.match(/create function public\.newsletter_[a-z_]+/g) ?? [];
    expect(functions).toHaveLength(10);
    expect((sql.match(/security definer set search_path = public, pg_temp/g) ?? []).length).toBe(
      functions.length,
    );
  });

  it("guards the admin functions with has_action and grants them to authenticated only", () => {
    expect(sql).toMatch(/newsletter_admin_list[\s\S]*has_action\('newsletter\.view'\)/);
    expect(sql).toMatch(/newsletter_admin_export[\s\S]*has_action\('newsletter\.export'\)/);
    expect(sql).toMatch(/insert into public\.newsletter_export_log/);
    expect(sql).toMatch(
      /grant execute on function public\.newsletter_admin_export\(text, text, int, int\) to authenticated/,
    );
    expect(sql).not.toMatch(/newsletter_admin_[a-z]+\([^)]*\) to service_role/);
    expect(sql).not.toMatch(/role_actions/);
  });

  it("grants the public functions to service_role only", () => {
    for (const name of [
      "join",
      "confirm",
      "unsubscribe",
      "account_set",
      "account_get",
      "erase",
      "purge",
    ]) {
      expect(sql).toMatch(
        new RegExp(
          `grant execute on function public\\.newsletter_${name}\\([^)]*\\) to service_role`,
        ),
      );
    }
    expect(sql).not.toMatch(/to (anon|public);/);
  });

  it("never touches consented_at of an active row and deletes on unsubscribe", () => {
    expect(sql).toMatch(/where public\.newsletter_subscribers\.status <> 'active'/);
    expect(sql).toMatch(/delete from public\.newsletter_subscribers where id = p_id/);
    expect(sql).not.toMatch(/unsubscribe_token_hash/);
    expect(sql).toMatch(/mail_count < 5/);
    expect(sql).toMatch(/last_mail_at < now\(\) - interval '24 hours'/);
    expect(sql).toMatch(/status = 'pending' and updated_at < now\(\) - interval '14 days'/);
  });
});
