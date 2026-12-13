import { describe, expect, it } from "vitest";
import {
  asStoreProvider,
  evaluateStoreImage,
  runStoreAckImage,
  runStoreCreate,
  runStoreDelete,
  runStoreDisconnect,
  runStorePublish,
  runStoreReconcile,
  runStoreRefresh,
  runStoreUpdate,
  sha256Hex,
  type StoreCreateDeps,
  type StoreImageRow,
  type StoreProductContext,
  type StoreProviderPort,
  type StoreRowRef,
  type StoreVariantRef,
} from "@/lib/erp/pod/store-lifecycle";
import { descriptionToHtml } from "@/lib/erp/pod/store-description";
import { StoreMessage } from "@/lib/erp/pod/store-errors";
import { StoreIssueCode, type StorePrecheckResult } from "@/lib/erp/pod/store-precheck";
import type { StoreRpcPort, StoreStep } from "@/lib/erp/pod/store-rpc";
import { STORE_DELETE_POLL_ATTEMPTS } from "@/lib/erp/pod/store/types";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import {
  FAKE_TEMPLATE_ID,
  FAKE_TEMPLATE_PLACEHOLDER,
  FAKE_TEMPLATE_PRODUCT_UID,
  FAKE_TEMPLATE_VARIANT_ID,
  FakeFailure,
  createFakePodProvider,
} from "@/lib/shared/pod/fake";
import type { PodStoreProduct } from "@/lib/shared/pod/types";
import type { Failure } from "@/lib/shared/server-utils";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const STORE_ROW_ID = "33333333-3333-4333-8333-333333333333";
const IMG_OK = "44444444-4444-4444-8444-444444444444";
const IMG_SMALL = "55555555-5555-4555-8555-555555555555";
const IMG_OTHER_PRODUCT = "66666666-6666-4666-8666-666666666666";
const TAG = "mp-0123456789ab";

const images: StoreImageRow[] = [
  {
    versionId: IMG_OK,
    role: "primary",
    sortOrder: 0,
    mime: "image/png",
    widthPx: 2575,
    heightPx: 3642,
    storageKey: "key/ok.png",
    thumbKey: "key/ok-thumb.webp",
  },
  {
    versionId: IMG_SMALL,
    role: "gallery",
    sortOrder: 1,
    mime: "image/png",
    widthPx: 1000,
    heightPx: 1400,
    storageKey: "key/small.png",
    thumbKey: null,
  },
];

const context = (overrides: Partial<StoreProductContext> = {}): StoreProductContext => ({
  title: "  Sao Bento  ",
  description: "Linha <um>\n\nLinha dois",
  images,
  variants: [
    {
      variantId: VARIANT_ID,
      supply: "external",
      options: [{ attribute: "Tamanho", option: "A4" }],
      link: null,
    },
  ],
  alreadyCreated: false,
  ...overrides,
});

const createInput = (imageVersionId = IMG_OK) => ({
  productId: PRODUCT_ID,
  templateId: FAKE_TEMPLATE_ID,
  mapping: [{ variantId: VARIANT_ID, templateVariantId: FAKE_TEMPLATE_VARIANT_ID }],
  imageVersionId,
});

type Harness = {
  calls: string[];
  args: Record<string, unknown[]>;
  rpc: StoreRpcPort;
  provider: StoreProviderPort;
  deps: StoreCreateDeps;
  sleeps: number[];
};

const ok = <T>(value: T): StoreStep<T> => ({ ok: true, value });
const failure = (message: string): StoreStep<never> => ({
  ok: false,
  failure: { ok: false, code: "invalid", message },
});

