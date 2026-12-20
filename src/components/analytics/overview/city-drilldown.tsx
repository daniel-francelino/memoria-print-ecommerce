import { useQuery } from "@tanstack/react-query";
import { EyeOff, MapPin } from "lucide-react";
import { useEffect, useRef } from "react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  CITY_CLOSE_BUTTON,
  CITY_ESTIMATE_NOTICE,
  CITY_NOTICES,
  CITY_NOTICES_MORE,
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
import {
  CITY_BARS_LABEL,
  CITY_NONE_PERIOD_BODY,
  CITY_NONE_PERIOD_TITLE,
  CITY_NONE_YET_BODY,
  CITY_NONE_YET_TITLE,
  CITY_OFF_BODY,
  CITY_OFF_TITLE,
  CITY_PENDING_NOTE,
  CITY_TABLE_ONLY_BODY,
  CITY_TABLE_ONLY_TITLE,
  CITY_TABLE_TOGGLE,
} from "@/lib/analytics/overview/countries-texts";
import { countryLabelOf } from "@/lib/analytics/overview/country-derive";
import type { CityReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { CollapsibleData } from "./collapsible-data";
import { GeoBars } from "./geo-bars";
import { ReportEmpty } from "./report-empty";
import { NoticeDisclosure, NoticeList } from "./notice-list";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { CityBodySkeleton } from "./countries-skeleton";

const CELL_TEXT = {
  [CityCellKind.Small]: SMALL_CELL_TEXT,
  [CityCellKind.Hidden]: NO_VALUE,
} as const;

const textOf = (cell: CityCell) =>
  cell.kind === CityCellKind.Value ? String(cell.value) : CELL_TEXT[cell.kind];

const CITY_COLUMNS: readonly ReportColumn<CityDisplayRow>[] = [
  { header: COL_CITY, cell: (row) => row.label },
  { header: COL_PERSON_GROUP, end: true, cell: (row) => textOf(row.person) },
  { header: COL_ROBOT_AI_GROUP, end: true, cell: (row) => textOf(row.bots) },
  { header: COL_TOTAL, end: true, cell: (row) => textOf(row.total) },
];

function CityContent({ report, title }: { report: CityReport; title: string }) {
  if (!report.enabled) {
    return (
      <ReportEmpty
        variant="compact"
        icon={EyeOff}
        title={CITY_OFF_TITLE}
        description={CITY_OFF_BODY}
      />
    );
  }
  const view = cityViewOf(report.rows);
  const empty = view.rows.length === 0 && view.other === null;
  const tableRows = view.other ? [...view.rows, view.other] : view.rows;
  const barItems = tableRows.flatMap((row) =>
    row.person.kind === CityCellKind.Value
      ? [{ key: row.key, label: row.label, value: row.person.value, text: textOf(row.person) }]
      : [],
  );
  const noneCopy =
    report.cities_since === null
      ? { title: CITY_NONE_YET_TITLE, description: CITY_NONE_YET_BODY }
      : { title: CITY_NONE_PERIOD_TITLE, description: CITY_NONE_PERIOD_BODY };
  const hasMasked = tableRows.some((row) => row.person.kind !== CityCellKind.Value);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{citySinceOf(report.cities_since)}</p>
      <p className="text-xs text-muted-foreground">{CITY_ESTIMATE_NOTICE}</p>
      {empty ? (
        <ReportEmpty
          variant="compact"
          icon={MapPin}
          title={noneCopy.title}
          description={noneCopy.description}
        />
      ) : (
        <div className="space-y-2">
          <GeoBars
            label={CITY_BARS_LABEL}
            empty={{ title: CITY_TABLE_ONLY_TITLE, description: CITY_TABLE_ONLY_BODY }}
            items={barItems}
          />
          {hasMasked ? <p className="text-xs text-muted-foreground">{CITY_PENDING_NOTE}</p> : null}
          <CollapsibleData title={CITY_TABLE_TOGGLE} rows={tableRows.length}>
            <ReportTable
              caption={`${title} (${rulesLabelOf(report.rule_versions)})`}
              columns={CITY_COLUMNS}
              rows={tableRows}
              rowKey={(row) => row.key}
            />
          </CollapsibleData>
        </div>
      )}
      <NoticeList notices={CITY_NOTICES} />
      <NoticeDisclosure notices={CITY_NOTICES_MORE} />
    </div>
  );
}

export function CityDrilldown({
  id,
  country,
  days,
  onClose,
}: {
  id: string;
  country: string;
  days: number;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: [QueryKey.ShopCities, days, country],
    queryFn: () => getCityReport({ data: { days, country } }),
  });
  const title = cityTitleOf(countryLabelOf(country));
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [country]);
  return (
    <SectionCard
      id={id}
      ref={ref}
      tabIndex={-1}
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
        fetching={query.isFetching}
        onRetry={() => void query.refetch()}
        skeleton={<CityBodySkeleton />}
      >
        {(report) => <CityContent report={report} title={title} />}
      </ReportBody>
    </SectionCard>
  );
}
