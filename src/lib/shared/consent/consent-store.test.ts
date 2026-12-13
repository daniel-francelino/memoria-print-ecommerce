import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_COOKIE_NAME, ConsentStatus } from "@/lib/shared/consent/consent-constants";

const jar = vi.hoisted(() => ({ value: "", writes: [] as string[] }));

const load = async () => {
  vi.resetModules();
  return import("@/lib/shared/consent/consent-store");
};

beforeEach(() => {
  jar.value = "";
  jar.writes = [];
  vi.stubGlobal("document", {
    get cookie() {
      return jar.value;
    },
    set cookie(next: string) {
      jar.writes.push(next);
      jar.value = next.split(";")[0] ?? "";
    },
  });
  vi.stubGlobal("window", { location: { protocol: "http:" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("consent store", () => {
  it("is not granted and writes nothing before a choice", async () => {
    const store = await load();
    expect(store.getConsent()).toBeNull();
    expect(store.isConsentGranted()).toBe(false);
    expect(jar.writes).toEqual([]);
  });

  it("reads a stored choice", async () => {
    jar.value = `${CONSENT_COOKIE_NAME}=v1.granted`;
    const store = await load();
    expect(store.isConsentGranted()).toBe(true);
  });

  it("writes the cookie and notifies subscribers", async () => {
    const store = await load();
    const seen: Array<ConsentStatus | null> = [];
    store.subscribeConsent((status) => seen.push(status));
    store.setConsent(ConsentStatus.Granted);
    store.setConsent(ConsentStatus.Denied);
    expect(seen).toEqual([ConsentStatus.Granted, ConsentStatus.Denied]);
    expect(jar.writes).toHaveLength(2);
    expect(store.isConsentGranted()).toBe(false);
  });

  it("marks the cookie Secure on https", async () => {
    vi.stubGlobal("window", { location: { protocol: "https:" } });
    const store = await load();
    store.setConsent(ConsentStatus.Granted);
    expect(jar.writes[0]).toContain("Secure");
  });

  it("runs the granted callback only after a grant and stops after unsubscribe", async () => {
    const store = await load();
    const callback = vi.fn();
    const stop = store.onConsentGranted(callback);
    expect(callback).not.toHaveBeenCalled();
    store.setConsent(ConsentStatus.Denied);
    expect(callback).not.toHaveBeenCalled();
    store.setConsent(ConsentStatus.Granted);
    expect(callback).toHaveBeenCalledTimes(1);
    stop();
    store.setConsent(ConsentStatus.Granted);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("calls the granted callback at once when already granted", async () => {
    jar.value = `${CONSENT_COOKIE_NAME}=v1.granted`;
    const store = await load();
    const callback = vi.fn();
    store.onConsentGranted(callback);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("a stale version is not granted", async () => {
    jar.value = `${CONSENT_COOKIE_NAME}=v0.granted`;
    const store = await load();
    expect(store.isConsentGranted()).toBe(false);
  });

  it("refresh publishes a changed cookie", async () => {
    const store = await load();
    const seen: Array<ConsentStatus | null> = [];
    store.subscribeConsent((status) => seen.push(status));
    jar.value = `${CONSENT_COOKIE_NAME}=v1.denied`;
    expect(store.refreshConsent()).toBe(ConsentStatus.Denied);
    expect(seen).toEqual([ConsentStatus.Denied]);
  });

  it("treats Global Privacy Control as denied despite a granted cookie", async () => {
    vi.stubGlobal("navigator", { globalPrivacyControl: true });
    jar.value = `${CONSENT_COOKIE_NAME}=v1.granted`;
    const store = await load();
    expect(store.getConsent()).toBe(ConsentStatus.Denied);
    expect(store.isConsentGranted()).toBe(false);
  });

  it("stores denied when a grant is requested under Global Privacy Control", async () => {
    vi.stubGlobal("navigator", { globalPrivacyControl: true });
    const store = await load();
    expect(store.setConsent(ConsentStatus.Granted)).toBe(ConsentStatus.Denied);
    expect(store.isConsentGranted()).toBe(false);
    expect(jar.writes[0]).toContain("v1.denied");
  });

  it("ignores a non-true globalPrivacyControl value", async () => {
    vi.stubGlobal("navigator", { globalPrivacyControl: false });
    const store = await load();
    expect(store.setConsent(ConsentStatus.Granted)).toBe(ConsentStatus.Granted);
    expect(store.isConsentGranted()).toBe(true);
  });
});
