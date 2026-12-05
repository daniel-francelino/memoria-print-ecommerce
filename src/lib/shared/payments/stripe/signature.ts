import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";

export const STRIPE_SIGNATURE_SCHEME = "v1";
export const STRIPE_WEBHOOK_SECRET_PREFIX = "whsec_";
export const STRIPE_MAX_WEBHOOK_SECRETS = 2;
export const STRIPE_MIN_WEBHOOK_SECRET_LENGTH = 16;

const SIGNATURE_HEX_LENGTH = 64;
const HEX_PATTERN = /^[0-9a-fA-F]+$/;
const INTEGER_PATTERN = /^[0-9]{1,15}$/;

export type ParsedSignatureHeader = {
  timestamp: number;
  signatures: Uint8Array[];
};

export type VerifyStripeSignatureInput = {
  rawBody: string;
  header: string | null | undefined;
  secrets: readonly string[];
  now: Date;
  toleranceSeconds?: number | undefined;
};

function fail(code: PaymentErrorCode): never {
  throw new PaymentError(code);
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function parseSignatureHeader(header: string): ParsedSignatureHeader {
  const timestamps: string[] = [];
  const signatures: Uint8Array[] = [];
  for (const part of header.split(",")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    const key = part.slice(0, separator);
    const value = part.slice(separator + 1);
    if (key === "t") timestamps.push(value);
    if (key !== STRIPE_SIGNATURE_SCHEME) continue;
    const wellFormed = value.length === SIGNATURE_HEX_LENGTH && HEX_PATTERN.test(value);
    if (!wellFormed) fail(PaymentErrorCode.SignatureInvalid);
    signatures.push(hexToBytes(value));
  }
  const [rawTimestamp] = timestamps;
  if (timestamps.length !== 1 || rawTimestamp === undefined) {
    return fail(PaymentErrorCode.SignatureInvalid);
  }
  if (!INTEGER_PATTERN.test(rawTimestamp)) return fail(PaymentErrorCode.SignatureInvalid);
  if (signatures.length === 0) return fail(PaymentErrorCode.SignatureInvalid);
  return { timestamp: Number(rawTimestamp), signatures };
}

export function assertWebhookSecrets(secrets: readonly string[]): void {
  const validCount = secrets.length >= 1 && secrets.length <= STRIPE_MAX_WEBHOOK_SECRETS;
  if (!validCount) fail(PaymentErrorCode.SecretInvalid);
  for (const secret of secrets) {
    const valid =
      secret.startsWith(STRIPE_WEBHOOK_SECRET_PREFIX) &&
      secret.length >= STRIPE_MIN_WEBHOOK_SECRET_LENGTH;
    if (!valid) fail(PaymentErrorCode.SecretInvalid);
  }
}

export function assertTolerance(toleranceSeconds: number | undefined): number {
  const valid =
    toleranceSeconds !== undefined &&
    Number.isSafeInteger(toleranceSeconds) &&
    toleranceSeconds > 0;
  if (!valid) return fail(PaymentErrorCode.ConfigInvalid);
  return toleranceSeconds;
}

export async function computeStripeSignature(
  secret: string,
  timestamp: number,
  rawBody: string,
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${rawBody}`));
  return new Uint8Array(signed);
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function verifyStripeSignature(input: VerifyStripeSignatureInput): Promise<void> {
  const tolerance = assertTolerance(input.toleranceSeconds);
  assertWebhookSecrets(input.secrets);
  const header = input.header?.trim() ?? "";
  if (header === "") fail(PaymentErrorCode.SignatureMissing);
  if (input.rawBody === "") fail(PaymentErrorCode.PayloadInvalid);
  const parsed = parseSignatureHeader(header);
  let matched = false;
  for (const secret of input.secrets) {
    const expected = await computeStripeSignature(secret, parsed.timestamp, input.rawBody);
    for (const candidate of parsed.signatures) {
      matched = constantTimeEqual(expected, candidate) || matched;
    }
  }
  if (!matched) fail(PaymentErrorCode.SignatureInvalid);
  const nowSeconds = Math.floor(input.now.getTime() / 1000);
  if (Math.abs(nowSeconds - parsed.timestamp) > tolerance) {
    fail(PaymentErrorCode.SignatureExpired);
  }
}
