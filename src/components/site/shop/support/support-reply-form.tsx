import { Loader2, Send } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { SupportImagePicker } from "@/components/site/shop/support/support-image-picker";
import { useSupportImages } from "@/components/site/shop/support/use-support-images";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopLinkClass,
} from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { Label } from "@/components/shared/ui/label";
import { Textarea } from "@/components/shared/ui/textarea";
import { EMAIL_ADDRESS, mailtoUrl } from "@/lib/shared/contact";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { SupportFormField } from "@/lib/site/shop/support/support-outcome";
import { replySupportTicket } from "@/lib/site/shop/support/support.functions";
import { isSupportReplyValid, supportFailureMessage } from "@/lib/site/shop/support/support-view";
import { SUPPORT_BODY_MAX } from "@/lib/site/support/support-types";

const COUNT_ID = "support-reply-count";
const ERROR_ID = "support-reply-error";

export function SupportReplyForm({
  number,
  subject,
  reopenHint,
  onSent,
}: {
  number: number;
  subject: string;
  reopenHint: boolean;
  onSent: () => void;
}) {
  const texts = useShopTexts().support;
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const images = useSupportImages((reason) => supportFailureMessage(texts, reason));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (running.current) return;
    setError(null);
    if (!isSupportReplyValid(body)) {
      setInvalid(true);
      bodyRef.current?.focus();
      return;
    }
    const form = new FormData();
    form.set(SupportFormField.Number, String(number));
    form.set(SupportFormField.Body, body);
    form.set(SupportFormField.Website, website);
    for (const image of images.images) {
      form.append(SupportFormField.Files, image.file, image.file.name);
    }
    running.current = true;
    setBusy(true);
    try {
      const result = await replySupportTicket({ data: form });
      if (result.ok) {
        setBody("");
        setInvalid(false);
        images.reset();
        onSent();
        return;
      }
      setError(supportFailureMessage(texts, result.reason));
    } catch {
      setError(texts.errors.requestTooLarge);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <form
      method="post"
      noValidate
      onSubmit={submit}
      aria-labelledby="support-reply-heading"
      aria-busy={busy}
      className="flex flex-col gap-4 border-t border-borda pt-6"
    >
      <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <h2 id="support-reply-heading" className="font-display text-2xl text-tinta">
          {texts.replyHeading}
        </h2>
        {reopenHint ? <p className="text-sm text-tinta-suave">{texts.closedReopen}</p> : null}
        <div className="flex flex-col gap-2">
          <Label htmlFor="support-reply-body">{texts.replyLabel}</Label>
          <Textarea
            id="support-reply-body"
            ref={bodyRef}
            name={SupportFormField.Body}
            value={body}
            rows={5}
            required
            readOnly={busy}
            aria-disabled={busy || undefined}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={invalid ? `${COUNT_ID} ${ERROR_ID}` : COUNT_ID}
            className="min-h-32"
            onChange={(event) => {
              setBody(event.target.value);
              setInvalid(false);
            }}
          />
          <p id={COUNT_ID} className="text-sm text-tinta-suave">
            {texts.bodyCount(body.length, SUPPORT_BODY_MAX)}
          </p>
          {invalid ? (
            <p id={ERROR_ID} role="alert" className="text-sm text-terracota-escura">
              {texts.errors.body}
            </p>
          ) : null}
        </div>
        <SupportImagePicker
          images={images.images}
          disabled={busy}
          error={images.error}
          onPick={images.pick}
          onRemove={images.remove}
        />
        <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
          <label>
            {texts.honeypotLabel}
            <input
              type="text"
              name={SupportFormField.Website}
              value={website}
              tabIndex={-1}
              autoComplete="off"
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>
        </div>
        <AccountMessage message={error} kind={AccountMessageKind.Error} />
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <button
            type="submit"
            disabled={busy}
            className={siteButtonClass("md", shopButtonContentClass)}
          >
            {busy ? (
              <Loader2
                className={cn(shopButtonIconClass, "animate-spin motion-reduce:animate-none")}
                aria-hidden
              />
            ) : (
              <Send className={shopButtonIconClass} aria-hidden />
            )}
            {busy ? texts.replySending : texts.replySubmit}
          </button>
          <a href={mailtoUrl(subject)} className={shopLinkClass}>
            {texts.emailFallback} {EMAIL_ADDRESS}
          </a>
        </div>
      </fieldset>
    </form>
  );
}
