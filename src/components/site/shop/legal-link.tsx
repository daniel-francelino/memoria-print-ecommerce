import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { shopInlineLinkClass } from "@/components/site/shop/shop-styles";
import { legalSlug, type LegalPage } from "@/lib/shared/legal-paths";

export function LegalLink({ page, children }: { page: LegalPage; children: ReactNode }) {
  return (
    <Link to="/$" params={{ _splat: legalSlug(page) }} className={shopInlineLinkClass}>
      {children}
    </Link>
  );
}
