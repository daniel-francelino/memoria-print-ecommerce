import { Link, useRouterState } from "@tanstack/react-router";
import {
  Globe,
  Handshake,
  LayoutDashboard,
  LayoutGrid,
  ScanBarcode,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { can, type ActionKey } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import type { FileRoutesByTo } from "@/routeTree.gen";
import { cn } from "@/lib/shared/utils";

import { inSiteSpace } from "./nav-config";

type SpaceTone =
  | "bg-terracota text-primary-foreground"
  | "bg-azul text-primary-foreground"
  | "bg-cacto text-primary-foreground"
  | "bg-argila text-primary-foreground";

type Space = {
  key: string;
  title: string;
  icon: LucideIcon;
  /** Tile colour (brand tokens only). */
  tone: SpaceTone;
  to?: keyof FileRoutesByTo;
  /** Action the person needs for the space to show up. */
  action?: ActionKey;
  /** Planned but not built yet: shown greyed out, so the place of each space is already clear. */
  soon?: boolean;
  /** Paths that belong to this space (the ERP is everything under /admin that is not another space). */
  match: (pathname: string) => boolean;
};

const inPos = (pathname: string) => pathname === "/admin/pos" || pathname.startsWith("/admin/pos/");

/** The spaces of the backoffice (see docs/cms-site.md, docs/pdv.md and docs/crm.md). Add a space here and it shows up. */
const spaces: Space[] = [
  {
    key: "erp",
    title: "Gestão",
    icon: LayoutDashboard,
    tone: "bg-terracota text-primary-foreground",
    to: "/admin",
    match: (pathname) =>
      pathname.startsWith("/admin") && !inPos(pathname) && !inSiteSpace(pathname),
  },
  {
    key: "pos",
    title: "Ponto de venda",
    icon: ScanBarcode,
    tone: "bg-azul text-primary-foreground",
    to: "/admin/pos",
    action: "pos.use",
    match: inPos,
  },
  {
    key: "cms",
    title: "Site",
    icon: Globe,
    tone: "bg-cacto text-primary-foreground",
    to: "/admin/site",
    action: "site.view",
    match: inSiteSpace,
  },
  {
    key: "crm",
    title: "CRM",
    icon: Handshake,
    tone: "bg-argila text-primary-foreground",
    soon: true,
    match: (pathname) => pathname === "/admin/crm" || pathname.startsWith("/admin/crm/"),
  },
];

/** Grid button (like the app launcher of Google) to move between ERP, point of sale and the other spaces. */
export function SpaceSwitcher() {
  const auth = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const visible = spaces.filter((space) => !space.action || can(auth, space.action));

  // With a single space there is nothing to switch to.
  if (visible.filter((space) => !space.soon).length < 2) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Trocar de espaço">
          <LayoutGrid aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        <p className="px-1 pb-2 text-sm font-medium text-foreground">Espaços</p>
        <ul className="grid grid-cols-3 gap-2">
          {visible.map((space) => {
            const current = space.match(pathname);
            const tile = (
              <>
                <span
                  className={cn(
                    "flex size-12 items-center justify-center rounded-2xl",
                    space.soon ? "bg-areia-escura text-muted-foreground" : space.tone,
                  )}
                >
                  <space.icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-center text-xs font-medium leading-tight text-foreground">
                  {space.title}
                </span>
                {space.soon ? (
                  <span className="text-2xs leading-none text-muted-foreground">Em breve</span>
                ) : null}
              </>
            );
            const className = cn(
              "flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl p-2 transition-colors",
              current && "bg-accent",
            );
            return (
              <li key={space.key}>
                {space.to && !space.soon ? (
                  <Link
                    to={space.to}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      className,
                      "hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    )}
                    onClick={() => setOpen(false)}
                  >
                    {tile}
                  </Link>
                ) : (
                  <div aria-disabled="true" className={cn(className, "opacity-70")}>
                    {tile}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
