import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const logged = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock("@/lib/shared/logger", () => ({
  logError: (...args: unknown[]) => {
    logged.calls.push(args);
  },
  errorLabel: () => "unknown",
}));

import { recordRender } from "@/lib/site/shop/render-count.server";
import { countAddToBag } from "@/lib/site/shop/analytics.server";

const read = (path: string) => readFileSync(path, "utf8");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
const SCAN_TIMEOUT_MS = 30_000;

const sources = (dir: string) =>
  walk(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f));
const slash = (path: string) => path.replace(/\\/g, "/");

const ANALYTICS_REF =
  /render-count|render-classify|render-rules|render-constants|background\.server|analytics\.server|analytics-count|shared\/analytics|lib\/analytics\/|components\/analytics\//;

afterEach(() => {
  logged.calls.length = 0;
  vi.restoreAllMocks();
});

describe("ZN-02 no analytics in checkout, webhooks, client or root", () => {
  const guardedFiles = [
    "src/lib/site/shop/checkout.functions.ts",
    "src/lib/site/shop/checkout.ts",
    "src/routes/api/webhooks/stripe.ts",
    "src/routes/api/webhooks/gelato.ts",
    "src/routes/(site)/_store/$lang/checkout.tsx",
    "src/routes/__root.tsx",
  ];
  const guardedDirs = [
    "src/lib/erp/payments/gateway/webhook",
    "src/lib/erp/pod/webhook",
    "src/components/site",
    "src/routes/(site)",
  ];

  it("guarded files do not reference analytics modules", () => {
    const files = [...guardedFiles, ...guardedDirs.flatMap(sources)];
    expect(files.length).toBeGreaterThan(guardedFiles.length);
    for (const file of files) expect(read(file), file).not.toMatch(ANALYTICS_REF);
  });

  it("client entries do not reference analytics modules", () => {
    const entries = sources("src").filter((f) =>
      /(^|\/)(client|entry-client|router)\.tsx?$/.test(slash(f)),
    );
    for (const file of entries) expect(read(file), file).not.toMatch(ANALYTICS_REF);
  });

  it(
    "only start.ts, cart.functions.ts, checkout-gate.functions.ts and client-event.functions.ts import the server-only analytics modules",
    () => {
      const importers = sources("src")
        .filter((f) => /render-count\.server|analytics\.server|background\.server/.test(read(f)))
        .map(slash)
        .filter(
          (f) => !/\/(render-count\.server|analytics\.server|background\.server)\.ts$/.test(f),
        )
        .sort();
      expect(importers).toEqual([
        "src/lib/site/shop/cart.functions.ts",
        "src/lib/site/shop/checkout-gate.functions.ts",
        "src/lib/site/shop/client-event.functions.ts",
        "src/start.ts",
      ]);
    },
    SCAN_TIMEOUT_MS,
  );
});

describe("PR-09 no ip, visitor or cookie APIs in analytics files", () => {
  const files = [
    "src/start.ts",
    "src/lib/shared/analytics/render-constants.ts",
    "src/lib/shared/analytics/render-rules.ts",
    "src/lib/shared/analytics/render-classify.ts",
    "src/lib/shared/analytics/render-city.ts",
    "src/lib/shared/analytics/events.ts",
    "src/lib/shared/jobs/analytics-count.ts",
    "src/lib/shared/jobs/background.server.ts",
    "src/lib/site/shop/analytics.server.ts",
    "src/lib/site/shop/render-count.server.ts",
    "src/lib/analytics/overview/traffic.functions.ts",
    "src/lib/analytics/overview/funnel.functions.ts",
  ];
  it("has no match", () => {
    for (const file of files)
      expect(read(file), file).not.toMatch(
        /cf-connecting-ip|x-forwarded-for|x-real-ip|IP_HASH_SECRET|ipHashOf|mp_visitor|setCookie|getCookie|set-cookie|document\.cookie/i,
      );
  });
});

