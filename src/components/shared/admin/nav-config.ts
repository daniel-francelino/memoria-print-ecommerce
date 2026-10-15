import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  CalendarDays,
  Boxes,
  Calculator,
  Component,
  ClipboardList,
  Clapperboard,
  Contact,
  CornerDownRight,
  FileCode2,
  FileText,
  Folders,
  Globe,
  HandCoins,
  Images,
  Inbox,
  KeyRound,
  Layers,
  Library,
  ListTree,
  Link2,
  LayoutDashboard,
  LayoutGrid,
  Rocket,
  Search,
  Settings2,
  Package,
  PackageCheck,
  PackageSearch,
  PanelsTopLeft,
  Receipt,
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
import { can, type ActionKey } from "@/lib/shared/auth/actions";
import type { AuthState } from "@/lib/shared/auth/types";

export type NavBadge = "pendingUsers" | "newRequests";

export type NavItem = {
  title: string;
  icon: LucideIcon;
  to?: keyof FileRoutesByTo;
  action?: ActionKey;
  badge?: NavBadge;
  exact?: boolean;
  exclude?: string[];
  alsoActive?: string[];
  children?: NavItem[];
};

export type NavSection = {
  label?: string;
  items: NavItem[];
};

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
        title: "Mídia",
        icon: Clapperboard,
        children: [
          {
            title: "Biblioteca",
            icon: Images,
            to: "/admin/media",
            action: "media.view",
            exclude: ["/admin/media/virtual", "/admin/media/shares", "/admin/media/orders"],
          },
          {
            title: "Pastas virtuais",
            icon: Folders,
            to: "/admin/media/virtual",
            action: "media.view",
          },
          {
            title: "Encomendas",
            icon: ClipboardList,
            to: "/admin/media/orders",
            action: "media.view",
          },
          {
            title: "Compartilhamentos",
            icon: Link2,
            to: "/admin/media/shares",
            action: "media.share",
          },
        ],
      },
    ],
  },
  {
    label: "Operação",
    items: [
      { title: "Encomendas", icon: ClipboardList, to: "/admin/orders", action: "orders.view" },
      { title: "Vendas", icon: Receipt, to: "/admin/sales", action: "sales.view" },
      { title: "Feiras", icon: Tent, to: "/admin/fairs", action: "fairs.view" },
      { title: "Clientes", icon: Contact, to: "/admin/customers", action: "customers.view" },
      {
        title: "Stock",
        icon: Warehouse,
        alsoActive: ["/admin/stock"],
        children: [
          {
            title: "Produtos",
            icon: PackageCheck,
            to: "/admin/stock/products",
            action: "stock.view",
          },
          {
            title: "Materiais",
            icon: Component,
            to: "/admin/stock/materials",
            action: "stock.view",
          },
        ],
      },
      {
        title: "Compras",
        icon: ShoppingCart,
        children: [
          {
            title: "Compras",
            icon: Truck,
            to: "/admin/purchases",
            action: "supply.view",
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
            title: "Usuários",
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

export const inSiteSpace = (pathname: string) =>
  pathname === "/admin/site" || pathname.startsWith("/admin/site/");

export const siteNavigation: NavSection[] = [
  {
    items: [
      { title: "Visão geral", icon: Globe, to: "/admin/site", exact: true, action: "site.view" },
    ],
  },
  {
    label: "Conteúdo",
    items: [
      { title: "Páginas", icon: FileText, to: "/admin/site/pages", action: "site.view" },
      {
        title: "Vitrine do catálogo",
        icon: LayoutGrid,
        to: "/admin/site/catalog",
        action: "site.catalog",
      },
      {
        title: "Próximas feiras",
        icon: CalendarDays,
        to: "/admin/site/fairs",
        action: "fairs.view",
      },
    ],
  },
  {
    label: "Estrutura",
    items: [
      { title: "Menus", icon: ListTree, to: "/admin/site/menus", action: "site.view" },
      {
        title: "Cabeçalhos e rodapés",
        icon: PanelsTopLeft,
        to: "/admin/site/layouts",
        action: "site.view",
      },
      {
        title: "Biblioteca de blocos",
        icon: Library,
        to: "/admin/site/library",
        action: "site.view",
      },
    ],
  },
  {
    label: "Marca e presença",
    items: [
      { title: "SEO", icon: Search, to: "/admin/site/seo", action: "site.view" },
      { title: "Configurações", icon: Settings2, to: "/admin/site/settings", action: "site.view" },
    ],
  },
  {
    label: "Contatos",
    items: [
      {
        title: "Pedidos de personalizado",
        icon: Inbox,
        to: "/admin/site/requests",
        action: "site.requests",
        badge: "newRequests",
      },
    ],
  },
  {
    label: "Publicação",
    items: [
      { title: "Imagens do site", icon: Images, to: "/admin/site/media", action: "site.view" },
      {
        title: "Publicações",
        icon: Rocket,
        to: "/admin/site/publications",
        action: "site.view",
      },
      {
        title: "Redirecionamentos",
        icon: CornerDownRight,
        to: "/admin/site/redirects",
        action: "site.view",
      },
      {
        title: "Sitemap e robots",
        icon: FileCode2,
        to: "/admin/site/sitemap",
        action: "site.view",
      },
    ],
  },
];

const isVisible = (item: NavItem, auth: Pick<AuthState, "actions">): boolean => {
  if (item.children) return item.children.some((child) => isVisible(child, auth));
  return !item.action || can(auth, item.action);
};

export const visibleNavigation = (
  auth: Pick<AuthState, "actions">,
  pathname: string,
): NavSection[] =>
  (inSiteSpace(pathname) ? siteNavigation : navigation)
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

export const isActive = (item: NavItem, pathname: string): boolean => {
  if (item.children) {
    return (
      item.children.some((child) => isActive(child, pathname)) ||
      !!item.alsoActive?.some((path) => pathname === path || pathname.startsWith(`${path}/`))
    );
  }
  if (!item.to) return false;
  if (item.exclude?.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return false;
  }
  return item.exact
    ? pathname === item.to
    : pathname === item.to || pathname.startsWith(`${item.to}/`);
};
