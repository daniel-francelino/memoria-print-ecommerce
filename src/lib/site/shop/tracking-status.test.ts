import { describe, expect, it } from "vitest";
import { ORDER_STAGE_KEYS, shopTexts } from "@/lib/site/shop/shop-texts";
import { isOrderStage, orderStageLabel } from "@/lib/site/shop/tracking-status";

describe("orderStageLabel", () => {
  it("labels every stage in every language", () => {
    for (const language of Object.values(shopTexts)) {
      for (const key of ORDER_STAGE_KEYS) {
        expect(orderStageLabel({ status: "confirmed", stage: key }, language.track)).toBe(
          language.track.stages[key],
        );
        expect(language.track.stages[key].length).toBeGreaterThan(0);
      }
    }
  });

  it("falls back to the legacy status label when the stage is missing or unknown", () => {
    const track = shopTexts.pt.track;
    expect(orderStageLabel({ status: "delivering" }, track)).toBe(track.statuses.delivering);
    expect(orderStageLabel({ status: "confirmed", stage: "other" }, track)).toBe(
      track.statuses.confirmed,
    );
    expect(isOrderStage(undefined)).toBe(false);
  });
});