function harness(
  options: {
    fake?: FakeFailure;
    rpc?: Partial<StoreRpcPort>;
    sign?: (key: string) => Promise<string | null>;
    searchFilterConfirmed?: boolean;
  } = {},
): Harness {
  const calls: string[] = [];
  const args: Record<string, unknown[]> = {};
  const record = (name: string, value: unknown) => {
    calls.push(name);
    (args[name] ??= []).push(value);
  };
  const base = asStoreProvider(
    createFakePodProvider({
      ...(options.fake ? { failure: options.fake } : {}),
      ...(options.searchFilterConfirmed ? { searchFilterConfirmed: true } : {}),
    }),
  );
  if (!base) throw new Error("fake provider incomplete");
  const provider: StoreProviderPort = {
    ...base,
    createStoreProductFromTemplate: (input) => {
      record("provider.create", input);
      return base.createStoreProductFromTemplate(input);
    },
    updateStoreProduct: (id, patch) => {
      record("provider.update", patch);
      return base.updateStoreProduct(id, patch);
    },
    publishStoreProduct: (id, publishOptions) => {
      record("provider.publish", publishOptions);
      return base.publishStoreProduct(id, publishOptions);
    },
    disconnectStoreProduct: (id) => {
      record("provider.disconnect", id);
      return base.disconnectStoreProduct(id);
    },
    deleteStoreProduct: (id) => {
      record("provider.delete", id);
      return base.deleteStoreProduct(id);
    },
    getStoreProduct: (id) => {
      record("provider.get", id);
      return base.getStoreProduct(id);
    },
  };
  const rpc: StoreRpcPort = {
    beginCreate: async (a) => {
      record("rpc.beginCreate", a);
      return ok({ id: STORE_ROW_ID, version: 1, correlationTag: TAG });
    },
    recordCreate: async (a) => {
      record("rpc.recordCreate", a);
      return ok({ ok: true, code: null, version: 2 });
    },
    markCreateFailed: async (a) => {
      record("rpc.markCreateFailed", a);
      return ok({ state: a.unknown ? "create_unknown" : "create_failed", version: 2 });
    },
    linkVariants: async (a) => {
      record("rpc.linkVariants", a);
      return ok({ linksSynced: true, version: 3 });
    },
    beginAction: async (a) => {
      record("rpc.beginAction", a);
      return ok({ state: "draft", version: a.version + 1, openOrders: 0 });
    },
    recordMissing: async (a) => {
      record("rpc.recordMissing", a);
      return ok({ state: "draft", version: a.version, code: "remote_missing" });
    },
    recordRemote: async (a) => {
      record("rpc.recordRemote", a);
      return ok({ state: "draft", version: a.version + 1, code: null });
    },
    finishAction: async (a) => {
      record("rpc.finishAction", a);
      return ok({ state: "draft", version: a.version + 1 });
    },
    recordUpdate: async (a) => {
      record("rpc.recordUpdate", a);
      return ok({ state: "draft", version: a.version + 1 });
    },
    ackImage: async (a) => {
      record("rpc.ackImage", a);
      return ok({ state: "draft", version: a.version + 1 });
    },
    finishDelete: async (a) => {
      record("rpc.finishDelete", a);
      return ok({ version: a.version + 1 });
    },
  };
  for (const [name, override] of Object.entries(options.rpc ?? {})) {
    const original = override as (a: unknown) => Promise<unknown>;
    (rpc as Record<string, unknown>)[name] = (a: unknown) => {
      record(`rpc.${name}`, a);
      return original(a);
    };
  }
  const sleeps: number[] = [];
  const deps: StoreCreateDeps = {
    provider,
    rpc,
    storeId: "fake-store",
    updateConfirmed: true,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    signFileUrl:
      options.sign ??
      (async (key) => {
        record("sign", key);
        return `https://files.example/${key}`;
      }),
  };
  return { calls, args, rpc, provider, deps, sleeps };
}

const row = (overrides: Partial<StoreRowRef> = {}): StoreRowRef => ({
  id: STORE_ROW_ID,
  version: 5,
  state: "draft",
  templateId: FAKE_TEMPLATE_ID,
  correlationTag: TAG,
  gelatoProductId: null,
  op: null,
  opLeaseExpiresAt: null,
  linksSynced: true,
  ...overrides,
});

async function seedRemote(h: Harness): Promise<{ product: PodStoreProduct; ref: StoreRowRef }> {
  const result = await h.provider.createStoreProductFromTemplate({
    templateId: FAKE_TEMPLATE_ID,
    title: "Old",
    descriptionHtml: "<p>old</p>",
    tags: [TAG, "owner-tag"],
    variants: [
      {
        templateVariantId: FAKE_TEMPLATE_VARIANT_ID,
        placeholders: [{ name: FAKE_TEMPLATE_PLACEHOLDER, fileUrl: "https://x/a.png" }],
      },
    ],
  });
  if (result.kind !== "created") throw new Error("seed failed");
  h.calls.length = 0;
  for (const key of Object.keys(h.args)) delete h.args[key];
  return { product: result.product, ref: row({ gelatoProductId: result.product.id }) };
}

const refsFor = (product: PodStoreProduct): StoreVariantRef[] => [
  {
    templateVariantId: FAKE_TEMPLATE_VARIANT_ID,
    expectedProductUid: FAKE_TEMPLATE_PRODUCT_UID,
    gelatoVariantId: product.variants[0]?.id ?? null,
    productUid: FAKE_TEMPLATE_PRODUCT_UID,
  },
];

