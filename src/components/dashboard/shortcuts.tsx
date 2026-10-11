import { Link } from "@tanstack/react-router";
import {
  Boxes,
  HandCoins,
  ImagePlus,
  Package,
  Receipt,
  ShoppingBag,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { DashboardBlock } from "@/components/dashboard/dashboard-block";
import { can, type ActionKey } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";

const CLASS =
  "flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-sm font-medium text-foreground transition-colors hover:bg-accent";

type Shortcut = {
  key: string;
  action: ActionKey;
  label: string;
  icon: LucideIcon;
  link: (children: ReactNode) => ReactNode;
};

const shortcuts: Shortcut[] = [
  {
    key: "sale",
    action: "sales.create",
    label: "Nova venda",
    icon: Receipt,
    link: (children) => (
      <Link to="/admin/sales/new" className={CLASS}>
        {children}
      </Link>
    ),
  },
  {
    key: "order",
    action: "orders.create",
    label: "Nova encomenda",
    icon: ShoppingBag,
    link: (children) => (
      <Link to="/admin/orders/new" className={CLASS}>
        {children}
      </Link>
    ),
  },
  {
    key: "payment",
    action: "payments.register",
    label: "Registrar pagamento",
    icon: Wallet,
    link: (children) => (
      <Link to="/admin/payments" className={CLASS}>
        {children}
      </Link>
    ),
  },
  {
    key: "expense",
    action: "expenses.create",
    label: "Nova despesa",
    icon: HandCoins,
    link: (children) => (
      <Link to="/admin/expenses/new" className={CLASS}>
        {children}
      </Link>
    ),
  },
  {
    key: "stock",
    action: "stock.adjust",
    label: "Ajustar estoque",
    icon: Boxes,
    link: (children) => (
      <Link to="/admin/stock/materials" className={CLASS}>
        {children}
      </Link>
    ),
  },
  {
    key: "media",
    action: "media.upload",
    label: "Enviar arquivos",
    icon: ImagePlus,
    link: (children) => (
      <Link to="/admin/media" className={CLASS}>
        {children}
      </Link>
    ),
  },
  {
    key: "product",
    action: "products.create",
    label: "Novo produto",
    icon: Package,
    link: (children) => (
      <Link to="/admin/products" className={CLASS}>
        {children}
      </Link>
    ),
  },
];

const MAX = 6;

/** What is done every day; only what the person may do, at most six. */
export function Shortcuts() {
  const auth = useAuth();
  const visible = shortcuts.filter((item) => can(auth, item.action)).slice(0, MAX);
  if (visible.length === 0) return null;

  return (
    <DashboardBlock id="dash-shortcuts" title="Atalhos">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((item) => (
          <li key={item.key}>
            {item.link(
              <>
                <item.icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                {item.label}
              </>,
            )}
          </li>
        ))}
      </ul>
    </DashboardBlock>
  );
}
