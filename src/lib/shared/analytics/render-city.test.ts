import { describe, expect, it } from "vitest";
import { classifyCity, cityOfRequest, countryFromPlatform } from "./render-city";

const UNKNOWN = "~unknown";

const requestWith = (cf: unknown, headers: Record<string, string> = {}) =>
  Object.assign(new Request("https://shop.test/", { headers }), { cf });

describe("classifyCity", () => {
  it.each([
    ["Lisboa", "Lisboa"],
    ["São Paulo", "São Paulo"],
    ["Saint-Denis", "Saint-Denis"],
    ["L'Aquila", "L'Aquila"],
    ["St. Louis", "St. Louis"],
    ["  Porto  ", "Porto"],
    ["New   York", "New York"],
    ["São Paulo", "São Paulo"],
    ["東京", "東京"],
    ["القاهرة", "القاهرة"],
  ])("keeps %j as %j", (raw, expected) => {
    expect(classifyCity(raw)).toBe(expected);
  });

  it.each([
    [null],
    [undefined],
    [42],
    [{}],
    [["Lisboa"]],
    [""],
    ["   "],
    ["a".repeat(61)],
    ["Lisboa 2"],
    ["a/b"],
    ["<script>"],
    ["https://evil.test"],
    ["user@example.test"],
    ["Lisboa\u0000"],
    ["Lisboa😀"],
    ["~other"],
    ["-Lisboa"],
  ])("maps %j to the unknown bucket", (raw) => {
    expect(classifyCity(raw)).toBe(UNKNOWN);
  });

  it("counts length in code points", () => {
    const astral = String.fromCodePoint(0x20000).repeat(60);
    expect(classifyCity(astral)).toBe(astral);
    expect(classifyCity(`${astral}a`)).toBe(UNKNOWN);
  });

  it("accepts exactly 60 characters", () => {
    expect(classifyCity("a".repeat(60))).toBe("a".repeat(60));
  });
});

describe("cityOfRequest", () => {
  it("reads cf.city and ignores a client-sent city header", () => {
    expect(cityOfRequest(requestWith({ city: "Porto" }, { "cf-ipcity": "Lisboa" }))).toBe("Porto");
  });

  it("returns the unknown bucket when cf has no usable city, never the header", () => {
    const headers = { "cf-ipcity": "Lisboa" };
    expect(cityOfRequest(requestWith(undefined, headers))).toBe(UNKNOWN);
    expect(cityOfRequest(requestWith({}, headers))).toBe(UNKNOWN);
    expect(cityOfRequest(requestWith({ city: "  " }, headers))).toBe(UNKNOWN);
    expect(cityOfRequest(requestWith({ city: 7 }, headers))).toBe(UNKNOWN);
    expect(cityOfRequest(requestWith(null, headers))).toBe(UNKNOWN);
  });

  it("returns the unknown bucket when nothing is present", () => {
    expect(cityOfRequest(requestWith(undefined))).toBe(UNKNOWN);
  });

  it("reads only the city field of cf", () => {
    const reads: (string | symbol)[] = [];
    const cf = new Proxy(
      { city: "Porto", region: "Porto", postalCode: "4000", latitude: "1", timezone: "UTC" },
      {
        get(target, key, receiver) {
          reads.push(key);
          return Reflect.get(target, key, receiver);
        },
      },
    );
    expect(cityOfRequest(requestWith(cf))).toBe("Porto");
    expect(reads).toEqual(["city"]);
  });
});

describe("Vercel geo headers", () => {
  it("reads the url-encoded city when cf has none", () => {
    const headers = { "x-vercel-ip-city": "S%C3%A3o%20Paulo" };
    expect(cityOfRequest(requestWith(undefined, headers))).toBe("São Paulo");
  });

  it("prefers cf.city over the header", () => {
    const headers = { "x-vercel-ip-city": "Lisboa" };
    expect(cityOfRequest(requestWith({ city: "Porto" }, headers))).toBe("Porto");
  });

  it("returns the unknown bucket for a malformed encoded city", () => {
    expect(cityOfRequest(requestWith(undefined, { "x-vercel-ip-city": "%E0%A4%A" }))).toBe(UNKNOWN);
  });

  it("reads the country from the Vercel header, then from cf", () => {
    expect(countryFromPlatform(requestWith(undefined, { "x-vercel-ip-country": "PT" }))).toBe("PT");
    expect(countryFromPlatform(requestWith({ country: "BR" }))).toBe("BR");
    expect(countryFromPlatform(requestWith(undefined))).toBeNull();
  });
});
