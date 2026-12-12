import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { shopAccountCardClass, shopSkeletonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";

const BAR_CLASS = "h-4";
const ACTION_CLASS = "h-11 w-full rounded-full sm:w-40";
const ROW_CLASS =
  "flex flex-col gap-3 border-b border-borda py-4 first:pt-0 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4";

function Bar({ className }: { className: string }) {
  return <div className={cn(shopSkeletonClass, className)} />;
}

function CardTitleSkeleton() {
  return (
    <div className="flex h-7 items-center gap-2">
      <Bar className="size-5 shrink-0" />
      <Bar className="h-6 w-40" />
    </div>
  );
}

function RowSkeleton({ described = false }: { described?: boolean }) {
  return (
    <div className={ROW_CLASS}>
      <div className="flex min-w-0 items-start gap-3">
        <Bar className="mt-0.5 size-5 shrink-0" />
        <div className="flex flex-col gap-1.5">
          <Bar className={cn(BAR_CLASS, "w-32")} />
          <Bar className={cn(BAR_CLASS, "w-44")} />
          {described ? <Bar className={cn(BAR_CLASS, "w-64 max-w-full")} /> : null}
        </div>
      </div>
      <Bar className={ACTION_CLASS} />
    </div>
  );
}

function CardSkeleton({ rows, described }: { rows: number; described?: boolean }) {
  return (
    <div className={cn(shopAccountCardClass, "flex min-w-0 flex-col gap-4")}>
      <CardTitleSkeleton />
      <div className="flex flex-col">
        {Array.from({ length: rows }, (_, index) => (
          <RowSkeleton key={index} described={described ?? false} />
        ))}
      </div>
    </div>
  );
}

function NewsletterBodySkeleton() {
  return (
    <div className="flex items-center gap-3">
      <Bar className="size-4 shrink-0" />
      <div className="flex min-h-11 flex-1 flex-col justify-center gap-1.5">
        <Bar className={cn(BAR_CLASS, "w-full")} />
        <Bar className={cn(BAR_CLASS, "w-2/3")} />
      </div>
    </div>
  );
}

function ProfileCardSkeleton() {
  return (
    <div className={cn(shopAccountCardClass, "flex min-w-0 flex-col gap-4")}>
      <CardTitleSkeleton />
      <Bar className={cn(BAR_CLASS, "w-64 max-w-full")} />
      <div className="flex flex-col gap-2">
        <Bar className={cn(BAR_CLASS, "w-24")} />
        <Bar className="h-11 w-full" />
      </div>
      <div className="flex flex-col gap-2">
        <Bar className={cn(BAR_CLASS, "w-24")} />
        <Bar className="h-11 w-full" />
      </div>
      <Bar className={ACTION_CLASS} />
    </div>
  );
}

export function SettingsNewsletterSkeleton() {
  const texts = useShopTexts().newsletterAccount;
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{texts.loading}</span>
      <div aria-hidden="true">
        <NewsletterBodySkeleton />
      </div>
    </div>
  );
}

export function SettingsPageSkeleton() {
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.settings;
  return (
    <AccountShell heading={texts.heading} lead={texts.lead} width={AccountShellWidth.App}>
      <div role="status" aria-live="polite" aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">{shopTexts.state.loading}</span>
        <div aria-hidden="true" className="flex flex-col gap-4">
          <ProfileCardSkeleton />
          <CardSkeleton rows={3} />
          <div className={cn(shopAccountCardClass, "flex min-w-0 flex-col gap-4")}>
            <CardTitleSkeleton />
            <NewsletterBodySkeleton />
          </div>
          <CardSkeleton rows={1} described />
          <div className={cn(shopAccountCardClass, "flex min-w-0 flex-col gap-4")}>
            <CardTitleSkeleton />
            <div className="flex flex-col">
              <RowSkeleton />
              <RowSkeleton />
            </div>
          </div>
          <div className={cn(shopAccountCardClass, "flex min-w-0 flex-col gap-4")}>
            <CardTitleSkeleton />
            <Bar className={cn(BAR_CLASS, "w-full max-w-prose")} />
            <Bar className="h-11 w-full rounded-full sm:w-52" />
          </div>
        </div>
      </div>
    </AccountShell>
  );
}
