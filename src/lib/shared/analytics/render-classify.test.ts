import { describe, expect, it } from "vitest";
import { ISO_COUNTRY_CODES } from "./country-codes";
import {
  classifyActor,
  classifyCountry,
  classifyRender,
  productSlugRefOf,
  type RenderInput,
} from "./render-classify";
import { RENDER_RULE_VERSION, RenderCountryBucket } from "./render-constants";

const BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const PRODUCT = "33333333-3333-4333-8333-333333333333";
const SITE = "https://memoriaprint.test";

const renderRaw = (overrides: Partial<RenderInput> = {}) =>
  classifyRender({
    url: `${SITE}/`,
    userAgent: BROWSER,
    referer: null,
    country: "PT",
    status: 200,
    ...overrides,
  });

const render = (overrides: Partial<RenderInput> = {}) => {
  const event = renderRaw(overrides);
  if (!event) throw new Error("expected an event");
  return event;
};

describe("classifyCountry", () => {
  const table: [string, string | null, string][] = [
    ["assigned PT", "PT", "PT"],
    ["assigned BR", "BR", "BR"],
    ["assigned US", "US", "US"],
    ["unknown bucket", "XX", "XX"],
    ["tor bucket", "T1", "T1"],
    ["missing bucket", "ZZ", "ZZ"],
    ["header missing", null, "ZZ"],
    ["empty", "", "ZZ"],
    ["only whitespace", "   ", "ZZ"],
    ["lowercase", "pt", "ZZ"],
    ["mixed case", "Pt", "ZZ"],
    ["padded", " PT ", "PT"],
    ["three letters", "PTT", "ZZ"],
    ["alpha-3 code", "PRT", "ZZ"],
    ["letter and digit", "P1", "ZZ"],
    ["digits", "12", "ZZ"],
    ["unassigned pair", "AA", "ZZ"],
    ["user-assigned XK", "XK", "ZZ"],
    ["lowercase bucket", "t1", "ZZ"],
    ["extra junk", "PT, FR", "ZZ"],
    ["trailing junk", "PT;drop", "ZZ"],
    ["inner whitespace", "P T", "ZZ"],
    ["newline injection", "PT\nFR", "ZZ"],
  ];
  it.each(table)("%s", (_name, raw, expected) => {
    expect(classifyCountry(raw)).toBe(expected);
  });

  it("holds every officially assigned alpha-2 code and only well-formed ones", () => {
    expect(ISO_COUNTRY_CODES.size).toBe(249);
    for (const code of ISO_COUNTRY_CODES) expect(code).toMatch(/^[A-Z]{2}$/);
    for (const code of ["PT", "BR", "ES", "FR", "DE", "GB", "US", "AX", "SS", "CW", "SX", "BQ"])
      expect(ISO_COUNTRY_CODES.has(code)).toBe(true);
    for (const bucket of Object.values(RenderCountryBucket))
      expect(ISO_COUNTRY_CODES.has(bucket)).toBe(false);
  });
});

