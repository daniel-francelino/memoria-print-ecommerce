import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleGelatoWebhook } from "@/lib/erp/pod/webhook/handler";
import { normalizeGelatoEvent } from "@/lib/erp/pod/webhook/normalize";
import { buildFoundObservation } from "@/lib/erp/pod/webhook/store-observe";
import { createPodEventsHandler } from "@/lib/erp/pod/webhook/sweep";
import {
  POD_WEBHOOK_SECRET_HEADER,
  PodEventState,
  PodStoreEventType,
  PodWebhookEnv,
  type PodWebhookRpc,
} from "@/lib/erp/pod/webhook/types";
import { logError } from "@/lib/shared/logger";
import type { JobContext, JobRpc } from "@/lib/shared/jobs/runner";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodStoreConnection, PodStoreProductStatus } from "@/lib/shared/pod/types";
import type { PodStoreProduct } from "@/lib/shared/pod/types";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => {
  vi.mocked(logError).mockClear();
});

const SECRET = "gelato-test-secret-0123456789abcdef";
const EVENT_UUID = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const PRODUCT_ID = "a6a1f9ce-2bdd-4a9e-9f8d-0009df4e2449";
const STORE_ID = "store-1";
const TAG = "mp-0123456789ab";
const env: Record<string, string> = {
  [PodWebhookEnv.Secret]: SECRET,
  [PodWebhookEnv.StoreId]: STORE_ID,
};

const body = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: "spu_1",
    event: PodStoreEventType.Updated,
    storeProductId: PRODUCT_ID,
    storeId: STORE_ID,
    title: "Secret customer title",
    description: "<p>Secret description</p>",
    previewUrl: "https://preview.example/p.png",
    status: "active",
    updatedAt: "2027-02-08T10:00:00Z",
    ...extra,
  });

const post = (payload: string) =>
  new Request("https://example.test/api/webhooks/gelato", {
    method: "POST",
    body: payload,
    headers: { [POD_WEBHOOK_SECRET_HEADER]: SECRET },
  });

const product = (extra: Partial<PodStoreProduct> = {}): PodStoreProduct => ({
  id: PRODUCT_ID,
  storeId: STORE_ID,
  externalId: null,
  title: " A4 Print ",
  descriptionHtml: "<p>d</p>",
  status: PodStoreProductStatus.Created,
  publishingErrorCode: null,
  tags: ["other", TAG],
  variants: [
    {
      id: "gv-1",
      title: "A4",
      productUid: "uid-a4",
      connection: PodStoreConnection.Connected,
      externalId: null,
    },
  ],
  updatedAt: null,
  ...extra,
});

const notFound = () => new PodError(PodErrorCode.NotFound, 404);

function storeProvider(get: () => Promise<PodStoreProduct>) {
  const getStoreProduct = vi.fn(get);
  const provider: PodProvider = { ...createFakePodProvider(), getStoreProduct };
  return { provider, getStoreProduct };
}

type Target = { product_id?: string; store_id?: string; adoptable?: boolean; fresh?: boolean };

function setup(
  options: {
    target?: Target;
    ingest?: unknown;
    get?: () => Promise<PodStoreProduct>;
    values?: Record<string, string>;
  } = {},
) {
  const target = options.target ?? { product_id: PRODUCT_ID, store_id: STORE_ID };
  const { provider, getStoreProduct } = storeProvider(options.get ?? (async () => product()));
  const rpc = vi.fn<PodWebhookRpc>(async (name) => {
    if (name === ServiceRpc.PodEventIngest) {
      return (
        options.ingest ?? { event_id: EVENT_UUID, state: PodEventState.Received, duplicate: false }
      );
    }
    if (name === ServiceRpc.PodEventConfirmTarget) return { required: false, store: target };
    if (name === ServiceRpc.PodStoreEventObserve) return { event_id: EVENT_UUID, recorded: true };
    return { state: PodEventState.Processed, event_id: EVENT_UUID };
  });
  return {
    rpc,
    getStoreProduct,
    deps: {
      readEnv: (name: string) => (options.values ?? env)[name],
      rpc,
      resolveProvider: () => provider,
    },
  };
}

const observed = (rpc: ReturnType<typeof setup>["rpc"]) =>
  rpc.mock.calls.filter(([name]) => name === ServiceRpc.PodStoreEventObserve);
const names = (rpc: ReturnType<typeof setup>["rpc"]) => rpc.mock.calls.map(([name]) => name);

