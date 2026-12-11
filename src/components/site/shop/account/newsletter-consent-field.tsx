import { useId } from "react";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { LegalLink } from "@/components/site/shop/legal-link";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { LegalPage } from "@/lib/shared/legal-paths";
import { NEWSLETTER_CONSENT_TEXT } from "@/lib/site/newsletter/newsletter-consent";
import { newsletterLocaleOf } from "@/lib/site/newsletter/newsletter-types";

const CONSENT_HIT_AREA = "after:absolute after:-inset-3 after:content-['']";

export function NewsletterConsentField({
  checked,
  onCheckedChange,
  disabled,
  describedBy,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  describedBy?: string | undefined;
}) {
  const texts = useShopTexts().newsletterAccount;
  const language = useShopLanguage();
  const id = useId();
  return (
    <div className="relative flex items-center gap-3">
      <Checkbox
        id={id}
        checked={checked}
        className={CONSENT_HIT_AREA}
        aria-disabled={disabled || undefined}
        aria-describedby={describedBy}
        onCheckedChange={(value) => {
          if (!disabled) onCheckedChange(value === true);
        }}
      />
      <Label
        htmlFor={id}
        className="flex min-h-11 items-center text-sm font-normal text-tinta-suave"
      >
        <span>
          {NEWSLETTER_CONSENT_TEXT[newsletterLocaleOf(language)]}{" "}
          <LegalLink page={LegalPage.Privacy} newTab>
            {texts.policy}
            <span className="sr-only"> {texts.opensNewTab}</span>
          </LegalLink>
        </span>
      </Label>
    </div>
  );
}
