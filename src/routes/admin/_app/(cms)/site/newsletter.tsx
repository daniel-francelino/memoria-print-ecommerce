import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  CircleCheck,
  CircleOff,
  Clock,
  Download,
  Inbox,
  List,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { NewsletterAdminText } from "@/components/site/newsletter/newsletter-admin-texts";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";
import { Button } from "@/components/shared/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime } from "@/lib/shared/format";
import { listTableProps } from "@/lib/shared/list-table";
import { QueryKey } from "@/lib/shared/query-keys";
import { buildNewsletterCsvBlob } from "@/lib/site/newsletter/newsletter-admin-download";
import { summarizeNewsletterCounts } from "@/lib/site/newsletter/newsletter-admin-counts";
import {
  countNewsletterSubscribers,
  exportNewsletterSubscribers,
  listNewsletterSubscribers,
} from "@/lib/site/newsletter/newsletter-admin.functions";
import {
  NEWSLETTER_ADMIN_LOCALES,
  NEWSLETTER_ADMIN_PAGE_SIZE,
  NEWSLETTER_ADMIN_STATUSES,
  newsletterLocaleLabels,
  newsletterSourceLabel,
  newsletterStatusLabels,
  type NewsletterAdminLocale,
  type NewsletterAdminStatus,
  type NewsletterSubscriberRow,
} from "@/lib/site/newsletter/newsletter-admin-types";

type Search = {
  status?: NewsletterAdminStatus | undefined;
  locale?: NewsletterAdminLocale | undefined;
  page?: number | undefined;
};

type StatusTab = NewsletterAdminStatus | "all";

const ALL_LOCALES = "all";
const ALL_LABEL = NewsletterAdminText.AllLabel;
const TITLE = NewsletterAdminText.Title;

export const Route = createFileRoute("/admin/_app/(cms)/site/newsletter")({
  head: adminHead(TITLE),
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(typeof search["status"] === "string" &&
    (NEWSLETTER_ADMIN_STATUSES as readonly string[]).includes(search["status"])
      ? { status: search["status"] as NewsletterAdminStatus }
      : {}),
    ...(typeof search["locale"] === "string" &&
    (NEWSLETTER_ADMIN_LOCALES as readonly string[]).includes(search["locale"])
      ? { locale: search["locale"] as NewsletterAdminLocale }
      : {}),
    ...(Number.isInteger(Number(search["page"])) && Number(search["page"]) > 1
      ? { page: Number(search["page"]) }
      : {}),
  }),
  beforeLoad: ({ context }) => requireAction(context, Action.Newsletter.View),
  component: NewsletterPage,
});

const statusStyle: Record<NewsletterAdminStatus, { icon: LucideIcon; tone: StatusTone }> = {
  pending: { icon: Clock, tone: "warning" },
  active: { icon: CircleCheck, tone: "success" },
  unsubscribed: { icon: CircleOff, tone: "neutral" },
};

const columns: DataTableColumn<NewsletterSubscriberRow>[] = [
  { id: "email", label: NewsletterAdminText.ColEmail, cell: (item) => item.email },
  {
    id: "status",
    label: NewsletterAdminText.ColStatus,
    cell: (item) => (
      <StatusBadge tone={statusStyle[item.status].tone} icon={statusStyle[item.status].icon}>
        {newsletterStatusLabels[item.status]}
      </StatusBadge>
    ),
  },
  {
    id: "locale",
    label: NewsletterAdminText.ColLocale,
    cell: (item) => newsletterLocaleLabels[item.locale],
  },
  {
    id: "source",
    label: NewsletterAdminText.ColSource,
    cell: (item) => newsletterSourceLabel(item.source),
  },
  {
    id: "createdAt",
    label: NewsletterAdminText.ColCreatedAt,
    cell: (item) => formatDateTime(item.createdAt),
  },
];