const isFailure = (value: unknown): value is Failure =>
  typeof value === "object" && value !== null && (value as { ok?: unknown }).ok === false;

describe("runStoreCreate", () => {
  it("begins before calling Gelato, records after, then links, in that order", async () => {
    const h = harness();
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: true, state: "draft", linksSynced: true, id: STORE_ROW_ID });
    expect(h.calls).toEqual([
      "sign",
      "rpc.beginCreate",
      "provider.create",
      "rpc.recordCreate",
      "rpc.linkVariants",
    ]);
  });

  it("sends the chosen image only, the correlation tag, no price and no publish flag", async () => {
    const h = harness();
    await runStoreCreate(h.deps, context(), createInput(IMG_OK));
    expect(h.args["sign"]).toEqual(["key/ok.png"]);
    const sent = h.args["provider.create"]?.[0] as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual([
      "descriptionHtml",
      "tags",
      "templateId",
      "title",
      "variants",
    ]);
    expect(sent["tags"]).toEqual([TAG]);
    expect(sent["title"]).toBe("Sao Bento");
    expect(sent["descriptionHtml"]).toBe(descriptionToHtml("Linha <um>\n\nLinha dois"));
    expect(JSON.stringify(sent)).toContain("https://files.example/key/ok.png");
    expect(JSON.stringify(sent)).not.toContain("small.png");
    const begin = h.args["rpc.beginCreate"]?.[0] as Record<string, unknown>;
    expect(begin).toMatchObject({
      storeId: "fake-store",
      placeholder: FAKE_TEMPLATE_PLACEHOLDER,
      imageVersionId: IMG_OK,
    });
  });

  it("takes ids and uids from the Gelato response", async () => {
    const h = harness();
    await runStoreCreate(h.deps, context(), createInput());
    const record = h.args["rpc.recordCreate"]?.[0] as {
      gelatoProductId: string;
      variants: { templateVariantId: string; productUid: string; gelatoVariantId: string }[];
    };
    expect(record.gelatoProductId).toBe("fake-store-product-1");
    expect(record.variants[0]).toMatchObject({
      templateVariantId: FAKE_TEMPLATE_VARIANT_ID,
      productUid: FAKE_TEMPLATE_PRODUCT_UID,
      gelatoVariantId: "fake-store-variant-1-1",
    });
  });

  it("blocks a too-small image without any write or Gelato call", async () => {
    const h = harness();
    const result = await runStoreCreate(h.deps, context(), createInput(IMG_SMALL));
    expect(result).toMatchObject({
      ok: false,
      code: "invalid",
      message: StoreMessage.PrecheckBlocked,
    });
    expect(h.calls).toEqual([]);
    const issues = (result as { issues: { code: string }[] }).issues.map((item) => item.code);
    expect(issues).toContain(StoreIssueCode.ImageInvalid);
  });

  it("re-validates a forged image id from another product", async () => {
    const h = harness();
    const result = await runStoreCreate(h.deps, context(), createInput(IMG_OTHER_PRODUCT));
    expect(isFailure(result)).toBe(true);
    expect(h.calls).toEqual([]);
  });

  it("blocks a coated 250 g variant against the uncoated template", async () => {
    const h = harness();
    const result = await runStoreCreate(
      h.deps,
      context({
        variants: [
          {
            variantId: VARIANT_ID,
            supply: "external",
            options: [
              { attribute: "Tamanho", option: "A4" },
              { attribute: "Papel", option: "Papel Couché Fosco" },
              { attribute: "Gramatura", option: "250g" },
            ],
            link: null,
          },
        ],
      }),
      createInput(),
    );
    const codes = (result as { issues: { code: string }[] }).issues.map((item) => item.code);
    expect(codes).toContain(StoreIssueCode.PaperMismatch);
    expect(h.calls).toEqual([]);
  });

  it("blocks when a live store product already exists and when a link conflicts", async () => {
    const h = harness();
    const dup = await runStoreCreate(h.deps, context({ alreadyCreated: true }), createInput());
    expect((dup as { issues: { code: string }[] }).issues.map((i) => i.code)).toContain(
      StoreIssueCode.AlreadyCreated,
    );
    const conflict = await runStoreCreate(
      h.deps,
      context({
        variants: [
          {
            variantId: VARIANT_ID,
            supply: "external",
            options: [{ attribute: "Tamanho", option: "A4" }],
            link: { provider: "gelato", productUid: "other-uid" },
          },
        ],
      }),
      createInput(),
    );
    expect((conflict as { issues: { code: string }[] }).issues.map((i) => i.code)).toContain(
      StoreIssueCode.LinkConflict,
    );
    expect(h.calls).toEqual([]);
  });

  it("blocks an unknown template with a readable failure and no write", async () => {
    const h = harness();
    const result = await runStoreCreate(h.deps, context(), {
      ...createInput(),
      templateId: "missing-template",
    });
    expect(result).toMatchObject({ ok: false });
    expect(h.calls).toEqual([]);
  });

  it("stops before any write when the file URL cannot be signed", async () => {
    const h = harness({ sign: async () => null });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: false, message: StoreMessage.FileUrlFailed });
    expect(h.calls).toEqual([]);
  });

  it("marks the create unknown and never retries when the response is lost", async () => {
    const h = harness({ fake: FakeFailure.StoreCreateLostResponse });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: false, message: StoreMessage.UnknownOutcome });
    expect(h.calls.filter((name) => name === "provider.create")).toHaveLength(1);
    expect(h.args["rpc.markCreateFailed"]?.[0]).toMatchObject({ unknown: true, version: 1 });
    expect(h.calls).not.toContain("rpc.recordCreate");
    expect(h.calls).not.toContain("rpc.linkVariants");
  });

  it("marks the create failed (not unknown) on a definite rejection", async () => {
    const h = harness({ fake: FakeFailure.StoreCreateRejected });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: false, message: StoreMessage.InvalidRequest });
    expect(h.args["rpc.markCreateFailed"]?.[0]).toMatchObject({ unknown: false });
  });

  it("treats a thrown timeout as unknown", async () => {
    const h = harness();
    h.deps.provider = {
      ...h.provider,
      createStoreProductFromTemplate: async () => {
        throw new PodError(PodErrorCode.Timeout);
      },
    };
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: false, message: StoreMessage.UnknownOutcome });
    expect(h.args["rpc.markCreateFailed"]?.[0]).toMatchObject({ unknown: true });
  });

  it("leaves the row recoverable when recording the created product fails", async () => {
    const h = harness({ rpc: { recordCreate: async () => failure("db down") } });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: false, message: StoreMessage.RecordCreateFailed });
    expect(h.calls).not.toContain("rpc.linkVariants");
    expect(h.calls).not.toContain("rpc.markCreateFailed");
  });

  it("does not link when Gelato returned a different product uid", async () => {
    const h = harness({
      rpc: { recordCreate: async () => ok({ ok: false, code: "store_uid_mismatch", version: 2 }) },
    });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: false, message: StoreMessage.UidMismatch });
    expect(h.calls).not.toContain("rpc.linkVariants");
  });

  it("keeps the draft and reports pending links when linking fails", async () => {
    const h = harness({ rpc: { linkVariants: async () => failure("price_active_exists") } });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({
      ok: true,
      linksSynced: false,
      warning: StoreMessage.LinksPending,
    });
  });

  it("propagates a begin failure (duplicate) before calling Gelato", async () => {
    const h = harness({ rpc: { beginCreate: async () => failure("store_duplicate") } });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: false, message: "store_duplicate" });
    expect(h.calls).not.toContain("provider.create");
  });
});

