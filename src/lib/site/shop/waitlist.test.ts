import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  FunnelEvent,
  WAITLIST_CONFIRMED_MESSAGE,
  WAITLIST_CONSENT_TEXTS,
  WAITLIST_CONSENT_VERSION,
  WAITLIST_FORGOTTEN_MESSAGE,
  WAITLIST_JOINED_MESSAGE,
  WAITLIST_TOKEN_INVALID_MESSAGE,
  WAITLIST_TOO_MANY_MESSAGE,
  funnelEventSchema,
  waitlistJoinSchema,
  waitlistTokenSchema,
} from "@/lib/site/shop/waitlist-types";
import {
  WAITLIST_GLOBAL_KEY,
  WAITLIST_MIN_MS,
  runFunnelRecord,
  runGiveConsent,
  runWaitlistConfirm,
  runWaitlistForget,
  runWaitlistJoin,
  type WaitlistDeps,
} from "@/lib/site/shop/waitlist";

const PUBLISHED_CONSENT_HASHES: Record<string, string> = {
  "waitlist-v1": "b201460a8ffb85396c203e5a16f675469f03e86cd9ac95fdd6dc836b8b4b9e5b",
  "waitlist-v2": "6f41ed4106c9ff855e5394b6658ac551f170f05ba020f7ad7076892ff3f90dd9",
  "waitlist-v3": "e0c58a72ecf311685440b86cf3cdac94d80aa7ec481fec43d6ebfed9c64798de",
};

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

const caller = { ipHash: "ab".repeat(32) };
const join = { email: "Ana@Example.com", country: "BR", locale: "pt-BR", consent: true as const };
const token = "A".repeat(43);

const build = (answer: unknown, allow: (key: string) => boolean = () => true, clock = [0, 0]) => {
  const rpc = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const allowed = vi.fn(async (key: string, _limit: number, _window: string) => allow(key));
  const sleep = vi.fn(async () => undefined);
  const times = [...clock];
  const deps: WaitlistDeps = {
    rpc,
    allowed,
    sleep,
    hmac: async (value) => `h(${value})`,
    newToken: () => "plain",
    now: () => times.shift() ?? 0,
  };
  return { deps, rpc, allowed, sleep };
};

describe("runWaitlistJoin", () => {
  it("sends the consent version and the hashed token, and answers the same text when the rpc fails", async () => {
    const ok = build({ status: "joined" });
    const first = await runWaitlistJoin(ok.deps, caller, join);
    const broken = await runWaitlistJoin(build(new Error("boom")).deps, caller, join);
    expect(first).toEqual({ ok: true, message: WAITLIST_JOINED_MESSAGE });
    expect(broken).toEqual(first);
    expect(ok.rpc).toHaveBeenCalledWith(ServiceRpc.ShopWaitlistJoin, {
      p_email: join.email,
      p_country: "BR",
      p_locale: "pt-BR",
      p_consent_version: WAITLIST_CONSENT_VERSION,
      p_consent: true,
      p_token_hash: "h(plain)",
      p_token: "plain",
    });
  });

  it("fails closed on the ip, e-mail and global limits without calling the database", async () => {
    for (const blocked of ["wl-join:ip:", "wl-join:em:", WAITLIST_GLOBAL_KEY]) {
      const { deps, rpc } = build({}, (key) => !key.startsWith(blocked));
      const out = await runWaitlistJoin(deps, caller, join);
      expect(out).toEqual({ ok: false, message: WAITLIST_TOO_MANY_MESSAGE });
      expect(rpc).not.toHaveBeenCalled();
    }
  });

  it("keys the e-mail limit on the normalized hash and waits for the time floor", async () => {
    const { deps, allowed, sleep } = build({}, () => true, [0, 100]);
    await runWaitlistJoin(deps, caller, join);
    expect(allowed.mock.calls[1]?.[0]).toBe("wl-join:em:h(ana@example.com)");
    expect(sleep).toHaveBeenCalledWith(WAITLIST_MIN_MS - 100);
  });
});

