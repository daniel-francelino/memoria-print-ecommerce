import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  GoogleFailure,
  completeAnswerSchema,
  GoogleIntent,
  parseGoogleIdToken,
  pkceChallenge,
  readGoogleCookie,
  runGoogleCallback,
  runGoogleLinkVerify,
  runGoogleStart,
  signGoogleCookie,
  type GoogleDeps,
  type GoogleProvider,
} from "@/lib/site/shop/account/account-google";
import { ACCOUNT_INVALID_MESSAGE } from "@/lib/site/shop/account/account-types";

const caller = {
  ipHash: "ab".repeat(32),
  ipBlockHash: null,
  ipBytea: `\\x${"ab".repeat(32)}`,
  uaLabel: "Chrome on Windows",
  country: "PT",
};
const SECRET = "s".repeat(40);
const CLIENT_ID = "client-123.apps.googleusercontent.com";
const STATE = "S".repeat(43);
const VERIFIER = "V".repeat(43);
const NONCE = "N".repeat(43);
const NOW = 1_800_000_000_000;
const EXP = Math.floor(NOW / 1000) + 600;
const CODE_ID = "11111111-1111-4111-8111-111111111111";
const EXPIRES = "2027-01-01T12:10:00Z";

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const idToken = (claims: Record<string, unknown> = {}) =>
  [
    b64({ alg: "RS256" }),
    b64({
      iss: "https://accounts.google.com",
      aud: CLIENT_ID,
      exp: EXP,
      nonce: NONCE,
      sub: "sub-1",
      email: " Ana@Example.PT ",
      email_verified: true,
      ...claims,
    }),
    "sig",
  ].join(".");

const makeDeps = (
  answer: unknown,
  options: { token?: string | null; allowed?: boolean; config?: boolean } = {},
) => {
  const exchangeCode = vi.fn(async (): Promise<string | null> => options.token ?? idToken());
  const provider: GoogleProvider = { exchangeCode };
  const rpc = vi.fn(
    async (_name: string, _args: Record<string, unknown>): Promise<unknown> => answer,
  );
  const fail = vi.fn();
  const randoms = [STATE, VERIFIER, NONCE];
  const deps: GoogleDeps = {
    secretProblem: () => null,
    rpc,
    allowed: vi.fn(async () => options.allowed ?? true),
    hmac: async (value) => `h:${value}`,
    codeHash: async (email, purpose, code) => `\\x${email}|${purpose}|${code}`,
    newCode: () => "654321",
    newToken: () => randoms.shift() ?? "T".repeat(43),
    tokenHash: async (token) => `\\xhash-${token}`,
    sleep: vi.fn(async () => undefined),
    now: () => NOW,
    fail,
    provider,
    config: () =>
      options.config === false
        ? null
        : { clientId: CLIENT_ID, clientSecret: "shh", redirectUri: "https://x.pt/cb" },
    cookieSecret: () => SECRET,
  };
  return { deps, rpc, exchangeCode, fail };
};

const CHECKOUT = "/pt/pagamento";
const startCookie = (next = "") =>
  signGoogleCookie(SECRET, { state: STATE, verifier: VERIFIER, nonce: NONCE, email: "", next });
const pendingCookie = (next = "") =>
  signGoogleCookie(SECRET, {
    state: STATE,
    verifier: "",
    nonce: "",
    email: "ana@example.pt",
    next,
  });
const params = { code: "auth-code", state: STATE, error: null };
const signedIn = { status: "signed_in", sessionExpiresAt: EXPIRES, newAccount: false };

