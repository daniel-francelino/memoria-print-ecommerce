import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui/table";
import {
  CITY_CLOSE_BUTTON,
  CITY_DISABLED,
  CITY_EMPTY,
  CITY_NOTICES,
  COL_CITY,
  COL_PERSON_GROUP,
  COL_ROBOT_AI_GROUP,
  COL_TOTAL,
  citySinceOf,
  cityTitleOf,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { NO_VALUE, SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import { getCityReport } from "@/lib/analytics/overview/city.functions";
import {
  CityCellKind,
  cityViewOf,
  type CityCell,
  type CityDisplayRow,
} from "@/lib/analytics/overview/city-derive";
import { countryLabelOf } from "@/lib/analytics/overview/country-derive";
import type { CityReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { ReportBody } from "./report-body";

const CELL_TEXT = {
  [CityCellKind.Small]: SMALL_CELL_TEXT,
  [CityCellKind.Hidden]: NO_VALUE,
} as const;

const textOf = (cell: CityCell) =>
  cell.kind === CityCellKind.Value ? String(cell.value) : CELL_TEXT[cell.kind];

function CityRowView({ row }: { row: CityDisplayRow }) {
  return (
    <TableRow>
      <TableHead scope="row" className="font-normal text-foreground">
        {row.label}
      </TableHead>
      <TableCell className="text-right">{textOf(row.person)}</TableCell>
      <TableCell className="text-right">{textOf(row.bots)}</TableCell>
      <TableCell className="text-right">{textOf(row.total)}</TableCell>
    </TableRow>
  );
}

function CityContent({ report, title }: { report: CityReport; title: string }) {
  if (!report.enabled) return <p className="text-sm text-muted-foreground">{CITY_DISABLED}</p>;
  const view = cityViewOf(report.rows);
  const empty = view.rows.length === 0 && view.other === null;
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{citySinceOf(report.cities_since)}</p>
      <ul
        role="note"
        className="list-disc space-y-1 rounded-lg border border-border p-3 pl-8 text-xs text-muted-foreground"
      >
        {CITY_NOTICES.map((notice) => (
          <li key={notice}>{notice}</li>
        ))}
      </ul>
      {empty ? (
        <p className="text-sm text-muted-foreground">{CITY_EMPTY}</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">
            {title} ({rulesLabelOf(report.rule_versions)})
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{COL_CITY}</TableHead>
              <TableHead scope="col" className="text-right">
                {COL_PERSON_GROUP}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {COL_ROBOT_AI_GROUP}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {COL_TOTAL}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.rows.map((row) => (
              <CityRowView key={row.key} row={row} />
            ))}
            {view.other ? <CityRowView row={view.other} /> : null}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export function CityDrilldown({
  country,
  days,
  onClose,
}: {
  country: string;
  days: number;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: [QueryKey.ShopCities, days, country],
    queryFn: () => getCityReport({ data: { days, country } }),
  });
  const title = cityTitleOf(countryLabelOf(country));
  return (
    <SectionCard
      title={title}
      actions={
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {CITY_CLOSE_BUTTON}
        </Button>
      }
    >
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
      >
        {(report) => <CityContent report={report} title={title} />}
      </ReportBody>
    </SectionCard>
  );
}
