import type { AuthState } from "./types";

const REUSE_MS = 20_000;

let cached: { auth: AuthState; path: string; at: number } | null = null;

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