describe("parseGoogleIdToken", () => {
  const expected = { clientId: CLIENT_ID, nonce: NONCE, nowMs: NOW };

  it("accepts a valid token and normalises the e-mail", () => {
    expect(parseGoogleIdToken(idToken(), expected)).toEqual({
      sub: "sub-1",
      email: "ana@example.pt",
    });
  });

  it.each([
    ["unverified e-mail", { email_verified: false }],
    ["missing e-mail_verified", { email_verified: undefined }],
    ["string false", { email_verified: "false" }],
    ["wrong nonce", { nonce: "X".repeat(43) }],
    ["wrong audience", { aud: "other" }],
    ["wrong issuer", { iss: "https://evil.example" }],
    ["expired", { exp: Math.floor(NOW / 1000) - 1 }],
    ["missing sub", { sub: "" }],
  ])("rejects %s", (_label, claims) => {
    expect(parseGoogleIdToken(idToken(claims), expected)).toBeNull();
  });

  it("rejects malformed tokens", () => {
    expect(parseGoogleIdToken("nope", expected)).toBeNull();
    expect(parseGoogleIdToken("a.!!!.c", expected)).toBeNull();
  });
});

describe("google cookie", () => {
  it("round trips both phases and rejects tampering", async () => {
    const started = await startCookie();
    expect(await readGoogleCookie(SECRET, started)).toEqual({
      state: STATE,
      verifier: VERIFIER,
      nonce: NONCE,
      email: "",
      next: "",
    });
    const pending = await pendingCookie();
    expect((await readGoogleCookie(SECRET, pending))?.email).toBe("ana@example.pt");
    expect(await readGoogleCookie("other".repeat(10), started)).toBeNull();
    expect(await readGoogleCookie(SECRET, started.replace(STATE, "A".repeat(43)))).toBeNull();
    expect(await readGoogleCookie(SECRET, null)).toBeNull();
  });

  it("round trips returnTo in both phases", async () => {
    expect((await readGoogleCookie(SECRET, await startCookie(CHECKOUT)))?.next).toBe(CHECKOUT);
    expect((await readGoogleCookie(SECRET, await pendingCookie(CHECKOUT)))?.next).toBe(CHECKOUT);
  });

  it("rejects a tampered returnTo", async () => {
    const parts = (await startCookie(CHECKOUT)).split(".");
    parts[4] = Buffer.from("/pt/conta").toString("base64url");
    expect(await readGoogleCookie(SECRET, parts.join("."))).toBeNull();
  });

  it("drops an unsafe returnTo even when correctly signed", async () => {
    const cookie = await startCookie("https://evil.example");
    expect((await readGoogleCookie(SECRET, cookie))?.next).toBe("");
  });

  it("rejects the old five part format", async () => {
    const parts = (await startCookie()).split(".");
    expect(await readGoogleCookie(SECRET, [...parts.slice(0, 4), parts[5]].join("."))).toBeNull();
  });
});

describe("runGoogleStart", () => {
  it("stores the flow, sends S256 challenge, state and nonce, never the secret", async () => {
    const { deps, rpc } = makeDeps({ status: "ok" });
    const result = await runGoogleStart(deps, caller, null, { intent: GoogleIntent.SignIn });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const url = new URL(result.url);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe("openid email");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe(STATE);
    expect(url.searchParams.get("nonce")).toBe(NONCE);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(await pkceChallenge(VERIFIER));
    expect(result.url).not.toContain("shh");
    expect(result.url).not.toContain(VERIFIER);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerOauthStart, {
      p_state_hash: `\\xhash-${STATE}`,
      p_intent: "signin",
      p_token_hash: null,
    });
    expect(result.cookie).not.toContain("shh");
    expect((await readGoogleCookie(SECRET, result.cookie))?.verifier).toBe(VERIFIER);
  });

  it("link needs a session and relays step-up required", async () => {
    const none = makeDeps({ status: "ok" });
    expect((await runGoogleStart(none.deps, caller, null, { intent: GoogleIntent.Link })).ok).toBe(
      false,
    );
    expect(none.rpc).not.toHaveBeenCalled();
    const stepUp = makeDeps({ status: "step_up_required" });
    const result = await runGoogleStart(stepUp.deps, caller, "T".repeat(43), {
      intent: GoogleIntent.Link,
    });
    expect(result).toMatchObject({ ok: false, reason: "step_up_required" });
  });

  it("fails closed on rate limit, missing config and rpc errors", async () => {
    const limited = makeDeps({ status: "ok" }, { allowed: false });
    expect((await runGoogleStart(limited.deps, caller, null, { intent: "signin" })).ok).toBe(false);
    expect(limited.rpc).not.toHaveBeenCalled();
    const noConfig = makeDeps({ status: "ok" }, { config: false });
    expect((await runGoogleStart(noConfig.deps, caller, null, { intent: "signin" })).ok).toBe(
      false,
    );
    expect(noConfig.fail).toHaveBeenCalledWith(GoogleFailure.ConfigMissing);
    const broken = makeDeps(null);
    broken.rpc.mockRejectedValue(new Error("boom"));
    expect((await runGoogleStart(broken.deps, caller, null, { intent: "signin" })).ok).toBe(false);
    expect(broken.fail).toHaveBeenCalledWith(GoogleFailure.StartFailed);
  });
});