describe("create variant re-read and fallbacks", () => {
  it("re-reads the product when the create response has no variants", async () => {
    const h = harness({ fake: FakeFailure.StoreCreateWithoutVariants });
    const result = await runStoreCreate(h.deps, context(), createInput());
    expect(result).toMatchObject({ ok: true, linksSynced: true });
    expect(h.calls).toContain("provider.get");
    const recorded = h.args["rpc.recordCreate"]?.[0] as { variants: { gelatoVariantId: string }[] };
    expect(recorded.variants[0]?.gelatoVariantId).toBeTruthy();
  });

  it("keeps recording with null ids when the re-read never returns variants", async () => {
    const h = harness({ fake: FakeFailure.StoreCreateWithoutVariants });
    h.deps.provider = {
      ...h.provider,
      getStoreProduct: async (id) => ({ ...(await h.provider.getStoreProduct(id)), variants: [] }),
    };
    await runStoreCreate(h.deps, context(), createInput());
    expect(h.sleeps.length).toBeGreaterThan(0);
    const recorded = h.args["rpc.recordCreate"]?.[0] as { variants: { gelatoVariantId: null }[] };
    expect(recorded.variants[0]?.gelatoVariantId).toBeNull();
  });

  it("sends the escaped title when the description is empty", async () => {
    const h = harness();
    await runStoreCreate(h.deps, { ...context(), description: null }, createInput());
    const sent = h.args["provider.create"]?.[0] as { descriptionHtml: string; title: string };
    expect(sent.descriptionHtml).toBe(`<p>${sent.title}</p>`);
  });
});

