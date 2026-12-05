import { useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";

const SKIPPED_PREFIXES = ["/api", "/admin", "/sitemap"];
const FILE_EXTENSION = /\.[a-z0-9]{1,8}$/i;
const ROOT_ROUTE_ID = "__root__";

const isSkipped = (pathname: string) =>
  FILE_EXTENSION.test(pathname) ||
  SKIPPED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

export function useInternalLinkClick() {
  const router = useRouter();
  return (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as HTMLElement).closest("a");
    if (
      !anchor ||
      (anchor.target && anchor.target !== "_self") ||
      anchor.hasAttribute("download")
    ) {
      return;
    }
    const href = anchor.getAttribute("href");
    if (!href || !href.startsWith("/") || href.startsWith("//")) return;
    const pathname = href.split(/[?#]/)[0] ?? "";
    if (isSkipped(pathname)) return;
    const resolved = router
      .matchRoutes(pathname, {})
      .some((match) => match.routeId !== ROOT_ROUTE_ID);
    if (!resolved) return;
    event.preventDefault();
    void router.navigate({ href });
  };
}
