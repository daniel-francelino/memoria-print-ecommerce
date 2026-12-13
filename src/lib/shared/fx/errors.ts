import type { ValueOf } from "@/lib/shared/enums";

export const FxErrorCode = {
  Network: "network",
  Timeout: "timeout",
  Unavailable: "unavailable",
  UnexpectedResponse: "unexpected_response",
  UnsupportedBase: "unsupported_base",
  InvalidRequest: "invalid_request",
} as const;

export type FxErrorCode = ValueOf<typeof FxErrorCode>;

export class FxError extends Error {
  readonly code: FxErrorCode;

  constructor(code: FxErrorCode, status: number | null = null) {
    super(status === null ? code : `${code} (${status})`);
    this.name = "FxError";
    this.code = code;
  }
}