describe("runStoreUpdate gate", () => {
  it("is disabled without any call while the contract is unconfirmed", async () => {
    const h = harness();
    const { ref, product } = await seedRemote(h);
    h.deps.updateConfirmed = false;
    const result = await runStoreUpdate(h.deps, ref, refsFor(product), {
      title: "T",
      description: null,
    });
    expect(result).toMatchObject({ ok: false, message: StoreMessage.UpdateDisabled });
    expect(h.calls).toEqual([]);
  });
});

describe("runStoreReconcile", () => {
  const creating = (overrides: Partial<StoreRowRef> = {}) =>
    row({ state: "create_unknown", version: 2, ...overrides });
  const now = new Date("2026-12-07T12:00:00Z");

  it("recovers a created product found by tag, then links", async () => {
    const h = harness();
    const { product } = await seedRemote(h);
    const result = await runStoreReconcile(h.deps, creating(), refsFor(product), null, now);
    expect(result).toMatchObject({
      ok: true,
      outcome: "recovered",
      state: "draft",
      linksSynced: true,
    });
    expect(h.calls).toEqual(["rpc.recordCreate", "rpc.linkVariants"]);
    expect(h.args["rpc.recordCreate"]?.[0]).toMatchObject({
      gelatoProductId: product.id,
      version: 2,
    });
  });

  it("needs the owner's reason to mark an unconfirmed create as failed", async () => {
    const h = harness();
    const none = await runStoreReconcile(h.deps, creating(), [], null, now);
    expect(none).toMatchObject({ ok: false, message: StoreMessage.ReconcileInconclusive });
    expect(h.calls).toEqual([]);
    const marked = await runStoreReconcile(h.deps, creating(), [], "confirmado no painel", now);
    expect(marked).toMatchObject({ ok: true, outcome: "marked_failed" });
    expect(h.args["rpc.markCreateFailed"]?.[0]).toMatchObject({
      unknown: false,
      reason: "confirmado no painel",
    });
  });

  it("reports confirmed absence without marking it by itself", async () => {
    const h = harness({ searchFilterConfirmed: true });
    const result = await runStoreReconcile(h.deps, creating(), [], null, now);
    expect(result).toMatchObject({ ok: false, message: StoreMessage.ReconcileNoneFound });
    expect(h.calls).toEqual([]);
  });

  it("refuses to reconcile while the create lease is still live", async () => {
    const h = harness();
    const result = await runStoreReconcile(
      h.deps,
      creating({ state: "creating", op: "create", opLeaseExpiresAt: "2026-12-07T12:03:00Z" }),
      [],
      null,
      now,
    );
    expect(result).toMatchObject({ ok: false, message: StoreMessage.ReconcileInFlight });
  });

  it("refreshes instead when the row is already live", async () => {
    const h = harness();
    const { ref, product } = await seedRemote(h);
    const result = await runStoreReconcile(h.deps, ref, refsFor(product), null, now);
    expect(result).toMatchObject({ ok: true, outcome: "refreshed" });
  });

  it("surfaces duplicate tagged products as a conflict", async () => {
    const h = harness({ fake: FakeFailure.StoreMultipleProducts });
    const result = await runStoreReconcile(h.deps, creating(), [], null, now);
    expect(result).toMatchObject({ ok: false, code: "conflict" });
  });
});

describe("runStoreRefresh", () => {
  it("reads Gelato then records the observation", async () => {
    const h = harness();
    const { ref } = await seedRemote(h);
    const result = await runStoreRefresh(h.deps, ref);
    expect(result).toMatchObject({ ok: true });
    expect(h.calls).toEqual(["provider.get", "rpc.recordRemote"]);
    expect(h.args["rpc.recordRemote"]?.[0]).toMatchObject({
      source: "refresh",
      gelatoStatus: "created",
    });
  });

  it("rejects rows that cannot be refreshed and missing remote ids", async () => {
    const h = harness();
    expect(await runStoreRefresh(h.deps, row({ state: "creating" }))).toMatchObject({ ok: false });
    expect(await runStoreRefresh(h.deps, row())).toMatchObject({
      ok: false,
      message: StoreMessage.NoRemoteId,
    });
  });

  it("reports a product that no longer exists remotely", async () => {
    const h = harness();
    const result = await runStoreRefresh(h.deps, row({ gelatoProductId: "gone-1" }));
    expect(result).toMatchObject({
      ok: false,
      code: "not_found",
      message: StoreMessage.RemoteGone,
    });
    expect(h.args["rpc.recordMissing"]?.[0]).toMatchObject({
      observedStoreId: "fake-store",
      source: "refresh",
    });
    expect(h.calls).not.toContain("rpc.finishDelete");
  });
});

