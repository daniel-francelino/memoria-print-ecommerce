import { describe, expect, it } from "vitest";
import {
  PASSWORD_PRE_HASH_PATTERN,
  checkPasswordPolicy,
  emailLocalPart,
  passwordPreHash,
} from "@/lib/site/shop/account/account-password";
import {
  AccountPasswordIssue,
  setAccountPasswordSchema,
} from "@/lib/site/shop/account/account-types";

const EMAIL = "ana.silva@example.pt";
const PEPPER = "p".repeat(32);

describe("checkPasswordPolicy", () => {
  it("accepts a long passphrase and enforces the length bounds", () => {
    expect(checkPasswordPolicy("cavalo bateria agrafo lua", EMAIL)).toBeNull();
    expect(checkPasswordPolicy("curta1!", EMAIL)).toBe(AccountPasswordIssue.TooShort);
    expect(checkPasswordPolicy("x7Q".repeat(43), EMAIL)).toBe(AccountPasswordIssue.TooLong);
    expect(checkPasswordPolicy("aZ9!".repeat(32), EMAIL)).toBeNull();
  });

  it("counts length after NFKC normalisation", () => {
    expect(checkPasswordPolicy("ｃａｖａｌｏ９", EMAIL)).toBe(AccountPasswordIssue.TooShort);
    expect(checkPasswordPolicy("ﬁﬁﬁﬁﬁﬁ", EMAIL)).toBeNull();
  });

  it("rejects common passwords, repeated characters and common fragments", () => {
    expect(checkPasswordPolicy("1234567890", EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy("QwertyUiop", EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy("aaaaaaaaaaaa", EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy("Xx-Password-9981", EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy("palavrapasse", EMAIL)).toBe(AccountPasswordIssue.Common);
  });

  it("accepts passphrases that merely contain a common fragment", () => {
    expect(checkPasswordPolicy("o meu cavalo azul guarda o password do vizinho", EMAIL)).toBeNull();
    expect(checkPasswordPolicy("sete lagos 123456 e uma cabra verde", EMAIL)).toBeNull();
    expect(checkPasswordPolicy("Password123", EMAIL)).toBe(AccountPasswordIssue.Common);
  });

  it("rejects a common word with a digit or symbol tail", () => {
    expect(checkPasswordPolicy("Benfica2024!", EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy("Sporting#1906", EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy("Chocolate99", EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy("Benfica campeão 2024!", EMAIL)).toBeNull();
  });

  it("rejects a password that contains the e-mail local part", () => {
    expect(checkPasswordPolicy("meu-ana.silva-9981", EMAIL)).toBe(
      AccountPasswordIssue.ContainsEmail,
    );
    expect(checkPasswordPolicy("MEU-ANA.SILVA-9981", EMAIL)).toBe(
      AccountPasswordIssue.ContainsEmail,
    );
    expect(checkPasswordPolicy("banana-split-9981", "ana@example.pt")).toBeNull();
  });
});

describe("emailLocalPart", () => {
  it("returns the lower-cased text before the last at sign", () => {
    expect(emailLocalPart(" Ana.Silva@Example.PT ")).toBe("ana.silva");
    expect(emailLocalPart("no-at-sign")).toBe("");
  });
});

describe("passwordPreHash", () => {
  it("is 44 base64 characters of an HMAC and depends on pepper and password", async () => {
    const base = await passwordPreHash(PEPPER, "cavalo bateria agrafo lua");
    expect(base).toMatch(PASSWORD_PRE_HASH_PATTERN);
    expect(base).toHaveLength(44);
    expect(await passwordPreHash("q".repeat(32), "cavalo bateria agrafo lua")).not.toBe(base);
    expect(await passwordPreHash(PEPPER, "cavalo bateria agrafo lub")).not.toBe(base);
    expect(base).not.toContain("cavalo");
  });

  it("normalises with NFKC before hashing", async () => {
    expect(await passwordPreHash(PEPPER, "ｃａｖａｌｏ-lua-10")).toBe(
      await passwordPreHash(PEPPER, "cavalo-lua-10"),
    );
    expect(await passwordPreHash(PEPPER, "é-café-lua")).toBe(
      await passwordPreHash(PEPPER, "é-café-lua"),
    );
  });

  it("is not affected by a password longer than the bcrypt 72 byte limit", async () => {
    const long = "a1".repeat(60);
    expect(await passwordPreHash(PEPPER, long)).not.toBe(await passwordPreHash(PEPPER, `${long}x`));
  });
});

describe("password length in code points", () => {
  it("lets the validator accept 128 astral characters and leaves the policy to judge", () => {
    const astral = "😀".repeat(128);
    expect(setAccountPasswordSchema.safeParse({ newPassword: astral }).success).toBe(true);
    expect(setAccountPasswordSchema.safeParse({ newPassword: `${astral}x` }).success).toBe(false);
    expect(checkPasswordPolicy(astral, EMAIL)).toBe(AccountPasswordIssue.Common);
    expect(checkPasswordPolicy(`${"ab😀".repeat(42)}ab😀x`, EMAIL)).toBe(
      AccountPasswordIssue.TooLong,
    );
  });
});
