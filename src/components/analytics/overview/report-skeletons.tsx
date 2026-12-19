import type { ReactNode } from "react";
import {
  BlockSkeleton,
  CardSkeleton,
  KpiRowSkeleton,
  StatusSkeleton,
  TableSkeleton,
  TextLinesSkeleton,
} from "@/components/shared/admin/skeletons";
import { REPORT_LOADING } from "@/lib/analytics/overview/analytics-texts";

function Screen({ children }: { children: ReactNode }) {
  return <StatusSkeleton label={REPORT_LOADING}>{children}</StatusSkeleton>;
}

function TableCard({ rows, columns }: { rows: number; columns: number }) {
  return (
    <CardSkeleton>
      <TableSkeleton rows={rows} columns={columns} />
    </CardSkeleton>
  );
}

export function TableBlockSkeleton({ rows = 4, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <StatusSkeleton label={REPORT_LOADING}>
      <TableSkeleton rows={rows} columns={columns} />
    </StatusSkeleton>
  );
}

export function TrafficSkeleton() {
  return (
    <Screen>
      <CardSkeleton>
        <KpiRowSkeleton items={4} />
      </CardSkeleton>
      <TableCard rows={6} columns={5} />
      <TableCard rows={4} columns={5} />
    </Screen>
  );
}

export function CountriesSkeleton() {
  return (
    <Screen>
      <CardSkeleton>
        <BlockSkeleton className="mx-auto aspect-square w-full max-w-md rounded-full" />
      </CardSkeleton>
      <TableCard rows={6} columns={7} />
      <div className="grid gap-4 lg:grid-cols-2">
        <TableCard rows={5} columns={4} />
        <TableCard rows={5} columns={4} />
      </div>
      <TableCard rows={5} columns={4} />
      <TableCard rows={6} columns={5} />
    </Screen>
  );
}

export function SourcesSkeleton() {
  return (
    <Screen>
      <TableCard rows={4} columns={3} />
      <div className="grid gap-4 lg:grid-cols-2">
        <TableCard rows={5} columns={3} />
        <TableCard rows={5} columns={3} />
      </div>
    </Screen>
  );
}

export function FunnelSkeleton() {
  return (
    <Screen>
      <CardSkeleton>
        <TextLinesSkeleton lines={2} />
        <KpiRowSkeleton items={4} />
        <TableSkeleton rows={3} columns={7} />
      </CardSkeleton>
    </Screen>
  );
}

export function ItemsSkeleton() {
  return (
    <Screen>
      <div className="grid gap-4 lg:grid-cols-2">
        <CardSkeleton>
          <TextLinesSkeleton lines={4} />
        </CardSkeleton>
        <CardSkeleton>
          <TextLinesSkeleton lines={4} />
        </CardSkeleton>
      </div>
      <TableCard rows={5} columns={9} />
      <TableCard rows={3} columns={3} />
    </Screen>
  );
}

export function CrawlersSkeleton() {
  return (
    <Screen>
      <CardSkeleton>
        <KpiRowSkeleton items={2} />
        <TableSkeleton rows={4} columns={5} />
      </CardSkeleton>
      <TableCard rows={4} columns={6} />
    </Screen>
  );
}

export function ClientEventsSkeleton() {
  return (
    <Screen>
      <TableCard rows={6} columns={5} />
      <TableCard rows={5} columns={4} />
      <TableCard rows={3} columns={2} />
    </Screen>
  );
}
