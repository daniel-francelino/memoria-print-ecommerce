import type { ComponentProps } from "react";
import { MotionLink } from "@/components/site/motion/motion-link";
import { cn } from "@/lib/shared/utils";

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

export function SiteButton({
  size = "lg",
  className,
  ...props
}: ComponentProps<typeof MotionLink> & { size?: SiteButtonSize }) {
  return <MotionLink className={siteButtonClass(size, className)} {...props} />;
}
