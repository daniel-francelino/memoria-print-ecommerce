import { Loader2, Paperclip, Send } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { PendingStatus, type PendingReply } from "@/components/site/shop/support/support-pending";
import { SupportComposerStrip } from "@/components/site/shop/support/support-composer-strip";
import { useSupportImages } from "@/components/site/shop/support/use-support-images";
import { shopIconButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { Textarea } from "@/components/shared/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/shared/ui/tooltip";
import { EMAIL_ADDRESS, mailtoUrl } from "@/lib/shared/contact";
import { cn } from "@/lib/shared/utils";
import { SupportFormField } from "@/lib/site/shop/support/support-outcome";
import { replySupportTicket } from "@/lib/site/shop/support/support.functions";
import { isSupportReplyValid, supportFailureMessage } from "@/lib/site/shop/support/support-view";
import {
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_ATTACHMENT_MIMES,
  SUPPORT_BODY_MAX,
} from "@/lib/site/support/support-types";

const ERROR_ID = "support-reply-error";
const COUNT_ID = "support-reply-count";
const COUNT_THRESHOLD = 0.9;
const BODY_MAX_HEIGHT_PX = 160;
const IME_KEY_CODE = 229;
const FINE_POINTER_QUERY = "(pointer: fine)";
const DESKTOP_KEYBOARD_QUERY = "(hover: hover) and (pointer: fine)";

export function SupportReplyForm({
  number,
  subject,
  messageCount,
  retrySignal,
  onPending,
  onSent,
}: {
  number: number;
  subject: string;
  messageCount: number;
  retrySignal: number;
  onPending: (pending: PendingReply | null) => void;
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
  const fileRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const images = useSupportImages((reason) => supportFailureMessage(texts, reason));
  const [desktopKeys, setDesktopKeys] = useState(false);
  const retryRef = useRef(retrySignal);
  const full = images.images.length >= SUPPORT_ATTACHMENT_MAX_COUNT;

  useEffect(() => {
    if (window.matchMedia(FINE_POINTER_QUERY).matches)
      bodyRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const query = window.matchMedia(DESKTOP_KEYBOARD_QUERY);
    const update = () => setDesktopKeys(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const element = bodyRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, BODY_MAX_HEIGHT_PX)}px`;
  }, [body]);

  const pendingOf = (snapshot: { body: string; files: File[] }) => ({
    body: snapshot.body,
    files: snapshot.files,
    baseCount: messageCount,
  });

  const send = async () => {
    if (running.current) return;
    setError(null);
    if (!isSupportReplyValid(body)) {
      setInvalid(true);
      bodyRef.current?.focus();
      return;
    }
    const snapshot = { body, website, files: images.images.map((image) => image.file) };
    const form = new FormData();
    form.set(SupportFormField.Number, String(number));
    form.set(SupportFormField.Body, snapshot.body);
    form.set(SupportFormField.Website, snapshot.website);
    for (const file of snapshot.files) form.append(SupportFormField.Files, file, file.name);
    running.current = true;
    setBusy(true);
    onPending({
      body: snapshot.body,
      files: snapshot.files,
      status: PendingStatus.Sending,
      baseCount: messageCount,
    });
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
      onPending({ ...pendingOf(snapshot), status: PendingStatus.Failed });
    } catch {
      setError(texts.errors.requestTooLarge);
      onPending({ ...pendingOf(snapshot), status: PendingStatus.Failed });
    } finally {
      running.current = false;
      setBusy(false);
      bodyRef.current?.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    if (retryRef.current === retrySignal) return;
    retryRef.current = retrySignal;
    void send();
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === IME_KEY_CODE) return;
    const modified = event.ctrlKey || event.metaKey;
    const plainEnter = desktopKeys && !event.shiftKey && !event.altKey && !modified;
    if (!modified && !plainEnter) return;
    event.preventDefault();
    void send();
  };

  const nearLimit = body.length > SUPPORT_BODY_MAX * COUNT_THRESHOLD;
  const describedBy = [invalid ? ERROR_ID : null, nearLimit ? COUNT_ID : null]
    .filter(Boolean)
    .join(" ");

  return (
    <form
      method="post"
      noValidate
      onSubmit={submit}
      aria-busy={busy}
      className="flex shrink-0 flex-col gap-2 border-t border-borda bg-areia-clara px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5"
    >
      <SupportComposerStrip images={images.images} disabled={busy} onRemove={images.remove} />
      {images.error ? (
        <p role="alert" className="text-sm text-terracota-escura">
          {images.error}
        </p>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        multiple
        accept={SUPPORT_ATTACHMENT_MIMES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          images.pick(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <span id={hintId} className="sr-only">
        {texts.attachmentsHint}
      </span>
      <div className="flex items-end gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              disabled={busy || full}
              aria-label={texts.attachLabel}
              aria-describedby={hintId}
              onClick={() => fileRef.current?.click()}
              className={cn(shopIconButtonClass, "disabled:cursor-not-allowed disabled:opacity-60")}
            >
              <Paperclip className="size-5" aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent>{texts.attachmentsHint}</TooltipContent>
        </Tooltip>
        <Textarea
          ref={bodyRef}
          name={SupportFormField.Body}
          value={body}
          rows={1}
          required
          readOnly={busy}
          placeholder={texts.typeMessage}
          aria-label={texts.replyLabel}
          aria-disabled={busy || undefined}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy || undefined}
          className="min-h-11 resize-none rounded-2xl border-borda bg-areia px-4 py-2.5 text-tinta pointer-coarse:min-h-11"
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setBody(event.target.value);
            setInvalid(false);
          }}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="submit"
              disabled={busy || body.length === 0}
              aria-label={texts.sendLabel}
              className={cn(
                shopIconButtonClass,
                "border-terracota-escura bg-terracota-escura text-areia-clara hover:text-areia-clara disabled:cursor-not-allowed disabled:opacity-60",
              )}
            >
              {busy ? (
                <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <Send className="size-5" aria-hidden />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {desktopKeys ? texts.sendTooltipEnter : texts.sendTooltip}
          </TooltipContent>
        </Tooltip>
      </div>
      {nearLimit ? (
        <p id={COUNT_ID} role="status" className="text-xs text-tinta-suave">
          {texts.bodyCount(body.length, SUPPORT_BODY_MAX)}
        </p>
      ) : null}
      {invalid ? (
        <p id={ERROR_ID} role="alert" className="text-sm text-terracota-escura">
          {texts.errors.body}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-terracota-escura">
          {error}
        </p>
      ) : null}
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
      <a
        href={mailtoUrl(subject)}
        className="text-xs text-tinta-suave underline underline-offset-4"
      >
        {texts.emailFallback} {EMAIL_ADDRESS}
      </a>
    </form>
  );
}
