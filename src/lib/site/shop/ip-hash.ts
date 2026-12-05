import { readProcessEnv } from "@/lib/shared/supabase/service.server";
import { sha256Hex } from "@/lib/site/shop/cart-cookie";

const IP_HASH_SECRET_ENV = "IP_HASH_SECRET";
const IS_PROD = import.meta.env.PROD;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const hashIp = async (ip: string): Promise<string | null> => {
  const secret = readProcessEnv(IP_HASH_SECRET_ENV);
  if (!secret) return IS_PROD ? null : sha256Hex(ip);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip));
  return toHex(new Uint8Array(mac));
};
