import { groupColumnsOf } from "./countries-columns";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, CalendarDays, Globe, Info } from "lucide-react";
import { useState } from "react";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import {
  COL_BAG_COUNT,
  COL_BAG_PER_100,
  COL_COUNTRY,
  COL_DAY,
  COL_PERSON_RENDERS,
  COL_RANK,
  COL_ROBOT_RENDERS,
  COL_SHARE,
  ABOUT_TITLE,
  COUNTRIES_FILTER_ALL,
  COUNTRIES_FILTER_LABEL,
  COUNTRIES_INTEREST_NOTE,
  COUNTRIES_INTEREST_TITLE,
  COUNTRIES_NOTICES,
  COUNTRIES_NOTICES_MORE,
  COUNTRIES_VERIFY_NOTICE,
  COUNTRIES_PEOPLE_NOTE,
  COUNTRIES_PEOPLE_TITLE,
  COUNTRIES_ROBOTS_CAPTION,
  COUNTRIES_ROBOTS_NOTE,
  COUNTRIES_ROBOTS_TITLE,
  COUNTRIES_SERIES_TITLE,
} from "@/lib/analytics/overview/analytics-texts";
import {
  COUNTRIES_BARS_PEOPLE_LABEL,
  COUNTRIES_BARS_ROBOTS_LABEL,
  COUNTRIES_INTEREST_EMPTY_BODY,
  COUNTRIES_INTEREST_EMPTY_TITLE,
  COUNTRIES_RANKINGS_TITLE,
  countriesNoticesCountOf,
  countriesRankingsCountOf,
  countriesSeriesCountOf,
  COUNTRIES_PEOPLE_EMPTY_BODY,
  COUNTRIES_PEOPLE_EMPTY_TITLE,
  COUNTRIES_ROBOTS_EMPTY_BODY,
  COUNTRIES_ROBOTS_EMPTY_TITLE,
  COUNTRIES_SERIES_EMPTY_BODY,
  COUNTRIES_SERIES_EMPTY_TITLE,
  INTEREST_BARS_LABEL,
  interestAverageOf,
} from "@/lib/analytics/overview/countries-texts";
import { getBagCountryReport } from "@/lib/analytics/overview/bag-country.functions";
import { ALL_COUNTRIES_VALUE } from "@/lib/analytics/overview/country-constants";
import {
  countryCodesOf,
  countryDaySeriesOf,
  countryLabelOf,
  interestRowsOf,
  robotCountriesOf,
  storeBagPer100Of,
  topPeopleCountriesOf,
  type GroupCounts,
  type InterestRow,
  type RankedCountry,
} from "@/lib/analytics/overview/country-derive";
import { ReportEmptyCause, type StateCopy } from "@/lib/analytics/overview/states-texts";
import type { TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  geoCellOf,
  decimalOf,
  formatDayOf,
  percentOfBps,
} from "@/components/analytics/overview/format";
import { CollapsibleData } from "./collapsible-data";
import { OverviewColor } from "./overview-colors";
import { DataAccordionCard } from "./overview-parts";
import { GeoBars } from "./geo-bars";
import { CountryName } from "./country-name";
import { ReportEmpty } from "./report-empty";
import { NoticeList } from "./notice-list";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { InterestBodySkeleton } from "./countries-skeleton";

const BAG_COUNTRY_KEY = "bag-country";
const FILTER_ID = "analytics-country-filter";

type DayCounts = GroupCounts & { day: string };

const SERIES_COLUMNS = groupColumnsOf<DayCounts>({
  header: COL_DAY,
  cell: (row) => formatDayOf(row.day),
});

const INTEREST_COLUMNS: readonly ReportColumn<InterestRow>[] = [
  { header: COL_COUNTRY, cell: (row) => <CountryName code={row.code} /> },
  { header: COL_PERSON_RENDERS, end: true, cell: (row) => geoCellOf(row.person) },
  { header: COL_BAG_COUNT, end: true, cell: (row) => geoCellOf(row.bag) },
  { header: COL_BAG_PER_100, end: true, cell: (row) => decimalOf(row.per100) },
];

const SERIES_MAX_HEIGHT = "max-h-96";

