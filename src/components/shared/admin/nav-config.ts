import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  Bot,
  Blocks,
  CalendarDays,
  Boxes,
  Calculator,
  Component,
  ClipboardList,
  Clock,
  MessageSquareText,
  Clapperboard,
  Contact,
  CornerDownRight,
  FileCode2,
  FileText,
  Folders,
  Funnel,
  Earth,
  Globe,
  HandCoins,
  Images,
  Inbox,
  KeyRound,
  Layers,
  Library,
  ListTree,
  Mail,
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
  LifeBuoy,
  Tent,
  Truck,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";
import type { FileRoutesByTo } from "@/routeTree.gen";
import { Action, can, type ActionKey } from "@/lib/shared/auth/actions";
import type { AuthState } from "@/lib/shared/auth/types";

export type NavBadge = "pendingUsers" | "newRequests" | "openSupport";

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
      {
        title: "Calendário",
        icon: CalendarDays,
        to: "/admin/calendar",
        action: Action.Calendar.View,
      },
    ],
  },
  {
    label: "Catálogo",
    items: [
      {
        title: "Categorias",
        icon: Shapes,
        to: "/admin/categories",
        action: Action.Categories.View,
      },
      {
        title: "Coleções",
        icon: Layers,
        to: "/admin/collections",
        action: Action.Collections.View,
      },
      { title: "Produtos", icon: Package, to: "/admin/products", action: Action.Products.View },
      { title: "Variações", icon: Boxes, to: "/admin/variants", action: Action.Variants.View },
      {
        title: "Mídia",
        icon: Clapperboard,
        children: [
          {
            title: "Biblioteca",
            icon: Images,
            to: "/admin/media",
            action: Action.Media.View,
            exclude: ["/admin/media/virtual", "/admin/media/shares", "/admin/media/orders"],
          },
          {
            title: "Pastas virtuais",
            icon: Folders,
            to: "/admin/media/virtual",
            action: Action.Media.View,
          },
          {
            title: "Encomendas",
            icon: ClipboardList,
            to: "/admin/media/orders",
            action: Action.Media.View,
          },
          {
            title: "Compartilhamentos",
            icon: Link2,
            to: "/admin/media/shares",
            action: Action.Media.Share,
          },
        ],
      },
    ],
  },
  {
    label: "Operação",
    items: [
      {
        title: "Encomendas",
        icon: ClipboardList,
        to: "/admin/orders",
        action: Action.Orders.View,
        exclude: ["/admin/orders/awaiting", "/admin/orders/reviews"],
      },
      {
        title: "Aguardando pagamento",
        icon: Clock,
        to: "/admin/orders/awaiting",
        action: Action.Orders.ViewAwaiting,
      },
      {
        title: "Avaliações",
        icon: MessageSquareText,
        to: "/admin/orders/reviews",
        action: Action.Orders.ModerateReviews,
      },
      { title: "Vendas", icon: Receipt, to: "/admin/sales", action: Action.Sales.View },
      { title: "Feiras", icon: Tent, to: "/admin/fairs", action: Action.Fairs.View },
      { title: "Clientes", icon: Contact, to: "/admin/customers", action: Action.Customers.View },
      {
        title: "Stock",
        icon: Warehouse,
        alsoActive: ["/admin/stock"],
        children: [
          {
            title: "Produtos",
            icon: PackageCheck,
            to: "/admin/stock/products",
            action: Action.Stock.View,
          },
          {
            title: "Materiais",
            icon: Component,
            to: "/admin/stock/materials",
            action: Action.Stock.View,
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
            action: Action.Supply.View,
            exclude: ["/admin/purchases/needs"],
          },
          {
            title: "O que falta comprar",
            icon: PackageSearch,
            to: "/admin/purchases/needs",
            action: Action.Supply.View,
          },
          {
            title: "Fornecedores",
            icon: Store,
            to: "/admin/suppliers",
            action: Action.Supply.View,
          },
        ],
      },
    ],
  },
  {
    label: "Finanças",
    items: [
      { title: "Pagamentos", icon: Wallet, to: "/admin/payments", action: Action.Payments.View },
      { title: "Despesas", icon: HandCoins, to: "/admin/expenses", action: Action.Expenses.View },
      { title: "Custos", icon: Calculator, to: "/admin/costs", action: Action.Costs.View },
      { title: "Relatórios", icon: BarChart3, to: "/admin/reports", action: Action.Reports.View },
    ],
  },
  {
    label: "Administração",
    items: [
      { title: "Mercados", icon: Earth, to: "/admin/markets", action: Action.Markets.View },
      {
        title: "Acessos",
        icon: ShieldCheck,
        children: [
          {
            title: "Usuários",
            icon: Users,
            to: "/admin/users",
            action: Action.Users.View,
            badge: "pendingUsers",
          },
          { title: "Perfis", icon: KeyRound, to: "/admin/roles", action: Action.Roles.Manage },
        ],
      },
    ],
  },
];

export const inSiteSpace = (pathname: string) =>
  pathname === "/admin/site" || pathname.startsWith("/admin/site/");

