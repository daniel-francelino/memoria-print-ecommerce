import { StoreState } from "@/lib/erp/pod/store-transitions";

export const NeedsUpdateReason = {
  Title: "title",
  Description: "description",
  Image: "image",
} as const;
export type NeedsUpdateReason = (typeof NeedsUpdateReason)[keyof typeof NeedsUpdateReason];

export const NEEDS_UPDATE_STATES: readonly StoreState[] = [
  StoreState.Draft,
  StoreState.Publishing,
  StoreState.Active,
  StoreState.PublishFailed,
  StoreState.Disconnected,
];

export type NeedsUpdateInput = {
  state: StoreState;
  currentTitle: string;
  pushedTitle: string | null;
  currentDescriptionHash: string;
  pushedDescriptionHash: string | null;
  chosenImageVersionId: string;
  attachedImageVersionIds: readonly string[];
};

export type NeedsUpdateResult = {
  needsUpdate: boolean;
  reasons: NeedsUpdateReason[];
};

export function deriveNeedsUpdate(input: NeedsUpdateInput): NeedsUpdateResult {
  if (!NEEDS_UPDATE_STATES.includes(input.state)) return { needsUpdate: false, reasons: [] };
  const reasons: NeedsUpdateReason[] = [];
  if (input.currentTitle !== input.pushedTitle) reasons.push(NeedsUpdateReason.Title);
  if (input.currentDescriptionHash !== input.pushedDescriptionHash) {
    reasons.push(NeedsUpdateReason.Description);
  }
  if (!input.attachedImageVersionIds.includes(input.chosenImageVersionId)) {
    reasons.push(NeedsUpdateReason.Image);
  }
  return { needsUpdate: reasons.length > 0, reasons };
}
