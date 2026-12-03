import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";

const PASSWORD_MAX_LENGTH = 128;

export function PasswordField({
  name,
  label,
  error,
  wrapperClassName,
  ...rest
}: {
  name: string;
  label: string;
  error?: string | undefined;
  wrapperClassName?: string | undefined;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "name" | "type">) {
  const texts = useShopTexts().account.password;
  const [visible, setVisible] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = `account-${name}`;
  const errorId = `${id}-error`;
  const describedBy = [rest["aria-describedby"], error ? errorId : undefined]
    .filter(Boolean)
    .join(" ");

  useEffect(() => {
    const input = inputRef.current;
    const form = input?.form;
    if (!input || !form) return;
    const conceal = () => {
      input.type = "password";
      setVisible(false);
    };
    form.addEventListener("submit", conceal, true);
    return () => form.removeEventListener("submit", conceal, true);
  }, []);

  return (
    <div className={cn("flex flex-col gap-2", wrapperClassName)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          maxLength={PASSWORD_MAX_LENGTH}
          {...rest}
          ref={inputRef}
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          className="min-h-11 pr-12"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-pressed={visible}
          aria-label={texts.show}
          className="absolute inset-y-0 right-0 flex size-11 items-center justify-center rounded-md text-tinta-suave hover:text-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {visible ? (
            <EyeOff className="size-5" aria-hidden />
          ) : (
            <Eye className="size-5" aria-hidden />
          )}
        </button>
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-terracota-escura">
          {error}
        </p>
      ) : null}
    </div>
  );
}