export const inAnalyticsSpace = (pathname: string) =>
  pathname === "/admin/analytics" || pathname.startsWith("/admin/analytics/");

export const analyticsNavigation: NavSection[] = [
  {
    label: "Loja",
    items: [
      {
        title: "Visão geral",
        icon: LayoutDashboard,
        to: "/admin/analytics",
        exact: true,
        action: Action.Shop.View,
      },
      {
        title: "Funil",
        icon: Funnel,
        to: "/admin/analytics/funnel",
        action: Action.Shop.View,
      },
      {
        title: "Tráfego",
        icon: Activity,
        to: "/admin/analytics/traffic",
        action: Action.Shop.View,
      },
      {
        title: "Origens",
        icon: Link2,
        to: "/admin/analytics/sources",
        action: Action.Shop.View,
      },
      {
        title: "Países e cidades",
        icon: Globe,
        to: "/admin/analytics/countries",
        action: Action.Shop.View,
      },
      {
        title: "Produtos e coleções",
        icon: Package,
        to: "/admin/analytics/items",
        action: Action.Shop.View,
      },
    ],
  },
  {
    label: "Diagnóstico",
    items: [
      {
        title: "Rastreadores",
        icon: Bot,
        to: "/admin/analytics/crawlers",
        action: Action.Shop.View,
      },
    ],
  },
  {
    label: "Privacidade",
    items: [
      {
        title: "Visitantes",
        icon: ShieldCheck,
        to: "/admin/analytics/consent",
        action: Action.Shop.View,
      },
    ],
  },
];

export const siteNavigation: NavSection[] = [
  {
    items: [
      {
        title: "Visão geral",
        icon: Globe,
        to: "/admin/site",
        exact: true,
        action: Action.Site.View,
      },
    ],
  },
  {
    label: "Conteúdo",
    items: [
      { title: "Páginas", icon: FileText, to: "/admin/site/pages", action: Action.Site.View },
      {
        title: "Vitrine do catálogo",
        icon: LayoutGrid,
        to: "/admin/site/catalog",
        exclude: ["/admin/site/catalog/blocks"],
        action: Action.Site.Catalog,
      },
      {
        title: "Blocos de conteúdo",
        icon: Blocks,
        to: "/admin/site/catalog/blocks",
        action: Action.Site.Catalog,
      },
      {
        title: "Próximas feiras",
        icon: CalendarDays,
        to: "/admin/site/fairs",
        action: Action.Fairs.View,
      },
    ],
  },
  {
    label: "Estrutura",
    items: [
      { title: "Menus", icon: ListTree, to: "/admin/site/menus", action: Action.Site.View },
      {
        title: "Cabeçalhos e rodapés",
        icon: PanelsTopLeft,
        to: "/admin/site/layouts",
        action: Action.Site.View,
      },
      {
        title: "Biblioteca de blocos",
        icon: Library,
        to: "/admin/site/library",
        action: Action.Site.View,
      },
    ],
  },
  {
    label: "Marca e presença",
    items: [
      { title: "SEO", icon: Search, to: "/admin/site/seo", action: Action.Site.View },
      {
        title: "Configurações",
        icon: Settings2,
        to: "/admin/site/settings",
        action: Action.Site.View,
      },
    ],
  },
  {
    label: "Contatos",
    items: [
      {
        title: "Pedidos de personalizado",
        icon: Inbox,
        to: "/admin/site/requests",
        action: Action.Site.Requests,
        badge: "newRequests",
      },
      {
        title: "Newsletter",
        icon: Mail,
        to: "/admin/site/newsletter",
        action: Action.Newsletter.View,
      },
      {
        title: "Suporte",
        icon: LifeBuoy,
        to: "/admin/site/support",
        action: Action.Support.View,
        badge: "openSupport",
      },
    ],
  },
  {
    label: "Publicação",
    items: [
      { title: "Imagens do site", icon: Images, to: "/admin/site/media", action: Action.Site.View },
      {
        title: "Publicações",
        icon: Rocket,
        to: "/admin/site/publications",
        action: Action.Site.View,
      },
      {
        title: "Redirecionamentos",
        icon: CornerDownRight,
        to: "/admin/site/redirects",
        action: Action.Site.View,
      },
      {
        title: "Sitemap e robots",
        icon: FileCode2,
        to: "/admin/site/sitemap",
        action: Action.Site.View,
      },
    ],
  },
];

const isVisible = (item: NavItem, auth: Pick<AuthState, "actions">): boolean => {
  if (item.children) return item.children.some((child) => isVisible(child, auth));
  return !item.action || can(auth, item.action);
};

const navigationOf = (pathname: string): NavSection[] => {
  if (inSiteSpace(pathname)) return siteNavigation;
  if (inAnalyticsSpace(pathname)) return analyticsNavigation;
  return navigation;
};

export const visibleNavigation = (
  auth: Pick<AuthState, "actions">,
  pathname: string,
): NavSection[] =>
  navigationOf(pathname)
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
