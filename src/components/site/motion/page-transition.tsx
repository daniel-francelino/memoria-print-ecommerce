import type { ReactNode } from "react";

export function PageTransition({ pathname, children }: { pathname: string; children: ReactNode }) {
  return (
    <div key={pathname} className="page-enter">
      {children}
    </div>
  );
}
