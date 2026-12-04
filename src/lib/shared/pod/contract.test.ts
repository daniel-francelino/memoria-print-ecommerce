import { describe, expect, it } from "vitest";
import { PodErrorCode } from "@/lib/shared/pod/errors";
import { FakeFailure, createFakePodProvider } from "@/lib/shared/pod/fake";
import {
  createGelatoPodProvider,
  type GelatoFetch,
} from "@/lib/shared/pod/gelato/gelato-provider.server";
import { GelatoUnconfirmed, GelatoUnconfirmedEndpoint } from "@/lib/shared/pod/gelato/unconfirmed";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodLookupKind, PodOrderStatus, type PodOrderInput } from "@/lib/shared/pod/types";

const Scenario = {
  Normal: "normal",
  LostResponse: "lost_response",
  Conflict: "conflict",
  Split: "split",
  SearchRateLimited: "search_rate_limited",
} as const;
type Scenario = (typeof Scenario)[keyof typeof Scenario];

const REFERENCE = "MP-2001-R2";

const input: PodOrderInput = {
  referenceId: REFERENCE,
  customerReferenceId: "cust-1",
  currency: "EUR",
  shipmentMethodUid: "fake-standard",
  recipient: {
    name: "Ana Silva",
    email: "ana@example.com",
    country: "PT",
    postalCode: "1000-001",
    city: "Lisboa",
    addressLine1: "Rua A 1",
  },
  items: [
    {
      itemReferenceId: `${REFERENCE}-1`,
      productUid: "fake-frame-30x40",
      quantity: 1,
      files: [{ type: "default", url: "https://files.example.com/a.pdf" }],
    },
  ],
};

