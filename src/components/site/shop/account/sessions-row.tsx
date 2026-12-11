import { CircleCheck } from "lucide-react";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDateTimeIn, formatRelative } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { DEVICE_ICON, type SessionRowView } from "@/lib/site/shop/account/account-security-view";

export function SessionsRow({
  row,
  revoking,
  disabled,
  onRevoke,
}: {
  row: SessionRowView;
  revoking: boolean;
  disabled: boolean;
  onRevoke: (id: string) => void;
}) {
  const language = useShopLanguage();
  const texts = useShopTexts().account.sessions;
  const DeviceIcon = DEVICE_ICON[row.device];
  const lastSeenAbsolute = formatDateTimeIn(row.lastSeenAt, language);
  const lastSeenRelative = formatRelative(row.lastSeenAt, language, texts.justNow);
  return (
    <li
      className={cn(
        "flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        row.current
          ? "rounded-xl bg-areia px-4"
          : "border-b border-borda last:border-b-0 last:pb-0",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full text-tinta",
            row.current ? "bg-areia-escura" : "bg-areia",
          )}
        >
          <DeviceIcon className="size-5" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-tinta">
            <span className="font-display text-lg [overflow-wrap:anywhere]">{row.label}</span>
            {row.current ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-tinta px-2 py-0.5 text-xs font-semibold text-tinta">
                <CircleCheck className="size-3.5 shrink-0" aria-hidden />
                {texts.current}
              </span>
            ) : null}
          </p>
          <p className="text-sm text-tinta-suave">
            {texts.lastSeenLabel}:{" "}
            <time dateTime={row.lastSeenAt} title={lastSeenAbsolute} className="text-tinta">
              {lastSeenRelative}
            </time>
            {lastSeenRelative === lastSeenAbsolute ? null : (
              <span className="block text-xs">{lastSeenAbsolute}</span>
            )}
          </p>
          <p className="text-sm text-tinta-suave">
            {texts.startedLabel}:{" "}
            <time dateTime={row.createdAt}>{formatDateTimeIn(row.createdAt, language)}</time>
          </p>
          {row.country ? (
            <p className="text-sm text-tinta-suave">
              {texts.countryLabel}: {row.country}
            </p>
          ) : null}
        </div>
      </div>
      {row.current ? null : (
        <button
          type="button"
          disabled={disabled}
          aria-busy={revoking}
          aria-label={texts.revokeFor(row.label)}
          onClick={() => onRevoke(row.id)}
          className={cn(shopSecondaryButtonClass, "w-full sm:w-auto sm:shrink-0")}
        >
          {revoking ? texts.revoking : texts.revoke}
        </button>
      )}
    </li>
  );
}