describe("classifyActor", () => {
  const table: [string, string | null, string][] = [
    [
      "ChatGPT-User",
      "Mozilla/5.0 AppleWebKit/537.36 (compatible; ChatGPT-User/1.0)",
      "ai_user_fetch",
    ],
    ["Claude-User", "Mozilla/5.0 (compatible; Claude-User/1.0)", "ai_user_fetch"],
    ["Perplexity-User", "Mozilla/5.0 (compatible; Perplexity-User/1.0)", "ai_user_fetch"],
    ["GPTBot", "Mozilla/5.0 (compatible; GPTBot/1.1)", "ai_crawler"],
    ["OAI-SearchBot", "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)", "ai_crawler"],
    ["ClaudeBot", "Mozilla/5.0 (compatible; ClaudeBot/1.0)", "ai_crawler"],
    ["anthropic-ai", "anthropic-ai", "ai_crawler"],
    ["PerplexityBot", "Mozilla/5.0 (compatible; PerplexityBot/1.0)", "ai_crawler"],
    ["CCBot", "CCBot/2.0 (https://commoncrawl.org/faq/)", "ai_crawler"],
    ["Bytespider", "Mozilla/5.0 (compatible; Bytespider)", "ai_crawler"],
    ["Amazonbot", "Mozilla/5.0 (compatible; Amazonbot/0.1)", "ai_crawler"],
    [
      "Googlebot",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "search_bot",
    ],
    ["bingbot", "Mozilla/5.0 (compatible; bingbot/2.0)", "search_bot"],
    ["Applebot", "Mozilla/5.0 (Macintosh) Applebot/0.1", "search_bot"],
    ["DuckDuckBot", "DuckDuckBot/1.1", "search_bot"],
    ["YandexBot", "Mozilla/5.0 (compatible; YandexBot/3.0)", "search_bot"],
    ["Baiduspider", "Mozilla/5.0 (compatible; Baiduspider/2.0)", "search_bot"],
    ["mixed case", "mozilla/5.0 GPTBOT/1.1", "ai_crawler"],
    ["generic bot", "Mozilla/5.0 SomethingBot/1.0", "automated_unknown"],
    ["curl", "curl/8.4.0", "automated_unknown"],
    ["python-requests", "python-requests/2.31", "automated_unknown"],
    ["go-http-client", "Go-http-client/1.1", "automated_unknown"],
    ["headless", "Mozilla/5.0 HeadlessChrome/126.0", "automated_unknown"],
    ["empty", "", "automated_unknown"],
    ["blank", "   ", "automated_unknown"],
    ["missing", null, "automated_unknown"],
    ["browser", BROWSER, "likely_human"],
    [
      "mobile safari",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      "likely_human",
    ],
    [
      "firefox",
      "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
      "likely_human",
    ],
  ];

  it.each(table)("%s", (_label, agent, expected) => {
    expect(classifyActor(agent)).toBe(expected);
  });
});

