import { ScanBarcode } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";

/** The browser barcode API is not in the TypeScript DOM types yet. */
type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = {
  new (options?: { formats: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

const FORMATS = ["qr_code", "code_128", "code_39", "ean_13", "ean_8", "upc_a", "upc_e", "itf"];

const detectorCtor = () =>
  typeof window === "undefined"
    ? undefined
    : (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;

/** True when this browser can read codes from the camera (Chrome and Edge on Android and desktop). */
export const canScanWithCamera = () =>
  detectorCtor() !== undefined &&
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function";

const SAME_CODE_PAUSE_MS = 2000;

/**
 * Reads the SKU (barcode or QR) of articles with the camera and keeps reading until closed, so several pieces can
 * be added in a row. `onCode` answers with a short message saying what happened (added, not found…). The same code
 * is ignored for two seconds, so holding the camera still does not add the piece again and again.
 */
export function PosScanner({
  open,
  onClose,
  onCode,
}: {
  open: boolean;
  onClose: () => void;
  onCode: (code: string) => Promise<string>;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onCodeRef = useRef(onCode);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!open) return;
    const Ctor = detectorCtor();
    if (!Ctor) {
      setError("Este navegador não lê códigos com a câmera. Use a pesquisa ou um leitor.");
      return;
    }

    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;
    let last = { code: "", at: 0 };
    let busy = false;
    setError(null);
    setMessage(null);

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const supported = (await Ctor.getSupportedFormats?.()) ?? FORMATS;
        const detector = new Ctor({ formats: FORMATS.filter((f) => supported.includes(f)) });

        timer = window.setInterval(() => {
          if (busy || video.readyState < 2) return;
          busy = true;
          detector
            .detect(video)
            .then(async (codes) => {
              const value = codes[0]?.rawValue?.trim();
              if (!value) return;
              const now = Date.now();
              if (value === last.code && now - last.at < SAME_CODE_PAUSE_MS) return;
              last = { code: value, at: now };
              navigator.vibrate?.(60);
              setMessage(await onCodeRef.current(value));
            })
            .catch(() => undefined)
            .finally(() => {
              busy = false;
            });
        }, 250);
      } catch (cause) {
        const denied = cause instanceof DOMException && cause.name === "NotAllowedError";
        setError(
          denied
            ? "Sem permissão para usar a câmera. Permita o acesso nas configurações do navegador."
            : "Não foi possível abrir a câmera.",
        );
      }
    })();

    return () => {
      stopped = true;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <ScanBarcode className="size-5 text-muted-foreground" aria-hidden="true" />
            Ler código
          </DialogTitle>
          <DialogDescription>
            Aponte a câmera ao código do artigo. Cada leitura acrescenta uma unidade ao carrinho.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <p role="alert" className="rounded-xl border border-terracota p-3 text-sm">
            {error}
          </p>
        ) : (
          <div className="relative overflow-hidden rounded-xl bg-tinta">
            <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-areia"
            />
          </div>
        )}

        <p role="status" className="min-h-6 text-center text-sm text-foreground">
          {message}
        </p>

        <DialogFooter>
          <Button type="button" size="lg" onClick={onClose}>
            <ScanBarcode aria-hidden="true" />
            Concluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
