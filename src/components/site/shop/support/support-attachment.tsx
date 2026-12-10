import { Image } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/shared/utils";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { getSupportAttachmentUrl } from "@/lib/site/shop/support/support.functions";
import { isSafeSupportUrl } from "@/lib/site/shop/support/support-view";
import type { SupportAttachmentView } from "@/lib/site/support/support-types";

const LoadState = {
  Idle: "idle",
  Loading: "loading",
  Failed: "failed",
} as const;
type LoadState = (typeof LoadState)[keyof typeof LoadState];

export function SupportAttachment({
  number,
  attachment,
}: {
  number: number;
  attachment: SupportAttachmentView;
}) {
  const texts = useShopTexts().support;
  const [state, setState] = useState<LoadState>(LoadState.Idle);
  const [url, setUrl] = useState<string | null>(null);
  const running = useRef(false);
  const name = attachment.name ?? texts.attachmentNameless;

  const load = async () => {
    if (running.current) return;
    running.current = true;
    setState(LoadState.Loading);
    try {
      const result = await getSupportAttachmentUrl({
        data: { number, attachmentId: attachment.id },
      });
      if (result.ok && isSafeSupportUrl(result.url)) {
        setUrl(result.url);
        setState(LoadState.Idle);
      } else {
        setState(LoadState.Failed);
      }
    } catch {
      setState(LoadState.Failed);
    } finally {
      running.current = false;
    }
  };

  if (url) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={texts.attachmentOpen(name)}
        className="block size-28 overflow-hidden rounded-md border border-borda focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={state === LoadState.Loading}
        onClick={() => void load()}
        className={cn(shopSecondaryButtonClass, shopButtonContentClass)}
      >
        <Image className={shopButtonIconClass} aria-hidden />
        {state === LoadState.Loading ? texts.attachmentLoading : texts.attachmentView(name)}
      </button>
      {state === LoadState.Failed ? (
        <p role="alert" className="text-sm text-terracota-escura">
          {texts.attachmentError}
        </p>
      ) : null}
    </div>
  );
}
