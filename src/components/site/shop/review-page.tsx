import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ReviewForm, type ReviewFormValues } from "@/components/site/shop/review-form";
import { shopLinkClass, shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  ReviewFormStatus,
  type ReviewDeleteInput,
  type ReviewDeleteOutput,
  type ReviewPeekInput,
  type ReviewPeekOutput,
  type ReviewSubmitInput,
  type ReviewSubmitOutput,
} from "@/lib/site/shop/review-types";

const PageState = {
  Loading: "loading",
  Invalid: "invalid",
  Form: "form",
  Thanks: "thanks",
  Deleted: "deleted",
  Already: "already",
} as const;
type PageState = (typeof PageState)[keyof typeof PageState];

type FormData = Extract<ReviewPeekOutput, { status: typeof ReviewFormStatus.Ready }>;

const DELETE_CLASS =
  "inline-flex min-h-11 items-center justify-center self-start rounded-full bg-terracota-escura px-6 py-3 text-sm font-semibold text-areia-clara transition-colors hover:bg-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

const stripQuery = () => {
  if (typeof window === "undefined") return;
  window.history.replaceState(window.history.state, "", window.location.pathname);
};

export function ReviewLoading() {
  const texts = useShopTexts().reviewForm;
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6" aria-busy>
      <p role="status" className="text-tinta-suave">
        {texts.loading}
      </p>
    </div>
  );
}

export function ReviewPage({
  token,
  onPeek,
  onSubmit,
  onDelete,
}: {
  token: string | null;
  onPeek: (input: ReviewPeekInput) => Promise<ReviewPeekOutput>;
  onSubmit: (input: ReviewSubmitInput) => Promise<ReviewSubmitOutput>;
  onDelete: (input: ReviewDeleteInput) => Promise<ReviewDeleteOutput>;
}) {
  const texts = useShopTexts().reviewForm;
  const [state, setState] = useState<PageState>(
    token === null ? PageState.Invalid : PageState.Loading,
  );
  const [data, setData] = useState<FormData | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const held = useRef<string | null>(token);
  const started = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (token === null || started.current) return;
    started.current = true;
    held.current = token;
    onPeek({ token })
      .then((answer) => {
        if (answer.status === ReviewFormStatus.Ready) {
          setData(answer);
          setState(PageState.Form);
        } else {
          setState(PageState.Invalid);
        }
      })
      .catch(() => setState(PageState.Invalid))
      .finally(stripQuery);
  }, [token, onPeek]);

  useEffect(() => {
    if (state !== PageState.Loading && state !== PageState.Form) headingRef.current?.focus();
  }, [state]);

  const submit = useCallback(
    (values: ReviewFormValues) => {
      const current = held.current;
      if (current === null || busy) return;
      setBusy(true);
      setFailure(null);
      onSubmit({ token: current, ...values })
        .then((answer) => {
          if (answer.status === ReviewFormStatus.Submitted) setState(PageState.Thanks);
          else if (answer.status === ReviewFormStatus.Invalid) setState(PageState.Already);
          else if (answer.status === ReviewFormStatus.RateLimited) setFailure(texts.rateLimited);
          else setFailure(texts.failed);
        })
        .catch(() => setFailure(texts.failed))
        .finally(() => setBusy(false));
    },
    [busy, onSubmit, texts.failed, texts.rateLimited],
  );

  const remove = useCallback(() => {
    const current = held.current;
    if (current === null || busy) return;
    setBusy(true);
    setFailure(null);
    onDelete({ token: current })
      .then((answer) => {
        if (answer.status === ReviewFormStatus.Deleted) setState(PageState.Deleted);
        else
          setFailure(
            answer.status === ReviewFormStatus.RateLimited ? texts.rateLimited : texts.deleteFailed,
          );
      })
      .catch(() => setFailure(texts.deleteFailed))
      .finally(() => setBusy(false));
  }, [busy, onDelete, texts.deleteFailed, texts.rateLimited]);

  const notice = (title: string, lead: string) => (
    <section role="status" className="flex flex-col gap-3">
      <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl text-tinta">
        {title}
      </h1>
      <p className="text-tinta-suave">{lead}</p>
    </section>
  );

  return (
    <div
      className="mx-auto flex w-full max-w-xl flex-col gap-6"
      aria-busy={state === PageState.Loading}
    >
      {state === PageState.Loading ? (
        <p role="status" className="text-tinta-suave">
          {texts.loading}
        </p>
      ) : null}
      {state === PageState.Invalid ? notice(texts.invalidTitle, texts.invalidLead) : null}
      {state === PageState.Already ? notice(texts.alreadyTitle, texts.alreadyLead) : null}
      {state === PageState.Deleted ? notice(texts.deletedTitle, texts.deletedLead) : null}
      {state === PageState.Form && data ? (
        <ReviewForm
          productName={data.productName}
          variantLabel={data.variantLabel}
          bodyMax={data.bodyMax}
          canShowFirstName={data.canShowFirstName}
          busy={busy}
          failure={failure}
          onSubmit={submit}
        />
      ) : null}
      {state === PageState.Thanks ? (
        <>
          {notice(texts.thanksTitle, texts.thanksLead)}
          <div className="flex flex-col gap-3 border-t border-borda pt-5" aria-busy={busy}>
            <p className="text-sm text-tinta-suave">{texts.deleteLead}</p>
            {confirming ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-tinta">{texts.deleteConfirm}</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" disabled={busy} onClick={remove} className={DELETE_CLASS}>
                    {busy ? texts.deleting : texts.deleteConfirmYes}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                    className={shopSecondaryButtonClass}
                  >
                    {texts.deleteCancel}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className={`${shopLinkClass} self-start`}
              >
                {texts.deleteButton}
              </button>
            )}
            <p role="alert" className="text-sm text-terracota-escura empty:hidden">
              {failure}
            </p>
          </div>
        </>
      ) : null}
      {state !== PageState.Loading && state !== PageState.Form ? (
        <Link to="/" className={shopLinkClass}>
          {texts.home}
        </Link>
      ) : null}
    </div>
  );
}
