import { useQueryClient } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { useState } from "react";
import { useAccountSignedIn, useFavoriteIds } from "@/components/site/shop/use-favorites";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { setAccountFavorite } from "@/lib/site/shop/account/account-favorites.functions";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";

const baseClass =
  "inline-flex size-11 items-center justify-center rounded-full border border-borda bg-areia-clara text-tinta shadow-sm transition-colors hover:text-terracota-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60";

export function FavoriteButton({
  productId,
  name,
  className,
}: {
  productId: string;
  name: string;
  className?: string;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().favorites;
  const queryClient = useQueryClient();
  const signedIn = useAccountSignedIn();
  const ids = useFavoriteIds(signedIn === true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (signedIn === null) return null;
  if (!signedIn) {
    return (
      <a
        href={accountPath(lang, AccountRoute.SignIn)}
        aria-label={texts.signIn(name)}
        className={cn(baseClass, className)}
      >
        <Heart className="size-5" aria-hidden />
      </a>
    );
  }

  const active = ids.data?.includes(productId) === true;

  const toggle = async () => {
    if (busy || !ids.data) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await setAccountFavorite({ data: { productId, on: !active } });
      if (!result.ok) {
        setMessage(result.limit ? texts.limit : texts.saveFailed);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountFavoriteIds] });
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountFavorites] });
    } catch {
      setMessage(texts.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("flex flex-col items-end gap-1", className)}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={active}
        aria-disabled={busy || !ids.data}
        aria-label={active ? texts.remove(name) : texts.add(name)}
        className={baseClass}
      >
        <Heart
          className={cn("size-5", active && "fill-terracota-escura text-terracota-escura")}
          aria-hidden
        />
      </button>
      <p
        role="status"
        aria-live="polite"
        className="max-w-48 text-right text-xs text-terracota-escura"
      >
        {message}
      </p>
    </div>
  );
}
