import { createHmac } from "node:crypto";

export const SECRET_A = "whsec_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
export const SECRET_B = "whsec_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
export const NOW_SECONDS = 1_780_000_000;
export const NOW = new Date(NOW_SECONDS * 1000);

export function independentV1(secret: string, timestamp: number, body: string): string {
  const key = Buffer.from(secret, "utf8");
  const message = Buffer.from(`${timestamp}.${body}`, "utf8");
  return createHmac("sha256", key).update(message).digest("hex");
}

export function header(secret: string, timestamp: number, body: string): string {
  return `t=${timestamp},v1=${independentV1(secret, timestamp, body)}`;
}

export function eventBody(
  type: string,
  object: Record<string, unknown>,
  overrides: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    id: "evt_1",
    object: "event",
    api_version: "2026-11-18.endive",
    type,
    created: NOW_SECONDS - 5,
    livemode: false,
    data: { object },
    ...overrides,
  });
}
