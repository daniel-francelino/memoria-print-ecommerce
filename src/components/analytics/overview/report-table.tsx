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
  end?: boolean;
  rowHeader?: boolean;
  cell: (row: R) => ReactNode;
};

export function ReportTable<R>({
  caption,
  columns,
  rows,
  rowKey,
  maxHeight,
  scrollHint,
}: {
  caption: string;
  columns: readonly ReportColumn<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  maxHeight?: string | undefined;
  scrollHint?: boolean;
}) {
  const rowHeaderIndex = Math.max(
    0,
    columns.findIndex((column) => column.rowHeader),
  );
  return (
    <div>
      {scrollHint ? (
        <p className="mb-2 text-xs text-muted-foreground md:hidden">{SCROLL_HINT}</p>
      ) : null}
      <div className={cn("relative w-full overflow-auto", maxHeight)}>
        <table className="w-full min-w-max caption-bottom text-sm">
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            <TableRow>
              {columns.map((column, index) => (
                <TableHead
                  key={index}
                  scope="col"
                  className={cn(
                    "sticky top-0 z-10 bg-card",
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
              <TableRow key={rowKey(row)}>
                {columns.map((column, index) => {
                  const sticky = index === 0 ? "sticky left-0 z-0 bg-card" : undefined;
                  return index === rowHeaderIndex ? (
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
