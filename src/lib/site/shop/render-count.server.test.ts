import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isCountableRequest,
  recordRender,
  renderRpcArgs,
} from "@/lib/site/shop/render-count.server";

const BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const PRODUCT = "33333333-3333-4333-8333-333333333333";

const ARG_KEYS = [
  "p_kind",
  "p_country",
  "p_language",
  "p_product",
  "p_collection_slug",
  "p_actor",
  "p_source",
  "p_ref_host",
  "p_utm_source",
  "p_utm_medium",
  "p_rule_version",
].sort();

const html = (status = 200, extra: Record<string, string> = {}) =>
  new Response("<html></html>", {
    status,
    headers: { "content-type": "text/html; charset=utf-8", ...extra },
  });

const get = (url: string, headers: Record<string, string> = {}) =>
  new Request(url, { headers: { "user-agent": BROWSER, ...headers } });

const okRpc = () => vi.fn(async (_name: string, _args: Record<string, unknown>) => undefined);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isCountableRequest", () => {
  it("counts router GET on the storefront", () => {
    expect(isCountableRequest("router", "GET", "/pt/colecao")).toBe(true);
  });

  it("exits for server functions, non-GET, and excluded paths", () => {
    expect(isCountableRequest("serverFn", "POST", "/_serverFn/x")).toBe(false);
    expect(isCountableRequest("serverFn", "GET", "/_serverFn/x")).toBe(false);
    expect(isCountableRequest("router", "POST", "/api/webhooks/stripe")).toBe(false);
    expect(isCountableRequest("router", "HEAD", "/")).toBe(false);
    expect(isCountableRequest("router", "GET", "/admin/orders")).toBe(false);
    expect(isCountableRequest("router", "GET", "/s/abc")).toBe(false);
    expect(isCountableRequest("router", "GET", "/o/abc")).toBe(false);
    expect(isCountableRequest("router", "GET", "/api/jobs/tick")).toBe(false);
  });
});

