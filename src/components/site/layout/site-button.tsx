import type { ComponentProps } from "react";

import { MotionLink } from "@/components/site/motion/motion-link";
import { cn } from "@/lib/shared/utils";

/**
 * The call-to-action pill of the public site (docs/design-system.md, 9). One definition for every
 * primary button of the site, so its look, its contrast and its states change in a single place.
 *
 * The fill is terracota-escura with areia-clara text (5,3:1): the brand terracota with areia text is
 * only 3,87:1. On hover it deepens to tinta.
 */
export type SiteButtonSize = "sm" | "md" | "lg";

const sizes: Record<SiteButtonSize, string> = {
  sm: "px-5 py-2.5 text-sm",
  md: "px-6 py-3 text-sm",
  lg: "px-8 py-3.5 text-base",
};

export const siteButtonClass = (size: SiteButtonSize = "lg", className?: string) =>
  cn(
    "rounded-full bg-terracota-escura font-semibold text-areia-clara transition-colors hover:bg-tinta disabled:cursor-not-allowed disabled:opacity-60",
    sizes[size],
    className,
  );

/** A link styled as the site's primary button, with the tactile hover/tap of `MotionLink`. */
export function SiteButton({
  size = "lg",
  className,
  ...props
}: ComponentProps<typeof MotionLink> & { size?: SiteButtonSize }) {
  return <MotionLink className={siteButtonClass(size, className as string | undefined)} {...props} />;
}
