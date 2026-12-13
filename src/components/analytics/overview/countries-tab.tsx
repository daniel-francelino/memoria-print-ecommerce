import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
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
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui/table";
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
  COUNTRIES_INTEREST_EMPTY,
  COUNTRIES_INTEREST_NOTE,
  COUNTRIES_INTEREST_TITLE,
  COUNTRIES_NOTE,
  COUNTRIES_NOTICES,
  COUNTRIES_PEOPLE_EMPTY,
  COUNTRIES_PEOPLE_NOTE,
  COUNTRIES_PEOPLE_TITLE,
  COUNTRIES_ROBOTS_CAPTION,
  COUNTRIES_ROBOTS_NOTE,
  COUNTRIES_ROBOTS_TITLE,
  COUNTRIES_SERIES_TITLE,
  COUNTRIES_TABLE_TITLE,
  COUNTRIES_TITLE,
  EMPTY,
  CITY_VIEW_BUTTON,
  GROUP_LABEL,
  RULES_MIXED,
  cityViewLabelOf,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { getBagCountryReport } from "@/lib/analytics/overview/bag-country.functions";
import { ALL_COUNTRIES_VALUE, VisitorGroup } from "@/lib/analytics/overview/country-constants";
import {
  countryCodesOf,
  countryDaySeriesOf,
  countryLabelOf,
  countryRowsOf,
  interestRowsOf,
  isCountryBucket,
  robotCountriesOf,
  topPeopleCountriesOf,
  type GroupCounts,
  type RankedCountry,
} from "@/lib/analytics/overview/country-derive";
import { SMALL_CELL_LIMIT } from "@/lib/analytics/overview/cells";
import { getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import type { TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, percentOfBps } from "@/components/analytics/overview/format";
import { CityDrilldown } from "./city-drilldown";
import { ReportBody } from "./report-body";

const BAG_COUNTRY_KEY = "bag-country";
const FILTER_ID = "analytics-country-filter";

function GroupHeads({ first, extra }: { first: string; extra?: string }) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead scope="col">{first}</TableHead>
        <TableHead scope="col" className="text-right">
          {GROUP_LABEL[VisitorGroup.Person]}
        </TableHead>
        <TableHead scope="col" className="text-right">
          {GROUP_LABEL[VisitorGroup.Robot]}
        </TableHead>
        <TableHead scope="col" className="text-right">
          {GROUP_LABEL[VisitorGroup.AiOnRequest]}
        </TableHead>
        <TableHead scope="col" className="text-right">
          {COL_TOTAL}
        </TableHead>
        {extra ? <TableHead scope="col">{extra}</TableHead> : null}
      </TableRow>
    </TableHeader>
  );
}

function GroupCells({ counts }: { counts: GroupCounts }) {
  return (
    <>
      <TableCell className="text-right">{cellOf(counts.person)}</TableCell>
      <TableCell className="text-right">{cellOf(counts.robot)}</TableCell>
      <TableCell className="text-right">{cellOf(counts.ai)}</TableCell>
      <TableCell className="text-right">{cellOf(counts.total)}</TableCell>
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
}: {
  title: string;
  note: string;
  caption: string;
  rows: RankedCountry[];
  empty: string;
  rendersColumn: string;
}) {
  return (
    <SectionCard title={title}>
      <p className="mb-3 text-xs text-muted-foreground">{note}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{COL_RANK}</TableHead>
              <TableHead scope="col">{COL_COUNTRY}</TableHead>
              <TableHead scope="col" className="text-right">
                {rendersColumn}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {COL_SHARE}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={row.code}>
                <TableCell>{index + 1}</TableCell>
                <TableHead scope="row" className="font-normal text-foreground">
                  {countryLabelOf(row.code)}
                </TableHead>
                <TableCell className="text-right">{cellOf(row.renders)}</TableCell>
                <TableCell className="text-right">{percentOfBps(row.shareBps)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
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
        <p className="text-sm text-muted-foreground">{EMPTY}</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">{COUNTRIES_SERIES_TITLE}</TableCaption>
          <GroupHeads first={COL_DAY} />
          <TableBody>
            {days.map((day) => (
              <TableRow key={day.day}>
                <TableHead scope="row" className="font-normal text-foreground">
                  {day.day}
                </TableHead>
                <GroupCells counts={day} />
              </TableRow>
            ))}
          </TableBody>
        </Table>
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
        onRetry={() => void query.refetch()}
      >
        {(bag) => {
          const rows = interestRowsOf(report.rows, bag.rows);
          if (rows.length === 0) {
            return <p className="text-sm text-muted-foreground">{COUNTRIES_INTEREST_EMPTY}</p>;
          }
          return (
            <Table>
              <TableCaption className="sr-only">{COUNTRIES_INTEREST_TITLE}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{COL_COUNTRY}</TableHead>
                  <TableHead scope="col" className="text-right">
                    {COL_PERSON_RENDERS}
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    {COL_BAG_COUNT}
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    {COL_BAG_PER_100}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.code}>
                    <TableHead scope="row" className="font-normal text-foreground">
                      {countryLabelOf(row.code)}
                    </TableHead>
                    <TableCell className="text-right">{cellOf(row.person)}</TableCell>
                    <TableCell className="text-right">{cellOf(row.bag)}</TableCell>
                    <TableCell className="text-right">{row.per100}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          );
        }}
      </ReportBody>
    </SectionCard>
  );
}

