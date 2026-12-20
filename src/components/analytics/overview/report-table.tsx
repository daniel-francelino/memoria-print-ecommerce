import type { ReactNode } from "react";
import {
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui/table";
import { SCROLL_HINT } from "@/lib/analytics/overview/analytics-texts";
import { cn } from "@/lib/shared/utils";

export type ReportColumn<R> = {
  header: string;
  title?: string;
  end?: boolean;
  cell: (row: R) => ReactNode;
};

export function ReportTable<R>({
  caption,
  columns,
  rows,
  rowKey,
  maxHeight,
  scrollHint,
  fit = false,
}: {
  caption: string;
  columns: readonly ReportColumn<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  maxHeight?: string | undefined;
  scrollHint?: boolean;
  fit?: boolean;
}) {
  return (
    <div>
      {scrollHint ? (
        <p className="mb-2 text-xs text-muted-foreground md:hidden">{SCROLL_HINT}</p>
      ) : null}
      <div
        className={cn(
          "relative w-full overflow-auto [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]",
          maxHeight,
        )}
      >
        <table className={cn("w-full caption-bottom text-sm", !fit && "min-w-max")}>
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            <TableRow>
              {columns.map((column, index) => (
                <TableHead
                  key={index}
                  scope="col"
                  title={column.title ?? column.header}
                  className={cn(
                    "h-auto bg-card py-2 text-xs font-medium text-muted-foreground",
                    maxHeight && "sticky top-0 z-10",
                    index === 0 && "left-0 z-20",
                    column.end && "text-right",
                  )}
                >
                  {column.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={rowKey(row)} className="h-11">
                {columns.map((column, index) => {
                  const sticky = index === 0 ? "sticky left-0 z-0 bg-card" : undefined;
                  return index === 0 ? (
                    <TableHead
                      key={index}
                      scope="row"
                      className={cn("font-normal text-foreground", sticky)}
                    >
                      {column.cell(row)}
                    </TableHead>
                  ) : (
                    <TableCell key={index} className={cn(column.end && "text-right", sticky)}>
                      {column.cell(row)}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </table>
      </div>
    </div>
  );
}
