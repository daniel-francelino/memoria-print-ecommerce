import { Avatar, AvatarFallback } from "@/components/shared/ui/avatar";
import { emailInitialOf } from "@/lib/site/shop/account/account-initial";

export function AccountHeader({ email }: { email: string }) {
  return (
    <div className="flex items-center gap-2">
      <Avatar className="size-7">
        <AvatarFallback className="bg-areia-escura text-xs font-semibold text-tinta">
          {emailInitialOf(email)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 break-all text-xs text-tinta-suave">{email}</span>
    </div>
  );
}
