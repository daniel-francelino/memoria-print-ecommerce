import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

/**
 * Fades/lifts the page content on route change. `pathname` is used as the
 * AnimatePresence key so navigating to a new route animates the previous
 * page out and the new one in; `initial={false}` skips this on first load
 * so the site doesn't animate in on a fresh visit, only on navigation.
 */
export function PageTransition({ pathname, children }: { pathname: string; children: ReactNode }) {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return <>{children}</>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pathname}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