describe("store event ingest", () => {
  it("stores only ids and the event type, never title, description or preview", async () => {
    const { rpc, deps } = setup();
    expect((await handleGelatoWebhook(post(body()), deps)).status).toBe(200);
    const [, args] = rpc.mock.calls[0] ?? [];
    expect(args).toEqual({
      p_provider: "gelato",
      p_event_id: "spu_1",
      p_type: "store_product_updated",
      p_livemode: false,
      p_payload: { storeProductId: PRODUCT_ID, storeId: STORE_ID, envUnverified: true },
    });
    expect(JSON.stringify(args)).not.toContain("Secret");
    expect(JSON.stringify(args)).not.toContain("preview.example");
  });

  it("stores the event before observing or processing it", async () => {
    const { rpc, deps } = setup();
    await handleGelatoWebhook(post(body()), deps);
    expect(names(rpc)).toEqual([
      ServiceRpc.PodEventIngest,
      ServiceRpc.PodEventConfirmTarget,
      ServiceRpc.PodStoreEventObserve,
      ServiceRpc.PodEventProcess,
    ]);
  });

  it("rejects a wrong secret before storing, reading Gelato or processing", async () => {
    const { rpc, getStoreProduct, deps } = setup();
    const response = await handleGelatoWebhook(
      new Request("https://example.test/x", {
        method: "POST",
        body: body(),
        headers: { [POD_WEBHOOK_SECRET_HEADER]: "wrong" },
      }),
      deps,
    );
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(getStoreProduct).not.toHaveBeenCalled();
  });

  it("answers 2xx for a duplicate already handled without reading Gelato again", async () => {
    for (const state of [PodEventState.Processed, PodEventState.Ignored]) {
      const { rpc, getStoreProduct, deps } = setup({
        ingest: { event_id: EVENT_UUID, state, duplicate: true },
      });
      expect((await handleGelatoWebhook(post(body()), deps)).status).toBe(200);
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(getStoreProduct).not.toHaveBeenCalled();
    }
  });

  it("keeps two store events without an id apart by product", async () => {
    const one = await normalizeGelatoEvent(body({ id: undefined }), false);
    const same = await normalizeGelatoEvent(body({ id: undefined }), false);
    const other = await normalizeGelatoEvent(
      body({ id: undefined, storeProductId: "other-product" }),
      false,
    );
    expect(one?.eventId).toMatch(/^h:[0-9a-f]{64}$/);
    expect(one?.eventId).toBe(same?.eventId);
    expect(other?.eventId).not.toBe(one?.eventId);
  });

  it("drops ids that do not match the id pattern instead of storing them", async () => {
    const event = await normalizeGelatoEvent(
      body({ storeProductId: "../etc", storeId: "a b" }),
      false,
    );
    expect(event?.storeProductId).toBeUndefined();
    expect(event?.storeId).toBeUndefined();
  });

  it("stores an unknown event type and answers 2xx without reading Gelato", async () => {
    const { rpc, getStoreProduct, deps } = setup();
    rpc.mockImplementation(async (name) => {
      if (name === ServiceRpc.PodEventIngest) {
        return { event_id: EVENT_UUID, state: PodEventState.Received, duplicate: false };
      }
      if (name === ServiceRpc.PodEventConfirmTarget) return { required: false };
      return { state: PodEventState.Ignored };
    });
    const response = await handleGelatoWebhook(
      post(
        JSON.stringify({
          id: "sptc_1",
          event: "store_product_template_created",
          storeProductTemplateId: "t-1",
        }),
      ),
      deps,
    );
    expect(response.status).toBe(200);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_type: "store_product_template_created" });
    expect(getStoreProduct).not.toHaveBeenCalled();
    expect(observed(rpc)).toHaveLength(0);
  });
});

