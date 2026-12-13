import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronRight, ChevronsUpDown, LogOut, UserCog } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { CSSProperties } from "react";
import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/shared/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/shared/ui/sidebar";
import type { AuthState } from "@/lib/shared/auth/types";
import { useSignOut } from "@/lib/shared/auth/use-sign-out";
import {
  inAnalyticsSpace,
  inSiteSpace,
  isActive,
  visibleNavigation,
  type NavBadge,
  type NavItem,
} from "./nav-config";

const BADGE_LABELS: Record<NavBadge, string> = {
  pendingUsers: "por analisar: ",
  newRequests: "novos: ",
  openSupport: "abertos: ",
};

type Counters = Partial<Record<NavBadge, number>>;

function ItemBadge({ badge, counters }: { badge: NavBadge | undefined; counters: Counters }) {
  const count = badge ? (counters[badge] ?? 0) : 0;
  if (count === 0) return null;
  return (
    <SidebarMenuBadge className="bg-primary text-primary-foreground">
      <span className="sr-only">
        {count} {BADGE_LABELS[badge as NavBadge]}
      </span>
      {count}
    </SidebarMenuBadge>
  );
}

function NavLeaf({
  item,
  pathname,
  counters,
}: {
  item: NavItem;
  pathname: string;
  counters: Counters;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  if (!item.to) return null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive(item, pathname)} tooltip={item.title}>
        <Link
          to={item.to}
          aria-current={isActive(item, pathname) ? "page" : undefined}
          onClick={() => isMobile && setOpenMobile(false)}
        >
          <item.icon />
          <span>{item.title}</span>
        </Link>
      </SidebarMenuButton>
      <ItemBadge badge={item.badge} counters={counters} />
    </SidebarMenuItem>
  );
}

function NavParent({
  item,
  pathname,
  counters,
}: {
  item: NavItem;
  pathname: string;
  counters: Counters;
}) {
  const { state, setOpen, isMobile, setOpenMobile } = useSidebar();
  const active = isActive(item, pathname);
  const shouldReduceMotion = useReducedMotion();

  return (
    <Collapsible asChild defaultOpen={active} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton
            tooltip={item.title}
            isActive={active}
            onClick={() => state === "collapsed" && setOpen(true)}
          >
            <item.icon />
            <span>{item.title}</span>
            <ChevronRight className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-90" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent
          className={
            shouldReduceMotion
              ? "overflow-hidden"
              : "overflow-hidden data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up"
          }
          style={
            {
              "--radix-accordion-content-height": "var(--radix-collapsible-content-height)",
            } as CSSProperties
          }
        >
          <SidebarMenuSub>
            {item.children?.map((child, index) => (
              <SidebarMenuSubItem key={child.title}>
                <motion.div
                  initial={shouldReduceMotion ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: shouldReduceMotion ? 0 : 0.16,
                    delay: shouldReduceMotion ? 0 : index * 0.025,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <SidebarMenuSubButton asChild isActive={isActive(child, pathname)}>
                    {child.to ? (
                      <Link
                        to={child.to}
                        aria-current={isActive(child, pathname) ? "page" : undefined}
                        onClick={() => isMobile && setOpenMobile(false)}
                      >
                        <child.icon />
                        <span>{child.title}</span>
                        {child.badge && (counters[child.badge] ?? 0) > 0 ? (
                          <span className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                            <span className="sr-only">
                              {counters[child.badge]} {BADGE_LABELS[child.badge]}
                            </span>
                            {counters[child.badge]}
                          </span>
                        ) : null}
                      </Link>
                    ) : (
                      <span>{child.title}</span>
                    )}
                  </SidebarMenuSubButton>
                </motion.div>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function UserMenu({ auth }: { auth: AuthState }) {
  const signOut = useSignOut();
  const { isMobile } = useSidebar();
  const name = auth.profile?.name || auth.profile?.username || auth.user?.email || "";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" tooltip={name}>
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary font-display text-sm text-primary-foreground"
              >
                {name.charAt(0).toUpperCase()}
              </span>
              <span className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {auth.profile?.role?.name ?? "—"}
                </span>
              </span>
              <ChevronsUpDown className="ml-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "bottom" : "right"}
            align="end"
            className="min-w-56"
          >
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{auth.user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/admin/profile">
                <UserCog className="mr-2 size-4" />O meu perfil
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut className="mr-2 size-4" />
              Terminar sessão
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

const homeOf = (pathname: string) => {
  if (inSiteSpace(pathname)) return "/admin/site";
  if (inAnalyticsSpace(pathname)) return "/admin/analytics";
  return "/admin";
};

const HOME_LABEL = {
  "/admin": "Memoria Print — início do backoffice",
  "/admin/site": "Memoria Print — início do site",
  "/admin/analytics": "Memoria Print — início do analytics",
} as const;

export function AppSidebar({ auth, counters }: { auth: AuthState; counters: Counters }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const sections = visibleNavigation(auth, pathname);
  const home = homeOf(pathname);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          to={home}
          aria-label={HOME_LABEL[home]}
          className="flex items-center justify-center rounded-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <img
            src={logoMemoria}
            alt="Memoria Print"
            className="h-10 w-auto group-data-[collapsible=icon]:hidden"
          />
          <span
            aria-hidden
            className="hidden size-8 items-center justify-center rounded-lg bg-primary font-display text-primary-foreground group-data-[collapsible=icon]:flex"
          >
            M
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        {sections.map((section, index) => (
          <SidebarGroup key={section.label ?? index} className="py-1">
            {section.label ? <SidebarGroupLabel>{section.label}</SidebarGroupLabel> : null}
            <SidebarMenu>
              {section.items.map((item) =>
                item.children ? (
                  <NavParent key={item.title} item={item} pathname={pathname} counters={counters} />
                ) : (
                  <NavLeaf key={item.title} item={item} pathname={pathname} counters={counters} />
                ),
              )}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <UserMenu auth={auth} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