describe("runGoogleCallback", () => {
  it("signs in on a completed flow and sends the verifier and secret only to the provider", async () => {
    const { deps, rpc, exchangeCode } = makeDeps(signedIn);
    const result = await runGoogleCallback(deps, caller, params, await startCookie(), null);
    expect(result).toMatchObject({ kind: "signed_in", expiresAt: EXPIRES });
    expect(exchangeCode).toHaveBeenCalledWith(
      expect.objectContaining({ code: "auth-code", verifier: VERIFIER, clientSecret: "shh" }),
    );
    const args = rpc.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(rpc.mock.calls[0]?.[0]).toBe(ServiceRpc.CustomerOauthComplete);
    expect(args).toMatchObject({
      p_sub: "sub-1",
      p_email: "ana@example.pt",
      p_email_verified: true,
    });
    expect(JSON.stringify(args)).not.toContain("shh");
    expect(JSON.stringify(args)).not.toContain(VERIFIER);
    expect(JSON.stringify(args)).not.toContain("auth-code");
  });

  it.each([
    ["user denied", { ...params, error: "access_denied" }],
    ["missing code", { ...params, code: null }],
    ["state mismatch", { ...params, state: "Z".repeat(43) }],
    ["malformed state", { ...params, state: "short" }],
  ])("refuses %s without calling Google or the database", async (_label, input) => {
    const { deps, rpc, exchangeCode } = makeDeps(signedIn);
    expect(await runGoogleCallback(deps, caller, input, await startCookie(), null)).toEqual({
      kind: "error",
    });
    expect(exchangeCode).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a missing, forged or pending-phase cookie", async () => {
    for (const cookie of [
      null,
      "garbage",
      await pendingCookie(),
      (await startCookie()).slice(0, -2) + "xx",
    ]) {
      const { deps, exchangeCode } = makeDeps(signedIn);
      expect(await runGoogleCallback(deps, caller, params, cookie, null)).toEqual({
        kind: "error",
      });
      expect(exchangeCode).not.toHaveBeenCalled();
    }
  });

  it("refuses a failed exchange and rejected tokens", async () => {
    const failed = makeDeps(signedIn, { token: null });
    failed.exchangeCode.mockResolvedValue(null);
    expect(await runGoogleCallback(failed.deps, caller, params, await startCookie(), null)).toEqual(
      { kind: "error" },
    );
    expect(failed.rpc).not.toHaveBeenCalled();
    for (const claims of [{ email_verified: false }, { nonce: "X".repeat(43) }, { aud: "other" }]) {
      const bad = makeDeps(signedIn, { token: idToken(claims) });
      expect(await runGoogleCallback(bad.deps, caller, params, await startCookie(), null)).toEqual({
        kind: "error",
      });
      expect(bad.rpc).not.toHaveBeenCalled();
      expect(bad.fail).toHaveBeenCalledWith(GoogleFailure.TokenRejected);
    }
  });

  it("fails closed when rate limited or when the database says invalid or throws", async () => {
    const limited = makeDeps(signedIn, { allowed: false });
    expect(
      await runGoogleCallback(limited.deps, caller, params, await startCookie(), null),
    ).toEqual({ kind: "error" });
    expect(limited.exchangeCode).not.toHaveBeenCalled();
    const replay = makeDeps({ status: "invalid" });
    expect(await runGoogleCallback(replay.deps, caller, params, await startCookie(), null)).toEqual(
      { kind: "error" },
    );
    const broken = makeDeps(null);
    broken.rpc.mockRejectedValue(new Error("boom"));
    expect(await runGoogleCallback(broken.deps, caller, params, await startCookie(), null)).toEqual(
      { kind: "error" },
    );
    expect(broken.fail).toHaveBeenCalledWith(GoogleFailure.CompleteFailed);
  });

  it("an existing e-mail goes to the mailbox code and emails the code to that address", async () => {
    const stored = {
      status: "pending",
      ttlMinutes: 10,
      codeId: CODE_ID,
      expiresAt: EXPIRES,
      locale: "pt",
    };
    const { deps, rpc } = makeDeps(stored);
    const result = await runGoogleCallback(deps, caller, params, await startCookie(), null);
    expect(result.kind).toBe("pending");
    if (result.kind !== "pending") return;
    expect((await readGoogleCookie(SECRET, result.cookie))?.email).toBe("ana@example.pt");
    const job = rpc.mock.calls.find(([name]) => name === ServiceRpc.JobsEnqueue)?.[1] as {
      p_payload: { to: string; code: string };
    };
    expect(job.p_payload).toMatchObject({
      to: "ana@example.pt",
      code: "654321",
      purpose: "link_google",
    });
    const complete = rpc.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(complete["p_code_hash"]).toBe("\\xana@example.pt|link_google|654321");
  });

  it("accepts the exact pending JSON documented in L69/L72 (SQL contract)", () => {
    const sql = {
      status: "pending",
      ttlMinutes: 10,
      codeId: CODE_ID,
      expiresAt: "2027-02-02T10:00:00.123456+00:00",
      locale: "en",
    };
    expect(completeAnswerSchema.safeParse(sql).success).toBe(true);
    expect(completeAnswerSchema.safeParse({ ...sql, status: "stored" }).success).toBe(false);
  });

  it("accepts a cross-site callback only with a valid state and cookie", async () => {
    const good = makeDeps(signedIn);
    expect(
      (await runGoogleCallback(good.deps, caller, params, await startCookie(), null)).kind,
    ).toBe("signed_in");
    const noCookie = makeDeps(signedIn);
    expect(await runGoogleCallback(noCookie.deps, caller, params, null, null)).toEqual({
      kind: "error",
    });
    const wrongState = makeDeps(signedIn);
    expect(
      await runGoogleCallback(
        wrongState.deps,
        caller,
        { ...params, state: "B".repeat(43) },
        await startCookie(),
        null,
      ),
    ).toEqual({ kind: "error" });
  });

  it("reports a settings link", async () => {
    const { deps } = makeDeps({ status: "linked" });
    expect(
      await runGoogleCallback(deps, caller, params, await startCookie(), "T".repeat(43)),
    ).toEqual({
      kind: "linked",
    });
  });
});

