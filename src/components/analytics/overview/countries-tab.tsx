import { useQuery } from "@tanstack/react-query";
import { Globe, Inbox } from "lucide-react";
import { useRef, useState } from "react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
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
  COL_CITIES,
  COL_COUNTRY,
  COL_DAY,
  COL_PERSON_RENDERS,
  COL_RANK,
  COL_ROBOT_RENDERS,
  COL_SHARE,
  COL_TOTAL,
  COUNTRIES_FILTER_ALL,
  COUNTRIES_FILTER_LABEL,
  COUNTRIES_INTEREST_NOTE,
  COUNTRIES_INTEREST_TITLE,
  COUNTRIES_NOTE,
  COUNTRIES_NOTICES,
  COUNTRIES_NOTICES_MORE,
  COUNTRIES_PEOPLE_NOTE,
  COUNTRIES_PEOPLE_TITLE,
  COUNTRIES_ROBOTS_CAPTION,
  COUNTRIES_ROBOTS_NOTE,
  COUNTRIES_ROBOTS_TITLE,
  COUNTRIES_SERIES_TITLE,
  COUNTRIES_TABLE_TITLE,
  FUNNEL_FIXED_CHIP,
  CITY_VIEW_BUTTON,
  GROUP_LABEL,
  RULES_MIXED,
  cityViewLabelOf,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import {
  COUNTRIES_BARS_PEOPLE_LABEL,
  COUNTRIES_BARS_ROBOTS_LABEL,
  COUNTRIES_EMPTY_BODY,
  COUNTRIES_EMPTY_TITLE,
  COUNTRIES_INTEREST_EMPTY_BODY,
  COUNTRIES_INTEREST_EMPTY_TITLE,
  COUNTRIES_NO_GEO_BODY,
  COUNTRIES_NO_GEO_TITLE,
  COUNTRIES_PEOPLE_EMPTY_BODY,
  COUNTRIES_PEOPLE_EMPTY_TITLE,
  COUNTRIES_ROBOTS_EMPTY_BODY,
  COUNTRIES_ROBOTS_EMPTY_TITLE,
  COUNTRIES_SERIES_EMPTY_BODY,
  COUNTRIES_SERIES_EMPTY_TITLE,
  COUNTRIES_TABLE_TOGGLE,
  INTEREST_BARS_LABEL,
  interestAverageOf,
} from "@/lib/analytics/overview/countries-texts";
import { getBagCountryReport } from "@/lib/analytics/overview/bag-country.functions";
import { ALL_COUNTRIES_VALUE, VisitorGroup } from "@/lib/analytics/overview/country-constants";
import {
  countryCodesOf,
  countryDaySeriesOf,
  countryLabelOf,
  countryRowsOf,
  hasKnownCountryOf,
  interestRowsOf,
  isCountryBucket,
  robotCountriesOf,
  storeBagPer100Of,
  topPeopleCountriesOf,
  type GroupCounts,
  type InterestRow,
  type RankedCountry,
} from "@/lib/analytics/overview/country-derive";
import { GEO_MIN_CELL } from "@/lib/analytics/overview/cells";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import { funnelRowsOf } from "@/lib/analytics/overview/funnel-types";
import { getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import { ReportEmptyCause, type StateCopy } from "@/lib/analytics/overview/states-texts";
import type { TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  geoCellOf,
  decimalOf,
  formatDayOf,
  percentOfBps,
} from "@/components/analytics/overview/format";
import { CollapsibleData } from "./collapsible-data";
import { CountryGlobeCard } from "./country-globe-card";
import { GeoBars } from "./geo-bars";
import { CityDrilldown } from "./city-drilldown";
import { ReportEmpty } from "./report-empty";
import { useTrackingOff } from "./use-tracking-off";
import { NoticeDisclosure, NoticeList } from "./notice-list";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { CountriesSkeleton, InterestBodySkeleton, TileMapBodySkeleton } from "./countries-skeleton";

const BAG_COUNTRY_KEY = "bag-country";
const FILTER_ID = "analytics-country-filter";

const groupColumnsOf = <R extends GroupCounts>(
  first: ReportColumn<R>,
  extra?: ReportColumn<R>,
): readonly ReportColumn<R>[] => [
  first,
  { header: GROUP_LABEL[VisitorGroup.Person], end: true, cell: (row) => geoCellOf(row.person) },
  { header: GROUP_LABEL[VisitorGroup.Robot], end: true, cell: (row) => geoCellOf(row.robot) },
  { header: GROUP_LABEL[VisitorGroup.AiOnRequest], end: true, cell: (row) => geoCellOf(row.ai) },
  { header: COL_TOTAL, end: true, cell: (row) => geoCellOf(row.total) },
  ...(extra ? [extra] : []),
];

type DayCounts = GroupCounts & { day: string };

const SERIES_COLUMNS = groupColumnsOf<DayCounts>({
  header: COL_DAY,
  cell: (row) => formatDayOf(row.day),
});

const INTEREST_COLUMNS: readonly ReportColumn<InterestRow>[] = [
  { header: COL_COUNTRY, cell: (row) => countryLabelOf(row.code) },
  { header: COL_PERSON_RENDERS, end: true, cell: (row) => geoCellOf(row.person) },
  { header: COL_BAG_COUNT, end: true, cell: (row) => geoCellOf(row.bag) },
  { header: COL_BAG_PER_100, end: true, cell: (row) => decimalOf(row.per100) },
];

const CITY_PANEL_ID = "analytics-city-drilldown";
const SERIES_MAX_HEIGHT = "max-h-96";

function RankedTable({
  title,
  note,
  caption,
  rows,
  empty,
  rendersColumn,
  barsLabel,
}: {
  title: string;
  note: string;
  caption: string;
  rows: RankedCountry[];
  empty: StateCopy;
  rendersColumn: string;
  barsLabel: string;
}) {
  const ranked = rows.map((row, index) => ({ ...row, rank: index + 1 }));
  const columns: readonly ReportColumn<(typeof ranked)[number]>[] = [
    { header: COL_COUNTRY, cell: (row) => countryLabelOf(row.code) },
    { header: COL_RANK, cell: (row) => row.rank },
    { header: rendersColumn, end: true, cell: (row) => geoCellOf(row.renders) },
    { header: COL_SHARE, end: true, cell: (row) => percentOfBps(row.shareBps) },
  ];
  return (
    <SectionCard title={title} className="min-w-0">
      <p className="mb-3 text-xs text-muted-foreground">{note}</p>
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
            label={barsLabel}
            empty={empty}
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
    </SectionCard>
  );
}

function SeriesCard({ report }: { report: TrafficReport }) {
  const [country, setCountry] = useState(ALL_COUNTRIES_VALUE);
  const days = countryDaySeriesOf(report.rows, country === ALL_COUNTRIES_VALUE ? null : country);
  return (
    <SectionCard title={COUNTRIES_SERIES_TITLE}>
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
    </SectionCard>
  );
}

function InterestCard({ report, days }: { report: TrafficReport; days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopTraffic, BAG_COUNTRY_KEY, days],
    queryFn: () => getBagCountryReport({ data: { days } }),
  });
  return (
    <SectionCard title={COUNTRIES_INTEREST_TITLE}>
      <p className="mb-3 text-xs text-muted-foreground">{COUNTRIES_INTEREST_NOTE}</p>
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
                label={INTEREST_BARS_LABEL}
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
    </SectionCard>
  );
}

