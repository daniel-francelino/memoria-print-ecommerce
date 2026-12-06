import { describe, expect, it } from "vitest";
import { classifyActor, classifyRender, type RenderInput } from "./render-classify";
import { RenderActor, RENDER_HOST_SOURCES } from "./render-constants";
import { AI_ASSISTANT_HOSTS, MESSAGING_HOSTS, SEARCH_HOSTS, SOCIAL_HOSTS } from "./render-rules";

const BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const SITE = "https://memoriaprint.test";
const PRODUCT = "33333333-3333-4333-8333-333333333333";

const render = (overrides: Partial<RenderInput> = {}) => {
  const event = classifyRender({
    url: `${SITE}/`,
    userAgent: BROWSER,
    referer: null,
    country: "PT",
    status: 200,
    ...overrides,
  });
  if (!event) throw new Error("expected an event");
  return event;
};

const fromReferer = (referer: string | null, query = "", base = SITE) =>
  render({ url: `${base}/${query}`, referer });

describe("PR-07 referer shapes", () => {
  it("drops credentials, port, case and trailing dot", () => {
    expect(fromReferer("https://user:pw@WWW.GOOGLE.COM.:8443/x")).toMatchObject({
      source: "search",
      refHost: "google.com",
    });
  });

  it("does not throw or keep punycode, huge or non-http referers", () => {
    expect(fromReferer("https://xn--e1afmkfd.xn--p1ai/")).toMatchObject({
      source: "referral",
      refHost: "",
    });
    expect(fromReferer("https://www.google.com/" + "a".repeat(10000)).refHost).toBe("google.com");
    expect(fromReferer(`https://${"a".repeat(10000)}.com/`)).toMatchObject({ refHost: "" });
    for (const scheme of ["data:text/html,x", "ftp://google.com/", "file:///etc/passwd"]) {
      expect(fromReferer(scheme)).toMatchObject({ source: "direct", refHost: "" });
    }
  });
});

describe("CL-04 actor precedence", () => {
  it.each([
    ["ChatGPT-User GPTBot", RenderActor.AiUserFetch],
    ["GPTBot Googlebot", RenderActor.AiCrawler],
    ["Googlebot generic bot", RenderActor.SearchBot],
    ["something bot", RenderActor.AutomatedUnknown],
  ])("%s", (agent, expected) => {
    expect(classifyActor(agent)).toBe(expected);
  });
});

describe("CL-06 to CL-09 pinned behaviour", () => {
  it("accepts common human agents", () => {
    for (const agent of [
      "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/126.0 Safari/537.36 Edg/126.0",
      "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]",
    ]) {
      expect(classifyActor(agent)).toBe(RenderActor.LikelyHuman);
    }
  });

  it("known false positives: any agent containing a generic token is automated", () => {
    expect(classifyActor("Mozilla/5.0 (Linux; Android 9; Cubot P40) Chrome/90 Mobile")).toBe(
      RenderActor.AutomatedUnknown,
    );
    expect(classifyActor("Mozilla/5.0 Chrome/126 (curl-shop-browser)")).toBe(
      RenderActor.AutomatedUnknown,
    );
  });

  it("preview and audit tools", () => {
    expect(classifyActor("facebookexternalhit/1.1")).toBe(RenderActor.LikelyHuman);
    expect(classifyActor("WhatsApp/2.23.20")).toBe(RenderActor.LikelyHuman);
    expect(classifyActor("Mozilla/5.0 (compatible; Yahoo! Slurp)")).toBe(RenderActor.LikelyHuman);
    expect(classifyActor("Slackbot-LinkExpanding 1.0")).toBe(RenderActor.AutomatedUnknown);
    expect(classifyActor("Mozilla/5.0 (compatible; Google-InspectionTool/1.0)")).toBe(
      RenderActor.LikelyHuman,
    );
  });

  it("returns a class for huge, control and non-ascii agents", () => {
    for (const agent of ["x".repeat(10000), "a\u0000b\u0007c\r\n", "Mozilla/5.0 ção \u{1F600}"]) {
      expect(Object.values(RenderActor)).toContain(classifyActor(agent));
    }
  });

  it("a bot spoofing a browser agent is counted as human (documented limit)", () => {
    expect(classifyActor(BROWSER)).toBe(RenderActor.LikelyHuman);
  });
});

describe("CL-11 internal", () => {
  it("matches port, case and www on either side, but not subdomains", () => {
    expect(fromReferer("https://MEMORIAPRINT.test:8443/x").source).toBe("internal");
    expect(
      fromReferer("https://memoriaprint.test/", "", "https://www.memoriaprint.test").source,
    ).toBe("internal");
    expect(fromReferer("https://blog.memoriaprint.test/")).toMatchObject({
      source: "referral",
      refHost: "",
    });
  });
});

