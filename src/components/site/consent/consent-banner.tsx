import { useEffect, useRef, type KeyboardEvent } from "react";
import { LegalLink } from "@/components/site/shop/legal-link";
import { siteFocusRingClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ConsentStatus } from "@/lib/shared/consent/consent-constants";
import { LegalPage } from "@/lib/shared/legal-paths";
import { cn } from "@/lib/shared/utils";

const ESCAPE_KEY = "Escape";

const dockedClass =
  "fixed inset-x-0 bottom-0 z-40 max-h-[40vh] overflow-y-auto border-t shadow-lg motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 motion-safe:duration-200";

const inlineClass = "relative border-b";

const panelClass =
  "border-borda bg-areia-clara px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]";

const choiceClass = `inline-flex min-h-11 w-full items-center justify-center rounded-full border border-tinta bg-areia-clara px-6 py-2 text-sm font-semibold text-tinta transition-colors hover:bg-areia-escura sm:w-auto ${siteFocusRingClass}`;

export function ConsentBanner({
  docked,
  focusHeading,
  onChoose,
  onDismiss,
}: {
  docked: boolean;
  focusHeading: boolean;
  onChoose: (status: ConsentStatus) => void;
  onDismiss: () => void;
}) {
  const texts = useShopTexts().consent;
  const regionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (focusHeading) regionRef.current?.focus();
  }, [focusHeading]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== ESCAPE_KEY) return;
    event.stopPropagation();
    onDismiss();
  };

  return (
    <section
      ref={regionRef}
      role="region"
      aria-label={texts.footerLink}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={cn(panelClass, "focus-visible:outline-none", docked ? dockedClass : inlineClass)}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="text-sm text-tinta-suave">
          {texts.purpose} <LegalLink page={LegalPage.Privacy}>{texts.privacy}</LegalLink>
        </p>
        <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row">
          <button
            type="button"
            className={choiceClass}
            onClick={() => onChoose(ConsentStatus.Denied)}
          >
            {texts.reject}
          </button>
          <button
            type="button"
            className={choiceClass}
            onClick={() => onChoose(ConsentStatus.Granted)}
          >
            {texts.accept}
          </button>
        </div>
      </div>
    </section>
  );
}
