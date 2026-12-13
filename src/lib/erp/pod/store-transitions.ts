export const StoreState = {
  Creating: "creating",
  CreateUnknown: "create_unknown",
  CreateFailed: "create_failed",
  Draft: "draft",
  Publishing: "publishing",
  Active: "active",
  PublishFailed: "publish_failed",
  Disconnected: "disconnected",
  Deleting: "deleting",
  Deleted: "deleted",
} as const;
export type StoreState = (typeof StoreState)[keyof typeof StoreState];

export const StoreRemoteStatus = {
  Created: "created",
  PublishingQueued: "publishing_queued",
  Publishing: "publishing",
  PublishingError: "publishing_error",
  ReviewFailed: "review_failed",
  Active: "active",
  Unknown: "unknown",
} as const;
export type StoreRemoteStatus = (typeof StoreRemoteStatus)[keyof typeof StoreRemoteStatus];

export const StoreConnection = {
  Pending: "pending",
  Created: "created",
  Connected: "connected",
  NotConnected: "not_connected",
  Ignored: "ignored",
  Unknown: "unknown",
} as const;
export type StoreConnection = (typeof StoreConnection)[keyof typeof StoreConnection];

export const StoreObservationCode = {
  RemoteDrift: "remote_drift",
} as const;

export const STORE_TRANSITIONS: Readonly<Record<StoreState, readonly StoreState[]>> = {
  [StoreState.Creating]: [StoreState.Draft, StoreState.CreateUnknown, StoreState.CreateFailed],
  [StoreState.CreateUnknown]: [StoreState.Draft, StoreState.CreateFailed, StoreState.Deleting],
  [StoreState.CreateFailed]: [],
  [StoreState.Draft]: [
    StoreState.Publishing,
    StoreState.Active,
    StoreState.PublishFailed,
    StoreState.Disconnected,
    StoreState.Deleting,
  ],
  [StoreState.Publishing]: [
    StoreState.Active,
    StoreState.PublishFailed,
    StoreState.Disconnected,
    StoreState.Deleting,
  ],
  [StoreState.PublishFailed]: [
    StoreState.Publishing,
    StoreState.Active,
    StoreState.Disconnected,
    StoreState.Deleting,
  ],
  [StoreState.Active]: [StoreState.PublishFailed, StoreState.Disconnected, StoreState.Deleting],
  [StoreState.Disconnected]: [
    StoreState.Publishing,
    StoreState.Active,
    StoreState.PublishFailed,
    StoreState.Deleting,
  ],
  [StoreState.Deleting]: [StoreState.Deleted],
  [StoreState.Deleted]: [],
};

export const STORE_TERMINAL_STATES: readonly StoreState[] = [
  StoreState.CreateFailed,
  StoreState.Deleted,
];

export const STORE_LIVE_STATES: readonly StoreState[] = [
  StoreState.Draft,
  StoreState.Publishing,
  StoreState.Active,
  StoreState.PublishFailed,
  StoreState.Disconnected,
  StoreState.Deleting,
];

const STORE_REMOTE_TO_STATE: Readonly<Record<StoreRemoteStatus, StoreState | null>> = {
  [StoreRemoteStatus.Created]: StoreState.Draft,
  [StoreRemoteStatus.PublishingQueued]: StoreState.Publishing,
  [StoreRemoteStatus.Publishing]: StoreState.Publishing,
  [StoreRemoteStatus.Active]: StoreState.Active,
  [StoreRemoteStatus.PublishingError]: StoreState.PublishFailed,
  [StoreRemoteStatus.ReviewFailed]: StoreState.PublishFailed,
  [StoreRemoteStatus.Unknown]: null,
};

export const StoreObservationKind = {
  Applied: "applied",
  Unchanged: "unchanged",
  Drift: "drift",
  Ignored: "ignored",
} as const;
export type StoreObservationKind = (typeof StoreObservationKind)[keyof typeof StoreObservationKind];

export type StoreObservationInput = {
  current: StoreState;
  remoteStatus: StoreRemoteStatus;
  variantConnections: readonly StoreConnection[];
  observedAt: string | null;
  lastObservedAt: string | null;
};

export type StoreObservationResult = {
  kind: StoreObservationKind;
  next: StoreState;
  code: string | null;
};

export function canTransition(from: StoreState, to: StoreState): boolean {
  return STORE_TRANSITIONS[from].includes(to);
}

export function isTerminalState(state: StoreState): boolean {
  return STORE_TERMINAL_STATES.includes(state);
}

export function mapRemoteStatus(status: StoreRemoteStatus): StoreState | null {
  return STORE_REMOTE_TO_STATE[status];
}

const isOlder = (observedAt: string | null, lastObservedAt: string | null): boolean => {
  if (!observedAt || !lastObservedAt) return false;
  const observed = Date.parse(observedAt);
  const last = Date.parse(lastObservedAt);
  return Number.isFinite(observed) && Number.isFinite(last) && observed < last;
};

const allDisconnected = (connections: readonly StoreConnection[]): boolean =>
  connections.length > 0 && connections.every((item) => item === StoreConnection.NotConnected);

const isBackward = (current: StoreState, target: StoreState): boolean =>
  (target === StoreState.Draft && current !== StoreState.Draft) ||
  (target === StoreState.Publishing && current === StoreState.Active);

export function applyObservation(input: StoreObservationInput): StoreObservationResult {
  const { current } = input;
  const unchanged = { kind: StoreObservationKind.Unchanged, next: current, code: null };
  if (isOlder(input.observedAt, input.lastObservedAt)) {
    return { kind: StoreObservationKind.Ignored, next: current, code: null };
  }
  if (current === StoreState.Creating || current === StoreState.CreateUnknown) {
    return { kind: StoreObservationKind.Ignored, next: current, code: null };
  }
  if (isTerminalState(current) || current === StoreState.Deleting) return unchanged;
  if (current === StoreState.Disconnected) return unchanged;

  if (current === StoreState.Active && allDisconnected(input.variantConnections)) {
    return { kind: StoreObservationKind.Applied, next: StoreState.Disconnected, code: null };
  }

  const target = mapRemoteStatus(input.remoteStatus);
  if (target === null || target === current) return unchanged;
  if (canTransition(current, target)) {
    return { kind: StoreObservationKind.Applied, next: target, code: null };
  }
  if (isBackward(current, target)) return unchanged;
  return {
    kind: StoreObservationKind.Drift,
    next: current,
    code: StoreObservationCode.RemoteDrift,
  };
}
