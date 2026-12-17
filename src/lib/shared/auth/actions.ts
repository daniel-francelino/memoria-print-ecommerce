import type { ValueOf } from "@/lib/shared/enums";
import type { AuthState } from "./types";

export const Action = {
  Products: {
    View: "products.view",
    Create: "products.create",
    Update: "products.update",
    Delete: "products.delete",
  },
  Categories: {
    View: "categories.view",
    Create: "categories.create",
    Update: "categories.update",
    Delete: "categories.delete",
  },
  Collections: {
    View: "collections.view",
    Create: "collections.create",
    Update: "collections.update",
    Delete: "collections.delete",
  },
  Variants: {
    View: "variants.view",
    Create: "variants.create",
    Update: "variants.update",
    Delete: "variants.delete",
  },
  Media: {
    View: "media.view",
    Upload: "media.upload",
    Update: "media.update",
    Delete: "media.delete",
    Share: "media.share",
    Publish: "media.publish",
  },
  Costs: {
    View: "costs.view",
    Manage: "costs.manage",
  },
  Prices: {
    Update: "prices.update",
  },
  Stock: {
    View: "stock.view",
    Adjust: "stock.adjust",
    ManageItems: "stock.manage_items",
  },
  Customers: {
    View: "customers.view",
    Create: "customers.create",
    Update: "customers.update",
    Delete: "customers.delete",
  },
  Orders: {
    View: "orders.view",
    Create: "orders.create",
    Update: "orders.update",
    ChangeStatus: "orders.change_status",
    Cancel: "orders.cancel",
    Share: "orders.share",
    Chat: "orders.chat",
    ViewAwaiting: "orders.view_awaiting",
    ResolveAwaiting: "orders.resolve_awaiting",
    ModerateReviews: "orders.moderate_reviews",
  },
  Sales: {
    View: "sales.view",
    Create: "sales.create",
    ApplyDiscount: "sales.apply_discount",
    Void: "sales.void",
  },
  Pos: {
    Use: "pos.use",
    ManageSessions: "pos.manage_sessions",
  },
  Payments: {
    View: "payments.view",
    Register: "payments.register",
    Delete: "payments.delete",
    Refund: "payments.refund",
    Gateway: "payments.gateway",
    Resolve: "payments.resolve",
  },
  Expenses: {
    View: "expenses.view",
    Create: "expenses.create",
    Update: "expenses.update",
    Delete: "expenses.delete",
    Pay: "expenses.pay",
  },
  Fairs: {
    View: "fairs.view",
    Create: "fairs.create",
    Update: "fairs.update",
    Delete: "fairs.delete",
  },
  Calendar: {
    View: "calendar.view",
    Manage: "calendar.manage",
  },
  Supply: {
    View: "supply.view",
    Manage: "supply.manage",
    Receive: "supply.receive",
  },
  Reports: {
    View: "reports.view",
    ViewProfit: "reports.view_profit",
  },
  Data: {
    Export: "data.export",
  },
  Notifications: {
    Configure: "notifications.configure",
  },
  Site: {
    View: "site.view",
    Edit: "site.edit",
    Settings: "site.settings",
    Catalog: "site.catalog",
    Publish: "site.publish",
    Requests: "site.requests",
    Structure: "site.structure",
    Menus: "site.menus",
    Layouts: "site.layouts",
  },
  Newsletter: {
    View: "newsletter.view",
    Export: "newsletter.export",
  },
  Support: {
    View: "support.view",
    Reply: "support.reply",
    Close: "support.close",
  },
  Markets: {
    View: "markets.view",
    Configure: "markets.configure",
    Switch: "markets.switch",
  },
  Shop: {
    View: "shop.view",
    Manage: "shop.manage",
    Invoice: "shop.invoice",
  },
  Pod: {
    View: "pod.view",
    Link: "pod.link",
    Send: "pod.send",
    Cancel: "pod.cancel",
    Reprint: "pod.reprint",
    StoreManage: "pod.store_manage",
    StorePublish: "pod.store_publish",
    ShippingOverride: "pod.shipping_override",
  },
  Returns: {
    View: "returns.view",
    Decide: "returns.decide",
  },
  Users: {
    View: "users.view",
    Approve: "users.approve",
    Manage: "users.manage",
  },
  Roles: {
    Manage: "roles.manage",
  },
  Settings: {
    Manage: "settings.manage",
  },
} as const;

export type ActionKey = {
  [Group in keyof typeof Action]: ValueOf<(typeof Action)[Group]>;
}[keyof typeof Action];

export const ACTION_KEYS: readonly ActionKey[] = Object.values(Action).flatMap((group) =>
  Object.values(group),
);

export const moduleLabels: Record<string, string> = {
  products: "Produtos",
  categories: "Categorias",
  collections: "Coleções",
  variants: "Variações",
  media: "Mídia",
  costs: "Preços e custos",
  stock: "Estoque",
  customers: "Clientes",
  orders: "Encomendas",
  sales: "Vendas",
  pos: "Ponto de venda",
  payments: "Pagamentos",
  expenses: "Despesas",
  fairs: "Feiras",
  calendar: "Calendário",
  supply: "Compras a fornecedores",
  reports: "Relatórios",
  data: "Dados",
  notifications: "Notificações",
  site: "Site",
  markets: "Mercados",
  shop: "Loja",
  pod: "Impressão sob demanda",
  returns: "Devoluções",
  newsletter: "Newsletter",
  support: "Suporte",
  users: "Usuários",
  admin: "Administração",
};

export const can = (auth: Pick<AuthState, "actions">, action: ActionKey) =>
  auth.actions.includes(action);

export const canAny = (auth: Pick<AuthState, "actions">, actions: ActionKey[]) =>
  actions.some((action) => can(auth, action));