const passing: StorePrecheckResult = { ok: true, issues: [], blockers: [], warnings: [] };
const blocking: StorePrecheckResult = {
  ok: false,
  issues: [],
  blockers: [
    { code: StoreIssueCode.NoTitle, severity: "blocker", variantId: null, imageIssues: [] },
  ],
  warnings: [],
};

describe("runStorePublish", () => {
  it("begins, publishes always not visible, then records the observation", async () => {
    const h = harness();
    const { ref } = await seedRemote(h);
    const result = await runStorePublish(h.deps, ref, passing);
    expect(result).toMatchObject({ ok: true });
    expect(h.calls).toEqual(["rpc.beginAction", "provider.publish", "rpc.recordRemote"]);
    expect(h.args["provider.publish"]?.[0]).toEqual({ visible: false });
    expect(h.args["rpc.beginAction"]?.[0]).toMatchObject({ action: "publish", version: 5 });
    expect(h.args["rpc.recordRemote"]?.[0]).toMatchObject({ source: "action", version: 6 });
  });

  it("re-runs the pre-check and does not touch Gelato when it blocks", async () => {
    const h = harness();
    const { ref } = await seedRemote(h);
    const result = await runStorePublish(h.deps, ref, blocking);
    expect(result).toMatchObject({ ok: false, code: "invalid" });
    expect(h.calls).toEqual([]);
  });

  it("does not call Gelato when begin is refused (permission, in flight, links pending)", async () => {
    const h = harness({ rpc: { beginAction: async () => failure("store_links_pending") } });
    const { ref } = await seedRemote(h);
    const result = await runStorePublish(h.deps, ref, passing);
    expect(result).toMatchObject({ ok: false, message: "store_links_pending" });
    expect(h.calls).toEqual(["rpc.beginAction"]);
  });

  it("clears the in-flight marker when Gelato rejects or times out", async () => {
    const rejected = harness();
    const { ref } = await seedRemote(rejected);
    rejected.deps.provider = {
      ...rejected.provider,
      publishStoreProduct: async () => {
        throw new PodError(PodErrorCode.InvalidRequest, 400);
      },
    };
    await runStorePublish(rejected.deps, ref, passing);
    expect(rejected.args["rpc.finishAction"]?.[0]).toMatchObject({
      action: "publish",
      outcome: "failed",
    });

    const timeout = harness();
    const seeded = await seedRemote(timeout);
    timeout.deps.provider = {
      ...timeout.provider,
      publishStoreProduct: async () => {
        throw new PodError(PodErrorCode.Timeout);
      },
    };
    const result = await runStorePublish(timeout.deps, seeded.ref, passing);
    expect(result).toMatchObject({ ok: false, message: StoreMessage.UnknownOutcome });
    expect(timeout.args["rpc.finishAction"]?.[0]).toMatchObject({ outcome: "unknown" });
  });

  it("records a publishing error observed in the response", async () => {
    const h = harness({ fake: FakeFailure.StorePublishError });
    const { ref } = await seedRemote(h);
    await runStorePublish(h.deps, ref, passing);
    expect(h.args["rpc.recordRemote"]?.[0]).toMatchObject({
      gelatoStatus: "publishing_error",
      errorCode: "store_blocked",
    });
  });
});

