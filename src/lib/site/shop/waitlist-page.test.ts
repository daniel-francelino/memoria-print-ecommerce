import { describe, expect, it } from "vitest";
import { shopTexts } from "@/lib/site/shop/shop-texts";
import {
  WaitlistPageKind,
  WaitlistPageState,
  initialWaitlistState,
  isWaitlistToken,
  waitlistPageCopy,
} from "./waitlist-page";

const VALID = "A".repeat(43);

describe("waitlist page state", () => {
  it("accepts only 43-char url-safe tokens", () => {
    expect(isWaitlistToken(VALID)).toBe(true);
    expect(isWaitlistToken(undefined)).toBe(false);
    expect(isWaitlistToken("short")).toBe(false);
    expect(isWaitlistToken(`${VALID}!`)).toBe(false);
  });

  it("never auto-runs: a valid token waits for the explicit button", () => {
    expect(initialWaitlistState(VALID)).toBe(WaitlistPageState.Ready);
    expect(initialWaitlistState("bad")).toBe(WaitlistPageState.Invalid);
  });
});

describe("waitlist page copy", () => {
  it.each(Object.keys(shopTexts))("has distinct neutral copy in %s", (language) => {
    const texts = shopTexts[language as keyof typeof shopTexts].waitlistPages;
    const invalid = waitlistPageCopy(texts, WaitlistPageKind.Confirm, WaitlistPageState.Invalid);
    expect(invalid).toEqual(
      waitlistPageCopy(texts, WaitlistPageKind.Forget, WaitlistPageState.Invalid),
    );
    const confirmed = waitlistPageCopy(texts, WaitlistPageKind.Confirm, WaitlistPageState.Done);
    const forgotten = waitlistPageCopy(texts, WaitlistPageKind.Forget, WaitlistPageState.Done);
    expect(confirmed.title).not.toBe(forgotten.title);
    expect(confirmed.title).not.toBe(invalid.title);
    expect(texts.confirmButton).not.toBe(texts.forgetButton);
  });

  it("uses the prompt copy before the action", () => {
    const texts = shopTexts.pt.waitlistPages;
    expect(waitlistPageCopy(texts, WaitlistPageKind.Forget, WaitlistPageState.Ready).title).toBe(
      texts.promptForgetTitle,
    );
  });
});
