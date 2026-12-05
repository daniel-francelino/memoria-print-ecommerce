export type StorePauseState = {
  paused: boolean;
  version: number;
  lastReason: string | null;
  lastChangedAt: string | null;
};
