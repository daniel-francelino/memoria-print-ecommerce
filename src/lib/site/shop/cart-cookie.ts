import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  getRequestUrl,
  setCookie,
} from "@tanstack/react-start/server";

const IS_PROD = import.meta.env.PROD;
const CART_COOKIE = IS_PROD ? "__Host-mp_cart" : "mp_cart";
const IPV6_GROUPS = 8;
const IPV6_PREFIX_GROUPS = 4;
const IPV6_BLOCK_GROUPS = 3;
const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export const newCartToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));

export const sha256Hex = async (value: string) =>
  toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));

export const byteaOf = (hex: string) => "\\x" + hex;

export const readCartToken = (): string | null => {
  const token = getCookie(CART_COOKIE);
  return token && TOKEN_PATTERN.test(token) ? token : null;
};

export const writeCartToken = (token: string, expiresAt: string) => {
  const seconds = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
  if (seconds <= 0) return;
  setCookie(CART_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: IS_PROD,
    path: "/",
    maxAge: seconds,
  });
};

export const clearCartToken = () => deleteCookie(CART_COOKIE, { path: "/", secure: IS_PROD });

const VISITOR_COOKIE = IS_PROD ? "__Host-mp_visitor" : "mp_visitor";
const VISITOR_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

export const readVisitorId = (): string | null => {
  const id = getCookie(VISITOR_COOKIE);
  return id && TOKEN_PATTERN.test(id) ? id : null;
};

export const writeVisitorId = () =>
  setCookie(VISITOR_COOKIE, readVisitorId() ?? newCartToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: IS_PROD,
    path: "/",
    maxAge: VISITOR_MAX_AGE_SECONDS,
  });

export const clearVisitorId = () => deleteCookie(VISITOR_COOKIE, { path: "/", secure: IS_PROD });

const ipv6Prefix = (ip: string, size: number = IPV6_PREFIX_GROUPS): string => {
  const [head = "", tail = ""] = ip.split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const missing = ip.includes("::") ? IPV6_GROUPS - front.length - back.length : 0;
  const groups = [...front, ...Array<string>(Math.max(missing, 0)).fill("0"), ...back];
  return groups
    .slice(0, size)
    .map((group) => group.toLowerCase().replace(/^0+(?=.)/, ""))
    .join(":");
};

const edgeIp = (): string | null =>
  getRequestHeader("cf-connecting-ip")?.trim() ||
  getRequestHeader("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
  null;

export const clientIp = (): string | null => {
  const raw = edgeIp();
  if (raw) return raw.includes(":") ? ipv6Prefix(raw) : raw;
  if (IS_PROD) return null;
  return getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() || "dev";
};

export const clientIpv6Block = (): string | null => {
  const raw = edgeIp();
  return raw?.includes(":") ? ipv6Prefix(raw, IPV6_BLOCK_GROUPS) : null;
};

export const isSameOrigin = (): boolean => {
  const site = getRequestHeader("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = getRequestHeader("origin");
  if (!origin) return !IS_PROD || Boolean(site);
  try {
    const own = getRequestUrl({ xForwardedHost: true, xForwardedProto: true });
    return new URL(origin).origin === own.origin;
  } catch {
    return false;
  }
};
