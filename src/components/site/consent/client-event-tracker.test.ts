import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/site/shop/client-event.functions", () => ({ recordClientEvent: vi.fn() }));
vi.mock("@/lib/shared/consent/consent-store", () => ({ isConsentGranted: () => false }));

import { createDeduper } from "@/components/site/consent/client-event-dedupe";
import {
  createTracker,
  toClientEventInput,
  type TrackerDeps,
} from "@/components/site/consent/client-event-tracker";
import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import { clientEventSchema } from "@/lib/site/shop/client-event-schema";

const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const build = (granted = true, send: TrackerDeps["send"] = async () => undefined) => {
  const sent = vi.fn(send);
  const state = { granted };
  const track = createTracker({
    granted: () => state.granted,
    send: sent,
    deduper: createDeduper(),
  });
  return { track, sent, state };
};

describe("createDeduper", () => {
  it("lets the first key through and blocks consecutive repeats only", () => {
    const d = createDeduper();
    expect(d.fresh("a")).toBe(true);
    expect(d.fresh("a")).toBe(false);
    expect(d.fresh("b")).toBe(true);
    expect(d.fresh("a")).toBe(true);
  });
});

describe("tracker", () => {
  it("sends one event for a repeated view and again after another view", () => {
    const { track, sent } = build();
    track(ClientEvent.ProductView, { language: "pt", id: ID });
    track(ClientEvent.ProductView, { language: "pt", id: ID });
    expect(sent).toHaveBeenCalledTimes(1);
    track(ClientEvent.ProductView, { language: "pt", id: OTHER });
    track(ClientEvent.ProductView, { language: "pt", id: ID });
    expect(sent).toHaveBeenCalledTimes(3);
  });

  it("counts every add-to-bag click", () => {
    const { track, sent } = build();
    const details = { language: "pt", id: ID, origin: ClientEventOrigin.Card } as const;
    track(ClientEvent.AddToBagClick, details);
    track(ClientEvent.AddToBagClick, details);
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it("sends nothing without consent and stops at once after withdrawal", () => {
    const { track, sent, state } = build(false);
    track(ClientEvent.BagView, { language: "pt" });
    expect(sent).not.toHaveBeenCalled();
    state.granted = true;
    track(ClientEvent.BagView, { language: "pt" });
    expect(sent).toHaveBeenCalledTimes(1);
    state.granted = false;
    track(ClientEvent.ProductView, { language: "pt", id: ID });
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("does not wait for a hung endpoint and swallows failures", async () => {
    const hung = build(true, () => new Promise(() => undefined));
    const started = Date.now();
    expect(hung.track(ClientEvent.BagView, { language: "pt" })).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(50);
    const failing = build(true, async () => {
      throw new Error("down");
    });
    expect(() => failing.track(ClientEvent.BagView, { language: "pt" })).not.toThrow();
    const throwing = build(true, () => {
      throw new Error("sync");
    });
    expect(() => throwing.track(ClientEvent.BagView, { language: "pt" })).not.toThrow();
    await Promise.resolve();
  });

  it("builds payloads that satisfy the strict server schema and carry nothing else", () => {
    const click = toClientEventInput(ClientEvent.AddToBagClick, {
      language: "en",
      id: ID,
      origin: ClientEventOrigin.ProductPage,
    });
    expect(Object.keys(click).sort()).toEqual(["event", "id", "language", "origin"]);
    expect(clientEventSchema.safeParse(click).success).toBe(true);
    const bag = toClientEventInput(ClientEvent.BagView, { language: "es" });
    expect(bag).toEqual({ event: "bag_view", language: "es" });
    expect(clientEventSchema.safeParse(bag).success).toBe(true);
  });
});
