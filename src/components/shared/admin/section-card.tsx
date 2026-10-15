import type { LucideIcon } from "lucide-react";
import type { FormEvent, HTMLAttributes, ReactNode, Ref } from "react";

import { InfoTip } from "@/components/shared/admin/info-tip";
import { cn } from "@/lib/shared/utils";

type Padding = "lg" | "md" | "sm" | "xs" | "none";

const paddings: Record<Padding, string> = {
  lg: "p-6",
  md: "p-5",
  sm: "p-4",
  xs: "p-3",
  none: "",
};

/**
 * The card that holds a section of a page of the backoffice (docs/design-system.md, 6.2;
 * docs/auditoria-componentes-reutilizaveis.md, R1): one border, one radius, one padding. Give it a
 * `title` (with an `icon`, a `tip` and `actions` on the right) for the usual head, or use it as a
 * plain box and put your own content inside; `className` adds the spacing between its children.
 */
export function SectionCard({
  title,
  icon: Icon,
  tip,
  actions,
  padding = "md",
  as: Tag = "section",
  ref,
  onSubmit,
  className,
  children,
  ...rest
}: {
  title?: string;
  icon?: LucideIcon;
  /** Short context for the title, as an info icon with a tooltip. */
  tip?: { label: string; content: ReactNode };
  /** Controls at the right of the title. */
  actions?: ReactNode;
  padding?: Padding;
  /** The element it renders: a plain box, a form, a side panel… */
  as?: "section" | "div" | "form" | "aside" | "figure" | "p" | "li" | "dl" | "article";
  children?: ReactNode;
  /** Only for `as="form"`. */
  noValidate?: boolean;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => unknown;
  ref?: Ref<HTMLElement> | Ref<HTMLFormElement>;
} & Omit<HTMLAttributes<HTMLElement>, "title">) {
  const Element = Tag as "section";
  return (
    <Element
      ref={ref as never}
      onSubmit={onSubmit as never}
      className={cn(
        "rounded-2xl border border-border bg-card",
        paddings[padding],
        title ? "space-y-3" : "",
        className,
      )}
      {...rest}
    >
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {Icon ? <Icon className="size-5 text-muted-foreground" aria-hidden="true" /> : null}
            <h2 className="heading-card text-foreground">{title}</h2>
            {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </Element>
  );
}
