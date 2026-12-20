import { Button } from "@/components/shared/ui/button";
import {
  HIDDEN_COLUMN_SHOW,
  hiddenColumnNotice,
  hiddenColumnShowLabel,
} from "@/lib/analytics/overview/chart-texts";

export function HiddenColumns({
  headers,
  onShow,
}: {
  headers: readonly { key: string; header: string }[];
  onShow: (key: string) => void;
}) {
  return (
    <div aria-live="polite" className="text-xs text-muted-foreground">
      {headers.map((item) => (
        <p key={item.key} className="flex flex-wrap items-center gap-1">
          <span>{hiddenColumnNotice(item.header)}</span>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto min-h-11 px-1 py-0 text-xs"
            onClick={() => onShow(item.key)}
          >
            {HIDDEN_COLUMN_SHOW}
            <span className="sr-only">{hiddenColumnShowLabel(item.header)}</span>
          </Button>
        </p>
      ))}
    </div>
  );
}
