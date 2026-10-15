import { motion } from "motion/react";
import type { ComponentProps } from "react";

/** Anchor with tactile hover/tap feedback, used for the site's main call-to-action buttons. */
export function MotionLink(props: ComponentProps<typeof motion.a>) {
  return (
    <motion.a
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
      {...props}
    />
  );
}