describe("runStoreUpdate", () => {
  it("reads, begins, pushes ERP content keeping owner tags, records pushed fields then status", async () => {
    const h = harness();
    const { ref, product } = await seedRemote(h);
    const result = await runStoreUpdate(h.deps, ref, refsFor(product), {
      title: " Novo titulo ",
      description: "Texto & mais",
    });
    expect(result).toMatchObject({ ok: true });
    expect(h.calls).toEqual([
      "provider.get",
      "rpc.beginAction",
      "provider.update",
      "rpc.recordUpdate",
      "rpc.recordRemote",
    ]);
    expect(h.args["provider.update"]?.[0]).toEqual({
      title: "Novo titulo",
      descriptionHtml: "<p>Texto &amp; mais</p>",
      tags: [TAG, "owner-tag"],
    });
    expect(h.args["rpc.recordUpdate"]?.[0]).toMatchObject({
      title: "Novo titulo",
      descriptionHash: await sha256Hex("<p>Texto &amp; mais</p>"),
    });
  });

  it("blocks before any state change when the remote product uid differs", async () => {
    const h = harness();
    const { ref, product } = await seedRemote(h);
    const refs = refsFor(product).map((item) => ({ ...item, productUid: "another-uid" }));
    const result = await runStoreUpdate(h.deps, ref, refs, { title: "T", description: null });
    expect(result).toMatchObject({ ok: false, message: StoreMessage.UidMismatch });
    expect(h.calls).toEqual(["provider.get"]);
  });

  it("rejects invalid content without calling Gelato", async () => {
    const h = harness();
    const { ref, product } = await seedRemote(h);
    const result = await runStoreUpdate(h.deps, ref, refsFor(product), {
      title: "  ",
      description: null,
    });
    expect(result).toMatchObject({ ok: false, message: StoreMessage.ContentInvalid });
    expect(h.calls).toEqual([]);
  });

  it("surfaces a stale version from begin and stops", async () => {
    const h = harness({ rpc: { beginAction: async () => failure("version_conflict") } });
    const { ref, product } = await seedRemote(h);
    const result = await runStoreUpdate(h.deps, ref, refsFor(product), {
      title: "T",
      description: null,
    });
    expect(result).toMatchObject({ ok: false });
    expect(h.calls).not.toContain("provider.update");
  });

  it("does not record pushed fields when the PUT fails", async () => {
    const h = harness();
    const { ref, product } = await seedRemote(h);
    h.deps.provider = {
      ...h.provider,
      updateStoreProduct: async () => {
        throw new PodError(PodErrorCode.Unavailable, 503);
      },
    };
    const result = await runStoreUpdate(h.deps, ref, refsFor(product), {
      title: "T",
      description: null,
    });
    expect(result).toMatchObject({ ok: false, message: StoreMessage.UnknownOutcome });
    expect(h.calls).not.toContain("rpc.recordUpdate");
    expect(h.args["rpc.finishAction"]?.[0]).toMatchObject({ action: "update", outcome: "unknown" });
  });
});

describe("runStoreDisconnect", () => {
  it("begins (open-orders gate and links to draft live in SQL) before calling Gelato", async () => {
    const h = harness();
    const { ref } = await seedRemote(h);
    const result = await runStoreDisconnect(h.deps, ref, "motivo");
    expect(result).toMatchObject({ ok: true });
    expect(h.calls).toEqual(["rpc.beginAction", "provider.disconnect", "rpc.recordRemote"]);
    expect(h.args["rpc.beginAction"]?.[0]).toMatchObject({
      action: "disconnect",
      reason: "motivo",
    });
    const variants = (
      h.args["rpc.recordRemote"]?.[0] as { variants: { connectionStatus: string }[] }
    ).variants;
    expect(variants[0]?.connectionStatus).toBe("not_connected");
  });

  it("does not call Gelato when open orders block the action", async () => {
    const h = harness({ rpc: { beginAction: async () => failure("store_open_orders") } });
    const { ref } = await seedRemote(h);
    const result = await runStoreDisconnect(h.deps, ref, null);
    expect(result).toMatchObject({ ok: false, message: "store_open_orders" });
    expect(h.calls).toEqual(["rpc.beginAction"]);
  });

  it("keeps the fail-closed state and clears the in-flight marker on failure", async () => {
    const h = harness();
    const { ref } = await seedRemote(h);
    h.deps.provider = {
      ...h.provider,
      disconnectStoreProduct: async () => {
        throw new PodError(PodErrorCode.Network);
      },
    };
    const result = await runStoreDisconnect(h.deps, ref, null);
    expect(result).toMatchObject({ ok: false });
    expect(h.args["rpc.finishAction"]?.[0]).toMatchObject({ action: "disconnect" });
    expect(h.calls).not.toContain("rpc.recordRemote");
  });
});

