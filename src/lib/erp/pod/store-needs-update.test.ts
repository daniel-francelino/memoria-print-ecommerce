import { describe, expect, it } from "vitest";
import {
  NeedsUpdateReason,
  deriveNeedsUpdate,
  type NeedsUpdateInput,
} from "@/lib/erp/pod/store-needs-update";
import { StoreState } from "@/lib/erp/pod/store-transitions";

const base: NeedsUpdateInput = {
  state: StoreState.Active,
  currentTitle: "Print",
  pushedTitle: "Print",
  currentDescriptionHash: "h1",
  pushedDescriptionHash: "h1",
  chosenImageVersionId: "img-1",
  attachedImageVersionIds: ["img-1", "img-2"],
};

describe("deriveNeedsUpdate", () => {
  it("is false when nothing changed", () => {
    expect(deriveNeedsUpdate(base)).toEqual({ needsUpdate: false, reasons: [] });
  });

  it("flags a title change", () => {
    expect(deriveNeedsUpdate({ ...base, currentTitle: "New" }).reasons).toEqual([
      NeedsUpdateReason.Title,
    ]);
  });

  it("flags a description change", () => {
    expect(deriveNeedsUpdate({ ...base, currentDescriptionHash: "h2" }).reasons).toEqual([
      NeedsUpdateReason.Description,
    ]);
  });

  it("flags the chosen image being detached or replaced", () => {
    expect(deriveNeedsUpdate({ ...base, attachedImageVersionIds: ["img-2"] }).reasons).toEqual([
      NeedsUpdateReason.Image,
    ]);
  });

  it("does not flag when only the primary image changes", () => {
    expect(deriveNeedsUpdate({ ...base, attachedImageVersionIds: ["img-2", "img-1"] })).toEqual({
      needsUpdate: false,
      reasons: [],
    });
  });

  it("combines reasons and treats never-pushed values as changed", () => {
    const result = deriveNeedsUpdate({
      ...base,
      pushedTitle: null,
      pushedDescriptionHash: null,
      attachedImageVersionIds: [],
    });
    expect(result.needsUpdate).toBe(true);
    expect(result.reasons).toEqual(["title", "description", "image"]);
  });

  it("is false outside live states", () => {
    for (const state of [
      StoreState.Creating,
      StoreState.CreateUnknown,
      StoreState.CreateFailed,
      StoreState.Deleting,
      StoreState.Deleted,
    ]) {
      expect(deriveNeedsUpdate({ ...base, state, currentTitle: "x" }).needsUpdate).toBe(false);
    }
  });
});
