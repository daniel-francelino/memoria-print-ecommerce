import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import { useState } from "react";
import { InlineNote, NETWORK_ERROR_MESSAGE } from "@/components/erp/catalog/external-supply-parts";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  GROUP_LINK_BUSY_LABEL,
  GROUP_LINK_FAILED_TITLE,
  GROUP_LINK_LABEL,
  GROUP_LINK_LINKED_TITLE,
  GROUP_LINK_NONE_NOTE,
  GROUP_LINK_NOTE,
  GROUP_LINK_NO_PROVIDER_NOTE,
  GROUP_LINK_SKIPPED_TITLE,
  GROUP_LINK_TITLE,
} from "@/lib/erp/catalog/external-supply-view";
import { groupLinkSkipLabels, type GroupLinkSummary } from "@/lib/erp/pod/group-link";
import { groupLinkProductVariants, listPodProviders } from "@/lib/erp/pod/links.functions";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

export function ProductPodGroupLinkCard({ productId }: { productId: string }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const allowed = can(auth, Action.Pod.Link) && can(auth, Action.Pod.View);
  const providers = useQuery({
    queryKey: [QueryKey.PodProviders],
    queryFn: () => listPodProviders(),
    enabled: allowed,
  });
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<GroupLinkSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const provider =
    providers.data?.ok === true ? providers.data.providers.find((item) => item.active) : undefined;

  const run = async () => {
    if (!provider) return;
    setRunning(true);
    setError(null);
    setSummary(null);
    try {
      const result = await groupLinkProductVariants({
        data: { productId, provider: provider.code },
      });
      if (result.ok) setSummary(result.summary);
      else setError(result.message);
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      await queryClient.invalidateQueries({ queryKey: [QueryKey.PodLinks] });
      setRunning(false);
    }
  };

  if (!allowed) return null;

  return (
    <SectionCard title={GROUP_LINK_TITLE} icon={Layers}>
      <InlineNote>{GROUP_LINK_NOTE}</InlineNote>
      {providers.data && !provider ? <InlineNote>{GROUP_LINK_NO_PROVIDER_NOTE}</InlineNote> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!provider || running}
          onClick={() => void run()}
        >
          {running ? GROUP_LINK_BUSY_LABEL : GROUP_LINK_LABEL}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {summary ? (
        <div className="space-y-3 text-sm">
          <ResultList
            title={GROUP_LINK_LINKED_TITLE}
            lines={summary.linked.map((item) => `${item.sku}: ${item.productUid}`)}
          />
          <ResultList
            title={GROUP_LINK_SKIPPED_TITLE}
            lines={summary.skipped.map(
              (item) => `${item.sku}: ${groupLinkSkipLabels[item.reason]}`,
            )}
          />
          <ResultList
            title={GROUP_LINK_FAILED_TITLE}
            lines={summary.failed.map((item) => `${item.sku}: ${item.message}`)}
          />
        </div>
      ) : null}
    </SectionCard>
  );
}

function ResultList({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="space-y-1">
      <p className="font-medium text-foreground">
        {title} ({lines.length})
      </p>
      {lines.length === 0 ? (
        <p className="text-xs text-muted-foreground">{GROUP_LINK_NONE_NOTE}</p>
      ) : (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
          {lines.map((line) => (
            <li key={line} className="break-all">
              {line}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
