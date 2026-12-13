import { describe, expect, it } from "vitest";
import {
  greetingNameOf,
  initialOf,
  initialsOf,
  profileGreetingOf,
  profileInitialOf,
  profileInitialsOf,
} from "@/lib/site/shop/account/account-greeting";

const EMAIL = "maria@example.com";

describe("greetingNameOf", () => {
  it("uses the first word of the name", () => {
    expect(greetingNameOf("Ana Silva", EMAIL)).toBe("Ana");
    expect(greetingNameOf("Ana", EMAIL)).toBe("Ana");
  });

  it("keeps accents and apostrophes", () => {
    expect(greetingNameOf("João Pedro", EMAIL)).toBe("João");
    expect(greetingNameOf("D'Ávila Costa", EMAIL)).toBe("D'Ávila");
    expect(greetingNameOf("Inês-Maria Lopes", EMAIL)).toBe("Inês-Maria");
  });

  it("ignores extra and surrounding spaces", () => {
    expect(greetingNameOf("   Ana    Silva  ", EMAIL)).toBe("Ana");
    expect(greetingNameOf("Ana\tSilva", EMAIL)).toBe("Ana");
  });

  it("falls back to the whole e-mail", () => {
    expect(greetingNameOf(null, EMAIL)).toBe(EMAIL);
    expect(greetingNameOf(undefined, EMAIL)).toBe(EMAIL);
    expect(greetingNameOf("", EMAIL)).toBe(EMAIL);
    expect(greetingNameOf("   ", EMAIL)).toBe(EMAIL);
  });
});

describe("initialOf", () => {
  it("uses the first letter of the name, uppercased", () => {
    expect(initialOf("ana silva", EMAIL)).toBe("A");
    expect(initialOf("  éva", EMAIL)).toBe("É");
  });

  it("falls back to the e-mail initial", () => {
    expect(initialOf(null, EMAIL)).toBe("M");
    expect(initialOf("  ", EMAIL)).toBe("M");
  });

  it("falls back to the placeholder when nothing is available", () => {
    expect(initialOf(null, "")).toBe("?");
  });

  it("prefers a letter and falls back to the e-mail for digits and emoji", () => {
    expect(initialOf("1st Place", EMAIL)).toBe("M");
    expect(initialOf("\u{1F600} Ana", EMAIL)).toBe("M");
    expect(initialOf("  Zé", EMAIL)).toBe("Z");
  });
});

describe("greetingNameOf edge cases", () => {
  it("splits on Unicode spaces", () => {
    expect(greetingNameOf("Ana\u00A0Silva", EMAIL)).toBe("Ana");
    expect(greetingNameOf("\u00A0\u2003Ana Silva", EMAIL)).toBe("Ana");
    expect(greetingNameOf("\u00A0 ", EMAIL)).toBe(EMAIL);
  });

  it("treats a name equal to the e-mail as no name", () => {
    expect(greetingNameOf(EMAIL, EMAIL)).toBe(EMAIL);
  });

  it("keeps a long single word whole", () => {
    const long = "a".repeat(120);
    expect(greetingNameOf(long, EMAIL)).toBe(long);
  });
});

describe("initialsOf", () => {
  it("uses first and last word", () => {
    expect(initialsOf("daniel soares ferreira")).toBe("DF");
    expect(initialsOf("Daniel Soares")).toBe("DS");
  });

  it("uses one letter for a single word", () => {
    expect(initialsOf("  éva")).toBe("É");
  });

  it("returns null without a usable name", () => {
    expect(initialsOf(null)).toBeNull();
    expect(initialsOf("  ")).toBeNull();
    expect(initialsOf("123")).toBeNull();
  });
});

describe("profile based header", () => {
  const profile = { name: "Ana Maria Silva", firstName: "Ana Maria", lastName: "Silva" };

  it("greets with the whole first name from the profile", () => {
    expect(profileGreetingOf(profile, EMAIL)).toBe("Ana Maria");
  });

  it("falls back to the composed name, then to the e-mail", () => {
    expect(profileGreetingOf({ name: "Ana Silva", firstName: null, lastName: null }, EMAIL)).toBe(
      "Ana",
    );
    expect(profileGreetingOf({ name: null, firstName: null, lastName: null }, EMAIL)).toBe(EMAIL);
  });

  it("builds initials from first and last name", () => {
    expect(profileInitialsOf(profile)).toBe("AS");
    expect(profileInitialsOf({ name: "Ana", firstName: "ana", lastName: null })).toBe("A");
    expect(profileInitialsOf({ name: null, firstName: null, lastName: null })).toBeNull();
  });

  it("uses the first name letter for the avatar and the e-mail otherwise", () => {
    expect(profileInitialOf(profile, EMAIL)).toBe("A");
    expect(profileInitialOf({ name: null, firstName: null, lastName: null }, EMAIL)).toBe("M");
  });
});
