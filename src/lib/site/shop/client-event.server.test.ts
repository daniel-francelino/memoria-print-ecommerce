import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));
vi.mock("@/lib/shared/logger", () => ({ logError: () => undefined, errorLabel: () => "unknown" }));

import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import { clientEventSchema } from "@/lib/site/shop/client-event-schema";
import {
  clientEventRpcArgs,
  handleClientEvent,
  type ClientEventContext,
  type ClientEventDeps,
} from "@/lib/site/shop/client-event.server";

const ID = "11111111-1111-4111-8111-111111111111";
const HUMAN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const GRANTED = "a=b; mp_consent=v1.granted";

const context = (over: Partial<ClientEventContext> = {}): ClientEventContext => ({
  cookieHeader: GRANTED,
  userAgent: HUMAN,
  country: "PT",
  gpc: null,
  ...over,
});

const harness = (allow = true, enabled = true, admit = true) => {
  const rpc = vi.fn(async () => undefined);
  const allowFn = vi.fn(async () => allow);
  const enabledFn = vi.fn(async () => enabled);
  const tasks: Array<() => Promise<unknown>> = [];
  const deps: ClientEventDeps = {
    enabled: enabledFn,
    admit: () => admit,
    rpc,
    allow: allowFn,
    defer: (task) => {
      tasks.push(task);
    },
  };
  const flush = async () => {
    for (const task of tasks) await task();
  };
  return { rpc, deps, flush, tasks, allowFn, enabledFn };
};

const view = clientEventSchema.parse({ event: "product_view", id: ID, language: "pt" });

describe("clientEventSchema", () => {
  it("accepts the four valid shapes", () => {
    expect(
      clientEventSchema.safeParse({ event: "product_view", id: ID, language: "en" }).success,
    ).toBe(true);
    expect(
      clientEventSchema.safeParse({ event: "collection_view", id: ID, language: "es" }).success,
    ).toBe(true);
    expect(clientEventSchema.safeParse({ event: "bag_view", language: "pt" }).success).toBe(true);
    expect(
      clientEventSchema.safeParse({
        event: "add_to_bag_click",
        origin: "card",
        id: ID,
        language: "pt",
      }).success,
    ).toBe(true);
  });

  it("rejects unknown keys, hostile and inconsistent values", () => {
    const bad: unknown[] = [
      { event: "product_view", id: ID, language: "pt", url: "https://x.test/?q=1" },
      { event: "product_view", id: ID, language: "pt", userAgent: "x" },
      { event: "product_view", id: "not-a-uuid", language: "pt" },
      { event: "product_view", id: ID, language: "fr" },
      { event: "login", id: ID, language: "pt" },
      { event: "product_view", language: "pt" },
      { event: "product_view", id: ID, origin: "card", language: "pt" },
      { event: "add_to_bag_click", id: ID, language: "pt" },
      { event: "add_to_bag_click", id: ID, origin: "ad", language: "pt" },
      { event: "bag_view", id: ID, language: "pt" },
      { event: "bag_view", origin: "card", language: "pt" },
      { event: "product_view", id: ID, language: "pt'; drop table x;--" },
      null,
      "product_view",
    ];
    for (const input of bad)
      expect(clientEventSchema.safeParse(input).success, JSON.stringify(input)).toBe(false);
  });
});

describe("clientEventRpcArgs", () => {
  it("emits exactly the RPC parameter list", () => {
    const args = clientEventRpcArgs(view, "PT");
    expect(Object.keys(args).sort()).toEqual(
      ["p_country", "p_event", "p_id", "p_language", "p_origin", "p_rule_version"].sort(),
    );
    expect(args).toEqual({
      p_event: ClientEvent.ProductView,
      p_origin: null,
      p_id: ID,
      p_country: "PT",
      p_language: "pt",
      p_rule_version: 1,
    });
  });

  it("maps origin, null id, and buckets an unknown country", () => {
    const click = clientEventSchema.parse({
      event: "add_to_bag_click",
      origin: ClientEventOrigin.Card,
      id: ID,
      language: "pt",
    });
    expect(clientEventRpcArgs(click, "ZZZ")["p_origin"]).toBe("card");
    expect(clientEventRpcArgs(click, "ZZZ")["p_country"]).not.toBe("ZZZ");
    const bag = clientEventSchema.parse({ event: "bag_view", language: "pt" });
    expect(clientEventRpcArgs(bag, null)["p_id"]).toBeNull();
  });
});

describe("handleClientEvent", () => {
  it("writes once for a consented human, in the background", async () => {
    const h = harness();
    expect(handleClientEvent(view, context(), h.deps)).toBe(true);
    expect(h.rpc).not.toHaveBeenCalled();
    await h.flush();
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith("shop_client_event_count", clientEventRpcArgs(view, "PT"));
  });

  it("does not write without the consent cookie", async () => {
    for (const cookieHeader of [
      null,
      "",
      "a=b",
      "mp_consent=v1.denied",
      "mp_consent=v2.granted",
      "mp_consent=garbage",
    ]) {
      const h = harness();
      expect(handleClientEvent(view, context({ cookieHeader }), h.deps)).toBe(false);
      await h.flush();
      expect(h.tasks).toHaveLength(0);
      expect(h.rpc).not.toHaveBeenCalled();
    }
  });

  it("does not write for bots and empty agents", async () => {
    for (const userAgent of [
      null,
      "",
      "Googlebot/2.1 (+http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; GPTBot/1.0)",
      "curl/8.0",
      "HeadlessChrome/120",
    ]) {
      const h = harness();
      expect(handleClientEvent(view, context({ userAgent }), h.deps)).toBe(false);
      await h.flush();
      expect(h.rpc).not.toHaveBeenCalled();
    }
  });

  it("does nothing, not even the rate limit, when the kill switch is off", async () => {
    const h = harness(true, false);
    handleClientEvent(view, context(), h.deps);
    await h.flush();
    expect(h.enabledFn).toHaveBeenCalledTimes(1);
    expect(h.allowFn).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("drops the event before any async work when the local bucket is empty", async () => {
    const h = harness(true, true, false);
    expect(handleClientEvent(view, context(), h.deps)).toBe(false);
    await h.flush();
    expect(h.tasks).toHaveLength(0);
    expect(h.enabledFn).not.toHaveBeenCalled();
    expect(h.allowFn).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("treats Sec-GPC: 1 as denied even with a granted cookie", async () => {
    for (const gpc of ["1", " 1 "]) {
      const h = harness();
      expect(handleClientEvent(view, context({ gpc }), h.deps)).toBe(false);
      await h.flush();
      expect(h.tasks).toHaveLength(0);
      expect(h.rpc).not.toHaveBeenCalled();
    }
    const h = harness();
    expect(handleClientEvent(view, context({ gpc: "0" }), h.deps)).toBe(true);
  });

  it("drops the write when the rate limit denies", async () => {
    const h = harness(false);
    handleClientEvent(view, context(), h.deps);
    await h.flush();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("returns before a hung rpc settles", async () => {
    const h = harness();
    h.rpc.mockImplementation(() => new Promise(() => undefined));
    const started = Date.now();
    expect(handleClientEvent(view, context(), h.deps)).toBe(true);
    expect(Date.now() - started).toBeLessThan(50);
  });

  it("does not carry agent, address or cookie into the rpc args", async () => {
    const h = harness();
    handleClientEvent(view, context(), h.deps);
    await h.flush();
    const text = JSON.stringify(h.rpc.mock.calls);
    expect(text).not.toMatch(/Mozilla|mp_consent|granted/);
  });
});
