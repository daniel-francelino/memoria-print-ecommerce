import { Avatar, AvatarFallback } from "@/components/shared/ui/avatar";
import {
  profileGreetingOf,
  profileInitialOf,
  type ProfileName,
} from "@/lib/site/shop/account/account-greeting";

export function AccountHeader({ email, profile }: { email: string; profile: ProfileName }) {
  const first = profileGreetingOf(profile, email);
  const named = first !== email;
  return (
    <div className="flex items-center gap-2">
      <Avatar className="size-7 shrink-0">
        <AvatarFallback className="bg-areia-escura text-xs font-semibold text-tinta">
          {profileInitialOf(profile, email)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {named ? (
          <span title={profile.name ?? undefined} className="truncate text-sm text-tinta">
            {first}
          </span>
        ) : null}
        <span
          className={
            named
              ? "break-all text-xs text-tinta-suave"
              : "min-w-0 break-all text-xs text-tinta-suave"
          }
        >
          {email}
        </span>
      </div>
    </div>
  );
}