describe("CS-01 consent files are confined", () => {
  const consentFiles = [
    ...sources("src/components/site/consent"),
    ...sources("src/lib/shared/consent"),
  ].map(slash);
  const STORE_FILE = "src/lib/shared/consent/consent-store.ts";
  const UI_FILES = [
    "src/components/site/consent/consent-banner.tsx",
    "src/components/site/consent/consent-context.ts",
    "src/components/site/consent/consent-footer-button.tsx",
    "src/components/site/consent/consent-provider.tsx",
  ];

  it("never reference checkout, cart, payment or webhook code", () => {
    expect(consentFiles.length).toBeGreaterThan(UI_FILES.length);
    for (const file of consentFiles)
      expect(read(file), file).not.toMatch(
        /checkout|cart\.functions|webhook|stripe|gelato|payments?\//i,
      );
  });

  it("write and read document.cookie in the store only", () => {
    expect(read(STORE_FILE)).toMatch(/document\.cookie/);
    for (const file of consentFiles.filter((f) => f !== STORE_FILE))
      expect(read(file), file).not.toMatch(/document\.cookie|setCookie|getCookie|set-cookie/i);
  });

  it("use no web storage, ip, visitor or user agent", () => {
    for (const file of consentFiles)
      expect(read(file), file).not.toMatch(
        /localStorage|sessionStorage|indexedDB|readStored|writeStored|cf-connecting-ip|x-forwarded-for|mp_visitor|navigator\.userAgent|user-agent/i,
      );
  });

  it("the banner, footer and provider never import the tracker or an analytics module", () => {
    for (const file of UI_FILES)
      expect(read(file), file).not.toMatch(
        /client-event|use-client-event|recordClientEvent|shared\/analytics|erp\/analytics/,
      );
  });

  it(
    "the tracker is reached only through a dynamic import",
    () => {
      const staticImport = /^\s*import\s+(?!type\b)[^;]*from\s+["'][^"']*client-event-tracker["']/m;
      for (const file of sources("src")) expect(read(file), file).not.toMatch(staticImport);
    },
    SCAN_TIMEOUT_MS,
  );
});

describe("C1 country comes from the cf-ipcountry constant only", () => {
  const countryPath = [
    "src/lib/shared/analytics/country-codes.ts",
    "src/lib/shared/analytics/render-classify.ts",
    "src/lib/site/shop/render-count.server.ts",
    "src/lib/site/shop/analytics.server.ts",
  ];
  it("has no ip, geo object or market read outside the city module", () => {
    for (const file of countryPath)
      expect(read(file), file).not.toMatch(
        /cf-connecting-ip|x-forwarded-for|x-real-ip|request\.cf\b|\.cf\?|cf-ipcity|cf-region|cf-postal|cf-timezone|cf-iplatitude|cf-iplongitude|x-vercel-ip/i,
      );
  });
  it("reads the header through the shared constant", () => {
    expect(read("src/lib/site/shop/render-count.server.ts")).toContain("RENDER_COUNTRY_HEADER");
    expect(read("src/lib/site/shop/cart.functions.ts")).toContain("RENDER_COUNTRY_HEADER");
    expect(read("src/lib/shared/analytics/render-constants.ts")).toContain(
      'RENDER_COUNTRY_HEADER = "cf-ipcountry"',
    );
  });
});

describe("C8 only render-city.ts names the cf object and the city header", () => {
  const CITY_FILE = "src/lib/shared/analytics/render-city.ts";
  const analyticsDirs = [
    "src/lib/shared/analytics",
    "src/lib/shared/jobs",
    "src/lib/analytics/overview",
  ];
  const shopFiles = [
    "src/lib/site/shop/analytics.server.ts",
    "src/lib/site/shop/render-count.server.ts",
  ];
  const scanned = () =>
    [...analyticsDirs.flatMap(sources), ...shopFiles, "src/start.ts"]
      .map(slash)
      .filter((f) => f !== CITY_FILE);
  const GEO_FIELDS =
    /cf-connecting-ip|x-forwarded-for|x-real-ip|cf-region|cf-postal|cf-timezone|cf-iplatitude|cf-iplongitude|cf-metro|cf-ipcontinent/i;
  const CF_OBJECT = /request\.cf\b|\.cf\?|(?<![\w-])cf(?![\w-])/;

  it("keeps cf and the city header out of every other analytics file", () => {
    const files = scanned();
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const text = read(file);
      expect(text, file).not.toMatch(CF_OBJECT);
      expect(text, file).not.toMatch(/cf-ipcity/i);
    }
  });

  it("names the Vercel geo headers only in render-city.ts, and only country and city", () => {
    for (const file of scanned()) expect(read(file), file).not.toMatch(/x-vercel-ip/i);
    expect(read(CITY_FILE)).not.toMatch(/x-vercel-ip-(?!country\b|city\b)/i);
  });

  it("reads no other geo field anywhere", () => {
    for (const file of [...scanned(), CITY_FILE]) expect(read(file), file).not.toMatch(GEO_FIELDS);
  });

  it("render-city.ts reads only the city and country fields of cf", () => {
    const text = read(CITY_FILE);
    const fields = [...text.matchAll(/Reflect\.get\([^,]+,\s*"([^"]+)"\)/g)].map((m) => m[1]);
    expect(fields).toEqual(["cf", "city", "country"]);
    expect(text).not.toMatch(/region|postal|latitude|longitude|timezone|asn|metro|continent/i);
    expect(text).not.toMatch(/cf-ipcity|RENDER_CITY_HEADER/i);
    const headerReads = [...text.matchAll(/headers\.get\(([^)]*)\)/g)].map((m) => m[1]);
    expect(headerReads).toEqual(["VERCEL_COUNTRY_HEADER", "VERCEL_CITY_HEADER"]);
  });

  it("render-count.server.ts takes the city only through cityOfRequest", () => {
    const text = read("src/lib/site/shop/render-count.server.ts");
    expect(text).toContain("cityOfRequest(request)");
    expect(text).toContain("ShopCityCount");
  });
});

