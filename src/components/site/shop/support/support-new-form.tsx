import { Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, LifeBuoy, Loader2, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { AccountCard, AccountCardElement } from "@/components/site/shop/account/account-card";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import {
  SupportImagePicker,
  type PickedImage,
} from "@/components/site/shop/support/support-image-picker";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
  shopLinkClass,
  shopRadioClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Textarea } from "@/components/shared/ui/textarea";
import { EMAIL_ADDRESS, mailtoUrl } from "@/lib/shared/contact";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { pickSupportImages } from "@/lib/site/shop/support/support-client";
import { SupportFailure, SupportFormField } from "@/lib/site/shop/support/support-outcome";
import type { SupportNewSearch } from "@/lib/site/shop/support/support-paths";
import { createSupportTicket } from "@/lib/site/shop/support/support.functions";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";
import {
  SUPPORT_BODY_MAX,
  SupportCategory,
  SupportRequestKind,
  supportBodyField,
  supportOrderNumberField,
  supportSubjectField,
} from "@/lib/site/support/support-types";

const FieldKey = {
  Category: "category",
  Kind: "kind",
  Order: "order",
  Subject: "subject",
  Body: "body",
} as const;
type FieldKey = (typeof FieldKey)[keyof typeof FieldKey];

type Texts = ShopTexts["support"];

const BODY_COUNT_ID = "support-body-count";
const BODY_ERROR_ID = "support-body-error";
const KIND_ERROR_ID = "support-kind-error";
const ORDER_ERROR_ID = `checkout-${SupportFormField.OrderNumber}-error`;

const fieldOfFailure: Partial<Record<SupportFailure, FieldKey>> = {
  [SupportFailure.NotFound]: FieldKey.Order,
  [SupportFailure.Invalid]: FieldKey.Body,
};

const messageOfFailure = (texts: Texts, reason: SupportFailure): string => {
  const byReason: Partial<Record<SupportFailure, string>> = {
    [SupportFailure.NotFound]: texts.errors.orderNotFound,
    [SupportFailure.Invalid]: texts.errors.generic,
    [SupportFailure.Limit]: texts.errors.limit,
    [SupportFailure.RateLimited]: texts.errors.rateLimited,
    [SupportFailure.AttachmentMime]: texts.errors.attachmentMime,
    [SupportFailure.AttachmentSize]: texts.errors.attachmentSize,
    [SupportFailure.AttachmentCount]: texts.errors.attachmentCount,
    [SupportFailure.AttachmentUnavailable]: texts.errors.attachmentUnavailable,
  };
  return byReason[reason] ?? texts.errors.generic;
};

const categoryLabelOf = (texts: Texts): Record<SupportCategory, string> => ({
  [SupportCategory.Order]: texts.categories.order,
  [SupportCategory.DataRequest]: texts.categories.dataRequest,
  [SupportCategory.Other]: texts.categories.other,
});

const kindLabelOf = (texts: Texts): Record<SupportRequestKind, string> => ({
  [SupportRequestKind.Access]: texts.kinds.access,
  [SupportRequestKind.Erasure]: texts.kinds.erasure,
  [SupportRequestKind.Rectification]: texts.kinds.rectification,
  [SupportRequestKind.Other]: texts.kinds.other,
});

const initialCategory = (search: SupportNewSearch): SupportCategory =>
  search.category ?? (search.order ? SupportCategory.Order : SupportCategory.Other);

