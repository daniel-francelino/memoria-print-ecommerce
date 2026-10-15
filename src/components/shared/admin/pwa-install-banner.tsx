import { Download, Share, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/shared/ui/button";
import { SectionCard } from "@/components/shared/admin/section-card";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISSED_KEY = "memoria:pwa-install-dismissed";

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Regista o service worker (só em produção) e convida a instalar a app na tela inicial. */
export function PwaInstallBanner() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISSED_KEY) === "1";
    } catch {
      /* armazenamento indisponível */
    }
    if (dismissed || isStandalone()) return;

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos) setIosHint(true);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function dismiss() {
    setInstallEvent(null);
    setIosHint(false);
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      /* armazenamento indisponível */
    }
  }

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  }

  if (!installEvent && !iosHint) return null;

  return (
    <SectionCard
      padding="xs"
      as="div"
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 shadow-lg"
      role="region"
      aria-label="Instalar a aplicação"
    >
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-foreground">Instalar a Memoria Print</p>
        <p className="text-muted-foreground">
          {installEvent ? (
            "Abre mais rápido e ocupa a tela toda."
          ) : (
            <>
              Toque em <Share className="inline size-4 align-text-bottom" aria-hidden="true" />{" "}
              «Compartilhar» e depois em «Adicionar à Tela de Início».
            </>
          )}
        </p>
      </div>
      {installEvent ? (
        <Button type="button" onClick={install}>
          <Download aria-hidden="true" />
          Instalar
        </Button>
      ) : null}
      <Button type="button" variant="ghost" size="icon" aria-label="Dispensar" onClick={dismiss}>
        <X aria-hidden="true" />
      </Button>
    </SectionCard>
  );
}
