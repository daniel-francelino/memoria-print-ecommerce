import type { AuthState } from "./types";

/**
 * The protected layout asks the server who the person is before every navigation. Changing only a
 * search parameter (opening a folder, a tab, a page of a list) stays on the same page, so for a few
 * seconds the previous answer is reused instead of repeating the request. The server and the database
 * still check permissions on every operation; this only avoids re-reading the profile.
 *
 * Whatever changes who the person is or what they may do must call `resetAuthCache()`.
 */
const REUSE_MS = 20_000;

let cached: { auth: AuthState; path: string; at: number } | null = null;

/** The last answer, if this is the same page and it is recent; only in the browser. */
export const reusableAuth = (
  path: string,
  cause: "preload" | "enter" | "stay",
): AuthState | null => {
  if (typeof window === "undefined" || cause !== "stay" || !cached) return null;
  return cached.path === path && Date.now() - cached.at < REUSE_MS ? cached.auth : null;
};

export const rememberAuth = (path: string, auth: AuthState) => {
  if (typeof window !== "undefined") cached = { auth, path, at: Date.now() };
};

export const resetAuthCache = () => {
  cached = null;
};