export function SupportNewForm({ search }: { search: SupportNewSearch }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().support;
  const [category, setCategory] = useState<SupportCategory>(() => initialCategory(search));
  const [kind, setKind] = useState<SupportRequestKind | null>(search.kind ?? null);
  const [order, setOrder] = useState(search.order ?? "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState("");
  const [images, setImages] = useState<PickedImage[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<ReadonlySet<FieldKey>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ number: number | null; subject: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const imagesRef = useRef<PickedImage[]>([]);
  const running = useRef(false);
  const isData = category === SupportCategory.DataRequest;

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(
    () => () => {
      for (const image of imagesRef.current) URL.revokeObjectURL(image.url);
    },
    [],
  );

  const clear = (field: FieldKey) =>
    setInvalid((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });

  const focusField = (field: FieldKey) =>
    formRef.current?.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus();

  const pick = (files: File[]) => {
    const { accepted, rejection } = pickSupportImages(images.length, files);
    setImageError(rejection ? messageOfFailure(texts, rejection) : null);
    if (accepted.length === 0) return;
    setImages((current) => [
      ...current,
      ...accepted.map((file) => ({
        id: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
      })),
    ]);
  };

  const remove = (id: string) => {
    const target = images.find((image) => image.id === id);
    if (target) URL.revokeObjectURL(target.url);
    setImages((current) => current.filter((image) => image.id !== id));
    setImageError(null);
  };

  const changeCategory = (next: SupportCategory) => {
    setCategory(next);
    clear(FieldKey.Category);
    if (next !== SupportCategory.DataRequest) setKind(null);
  };

  const validate = (): Set<FieldKey> => {
    const problems = new Set<FieldKey>();
    if (isData && !kind) problems.add(FieldKey.Kind);
    if (!supportSubjectField.safeParse(subject).success) problems.add(FieldKey.Subject);
    if (!supportBodyField.safeParse(body).success) problems.add(FieldKey.Body);
    if (!supportOrderNumberField.safeParse(order).success) problems.add(FieldKey.Order);
    return problems;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (running.current) return;
    const problems = validate();
    setInvalid(problems);
    setError(null);
    const first = Object.values(FieldKey).find((field) => problems.has(field));
    if (first) {
      focusField(first);
      return;
    }
    const form = new FormData();
    form.set(SupportFormField.Category, category);
    form.set(SupportFormField.RequestKind, kind ?? "");
    form.set(SupportFormField.OrderNumber, order);
    form.set(SupportFormField.Subject, subject);
    form.set(SupportFormField.Body, body);
    form.set(SupportFormField.Website, website);
    for (const image of images) form.append(SupportFormField.Files, image.file, image.file.name);
    running.current = true;
    setBusy(true);
    try {
      const result = await createSupportTicket({ data: form });
      if (result.ok) {
        for (const image of images) URL.revokeObjectURL(image.url);
        setImages([]);
        setSent({ number: result.number, subject: subject.trim() });
        return;
      }
      setError(messageOfFailure(texts, result.reason));
      const field = fieldOfFailure[result.reason];
      if (field) {
        setInvalid(new Set([field]));
        focusField(field);
      }
    } catch {
      setError(texts.errors.requestTooLarge);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AccountShell
        heading={texts.successHeading}
        lead={texts.successBody}
        width={AccountShellWidth.Auth}
        leadClassName="text-base"
      >
        <AccountCard as={AccountCardElement.Div} index={0} className="items-center text-center">
          <div role="status" className="flex w-full flex-col items-center gap-4">
            <span className="flex size-14 items-center justify-center rounded-full bg-areia text-terracota-escura">
              <CheckCircle2 className="size-8" aria-hidden />
            </span>
            <div className="flex w-full flex-col gap-1 rounded-xl border border-borda bg-areia p-3">
              <span className="text-sm text-tinta-suave">{texts.successSubject}</span>
              <span className="break-words font-display text-lg text-tinta [overflow-wrap:anywhere]">
                {sent.subject}
              </span>
            </div>
          </div>
          <div className="flex w-full flex-col gap-3">
            {sent.number !== null ? (
              <Link
                to="/$lang/account/support/$number"
                params={{ lang, number: String(sent.number) }}
                className={siteButtonClass("md", shopButtonContentClass)}
              >
                {texts.successView}
                <ArrowRight className={shopButtonIconClass} aria-hidden />
              </Link>
            ) : null}
            <Link
              to="/$lang/account/support"
              params={{ lang }}
              className={cn(shopSecondaryButtonClass, shopButtonContentClass)}
            >
              <LifeBuoy className={shopButtonIconClass} aria-hidden />
              {texts.successBack}
            </Link>
          </div>
        </AccountCard>
      </AccountShell>
    );
  }

  const categoryLabels = categoryLabelOf(texts);
  const kindLabels = kindLabelOf(texts);

  return (
    <AccountShell heading={texts.newHeading} lead={texts.newLead} width={AccountShellWidth.App}>
      <form
        ref={formRef}
        method="post"
        noValidate
        onSubmit={submit}
        aria-label={texts.newHeading}
        aria-busy={busy}
        className="flex flex-col gap-5"
      >
        <FieldGroup
          legend={texts.newHeading}
          hideLegend
          disabled={busy}
          bodyClassName="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="support-category">{texts.categoryLabel}</Label>
            <Select
              value={category}
              disabled={busy}
              onValueChange={(next) => changeCategory(next as SupportCategory)}
            >
              <SelectTrigger
                id="support-category"
                data-field={FieldKey.Category}
                className="h-11 rounded-md border-borda bg-areia-clara px-3 text-base text-tinta focus:ring-2"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-borda bg-areia-clara">
                {Object.values(SupportCategory).map((value) => (
                  <SelectItem key={value} value={value}>
                    {categoryLabels[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isData ? (
            <FieldGroup legend={texts.kindLabel} gap="sm">
              {Object.values(SupportRequestKind).map((value, index) => (
                <label key={value} className="flex min-h-11 items-center gap-3 text-tinta">
                  <input
                    type="radio"
                    name="support-kind"
                    value={value}
                    checked={kind === value}
                    disabled={busy}
                    data-field={index === 0 ? FieldKey.Kind : undefined}
                    aria-describedby={invalid.has(FieldKey.Kind) ? KIND_ERROR_ID : undefined}
                    onChange={() => {
                      setKind(value);
                      clear(FieldKey.Kind);
                    }}
                    className={shopRadioClass}
                  />
                  <span>{kindLabels[value]}</span>
                </label>
              ))}
              {invalid.has(FieldKey.Kind) ? (
                <p id={KIND_ERROR_ID} role="alert" className="text-sm text-terracota-escura">
                  {texts.errors.kind}
                </p>
              ) : null}
              <p className="text-sm text-tinta-suave">{texts.dataHint}</p>
              <div className="flex flex-wrap gap-x-6">
                <Link to="/$lang/account/settings" params={{ lang }} className={shopLinkClass}>
                  {texts.dataExportLink}
                </Link>
                <Link
                  to="/$lang/account/settings/delete"
                  params={{ lang }}
                  className={shopLinkClass}
                >
                  {texts.dataEraseLink}
                </Link>
              </div>
            </FieldGroup>
          ) : null}
          <CheckoutField
            name={SupportFormField.OrderNumber}
            label={texts.orderLabel}
            value={order}
            data-field={FieldKey.Order}
            maxLength={40}
            autoComplete="off"
            disabled={busy}
            onChange={(event) => {
              setOrder(event.target.value);
              clear(FieldKey.Order);
            }}
            aria-describedby={invalid.has(FieldKey.Order) ? ORDER_ERROR_ID : undefined}
            error={invalid.has(FieldKey.Order) ? texts.errors.order : undefined}
          />
          <CheckoutField
            name={SupportFormField.Subject}
            label={texts.subjectLabel}
            value={subject}
            data-field={FieldKey.Subject}
            maxLength={120}
            autoComplete="off"
            required
            disabled={busy}
            onChange={(event) => {
              setSubject(event.target.value);
              clear(FieldKey.Subject);
            }}
            error={invalid.has(FieldKey.Subject) ? texts.errors.subject : undefined}
          />
          <div className="flex flex-col gap-2">
            <Label htmlFor="support-body">{texts.bodyLabel}</Label>
            <Textarea
              id="support-body"
              name={SupportFormField.Body}
              data-field={FieldKey.Body}
              value={body}
              rows={6}
              required
              readOnly={busy}
              aria-disabled={busy || undefined}
              aria-invalid={invalid.has(FieldKey.Body) ? true : undefined}
              aria-describedby={
                invalid.has(FieldKey.Body) ? `${BODY_COUNT_ID} ${BODY_ERROR_ID}` : BODY_COUNT_ID
              }
              className="min-h-32"
              onChange={(event) => {
                setBody(event.target.value);
                clear(FieldKey.Body);
              }}
            />
            <p id={BODY_COUNT_ID} className="text-sm text-tinta-suave">
              {texts.bodyCount(body.length, SUPPORT_BODY_MAX)}
            </p>
            {invalid.has(FieldKey.Body) ? (
              <p id={BODY_ERROR_ID} role="alert" className="text-sm text-terracota-escura">
                {texts.errors.body}
              </p>
            ) : null}
          </div>
          <SupportImagePicker
            images={images}
            disabled={busy}
            error={imageError}
            onPick={pick}
            onRemove={remove}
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
              {busy ? texts.sending : texts.submit}
            </button>
            <a href={mailtoUrl(subject || texts.newHeading)} className={shopLinkClass}>
              {texts.emailFallback} {EMAIL_ADDRESS}
            </a>
          </div>
        </FieldGroup>
      </form>
    </AccountShell>
  );
}