describe("runGoogleLinkVerify", () => {
  const ok = { status: "ok", sessionExpiresAt: EXPIRES };

  it("creates the session after the right code", async () => {
    const { deps, rpc } = makeDeps(ok);
    const result = await runGoogleLinkVerify(deps, caller, await pendingCookie(), "123456", null);
    expect(result).toMatchObject({ ok: true, expiresAt: EXPIRES });
    expect(rpc).toHaveBeenCalledWith(
      ServiceRpc.CustomerGoogleLinkVerify,
      expect.objectContaining({
        p_state_hash: `\\xhash-${STATE}`,
        p_code_hash: "\\xana@example.pt|link_google|123456",
      }),
    );
  });

  it("answers generically on a wrong code and counts the global failure", async () => {
    const { deps } = makeDeps({ status: "invalid" });
    const result = await runGoogleLinkVerify(deps, caller, await pendingCookie(), "000000", null);
    expect(result).toEqual({ ok: false, message: ACCOUNT_INVALID_MESSAGE });
  });

  it("refuses the start-phase cookie, no cookie and rate limits without touching the database", async () => {
    const start = makeDeps(ok);
    expect(
      (await runGoogleLinkVerify(start.deps, caller, await startCookie(), "123456", null)).ok,
    ).toBe(false);
    expect((await runGoogleLinkVerify(start.deps, caller, null, "123456", null)).ok).toBe(false);
    const limited = makeDeps(ok, { allowed: false });
    expect(
      (await runGoogleLinkVerify(limited.deps, caller, await pendingCookie(), "123456", null)).ok,
    ).toBe(false);
    expect(start.rpc).not.toHaveBeenCalled();
    expect(limited.rpc).not.toHaveBeenCalled();
  });
});