describe("source classes", () => {
  const source = (referer: string | null, query = "") =>
    render({ url: `${SITE}/${query}`, referer });

  it("direct without referer or utm", () => {
    expect(source(null)).toMatchObject({ source: "direct", refHost: "" });
  });

  it("invalid referer is direct", () => {
    expect(source("not a url")).toMatchObject({ source: "direct", refHost: "" });
    expect(source("javascript:alert(1)")).toMatchObject({ source: "direct", refHost: "" });
  });

  it("same host is internal, ignoring www", () => {
    expect(source(`${SITE}/pt/print/x`).source).toBe("internal");
    expect(source("https://www.memoriaprint.test/").source).toBe("internal");
  });

  it.each([
    ["https://www.google.com/search?q=secret", "search", "google.com"],
    ["https://www.bing.com/", "search", "bing.com"],
    ["https://m.facebook.com/l.php?u=x", "social", "facebook.com"],
    ["https://chatgpt.com/c/abc", "ai_assistant", "chatgpt.com"],
    ["https://claude.ai/chat/abc", "ai_assistant", "claude.ai"],
    ["https://gemini.google.com/app", "ai_assistant", "gemini.google.com"],
    ["https://mail.google.com/mail/u/0", "messaging", "mail.google.com"],
  ])("%s", (referer, expectedSource, expectedHost) => {
    expect(source(referer)).toMatchObject({ source: expectedSource, refHost: expectedHost });
  });

  it("unknown host is referral and the host is dropped", () => {
    expect(source("https://blog.example.org/post")).toMatchObject({
      source: "referral",
      refHost: "",
    });
  });

  it("does not match a spoofed suffix", () => {
    expect(source("https://facebook.com.evil.test/")).toMatchObject({
      source: "referral",
      refHost: "",
    });
    expect(source("https://notfacebook.com/")).toMatchObject({ source: "referral", refHost: "" });
  });

  it("utm medium cpc or paid is paid and drops the host", () => {
    expect(source("https://www.google.com/", "?utm_medium=cpc")).toMatchObject({
      source: "paid",
      refHost: "",
    });
    expect(source(null, "?utm_medium=PAID").source).toBe("paid");
  });

  it("utm email or messaging source is messaging", () => {
    expect(source(null, "?utm_medium=email").source).toBe("messaging");
    expect(source(null, "?utm_source=whatsapp").source).toBe("messaging");
    expect(source(null, "?utm_source=newsletter").source).toBe("messaging");
  });

  it("utm ai source without referer is ai_assistant with no host", () => {
    expect(source(null, "?utm_source=chatgpt")).toMatchObject({
      source: "ai_assistant",
      refHost: "",
    });
  });

  it.each([
    ["https://www.google.fr/", "search", "google.com"],
    ["https://www.google.co.uk/", "search", "google.com"],
    ["https://www.pinterest.fr/pin/1", "social", "pinterest.com"],
    ["https://br.pinterest.com/pin/1", "social", "pinterest.com"],
    ["https://pin.it/abc", "social", "pin.it"],
    ["https://l.instagram.com/?u=x", "social", "instagram.com"],
    ["https://lnkd.in/x", "social", "lnkd.in"],
    ["https://search.brave.com/", "search", "search.brave.com"],
  ])("wider hosts: %s", (referer, expectedSource, expectedHost) => {
    expect(source(referer)).toMatchObject({ source: expectedSource, refHost: expectedHost });
  });

  it("does not treat lookalike google or pinterest hosts as search or social", () => {
    expect(source("https://google.evil.test/").source).toBe("referral");
    expect(source("https://notpinterest.com/").source).toBe("referral");
  });

  it("maps utm_source=chatgpt.com to the chatgpt value and ai_assistant", () => {
    expect(source(null, "?utm_source=chatgpt.com")).toMatchObject({
      source: "ai_assistant",
      utmSource: "chatgpt",
    });
  });

  it("utm social source or medium without referer is social", () => {
    expect(source(null, "?utm_source=instagram").source).toBe("social");
    expect(source(null, "?utm_source=ig").utmSource).toBe("instagram");
    expect(source(null, "?utm_medium=social").source).toBe("social");
    expect(source(null, "?utm_source=google").source).toBe("search");
  });

  it.each([
    ["Mozilla/5.0 (iPhone) AppleWebKit/605 Instagram 300.0 (iPhone14,2)", "instagram.com"],
    ["Mozilla/5.0 (Linux; Android 13) [FB_IAB/FB4A;FBAV/450.0]", "facebook.com"],
    ["Mozilla/5.0 (iPhone) musical_ly_32.0", "tiktok.com"],
  ])("in-app browser without referer is social: %s", (userAgent, host) => {
    expect(render({ referer: null, userAgent })).toMatchObject({ source: "social", refHost: host });
  });

  it("in-app agent does not override a real referer", () => {
    const event = render({
      referer: "https://www.google.com/",
      userAgent: "Mozilla/5.0 Instagram 300.0",
    });
    expect(event).toMatchObject({ source: "search", refHost: "google.com" });
  });

  it("bots never keep a host", () => {
    const event = render({
      userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)",
      referer: "https://www.google.com/",
    });
    expect(event).toMatchObject({ actor: "search_bot", source: "search", refHost: "" });
  });
});

describe("utm allowlist", () => {
  const utm = (query: string, userAgent: string | null = BROWSER) =>
    render({ url: `${SITE}/${query}`, userAgent });

  it("keeps allowlisted values lowercased", () => {
    expect(utm("?utm_source=Google&utm_medium=Organic")).toMatchObject({
      utmSource: "google",
      utmMedium: "organic",
    });
  });

  it("maps hostile or unknown values to other", () => {
    expect(utm("?utm_source=<script>&utm_medium=" + "x".repeat(200))).toMatchObject({
      utmSource: "other",
      utmMedium: "other",
    });
    expect(utm("?utm_source=a%20b%2Fc")).toMatchObject({ utmSource: "other" });
  });

  it("is empty when absent and ignores campaign, term and content", () => {
    const event = utm("?utm_campaign=jane-doe&utm_term=secret&utm_content=x");
    expect(event).toMatchObject({ utmSource: "", utmMedium: "" });
    expect(JSON.stringify(event)).not.toMatch(/jane|secret/);
  });

  it("is empty for bots", () => {
    expect(
      utm("?utm_source=google&utm_medium=cpc", "Mozilla/5.0 (compatible; GPTBot/1.1)"),
    ).toMatchObject({ utmSource: "", utmMedium: "" });
  });
});

