import type { ReactNode } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { FormSkeleton } from "@/components/shared/admin/skeletons";
import type { Failure } from "@/lib/shared/server-utils";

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
