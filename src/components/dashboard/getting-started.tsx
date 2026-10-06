import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Circle, CircleCheck } from "lucide-react";
import type { ReactNode } from "react";

import { DashboardBlock } from "@/components/dashboard/dashboard-block";
import { getStartSteps } from "@/lib/dashboard/dashboard.functions";
import type { StartSteps } from "@/lib/dashboard/types";

type Step = {
  key: keyof StartSteps;
  label: string;
  hint: string;
  link: (children: ReactNode) => ReactNode;
};

const steps: Step[] = [
  {
    key: "categories",
    label: "Definir as categorias",
    hint: "O tipo de objeto que vende e as suas opções (tamanho, acabamento).",
    link: (children) => <Link to="/admin/categories">{children}</Link>,
  },
  {
    key: "products",
    label: "Criar um produto",
    hint: "A ficha comercial, com imagem.",
    link: (children) => <Link to="/admin/products">{children}</Link>,
  },
  {
    key: "variants",
    label: "Acrescentar uma variação",
    hint: "O que se vende em concreto: SKU, preço e fornecimento.",
    link: (children) => <Link to="/admin/variants">{children}</Link>,
  },
  {
    key: "stock",
    label: "Registar stock",
    hint: "A primeira entrada de produtos acabados ou de materiais.",
    link: (children) => <Link to="/admin/stock">{children}</Link>,
  },
  {
    key: "customers",
    label: "Registar um cliente",
    hint: "Pode também criá-lo no momento da encomenda.",
    link: (children) => <Link to="/admin/customers">{children}</Link>,
  },
];

/**
 * Shown while the system is empty: the natural order of the business, each step ticked once something exists.
 * It goes away when there are sales or orders, or when every step is done.
 */
export function GettingStarted() {
  const query = useQuery({ queryKey: ["dashboard", "start"], queryFn: () => getStartSteps() });
  if (!query.data?.ok) return null;

  const data = query.data.steps;
  if (data.sales === true) return null;
  const visible = steps.filter((step) => data[step.key] !== undefined);
  if (visible.length === 0 || visible.every((step) => data[step.key] === true)) return null;

  return (
    <DashboardBlock id="dash-start" title="Primeiros passos">
      <ol className="divide-y divide-border rounded-2xl border border-border bg-card">
        {visible.map((step) => {
          const done = data[step.key] === true;
          const Icon = done ? CircleCheck : Circle;
          return (
            <li key={step.key} className="flex items-start gap-3 px-4 py-3 text-sm">
              <Icon
                className={`mt-0.5 size-5 shrink-0 ${done ? "text-cacto" : "text-muted-foreground"}`}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span
                  className={`block font-medium ${done ? "text-muted-foreground line-through" : "text-foreground"}`}
                >
                  {step.label}
                  <span className="sr-only">{done ? " (feito)" : " (por fazer)"}</span>
                </span>
                <span className="block text-muted-foreground">{step.hint}</span>
              </span>
              {done ? null : (
                <span className="shrink-0 text-primary underline-offset-4 hover:underline">
                  {step.link("Abrir")}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </DashboardBlock>
  );
}
