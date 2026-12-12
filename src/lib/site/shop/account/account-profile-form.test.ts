import { describe, expect, it } from "vitest";
import {
  ProfileField,
  applyProfileOutcome,
  changePhoneCountry,
  changePhoneNational,
  ProfileIssue,
  initialProfileValues,
  isProfileDirty,
  parseProfileForm,
  profilePayloadOf,
} from "@/lib/site/shop/account/account-profile-form";
import { PROFILE_NAME_MAX } from "@/lib/site/shop/account/account-profile-types";

const EMPTY = { name: null, phone: null, phoneCountry: null };
const FILLED = { name: "Ana Silva", phone: "+351912345678", phoneCountry: "PT" };
const VERSION = 3;

describe("account profile form", () => {
  it("starts from the session and falls back to the market country", () => {
    expect(initialProfileValues(EMPTY, "es")).toEqual({ name: "", national: "", country: "ES" });
    expect(initialProfileValues(EMPTY, null).country).toBe("PT");
    expect(initialProfileValues(EMPTY, "zz").country).toBe("PT");
    const values = initialProfileValues(FILLED, "ES");
    expect(values.country).toBe("PT");
    expect(values.name).toBe("Ana Silva");
    expect(profilePayloadOf(values)).toEqual(FILLED);
  });

  it("is clean until something changes", () => {
    const values = initialProfileValues(FILLED);
    expect(isProfileDirty(values, FILLED)).toBe(false);
    expect(isProfileDirty({ ...values, name: " Ana Silva " }, FILLED)).toBe(false);
    expect(isProfileDirty({ ...values, name: "Ana" }, FILLED)).toBe(true);
    expect(isProfileDirty({ ...values, national: "" }, FILLED)).toBe(true);
    expect(isProfileDirty(initialProfileValues(EMPTY, "ES"), EMPTY)).toBe(false);
  });

  it("sends nulls for blank name and phone", () => {
    const result = parseProfileForm({ name: "   ", national: "", country: "ES" }, VERSION);
    expect(result).toEqual({ ok: true, input: { version: VERSION, ...EMPTY } });
  });

  it("sends a full replacement", () => {
    const result = parseProfileForm(initialProfileValues(FILLED), VERSION);
    expect(result).toEqual({ ok: true, input: { version: VERSION, ...FILLED } });
  });

  it("maps schema issues to form issues", () => {
    const long = parseProfileForm(
      { name: "a".repeat(PROFILE_NAME_MAX + 1), national: "", country: "PT" },
      VERSION,
    );
    expect(long).toEqual({ ok: false, errors: { [ProfileField.Name]: ProfileIssue.NameTooLong } });
    const symbols = parseProfileForm({ name: "!!!", national: "", country: "PT" }, VERSION);
    expect(symbols).toEqual({
      ok: false,
      errors: { [ProfileField.Name]: ProfileIssue.NameInvalid },
    });
    const phone = parseProfileForm({ name: "Ana", national: "12", country: "PT" }, VERSION);
    expect(phone).toEqual({
      ok: false,
      errors: { [ProfileField.Phone]: ProfileIssue.PhoneInvalid },
    });
  });

  it("falls back to PT for an invalid or missing market and an invalid saved country", () => {
    expect(initialProfileValues(EMPTY, "").country).toBe("PT");
    expect(initialProfileValues(EMPTY, undefined).country).toBe("PT");
    const odd = { name: null, phone: "+351912345678", phoneCountry: "XX" };
    expect(initialProfileValues(odd, "ES").country).toBe("ES");
    const noCountry = { name: null, phone: "+34612345678", phoneCountry: null };
    expect(initialProfileValues(noCountry, "ES").country).toBe("ES");
  });

  it("is dirty when only the country changes with a phone filled", () => {
    const values = initialProfileValues(FILLED);
    expect(isProfileDirty({ ...values, country: "ES" }, FILLED)).toBe(true);
    const empty = initialProfileValues(EMPTY);
    expect(isProfileDirty({ ...empty, country: "ES" }, EMPTY)).toBe(false);
  });

  it("treats NFD and NFC names as equal", () => {
    const saved = { ...EMPTY, name: "Jos\u00E9" };
    const values = { name: "Jose\u0301", national: "", country: "PT" as const };
    expect(isProfileDirty(values, saved)).toBe(false);
  });

  it("caps national digits and ignores symbols-only input", () => {
    const long = changePhoneNational("1".repeat(30), "PT");
    expect(long.national.replace(/\D/g, "").length).toBeLessThanOrEqual(15);
    expect(changePhoneNational("()- .", "PT").national).toBe("");
    expect(profilePayloadOf({ name: "", national: "()-", country: "PT" }).phone).toBeNull();
  });

  it("reformats the national number with the new country", () => {
    const edit = changePhoneCountry("912 345 678", "ES");
    expect(edit.country).toBe("ES");
    expect(edit.national.replace(/\D/g, "")).toBe("912345678");
    expect(changePhoneCountry("", "ES").national).toBe("");
  });

  it("detects the country of a pasted international number", () => {
    const plus = changePhoneNational("+34 612 345 678", "PT");
    expect(plus.country).toBe("ES");
    expect(plus.national.replace(/\D/g, "")).toBe("612345678");
    const zeros = changePhoneNational("0034612345678", "PT");
    expect(zeros.country).toBe("ES");
    expect(zeros.national.replace(/\D/g, "")).toBe("612345678");
    const same = changePhoneNational("+351912345678", "PT");
    expect(same.country).toBe("PT");
    expect(same.national.replace(/\D/g, "")).toBe("912345678");
  });

  it("keeps the country while an international prefix is incomplete", () => {
    expect(changePhoneNational("+", "PT")).toEqual({ country: "PT", national: "" });
  });

  it("returns empty errors for an invalid version", () => {
    const result = parseProfileForm(initialProfileValues(FILLED), 0);
    expect(result).toEqual({ ok: false, errors: {} });
  });
});

describe("applyProfileOutcome", () => {
  const view = {
    signedIn: true as const,
    email: "a@b.pt",
    locale: null,
    version: 2,
    name: null,
    phone: null,
    phoneCountry: null,
    credentials: [],
    stepUpActive: false,
  };
  const ok = { ok: true as const, version: 5, profile: FILLED };

  it("writes version and profile onto the current view", () => {
    expect(applyProfileOutcome(view, ok)).toEqual({ ...view, version: 5, ...FILLED });
  });

  it("keeps fields changed meanwhile in the current view", () => {
    const current = { ...view, version: 4, locale: "en" };
    expect(applyProfileOutcome(current, ok)).toMatchObject({ locale: "en", version: 5 });
  });

  it("leaves the cache alone on failure and when signed out", () => {
    const conflict = { ok: false as const, kind: "conflict" as const, message: "x", version: 9 };
    expect(applyProfileOutcome(view, conflict)).toBe(view);
    expect(applyProfileOutcome(undefined, ok)).toBeUndefined();
    const out = { signedIn: false as const };
    expect(applyProfileOutcome(out, ok)).toBe(out);
  });
});