function GlobeSection({
  rows,
  onSelect,
}: {
  rows: ReturnType<typeof countryRowsOf>;
  onSelect: (code: string) => void;
}) {
  const auth = useAuth();
  const enabled = can(auth, Action.Shop.View);
  const query = useQuery({
    queryKey: [QueryKey.ShopFunnel],
    queryFn: () => getShopFunnel(),
    enabled,
  });
  const ready = query.data?.ok === true;
  const paidRows = query.data?.ok ? funnelRowsOf(query.data.report.rows) : [];
  return (
    <CountryGlobeCard
      visitRows={rows}
      paidRows={paidRows}
      paidNote={FUNNEL_FIXED_CHIP}
      paidEnabled={enabled}
      onSelectCountry={onSelect}
      paidStatus={
        ready ? null : (
          <ReportBody
            result={query.data}
            pending={query.isPending}
            failed={query.isError}
            fetching={query.isFetching}
            onRetry={() => void query.refetch()}
            skeleton={<TileMapBodySkeleton />}
          >
            {() => null}
          </ReportBody>
        )
      }
    />
  );
}

function CountriesEmpty() {
  const trackingOff = useTrackingOff();
  if (trackingOff) return <ReportEmpty cause={ReportEmptyCause.TrackingOff} icon={Globe} />;
  return (
    <ReportEmpty icon={Inbox} title={COUNTRIES_EMPTY_TITLE} description={COUNTRIES_EMPTY_BODY} />
  );
}

