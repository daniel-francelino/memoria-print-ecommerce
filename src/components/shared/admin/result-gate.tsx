import type { ReactNode } from "react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { FormSkeleton } from "@/components/shared/admin/skeletons";
import type { Failure } from "@/lib/shared/server-utils";

/**
 * Renders the data a form needs (categories, products…) once a server result is in: a loading
 * line while there is none, the server's message when it failed, an "empty" explanation when
 * there is nothing to choose from, and `children(data)` otherwise.
 */
export function ResultGate<D extends { ok: true }>({
  result,
  isEmpty,
  empty,
  children,
}: {
  result: D | Failure | undefined;
  isEmpty?: (data: D) => boolean;
  empty?: { title: string; description: string };
  children: (data: D) => ReactNode;
}) {
  if (!result) return <FormSkeleton />;
  if (!result.ok) {
    return (
      <EmptyState title="Não foi possível carregar o formulário" description={result.message} />
    );
  }
  if (empty && isEmpty?.(result)) {
    return <EmptyState title={empty.title} description={empty.description} />;
  }
  return <>{children(result)}</>;
}
