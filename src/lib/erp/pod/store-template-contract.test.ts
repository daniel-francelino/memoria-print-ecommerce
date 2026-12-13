import { describe, expect, it } from "vitest";
import { mmToRequiredPx } from "@/lib/erp/pod/store-image-candidates";
import { createGelatoPodProvider } from "@/lib/shared/pod/gelato/gelato-provider.server";

const TEMPLATE_SAMPLE = {
  id: "0e265d8a-e9a1-474f-8fa1-17a68a12803b",
  templateName: "A4 Art Print – Premium Matte Paper (21 x 29.7 cm)",
  title: "A4 Art Print – Premium Matte Paper (21 x 29.7 cm)",
  productType: null,
  vendor: null,
  variants: [
    {
      id: "9fc2f271-5e12-4aa7-a41c-ab337ebb1796",
      title: '21x29.7 cm / 8x12" - Vertical',
      productUid: "flat_a4-8x12-inch_200-gsm-80lb-uncoated_4-0_ver",
      variantOptions: [],
      imagePlaceholders: [{ name: "artwork", height: 308.2856531966, width: 218, printArea: "1" }],
      textPlaceholders: [],
    },
  ],
};

describe("real Gelato template response shape", () => {
  it("parses, reads the placeholder name live and requires 2575 x 3642 px", async () => {
    const provider = createGelatoPodProvider({
      apiKey: "k",
      storeId: "store-1",
      fetch: async () => new Response(JSON.stringify(TEMPLATE_SAMPLE), { status: 200 }),
    });
    const template = await provider.getTemplate?.(TEMPLATE_SAMPLE.id);
    const variant = template?.variants[0];
    expect(variant).toMatchObject({
      id: "9fc2f271-5e12-4aa7-a41c-ab337ebb1796",
      productUid: "flat_a4-8x12-inch_200-gsm-80lb-uncoated_4-0_ver",
      options: [],
    });
    const placeholder = variant?.imagePlaceholders[0];
    expect(placeholder?.name).toBe("artwork");
    expect(mmToRequiredPx(placeholder?.widthMm ?? 0)).toBe(2575);
    expect(mmToRequiredPx(placeholder?.heightMm ?? 0)).toBe(3642);
  });
});
