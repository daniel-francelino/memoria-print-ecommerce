import type { AuthState } from "./types";

/**
 * Action catalog. Keep in sync with the `actions` seeded by the migrations: each key
 * is something the code (or the RLS policies) checks.
 */
export const ACTION_KEYS = [
  "products.view",
  "products.create",
  "products.update",
  "products.delete",
  "categories.view",
  "categories.create",
  "categories.update",
  "categories.delete",
  "collections.view",
  "collections.create",
  "collections.update",
  "collections.delete",
  "variants.view",
  "variants.create",
  "variants.update",
  "variants.delete",
  "media.view",
  "media.upload",
  "media.update",
  "media.delete",
  "costs.view",
  "prices.update",
  "stock.view",
  "stock.adjust",
  "stock.manage_items",
  "customers.view",
  "customers.create",
  "customers.update",
  "customers.delete",
  "orders.view",
  "orders.create",
  "orders.update",
  "orders.change_status",
  "orders.cancel",
  "sales.view",
  "sales.create",
  "sales.apply_discount",
  "sales.void",
  "payments.view",
  "payments.register",
  "payments.delete",
  "expenses.view",
  "expenses.create",
  "expenses.update",
  "expenses.delete",
  "fairs.view",
  "fairs.create",
  "fairs.update",
  "fairs.delete",
  "calendar.view",
  "calendar.manage",
  "supply.view",
  "supply.manage",
  "reports.view",
  "reports.view_profit",
  "data.export",
  "notifications.configure",
  "users.view",
  "users.approve",
  "users.manage",
  "roles.manage",
  "settings.manage",
] as const;

export type ActionKey = (typeof ACTION_KEYS)[number];

/** Labels (UI text) for the `module` column of the catalog. */
export const moduleLabels: Record<string, string> = {
  products: "Produtos",
  categories: "Categorias",
  collections: "Coleções",
  variants: "Variações",
  media: "Biblioteca multimédia",
  costs: "Preços e custos",
  stock: "Stock",
  customers: "Clientes",
  orders: "Encomendas",
  sales: "Vendas",
  payments: "Pagamentos",
  expenses: "Despesas",
  fairs: "Feiras",
  calendar: "Calendário",
  supply: "Compras a fornecedores",
  reports: "Relatórios",
  data: "Dados",
  notifications: "Notificações",
  users: "Utilizadores",
  admin: "Administração",
};

export const can = (auth: Pick<AuthState, "actions">, action: ActionKey) =>
  auth.actions.includes(action);

export const canAny = (auth: Pick<AuthState, "actions">, actions: ActionKey[]) =>
  actions.some((action) => can(auth, action));
