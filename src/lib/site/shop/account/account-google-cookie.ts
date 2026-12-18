import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";

const IS_PROD = import.meta.env.PROD;
const OAUTH_COOKIE = IS_PROD ? "__Host-mp_oauth" : "mp_oauth";
const OAUTH_MAX_AGE_SECONDS = 600;

export const readOauthCookie = (): string | null => getCookie(OAUTH_COOKIE) ?? null;

export const writeOauthCookie = (value: string) =>
  setCookie(OAUTH_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: IS_PROD,
    path: "/",
    maxAge: OAUTH_MAX_AGE_SECONDS,
  });

export const clearOauthCookie = () => deleteCookie(OAUTH_COOKIE, { path: "/", secure: IS_PROD });
