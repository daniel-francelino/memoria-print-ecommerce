import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  CalendarDays,
  Boxes,
  Calculator,
  ClipboardList,
  Clapperboard,
  Contact,
  Folders,
  HandCoins,
  Images,
  KeyRound,
  Layers,
  Link2,
  LayoutDashboard,
  Package,
  PackageSearch,
  Receipt,
  ScanBarcode,
  Shapes,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tent,
  Truck,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";

import type { FileRoutesByTo } from "@/routeTree.gen";
import { can, type ActionKey } from "@/lib/auth/actions";
import type { AuthState } from "@/lib/auth/types";

/** Counters the layout can show next to an item. */
export type NavBadge = "pendingUsers";

export type NavItem = {
  title: string;
  icon: LucideIcon;
  /** Route of the item. Parents that only group children have none. */
  to?: keyof FileRoutesByTo;
  /** Action the user needs for the item to show up. Parents inherit from their children. */
  action?: ActionKey;
  badge?: NavBadge;
  /** Only highlight on the exact route (for the dashboard). */
  exact?: boolean;
  /** Paths below `to` that belong to another entry and must not highlight this one. */
  exclude?: string[];
  children?: NavItem[];
};

export type NavSection = {
  label?: string;
  items: NavItem[];
};

/**
 * Sidebar navigation. To add a module, add an item here (with the action that gives
 * access to it): the sidebar, the permission filtering and the active state follow.
 */
export const navigation: NavSection[] = [
  {
    items: [
      { title: "Início", icon: LayoutDashboard, to: "/admin", exact: true },
      { title: "Calendário", icon: CalendarDays, to: "/admin/calendar", action: "calendar.view" },
    ],
  },
  {
    label: "Catálogo",
    items: [
      { title: "Categorias", icon: Shapes, to: "/admin/categories", action: "categories.view" },
      { title: "Coleções", icon: Layers, to: "/admin/collections", action: "collections.view" },
      { title: "Produtos", icon: Package, to: "/admin/products", action: "products.view" },
      { title: "Variações", icon: Boxes, to: "/admin/variants", action: "variants.view" },
      {
        title: "Multimédia",
        icon: Clapperboard,
        children: [
          {
            title: "Biblioteca",
            icon: Images,
            to: "/admin/media",
            action: "media.view",
            // The other two screens live under the same path but have their own entries.
            exclude: ["/admin/media/virtual", "/admin/media/shares"],
          },
          {
            title: "Pastas virtuais",
            icon: Folders,
            to: "/admin/media/virtual",
            action: "media.view",
          },
          { title: "Partilhas", icon: Link2, to: "/admin/media/shares", action: "media.share" },
        ],
      },
    ],
  },
  {
    label: "Operação",
    items: [
      { title: "Encomendas", icon: ClipboardList, to: "/admin/orders", action: "orders.view" },
      { title: "Ponto de venda", icon: ScanBarcode, to: "/admin/pos", action: "pos.use" },
      { title: "Vendas", icon: Receipt, to: "/admin/sales", action: "sales.view" },
      { title: "Feiras", icon: Tent, to: "/admin/fairs", action: "fairs.view" },
      { title: "Clientes", icon: Contact, to: "/admin/customers", action: "customers.view" },
      { title: "Stock", icon: Warehouse, to: "/admin/stock", action: "stock.view" },
      {
        title: "Compras",
        icon: ShoppingCart,
        children: [
          {
            title: "Compras",
            icon: Truck,
            to: "/admin/purchases",
            action: "supply.view",
            // The shopping list has its own entry.
            exclude: ["/admin/purchases/needs"],
          },
          {
            title: "O que falta comprar",
            icon: PackageSearch,
            to: "/admin/purchases/needs",
            action: "supply.view",
          },
          { title: "Fornecedores", icon: Store, to: "/admin/suppliers", action: "supply.view" },
        ],
      },
    ],
  },
  {
    label: "Finanças",
    items: [
      { title: "Pagamentos", icon: Wallet, to: "/admin/payments", action: "payments.view" },
      { title: "Despesas", icon: HandCoins, to: "/admin/expenses", action: "expenses.view" },
      { title: "Custos", icon: Calculator, to: "/admin/costs", action: "costs.view" },
      { title: "Relatórios", icon: BarChart3, to: "/admin/reports", action: "reports.view" },
    ],
  },
  {
    label: "Administração",
    items: [
      {
        title: "Acessos",
        icon: ShieldCheck,
        children: [
          {
            title: "Utilizadores",
            icon: Users,
            to: "/admin/users",
            action: "users.view",
            badge: "pendingUsers",
          },
          { title: "Perfis", icon: KeyRound, to: "/admin/roles", action: "roles.manage" },
        ],
      },
    ],
  },
];

const isVisible = (item: NavItem, auth: Pick<AuthState, "actions">): boolean => {
  if (item.children) return item.children.some((child) => isVisible(child, auth));
  return !item.action || can(auth, item.action);
};

/** Navigation the user may see: hides items without the action, and groups left empty. */
export const visibleNavigation = (auth: Pick<AuthState, "actions">): NavSection[] =>
  navigation
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => isVisible(item, auth))
        .map((item) =>
          item.children
            ? { ...item, children: item.children.filter((child) => isVisible(child, auth)) }
            : item,
        ),
    }))
    .filter((section) => section.items.length > 0);

/** Whether the item (or one of its children) matches the current path. */
export const isActive = (item: NavItem, pathname: string): boolean => {
  if (item.children) return item.children.some((child) => isActive(child, pathname));
  if (!item.to) return false;
  if (item.exclude?.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return false;
  }
  return item.exact
    ? pathname === item.to
    : pathname === item.to || pathname.startsWith(`${item.to}/`);
};
