import { getRouteApi } from "@tanstack/react-router";

const layoutRoute = getRouteApi("/admin/_app");

/** Auth state (user, profile, effective actions) inside the protected layout. */
export const useAuth = () => layoutRoute.useRouteContext().auth;
