import { useQuery } from "@tanstack/react-query";
import { ImageOff } from "lucide-react";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { QueryKey } from "@/lib/shared/query-keys";
import { isSafeSupportUrl } from "@/lib/site/shop/support/support-view";
import { getSupportAttachmentFile } from "@/lib/site/support/support-admin.functions";
import { SUPPORT_ATTACHMENT_URL_SECONDS } from "@/lib/site/support/support-types";
import { SupportText } from "./support-texts";

const MS_PER_SECOND = 1000;
const URL_SAFETY_SECONDS = 60;
const STALE_MS = (SUPPORT_ATTACHMENT_URL_SECONDS - URL_SAFETY_SECONDS) * MS_PER_SECOND;
const ATTACHMENT_QUERY_KEY = "support-admin-attachment";

export function SupportAttachment({
  attachmentId,
  name,
}: {
  attachmentId: string;
  name: string | null;
}) {
  const query = useQuery({
    queryKey: [QueryKey.SupportAdminTicket, ATTACHMENT_QUERY_KEY, attachmentId],
    queryFn: () => getSupportAttachmentFile({ data: { attachmentId } }),
    staleTime: STALE_MS,
    gcTime: 0,
  });

  if (query.isLoading) return <Skeleton className="size-28 rounded-lg" />;
  if (!query.data?.ok || !isSafeSupportUrl(query.data.file.url)) {
    return (
      <span className="flex size-28 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border p-2 text-center text-xs text-muted-foreground">
        <ImageOff className="size-5" aria-hidden="true" />
        {SupportText.AttachmentFailure}
      </span>
    );
  }
  const label = name ?? SupportText.AttachmentOpen;
  return (
    <a
      href={query.data.file.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block size-28 overflow-hidden rounded-lg border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`${SupportText.AttachmentOpen}: ${label}`}
    >
      <img
        src={query.data.file.url}
        alt={label}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="size-full object-cover"
      />
    </a>
  );
}