describe("returnTo propagation", () => {
  const pending = {
    status: "pending",
    ttlMinutes: 10,
    codeId: CODE_ID,
    expiresAt: EXPIRES,
    locale: "pt",
  };

  it("start stores a safe returnTo in the cookie and ignores others", async () => {
    const good = makeDeps({ status: "ok" });
    const started = await runGoogleStart(good.deps, caller, null, {
      intent: GoogleIntent.SignIn,
      returnTo: CHECKOUT,
    });
    if (!started.ok) throw new Error("start failed");
    expect((await readGoogleCookie(SECRET, started.cookie))?.next).toBe(CHECKOUT);
    for (const returnTo of ["/pt/pagamento?x=1", "https://evil.example", "//evil.example"]) {
      const bad = makeDeps({ status: "ok" });
      const result = await runGoogleStart(bad.deps, caller, null, {
        intent: GoogleIntent.SignIn,
        returnTo,
      });
      if (!result.ok) throw new Error("start failed");
      expect((await readGoogleCookie(SECRET, result.cookie))?.next).toBe("");
    }
  });

  it("callback returns the cookie returnTo on sign in", async () => {
    const { deps } = makeDeps(signedIn);
    const result = await runGoogleCallback(deps, caller, params, await startCookie(CHECKOUT), null);
    expect(result).toMatchObject({ kind: "signed_in", next: CHECKOUT });
  });

  it("keeps returnTo through the e-mail clash link step", async () => {
    const clash = makeDeps(pending);
    const result = await runGoogleCallback(
      clash.deps,
      caller,
      params,
      await startCookie(CHECKOUT),
      null,
    );
    if (result.kind !== "pending") throw new Error("expected pending");
    expect((await readGoogleCookie(SECRET, result.cookie))?.next).toBe(CHECKOUT);
    const verify = makeDeps({ status: "ok", sessionExpiresAt: EXPIRES });
    expect(
      await runGoogleLinkVerify(verify.deps, caller, result.cookie, "123456", null),
    ).toMatchObject({ ok: true, next: CHECKOUT });
  });
});

describe("google global caps", () => {
  const perIpOnly = (deps: GoogleDeps) => {
    const counts = new Map<string, number>();
    deps.allowed = vi.fn(async (key: string, limit: number) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next <= limit;
    });
    return counts;
  };

  it("does not count start requests refused by the per-IP limit against the global key", async () => {
    const { deps } = makeDeps({ status: "ok" });
    const counts = perIpOnly(deps);
    for (let index = 0; index < 200; index += 1) {
      await runGoogleStart(deps, caller, null, { intent: GoogleIntent.SignIn });
    }
    expect(counts.get("acct-gstart:all")).toBeLessThanOrEqual(20);
    expect(deps.fail).not.toHaveBeenCalledWith(GoogleFailure.StartGlobalCap);
  });

  it("does not count callbacks refused by the per-IP limit against the global key", async () => {
    const { deps } = makeDeps(signedIn);
    const counts = perIpOnly(deps);
    for (let index = 0; index < 200; index += 1) {
      await runGoogleCallback(deps, caller, params, null, null);
    }
    expect(counts.get("acct-gcb:all")).toBeLessThanOrEqual(20);
    expect(deps.fail).not.toHaveBeenCalledWith(GoogleFailure.CallbackGlobalCap);
  });
});
