import { AlertCircle, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { PendingStatus, type PendingReply } from "@/components/site/shop/support/support-pending";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";

export function SupportPendingBubble({
  pending,
  onRetry,
  onDiscard,
}: {
  pending: PendingReply;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const texts = useShopTexts().support;
  const [urls, setUrls] = useState<string[]>([]);
  const failed = pending.status === PendingStatus.Failed;

  useEffect(() => {
    const created = pending.files.map((file) => URL.createObjectURL(file));
    setUrls(created);
    return () => {
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [pending.files]);

  return (
    <li className="flex flex-col items-end gap-1">
      <div
        className={cn(
          "flex max-w-[85%] flex-col gap-2 rounded-2xl rounded-br-md bg-terracota/15 px-4 py-2.5 text-tinta sm:max-w-[75%]",
          !failed && "opacity-70",
        )}
      >
        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{pending.body}</p>
        {urls.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {urls.map((url, index) => (
              <li key={url}>
                <img
                  src={url}
                  alt={texts.previewAlt(pending.files[index]?.name ?? texts.attachmentNameless)}
                  className="size-24 rounded-lg border border-borda object-cover sm:size-28"
                />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {failed ? (
        <div className="flex flex-wrap items-center justify-end gap-x-3 px-1 text-xs text-terracota-escura">
          <span className="inline-flex items-center gap-1 font-semibold">
            <AlertCircle className="size-3.5" aria-hidden />
            {texts.notSent}
          </span>
          <button type="button" onClick={onRetry} className={cn(shopLinkClass, "text-xs")}>
            {texts.retry}
          </button>
          <button type="button" onClick={onDiscard} className={cn(shopLinkClass, "text-xs")}>
            {texts.discard}
          </button>
        </div>
      ) : (
        <span className="inline-flex items-center gap-1 px-1 text-xs text-tinta-suave">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          {texts.replySending}
        </span>
      )}
    </li>
  );
}
