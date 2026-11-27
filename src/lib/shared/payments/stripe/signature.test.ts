import { describe, expect, it } from "vitest";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import {
  bytesToHex,
  computeStripeSignature,
  verifyStripeSignature,
} from "@/lib/shared/payments/stripe/signature";
import {
  NOW,
  NOW_SECONDS,
  SECRET_A,
  SECRET_B,
  header,
  independentV1,
} from "@/lib/shared/payments/test-helpers";

const BODY = '{"id":"evt_1","object":"event"}';

async function code(promise: Promise<void>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PaymentError) return error.code;
    throw error;
  }
  return "ok";
}

function verify(overrides: Partial<Parameters<typeof verifyStripeSignature>[0]> = {}) {
  return verifyStripeSignature({
    rawBody: BODY,
    header: header(SECRET_A, NOW_SECONDS, BODY),
    secrets: [SECRET_A],
    now: NOW,
    toleranceSeconds: 300,
    ...overrides,
  });
}

describe("stripe signature", () => {
  it("matches an independently computed vector", async () => {
    const mine = await computeStripeSignature(SECRET_A, NOW_SECONDS, BODY);
    expect(bytesToHex(mine)).toBe(independentV1(SECRET_A, NOW_SECONDS, BODY));
  });

  it("accepts a valid signature", async () => {
    expect(await code(verify())).toBe("ok");
  });

  it("rejects a re-serialized body", async () => {
    const changed = '{"id": "evt_1","object":"event"}';
    expect(await code(verify({ rawBody: changed }))).toBe(PaymentErrorCode.SignatureInvalid);
  });

  it("rejects a stale timestamp", async () => {
    const t = NOW_SECONDS - 301;
    expect(await code(verify({ header: header(SECRET_A, t, BODY) }))).toBe(
      PaymentErrorCode.SignatureExpired,
    );
  });

  it("accepts the tolerance boundary in both directions", async () => {
    for (const t of [NOW_SECONDS - 300, NOW_SECONDS + 300]) {
      expect(await code(verify({ header: header(SECRET_A, t, BODY) }))).toBe("ok");
    }
  });

  it("rejects a future timestamp", async () => {
    const t = NOW_SECONDS + 301;
    expect(await code(verify({ header: header(SECRET_A, t, BODY) }))).toBe(
      PaymentErrorCode.SignatureExpired,
    );
  });

  it("does not reveal expiry for a forged signature", async () => {
    const t = NOW_SECONDS - 1000;
    const forged = `t=${t},v1=${"0".repeat(64)}`;
    expect(await code(verify({ header: forged }))).toBe(PaymentErrorCode.SignatureInvalid);
  });

  it("accepts the valid v1 in any position", async () => {
    const good = independentV1(SECRET_A, NOW_SECONDS, BODY);
    const bad = "a".repeat(64);
    for (const h of [
      `t=${NOW_SECONDS},v1=${good},v1=${bad}`,
      `t=${NOW_SECONDS},v1=${bad},v1=${good}`,
      `v1=${bad},v1=${good},t=${NOW_SECONDS}`,
    ]) {
      expect(await code(verify({ header: h }))).toBe("ok");
    }
  });

  it("rejects a valid v0 with an invalid v1", async () => {
    const good = independentV1(SECRET_A, NOW_SECONDS, BODY);
    const h = `t=${NOW_SECONDS},v0=${good},v1=${"b".repeat(64)}`;
    expect(await code(verify({ header: h }))).toBe(PaymentErrorCode.SignatureInvalid);
  });

  it("rejects a header with only a v0 signature", async () => {
    const good = independentV1(SECRET_A, NOW_SECONDS, BODY);
    expect(await code(verify({ header: `t=${NOW_SECONDS},v0=${good}` }))).toBe(
      PaymentErrorCode.SignatureInvalid,
    );
  });

  it("rejects v1 with wrong length or non-hex characters", async () => {
    const good = independentV1(SECRET_A, NOW_SECONDS, BODY);
    const cases = [
      `t=${NOW_SECONDS},v1=${good.slice(0, 62)}`,
      `t=${NOW_SECONDS},v1=${good}00`,
      `t=${NOW_SECONDS},v1=${"z".repeat(64)}`,
      `t=${NOW_SECONDS},v1=`,
      `t=${NOW_SECONDS},v1=${good},v1=short`,
    ];
    for (const h of cases) {
      expect(await code(verify({ header: h }))).toBe(PaymentErrorCode.SignatureInvalid);
    }
  });

  it("rejects missing, duplicated or non-integer t", async () => {
    const good = independentV1(SECRET_A, NOW_SECONDS, BODY);
    const cases = [
      `v1=${good}`,
      `t=,v1=${good}`,
      `t=abc,v1=${good}`,
      `t=12.5,v1=${good}`,
      `t=-5,v1=${good}`,
      `t=${NOW_SECONDS},t=${NOW_SECONDS},v1=${good}`,
    ];
    for (const h of cases) {
      expect(await code(verify({ header: h }))).toBe(PaymentErrorCode.SignatureInvalid);
    }
  });

  it("ignores unknown entries and tokens without equals", async () => {
    const h = `${header(SECRET_A, NOW_SECONDS, BODY)},v2=zzz,foo=bar,garbage,=x`;
    expect(await code(verify({ header: h }))).toBe("ok");
  });

  it("rejects a secret of the wrong mode", async () => {
    expect(await code(verify({ secrets: [SECRET_B] }))).toBe(PaymentErrorCode.SignatureInvalid);
  });

  it("supports secret rotation with two secrets", async () => {
    const second = independentV1(SECRET_B, NOW_SECONDS, BODY);
    const rotated = `${header(SECRET_A, NOW_SECONDS, BODY)},v1=${second}`;
    expect(await code(verify({ header: rotated, secrets: [SECRET_A, SECRET_B] }))).toBe("ok");
    expect(await code(verify({ header: rotated, secrets: [SECRET_B] }))).toBe("ok");
    const onlyOld = header(SECRET_B, NOW_SECONDS, BODY);
    expect(await code(verify({ header: onlyOld, secrets: [SECRET_A, SECRET_B] }))).toBe("ok");
  });

  it("rejects invalid secret configuration", async () => {
    const cases: string[][] = [
      ["aaaaaaaaaaaaaaaa"],
      ["whsec_"],
      ["whsec_short"],
      [],
      [SECRET_A, SECRET_B, "whsec_cccccccccccc"],
      [SECRET_A, "plain"],
    ];
    for (const secrets of cases) {
      expect(await code(verify({ secrets }))).toBe(PaymentErrorCode.SecretInvalid);
    }
  });

  it("rejects missing and empty headers", async () => {
    for (const h of [undefined, null, "", "   "]) {
      expect(await code(verify({ header: h }))).toBe(PaymentErrorCode.SignatureMissing);
    }
  });

  it("rejects an empty body even with a matching signature", async () => {
    const h = header(SECRET_A, NOW_SECONDS, "");
    expect(await code(verify({ rawBody: "", header: h }))).toBe(PaymentErrorCode.PayloadInvalid);
  });

  it("treats tolerance 0, negative, fractional or undefined as a configuration error", async () => {
    for (const toleranceSeconds of [0, -1, 1.5, Number.NaN, undefined]) {
      expect(await code(verify({ toleranceSeconds }))).toBe(PaymentErrorCode.ConfigInvalid);
    }
  });

  it("honors a custom tolerance", async () => {
    const h = header(SECRET_A, NOW_SECONDS - 60, BODY);
    expect(await code(verify({ header: h, toleranceSeconds: 30 }))).toBe(
      PaymentErrorCode.SignatureExpired,
    );
    expect(await code(verify({ header: h, toleranceSeconds: 61 }))).toBe("ok");
  });

  it("uses the full whsec_ string as key bytes, not a decoded suffix", async () => {
    const decodedKey = independentV1(SECRET_A.slice(6), NOW_SECONDS, BODY);
    const h = `t=${NOW_SECONDS},v1=${decodedKey}`;
    expect(await code(verify({ header: h }))).toBe(PaymentErrorCode.SignatureInvalid);
  });

  it("handles multibyte bodies as UTF-8", async () => {
    const body = '{"name":"Memória ação 😀"}';
    const h = header(SECRET_A, NOW_SECONDS, body);
    expect(await code(verify({ rawBody: body, header: h }))).toBe("ok");
  });
});
