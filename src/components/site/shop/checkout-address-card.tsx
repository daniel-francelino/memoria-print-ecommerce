import { useState } from "react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { shopInlineLinkClass } from "@/components/site/shop/shop-styles";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { Label } from "@/components/shared/ui/label";
import { composeRecipientName } from "@/lib/shared/address/recipient-rules";
import type { AccountAddress } from "@/lib/site/shop/account/account-addresses-types";

export const NEW_ADDRESS_ID = "";

const nameOf = (address: AccountAddress | null): string | null => {
  if (!address) return null;
  if (address.firstName && address.lastName) {
    return composeRecipientName({ firstName: address.firstName, lastName: address.lastName });
  }
  return address.name;
};

const OPTION_CLASS =
  "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-borda bg-areia px-3 py-2";
const CHANGE_CLASS = `${shopInlineLinkClass} inline-flex min-h-11 shrink-0 items-center text-sm`;

function AddressLines({ address, countryName }: { address: AccountAddress; countryName: string }) {
  const locality = [address.postalCode, address.city].filter(Boolean).join(" ");
  const lines = [address.line1, address.line2, locality, address.region, countryName].filter(
    (line): line is string => Boolean(line),
  );
  return (
    <span className="flex flex-col text-sm text-tinta-suave">
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
}

export function CheckoutAddressCard({
  addresses,
  selected,
  recipient,
  countryName,
  onSelect,
}: {
  addresses: readonly AccountAddress[];
  selected: AccountAddress | null;
  recipient: string;
  countryName: string;
  onSelect: (id: string) => void;
}) {
  const texts = useShopTexts().checkoutAddresses;
  const [choosing, setChoosing] = useState(false);
  const selectedId = selected?.id ?? NEW_ADDRESS_ID;

  if (choosing) {
    return (
      <FieldGroup legend={texts.choose} gap="sm" className="sm:col-span-2">
        {addresses.map((address) => (
          <Label key={address.id} className={OPTION_CLASS}>
            <input
              type="radio"
              name="checkout-address"
              className="mt-1.5"
              checked={selectedId === address.id}
              onChange={() => {
                onSelect(address.id);
                setChoosing(false);
              }}
            />
            <span className="flex flex-col">
              <span className="text-sm font-medium text-tinta">
                {nameOf(address) ?? address.label ?? recipient}
              </span>
              <AddressLines address={address} countryName={countryName} />
            </span>
          </Label>
        ))}
        <Label className={OPTION_CLASS}>
          <input
            type="radio"
            name="checkout-address"
            className="mt-1.5"
            checked={selectedId === NEW_ADDRESS_ID}
            onChange={() => {
              onSelect(NEW_ADDRESS_ID);
              setChoosing(false);
            }}
          />
          <span className="text-sm font-medium text-tinta">{texts.newAddress}</span>
        </Label>
      </FieldGroup>
    );
  }

  const name = nameOf(selected) ?? recipient;
  const title = selected
    ? name
      ? texts.deliverTo(name)
      : texts.deliverToAddress
    : texts.newAddressTitle;

  return (
    <div className="flex items-start justify-between gap-4 rounded-md border border-borda bg-areia px-4 py-2 sm:col-span-2">
      <div className="flex flex-col">
        <p className="text-sm font-medium text-tinta">{title}</p>
        {selected ? <AddressLines address={selected} countryName={countryName} /> : null}
      </div>
      <button type="button" className={CHANGE_CLASS} onClick={() => setChoosing(true)}>
        {selected ? texts.change : texts.useSaved}
      </button>
    </div>
  );
}
