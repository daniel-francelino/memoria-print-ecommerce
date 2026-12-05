import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Inbox, List } from "lucide-react";
import { useEffect, useState } from "react";
import { SupportCategoryBadge, SupportStatusBadge } from "@/components/site/support/support-badges";
import { supportStatusStyle } from "@/components/site/support/support-status-style";
import { SupportText } from "@/components/site/support/support-texts";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { Button } from "@/components/shared/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime } from "@/lib/shared/format";
import { listTableProps } from "@/lib/shared/list-table";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  countSupportTickets,
  listSupportTickets,
} from "@/lib/site/support/support-admin.functions";
import {
  parseSupportInboxSearch,
  type SupportInboxSearch,
} from "@/lib/site/support/support-admin-search";
import {
  SUPPORT_ADMIN_PAGE_SIZE,
  SupportAdminAssigned,
  SupportAdminOrder,
  supportAdminAssignedLabels,
  supportAdminOrderLabels,
  type SupportAdminRow,
} from "@/lib/site/support/support-admin-types";
import {
  SupportCategory,
  SupportStatus,
  supportCategoryLabels,
  supportStatusLabels,
} from "@/lib/site/support/support-types";

const ALL = "all";

export const Route = createFileRoute("/admin/_app/(cms)/site/support/")({
  head: adminHead(SupportText.Title),
  validateSearch: parseSupportInboxSearch,
  beforeLoad: ({ context }) => requireAction(context, Action.Support.View),
  component: SupportInboxPage,
});

const columns: DataTableColumn<SupportAdminRow>[] = [
  {
    id: "number",
    label: SupportText.ColNumber,
    cell: (item) => (
      <Link
        to="/admin/site/support/$number"
        params={{ number: String(item.number) }}
        className="text-azul underline-offset-4 hover:underline"
      >
        #{item.number}
      </Link>
    ),
  },
  {
    id: "category",
    label: SupportText.ColCategory,
    cell: (item) => <SupportCategoryBadge category={item.category} kind={item.requestKind} />,
  },
  {
    id: "subject",
    label: SupportText.ColSubject,
    className: "max-w-xs",
    cell: (item) => (
      <Link
        to="/admin/site/support/$number"
        params={{ number: String(item.number) }}
        className="line-clamp-2 break-words text-azul underline-offset-4 hover:underline"
      >
        {item.subject}
      </Link>
    ),
  },
  {
    id: "status",
    label: SupportText.ColStatus,
    cell: (item) => <SupportStatusBadge status={item.status} />,
  },
  {
    id: "assignee",
    label: SupportText.ColAssignee,
    cell: (item) =>
      item.assignedToMe ? SupportText.AssignedToMe : (item.assigneeName ?? SupportText.NoAssignee),
  },
  {
    id: "activity",
    label: SupportText.ColActivity,
    cell: (item) => formatDateTime(item.updatedAt),
  },
];

function SupportInboxPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const page = search.page ?? 1;
  const [text, setText] = useState(search.q ?? "");
  const debounced = useDebouncedValue(text.trim(), 300);

  const patch = (next: Partial<SupportInboxSearch>) =>
    void navigate({
      search: (current) => ({ ...current, ...next, page: undefined }),
      replace: true,
    });

  useEffect(() => {
    if (debounced !== (search.q ?? "")) patch({ q: debounced || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  useEffect(() => {
    if ((search.q ?? "") !== debounced) setText(search.q ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.q]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      QueryKey.SupportAdminList,
      search.status ?? ALL,
      search.category ?? ALL,
      search.assigned ?? SupportAdminAssigned.Any,
      search.order ?? SupportAdminOrder.Priority,
      search.q ?? "",
      page,
    ],
    queryFn: () =>
      listSupportTickets({
        data: {
          ...(search.status ? { status: search.status } : {}),
          ...(search.category ? { category: search.category } : {}),
          assigned: search.assigned ?? SupportAdminAssigned.Any,
          order: search.order ?? SupportAdminOrder.Priority,
          ...(search.q ? { query: search.q } : {}),
          page,
          pageSize: SUPPORT_ADMIN_PAGE_SIZE,
        },
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    gcTime: 0,
  });
  const counts = useQuery({
    queryKey: [QueryKey.SupportAdminCounts],
    queryFn: () => countSupportTickets(),
  });
  const byStatus = counts.data?.ok ? counts.data.counts.byStatus : null;
  const total = counts.data?.ok ? counts.data.counts.total : null;
  const withCount = (label: string, count: number | null | undefined) =>
    count === null || count === undefined ? label : `${label} (${count})`;

  const tabs = [
    { value: ALL, label: withCount(SupportText.AllLabel, total), icon: List },
    ...Object.values(SupportStatus).map((status) => ({
      value: status,
      label: withCount(supportStatusLabels[status], byStatus?.[status]),
      icon: supportStatusStyle[status].icon,
    })),
  ];

  const table = listTableProps({
    query: { data, isLoading, isFetching, refetch },
    list: {
      page,
      setPage: (next) =>
        void navigate({ search: (current) => ({ ...current, page: next > 1 ? next : undefined }) }),
    },
    pageSize: SUPPORT_ADMIN_PAGE_SIZE,
  });

  const hasFilters = Boolean(search.category || search.assigned || search.order || search.q);

  return (
    <div className="space-y-6">
      <PageHeader
        title={SupportText.Title}
        description={SupportText.Description}
        breadcrumbs={[
          { label: SupportText.SiteCrumb, to: "/admin/site" },
          { label: SupportText.Title },
        ]}
      />

      <Tabs
        value={search.status ?? ALL}
        onValueChange={(value) =>
          patch({ status: value === ALL ? undefined : (value as SupportStatus) })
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TextField
          id="support-search"
          label={SupportText.SearchLabel}
          placeholder={SupportText.SearchPlaceholder}
          value={text}
          onValueChange={setText}
          maxLength={100}
        />
        <SelectField
          id="support-category"
          label={SupportText.CategoryFilter}
          value={search.category ?? ALL}
          onValueChange={(value) =>
            patch({ category: value === ALL ? undefined : (value as SupportCategory) })
          }
          options={[
            { value: ALL, label: SupportText.AllLabel },
            ...Object.values(SupportCategory).map((value) => ({
              value,
              label: supportCategoryLabels[value],
            })),
          ]}
        />
        <SelectField
          id="support-assigned"
          label={SupportText.AssignedFilter}
          value={search.assigned ?? SupportAdminAssigned.Any}
          onValueChange={(value) =>
            patch({
              assigned:
                value === SupportAdminAssigned.Any ? undefined : (value as SupportAdminAssigned),
            })
          }
          options={Object.values(SupportAdminAssigned).map((value) => ({
            value,
            label: supportAdminAssignedLabels[value],
          }))}
        />
        <SelectField
          id="support-order"
          label={SupportText.OrderFilter}
          value={search.order ?? SupportAdminOrder.Priority}
          onValueChange={(value) =>
            patch({
              order:
                value === SupportAdminOrder.Priority ? undefined : (value as SupportAdminOrder),
            })
          }
          options={Object.values(SupportAdminOrder).map((value) => ({
            value,
            label: supportAdminOrderLabels[value],
          }))}
        />
      </div>
      {hasFilters ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setText("");
            void navigate({
              search: (current) => ({ status: current.status }),
              replace: true,
            });
          }}
        >
          {SupportText.ClearFilters}
        </Button>
      ) : null}

      <DataTable
        {...table}
        caption={SupportText.Title}
        columns={columns}
        rowKey={(item) => String(item.number)}
        rowLabel={(item) => `#${item.number}`}
        empty={
          <EmptyState
            icon={Inbox}
            title={SupportText.EmptyTitle}
            description={SupportText.EmptyDescription}
          />
        }
      />
    </div>
  );
}
