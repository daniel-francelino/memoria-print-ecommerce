import { useId } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import {
  TOOLBAR_SEARCH_PLACEHOLDER,
  TOOLBAR_SHOW_LESS,
  TOOLBAR_TABS_LABEL,
  toolbarShowAllLabel,
} from "@/lib/analytics/overview/chart-texts";

export type ToolbarTab = { value: string; label: string; count: number };

export function TableToolbar({
  tabs,
  activeTab,
  onTabChange,
  query,
  onQueryChange,
  searchLabel = TOOLBAR_SEARCH_PLACEHOLDER,
  total,
  limit,
  showAll,
  onShowAllChange,
}: {
  tabs?: readonly ToolbarTab[];
  activeTab?: string;
  onTabChange?: (value: string) => void;
  query: string;
  onQueryChange: (value: string) => void;
  searchLabel?: string;
  total: number;
  limit: number;
  showAll: boolean;
  onShowAllChange: (value: boolean) => void;
}) {
  const searchId = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {tabs && tabs.length > 0 && activeTab !== undefined && onTabChange ? (
        <Tabs value={activeTab} onValueChange={onTabChange}>
          <TabsList aria-label={TOOLBAR_TABS_LABEL}>
            {tabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="min-h-11">
                {tab.label} ({tab.count})
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <label htmlFor={searchId} className="sr-only">
            {searchLabel}
          </label>
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={searchId}
            type="search"
            value={query}
            placeholder={TOOLBAR_SEARCH_PLACEHOLDER}
            className="min-h-11 pl-8"
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>
        {total > limit ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-expanded={showAll}
            onClick={() => onShowAllChange(!showAll)}
          >
            {showAll ? TOOLBAR_SHOW_LESS : toolbarShowAllLabel(total)}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