function PanelHeading({ title, note }: { title: string; note: string }) {
  return (
    <>
      <h3 className="font-display text-lg font-medium text-foreground">{title}</h3>
      <p className="mt-1 mb-3 text-xs text-muted-foreground">{note}</p>
    </>
  );
}

function RankedTable({
  title,
  note,
  caption,
  rows,
  empty,
  rendersColumn,
  barsLabel,
  color,
}: {
  title: string;
  note: string;
  caption: string;
  rows: RankedCountry[];
  empty: StateCopy;
  rendersColumn: string;
  barsLabel: string;
  color: string;
}) {
  const ranked = rows.map((row, index) => ({ ...row, rank: index + 1 }));
  const columns: readonly ReportColumn<(typeof ranked)[number]>[] = [
    { header: COL_COUNTRY, cell: (row) => <CountryName code={row.code} /> },
    { header: COL_RANK, cell: (row) => row.rank },
    { header: rendersColumn, end: true, cell: (row) => geoCellOf(row.renders) },
    { header: COL_SHARE, end: true, cell: (row) => percentOfBps(row.shareBps) },
  ];
  return (
    <section className="min-w-0 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <PanelHeading title={title} note={note} />
      {rows.length === 0 ? (
        <ReportEmpty
          variant="compact"
          icon={Globe}
          title={empty.title}
          description={empty.description}
        />
      ) : (
        <div className="space-y-2">
          <GeoBars
            flags
            label={barsLabel}
            empty={empty}
            color={color}
            items={rows.map((row) => ({
              key: row.code,
              label: countryLabelOf(row.code),
              value: row.renders,
              text: geoCellOf(row.renders),
            }))}
          />
          <CollapsibleData title={caption} rows={rows.length}>
            <ReportTable
              caption={caption}
              columns={columns}
              rows={ranked}
              rowKey={(row) => row.code}
            />
          </CollapsibleData>
        </div>
      )}
    </section>
  );
}

