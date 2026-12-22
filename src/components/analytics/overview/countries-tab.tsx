import { useQuery } from "@tanstack/react-query";
import { Globe, Inbox, MapPin } from "lucide-react";
import { useRef, useState } from "react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import {
  COL_CITIES,
  COL_COUNTRY,
  COUNTRIES_TABLE_TITLE,
  FUNNEL_FIXED_CHIP,
  RULES_MIXED,
  cityViewLabelOf,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import {
  COUNTRIES_EMPTY_BODY,
  COUNTRIES_EMPTY_TITLE,
  COUNTRIES_NO_GEO_LINK,
  COUNTRIES_STRIP_TITLE,
  countriesNoGeoBodyOf,
  countriesTableSubtitleOf,
} from "@/lib/analytics/overview/countries-texts";
import {
  countryLabelOf,
  countryRowsOf,
  hasKnownCountryOf,
  isCountryBucket,
} from "@/lib/analytics/overview/country-derive";
import { GEO_MIN_CELL } from "@/lib/analytics/overview/cells";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import { funnelRowsOf } from "@/lib/analytics/overview/funnel-types";
import { getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import type { TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import { decimalOf } from "@/components/analytics/overview/format";
import { CardHeading, NoticeStrip, STRIP_LINK_CLASS, StripTone } from "./overview-parts";
import { CountryName } from "./country-name";
import { CountryGlobeCard } from "./country-globe-card";
import { CityDrilldown } from "./city-drilldown";
import { ReportEmpty } from "./report-empty";
import { useTrackingOff } from "./use-tracking-off";
import { ReportBody } from "./report-body";
import { ReportTable } from "./report-table";
import { CountriesSkeleton, TileMapBodySkeleton } from "./countries-skeleton";
import { groupColumnsOf } from "./countries-columns";
import { NoticesCard, RankingsCard, SeriesCard } from "./countries-panels";

const CITY_PANEL_ID = "analytics-city-drilldown";
function GlobeSection({
  rows,
  onSelect,
  onVerify,
}: {
  rows: ReturnType<typeof countryRowsOf>;
  onSelect: (code: string) => void;
  onVerify: () => void;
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
      onVerify={onVerify}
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

const NOTICES_ANCHOR_ID = "countries-notices";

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
    { header: COL_COUNTRY, cell: (row) => <CountryName code={row.code} /> },
    {
      header: COL_CITIES,
      cell: (row) =>
        !isCountryBucket(row.code) && row.person >= GEO_MIN_CELL ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                ref={(node) => {
                  if (node) triggers.current.set(row.code, node);
                  else triggers.current.delete(row.code);
                }}
                type="button"
                variant="outline"
                size="icon"
                aria-expanded={cityCountry === row.code}
                aria-controls={cityCountry === row.code ? CITY_PANEL_ID : undefined}
                aria-label={cityViewLabelOf(countryLabelOf(row.code))}
                onClick={() =>
                  setCityChoice(cityCountry === row.code ? null : { country: row.code, days })
                }
              >
                <MapPin aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{cityViewLabelOf(countryLabelOf(row.code))}</TooltipContent>
          </Tooltip>
        ) : null,
    },
  );
  const known = hasKnownCountryOf(rows);
  const totalRenders = rows.reduce((sum, row) => sum + row.total, 0);
  const openNotices = () => {
    const target = document.getElementById(NOTICES_ANCHOR_ID);
    target?.scrollIntoView({ block: "center" });
    target?.querySelector("button")?.click();
  };
  return (
    <div className="space-y-4">
      {report.rule_versions.length > 1 ? (
        <p className="text-xs text-muted-foreground">{RULES_MIXED}</p>
      ) : null}
      {known ? null : (
        <NoticeStrip
          tone={StripTone.Info}
          action={
            <button type="button" className={STRIP_LINK_CLASS} onClick={openNotices}>
              {COUNTRIES_NO_GEO_LINK}
            </button>
          }
        >
          <strong className="font-semibold">{COUNTRIES_STRIP_TITLE}</strong>{" "}
          {countriesNoGeoBodyOf(decimalOf(totalRenders))}
        </NoticeStrip>
      )}
      <div className="flex flex-wrap items-start gap-4">
        <SectionCard padding="lg" className="min-w-0 flex-[1_1_520px]">
          <CardHeading
            icon={Globe}
            title={COUNTRIES_TABLE_TITLE}
            description={countriesTableSubtitleOf(rulesLabelOf(report.rule_versions))}
          />
          <TooltipProvider delayDuration={150}>
            <div className="mt-4">
              <ReportTable
                caption={`${COUNTRIES_TABLE_TITLE} (${rulesLabelOf(report.rule_versions)})`}
                columns={columns}
                rows={rows}
                rowKey={(row) => row.code}
              />
            </div>
          </TooltipProvider>
        </SectionCard>
        <GlobeSection
          rows={rows}
          onSelect={(code) => setCityChoice({ country: code, days })}
          onVerify={openNotices}
        />
      </div>
      {cityCountry !== null ? (
        <CityDrilldown id={CITY_PANEL_ID} country={cityCountry} days={days} onClose={closeCity} />
      ) : null}
      <RankingsCard report={report} days={days} />
      <SeriesCard report={report} />
      <div id={NOTICES_ANCHOR_ID} className="scroll-mt-4">
        <NoticesCard />
      </div>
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