describe("recordRender", () => {
  it("sends exactly the egress keys with classified values", async () => {
    const rpc = okRpc();
    recordRender(
      get(
        `https://shop.test/pt/print/${PRODUCT}?utm_source=google&utm_medium=cpc&utm_campaign=jane&email=a@b.test`,
        {
          referer: "https://www.google.com/search?q=secret",
          "cf-ipcountry": "PT",
          "cf-connecting-ip": "203.0.113.9",
          "x-forwarded-for": "203.0.113.9",
          cookie: "mp_visitor=abc",
        },
      ),
      html(),
      rpc,
    );
    await flush();
    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, args = {}] = rpc.mock.calls[0] ?? [];
    expect(name).toBe("shop_render_count");
    expect(Object.keys(args).sort()).toEqual(ARG_KEYS);
    expect(args).toMatchObject({
      p_kind: "product",
      p_country: "PT",
      p_language: "pt",
      p_product: PRODUCT,
      p_actor: "likely_human",
      p_source: "paid",
      p_ref_host: "",
      p_utm_source: "google",
      p_utm_medium: "cpc",
      p_rule_version: 1,
    });
    const text = JSON.stringify(args);
    for (const leak of [
      "203.0.113.9",
      "Mozilla",
      "secret",
      "jane",
      "a@b.test",
      "mp_visitor",
      "http",
    ]) {
      expect(text).not.toContain(leak);
    }
  });

  it.each([
    ["PT", "PT"],
    ["T1", "T1"],
    ["XX", "XX"],
    ["pt", "ZZ"],
    ["PT, FR", "ZZ"],
    ["", "ZZ"],
  ])("maps the cf-ipcountry header %j to %s", async (header, expected) => {
    const rpc = okRpc();
    recordRender(get("https://shop.test/", { "cf-ipcountry": header }), html(), rpc);
    await flush();
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_country: expected });
  });

  it("sends ZZ when the header is missing", async () => {
    const rpc = okRpc();
    recordRender(get("https://shop.test/"), html(), rpc);
    await flush();
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_country: "ZZ" });
  });

  it("never reads other geo or ip headers for the country", async () => {
    const rpc = okRpc();
    recordRender(
      get("https://shop.test/", {
        "cf-connecting-ip": "203.0.113.9",
        "cf-ipcity": "Lisbon",
        "x-vercel-ip-country": "BR",
      }),
      html(),
      rpc,
    );
    await flush();
    const args = rpc.mock.calls[0]?.[1] ?? {};
    expect(args).toMatchObject({ p_country: "ZZ" });
    expect(JSON.stringify(args)).not.toMatch(/203\.0\.113\.9|Lisbon|BR/);
  });

  it("keeps a listed referrer host for humans", async () => {
    const rpc = okRpc();
    recordRender(
      get("https://shop.test/", { referer: "https://l.facebook.com/l.php?u=x" }),
      html(),
      rpc,
    );
    await flush();
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      p_source: "social",
      p_ref_host: "facebook.com",
    });
  });

  it("counts 404 html as not_found", async () => {
    const rpc = okRpc();
    recordRender(get("https://shop.test/nope"), html(404), rpc);
    await flush();
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_kind: "not_found" });
  });

  it("skips non-html responses", async () => {
    const rpc = okRpc();
    recordRender(
      get("https://shop.test/robots.txt"),
      new Response("x", { headers: { "content-type": "text/plain" } }),
      rpc,
    );
    recordRender(get("https://shop.test/"), new Response(null, { status: 302 }), rpc);
    await flush();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not touch response headers or set cookies", () => {
    const response = html(200, { "x-keep": "1" });
    const before = [...response.headers.entries()];
    recordRender(get("https://shop.test/"), response, okRpc());
    expect([...response.headers.entries()]).toEqual(before);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("returns immediately and uses waitUntil when the rpc never resolves", async () => {
    const rpc = vi.fn(
      (_name: string, _args: Record<string, unknown>) => new Promise<never>(() => undefined),
    );
    const waitUntil = vi.fn();
    const request = Object.assign(get("https://shop.test/"), { waitUntil });
    const started = Date.now();
    expect(recordRender(request, html(), rpc)).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(50);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    expect(waitUntil.mock.calls[0]?.[0]).toBeInstanceOf(Promise);
  });

  it("swallows a failing rpc", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => {
      throw new Error("db down");
    });
    expect(() => recordRender(get("https://shop.test/"), html(), rpc)).not.toThrow();
    await flush();
    await flush();
    process.off("unhandledRejection", unhandled);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe("renderRpcArgs", () => {
  it("maps the event to the SQL argument names", () => {
    const args = renderRpcArgs({
      kind: "home",
      country: "PT",
      language: "und",
      productId: null,
      collectionSlug: null,
      actor: "likely_human",
      source: "direct",
      refHost: "",
      utmSource: "",
      utmMedium: "",
      ruleVersion: 1,
    });
    expect(Object.keys(args).sort()).toEqual(ARG_KEYS);
  });
});

describe("static privacy and zone checks", () => {
  const read = (path: string) => readFileSync(path, "utf8");
  const files = [
    "src/lib/shared/analytics/render-rules.ts",
    "src/lib/shared/analytics/render-classify.ts",
    "src/lib/shared/jobs/background.server.ts",
    "src/lib/site/shop/render-count.server.ts",
  ];

  it("new files never reference ip, visitor or cookie APIs", () => {
    for (const file of files) {
      expect(read(file)).not.toMatch(
        /cf-connecting-ip|x-forwarded-for|IP_HASH_SECRET|mp_visitor|setCookie|getCookie/i,
      );
    }
  });

  it("webhook, checkout and client or root files do not import analytics", () => {
    const guarded = [
      "src/routes/api/webhooks/stripe.ts",
      "src/routes/api/webhooks/gelato.ts",
      "src/routes/(site)/_store/checkout.tsx",
      "src/routes/__root.tsx",
    ];
    for (const file of guarded) {
      expect(read(file)).not.toMatch(
        /render-count|render-classify|background\.server|analytics\.server|analytics-count/,
      );
    }
  });
});
