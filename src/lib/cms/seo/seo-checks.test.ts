import { describe, expect, it } from "vitest";
import {
  SEO_DESCRIPTION_MAX,
  SEO_TITLE_MAX,
  SEO_WARNING_TEXTS,
  checkPageSeo,
  findSeoDuplicates,
  seoLengthKind,
  type SeoPageValues,
} from "@/lib/cms/seo/seo-checks";

const t = (pt: string, en = "", es = "") => ({ pt, en, es });

const page = (id: string, title = "", description = ""): SeoPageValues => ({
  id,
  name: `Página ${id}`,
  title: t(title),
  description: t(description),
});

describe("seoLengthKind", () => {
  it("uses the title limits at the boundary", () => {
    expect(SEO_TITLE_MAX).toBe(60);
    expect(seoLengthKind("a".repeat(60), "title")).toBeNull();
    expect(seoLengthKind("a".repeat(61), "title")).toBe("too-long");
  });

  it("uses the description limits at the boundary", () => {
    expect(SEO_DESCRIPTION_MAX).toBe(155);
    expect(seoLengthKind("a".repeat(155), "description")).toBeNull();
    expect(seoLengthKind("a".repeat(156), "description")).toBe("too-long");
  });

  it("trims before counting and treats blanks as empty", () => {
    expect(seoLengthKind(`  ${"a".repeat(60)}  `, "title")).toBeNull();
    expect(seoLengthKind("   ", "title")).toBe("empty");
    expect(seoLengthKind("", "description")).toBe("empty");
  });
});

describe("findSeoDuplicates", () => {
  const pages = [page("a", "Olá Mundo"), page("b", "  olá   mundo "), page("c", "Outro")];

  it("matches ignoring case, spacing and the page itself", () => {
    expect(findSeoDuplicates("a", "Olá Mundo", "title", "pt", pages).map((p) => p.id)).toEqual([
      "b",
    ]);
  });

  it("ignores empty values", () => {
    expect(findSeoDuplicates("a", "  ", "title", "pt", [page("x"), page("y")])).toEqual([]);
  });
});

describe("checkPageSeo", () => {
  it("returns no warnings for a good page", () => {
    const current = page("a", "Título", "Descrição");
    expect(checkPageSeo(current, [current, page("b", "Outro", "Outra")], ["pt"])).toEqual([]);
  });

  it("warns about empty pt values only", () => {
    const current = page("a");
    const warnings = checkPageSeo(current, [current], ["pt", "en"]);
    expect(warnings.map((w) => [w.field, w.language, w.kind])).toEqual([
      ["title", "pt", "empty"],
      ["description", "pt", "empty"],
    ]);
  });

  it("uses the site-defaults wording when the general value is empty", () => {
    const warnings = checkPageSeo(page("a"), [], ["pt"], true);
    expect(warnings.map((w) => w.message)).toEqual([
      SEO_WARNING_TEXTS.emptyDefaults("title"),
      SEO_WARNING_TEXTS.emptyDefaults("description"),
    ]);
    expect(SEO_WARNING_TEXTS.emptyDefaults("title")).not.toContain("será usado");
  });

  it("warns about long values and duplicates", () => {
    const long = "a".repeat(61);
    const current = page("a", long, "Igual");
    const other = page("b", long.toUpperCase(), "igual");
    const kinds = checkPageSeo(current, [current, other], ["pt"]).map((w) => [w.field, w.kind]);
    expect(kinds).toEqual([
      ["title", "too-long"],
      ["title", "duplicate"],
      ["description", "duplicate"],
    ]);
  });

  it("checks each language separately", () => {
    const current = { ...page("a", "Um"), title: t("Um", "Same", "") };
    const other = { ...page("b", "Dois"), title: t("Dois", "same", "") };
    const warnings = checkPageSeo(current, [current, other], ["pt", "en"]);
    expect(warnings.filter((w) => w.kind === "duplicate").map((w) => w.language)).toEqual(["en"]);
  });
});
