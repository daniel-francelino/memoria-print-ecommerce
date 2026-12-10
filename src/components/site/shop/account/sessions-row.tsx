import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { formatDateTime } from "@/lib/shared/format";
import type { SessionRowView } from "@/lib/site/shop/account/account-security-view";

export function SessionsRow({
  row,
  busy,
  onRevoke,
}: {
  row: SessionRowView;
  busy: boolean;
  onRevoke: (id: string) => void;
}) {
  const texts = useShopTexts().account.sessions;
  return (
    <li className="flex flex-col gap-3 border-b border-borda py-4 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2 text-tinta">
          <span className="font-display text-lg">{row.label}</span>
          {row.current ? (
            <span className="rounded-md border border-borda px-2 py-0.5 text-xs font-semibold">
              {texts.current}
            </span>
          ) : null}
        </p>
        {row.country ? (
          <p className="text-sm text-tinta-suave">{texts.country(row.country)}</p>
        ) : null}
        <p className="text-sm text-tinta-suave">{texts.createdAt(formatDateTime(row.createdAt))}</p>
        <p className="text-sm text-tinta-suave">{texts.lastSeen(formatDateTime(row.lastSeenAt))}</p>
      </div>
      {row.current ? null : (
        <button
          type="button"
          disabled={busy}
          aria-label={texts.revokeFor(row.label)}
          onClick={() => onRevoke(row.id)}
          className={shopSecondaryButtonClass}
        >
          {texts.revoke}
        </button>
      )}
    </li>
  );
}
