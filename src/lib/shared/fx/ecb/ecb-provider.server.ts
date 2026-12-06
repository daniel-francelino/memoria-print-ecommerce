import { FxError, FxErrorCode } from "@/lib/shared/fx/errors";
import {
  ECB_DAILY_URL,
  ECB_DEFAULT_TIMEOUT_MS,
  ECB_MAX_BODY_CHARS,
  ECB_SOURCE_CODE,
} from "@/lib/shared/fx/ecb/endpoints";
import { mapEcbDaily } from "@/lib/shared/fx/ecb/mapping";
import type { FxRateProvider } from "@/lib/shared/fx/types";

const HTTP_CLIENT_ERROR_FLOOR = 400;
const HTTP_SERVER_ERROR_FLOOR = 500;

export type EcbFetch = (input: string, init: RequestInit) => Promise<Response>;

export type EcbConfig = {
  fetch?: EcbFetch;
  timeoutMs?: number;
  url?: string;
};

export function createEcbFxProvider(config: EcbConfig = {}): FxRateProvider {
  const send: EcbFetch = config.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = config.timeoutMs ?? ECB_DEFAULT_TIMEOUT_MS;
  const url = config.url ?? ECB_DAILY_URL;

  return {
    code: ECB_SOURCE_CODE,
    async fetchRates(query, signal) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const relay = () => controller.abort();
      signal?.addEventListener("abort", relay, { once: true });
      try {
        let response: Response;
        try {
          response = await send(url, { method: "GET", signal: controller.signal });
        } catch {
          throw new FxError(controller.signal.aborted ? FxErrorCode.Timeout : FxErrorCode.Network);
        }
        if (response.status >= HTTP_SERVER_ERROR_FLOOR) {
          throw new FxError(FxErrorCode.Unavailable, response.status);
        }
        if (!response.ok || response.status >= HTTP_CLIENT_ERROR_FLOOR) {
          throw new FxError(FxErrorCode.UnexpectedResponse, response.status);
        }
        let body: string;
        try {
          body = await response.text();
        } catch {
          throw new FxError(controller.signal.aborted ? FxErrorCode.Timeout : FxErrorCode.Network);
        }
        if (body.length === 0 || body.length > ECB_MAX_BODY_CHARS) {
          throw new FxError(FxErrorCode.UnexpectedResponse);
        }
        return mapEcbDaily(body, query);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", relay);
      }
    },
  };
}
