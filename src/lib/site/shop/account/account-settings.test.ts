import { describe, expect, it } from "vitest";
import {
  SettingsNotice,
  SettingsStepUpAction,
  linkedHref,
  needsStepUp,
  parseSettingsSearch,
  preferenceLocaleOf,
  signInMethodsOf,
  stepUpActionOf,
} from "./account-settings";
import { readPendingLink } from "./account-google-link";
import { signGoogleCookie } from "./account-google";
import { AccountActionReason, AccountCredentialKind } from "./account-types";

const SECRET = "s".repeat(40);
const STATE = "S".repeat(43);
const VERIFIER = "V".repeat(43);
const NONCE = "N".repeat(43);

describe("parseSettingsSearch", () => {
  it("keeps only the known notice", () => {
    expect(parseSettingsSearch({ notice: "google_linked" })).toEqual({
      notice: SettingsNotice.GoogleLinked,
    });
    expect(parseSettingsSearch({ notice: "<script>" })).toEqual({});
    expect(parseSettingsSearch({})).toEqual({});
  });

  it("builds the linked destination", () => {
    expect(linkedHref("en")).toBe("/en/account/settings?notice=google_linked");
  });
});

describe("preferenceLocaleOf", () => {
  it("normalizes to a supported locale", () => {
    expect(preferenceLocaleOf("en")).toBe("en");
    expect(preferenceLocaleOf("pt-PT")).toBe("pt");
    expect(preferenceLocaleOf("ES")).toBe("es");
    expect(preferenceLocaleOf("fr")).toBe("pt");
    expect(preferenceLocaleOf(null)).toBe("pt");
  });
});

describe("signInMethodsOf", () => {
  it("reads password and google from the credential kinds", () => {
    expect(signInMethodsOf([AccountCredentialKind.EmailCode])).toEqual({
      password: false,
      google: false,
    });
    expect(
      signInMethodsOf([
        AccountCredentialKind.EmailCode,
        AccountCredentialKind.Password,
        AccountCredentialKind.OauthGoogle,
      ]),
    ).toEqual({ password: true, google: true });
  });
});

describe("step-up decisions", () => {
  it("asks for step-up only when it is not active", () => {
    expect(stepUpActionOf(true)).toBe(SettingsStepUpAction.Proceed);
    expect(stepUpActionOf(false)).toBe(SettingsStepUpAction.StepUp);
  });

  it("detects a step-up refusal", () => {
    expect(
      needsStepUp({ ok: false, reason: AccountActionReason.StepUpRequired, message: "x" }),
    ).toBe(true);
    expect(needsStepUp({ ok: false, reason: AccountActionReason.Generic, message: "x" })).toBe(
      false,
    );
    expect(needsStepUp({ ok: true })).toBe(false);
  });
});

describe("readPendingLink", () => {
  it("masks the e-mail of a pending link flow", async () => {
    const raw = await signGoogleCookie(SECRET, {
      state: STATE,
      verifier: "",
      nonce: "",
      email: "daniel@gmail.com",
      next: "",
    });
    expect(await readPendingLink(SECRET, raw)).toEqual({
      pending: true,
      maskedEmail: "d***@gmail.com",
    });
  });

  it("treats a started (not pending) flow, a bad signature and a missing cookie as none", async () => {
    const started = await signGoogleCookie(SECRET, {
      state: STATE,
      verifier: VERIFIER,
      nonce: NONCE,
      email: "",
      next: "",
    });
    expect(await readPendingLink(SECRET, started)).toEqual({ pending: false });
    expect(await readPendingLink("t".repeat(40), started)).toEqual({ pending: false });
    expect(await readPendingLink(SECRET, null)).toEqual({ pending: false });
    expect(await readPendingLink(null, started)).toEqual({ pending: false });
  });
});
