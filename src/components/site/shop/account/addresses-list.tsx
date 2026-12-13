import { MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/shared/ui/alert-dialog";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { AddressForm } from "@/components/site/shop/account/address-form";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import {
  shopAccountCardClass,
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  createAccountAddress,
  deleteAccountAddress,
  listAccountAddresses,
  setDefaultAccountAddress,
  updateAccountAddress,
} from "@/lib/site/shop/account/account-addresses.functions";
import {
  ACCOUNT_ADDRESSES_MAX,
  AccountAddressFailureKind,
  type AccountAddress,
  type AccountAddressInput,
} from "@/lib/site/shop/account/account-addresses-types";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";

const SESSION_STALE_MS = 5 * 60 * 1000;

const LOAD_FAILED = "account_addresses_load_failed";
const cardActionClass = cn(
  shopSecondaryButtonClass,
  shopButtonContentClass,
  "gap-2 whitespace-nowrap px-4 py-2",
);

const Editing = { None: "none", New: "new" } as const;
type EditingState = typeof Editing.None | typeof Editing.New | AccountAddress;

const lineOf = (address: AccountAddress): string =>
  [
    address.line1,
    address.line2,
    `${address.postalCode} ${address.city}`,
    address.region,
    address.country,
  ]
    .filter((part) => part)
    .join(", ");

export function AddressesList() {
  const texts = useShopTexts().addresses;
  const queryClient = useQueryClient();
  const statusRef = useRef<HTMLDivElement>(null);
  const { busy, error, setError, run } = useAccountRun(statusRef);
  const [editing, setEditing] = useState<EditingState>(Editing.None);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AccountAddress | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const session = useQuery({
    queryKey: [QueryKey.AccountSession],
    queryFn: () => getAccountSession(),
    staleTime: SESSION_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const recipient = session.data?.signedIn === true ? session.data.name : null;

  const query = useQuery({
    queryKey: [QueryKey.AccountAddresses],
    queryFn: async () => {
      const result = await listAccountAddresses();
      if (!result.ok) throw new Error(LOAD_FAILED);
      return result.items;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useSessionExpiry(query.isError);

  const refresh = () => queryClient.invalidateQueries({ queryKey: [QueryKey.AccountAddresses] });

  const closeForm = () => {
    setEditing(Editing.None);
    setFormError(null);
  };

  const save = (input: AccountAddressInput) =>
    run(async () => {
      setNotice(null);
      setFormError(null);
      const result =
        typeof editing === "object"
          ? await updateAccountAddress({
              data: { id: editing.id, version: editing.version, address: input },
            })
          : await createAccountAddress({ data: input });
      if (result.ok) {
        closeForm();
        await refresh();
        return null;
      }
      if (result.kind === AccountAddressFailureKind.Conflict) {
        closeForm();
        await refresh();
        return texts.conflict;
      }
      if (result.kind === AccountAddressFailureKind.Gone) {
        closeForm();
        await refresh();
        return texts.gone;
      }
      if (result.kind === AccountAddressFailureKind.Limit) {
        closeForm();
        await refresh();
        return texts.limit;
      }
      setFormError(texts.saveFailed);
      return null;
    });

  const remove = (target: AccountAddress) =>
    run(async () => {
      setNotice(null);
      const result = await deleteAccountAddress({ data: { id: target.id } });
      if (!result.ok) return texts.deleteFailed;
      setNotice(texts.deleted);
      await refresh();
      return null;
    });

  const makeDefault = (target: AccountAddress) =>
    run(async () => {
      setNotice(null);
      const result = await setDefaultAccountAddress({ data: { id: target.id } });
      await refresh();
      if (!result.ok) return texts.setDefaultFailed;
      setNotice(texts.defaultSet);
      return null;
    });

  const startEdit = (state: EditingState) => {
    setNotice(null);
    setError(null);
    setFormError(null);
    setEditing(state);
  };

  const status = (
    <AccountMessage
      focusRef={statusRef}
      message={error ?? notice}
      kind={error ? AccountMessageKind.Error : AccountMessageKind.Info}
    />
  );

  const shell = (children: ReactNode, action?: ReactNode) => (
    <AccountShell
      heading={texts.heading}
      lead={texts.lead}
      headerAction={action}
      width={AccountShellWidth.App}
    >
      {children}
    </AccountShell>
  );

  if (query.isPending) return shell(<ShopLoading />);
  if (query.isError || !query.data) {
    return shell(<ShopError message={texts.loadError} onRetry={() => void query.refetch()} />);
  }
  const items = query.data;
  const full = items.length >= ACCOUNT_ADDRESSES_MAX;
  const formOpen = editing !== Editing.None;
  const addAction = formOpen ? undefined : (
    <button
      type="button"
      disabled={busy || full}
      onClick={() => startEdit(Editing.New)}
      className={siteButtonClass("md", shopButtonContentClass)}
    >
      <Plus className={shopButtonIconClass} aria-hidden />
      {texts.add}
    </button>
  );

  return shell(
    <div className="flex flex-col gap-6">
      {status}
      {items.length === 0 && !formOpen ? (
        <div className={cn(shopAccountCardClass, "flex flex-col items-start gap-1")}>
          <h2 className="font-display text-xl text-tinta">{texts.empty}</h2>
          <p className="text-sm text-tinta-suave">{texts.emptyHint}</p>
        </div>
      ) : null}
      {items.length > 0 ? (
        <>
          <ul aria-label={texts.listLabel} className="flex flex-col gap-3">
            {items.map((item) => {
              const title = item.label ?? item.line1;
              return (
                <li
                  key={item.id}
                  className={cn(
                    shopAccountCardClass,
                    "flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-4",
                  )}
                >
                  <div className="flex flex-col gap-1">
                    <p className="flex items-center gap-2 font-display text-lg text-tinta">
                      <MapPin className={shopButtonIconClass} aria-hidden />
                      {title}
                      {item.isDefault ? (
                        <span className="rounded-full bg-tinta/10 px-2 py-0.5 font-sans text-xs text-tinta">
                          {texts.defaultBadge}
                        </span>
                      ) : null}
                    </p>
                    {recipient ? <p className="text-tinta">{recipient}</p> : null}
                    <p className="text-sm text-tinta-suave">{lineOf(item)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {item.isDefault ? null : (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={texts.setDefaultFor(title)}
                        onClick={() => void makeDefault(item)}
                        className={cardActionClass}
                      >
                        <Star className={shopButtonIconClass} aria-hidden />
                        {texts.setDefault}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={texts.editFor(title)}
                      onClick={() => startEdit(item)}
                      className={cardActionClass}
                    >
                      <Pencil className={shopButtonIconClass} aria-hidden />
                      {texts.edit}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={texts.removeFor(title)}
                      onClick={() => setDeleting(item)}
                      className={cardActionClass}
                    >
                      <Trash2 className={shopButtonIconClass} aria-hidden />
                      {texts.remove}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-tinta-suave">
            {texts.count(items.length, ACCOUNT_ADDRESSES_MAX)}
          </p>
        </>
      ) : null}
      {formOpen ? (
        <AddressForm
          key={typeof editing === "object" ? editing.id : Editing.New}
          address={typeof editing === "object" ? editing : null}
          busy={busy}
          error={formError}
          onSubmit={(input) => void save(input)}
          onCancel={closeForm}
        />
      ) : full ? (
        <p className="text-sm text-tinta-suave">{texts.limit}</p>
      ) : null}
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{texts.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>{texts.deleteBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{texts.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) void remove(deleting);
              }}
            >
              {texts.deleteConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>,
    addAction,
  );
}
