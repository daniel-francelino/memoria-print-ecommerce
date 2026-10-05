import { Link } from "@tanstack/react-router";
import { House } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import type { FileRoutesByTo } from "@/routeTree.gen";

export type Crumb = { label: string; to?: keyof FileRoutesByTo };

/** Standard page head: breadcrumbs, title, description and the page's primary action. */
export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
}: {
  title: string;
  description?: string | undefined;
  breadcrumbs?: Crumb[] | undefined;
  /** Primary action(s), always at the top right (below the title on small screens). */
  actions?: ReactNode;
}) {
  const trail = breadcrumbs ?? [{ label: title }];
  const items: Crumb[] =
    trail.length > 0 && trail[0]?.to !== "/admin"
      ? [{ label: "Início", to: "/admin" }, ...trail]
      : trail;

  return (
    <header className="space-y-3">
      {items.length > 0 ? (
        <Breadcrumb aria-label="Localização na aplicação">
          <BreadcrumbList className="gap-x-1 gap-y-0 sm:gap-x-2">
            {items.map((crumb, index) => {
              const current = index === items.length - 1;
              return (
                <Fragment key={`${crumb.to ?? crumb.label}-${index}`}>
                  {index > 0 ? <BreadcrumbSeparator className="shrink-0" /> : null}
                  <BreadcrumbItem className="min-w-0 max-w-full">
                    {current ? (
                      <BreadcrumbPage className="py-2 font-medium text-foreground [overflow-wrap:anywhere]">
                        {crumb.label}
                      </BreadcrumbPage>
                    ) : crumb.to ? (
                      <BreadcrumbLink
                        asChild
                        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-2 text-azul underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        <Link to={crumb.to}>
                          {crumb.to === "/admin" ? (
                            <House className="size-4 shrink-0" aria-hidden="true" />
                          ) : null}
                          <span className="[overflow-wrap:anywhere]">{crumb.label}</span>
                        </Link>
                      </BreadcrumbLink>
                    ) : (
                      <span className="py-2 [overflow-wrap:anywhere]">{crumb.label}</span>
                    )}
                  </BreadcrumbItem>
                </Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl text-foreground">{title}</h1>
          {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
