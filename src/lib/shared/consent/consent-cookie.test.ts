import { describe, expect, it } from "vitest";
import {
  CONSENT_COOKIE_MAX_AGE_SECONDS,
  CONSENT_COOKIE_NAME,
  CONSENT_POLICY_VERSION,
  ConsentStatus,
} from "@/lib/shared/consent/consent-constants";
import {
  isConsentStatus,
  parseConsentValue,
  readConsentFromCookieHeader,
  serializeConsentCookie,
  serializeConsentValue,
} from "@/lib/shared/consent/consent-cookie";

describe("consent value", () => {
  it("serializes the current version and status", () => {
    expect(serializeConsentValue(ConsentStatus.Granted)).toBe(`v${CONSENT_POLICY_VERSION}.granted`);
    expect(serializeConsentValue(ConsentStatus.Denied)).toBe(`v${CONSENT_POLICY_VERSION}.denied`);
  });

  it("round-trips both statuses", () => {
    for (const status of Object.values(ConsentStatus))
      expect(parseConsentValue(serializeConsentValue(status))).toBe(status);
  });

  it("asks again when the version differs", () => {
    expect(parseConsentValue("v0.granted")).toBeNull();
    expect(parseConsentValue(`v${CONSENT_POLICY_VERSION + 1}.granted`)).toBeNull();
    expect(parseConsentValue("v2.denied", 2)).toBe(ConsentStatus.Denied);
  });

  it("treats garbage as not decided", () => {
    for (const value of [
      "",
      "granted",
      "v1",
      "v1.",
      "v.granted",
      "v1.maybe",
      "v1.granted.extra",
      "V1.granted",
      " v1.granted",
      "v1.GRANTED",
      "v01.granted",
      "v1.granted;",
      "v99999999.granted",
    ])
      expect(parseConsentValue(value)).toBeNull();
    expect(parseConsentValue(null)).toBeNull();
    expect(parseConsentValue(undefined)).toBeNull();
  });
});

describe("cookie header", () => {
  const granted = serializeConsentValue(ConsentStatus.Granted);
  const denied = serializeConsentValue(ConsentStatus.Denied);

  it("finds the consent cookie among others", () => {
    expect(readConsentFromCookieHeader(`a=1; ${CONSENT_COOKIE_NAME}=${granted}; mp_cart=zzz`)).toBe(
      ConsentStatus.Granted,
    );
    expect(readConsentFromCookieHeader(`${CONSENT_COOKIE_NAME}=${denied}`)).toBe(
      ConsentStatus.Denied,
    );
  });

  it("returns null when absent, empty or stale", () => {
    expect(readConsentFromCookieHeader(null)).toBeNull();
    expect(readConsentFromCookieHeader("")).toBeNull();
    expect(readConsentFromCookieHeader("a=1; b=2")).toBeNull();
    expect(readConsentFromCookieHeader(`${CONSENT_COOKIE_NAME}=v0.granted`)).toBeNull();
    expect(readConsentFromCookieHeader(`${CONSENT_COOKIE_NAME}=`)).toBeNull();
  });

  it("does not match a cookie that only contains the name", () => {
    expect(readConsentFromCookieHeader(`x_${CONSENT_COOKIE_NAME}=${granted}`)).toBeNull();
    expect(readConsentFromCookieHeader(`${CONSENT_COOKIE_NAME}x=${granted}`)).toBeNull();
  });
});

describe("serialized cookie", () => {
  it("carries the planned attributes", () => {
    const cookie = serializeConsentCookie(ConsentStatus.Granted);
    const parts = cookie.split("; ");
    expect(parts[0]).toBe(`${CONSENT_COOKIE_NAME}=v${CONSENT_POLICY_VERSION}.granted`);
    expect(parts).toContain("Path=/");
    expect(parts).toContain(`Max-Age=${CONSENT_COOKIE_MAX_AGE_SECONDS}`);
    expect(parts).toContain("SameSite=Lax");
    expect(cookie).not.toMatch(/Domain|HttpOnly/i);
    expect(parts).not.toContain("Secure");
  });

  it("adds Secure only when asked", () => {
    expect(serializeConsentCookie(ConsentStatus.Denied, { secure: true }).split("; ")).toContain(
      "Secure",
    );
  });

  it("keeps 180 days", () => {
    expect(CONSENT_COOKIE_MAX_AGE_SECONDS).toBe(180 * 24 * 60 * 60);
  });

  it("parses what it writes", () => {
    const written = serializeConsentCookie(ConsentStatus.Denied).split("; ")[0];
    expect(readConsentFromCookieHeader(written)).toBe(ConsentStatus.Denied);
  });
});

describe("status guard", () => {
  it("accepts only the two statuses", () => {
    expect(isConsentStatus("granted")).toBe(true);
    expect(isConsentStatus("denied")).toBe(true);
    expect(isConsentStatus("pending")).toBe(false);
    expect(isConsentStatus(undefined)).toBe(false);
  });
});
