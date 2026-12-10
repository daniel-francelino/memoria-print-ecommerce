import { describe, expect, it } from "vitest";
import {
  PasswordFieldIssue,
  checkNewPassword,
  isOrderNumber,
  passwordIssueOfMessage,
  signInHref,
  stepUpHref,
} from "@/lib/site/shop/account/account-area";
import {
  ACCOUNT_PASSWORD_COMMON_MESSAGE,
  ACCOUNT_PASSWORD_EMAIL_MESSAGE,
  ACCOUNT_PASSWORD_TOO_SHORT_MESSAGE,
} from "@/lib/site/shop/account/account-types";

describe("signInHref", () => {
  it("carries a valid account return path", () => {
    expect(signInHref("pt", "/pt/conta/pedidos/OS-2026-0001")).toBe(
      "/pt/conta/entrar?returnTo=%2Fpt%2Fconta%2Fpedidos%2FOS-2026-0001",
    );
  });

  it("drops unsafe or foreign targets", () => {
    expect(signInHref("pt", "//evil.test")).toBe("/pt/conta/entrar");
    expect(signInHref("pt", "https://evil.test/account")).toBe("/pt/conta/entrar");
    expect(signInHref("pt", "/bag")).toBe("/pt/conta/entrar");
    expect(signInHref("pt", undefined)).toBe("/pt/conta/entrar");
    expect(signInHref("pt", "/account/sign-in")).toBe("/pt/conta/entrar");
    expect(signInHref("pt", "/account/sign-in?x=1")).toBe("/pt/conta/entrar");
  });
});

describe("stepUpHref", () => {
  it("opens the reset code screen with the return path", () => {
    expect(stepUpHref("en", "/en/account/reset-password")).toBe(
      "/en/account/sign-in/code?purpose=reset&returnTo=%2Fen%2Faccount%2Freset-password",
    );
  });
});

describe("isOrderNumber", () => {
  it("accepts order numbers and rejects everything else", () => {
    expect(isOrderNumber("OS-2026-0001")).toBe(true);
    expect(isOrderNumber("")).toBe(false);
    expect(isOrderNumber("a".repeat(41))).toBe(false);
    expect(isOrderNumber("../x")).toBe(false);
    expect(isOrderNumber("OS 1")).toBe(false);
    expect(isOrderNumber(undefined)).toBe(false);
  });
});

describe("password checks", () => {
  it("flags short before mismatch", () => {
    expect(checkNewPassword("short", "other")).toBe(PasswordFieldIssue.Short);
  });

  it("flags mismatch", () => {
    expect(checkNewPassword("a long enough phrase", "a long enough phrasX")).toBe(
      PasswordFieldIssue.Mismatch,
    );
  });

  it("accepts a matching long password", () => {
    expect(checkNewPassword("a long enough phrase", "a long enough phrase")).toBeNull();
  });

  it("maps server policy messages", () => {
    expect(passwordIssueOfMessage(ACCOUNT_PASSWORD_TOO_SHORT_MESSAGE)).toBe(
      PasswordFieldIssue.Short,
    );
    expect(passwordIssueOfMessage(ACCOUNT_PASSWORD_COMMON_MESSAGE)).toBe(PasswordFieldIssue.Common);
    expect(passwordIssueOfMessage(ACCOUNT_PASSWORD_EMAIL_MESSAGE)).toBe(PasswordFieldIssue.Email);
    expect(passwordIssueOfMessage("x")).toBeNull();
  });
});
