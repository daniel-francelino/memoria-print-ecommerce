import { useContext } from "react";
import { OTPInputContext } from "input-otp";
import { InputOTPGroup, InputOTPSlot } from "@/components/shared/ui/input-otp";
import {
  shopCodeGroupClass,
  shopCodeSlotActiveClass,
  shopCodeSlotClass,
  shopCodeSlotInvalidClass,
} from "@/components/site/shop/shop-styles";
import { CODE_LENGTH } from "@/lib/site/shop/code-entry";
import { cn } from "@/lib/shared/utils";

const SLOT_INDEXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

export function CodeSlots({ invalid }: { invalid: boolean }) {
  const { slots } = useContext(OTPInputContext);
  return (
    <InputOTPGroup className={shopCodeGroupClass}>
      {SLOT_INDEXES.map((index) => (
        <InputOTPSlot
          key={index}
          index={index}
          className={cn(
            shopCodeSlotClass,
            invalid && shopCodeSlotInvalidClass,
            slots[index]?.isActive && shopCodeSlotActiveClass,
          )}
        />
      ))}
    </InputOTPGroup>
  );
}