describe("kind, language and ids", () => {
  const kind = (path: string, status = 200) => render({ url: `${SITE}${path}`, status });

  it("maps templates", () => {
    expect(kind("/").kind).toBe("home");
    expect(kind("/pt/colecao")).toMatchObject({ kind: "collection_index", language: "pt" });
    expect(kind("/en/collection/summer-2027")).toMatchObject({
      kind: "collection",
      language: "en",
      collectionSlug: "summer-2027",
    });
    expect(kind(`/pt/print/${PRODUCT}`)).toMatchObject({
      kind: "product",
      language: "pt",
      productId: PRODUCT,
    });
    expect(kind("/pt/sacola").kind).toBe("noindex");
    expect(kind("/en/checkout").kind).toBe("noindex");
    expect(kind("/es/cuenta/entrar").kind).toBe("noindex");
    expect(kind("/about-us").kind).toBe("cms_page");
    expect(kind("/pt/print/nope", 404).kind).toBe("not_found");
    expect(kind("/pt/print/nope")).toMatchObject({ kind: "product", productId: null });
    expect(kind("/x", 500).kind).toBe("other");
  });

  it("classifies a slug path as a product view without an id and keeps the legacy uuid", () => {
    expect(kind("/en/print/blue-sea")).toMatchObject({
      kind: "product",
      language: "en",
      productId: null,
    });
    expect(kind(`/es/print/${PRODUCT.toUpperCase()}`)).toMatchObject({
      kind: "product",
      productId: PRODUCT,
    });
  });

  it("extracts only a slug reference from a product path", () => {
    expect(productSlugRefOf(`${SITE}/en/print/Blue-Sea?x=1`)).toEqual({
      language: "en",
      slug: "blue-sea",
    });
    expect(productSlugRefOf(`${SITE}/pt/print/${PRODUCT}`)).toBeNull();
    expect(productSlugRefOf(`${SITE}/pt/print/bad%20slug`)).toBeNull();
    expect(productSlugRefOf(`${SITE}/fr/print/blue-sea`)).toBeNull();
    expect(productSlugRefOf(`${SITE}/pt/colecao/blue-sea`)).toBeNull();
    expect(productSlugRefOf("not a url")).toBeNull();
  });

  it("nulls an invalid slug and defaults language", () => {
    expect(kind("/pt/colecao/Bad%20Slug").collectionSlug).toBeNull();
    expect(kind("/").language).toBe("und");
  });

  it("normalises country", () => {
    expect(render({ country: "PT" }).country).toBe("PT");
    expect(render({ country: "pt" }).country).toBe("ZZ");
    expect(render({ country: "T1" }).country).toBe("T1");
    expect(render({ country: "XX" }).country).toBe("XX");
    expect(render({ country: null }).country).toBe("ZZ");
  });

  it("stamps the rule version and rejects an invalid url", () => {
    expect(render().ruleVersion).toBe(RENDER_RULE_VERSION);
    expect(renderRaw({ url: "not a url" })).toBeNull();
  });
});

describe("city", () => {
  it("classifies the optional city input", () => {
    expect(render({ city: "São Paulo" }).city).toBe("São Paulo");
    expect(render({ city: "<b>" }).city).toBe("~unknown");
    expect(render({ city: 12 }).city).toBe("~unknown");
    expect(render().city).toBe("~unknown");
  });
});

describe("egress", () => {
  it("returns only the allowed keys and never raw inputs", () => {
    const event = render({
      url: `${SITE}/pt/print/${PRODUCT}?utm_source=google&email=a@b.test&token=abc123`,
      referer: "https://www.google.com/search?q=private-term",
      userAgent: BROWSER,
    });
    expect(Object.keys(event).sort()).toEqual(
      [
        "kind",
        "country",
        "city",
        "language",
        "productId",
        "collectionSlug",
        "actor",
        "source",
        "refHost",
        "utmSource",
        "utmMedium",
        "ruleVersion",
      ].sort(),
    );
    const text = JSON.stringify(event);
    for (const leak of ["private-term", "a@b.test", "abc123", "Mozilla", "search?q", "https://"]) {
      expect(text).not.toContain(leak);
    }
    expect(event.refHost).toMatch(/^[a-z0-9.-]{1,60}$/);
  });
});
