import {
  Archive,
  ArrowLeftRight,
  Ban,
  CalendarCheck,
  CheckCheck,
  CircleCheck,
  CircleOff,
  CircleX,
  Clock,
  HandCoins,
  List,
  PackageCheck,
  PencilLine,
  SearchX,
  ShoppingBag,
  TrendingUp,
  TriangleAlert,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import type { Failure } from "@/lib/shared/server-utils";

import { EmptyState } from "./empty-state";
import { ListSkeleton } from "./skeletons";

/** Icon of each status tab, picked by the tab's value so every list stays consistent. */
const tabIcons: Record<string, LucideIcon> = {
  all: List,
  active: CircleCheck,
  inactive: CircleOff,
  draft: PencilLine,
  archived: Archive,
  confirmed: CircleCheck,
  received: PackageCheck,
  voided: Ban,
  held: CalendarCheck,
  closed: CircleX,
  open: Clock,
  completed: CheckCheck,
  cancelled: CircleX,
  to_collect: HandCoins,
  to_refund: Undo2,
  movements: ArrowLeftRight,
  orders: ShoppingBag,
  margins: TrendingUp,
};

/** Status tabs plus the search box that sit above every list. */
export function ListToolbar<S extends string>({
  tabs,
  status,
  onStatusChange,
  search,
  onSearchChange,
  placeholder,
  extra,
}: {
  tabs: { value: S; label: string; icon?: LucideIcon }[];
  status: S;
  onStatusChange: (status: S) => void;
  search: string;
  onSearchChange: (search: string) => void;
  placeholder: string;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 pb-2 lg:flex-row lg:items-center lg:justify-between">
      <Tabs value={status} onValueChange={(value) => onStatusChange(value as S)}>
        <TabsList className="h-auto flex-wrap justify-start">
          {tabs.map((tab) => {
            const Icon = tab.icon ?? tabIcons[tab.value];
            return (
              <TabsTrigger key={tab.value} value={tab.value} className="gap-1.5">
                {Icon ? <Icon className="size-3.5" aria-hidden="true" /> : null}
                {tab.label}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
      <div className="flex flex-col gap-2 sm:flex-row">
        {extra}
        <Input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={80}
          className="lg:w-72"
        />
      </div>
    </div>
  );
}

/**
 * The states every list has in common: skeleton while loading, error with retry, empty,
 * "no results" for a search, and finally the rows. `isStale` dims the rows while the next
 * page loads, so the layout does not jump.
 */
export function ListContent<T>({
  isLoading,
  isStale = false,
  failure,
  onRetry,
  rows,
  search,
  onClearSearch,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  emptyAction,
  skeletonHeight = "h-24",
  renderRow,
}: {
  isLoading: boolean;
  isStale?: boolean;
  /** Message to show when loading failed; `null` when the request succeeded. */
  failure: string | null;
  onRetry: () => void;
  rows: T[];
  search: string;
  onClearSearch: () => void;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  skeletonHeight?: string;
  renderRow: (row: T) => ReactNode;
}) {
  if (isLoading) return <ListSkeleton rows={4} height={skeletonHeight} />;

  if (failure !== null) {
    return (
      <EmptyState
        icon={TriangleAlert}
        title="Não foi possível carregar a lista"
        description={failure}
        action={<Button onClick={onRetry}>Tentar novamente</Button>}
      />
    );
  }

  if (rows.length === 0) {
    return search ? (
      <EmptyState
        icon={SearchX}
        title="Nenhum resultado"
        description={`Não encontramos nada para «${search}». Tente outro termo ou outro separador.`}
        action={
          <Button variant="outline" onClick={onClearSearch}>
            Limpar pesquisa
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={emptyIcon}
        title={emptyTitle}
        {...(emptyDescription ? { description: emptyDescription } : {})}
        action={emptyAction}
      />
    );
  }

  return (
    <ul
      className={
        isStale ? "space-y-3 opacity-70 transition-opacity" : "space-y-3 transition-opacity"
      }
    >
      {rows.map(renderRow)}
    </ul>
  );
}

/** Failure message for `ListContent` from a server function result (`null` when all is well). */
export const listFailure = (data: { ok: true } | Failure | undefined, isLoading: boolean) => {
  if (isLoading) return null;
  if (!data) return "Verifique sua conexão e tente de novo.";
  return data.ok ? null : data.message;
};