describe("PR-08 only constant tags are logged", () => {
  const SECRET_UA = "SecretAgent/9 jane@example.test";
  const failing = async () => {
    throw new Error(
      `boom ${SECRET_UA} https://shop.test/?token=abc referer https://google.com/?q=private`,
    );
  };
  const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

  it("recordRender failure logs only the constant tags", async () => {
    recordRender(
      new Request("https://shop.test/?token=abc", {
        headers: {
          "user-agent": `${SECRET_UA} Mozilla Chrome/1`,
          referer: "https://google.com/?q=private",
        },
      }),
      new Response("<html></html>", { headers: { "content-type": "text/html" } }),
      failing,
    );
    await flush();
    expect(logged.calls).toEqual([["shop_analytics", "count_failed"]]);
  });

  it("addToBag failure logs only the constant tags", async () => {
    const cart = {
      ok: true,
      cart: { items: [{ variantId: "v", productId: "11111111-1111-4111-8111-111111111111" }] },
    };
    await countAddToBag("m", "v", cart as never, failing);
    expect(logged.calls).toEqual([["shop_analytics", "count_failed"]]);
    expect(JSON.stringify(logged.calls)).not.toMatch(/Secret|token|private|jane/);
  });
});

describe("NB-06 add to bag is not awaited", () => {
  const text = read("src/lib/site/shop/cart.functions.ts");
  it("counts through runInBackground only", () => {
    expect(text).toMatch(
      /runInBackground\(\s*\(\)\s*=>\s*Promise\.all\(\[\s*countAddToBag\([^)]*\),\s*countAddToBagCountry\(/,
    );
    expect(text).not.toMatch(/await\s+countAddToBag/);
    expect(text).not.toMatch(/await\s+runInBackground/);
    expect(text.match(/runInBackground\(/g)).toHaveLength(2);
    expect(text.match(/countAddToBag\(/g)).toHaveLength(1);
    expect(text.match(/countAddToBagCountry\(/g)).toHaveLength(1);
  });
  it("requestOrNull swallows a getRequest failure", () => {
    expect(text).toMatch(
      /const requestOrNull[\s\S]*?try \{\s*return getRequest\(\);\s*\} catch \{\s*return null;/,
    );
  });
});

describe("NB-09 account gate counters are background only", () => {
  const cart = read("src/lib/site/shop/cart.functions.ts");
  const gate = read("src/lib/site/shop/checkout-gate.functions.ts");
  it("done is counted in the background inside the claim, after the claim outcome", () => {
    expect(cart).toMatch(
      /data\.viaGate && cartToken && outcome\.ok && outcome\.cart[\s\S]*?runInBackground\(\s*async\s*\(\)\s*=>\s*countAccountGateDone\(/,
    );
    expect(cart).not.toMatch(/await\s+countAccountGate/);
  });
  it("seen runs in the background, same origin, with a rate limit, and is never awaited", () => {
    expect(gate).toMatch(/isSameOrigin\(\)/);
    expect(gate).toMatch(/runInBackground\(async \(\) => \{/);
    expect(gate).toMatch(/allowed\(/);
    expect(gate.match(/runInBackground\(/g)).toHaveLength(1);
    expect(gate).not.toMatch(/await\s+runInBackground/);
  });
  it("neither touches checkout start, webhooks or an identifier", () => {
    for (const text of [cart, gate]) expect(text).not.toMatch(/startCheckout|webhook/i);
    expect(gate).not.toMatch(/account-cookie|readAccountToken|sessionHash|userAgent|user-agent/i);
  });
});

describe("NB-08 start.ts middleware wiring", () => {
  const text = read("src/start.ts");
  const block = text.slice(
    text.indexOf("const renderCountMiddleware"),
    text.indexOf("const errorMiddleware"),
  );
  it("exits before any await for non-countable requests", () => {
    const exit = block.indexOf("return next();");
    expect(exit).toBeGreaterThan(-1);
    expect(exit).toBeLessThan(block.indexOf("await"));
    expect(block).toContain(
      "if (!isCountableRequest(handlerType, request.method, pathname)) return next();",
    );
  });
  it("does not await recordRender and returns the same result object", () => {
    expect(block).toMatch(/\n\s+recordRender\(request, result\.response\);/);
    expect(block).not.toMatch(/await\s+recordRender/);
    expect(block).toMatch(/return result;/);
    expect(block).not.toMatch(/\.headers\.(set|append|delete)|new Response|Response\.json/);
  });
  it("runs after maintenance (503 not counted) and uses only the render-count module", () => {
    const list = text.slice(text.indexOf("requestMiddleware: ["));
    expect(list.indexOf("maintenanceMiddleware")).toBeLessThan(
      list.indexOf("renderCountMiddleware"),
    );
    expect(text).toContain('from "@/lib/site/shop/render-count.server"');
  });
});