function CountriesContent({ report, days }: { report: TrafficReport; days: number }) {
  const [cityChoice, setCityChoice] = useState<{ country: string; days: number } | null>(null);
  const cityCountry = cityChoice?.days === days ? cityChoice.country : null;
  const rows = countryRowsOf(report.rows);
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <div className="space-y-4">
      {report.rule_versions.length > 1 ? (
        <p className="text-xs text-muted-foreground">{RULES_MIXED}</p>
      ) : null}
      <SectionCard title={COUNTRIES_TABLE_TITLE}>
        <Table>
          <TableCaption className="sr-only">
            {COUNTRIES_TABLE_TITLE} ({rulesLabelOf(report.rule_versions)})
          </TableCaption>
          <GroupHeads first={COL_COUNTRY} extra={COL_CITIES} />
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.code}>
                <TableHead scope="row" className="font-normal text-foreground">
                  {countryLabelOf(row.code)}
                </TableHead>
                <GroupCells counts={row} />
                <TableCell>
                  {!isCountryBucket(row.code) && row.person >= SMALL_CELL_LIMIT ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-expanded={cityCountry === row.code}
                      aria-label={cityViewLabelOf(countryLabelOf(row.code))}
                      onClick={() =>
                        setCityChoice(cityCountry === row.code ? null : { country: row.code, days })
                      }
                    >
                      {CITY_VIEW_BUTTON}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>
      {cityCountry !== null ? (
        <CityDrilldown country={cityCountry} days={days} onClose={() => setCityChoice(null)} />
      ) : null}
      <RankedTable
        title={COUNTRIES_PEOPLE_TITLE}
        note={COUNTRIES_PEOPLE_NOTE}
        caption={COUNTRIES_PEOPLE_TITLE}
        rows={topPeopleCountriesOf(report.rows)}
        empty={COUNTRIES_PEOPLE_EMPTY}
        rendersColumn={COL_PERSON_RENDERS}
      />
      <InterestCard report={report} days={days} />
      <RankedTable
        title={COUNTRIES_ROBOTS_TITLE}
        note={COUNTRIES_ROBOTS_NOTE}
        caption={COUNTRIES_ROBOTS_CAPTION}
        rows={robotCountriesOf(report.rows)}
        empty={EMPTY}
        rendersColumn={COL_ROBOT_RENDERS}
      />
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
      <p className="text-sm text-muted-foreground">
        <strong>{COUNTRIES_TITLE}.</strong> {COUNTRIES_NOTE}
      </p>
      <ul
        role="note"
        className="list-disc space-y-1 rounded-lg border border-border p-3 pl-8 text-xs text-muted-foreground"
      >
        {COUNTRIES_NOTICES.map((notice) => (
          <li key={notice}>{notice}</li>
        ))}
      </ul>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
      >
        {(report) => <CountriesContent report={report} days={days} />}
      </ReportBody>
    </div>
  );
}
