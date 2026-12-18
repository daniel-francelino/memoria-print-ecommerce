import { describe, expect, it, vi } from "vitest";
import { buildNewsletterUnsubscribeToken } from "@/lib/shared/email/newsletter-unsubscribe-token";
import {
  handleOneClickUnsubscribe,
  OneClickStatus,
  ONE_CLICK_BODY_MAX_BYTES,
} from "@/lib/site/shop/newsletter-one-click";
import type { NewsletterDeps } from "@/lib/site/shop/newsletter";

const SECRET = "one-click-secret";
const SUBSCRIBER_ID = "11111111-2222-4333-8444-555555555555";
const ORIGIN = "https://shop.example";
const ONE_CLICK_BODY = "List-Unsubscribe=One-Click";

const depsOf = (overrides: Partial<NewsletterDeps> = {}) => {
  const rpc = vi.fn(async () => ({ status: "unsubscribed" }));
  const deps: NewsletterDeps = {
    rpc,
    allowed: async () => true,
    hmac: async (value) => value,
    unsubscribeSecret: () => SECRET,
    tokenHash: async (value) => value,
    newToken: () => "token",
    sleep: async () => undefined,
    now: () => 0,
    ...overrides,
  };
  return { deps, rpc };
};

const urlOf = async (token?: string) =>
  `${ORIGIN}/api/email/unsubscribe${token === undefined ? "" : `?token=${token}`}`;

const post = (url: string, body: string) => new Request(url, { method: "POST", body });

const run = (request: Request, deps: NewsletterDeps) =>
  handleOneClickUnsubscribe(request, { deps, ipHashOf: async () => "ip" });

describe("handleOneClickUnsubscribe", () => {
  it("unsubscribes on a valid one-click post", async () => {
    const token = await buildNewsletterUnsubscribeToken(SECRET, SUBSCRIBER_ID);
    const { deps, rpc } = depsOf();
    const response = await run(post(await urlOf(token), ONE_CLICK_BODY), deps);
    expect(response.status).toBe(OneClickStatus.Ok);
    expect(rpc).toHaveBeenCalledWith(expect.anything(), { p_id: SUBSCRIBER_ID });
  });

  it("rejects a post without the one-click body", async () => {
    const token = await buildNewsletterUnsubscribeToken(SECRET, SUBSCRIBER_ID);
    const { deps, rpc } = depsOf();
    const response = await run(post(await urlOf(token), "other=1"), deps);
    expect(response.status).toBe(OneClickStatus.BadRequest);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a forged or missing token", async () => {
    const { deps, rpc } = depsOf();
    const forged = await buildNewsletterUnsubscribeToken("another-secret", SUBSCRIBER_ID);
    expect((await run(post(await urlOf(forged), ONE_CLICK_BODY), deps)).status).toBe(
      OneClickStatus.BadRequest,
    );
    expect((await run(post(await urlOf(), ONE_CLICK_BODY), deps)).status).toBe(
      OneClickStatus.BadRequest,
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects an oversized body", async () => {
    const token = await buildNewsletterUnsubscribeToken(SECRET, SUBSCRIBER_ID);
    const { deps, rpc } = depsOf();
    const body = `${ONE_CLICK_BODY}&pad=${"x".repeat(ONE_CLICK_BODY_MAX_BYTES)}`;
    const response = await run(post(await urlOf(token), body), deps);
    expect(response.status).toBe(OneClickStatus.PayloadTooLarge);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("redirects a get to the unsubscribe page without changing anything", async () => {
    const token = await buildNewsletterUnsubscribeToken(SECRET, SUBSCRIBER_ID);
    const { deps, rpc } = depsOf();
    const response = await run(new Request(await urlOf(token)), deps);
    expect(response.status).toBe(OneClickStatus.Redirect);
    expect(response.headers.get("location")).toBe(
      `${ORIGIN}/newsletter/unsubscribe?token=${token}`,
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it("drops a malformed token from the redirect", async () => {
    const { deps } = depsOf();
    const response = await run(new Request(await urlOf("bad")), deps);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/newsletter/unsubscribe`);
  });

  it("answers other methods with 405", async () => {
    const { deps } = depsOf();
    const response = await run(new Request(await urlOf(), { method: "PUT", body: "x" }), deps);
    expect(response.status).toBe(OneClickStatus.MethodNotAllowed);
  });
});
