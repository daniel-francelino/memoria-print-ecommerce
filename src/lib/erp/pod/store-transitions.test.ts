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
  ["draft", "publishing"],
  ["draft", "disconnected"],
  ["draft", "deleting"],
  ["publishing", "active"],
  ["publishing", "publish_failed"],
  ["publish_failed", "publishing"],
  ["publish_failed", "disconnected"],
  ["publish_failed", "deleting"],
  ["active", "publish_failed"],
  ["active", "disconnected"],
  ["active", "deleting"],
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
    for (const from of [StoreState.Publishing, StoreState.Active, StoreState.Disconnected]) {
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

  it("moves active to publish_failed on a later review failure", () => {
    expect(
      observe({ current: StoreState.Active, remoteStatus: StoreRemoteStatus.ReviewFailed }),
    ).toMatchObject({ next: "publish_failed" });
  });

  it("never regresses: created observed while active is drift", () => {
    expect(
      observe({ current: StoreState.Active, remoteStatus: StoreRemoteStatus.Created }),
    ).toEqual({ kind: StoreObservationKind.Drift, next: "active", code: "remote_drift" });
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
