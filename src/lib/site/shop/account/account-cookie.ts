import {
  deleteCookie,
  getCookie,
  setCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";

const IS_PROD = import.meta.env.PROD;
const ACCOUNT_COOKIE = IS_PROD ? "__Host-mp_account" : "mp_account";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const NO_STORE = "private, no-store";

export const readAccountToken = (): string | null => {
  const token = getCookie(ACCOUNT_COOKIE);
  return token && TOKEN_PATTERN.test(token) ? token : null;
};

export const writeAccountToken = (token: string, expiresAt: string): boolean => {
  const seconds = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
  if (!(seconds > 0)) return false;
  setCookie(ACCOUNT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: IS_PROD,
    path: "/",
    maxAge: seconds,
  });
  return true;
};

export const clearAccountToken = () => deleteCookie(ACCOUNT_COOKIE, { path: "/", secure: IS_PROD });

export const markNoStore = () => setResponseHeader("Cache-Control", NO_STORE);
