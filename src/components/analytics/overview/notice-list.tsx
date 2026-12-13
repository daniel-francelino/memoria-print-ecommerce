import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/shared/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/shared/ui/collapsible";
import { MORE_NOTICES_LABEL } from "@/lib/analytics/overview/analytics-texts";

export function NoticeList({ notices }: { notices: readonly string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
      {notices.map((notice) => (
        <li key={notice}>{notice}</li>
      ))}
    </ul>
  );
}

export function NoticeDisclosure({ notices }: { notices: readonly string[] }) {
  const id = useId();
  return (
    <Collapsible className="space-y-2">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-controls={id}>
          {MORE_NOTICES_LABEL}
          <ChevronDown aria-hidden />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent id={id} forceMount className="data-[state=closed]:hidden">
        <NoticeList notices={notices} />
      </CollapsibleContent>
    </Collapsible>
  );
}
