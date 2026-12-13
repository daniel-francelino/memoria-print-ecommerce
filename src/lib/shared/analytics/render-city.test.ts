import { describe, expect, it } from "vitest";
import { classifyCity, cityOfRequest } from "./render-city";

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
