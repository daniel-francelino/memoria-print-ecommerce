import { describe, expect, it } from "vitest";
import { ConsentStatus } from "@/lib/shared/consent/consent-constants";
import {
  ConsentActionType,
  ConsentOrigin,
  consentUiReducer,
  initialConsentUiState,
  isBannerVisible,
  shouldFocusHeading,
  type ConsentUiState,
} from "@/lib/shared/consent/consent-state";

const hydrated = (stored: ConsentStatus | null): ConsentUiState =>
  consentUiReducer(initialConsentUiState, { type: ConsentActionType.Hydrate, stored });

describe("consent ui state", () => {
  it("shows nothing before hydration", () => {
    expect(isBannerVisible(initialConsentUiState, true)).toBe(false);
  });

  it("asks when no choice is stored and does not steal focus", () => {
    const state = hydrated(null);
    expect(isBannerVisible(state, true)).toBe(true);
    expect(shouldFocusHeading(state)).toBe(false);
  });

  it("stays closed when a choice is stored", () => {
    for (const status of Object.values(ConsentStatus))
      expect(isBannerVisible(hydrated(status), true)).toBe(false);
  });

  it("shows nothing when the switch is off", () => {
    expect(isBannerVisible(hydrated(null), false)).toBe(false);
  });

  it("ignores actions before hydration", () => {
    for (const action of [
      { type: ConsentActionType.Reopen },
      { type: ConsentActionType.Choose, status: ConsentStatus.Granted },
      { type: ConsentActionType.Dismiss },
    ] as const)
      expect(consentUiReducer(initialConsentUiState, action)).toBe(initialConsentUiState);
  });

  it("reopens from the footer with focus on the heading", () => {
    const state = consentUiReducer(hydrated(ConsentStatus.Granted), {
      type: ConsentActionType.Reopen,
    });
    expect(isBannerVisible(state, true)).toBe(true);
    expect(state.origin).toBe(ConsentOrigin.Footer);
    expect(shouldFocusHeading(state)).toBe(true);
    expect(state.status).toBe(ConsentStatus.Granted);
  });

  it("choosing closes, stores and announces", () => {
    const state = consentUiReducer(hydrated(null), {
      type: ConsentActionType.Choose,
      status: ConsentStatus.Denied,
    });
    expect(state.status).toBe(ConsentStatus.Denied);
    expect(state.announced).toBe(ConsentStatus.Denied);
    expect(isBannerVisible(state, true)).toBe(false);
  });

  it("dismissing without a choice keeps it not granted", () => {
    const state = consentUiReducer(hydrated(null), { type: ConsentActionType.Dismiss });
    expect(state.status).toBeNull();
    expect(isBannerVisible(state, true)).toBe(false);
  });

  it("dismissing a reopened banner keeps the previous choice", () => {
    const reopened = consentUiReducer(hydrated(ConsentStatus.Granted), {
      type: ConsentActionType.Reopen,
    });
    const state = consentUiReducer(reopened, { type: ConsentActionType.Dismiss });
    expect(state.status).toBe(ConsentStatus.Granted);
    expect(isBannerVisible(state, true)).toBe(false);
  });

  it("withdrawing after a grant ends as denied", () => {
    const reopened = consentUiReducer(hydrated(ConsentStatus.Granted), {
      type: ConsentActionType.Reopen,
    });
    const state = consentUiReducer(reopened, {
      type: ConsentActionType.Choose,
      status: ConsentStatus.Denied,
    });
    expect(state.status).toBe(ConsentStatus.Denied);
  });
});
