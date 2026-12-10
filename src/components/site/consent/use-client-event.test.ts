import { beforeEach, describe, expect, it, vi } from "vitest";

const tracker = vi.hoisted(() => ({ track: vi.fn(), loaded: 0 }));
const store = vi.hoisted(() => ({ granted: true }));

vi.mock("@/components/site/consent/client-event-tracker", () => {
  tracker.loaded += 1;
  return { track: tracker.track };
});
vi.mock("@/lib/shared/consent/consent-store", () => ({ isConsentGranted: () => store.granted }));
vi.mock("@/components/site/shop/use-shop-texts", () => ({ useShopLanguage: () => "pt" }));
vi.mock("@/components/site/consent/consent-context", () => ({ useConsentControls: () => null }));

import { trackClientEvent } from "@/components/site/consent/use-client-event";
import { ClientEvent } from "@/lib/shared/consent/consent-constants";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  tracker.track.mockReset();
  store.granted = true;
});

describe("trackClientEvent", () => {
  it("loads the tracker and tracks when enabled and granted", async () => {
    trackClientEvent(ClientEvent.BagView, "pt", {}, true);
    await settle();
    expect(tracker.track).toHaveBeenCalledTimes(1);
  });

  it("does nothing with the kill switch off even if the consent cookie is granted", async () => {
    vi.resetModules();
    tracker.loaded = 0;
    const fresh = await import("@/components/site/consent/use-client-event");
    fresh.trackClientEvent(ClientEvent.BagView, "pt", {}, false);
    await settle();
    expect(tracker.loaded).toBe(0);
    expect(tracker.track).not.toHaveBeenCalled();
  });

  it("does nothing without consent", async () => {
    store.granted = false;
    trackClientEvent(ClientEvent.BagView, "pt", {}, true);
    await settle();
    expect(tracker.track).not.toHaveBeenCalled();
  });
});
