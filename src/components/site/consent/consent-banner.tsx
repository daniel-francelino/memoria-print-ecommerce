import { useEffect, useId, useRef, type KeyboardEvent } from "react";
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
  "border-borda bg-areia-clara px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]";

const choiceClass = `inline-flex min-h-11 w-full items-center justify-center rounded-full border border-tinta bg-areia-clara px-6 py-3 text-sm font-semibold text-tinta transition-colors hover:bg-areia-escura sm:w-auto ${siteFocusRingClass}`;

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
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== ESCAPE_KEY) return;
    event.stopPropagation();
    onDismiss();
  };

  return (
    <section
      role="region"
      aria-labelledby={headingId}
      onKeyDown={onKeyDown}
      className={cn(panelClass, docked ? dockedClass : inlineClass)}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2 text-sm text-tinta-suave">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-base font-semibold text-tinta focus-visible:outline-none"
          >
            {texts.title}
          </h2>
          <p>{texts.purpose}</p>
          <p>
            <LegalLink page={LegalPage.Privacy}>{texts.privacy}</LegalLink>
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:shrink-0 sm:flex-row">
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
