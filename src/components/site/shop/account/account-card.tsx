import { useId, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { shopAccountCardClass, shopButtonIconClass } from "@/components/site/shop/shop-styles";
import { cn } from "@/lib/shared/utils";

export const AccountCardTone = { Default: "default", Notice: "notice", Danger: "danger" } as const;
export type AccountCardTone = (typeof AccountCardTone)[keyof typeof AccountCardTone];

export const AccountCardElement = { Section: "section", Div: "div" } as const;
export type AccountCardElement = (typeof AccountCardElement)[keyof typeof AccountCardElement];

const TONE_CLASS: Record<AccountCardTone, string> = {
  [AccountCardTone.Default]: "",
  [AccountCardTone.Notice]: "bg-areia",
  [AccountCardTone.Danger]: "border-terracota-escura/40",
};

const TITLE_TONE_CLASS: Record<AccountCardTone, string> = {
  [AccountCardTone.Default]: "text-tinta",
  [AccountCardTone.Notice]: "text-tinta",
  [AccountCardTone.Danger]: "text-terracota-escura",
};

const MAX_ENTER_INDEX = 4;

export function AccountCard({
  title,
  icon: Icon,
  footer,
  tone = AccountCardTone.Default,
  as = AccountCardElement.Section,
  index,
  className,
  children,
}: {
  title?: string | undefined;
  icon?: LucideIcon | undefined;
  footer?: ReactNode;
  tone?: AccountCardTone;
  as?: AccountCardElement;
  index?: number | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  const headingId = useId();
  const Element = as;
  const labelled = title !== undefined && as === AccountCardElement.Section;
  const style =
    index === undefined
      ? undefined
      : ({ "--i": Math.min(index, MAX_ENTER_INDEX) } as CSSProperties);
  return (
    <Element
      aria-labelledby={labelled ? headingId : undefined}
      style={style}
      className={cn(
        shopAccountCardClass,
        "flex min-w-0 flex-col gap-4",
        TONE_CLASS[tone],
        index !== undefined && "account-card-enter",
        className,
      )}
    >
      {title ? (
        <h2
          id={headingId}
          className={cn(
            "flex items-center gap-2 font-display text-xl [overflow-wrap:anywhere]",
            TITLE_TONE_CLASS[tone],
          )}
        >
          {Icon ? <Icon className={cn(shopButtonIconClass, "size-5")} aria-hidden /> : null}
          {title}
        </h2>
      ) : null}
      {children}
      {footer ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">{footer}</div>
      ) : null}
    </Element>
  );
}