describe("CL-13 every host constant", () => {
  const groups: [string, readonly string[]][] = [
    ["ai_assistant", AI_ASSISTANT_HOSTS],
    ["messaging", MESSAGING_HOSTS],
    ["search", SEARCH_HOSTS],
    ["social", SOCIAL_HOSTS],
  ];
  const cases = groups.flatMap(([source, hosts]) =>
    hosts.flatMap((host) => [
      [source, host, `https://${host}/p`],
      [source, host, `https://www.${host}/p`],
      [source, host, `https://sub.${host}/p`],
    ]),
  );

  it.each(cases)("%s %s via %s", (source, host, referer) => {
    expect(fromReferer(referer)).toMatchObject({ source, refHost: host });
  });

  it("no host is listed in two groups", () => {
    const all = groups.flatMap(([, hosts]) => hosts);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("CL-15 spoof shapes", () => {
  it.each([
    "https://facebook.com@evil.test/",
    "https://evil.test/#facebook.com",
    "https://evil.test/?r=https://facebook.com",
    "https://gemini.google.com.evil.test/",
    "https://evilfacebook.com/",
    "https://facebook.com-evil.test/",
  ])("%s is a referral with no host", (referer) => {
    expect(fromReferer(referer)).toMatchObject({ source: "referral", refHost: "" });
  });

  it("true hosts still match with trailing dot and explicit default port", () => {
    expect(fromReferer("https://facebook.com./")).toMatchObject({
      source: "social",
      refHost: "facebook.com",
    });
    expect(fromReferer("https://FACEBOOK.COM:443/")).toMatchObject({
      source: "social",
      refHost: "facebook.com",
    });
  });
});

describe("CL-18 precedence", () => {
  it("ai utm with a search referer keeps the referer class", () => {
    expect(fromReferer("https://www.google.com/", "?utm_source=chatgpt")).toMatchObject({
      source: "search",
      refHost: "google.com",
    });
  });
  it("messaging utm beats a social referer and drops the host", () => {
    expect(fromReferer("https://facebook.com/", "?utm_source=whatsapp")).toMatchObject({
      source: "messaging",
      refHost: "",
    });
  });
  it("paid beats an ai referer and drops the host", () => {
    expect(fromReferer("https://chatgpt.com/", "?utm_medium=cpc")).toMatchObject({
      source: "paid",
      refHost: "",
    });
  });
  it("an internal referer wins over utm", () => {
    expect(fromReferer(`${SITE}/x`, "?utm_medium=cpc").source).toBe("internal");
  });
});

describe("PR-12 ids and slugs", () => {
  const kind = (path: string) => render({ url: `${SITE}${path}` });

  it("takes the first of duplicate utm_source and never the raw value", () => {
    expect(render({ url: `${SITE}/?utm_source=google&utm_source=<x>` }).utmSource).toBe("google");
  });
  it("nulls an 81-char slug and keeps 80", () => {
    expect(kind(`/pt/collection/${"a".repeat(81)}`).collectionSlug).toBeNull();
    expect(kind(`/pt/collection/${"a".repeat(80)}`).collectionSlug).toBe("a".repeat(80));
  });
  it("lower-cases an upper-case uuid", () => {
    expect(kind(`/pt/print/${PRODUCT.toUpperCase()}`).productId).toBe(PRODUCT);
  });
  it("nulls ids on traversal and empty product paths", () => {
    for (const path of [
      "/pt/collection/%2e%2e",
      "/pt/print/",
      "/pt/print/%2e%2e",
      "/pt/print/..%2f",
    ]) {
      const event = kind(path);
      expect(event.productId).toBeNull();
      expect(event.collectionSlug).toBeNull();
    }
  });
});

describe("PR-13 TS matches the SQL human-only constraints", () => {
  const agents = [BROWSER, "Googlebot/2.1", "GPTBot/1.1", "ChatGPT-User/1.0", "curl/8", "", null];
  const referers = [
    null,
    "https://www.google.com/",
    "https://facebook.com/",
    "https://chatgpt.com/",
    "https://wa.me/",
    "https://evil.test/",
    SITE + "/",
    "junk",
  ];
  const queries = [
    "",
    "?utm_source=google",
    "?utm_medium=cpc",
    "?utm_source=<x>&utm_medium=email",
    "?utm_source=chatgpt",
  ];

  it("host or utm non-empty implies a human, and a host implies a host-bearing source", () => {
    for (const userAgent of agents)
      for (const referer of referers)
        for (const query of queries) {
          const event = render({ url: `${SITE}/${query}`, userAgent, referer });
          const label = JSON.stringify({ userAgent, referer, query, event });
          const human = event.actor === RenderActor.LikelyHuman;
          if (event.refHost !== "") {
            expect(human, label).toBe(true);
            expect(RENDER_HOST_SOURCES, label).toContain(event.source);
            expect(event.refHost, label).toMatch(/^[a-z0-9.-]{1,60}$/);
          }
          if (event.utmSource !== "" || event.utmMedium !== "") expect(human, label).toBe(true);
        }
  });
});
