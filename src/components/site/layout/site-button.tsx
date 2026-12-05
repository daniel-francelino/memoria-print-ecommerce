import type { ComponentProps } from "react";
import { MotionLink } from "@/components/site/motion/motion-link";
import { siteButtonClass } from "@/lib/site/button-class";
import type { SiteButtonSize } from "@/lib/site/button-class";

export function SiteButton({
  size = "lg",
  className,
  ...props
}: ComponentProps<typeof MotionLink> & { size?: SiteButtonSize }) {
  return <MotionLink className={siteButtonClass(size, className)} {...props} />;
}