export function SeriesCard({ report }: { report: TrafficReport }) {
  const [country, setCountry] = useState(ALL_COUNTRIES_VALUE);
  const days = countryDaySeriesOf(report.rows, country === ALL_COUNTRIES_VALUE ? null : country);
  const scope = country === ALL_COUNTRIES_VALUE ? COUNTRIES_FILTER_ALL : countryLabelOf(country);
  return (
    <DataAccordionCard
      compact
      icon={CalendarDays}
      title={COUNTRIES_SERIES_TITLE}
      countLabel={countriesSeriesCountOf(scope, days.length)}
    >
      <div className="mb-3 space-y-1.5 sm:max-w-xs">
        <Label htmlFor={FILTER_ID}>{COUNTRIES_FILTER_LABEL}</Label>
        <Select value={country} onValueChange={setCountry}>
          <SelectTrigger id={FILTER_ID}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_COUNTRIES_VALUE}>{COUNTRIES_FILTER_ALL}</SelectItem>
            {countryCodesOf(report.rows).map((code) => (
              <SelectItem key={code} value={code}>
                {countryLabelOf(code)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {days.length === 0 ? (
        country === ALL_COUNTRIES_VALUE ? (
          <ReportEmpty
            variant="compact"
            title={COUNTRIES_SERIES_EMPTY_TITLE}
            description={COUNTRIES_SERIES_EMPTY_BODY}
          />
        ) : (
          <ReportEmpty variant="compact" cause={ReportEmptyCause.Filtered} />
        )
      ) : (
        <ReportTable
          caption={COUNTRIES_SERIES_TITLE}
          columns={SERIES_COLUMNS}
          rows={days}
          rowKey={(row) => row.day}
          maxHeight={SERIES_MAX_HEIGHT}
        />
      )}
    </DataAccordionCard>
  );
}

const useBagCountry = (days: number) =>
  useQuery({
    queryKey: [QueryKey.ShopTraffic, BAG_COUNTRY_KEY, days],
    queryFn: () => getBagCountryReport({ data: { days } }),
  });

function InterestPanel({
  report,
  query,
}: {
  report: TrafficReport;
  query: ReturnType<typeof useBagCountry>;
}) {
  return (
    <section className="min-w-0 border-t border-border pt-4">
      <PanelHeading title={COUNTRIES_INTEREST_TITLE} note={COUNTRIES_INTEREST_NOTE} />
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        fetching={query.isFetching}
        onRetry={() => void query.refetch()}
        skeleton={<InterestBodySkeleton />}
      >
        {(bag) => {
          const rows = interestRowsOf(report.rows, bag.rows);
          if (rows.length === 0) {
            return (
              <ReportEmpty
                variant="compact"
                icon={Globe}
                title={COUNTRIES_INTEREST_EMPTY_TITLE}
                description={COUNTRIES_INTEREST_EMPTY_BODY}
              />
            );
          }
          const average = storeBagPer100Of(report.rows, bag.rows);
          return (
            <div className="space-y-2">
              <GeoBars
                flags
                label={INTEREST_BARS_LABEL}
                color={OverviewColor.Human}
                empty={{
                  title: COUNTRIES_INTEREST_EMPTY_TITLE,
                  description: COUNTRIES_INTEREST_EMPTY_BODY,
                }}
                reference={average}
                referenceLabel={average === null ? "" : interestAverageOf(decimalOf(average))}
                items={rows.map((row) => ({
                  key: row.code,
                  label: countryLabelOf(row.code),
                  value: row.per100,
                  text: decimalOf(row.per100),
                }))}
              />
              {average === null ? null : (
                <p className="text-xs text-muted-foreground">
                  {interestAverageOf(decimalOf(average))}
                </p>
              )}
              <CollapsibleData title={COUNTRIES_INTEREST_TITLE} rows={rows.length}>
                <ReportTable
                  caption={COUNTRIES_INTEREST_TITLE}
                  columns={INTEREST_COLUMNS}
                  rows={rows}
                  rowKey={(row) => row.code}
                />
              </CollapsibleData>
            </div>
          );
        }}
      </ReportBody>
    </section>
  );
}

const RANKING_PANELS = 3;

export function RankingsCard({ report, days }: { report: TrafficReport; days: number }) {
  const bag = useBagCountry(days);
  const people = topPeopleCountriesOf(report.rows);
  const robots = robotCountriesOf(report.rows);
  const interestEmpty =
    bag.data?.ok === true && interestRowsOf(report.rows, bag.data.report.rows).length === 0;
  const empty = [people.length === 0, robots.length === 0, interestEmpty].filter(Boolean).length;
  return (
    <DataAccordionCard
      compact
      icon={BarChart3}
      title={COUNTRIES_RANKINGS_TITLE}
      countLabel={countriesRankingsCountOf(RANKING_PANELS, empty)}
    >
      <div className="space-y-4">
        <RankedTable
          title={COUNTRIES_PEOPLE_TITLE}
          note={COUNTRIES_PEOPLE_NOTE}
          caption={COUNTRIES_PEOPLE_TITLE}
          rows={people}
          empty={{ title: COUNTRIES_PEOPLE_EMPTY_TITLE, description: COUNTRIES_PEOPLE_EMPTY_BODY }}
          rendersColumn={COL_PERSON_RENDERS}
          barsLabel={COUNTRIES_BARS_PEOPLE_LABEL}
          color={OverviewColor.Human}
        />
        <RankedTable
          title={COUNTRIES_ROBOTS_TITLE}
          note={COUNTRIES_ROBOTS_NOTE}
          caption={COUNTRIES_ROBOTS_CAPTION}
          rows={robots}
          empty={{ title: COUNTRIES_ROBOTS_EMPTY_TITLE, description: COUNTRIES_ROBOTS_EMPTY_BODY }}
          rendersColumn={COL_ROBOT_RENDERS}
          barsLabel={COUNTRIES_BARS_ROBOTS_LABEL}
          color={OverviewColor.Bot}
        />
        <InterestPanel report={report} query={bag} />
      </div>
    </DataAccordionCard>
  );
}

const ALL_NOTICES: readonly string[] = [
  ...COUNTRIES_NOTICES,
  ...COUNTRIES_NOTICES_MORE,
  COUNTRIES_VERIFY_NOTICE,
];

export function NoticesCard() {
  return (
    <DataAccordionCard
      compact
      icon={Info}
      title={ABOUT_TITLE}
      countLabel={countriesNoticesCountOf(ALL_NOTICES.length)}
    >
      <NoticeList notices={ALL_NOTICES} />
    </DataAccordionCard>
  );
}
