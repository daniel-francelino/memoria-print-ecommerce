export type StoreCapState = {
  dailyCap: number | null;
  weeklyCap: number;
  active: boolean;
  version: number;
};

export type StoreCapUsage = {
  orders24h: number;
  orders7d: number;
  nextDailyFreeAt: string | null;
  nextWeeklyFreeAt: string | null;
};

export type MarginFloorRow = {
  currency: string;
  minCents: number | null;
  version: number | null;
};

export type MethodFeeRow = {
  method: string;
  currency: string;
  feeBps: number;
  feeFixedCents: number;
  version: number;
};

export type FxBufferState = {
  bps: number | null;
};

export type StoreLimitsState = {
  caps: StoreCapState;
  usage: StoreCapUsage | null;
  floors: MarginFloorRow[];
  fxBuffer: FxBufferState | null;
  methodFees: MethodFeeRow[] | null;
  methods: string[];
};
