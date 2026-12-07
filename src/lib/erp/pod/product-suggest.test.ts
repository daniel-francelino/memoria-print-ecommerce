import { describe, expect, it, vi } from "vitest";
import { POD_SUGGESTION_LIMIT } from "@/lib/erp/pod/option-mapping";
import { podInspectMessages, PodInspectKind } from "@/lib/erp/pod/product-inspect";
import {
  PodSuggestIssue,
  podSuggestMessages,
  suggestProducts,
} from "@/lib/erp/pod/product-suggest";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { FakeFailure, createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodProduct } from "@/lib/shared/pod/types";

const a4 = [{ attribute: "Tamanho", option: "A4 (21x29,7cm)" }];
const a5 = [{ attribute: "Tamanho", option: "A5 (14,8x21cm)" }];

const product = (uid: string): PodProduct => ({ productUid: uid, title: null, details: null });

describe("suggestProducts", () => {
  it("lists several candidates and leaves the choice to the user", async () => {
    const result = await suggestProducts(createFakePodProvider(), a4);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.suggestion.candidates.map((item) => item.productUid).sort()).toEqual([
      "fake-poster-a4-matte",
      "fake-poster-a4-silk",
    ]);
    expect(result.suggestion.filters).toEqual({ PaperFormat: ["A4"] });
    expect(result.suggestion.sizeMm).toEqual({ widthMm: 210, heightMm: 297 });
  });

  it("returns a single candidate without choosing it", async () => {
    const result = await suggestProducts(createFakePodProvider(), a5);
    expect(result.ok && result.suggestion.candidates).toHaveLength(1);
  });

  it("returns an empty list when nothing matches", async () => {
    const provider: PodProvider = { ...createFakePodProvider(), searchProducts: async () => [] };
    const result = await suggestProducts(provider, a4);
    expect(result).toMatchObject({ ok: true, suggestion: { candidates: [], truncated: false } });
  });

  it("only searches: it never reads, links or orders anything", async () => {
    const base = createFakePodProvider();
    const getProduct = vi.fn(base.getProduct);
    const createOrder = vi.fn(base.createOrder);
    const searchProducts = vi.fn(async () => [product("u1")]);
    await suggestProducts({ ...base, getProduct, createOrder, searchProducts }, a4);
    expect(searchProducts).toHaveBeenCalledTimes(1);
    expect(getProduct).not.toHaveBeenCalled();
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("deduplicates and caps the candidates", async () => {
    const many = Array.from({ length: POD_SUGGESTION_LIMIT + 5 }, (_, index) =>
      product(`uid-${index}`),
    );
    const provider: PodProvider = {
      ...createFakePodProvider(),
      searchProducts: async () => [product("uid-0"), ...many],
    };
    const result = await suggestProducts(provider, a4);
    expect(result.ok && result.suggestion.candidates).toHaveLength(POD_SUGGESTION_LIMIT);
    expect(result.ok && result.suggestion.truncated).toBe(true);
  });

  it("fails closed without calling the provider when options do not map", async () => {
    const searchProducts = vi.fn(async () => []);
    const provider: PodProvider = { ...createFakePodProvider(), searchProducts };
    expect(await suggestProducts(provider, [])).toEqual({
      ok: false,
      message: podSuggestMessages[PodSuggestIssue.NoSize],
      notFound: false,
      rateLimited: false,
    });
    expect(
      await suggestProducts(provider, [{ attribute: "Tamanho", option: "20x20cm" }]),
    ).toMatchObject({ ok: false, message: podSuggestMessages[PodSuggestIssue.SizeNotMapped] });
    expect(searchProducts).not.toHaveBeenCalled();
  });

  it("fails closed when the provider cannot search or errors", async () => {
    const withoutSearch: PodProvider = { ...createFakePodProvider() };
    delete withoutSearch.searchProducts;
    expect(await suggestProducts(withoutSearch, a4)).toMatchObject({
      ok: false,
      message: podSuggestMessages[PodSuggestIssue.Unsupported],
    });
    expect(
      await suggestProducts(createFakePodProvider({ failure: FakeFailure.ServerError }), a4),
    ).toEqual({
      ok: false,
      message: podInspectMessages[PodInspectKind.Unavailable],
      notFound: false,
      rateLimited: false,
    });
    const missing: PodProvider = {
      ...createFakePodProvider(),
      searchProducts: async () => {
        throw new PodError(PodErrorCode.NotFound, 404);
      },
    };
    expect(await suggestProducts(missing, a4)).toMatchObject({ ok: false, notFound: true });
  });
});