describe("store event observation (trigger, not truth)", () => {
  it("records what Get returns, never what the body claims (out of order)", async () => {
    const { rpc, getStoreProduct, deps } = setup({
      get: async () => product({ status: PodStoreProductStatus.Created }),
    });
    await handleGelatoWebhook(post(body({ status: "active" })), deps);
    expect(getStoreProduct).toHaveBeenCalledWith(PRODUCT_ID);
    expect(observed(rpc)[0]?.[1]).toEqual({
      p_event: EVENT_UUID,
      p_observation: {
        kind: "found",
        status: "created",
        storeId: STORE_ID,
        tag: TAG,
        variants: [
          { gelatoVariantId: "gv-1", productUid: "uid-a4", connectionStatus: "connected" },
        ],
      },
    });
  });

  it("applies the same observation for a replayed older event (idempotent re-read)", async () => {
    const first = setup();
    const second = setup();
    await handleGelatoWebhook(post(body({ id: "spu_old", status: "created" })), first.deps);
    await handleGelatoWebhook(post(body({ id: "spu_new", status: "active" })), second.deps);
    expect(observed(first.rpc)[0]?.[1]).toEqual({
      ...observed(second.rpc)[0]?.[1],
      p_event: EVENT_UUID,
    });
  });

  it("records not_found only when Get answers 404 for a deleted event", async () => {
    const gone = setup({
      get: async () => {
        throw notFound();
      },
    });
    await handleGelatoWebhook(
      post(
        JSON.stringify({
          id: "spd_1",
          event: PodStoreEventType.Deleted,
          storeProductId: PRODUCT_ID,
        }),
      ),
      gone.deps,
    );
    expect(observed(gone.rpc)[0]?.[1]).toEqual({
      p_event: EVENT_UUID,
      p_observation: { kind: "not_found", storeId: "store-1" },
    });
  });

  it("treats a deleted event as found when the product still exists", async () => {
    const alive = setup();
    await handleGelatoWebhook(
      post(
        JSON.stringify({
          id: "spd_2",
          event: PodStoreEventType.Deleted,
          storeProductId: PRODUCT_ID,
        }),
      ),
      alive.deps,
    );
    expect(observed(alive.rpc)[0]?.[1]).toMatchObject({ p_observation: { kind: "found" } });
  });

  it("records nothing when Get fails with a non-404 error, and still answers 2xx", async () => {
    const down = setup({
      get: async () => {
        throw new PodError(PodErrorCode.Unavailable, 503);
      },
    });
    const response = await handleGelatoWebhook(
      post(
        JSON.stringify({
          id: "spd_3",
          event: PodStoreEventType.Deleted,
          storeProductId: PRODUCT_ID,
        }),
      ),
      down.deps,
    );
    expect(response.status).toBe(200);
    expect(observed(down.rpc)).toHaveLength(0);
    expect(names(down.rpc)).toContain(ServiceRpc.PodEventProcess);
  });

  it("flags a payload from another store without reading Gelato", async () => {
    const { rpc, getStoreProduct, deps } = setup({
      target: { product_id: PRODUCT_ID, store_id: "someone-else" },
    });
    await handleGelatoWebhook(post(body({ storeId: "someone-else" })), deps);
    expect(getStoreProduct).not.toHaveBeenCalled();
    expect(observed(rpc)[0]?.[1]).toEqual({
      p_event: EVENT_UUID,
      p_observation: { kind: "store_mismatch" },
    });
  });

  it("skips Get when a fresh observation is already stored", async () => {
    const { rpc, getStoreProduct, deps } = setup({
      target: { product_id: PRODUCT_ID, store_id: STORE_ID, fresh: true },
    });
    await handleGelatoWebhook(post(body()), deps);
    expect(getStoreProduct).not.toHaveBeenCalled();
    expect(observed(rpc)).toHaveLength(0);
  });

  it("records nothing when the provider is not configured", async () => {
    const { rpc, deps } = setup();
    const response = await handleGelatoWebhook(post(body()), {
      ...deps,
      resolveProvider: () => null,
    });
    expect(response.status).toBe(200);
    expect(observed(rpc)).toHaveLength(0);
  });
});

describe("buildFoundObservation", () => {
  it("adds adoption data only for an adoptable event whose product carries our tag", async () => {
    const adopt = await buildFoundObservation(product(), true);
    expect(adopt).toMatchObject({
      adopt: { title: "A4 Print", descriptionHash: expect.stringMatching(/^[0-9a-f]{64}$/) },
    });
    expect(await buildFoundObservation(product(), false)).not.toHaveProperty("adopt");
    expect(await buildFoundObservation(product({ tags: ["other"] }), true)).not.toHaveProperty(
      "adopt",
    );
  });

  it("drops a status or error code that does not fit the stored patterns", async () => {
    const odd = await buildFoundObservation(
      product({ status: "Not Valid!" as never, publishingErrorCode: "bad code" }),
      false,
    );
    expect(odd).not.toHaveProperty("status");
    expect(odd).not.toHaveProperty("errorCode");
  });
});

describe("retry then adopt by correlation tag", () => {
  const job: JobContext = {
    id: "job-1",
    kind: "pod.events",
    attempts: 1,
    signal: new AbortController().signal,
  };

  it("observes again on every sweep and sends adoption data once the row is adoptable", async () => {
    const targets: Target[] = [
      { product_id: PRODUCT_ID, store_id: STORE_ID, adoptable: false },
      { product_id: PRODUCT_ID, store_id: STORE_ID, adoptable: true },
    ];
    let round = 0;
    const rpc = vi.fn<JobRpc>(async (name) => {
      if (name === ServiceRpc.PodEventsDue) return [EVENT_UUID];
      if (name === ServiceRpc.PodEventConfirmTarget) {
        return { required: false, store: targets[round++] };
      }
      if (name === ServiceRpc.PodStoreEventObserve) return { recorded: true };
      return { state: PodEventState.Failed };
    });
    const { provider } = storeProvider(async () => product());
    const handler = createPodEventsHandler(
      (name) => ({ ...env, [PodWebhookEnv.AppEnv]: "test" })[name],
      () => provider,
    );
    await handler(job, rpc);
    await handler(job, rpc);
    const observations = rpc.mock.calls
      .filter(([name]) => name === ServiceRpc.PodStoreEventObserve)
      .map(([, args]) => (args as { p_observation: Record<string, unknown> }).p_observation);
    expect(observations).toHaveLength(2);
    expect(observations[0]).not.toHaveProperty("adopt");
    expect(observations[1]).toHaveProperty("adopt");
    expect(rpc.mock.calls.filter(([name]) => name === ServiceRpc.PodEventProcess)).toHaveLength(2);
  });
});