describe("confirm and forget", () => {
  it("hash the token and map the status to a message", async () => {
    const confirm = build({ status: "confirmed" });
    expect(await runWaitlistConfirm(confirm.deps, caller, token)).toEqual({
      ok: true,
      message: WAITLIST_CONFIRMED_MESSAGE,
    });
    expect(confirm.rpc).toHaveBeenCalledWith(ServiceRpc.ShopWaitlistConfirm, {
      p_token_hash: `h(${token})`,
    });
    const forget = build({ status: "forgotten" });
    expect(await runWaitlistForget(forget.deps, caller, token)).toEqual({
      ok: true,
      message: WAITLIST_FORGOTTEN_MESSAGE,
    });
    expect(forget.rpc).toHaveBeenCalledWith(ServiceRpc.ShopWaitlistForget, {
      p_token_hash: `h(${token})`,
    });
  });

  it("answer the same invalid text for unknown tokens and failures, and fail closed on the limit", async () => {
    const invalid = { ok: false, message: WAITLIST_TOKEN_INVALID_MESSAGE };
    expect(await runWaitlistConfirm(build({ status: "invalid" }).deps, caller, token)).toEqual(
      invalid,
    );
    expect(await runWaitlistForget(build(new Error("x")).deps, caller, token)).toEqual(invalid);
    const limited = build({}, () => false);
    expect(await runWaitlistForget(limited.deps, caller, token)).toEqual({
      ok: false,
      message: WAITLIST_TOO_MANY_MESSAGE,
    });
    expect(limited.rpc).not.toHaveBeenCalled();
  });
});

describe("runGiveConsent", () => {
  it("writes the visitor cookie only inside the limit", async () => {
    const write = vi.fn();
    expect((await runGiveConsent(build({}).deps, caller, write)).ok).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    expect((await runGiveConsent(build({}, () => false).deps, caller, write)).ok).toBe(false);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe("runFunnelRecord", () => {
  const event = { event: FunnelEvent.MarketSelected, country: "PT" };

  it("does nothing without the consent cookie", async () => {
    const { deps, rpc, allowed } = build({});
    expect(await runFunnelRecord(deps, caller, null, event)).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(allowed).not.toHaveBeenCalled();
  });

  it("sends the hashed cookie id, never the ip hash or the e-mail", async () => {
    const { deps, rpc } = build({ status: "recorded" });
    expect(await runFunnelRecord(deps, caller, "visitor-id", event)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.ShopFunnelRecord, {
      p_event: "market_selected",
      p_country: "PT",
      p_locale: null,
      p_visitor_hash: "h(visitor:visitor-id)",
      p_consent: true,
    });
  });

  it("reports failure when limited or when the rpc fails", async () => {
    expect(await runFunnelRecord(build({}, () => false).deps, caller, "v", event)).toEqual({
      ok: false,
    });
    expect(await runFunnelRecord(build(new Error("x")).deps, caller, "v", event)).toEqual({
      ok: false,
    });
  });
});

describe("schemas and consent texts", () => {
  it("requires consent, a valid e-mail, and a listed country and locale", () => {
    expect(waitlistJoinSchema.safeParse(join).success).toBe(true);
    expect(waitlistJoinSchema.safeParse({ ...join, consent: false }).success).toBe(false);
    expect(waitlistJoinSchema.safeParse({ ...join, email: "nope" }).success).toBe(false);
    expect(waitlistJoinSchema.safeParse({ ...join, country: "br" }).success).toBe(false);
    expect(waitlistJoinSchema.safeParse({ ...join, country: "ZZ" }).success).toBe(false);
    expect(waitlistJoinSchema.safeParse({ ...join, locale: "fr" }).success).toBe(false);
  });

  it("accepts only known funnel events and well-formed tokens", () => {
    expect(funnelEventSchema.safeParse({ event: "page_view" }).success).toBe(false);
    expect(funnelEventSchema.safeParse({ event: FunnelEvent.WaitlistJoined }).success).toBe(true);
    expect(waitlistTokenSchema.safeParse({ token }).success).toBe(true);
    expect(waitlistTokenSchema.safeParse({ token: "short" }).success).toBe(false);
  });

  it("keeps every published consent text immutable under its version id", () => {
    const hashes = Object.fromEntries(
      Object.entries(WAITLIST_CONSENT_TEXTS).map(([version, text]) => [
        version,
        createHash("sha256").update(text, "utf8").digest("hex"),
      ]),
    );
    expect(hashes).toEqual(PUBLISHED_CONSENT_HASHES);
    expect(WAITLIST_CONSENT_VERSION).toBe("waitlist-v3");
    expect(WAITLIST_CONSENT_TEXTS["waitlist-v3"]).not.toBe(WAITLIST_CONSENT_TEXTS["waitlist-v2"]);
  });

  it("archives the exact text of the current version", () => {
    expect(WAITLIST_CONSENT_TEXTS[WAITLIST_CONSENT_VERSION]).toContain(
      "Memoria Print guarde meu e-mail",
    );
    expect(Object.keys(WAITLIST_CONSENT_TEXTS)).toContain("waitlist-v1");
  });
});
