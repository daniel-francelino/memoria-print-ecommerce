import { CircleCheck, CircleX, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import type { Failure } from "@/lib/shared/server-utils";

export type Tone = "success" | "negative" | "warning" | "neutral";

const toneIcons: Record<Tone, LucideIcon> = {
  success: CircleCheck,
  negative: CircleX,
  warning: TriangleAlert,
  neutral: Clock,
};

export function ToneBadge({
  tone,
  children,
  title,
}: {
  tone: Tone;
  children: ReactNode;
  title?: string;
}) {
  const statusTone: StatusTone = tone;
  return (
    <StatusBadge tone={statusTone} icon={toneIcons[tone]} {...(title ? { title } : {})}>
      {children}
    </StatusBadge>
  );
}

export const NETWORK_ERROR_MESSAGE =
  "Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.";

export function QueryGate<D extends { ok: true }>({
  result,
  isError,
  onRetry,
  errorTitle,
  children,
}: {
  result: D | Failure | undefined;
  isError: boolean;
  onRetry: () => unknown;
  errorTitle: string;
  children: (data: D) => ReactNode;
}) {
  if (!result && isError) {
    return (
      <EmptyState
        title={errorTitle}
        description={NETWORK_ERROR_MESSAGE}
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => void onRetry()}>
            Tentar de novo
          </Button>
        }
      />
    );
  }
  if (!result) {
    return (
      <div className="space-y-2" aria-busy="true" aria-live="polite">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </div>
    );
  }
  if (!result.ok) {
    return (
      <EmptyState
        title={errorTitle}
        description={result.message}
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => void onRetry()}>
            Tentar de novo
          </Button>
        }
      />
    );
  }
  return <>{children(result)}</>;
}

export function InlineNote({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