describe("runStoreDelete", () => {
  it("begins first, then deletes, confirms a 404 and only then retires", async () => {
    const h = harness();
    const { ref } = await seedRemote(h);
    const result = await runStoreDelete(h.deps, ref, null);
    expect(result).toMatchObject({ ok: true, state: "deleted" });
    expect(h.calls).toEqual([
      "rpc.beginAction",
      "provider.delete",
      "provider.get",
      "rpc.finishDelete",
    ]);
    expect(h.args["rpc.finishDelete"]?.[0]).toMatchObject({ version: 6 });
  });

  it("waits for a queued delete and finishes after the 404", async () => {
    const h = harness({ fake: FakeFailure.StoreDeleteQueued });
    const { ref } = await seedRemote(h);
    const result = await runStoreDelete(h.deps, ref, null);
    expect(result).toMatchObject({ ok: true, state: "deleted" });
    expect(h.sleeps.length).toBeGreaterThan(0);
    expect(h.calls[h.calls.length - 1]).toBe("rpc.finishDelete");
  });

  it("never marks deleted while Gelato still returns the product", async () => {
    const h = harness();
    const { ref, product } = await seedRemote(h);
    h.deps.provider = {
      ...h.provider,
      deleteStoreProduct: async () => ({ kind: "pending" as const }),
      getStoreProduct: async () => {
        h.calls.push("provider.get");
        return product;
      },
    };
    const result = await runStoreDelete(h.deps, ref, null);
    expect(result).toMatchObject({ ok: false, message: StoreMessage.DeletePending });
    expect(h.calls).not.toContain("rpc.finishDelete");
    expect(h.calls.filter((name) => name === "provider.get")).toHaveLength(
      STORE_DELETE_POLL_ATTEMPTS,
    );
    expect(h.args["rpc.finishAction"]?.[0]).toMatchObject({
      outcome: "unknown",
      code: "delete_pending",
    });
  });

  it("keeps the product when Gelato did not apply the delete", async () => {
    const h = harness({ fake: FakeFailure.StoreDeleteNotApplied });
    const { ref } = await seedRemote(h);
    const result = await runStoreDelete(h.deps, ref, null);
    expect(result).toMatchObject({ ok: false, message: StoreMessage.DeleteNotApplied });
    expect(h.calls).not.toContain("rpc.finishDelete");
    expect(h.args["rpc.finishAction"]?.[0]).toMatchObject({ code: "delete_not_applied" });
  });

  it("blocks on open orders before Gelato is called", async () => {
    const h = harness({ rpc: { beginAction: async () => failure("store_open_orders") } });
    const { ref } = await seedRemote(h);
    const result = await runStoreDelete(h.deps, ref, null);
    expect(result).toMatchObject({ ok: false });
    expect(h.calls).toEqual(["rpc.beginAction"]);
  });

  it("passes the owner's override reason to the SQL gate", async () => {
    const h = harness();
    const { ref } = await seedRemote(h);
    await runStoreDelete(h.deps, ref, "pedido cancelado manualmente");
    expect(h.args["rpc.beginAction"]?.[0]).toMatchObject({
      action: "delete",
      reason: "pedido cancelado manualmente",
    });
  });

  it("finishes a product already gone remotely", async () => {
    const h = harness();
    const result = await runStoreDelete(
      h.deps,
      row({ gelatoProductId: "gone-9", state: "deleting" }),
      null,
    );
    expect(result).toMatchObject({ ok: true, state: "deleted" });
    expect(h.calls).toContain("rpc.finishDelete");
  });
});

describe("runStoreAckImage", () => {
  const area = [{ widthMm: 218, heightMm: 308.29 }];

  it("accepts a passing image", async () => {
    const h = harness();
    const result = await runStoreAckImage(
      h.deps,
      { id: STORE_ROW_ID, version: 4 },
      evaluateStoreImage(images, IMG_OK, area),
      { imageVersionId: IMG_OK, reason: "feito na Gelato" },
    );
    expect(result).toMatchObject({ ok: true });
    expect(h.args["rpc.ackImage"]?.[0]).toMatchObject({ version: 4, imageVersionId: IMG_OK });
  });

  it("rejects a failing or foreign image without writing", async () => {
    const h = harness();
    for (const id of [IMG_SMALL, IMG_OTHER_PRODUCT]) {
      const result = await runStoreAckImage(
        h.deps,
        { id: STORE_ROW_ID, version: 4 },
        evaluateStoreImage(images, id, area),
        { imageVersionId: id, reason: "feito na Gelato" },
      );
      expect(result).toMatchObject({ ok: false, message: StoreMessage.ImageNotAllowed });
    }
    expect(h.calls).toEqual([]);
  });
});
