import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/shared/ui/collapsible";
import { dataToggleLabel } from "@/lib/analytics/overview/chart-texts";

export function CollapsibleData({
  title,
  rows,
  defaultOpen = false,
  children,
}: {
  title: string;
  rows: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="group/data">
      <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 rounded-md px-1 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <ChevronDown
          className="size-4 shrink-0 transition-transform group-data-[state=open]/data:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
        {dataToggleLabel(title, rows)}
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2">{children}</CollapsibleContent>
    </Collapsible>
  );
}
