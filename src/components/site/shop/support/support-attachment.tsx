import { RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { shopIconButtonClass, shopSkeletonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { getSupportAttachmentUrl } from "@/lib/site/shop/support/support.functions";
import { isSafeSupportUrl } from "@/lib/site/shop/support/support-view";
import type { SupportAttachmentView } from "@/lib/site/support/support-types";

const LoadState = {
  Loading: "loading",
  Ready: "ready",
  Failed: "failed",
} as const;
type LoadState = (typeof LoadState)[keyof typeof LoadState];

const THUMB_CLASS = "size-24 shrink-0 sm:size-28";

export function SupportAttachment({
  number,
  attachment,
}: {
  number: number;
  attachment: SupportAttachmentView;
}) {
  const texts = useShopTexts().support;
  const [state, setState] = useState<LoadState>(LoadState.Loading);
  const [url, setUrl] = useState<string | null>(null);
  const running = useRef(false);
  const name = attachment.name ?? texts.attachmentNameless;
  const attachmentId = attachment.id;

  const load = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState(LoadState.Loading);
    try {
      const result = await getSupportAttachmentUrl({ data: { number, attachmentId } });
      if (result.ok && isSafeSupportUrl(result.url)) {
        setUrl(result.url);
        setState(LoadState.Ready);
      } else {
        setState(LoadState.Failed);
      }
    } catch {
      setState(LoadState.Failed);
    } finally {
      running.current = false;
    }
  }, [number, attachmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state === LoadState.Ready && url) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={texts.attachmentOpen(name)}
        className={cn(
          THUMB_CLASS,
          "block overflow-hidden rounded-lg border border-borda focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <img
          src={url}
          alt={texts.attachmentAlt(name)}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => {
            setUrl(null);
            setState(LoadState.Failed);
          }}
        />
      </a>
    );
  }

  if (state === LoadState.Failed) {
    return (
      <div
        className={cn(THUMB_CLASS, "flex items-center justify-center rounded-lg bg-areia-clara")}
      >
        <button
          type="button"
          aria-label={texts.attachmentError}
          title={texts.attachmentError}
          onClick={() => void load()}
          className={shopIconButtonClass}
        >
          <RotateCw className="size-4" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label={texts.attachmentLoading}
      className={cn(THUMB_CLASS, shopSkeletonClass, "rounded-lg")}
    />
  );
}
