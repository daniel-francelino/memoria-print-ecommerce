import { Link } from "@tanstack/react-router";
import { ArrowLeft, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { SpaceSwitcher } from "@/components/shared/admin/space-switcher";
import { Button } from "@/components/shared/ui/button";
import { cn } from "@/lib/shared/utils";

/** True while the browser reports a connection. Only a hint: the server answer is what confirms a sale. */
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

export function ConnectionBadge() {
  const online = useOnline();
  const Icon = online ? Wifi : WifiOff;
  return (
    <span
      role="status"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        online ? "bg-areia-escura text-cacto" : "bg-terracota text-primary-foreground",
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {/* On a phone, a connected state is just the icon (the title needs the room); offline always says so. */}
      <span className={online ? "sr-only sm:not-sr-only" : undefined}>
        {online ? "Conectado" : "Sem conexão"}
      </span>
    </span>
  );
}

/** Full-screen PDV top bar: where we are, who sells, the connection and a conscious way out. */
export function PosHeader({
  title,
  subtitle,
  backTo = "/admin/pos",
  backLabel = "Caixa",
  children,
}: {
  title: string;
  subtitle?: string | undefined;
  backTo?: "/admin/pos" | "/admin/pos/sell" | "/admin";
  backLabel?: string;
  children?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-border bg-background/95 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur sm:px-4">
      <Button asChild variant="ghost" size="icon" className="shrink-0">
        <Link to={backTo} aria-label={backLabel}>
          <ArrowLeft aria-hidden="true" />
        </Link>
      </Button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-display text-lg leading-tight text-foreground sm:text-xl">
          {title}
        </h1>
        {subtitle ? <p className="truncate text-xs text-muted-foreground">{subtitle}</p> : null}
      </div>
      <ConnectionBadge />
      {children}
      <SpaceSwitcher />
    </header>
  );
}
