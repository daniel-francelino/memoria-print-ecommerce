import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { shopInlineLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { localizedLegalSlug, type LegalPage } from "@/lib/shared/legal-paths";

export function LegalLink({
  page,
  children,
  newTab,
}: {
  page: LegalPage;
  children: ReactNode;
  newTab?: boolean;
}) {
  const language = useShopLanguage();
  return (
    <Link
      to="/$"
      params={{ _splat: localizedLegalSlug(language, page) }}
      className={shopInlineLinkClass}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {children}
    </Link>
  );
}