function CountriesContent({ report, days }: { report: TrafficReport; days: number }) {
  const [cityChoice, setCityChoice] = useState<{ country: string; days: number } | null>(null);
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const cityCountry = cityChoice?.days === days ? cityChoice.country : null;
  const rows = countryRowsOf(report.rows);
  if (rows.length === 0) return <CountriesEmpty />;
  const closeCity = () => {
    setCityChoice(null);
    if (cityCountry !== null) triggers.current.get(cityCountry)?.focus();
  };
  const columns = groupColumnsOf<(typeof rows)[number]>(
    { header: COL_COUNTRY, cell: (row) => countryLabelOf(row.code) },
    {
      header: COL_CITIES,
      cell: (row) =>
        !isCountryBucket(row.code) && row.person >= GEO_MIN_CELL ? (
          <Button
            ref={(node) => {
              if (node) triggers.current.set(row.code, node);
              else triggers.current.delete(row.code);
            }}
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={cityCountry === row.code}
            aria-controls={cityCountry === row.code ? CITY_PANEL_ID : undefined}
            aria-label={cityViewLabelOf(countryLabelOf(row.code))}
            onClick={() =>
              setCityChoice(cityCountry === row.code ? null : { country: row.code, days })
            }
          >
            {CITY_VIEW_BUTTON}
          </Button>
        ) : null,
    },
  );
  const known = hasKnownCountryOf(rows);
  const table = (
    <ReportTable
      caption={`${COUNTRIES_TABLE_TITLE} (${rulesLabelOf(report.rule_versions)})`}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.code}
    />
  );
  return (
    <div className="space-y-4">
      {report.rule_versions.length > 1 ? (
        <p className="text-xs text-muted-foreground">{RULES_MIXED}</p>
      ) : null}
      {known ? null : (
        <AlertBanner variant="info" title={COUNTRIES_NO_GEO_TITLE}>
          {COUNTRIES_NO_GEO_BODY}
        </AlertBanner>
      )}
      <GlobeSection rows={rows} onSelect={(code) => setCityChoice({ country: code, days })} />
      <SectionCard title={COUNTRIES_TABLE_TITLE}>
        {known ? (
          table
        ) : (
          <CollapsibleData title={COUNTRIES_TABLE_TOGGLE} rows={rows.length}>
            {table}
          </CollapsibleData>
        )}
        <NoticeList notices={COUNTRIES_NOTICES} />
        <NoticeDisclosure notices={COUNTRIES_NOTICES_MORE} />
      </SectionCard>
      {cityCountry !== null ? (
        <CityDrilldown id={CITY_PANEL_ID} country={cityCountry} days={days} onClose={closeCity} />
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <RankedTable
          title={COUNTRIES_PEOPLE_TITLE}
          note={COUNTRIES_PEOPLE_NOTE}
          caption={COUNTRIES_PEOPLE_TITLE}
          rows={topPeopleCountriesOf(report.rows)}
          empty={{ title: COUNTRIES_PEOPLE_EMPTY_TITLE, description: COUNTRIES_PEOPLE_EMPTY_BODY }}
          rendersColumn={COL_PERSON_RENDERS}
          barsLabel={COUNTRIES_BARS_PEOPLE_LABEL}
        />
        <RankedTable
          title={COUNTRIES_ROBOTS_TITLE}
          note={COUNTRIES_ROBOTS_NOTE}
          caption={COUNTRIES_ROBOTS_CAPTION}
          rows={robotCountriesOf(report.rows)}
          empty={{ title: COUNTRIES_ROBOTS_EMPTY_TITLE, description: COUNTRIES_ROBOTS_EMPTY_BODY }}
          rendersColumn={COL_ROBOT_RENDERS}
          barsLabel={COUNTRIES_BARS_ROBOTS_LABEL}
        />
      </div>
      <InterestCard report={report} days={days} />
      <SeriesCard report={report} />
    </div>
  );
}

export function CountriesTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{COUNTRIES_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        fetching={query.isFetching}
        onRetry={() => void query.refetch()}
        skeleton={<CountriesSkeleton />}
      >
        {(report) => <CountriesContent report={report} days={days} />}
      </ReportBody>
    </div>
  );
}
