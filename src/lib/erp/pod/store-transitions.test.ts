import { describe, expect, it } from "vitest";
import {
  STORE_TRANSITIONS,
  StoreConnection,
  StoreObservationKind,
  StoreRemoteStatus,
  StoreState,
  applyObservation,
  canTransition,
  isTerminalState,
  mapRemoteStatus,
  type StoreObservationInput,
} from "@/lib/erp/pod/store-transitions";

const ALLOWED: ReadonlyArray<readonly [StoreState, StoreState]> = [
  ["creating", "draft"],
  ["creating", "create_unknown"],
  ["creating", "create_failed"],
  ["create_unknown", "draft"],
  ["create_unknown", "create_failed"],
  ["create_unknown", "deleting"],
  ["draft", "publishing"],
  ["draft", "active"],
  ["draft", "publish_failed"],
  ["draft", "disconnected"],
  ["draft", "deleting"],
  ["publishing", "active"],
  ["publishing", "publish_failed"],
  ["publishing", "disconnected"],
  ["publishing", "deleting"],
  ["publish_failed", "publishing"],
  ["publish_failed", "active"],
  ["publish_failed", "disconnected"],
  ["publish_failed", "deleting"],
  ["active", "publish_failed"],
  ["active", "disconnected"],
  ["active", "deleting"],
  ["disconnected", "publishing"],
  ["disconnected", "active"],
  ["disconnected", "publish_failed"],
  ["disconnected", "deleting"],
  ["deleting", "deleted"],
];

const STATES = Object.values(StoreState);

describe("STORE_TRANSITIONS", () => {
  it("allows exactly the documented pairs", () => {
    for (const from of STATES) {
      for (const to of STATES) {
        const expected = ALLOWED.some(([a, b]) => a === from && b === to);
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(expected);
      }
    }
    expect(Object.values(STORE_TRANSITIONS).flat()).toHaveLength(ALLOWED.length);
  });

  it("has no terminal outgoing edge", () => {
    expect(isTerminalState(StoreState.Deleted)).toBe(true);
    expect(isTerminalState(StoreState.CreateFailed)).toBe(true);
    expect(isTerminalState(StoreState.Active)).toBe(false);
  });

  it("never moves back to creating or draft after publishing starts", () => {
    for (const from of [StoreState.Publishing, StoreState.Active]) {
      expect(canTransition(from, StoreState.Draft)).toBe(false);
      expect(canTransition(from, StoreState.Creating)).toBe(false);
    }
  });
});

describe("mapRemoteStatus", () => {
  it("maps Gelato statuses", () => {
    expect(mapRemoteStatus(StoreRemoteStatus.Created)).toBe("draft");
    expect(mapRemoteStatus(StoreRemoteStatus.PublishingQueued)).toBe("publishing");
    expect(mapRemoteStatus(StoreRemoteStatus.Publishing)).toBe("publishing");
    expect(mapRemoteStatus(StoreRemoteStatus.Active)).toBe("active");
    expect(mapRemoteStatus(StoreRemoteStatus.PublishingError)).toBe("publish_failed");
    expect(mapRemoteStatus(StoreRemoteStatus.ReviewFailed)).toBe("publish_failed");
    expect(mapRemoteStatus(StoreRemoteStatus.Unknown)).toBeNull();
  });
});

const observe = (overrides: Partial<StoreObservationInput>) =>
  applyObservation({
    current: StoreState.Draft,
    remoteStatus: StoreRemoteStatus.Created,
    variantConnections: [StoreConnection.Connected],
    observedAt: null,
    lastObservedAt: null,
    ...overrides,
  });

describe("applyObservation", () => {
  it("advances publishing to active and to publish_failed", () => {
    expect(
      observe({ current: StoreState.Publishing, remoteStatus: StoreRemoteStatus.Active }),
    ).toMatchObject({ kind: StoreObservationKind.Applied, next: "active" });
    expect(
      observe({
        current: StoreState.Publishing,
        remoteStatus: StoreRemoteStatus.PublishingError,
      }),
    ).toMatchObject({ kind: StoreObservationKind.Applied, next: "publish_failed" });
  });

  it("moves a draft straight to active when the store has no external platform", () => {
    expect(
      observe({ current: StoreState.Draft, remoteStatus: StoreRemoteStatus.Active }),
    ).toMatchObject({ kind: StoreObservationKind.Applied, next: "active" });
    expect(
      observe({ current: StoreState.PublishFailed, remoteStatus: StoreRemoteStatus.Active }),
    ).toMatchObject({ kind: StoreObservationKind.Applied, next: "active" });
  });

  it("keeps a fresh draft whose variants are all not connected", () => {
    expect(
      observe({
        current: StoreState.Draft,
        remoteStatus: StoreRemoteStatus.Created,
        variantConnections: [StoreConnection.NotConnected],
      }),
    ).toMatchObject({ kind: StoreObservationKind.Unchanged, next: "draft" });
  });

  it("moves active to publish_failed on a later review failure", () => {
    expect(
      observe({ current: StoreState.Active, remoteStatus: StoreRemoteStatus.ReviewFailed }),
    ).toMatchObject({ next: "publish_failed" });
  });

  it("never regresses: backward observations are silent no-ops", () => {
    expect(
      observe({ current: StoreState.Active, remoteStatus: StoreRemoteStatus.Created }),
    ).toEqual({ kind: StoreObservationKind.Unchanged, next: "active", code: null });
    expect(
      observe({ current: StoreState.Active, remoteStatus: StoreRemoteStatus.Publishing }),
    ).toMatchObject({ kind: StoreObservationKind.Unchanged, next: "active" });
  });

  it("keeps the state when the observation matches", () => {
    expect(observe({})).toMatchObject({ kind: StoreObservationKind.Unchanged, next: "draft" });
  });

  it("moves active to disconnected when every variant is not connected", () => {
    expect(
      observe({
        current: StoreState.Active,
        remoteStatus: StoreRemoteStatus.Active,
        variantConnections: [StoreConnection.NotConnected, StoreConnection.NotConnected],
      }),
    ).toMatchObject({ next: "disconnected" });
    expect(
      observe({
        current: StoreState.Active,
        remoteStatus: StoreRemoteStatus.Active,
        variantConnections: [StoreConnection.NotConnected, StoreConnection.Connected],
      }),
    ).toMatchObject({ next: "active" });
  });

  it("ignores older observations", () => {
    expect(
      observe({
        current: StoreState.Publishing,
        remoteStatus: StoreRemoteStatus.Active,
        observedAt: "2026-12-07T10:00:00Z",
        lastObservedAt: "2026-12-07T11:00:00Z",
      }),
    ).toMatchObject({ kind: StoreObservationKind.Ignored, next: "publishing" });
  });

  it("never revives deleting, deleted, disconnected or creating rows", () => {
    for (const current of [
      StoreState.Deleting,
      StoreState.Deleted,
      StoreState.Disconnected,
      StoreState.CreateFailed,
    ]) {
      expect(observe({ current, remoteStatus: StoreRemoteStatus.Active }).next).toBe(current);
    }
    for (const current of [StoreState.Creating, StoreState.CreateUnknown]) {
      const result = observe({ current, remoteStatus: StoreRemoteStatus.Active });
      expect(result.next).toBe(current);
      expect(result.kind).toBe(StoreObservationKind.Ignored);
    }
  });

  it("keeps the state on an unknown remote status", () => {
    expect(
      observe({ current: StoreState.Active, remoteStatus: StoreRemoteStatus.Unknown }).next,
    ).toBe("active");
  });
});
