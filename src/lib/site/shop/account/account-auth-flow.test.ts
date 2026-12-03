import { describe, expect, it } from "vitest";
import {
  AccountCodeFlow,
  CodeRouteDecision,
  codeFlowOf,
  decideCodeRoute,
  destinationAfterStepUp,
  destinationAfterVerify,
  isEmailAddress,
  maskEmail,
  parseCodeSearch,
  parseSignInSearch,
  RESEND_COOLDOWN_SECONDS,
  searchWithReturnTo,
  shouldRequestStepUp,
} from "./account-auth-flow";
import { AccountNext } from "./account-types";
import { ACCOUNT_PATH, ACCOUNT_RESET_PASSWORD_PATH, accountHref } from "./account-paths";

describe("maskEmail", () => {
  it("keeps the first character and the domain", () => {
    expect(maskEmail("daniel@gmail.com")).toBe("d***@gmail.com");
    expect(maskEmail("  a@b.pt ")).toBe("a***@b.pt");
  });

  it("hides everything when there is no usable local part", () => {
    expect(maskEmail("")).toBe("***");
    expect(maskEmail("nope")).toBe("***");
    expect(maskEmail("@x.com")).toBe("***");
  });
});

describe("isEmailAddress", () => {
  it("validates plain addresses", () => {
    expect(isEmailAddress("a@b.pt")).toBe(true);
    expect(isEmailAddress("a@")).toBe(false);
    expect(isEmailAddress("")).toBe(false);
  });
});

describe("search parsing", () => {
  it("defaults the code purpose to login", () => {
    expect(codeFlowOf(undefined)).toBe(AccountCodeFlow.Login);
    expect(codeFlowOf("step_up")).toBe(AccountCodeFlow.Login);
    expect(codeFlowOf("reset")).toBe(AccountCodeFlow.Reset);
  });

  it("drops unsafe returnTo", () => {
    expect(parseCodeSearch({ purpose: "reset", returnTo: "//evil.com" })).toEqual({
      purpose: AccountCodeFlow.Reset,
    });
    expect(parseCodeSearch({ returnTo: "/account/orders" })).toEqual({
      purpose: AccountCodeFlow.Login,
      returnTo: "/account/orders",
    });
  });

  it("only accepts the oauth error marker", () => {
    expect(parseSignInSearch({ error: "oauth" })).toEqual({ error: "oauth" });
    expect(parseSignInSearch({ error: "x", returnTo: "/shop" })).toEqual({});
  });

  it("builds a returnTo search only when present", () => {
    expect(searchWithReturnTo(undefined)).toEqual({});
    expect(searchWithReturnTo("/account")).toEqual({ returnTo: "/account" });
  });
});

describe("destinationAfterVerify", () => {
  it("sends reset and set_password to the password step keeping returnTo", () => {
    expect(destinationAfterVerify(AccountCodeFlow.Reset, AccountNext.Done, undefined)).toBe(
      ACCOUNT_RESET_PASSWORD_PATH,
    );
    expect(
      destinationAfterVerify(AccountCodeFlow.Login, AccountNext.SetPassword, "/account/settings"),
    ).toBe(`${ACCOUNT_RESET_PASSWORD_PATH}?returnTo=%2Faccount%2Fsettings`);
  });

  it("uses a safe returnTo or the account home", () => {
    expect(destinationAfterVerify(AccountCodeFlow.Login, AccountNext.Orders, undefined)).toBe(
      ACCOUNT_PATH,
    );
    expect(destinationAfterVerify(AccountCodeFlow.Login, AccountNext.Done, "/checkout")).toBe(
      ACCOUNT_PATH,
    );
    expect(
      destinationAfterVerify(AccountCodeFlow.Login, AccountNext.Done, "/account/orders/1"),
    ).toBe("/account/orders/1");
  });
});

describe("accountHref", () => {
  it("keeps account paths untouched", () => {
    expect(accountHref("/account/sign-in")).toBe("/account/sign-in");
  });
});

describe("decideCodeRoute", () => {
  const anonymous = { signedIn: false } as const;
  const withoutStepUp = { signedIn: true, stepUpActive: false } as const;
  const withStepUp = { signedIn: true, stepUpActive: true } as const;

  it("lets anonymous users stay for both purposes", () => {
    expect(decideCodeRoute(AccountCodeFlow.Login, anonymous)).toBe(CodeRouteDecision.Stay);
    expect(decideCodeRoute(AccountCodeFlow.Reset, anonymous)).toBe(CodeRouteDecision.Stay);
  });

  it("redirects a signed-in user away from the plain sign-in code", () => {
    expect(decideCodeRoute(AccountCodeFlow.Login, withoutStepUp)).toBe(CodeRouteDecision.Redirect);
    expect(decideCodeRoute(AccountCodeFlow.Login, withStepUp)).toBe(CodeRouteDecision.Redirect);
  });

  it("keeps a signed-in user without step-up on the reset code as a step-up", () => {
    expect(decideCodeRoute(AccountCodeFlow.Reset, withoutStepUp)).toBe(CodeRouteDecision.StepUp);
  });

  it("redirects a signed-in user whose step-up is already active", () => {
    expect(decideCodeRoute(AccountCodeFlow.Reset, withStepUp)).toBe(CodeRouteDecision.Redirect);
  });
});

describe("destinationAfterStepUp", () => {
  it("returns to the safe returnTo or the reset password page", () => {
    expect(destinationAfterStepUp("/account/reset-password")).toBe("/account/reset-password");
    expect(destinationAfterStepUp("//evil.com")).toBe(ACCOUNT_RESET_PASSWORD_PATH);
    expect(destinationAfterStepUp(undefined)).toBe(ACCOUNT_RESET_PASSWORD_PATH);
  });
});

describe("shouldRequestStepUp", () => {
  const NOW = 1_000_000;

  it("requests when nothing was requested yet", () => {
    expect(shouldRequestStepUp(null, NOW)).toBe(true);
  });

  it("skips inside the cooldown window", () => {
    expect(shouldRequestStepUp(NOW - 1000, NOW)).toBe(false);
  });

  it("requests again after the window", () => {
    expect(shouldRequestStepUp(NOW - RESEND_COOLDOWN_SECONDS * 1000, NOW)).toBe(true);
  });

  it("requests when the stored time is in the future", () => {
    expect(shouldRequestStepUp(NOW + 5000, NOW)).toBe(true);
  });
});
