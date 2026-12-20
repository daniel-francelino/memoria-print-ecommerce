import { describe, expect, it } from "vitest";
import { COUNTRY_BUCKET_LABEL } from "@/lib/analytics/overview/analytics-texts";
import { SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import { VisitorGroup } from "@/lib/analytics/overview/country-constants";
import {
  countryCodesOf,
  countryDaySeriesOf,
  countryLabelOf,
  countryNameOf,
  countryRowsOf,
  groupOfActor,
  hasKnownCountryOf,
  interestRowsOf,
  robotCountriesOf,
  storeBagPer100Of,
  topPeopleCountriesOf,
} from "@/lib/analytics/overview/country-derive";
import {
  bagCountryReportSchema,
  trafficReportSchema,
  type TrafficRow,
} from "@/lib/analytics/overview/traffic-types";
import { cellOf } from "@/components/analytics/overview/format";

const row = (
  country_code: string,
  actor: TrafficRow["actor"],
  total: number,
  day = "2027-02-01",
): TrafficRow => ({ day, country_code, kind: "home", actor, total });

describe("groupOfActor", () => {
  it("maps actors to the three groups", () => {
    expect(groupOfActor("likely_human")).toBe(VisitorGroup.Person);
    expect(groupOfActor("search_bot")).toBe(VisitorGroup.Robot);
    expect(groupOfActor("ai_crawler")).toBe(VisitorGroup.Robot);
    expect(groupOfActor("automated_unknown")).toBe(VisitorGroup.Robot);
    expect(groupOfActor("ai_user_fetch")).toBe(VisitorGroup.AiOnRequest);
  });
});

describe("countryRowsOf", () => {
  it("returns nothing for empty data", () => {
    expect(countryRowsOf([])).toEqual([]);
  });

  it("splits by group, keeps AI separate, sums to total and orders by total", () => {
    const rows = [
      row("PT", "likely_human", 30),
      row("PT", "search_bot", 4),
      row("PT", "ai_user_fetch", 2),
      row("BR", "likely_human", 50),
      row("ZZ", "automated_unknown", 1),
    ];
    const result = countryRowsOf(rows);
    expect(result.map((entry) => entry.code)).toEqual(["BR", "PT", "ZZ"]);
    expect(result[1]).toEqual({ code: "PT", person: 30, robot: 4, ai: 2, total: 36 });
  });

  it("breaks ties by code", () => {
    const result = countryRowsOf([row("PT", "likely_human", 5), row("BR", "likely_human", 5)]);
    expect(result.map((entry) => entry.code)).toEqual(["BR", "PT"]);
  });

  it("masks small cells in the display text and keeps zero", () => {
    expect(cellOf(3)).toBe(SMALL_CELL_TEXT);
    expect(cellOf(0)).toBe("0");
    expect(cellOf(5)).toBe("5");
  });
});

describe("topPeopleCountriesOf", () => {
  it("is empty without data", () => {
    expect(topPeopleCountriesOf([])).toEqual([]);
  });

  it("applies the geo minimum, excludes buckets and computes shares of all people", () => {
    const rows = [
      row("PT", "likely_human", 60),
      row("BR", "likely_human", 1),
      row("XX", "likely_human", 100),
      row("FR", "likely_human", 20),
    ];
    const result = topPeopleCountriesOf(rows);
    expect(result.map((entry) => entry.code)).toEqual(["PT", "FR", "BR"]);
    expect(result[0]?.shareBps).toBe(Math.round((60 * 10_000) / 181));
  });

  it("limits to ten", () => {
    const codes = ["AA", "AB", "AC", "AD", "AE", "AF", "AG", "AH", "AI", "AJ", "AK", "AL"];
    const rows = codes.map((code, index) => row(code, "likely_human", 100 - index));
    expect(topPeopleCountriesOf(rows)).toHaveLength(10);
  });
});

describe("robotCountriesOf", () => {
  it("counts only the robot group", () => {
    const rows = [
      row("US", "ai_crawler", 7),
      row("US", "search_bot", 3),
      row("US", "ai_user_fetch", 50),
      row("PT", "likely_human", 99),
      row("DE", "automated_unknown", 2),
    ];
    const result = robotCountriesOf(rows);
    expect(result.map((entry) => [entry.code, entry.renders])).toEqual([
      ["US", 10],
      ["DE", 2],
    ]);
    expect(result[0]?.shareBps).toBe(8333);
  });

  it("is empty without robots", () => {
    expect(robotCountriesOf([row("PT", "likely_human", 5)])).toEqual([]);
  });
});

describe("countryDaySeriesOf", () => {
  const rows = [
    row("PT", "likely_human", 3, "2027-02-02"),
    row("PT", "search_bot", 1, "2027-02-01"),
    row("BR", "likely_human", 9, "2027-02-01"),
  ];

  it("sorts days and covers all countries by default", () => {
    const result = countryDaySeriesOf(rows, null);
    expect(result.map((entry) => entry.day)).toEqual(["2027-02-01", "2027-02-02"]);
    expect(result[0]).toEqual({ day: "2027-02-01", person: 9, robot: 1, ai: 0, total: 10 });
  });

  it("filters by country", () => {
    const result = countryDaySeriesOf(rows, "PT");
    expect(result.map((entry) => entry.total)).toEqual([1, 3]);
  });

  it("is empty for an unknown country or no data", () => {
    expect(countryDaySeriesOf(rows, "FR")).toEqual([]);
    expect(countryDaySeriesOf([], null)).toEqual([]);
  });
});

describe("interestRowsOf", () => {
  const rows = [
    row("PT", "likely_human", 200),
    row("BR", "likely_human", 40),
    row("FR", "likely_human", 25),
    row("DE", "likely_human", 10),
    row("XX", "likely_human", 100),
  ];

  it("shows only countries with enough people and keeps small bag counts", () => {
    const bag = [
      { country_code: "PT", total: 20 },
      { country_code: "BR", total: 8 },
      { country_code: "FR", total: 3 },
      { country_code: "DE", total: 9 },
      { country_code: "XX", total: 50 },
    ];
    const result = interestRowsOf(rows, bag);
    expect(result.map((entry) => [entry.code, entry.per100])).toEqual([
      ["BR", 20],
      ["FR", 12],
      ["PT", 10],
    ]);
  });

  it("treats a missing bag row as zero", () => {
    const result = interestRowsOf([row("PT", "likely_human", 20)], []);
    expect(result).toEqual([{ code: "PT", person: 20, bag: 0, per100: 0 }]);
  });

  it("is empty without data", () => {
    expect(interestRowsOf([], [])).toEqual([]);
  });
});

describe("countryLabelOf and codes", () => {
  it("labels buckets and falls back to the code", () => {
    expect(countryLabelOf("XX")).toBe(COUNTRY_BUCKET_LABEL.XX);
    expect(countryLabelOf("T1")).toBe(COUNTRY_BUCKET_LABEL.T1);
    expect(countryLabelOf("ZZ")).toBe(COUNTRY_BUCKET_LABEL.ZZ);
    expect(countryLabelOf("PT")).toContain("(PT)");
  });

  it("lists codes by volume", () => {
    expect(countryCodesOf([row("PT", "likely_human", 1), row("BR", "likely_human", 9)])).toEqual([
      "BR",
      "PT",
    ]);
  });
});

describe("country schemas", () => {
  it("accepts XX, T1 and ZZ and rejects other shapes", () => {
    const parse = (code: string) =>
      trafficReportSchema.safeParse({
        rule_versions: [1],
        rows: [
          { day: "2027-02-01", country_code: code, kind: "home", actor: "search_bot", total: 1 },
        ],
      }).success;
    expect(["XX", "T1", "ZZ", "PT"].every(parse)).toBe(true);
    expect(["pt", "PTT", "P1", ""].some(parse)).toBe(false);
  });

  it("parses the bag report", () => {
    const ok = bagCountryReportSchema.safeParse({
      counters_since: null,
      rows: [{ country_code: "T1", total: 2 }],
    });
    expect(ok.success).toBe(true);
    expect(bagCountryReportSchema.safeParse({ rows: [] }).success).toBe(false);
  });
});

describe("storeBagPer100Of", () => {
  it("is null without people", () => {
    expect(storeBagPer100Of([], [])).toBeNull();
  });

  it("averages bag additions per 100 person renders", () => {
    const rows = [row("PT", "likely_human", 150), row("ES", "likely_human", 50)];
    const bag = [
      { country_code: "PT", total: 1 },
      { country_code: "ES", total: 2 },
    ];
    expect(storeBagPer100Of(rows, bag)).toBe(1.5);
  });
});

describe("hasKnownCountryOf", () => {
  it("ignores buckets", () => {
    expect(hasKnownCountryOf(countryRowsOf([row("XX", "likely_human", 9)]))).toBe(false);
    expect(hasKnownCountryOf(countryRowsOf([row("PT", "likely_human", 1)]))).toBe(true);
  });
});

describe("countryNameOf", () => {
  it("names a country without its code", () => {
    expect(countryNameOf("PT")).toBe("Portugal");
    expect(countryLabelOf("PT")).toBe("Portugal (PT)");
  });
  it("labels the buckets", () => {
    expect(countryNameOf("ZZ")).toBe("Sem dado");
  });
});
