import { describe, expect, it } from "vitest";
import {
  PROFILE_NAME_MAX,
  accountProfileInputSchema,
} from "@/lib/site/shop/account/account-profile-types";

const base = {
  version: 1,
  firstName: "Ana",
  lastName: "Silva",
  phone: "+351912345678",
  phoneCountry: "PT",
};
const parse = (patch: Record<string, unknown>) =>
  accountProfileInputSchema.safeParse({ ...base, ...patch });

describe("account profile input schema", () => {
  it("accepts a full profile and trims the name", () => {
    expect(parse({ firstName: "  Ana  ", lastName: " Silva " })).toMatchObject({
      success: true,
      data: { firstName: "Ana", lastName: "Silva", phone: "+351912345678", phoneCountry: "PT" },
    });
  });

  it("turns blank values into null and accepts explicit nulls", () => {
    expect(parse({ firstName: "   ", lastName: "", phone: "", phoneCountry: "" })).toMatchObject({
      success: true,
      data: { firstName: null, lastName: null, phone: null, phoneCountry: null },
    });
    expect(
      parse({ firstName: null, lastName: null, phone: null, phoneCountry: null }).success,
    ).toBe(true);
  });

  it("requires every key and refuses unknown ones", () => {
    const { firstName: _f, ...noFirst } = base;
    const { lastName: _l, ...noLast } = base;
    const { phone: _p, ...noPhone } = base;
    const { phoneCountry: _c, ...noCountry } = base;
    expect(accountProfileInputSchema.safeParse({ version: 2 }).success).toBe(false);
    expect(accountProfileInputSchema.safeParse(noFirst).success).toBe(false);
    expect(accountProfileInputSchema.safeParse(noLast).success).toBe(false);
    expect(accountProfileInputSchema.safeParse(noPhone).success).toBe(false);
    expect(accountProfileInputSchema.safeParse(noCountry).success).toBe(false);
    expect(parse({ firstName: undefined }).success).toBe(false);
    expect(parse({ extra: "x" }).success).toBe(false);
  });

  it("bounds the name and refuses control characters", () => {
    expect(parse({ firstName: "a".repeat(PROFILE_NAME_MAX) }).success).toBe(true);
    expect(parse({ firstName: "a".repeat(PROFILE_NAME_MAX + 1) }).success).toBe(false);
    expect(parse({ lastName: "Ana\nSilva" }).success).toBe(false);
    expect(parse({ firstName: "Ana\u0007" }).success).toBe(false);
    expect(parse({ firstName: "Ana\u007f" }).success).toBe(false);
    expect(parse({ firstName: "Ana\u0085" }).success).toBe(false);
  });

  it("refuses format, invisible and bidi characters", () => {
    for (const char of [
      "\u00AD",
      "\u200B",
      "\u200F",
      "\u2028",
      "\u2029",
      "\u202A",
      "\u202E",
      "\u2060",
      "\u2064",
      "\u2066",
      "\u2069",
      "\uFEFF",
    ]) {
      expect(parse({ firstName: `Ana${char}Silva` }).success, char.charCodeAt(0).toString(16)).toBe(
        false,
      );
    }
  });

  it("requires a letter or a digit in the name", () => {
    for (const name of ["\u200B", "---", "'", "\u200B\u00A0"]) {
      expect(parse({ firstName: name }).success, JSON.stringify(name)).toBe(false);
    }
    expect(parse({ firstName: "\u00A0\u3000", lastName: null })).toMatchObject({
      success: true,
      data: { firstName: null },
    });
    expect(parse({ firstName: "R2" }).success).toBe(true);
    expect(parse({ firstName: "42" }).success).toBe(true);
    expect(parse({ firstName: "\u674E\u660E" }).success).toBe(true);
  });

  it("normalises the name to NFC", () => {
    const decomposed = "Jo\u0061\u0303o";
    const result = parse({ firstName: decomposed });
    expect(result.success && result.data.firstName).toBe("Jo\u00E3o");
  });

  it("refuses a last name without a first name", () => {
    expect(parse({ firstName: null, lastName: "Silva" }).success).toBe(false);
    expect(parse({ firstName: "Ana", lastName: null }).success).toBe(true);
  });

  it("keeps accents and apostrophes", () => {
    expect(parse({ firstName: "João d'Ávila" })).toMatchObject({
      data: { firstName: "João d'Ávila" },
    });
  });

  it("refuses malformed or implausible phones", () => {
    for (const phone of [
      "351912345678",
      "+0123456789",
      "+12345",
      "+1234567890123456",
      "+351 912 345 678",
      "+35191234abcd",
      "+3519",
    ]) {
      expect(parse({ phone }).success, phone).toBe(false);
    }
  });

  it("requires the phone and the country together", () => {
    expect(parse({ phoneCountry: null }).success).toBe(false);
    expect(parse({ phone: null }).success).toBe(false);
    expect(parse({ phone: null, phoneCountry: null }).success).toBe(true);
  });

  it("checks the calling code of the phone against the country", () => {
    expect(parse({ phone: "+351912345678", phoneCountry: "ES" }).success).toBe(false);
    expect(parse({ phone: "+14155552671", phoneCountry: "US" }).success).toBe(true);
    expect(parse({ phone: "+14165550123", phoneCountry: "CA" }).success).toBe(true);
    expect(parse({ phone: "+447911123456", phoneCountry: "GG" }).success).toBe(true);
    expect(parse({ phone: "+447911123456", phoneCountry: "GB" }).success).toBe(true);
    expect(parse({ phone: "+79123456789", phoneCountry: "KZ" }).success).toBe(true);
    expect(parse({ phone: "+14155552671", phoneCountry: "PT" }).success).toBe(false);
  });

  it("validates the country code", () => {
    expect(parse({ phoneCountry: "pt" })).toMatchObject({ data: { phoneCountry: "PT" } });
    expect(parse({ phoneCountry: "PRT" }).success).toBe(false);
    expect(parse({ phoneCountry: "ZZ" }).success).toBe(false);
  });

  it("requires a positive integer version", () => {
    expect(parse({ version: 0 }).success).toBe(false);
    expect(parse({ version: 1.5 }).success).toBe(false);
    expect(parse({ version: "1" }).success).toBe(false);
    expect(accountProfileInputSchema.safeParse({ ...base, version: undefined }).success).toBe(
      false,
    );
  });
});
