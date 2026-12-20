import type { ReactNode } from "react";
import { BlockSkeleton, StatusSkeleton } from "@/components/shared/admin/skeletons";
import { overviewCardLoadingOf } from "@/lib/analytics/overview/overview-texts";
import { ChartSkeleton } from "./chart-skeleton";

const FUNNEL_BAR_ROWS = 3;
const FUNNEL_RATE_ROWS = 3;
const CRAWLER_BAR_ROWS = 4;
const COUNTRY_LINES = 3;
const STACKED_LEGEND_ITEMS = 3;

function BarRow() {
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 py-1">
      <BlockSkeleton className="h-4 w-full" />
      <BlockSkeleton className="h-3 w-full" />
      <BlockSkeleton className="h-4 w-10" />
    </div>
  );
}

function BarRows({ rows }: { rows: number }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, index) => (
        <BarRow key={index} />
      ))}
    </div>
  );
}

function CardStatus({ title, children }: { title: string; children: ReactNode }) {
  return (
    <StatusSkeleton label={overviewCardLoadingOf(title)} className="space-y-3">
      {children}
    </StatusSkeleton>
  );
}

export function OverviewTrafficSkeleton() {
  return <ChartSkeleton standalone />;
}

export function OverviewFunnelSkeleton({ title }: { title: string }) {
  return (
    <CardStatus title={title}>
      <BarRows rows={FUNNEL_BAR_ROWS} />
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {Array.from({ length: FUNNEL_RATE_ROWS }, (_, index) => (
          <div key={index} className="flex justify-between gap-3">
            <BlockSkeleton className="h-5 w-32" />
            <BlockSkeleton className="h-5 w-12" />
          </div>
        ))}
      </div>
    </CardStatus>
  );
}

export function OverviewSourcesSkeleton({ title }: { title: string }) {
  return (
    <CardStatus title={title}>
      <div className="space-y-2">
        <BlockSkeleton className="h-4 w-full" />
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {Array.from({ length: STACKED_LEGEND_ITEMS }, (_, index) => (
            <BlockSkeleton key={index} className="h-4 w-24" />
          ))}
        </div>
        <BlockSkeleton className="h-4 w-3/4" />
      </div>
    </CardStatus>
  );
}

export function OverviewCrawlersSkeleton({ title }: { title: string }) {
  return (
    <CardStatus title={title}>
      <BlockSkeleton className="h-5 w-48 max-w-full" />
      <BarRows rows={CRAWLER_BAR_ROWS} />
    </CardStatus>
  );
}

export function OverviewCountriesSkeleton({ title }: { title: string }) {
  return (
    <CardStatus title={title}>
      <div className="space-y-1">
        {Array.from({ length: COUNTRY_LINES }, (_, index) => (
          <div key={index} className="flex justify-between gap-3">
            <BlockSkeleton className="h-5 w-40 max-w-[60%]" />
            <BlockSkeleton className="h-5 w-10" />
          </div>
        ))}
      </div>
    </CardStatus>
  );
}

export function OverviewItemsSkeleton({ title }: { title: string }) {
  return (
    <CardStatus title={title}>
      <div className="space-y-1">
        <BlockSkeleton className="h-6 w-2/3" />
        <BlockSkeleton className="h-5 w-full" />
      </div>
    </CardStatus>
  );
}

export function OverviewConsentSkeleton({ title }: { title: string }) {
  return (
    <CardStatus title={title}>
      <BlockSkeleton className="h-5 w-4/5" />
    </CardStatus>
  );
}
