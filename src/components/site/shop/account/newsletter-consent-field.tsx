import { useId } from "react";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  NEWSLETTER_CONSENT_TEXT,
  NEWSLETTER_POLICY_URL,
} from "@/lib/site/newsletter/newsletter-consent";
import { newsletterLocaleOf } from "@/lib/site/newsletter/newsletter-types";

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
    <div className="flex items-start gap-3">
      <Checkbox
        id={id}
        checked={checked}
        aria-disabled={disabled || undefined}
        aria-describedby={describedBy}
        onCheckedChange={(value) => {
          if (!disabled) onCheckedChange(value === true);
        }}
      />
      <Label htmlFor={id} className="text-sm font-normal text-tinta-suave">
        {NEWSLETTER_CONSENT_TEXT[newsletterLocaleOf(language)]}{" "}
        <a href={NEWSLETTER_POLICY_URL} className={shopLinkClass}>
          {texts.policy}
        </a>
      </Label>
    </div>
  );
}
