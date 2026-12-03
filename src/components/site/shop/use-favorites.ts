import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import { listAccountFavoriteIds } from "@/lib/site/shop/account/account-favorites.functions";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";

const SESSION_STALE_MS = 5 * 60 * 1000;
const IDS_STALE_MS = 30 * 1000;
const IDS_LOAD_FAILED = "account_favorite_ids_load_failed";

export const useAccountSignedIn = (): boolean | null => {
  const session = useQuery({
    queryKey: [QueryKey.AccountSession],
    queryFn: () => getAccountSession(),
    staleTime: SESSION_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return session.data ? session.data.signedIn : null;
};

export const useFavoriteIds = (enabled: boolean) =>
  useQuery({
    queryKey: [QueryKey.AccountFavoriteIds],
    enabled,
    queryFn: async () => {
      const result = await listAccountFavoriteIds();
      if (!result.ok) throw new Error(IDS_LOAD_FAILED);
      return result.ids;
    },
    staleTime: IDS_STALE_MS,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
