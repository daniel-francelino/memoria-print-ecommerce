import { describe, expect, it, vi } from "vitest";
import { PaymentErrorCode } from "@/lib/shared/payments/errors";
import {
  AppEnv,
  StripeEnvName,
  livemodeOfKey,
  resolveExpectedLivemode,
} from "@/lib/shared/payments/stripe/environment";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

const TEST_KEY = "rk_test_abc";
const LIVE_KEY = "rk_live_abc";

const env =
  (values: Record<string, string>) =>
  (name: string): string | undefined =>
    values[name];

describe("livemodeOfKey", () => {
  it("maps key prefixes to a mode", () => {
    expect(livemodeOfKey(TEST_KEY)).toBe(false);
    expect(livemodeOfKey(LIVE_KEY)).toBe(true);
    expect(livemodeOfKey("sk_live_abc")).toBeNull();
    expect(livemodeOfKey("sk_test_abc")).toBe(false);
  });
});

describe("resolveExpectedLivemode", () => {
  it("accepts a test key in a test environment and a live key in a live one", () => {
    const test = { [StripeEnvName.SecretKey]: TEST_KEY, [StripeEnvName.AppEnv]: AppEnv.Test };
    const live = { [StripeEnvName.SecretKey]: LIVE_KEY, [StripeEnvName.AppEnv]: AppEnv.Live };
    expect(resolveExpectedLivemode(env(test))).toEqual({ secretKey: TEST_KEY, livemode: false });
    expect(resolveExpectedLivemode(env(live))).toEqual({ secretKey: LIVE_KEY, livemode: true });
  });

  it("derives the mode from the key when APP_ENV is absent", () => {
    expect(resolveExpectedLivemode(env({ [StripeEnvName.SecretKey]: TEST_KEY })).livemode).toBe(
      false,
    );
  });

  it("fails closed in production when APP_ENV is missing", () => {
    const read = env({ [StripeEnvName.SecretKey]: LIVE_KEY });
    expect(() => resolveExpectedLivemode(read, true)).toThrowError(
      expect.objectContaining({ code: PaymentErrorCode.ConfigInvalid }),
    );
  });

  it("accepts a matching APP_ENV in production", () => {
    const read = env({ [StripeEnvName.SecretKey]: LIVE_KEY, [StripeEnvName.AppEnv]: AppEnv.Live });
    expect(resolveExpectedLivemode(read, true).livemode).toBe(true);
  });

  it.each([
    ["live key outside production", LIVE_KEY, AppEnv.Test],
    ["test key in production", TEST_KEY, AppEnv.Live],
    ["unknown environment name", TEST_KEY, "staging"],
    ["unrecognized key", "sk_live_abc", AppEnv.Test],
    ["missing key", "", AppEnv.Test],
  ])("rejects %s with a config error", (_label, key, appEnv) => {
    const read = env({ [StripeEnvName.SecretKey]: key, [StripeEnvName.AppEnv]: appEnv });
    expect(() => resolveExpectedLivemode(read, true)).toThrowError(
      expect.objectContaining({ code: PaymentErrorCode.ConfigInvalid }),
    );
    expect(() => resolveExpectedLivemode(read, false)).toThrowError(
      expect.objectContaining({ code: PaymentErrorCode.ConfigInvalid }),
    );
  });
});