function NewsletterPage() {
  const search = Route.useSearch();
  const { auth } = Route.useRouteContext();
  const navigate = useNavigate({ from: Route.fullPath });
  const [exporting, setExporting] = useState(false);
  const page = search.page ?? 1;
  const canExport = can(auth, Action.Newsletter.Export);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [QueryKey.NewsletterAdmin, search.status ?? "all", search.locale ?? "all", page],
    queryFn: () =>
      listNewsletterSubscribers({
        data: {
          ...(search.status ? { status: search.status } : {}),
          ...(search.locale ? { locale: search.locale } : {}),
          page,
          pageSize: NEWSLETTER_ADMIN_PAGE_SIZE,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: [QueryKey.NewsletterAdminCounts],
    queryFn: () => countNewsletterSubscribers(),
  });
  const summary = counts.data?.ok
    ? summarizeNewsletterCounts(counts.data.rows, { status: search.status, locale: search.locale })
    : null;
  const byStatus = summary?.byStatus ?? null;
  const byLocale = summary?.byLocale ?? null;
  const allCount = byStatus ? Object.values(byStatus).reduce((sum, value) => sum + value, 0) : null;

  const withCount = (label: string, count: number | null | undefined) =>
    count === null || count === undefined ? label : `${label} (${count})`;

  const tabs: { value: StatusTab; label: string; icon: LucideIcon }[] = [
    { value: "all", label: withCount(ALL_LABEL, allCount), icon: List },
    ...NEWSLETTER_ADMIN_STATUSES.map((status) => ({
      value: status,
      label: withCount(newsletterStatusLabels[status], byStatus?.[status]),
      icon: statusStyle[status].icon,
    })),
  ];
  const localeOptions = [
    { value: ALL_LOCALES, label: ALL_LABEL },
    ...NEWSLETTER_ADMIN_LOCALES.map((locale) => ({
      value: locale,
      label: withCount(newsletterLocaleLabels[locale], byLocale?.[locale]),
    })),
  ];

  const activeFilters = [
    search.status
      ? `${NewsletterAdminText.FilterStatus}: ${newsletterStatusLabels[search.status]}`
      : null,
    search.locale
      ? `${NewsletterAdminText.FilterLocale}: ${newsletterLocaleLabels[search.locale]}`
      : null,
  ].filter(Boolean);
  const filterSummary = `${NewsletterAdminText.FilterSummaryPrefix}: ${
    activeFilters.length > 0 ? activeFilters.join(" · ") : NewsletterAdminText.FilterSummaryNone
  }`;

  const table = listTableProps({
    query: { data, isLoading, isFetching, refetch },
    list: {
      page,
      setPage: (next) =>
        void navigate({ search: (current) => ({ ...current, page: next > 1 ? next : undefined }) }),
    },
    pageSize: NEWSLETTER_ADMIN_PAGE_SIZE,
  });

  async function download() {
    if (exporting) return;
    setExporting(true);
    const result = await exportNewsletterSubscribers({
      data: {
        ...(search.status ? { status: search.status } : {}),
        ...(search.locale ? { locale: search.locale } : {}),
      },
    }).catch(() => null);
    setExporting(false);
    if (!result?.ok) {
      toast.error(result?.message ?? NewsletterAdminText.ExportFailure);
      return;
    }
    const { url, fileName } = buildNewsletterCsvBlob(result.csv, new Date());
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(NewsletterAdminText.ExportedRows(result.rows));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={TITLE}
        description={NewsletterAdminText.Description}
        breadcrumbs={[
          { label: NewsletterAdminText.SiteCrumb, to: "/admin/site" },
          { label: TITLE },
        ]}
        actions={
          canExport ? (
            <div className="flex flex-col items-start gap-1 sm:items-end">
              <Button
                type="button"
                variant="outline"
                loading={exporting}
                aria-describedby="newsletter-export-filters"
                onClick={() => void download()}
              >
                <Download aria-hidden />
                {NewsletterAdminText.ExportLabel}
              </Button>
              <p id="newsletter-export-filters" className="text-xs text-muted-foreground">
                {filterSummary}
              </p>
            </div>
          ) : null
        }
      />

      <div className="flex flex-col gap-3 pb-2 lg:flex-row lg:items-end lg:justify-between">
        <Tabs
          value={search.status ?? "all"}
          onValueChange={(value) =>
            void navigate({
              search: (current) => ({
                ...current,
                status: value === "all" ? undefined : (value as NewsletterAdminStatus),
                page: undefined,
              }),
              replace: true,
            })
          }
        >
          <TabsList className="h-auto flex-wrap justify-start">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="gap-1.5">
                <tab.icon className="size-3.5" aria-hidden="true" />
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <SelectField
          id="newsletter-locale"
          label={NewsletterAdminText.FilterLocale}
          value={search.locale ?? ALL_LOCALES}
          onValueChange={(value) =>
            void navigate({
              search: (current) => ({
                ...current,
                locale: value === ALL_LOCALES ? undefined : (value as NewsletterAdminLocale),
                page: undefined,
              }),
              replace: true,
            })
          }
          options={localeOptions}
          triggerClassName="lg:w-56"
        />
      </div>

      <DataTable
        {...table}
        caption={TITLE}
        columns={columns}
        rowKey={(item) => `${item.email}-${item.createdAt}`}
        rowLabel={(item) => item.email}
        empty={
          <EmptyState
            icon={Inbox}
            title={NewsletterAdminText.EmptyTitle}
            description={NewsletterAdminText.EmptyDescription}
          />
        }
      />
    </div>
  );
}
