import { describe, expect, it } from "vitest";
import { createEcbFxProvider } from "@/lib/shared/fx/ecb/ecb-provider.server";
import { decimalToMicro, mapEcbDaily } from "@/lib/shared/fx/ecb/mapping";
import { FxError, FxErrorCode } from "@/lib/shared/fx/errors";
import { createFakeFxProvider } from "@/lib/shared/fx/fake";

const feed = (cubes: string, time = "2026-12-05") =>
  `<?xml version="1.0"?><gesmes:Envelope xmlns:gesmes="x" xmlns="y"><Cube><Cube time='${time}'>${cubes}</Cube></Cube></gesmes:Envelope>`;

const GOOD = feed(
  "<Cube currency='USD' rate='1.0850'/><Cube currency='GBP' rate='0.84123'/><Cube currency='JPY' rate='163.4567891'/>",
);
const query = { base: "EUR", quotes: ["USD", "GBP"] };

const expectCode = (run: () => unknown, code: string) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(FxError);
    expect((error as FxError).code).toBe(code);
    return;
  }
  throw new Error("expected FxError");
};

describe("decimalToMicro", () => {
  it("converts with string math", () => {
    expect(decimalToMicro("1.0850")).toBe(1_085_000);
    expect(decimalToMicro("163")).toBe(163_000_000);
    expect(decimalToMicro("0.000001")).toBe(1);
  });

  it("rounds half up on the seventh decimal", () => {
    expect(decimalToMicro("1.2345674")).toBe(1_234_567);
    expect(decimalToMicro("1.2345675")).toBe(1_234_568);
    expect(decimalToMicro("0.9999995")).toBe(1_000_000);
  });

  it("rejects malformed, zero and negative values", () => {
    for (const value of ["", "abc", "1,5", "-1.0", "1e3", "0", "0.0000001", ".5", "1."]) {
      expectCode(() => decimalToMicro(value), FxErrorCode.UnexpectedResponse);
    }
  });
});

describe("mapEcbDaily", () => {
  it("maps the requested currencies", () => {
    expect(mapEcbDaily(GOOD, query)).toEqual({
      source: "ecb",
      asOf: "2026-12-05T00:00:00.000Z",
      rates: [
        { base: "EUR", quote: "USD", rateMicro: 1_085_000 },
        { base: "EUR", quote: "GBP", rateMicro: 841_230 },
      ],
      missing: [],
    });
  });

  it("reports missing currencies instead of inventing a rate", () => {
    const batch = mapEcbDaily(GOOD, { base: "EUR", quotes: ["USD", "BRL", "EUR"] });
    expect(batch.rates.map((item) => item.quote)).toEqual(["USD"]);
    expect(batch.missing).toEqual(["BRL"]);
  });

  it("fails closed on malformed input", () => {
    const bad = [
      "",
      "not xml",
      feed(""),
      feed("<Cube currency='USD' rate='abc'/>"),
      feed("<Cube currency='USD' rate='0'/>"),
      feed("<Cube currency='usd' rate='1.1'/>"),
      feed("<Cube currency='USD' rate='1.1'/><Cube currency='USD' rate='1.2'/>"),
      feed("<Cube currency='EUR' rate='1'/>"),
      feed("<Cube currency='USD' rate='1.1'/>", "2026-13-45"),
      feed("<Cube currency='USD' rate='1.1'/>", "yesterday"),
      `${feed("<Cube currency='USD' rate='1.1'/>")}${feed("<Cube currency='GBP' rate='0.8'/>")}`,
    ];
    for (const body of bad) {
      expectCode(() => mapEcbDaily(body, query), FxErrorCode.UnexpectedResponse);
    }
  });

  it("only supports the EUR base", () => {
    expectCode(
      () => mapEcbDaily(GOOD, { base: "USD", quotes: ["GBP"] }),
      FxErrorCode.UnsupportedBase,
    );
  });
});

describe("ecb provider", () => {
  const respond =
    (body: string, status = 200) =>
    async () =>
      new Response(body, { status });

  it("fetches through the injected fetch only", async () => {
    const urls: string[] = [];
    const provider = createEcbFxProvider({
      url: "https://fx.test/daily",
      fetch: async (input) => {
        urls.push(input);
        return new Response(GOOD);
      },
    });
    const batch = await provider.fetchRates(query);
    expect(urls).toEqual(["https://fx.test/daily"]);
    expect(batch.rates).toHaveLength(2);
  });

  it("maps transport and status failures", async () => {
    const failing = createEcbFxProvider({
      fetch: async () => {
        throw new Error("offline");
      },
    });
    await expect(failing.fetchRates(query)).rejects.toMatchObject({ code: FxErrorCode.Network });
    await expect(
      createEcbFxProvider({ fetch: respond("x", 503) }).fetchRates(query),
    ).rejects.toMatchObject({
      code: FxErrorCode.Unavailable,
    });
    await expect(
      createEcbFxProvider({ fetch: respond("x", 404) }).fetchRates(query),
    ).rejects.toMatchObject({
      code: FxErrorCode.UnexpectedResponse,
    });
    await expect(
      createEcbFxProvider({ fetch: respond("") }).fetchRates(query),
    ).rejects.toMatchObject({
      code: FxErrorCode.UnexpectedResponse,
    });
  });
});

describe("fake fx provider", () => {
  it("returns configured rates and reports missing ones", async () => {
    const fake = createFakeFxProvider({ rates: { USD: 1_100_000 } });
    const batch = await fake.fetchRates({ base: "EUR", quotes: ["USD", "GBP"] });
    expect(batch.rates).toEqual([{ base: "EUR", quote: "USD", rateMicro: 1_100_000 }]);
    expect(batch.missing).toEqual(["GBP"]);
    expect(fake.calls).toHaveLength(1);
  });

  it("can fail on demand", async () => {
    const fake = createFakeFxProvider({ rates: {}, failure: FxErrorCode.Timeout });
    await expect(fake.fetchRates(query)).rejects.toMatchObject({ code: FxErrorCode.Timeout });
  });
});
