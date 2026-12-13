import { describe, expect, it } from "vitest";
import {
  AccountCodeFlow,
  CodeRouteDecision,
  codeFlowOf,
  decideCodeRoute,
  destinationAfterSignUpPassword,
  destinationAfterStepUp,
  destinationAfterVerify,
  isEmailAddress,
  maskEmail,
  parseCodeSearch,
  parsePasswordStepSearch,
  passwordStepHref,
  parseSignInSearch,
  RESEND_COOLDOWN_SECONDS,
  searchWithReturnTo,
  shouldRequestStepUp,
} from "./account-auth-flow";
import { AccountNext } from "./account-types";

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
    expect(parseCodeSearch({ returnTo: "/pt/conta/pedidos" })).toEqual({
      purpose: AccountCodeFlow.Login,
      returnTo: "/pt/conta/pedidos",
    });
  });

  it("keeps the sign-up flag only for the reset purpose", () => {
    expect(parseCodeSearch({ purpose: "reset", signUp: true })).toEqual({
      purpose: AccountCodeFlow.Reset,
      signUp: true,
    });
    expect(parseCodeSearch({ purpose: "reset", signUp: "true" }).signUp).toBe(true);
    expect(parseCodeSearch({ purpose: "login", signUp: true })).toEqual({
      purpose: AccountCodeFlow.Login,
    });
    expect(parseCodeSearch({ purpose: "reset", signUp: "yes" }).signUp).toBeUndefined();
  });

  it("parses the password step search", () => {
    expect(parsePasswordStepSearch({ signUp: true, returnTo: "/pt/conta/pedidos" })).toEqual({
      signUp: true,
      returnTo: "/pt/conta/pedidos",
    });
    expect(parsePasswordStepSearch({ signUp: false, returnTo: "//evil.com" })).toEqual({});
  });

  it("only accepts the oauth error marker", () => {
    expect(parseSignInSearch({ error: "oauth" })).toEqual({ error: "oauth" });
    expect(parseSignInSearch({ error: "x", returnTo: "/shop" })).toEqual({});
  });

  it("builds a returnTo search only when present", () => {
    expect(searchWithReturnTo(undefined)).toEqual({});
    expect(searchWithReturnTo("/pt/conta")).toEqual({ returnTo: "/pt/conta" });
  });
});

const HOME = "/pt/conta";
const RESET = "/pt/conta/redefinir";

describe("destinationAfterVerify", () => {
  it("sends reset and set_password to the password step keeping returnTo", () => {
    expect(destinationAfterVerify("pt", AccountCodeFlow.Reset, AccountNext.Done, undefined)).toBe(
      RESET,
    );
    expect(
      destinationAfterVerify(
        "pt",
        AccountCodeFlow.Login,
        AccountNext.SetPassword,
        "/pt/conta/definicoes",
      ),
    ).toBe(`${RESET}?returnTo=%2Fpt%2Fconta%2Fdefinicoes`);
  });

  it("keeps the sign-up flag on the password step only for reset", () => {
    expect(
      destinationAfterVerify("pt", AccountCodeFlow.Reset, AccountNext.SetPassword, undefined, true),
    ).toBe(`${RESET}?signUp=true`);
    expect(
      destinationAfterVerify(
        "pt",
        AccountCodeFlow.Reset,
        AccountNext.SetPassword,
        "/pt/conta/pedidos/1",
        true,
      ),
    ).toBe(`${RESET}?returnTo=%2Fpt%2Fconta%2Fpedidos%2F1&signUp=true`);
    expect(
      destinationAfterVerify("pt", AccountCodeFlow.Login, AccountNext.Orders, undefined, true),
    ).toBe(HOME);
  });

  it("builds the password step href", () => {
    expect(passwordStepHref("pt", undefined, false)).toBe(RESET);
    expect(passwordStepHref("pt", "//evil.com", true)).toBe(`${RESET}?signUp=true`);
  });

  it("sends a finished sign-up to a safe returnTo or the account home", () => {
    expect(destinationAfterSignUpPassword("pt", undefined)).toBe(HOME);
    expect(destinationAfterSignUpPassword("pt", "https://evil.com")).toBe(HOME);
    expect(destinationAfterSignUpPassword("pt", "/pt/conta/pedidos/1")).toBe("/pt/conta/pedidos/1");
  });

  it("uses a safe returnTo or the account home", () => {
    expect(destinationAfterVerify("pt", AccountCodeFlow.Login, AccountNext.Orders, undefined)).toBe(
      HOME,
    );
    expect(
      destinationAfterVerify("pt", AccountCodeFlow.Login, AccountNext.Done, "/pt/pagamento"),
    ).toBe("/pt/pagamento");
    expect(
      destinationAfterVerify("pt", AccountCodeFlow.Login, AccountNext.Done, "/pt/conta/pedidos/1"),
    ).toBe("/pt/conta/pedidos/1");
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
    expect(destinationAfterStepUp("pt", "/pt/conta/redefinir")).toBe("/pt/conta/redefinir");
    expect(destinationAfterStepUp("pt", "//evil.com")).toBe(RESET);
    expect(destinationAfterStepUp("pt", undefined)).toBe(RESET);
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