const FAKE_FAILURES: Record<Scenario, FakeFailure | undefined> = {
  [Scenario.Normal]: undefined,
  [Scenario.LostResponse]: FakeFailure.CreateLostResponse,
  [Scenario.Conflict]: FakeFailure.CreateConflict,
  [Scenario.Split]: FakeFailure.MultipleOrders,
  [Scenario.SearchRateLimited]: FakeFailure.SearchRateLimited,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type StoredOrder = { id: string; orderReferenceId: string; fulfillmentStatus: string };

const gelatoFixture = (scenario: Scenario): GelatoFetch => {
  const stored: StoredOrder[] = [];
  const store = (reference: string) => {
    if (!stored.some((order) => order.orderReferenceId === reference)) {
      stored.push({
        id: `g-${stored.length + 1}`,
        orderReferenceId: reference,
        fulfillmentStatus: "created",
      });
    }
  };
  const byId = (url: string, suffix: string) =>
    stored.find(
      (entry) =>
        entry.id === decodeURIComponent(url.split("/v4/orders/")[1]?.replace(suffix, "") ?? ""),
    );
  const create = (reference: string): Response => {
    store(reference);
    if (scenario === Scenario.LostResponse) throw new TypeError("connection lost");
    if (scenario === Scenario.Conflict) return json({ message: "duplicate" }, 409);
    return json(stored.find((order) => order.orderReferenceId === reference));
  };
  const search = (wanted: string[]): Response => {
    if (scenario === Scenario.SearchRateLimited) return json({}, 429);
    const orders = stored.filter((order) => wanted.includes(order.orderReferenceId));
    const [first] = orders;
    const split = scenario === Scenario.Split && first;
    return json({ orders: split ? [first, { ...first, id: "g-split" }] : orders });
  };
  const cancel = (url: string): Response => {
    const order = byId(url, ":cancel");
    if (!order) return json({}, 404);
    order.fulfillmentStatus = "canceled";
    return new Response(null, { status: 204 });
  };
  return async (url, init) => {
    const post = init.method === "POST";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    if (post && url.endsWith("/v4/orders")) return create(body.orderReferenceId);
    if (post && url.endsWith("/v4/orders:search")) return search(body.orderReferenceIds);
    if (post && url.endsWith(":cancel")) return cancel(url);
    const order = byId(url, "");
    return order ? json(order) : json({}, 404);
  };
};

type Adapter = { name: string; build: (scenario: Scenario) => PodProvider };

const adapters: Adapter[] = [
  {
    name: "fake",
    build: (scenario) => {
      const failure = FAKE_FAILURES[scenario];
      return createFakePodProvider(failure ? { failure } : {});
    },
  },
  {
    name: "gelato",
    build: (scenario) =>
      createGelatoPodProvider({
        apiKey: "test-key",
        fetch: gelatoFixture(scenario),
        sleep: async () => undefined,
        now: () => new Date(0),
      }),
  },
];

describe.each(adapters)("pod provider contract: $name", ({ build }) => {
  it("creates an order and finds it by the same reference", async () => {
    const provider = build(Scenario.Normal);
    const created = await provider.createOrder(input);
    expect(created).toMatchObject({ kind: "created", order: { referenceId: REFERENCE } });
    const lookup = await provider.findOrderByReference(REFERENCE);
    expect(lookup).toMatchObject({ kind: PodLookupKind.Found, order: { referenceId: REFERENCE } });
    if (created.kind === "created" && lookup.kind === PodLookupKind.Found) {
      expect(lookup.order.externalId).toBe(created.order.externalId);
    }
  });

  it("never reports none_confirmed for an unknown reference while the filter is unconfirmed", async () => {
    expect(GelatoUnconfirmed.SearchReferenceFilter).toBe(false);
    const lookup = await build(Scenario.Normal).findOrderByReference("MP-UNKNOWN");
    expect(lookup.kind).toBe(PodLookupKind.Inconclusive);
  });

  it("answers a lost create response with unknown_outcome, then finds the order", async () => {
    const provider = build(Scenario.LostResponse);
    const result = await provider.createOrder(input);
    expect(result).toMatchObject({ kind: "unknown_outcome", referenceId: REFERENCE });
    expect(await provider.findOrderByReference(REFERENCE)).toMatchObject({
      kind: PodLookupKind.Found,
    });
  });

  it("answers a duplicate-reference conflict with unknown_outcome, never a definite failure", async () => {
    const provider = build(Scenario.Conflict);
    expect(await provider.createOrder(input)).toMatchObject({ kind: "unknown_outcome" });
  });

  it("rejects invalid input with a typed error before any order exists", async () => {
    const provider = build(Scenario.Normal);
    await expect(provider.createOrder({ ...input, items: [] })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    await expect(provider.createOrder({ ...input, referenceId: "bad ref" })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    expect(() => provider.validateOrderInput?.({ ...input, items: [] })).toThrowError();
    expect(await provider.findOrderByReference(REFERENCE)).toMatchObject({
      kind: PodLookupKind.Inconclusive,
    });
  });

  it("raises a non-retryable multiple_orders error and never picks one", async () => {
    const provider = build(Scenario.Split);
    await provider.createOrder(input);
    await expect(provider.findOrderByReference(REFERENCE)).rejects.toMatchObject({
      code: PodErrorCode.MultipleOrders,
      retryable: false,
    });
  });

  it("raises a retryable rate_limited error on search", async () => {
    const provider = build(Scenario.SearchRateLimited);
    await expect(provider.findOrderByReference(REFERENCE)).rejects.toMatchObject({
      code: PodErrorCode.RateLimited,
      retryable: true,
    });
  });

  it("types an unknown external id as not_found and never as none_confirmed (S2-03)", async () => {
    await expect(build(Scenario.Normal).getOrder("g-missing")).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
    });
  });

  it("cancels an order and reports the canceled status", async () => {
    const provider = build(Scenario.Normal);
    const created = await provider.createOrder(input);
    const externalId = created.kind === "created" ? created.order.externalId : "";
    const canceled = await provider.cancelOrder(externalId);
    expect(canceled.status).toBe(PodOrderStatus.Canceled);
  });
});

describe("unconfirmed constants", () => {
  it("keeps every unconfirmed contract flag off until the portal confirms it", () => {
    expect(Object.values(GelatoUnconfirmed).every((value) => value === false)).toBe(true);
  });

  it("flags the quote, search and cancel paths", () => {
    expect(GelatoUnconfirmedEndpoint).toEqual({
      Quote: "/v4/orders:quote",
      Search: "/v4/orders:search",
      Cancel: "/v4/orders/{orderId}:cancel",
    });
  });
});

describe("S2-08 deterministic reference pass-through", () => {
  it("sends the same reference and body for the same input and for a -R suffix", async () => {
    const bodies: string[] = [];
    const capture: GelatoFetch = async (_url, init) => {
      bodies.push(String(init.body));
      return json({ id: "g-1", orderReferenceId: REFERENCE, fulfillmentStatus: "created" });
    };
    const provider = createGelatoPodProvider({ apiKey: "k", fetch: capture });
    await provider.createOrder(input);
    await provider.createOrder(structuredClone(input));
    expect(bodies[0]).toBe(bodies[1]);
    expect(JSON.parse(bodies[0] ?? "{}").orderReferenceId).toBe(REFERENCE);
    expect(() =>
      provider.validateOrderInput?.({ ...input, referenceId: "MP-2001-R10" }),
    ).not.toThrow();
  });
});
