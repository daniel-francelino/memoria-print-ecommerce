import { ExternalLink, Eye, Monitor, Smartphone, Tablet } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { LANGUAGE_LABELS } from "@/lib/language";
import { PREVIEW_SOURCE, isPreviewMessage } from "@/lib/site/common";
import type { RenderModel } from "@/lib/site/render-model";
import type { Language } from "@/lib/site/types";
import { cn } from "@/lib/utils";

const DEVICES = [
  { key: "mobile", label: "Celular", width: 390, icon: Smartphone },
  { key: "tablet", label: "Tablet", width: 820, icon: Tablet },
  { key: "desktop", label: "Computador", width: 1280, icon: Monitor },
] as const;

type DeviceKey = (typeof DEVICES)[number]["key"];

/**
 * The page in an iframe at a real screen width (scaled down to fit), so the site's own breakpoints
 * apply. It receives the model of the page, including what is not saved yet, every time it changes,
 * and draws it with the same renderer as the public site.
 */
export function PreviewFrame({
  pageId,
  model,
  activeLanguages,
  focusBlockId,
  note,
}: {
  /** The page the full-screen preview opens. */
  pageId: string;
  /** What to draw; null while it is being loaded. */
  model: RenderModel | null;
  activeLanguages: Language[];
  /** The block being edited, brought into view. */
  focusBlockId?: string | undefined;
  note?: string | undefined;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [device, setDevice] = useState<DeviceKey>("mobile");
  const [language, setLanguage] = useState<Language>("pt");
  const [available, setAvailable] = useState(0);
  const width = DEVICES.find((item) => item.key === device)?.width ?? 390;
  const scale = available > 0 ? Math.min(1, available / width) : 1;
  const height = 720;

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !isPreviewMessage(event.data)) return;
      if (event.data.type === "ready" && event.source === frame.current?.contentWindow) {
        setReady(true);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!ready || !model) return;
    frame.current?.contentWindow?.postMessage(
      { source: PREVIEW_SOURCE, type: "model", model, language, focusBlockId },
      window.location.origin,
    );
  }, [ready, model, language, focusBlockId]);

  const src = `/admin/site/preview/${pageId}`;

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <Eye className="size-5 text-muted-foreground" aria-hidden="true" />
          Pré-visualização
        </h2>
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-azul underline-offset-4 hover:underline"
        >
          <ExternalLink className="size-3.5" aria-hidden />
          Abrir em tela cheia
        </a>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Largura da tela" className="flex gap-1">
          {DEVICES.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={item.key === device}
              aria-label={item.label}
              title={item.label}
              onClick={() => setDevice(item.key)}
              className={cn(
                "flex size-9 items-center justify-center rounded-full border",
                item.key === device
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-foreground hover:bg-accent",
              )}
            >
              <item.icon className="size-4" aria-hidden />
            </button>
          ))}
        </div>
        <div role="group" aria-label="Idioma da pré-visualização" className="flex flex-wrap gap-1">
          {activeLanguages.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === language}
              onClick={() => setLanguage(item)}
              className={cn(
                "min-h-9 rounded-full border px-3 text-xs",
                item === language
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-foreground hover:bg-accent",
              )}
            >
              {LANGUAGE_LABELS[item]}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className="w-full overflow-hidden rounded-xl border border-border bg-areia">
        <div style={{ height: height * scale }} className="relative">
          <iframe
            ref={frame}
            src={src}
            title="Pré-visualização da página"
            style={{
              width,
              height,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
            className="absolute left-0 top-0 border-0"
          />
          {!ready || !model ? (
            <div
              role="status"
              aria-label="Carregando a pré-visualização"
              className="absolute inset-0 space-y-3 bg-areia p-4"
            >
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-40 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          ) : null}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {note ??
          "Mostra o que está escrito, mesmo sem salvar. Os prints do catálogo e algumas imagens ainda vêm do código."}
      </p>
    </section>
  );
}
