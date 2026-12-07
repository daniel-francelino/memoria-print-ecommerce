import { Minus, Plus, RotateCcw } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { altOf } from "@/components/site/shop/image-source";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/shared/ui/dialog";
import { preventImageContextMenu, protectedImageStyle } from "@/lib/shared/protected-image";
import type { ShopImage } from "@/lib/site/shop/catalog-types";

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const BUTTON_STEP = 0.5;
const WHEEL_SENSITIVITY = 0.002;
const KEY_PAN_STEP = 40;

type Point = { x: number; y: number };
type View = { scale: number; x: number; y: number };

const INITIAL_VIEW: View = { scale: MIN_SCALE, x: 0, y: 0 };

const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

const clampView = (view: View, width: number, height: number): View => {
  if (view.scale <= MIN_SCALE) return INITIAL_VIEW;
  const limitX = (width * (view.scale - 1)) / 2;
  const limitY = (height * (view.scale - 1)) / 2;
  return {
    scale: view.scale,
    x: Math.min(limitX, Math.max(-limitX, view.x)),
    y: Math.min(limitY, Math.max(-limitY, view.y)),
  };
};

const distanceOf = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function ZoomStage({ image, name }: { image: ShopImage; name: string }) {
  const texts = useShopTexts().pdp;
  const language = useShopLanguage();
  const [view, setView] = useState<View>(INITIAL_VIEW);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const pinchDistance = useRef(0);

  const apply = useCallback(
    (change: (current: View) => View) => {
      setView((current) => {
        const rect = stage?.getBoundingClientRect();
        const next = change(current);
        return rect ? clampView(next, rect.width, rect.height) : next;
      });
    },
    [stage],
  );

  const zoomBy = useCallback(
    (factor: number) => apply((v) => ({ ...v, scale: clampScale(v.scale * factor) })),
    [apply],
  );
  const zoomStep = (delta: number) => apply((v) => ({ ...v, scale: clampScale(v.scale + delta) }));

  useEffect(() => {
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomBy(Math.exp(-event.deltaY * WHEEL_SENSITIVITY));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [stage, zoomBy]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchDistance.current = a && b ? distanceOf(a, b) : 0;
    }
  };

  const pinch = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return;
    const distance = distanceOf(a, b);
    const ratio = pinchDistance.current > 0 ? distance / pinchDistance.current : 1;
    zoomBy(ratio);
    pinchDistance.current = distance;
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, current);
    if (pointers.current.size === 2) {
      pinch();
      return;
    }
    const dx = current.x - previous.x;
    const dy = current.y - previous.y;
    apply((v) => (v.scale > MIN_SCALE ? { ...v, x: v.x + dx, y: v.y + dy } : v));
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    pinchDistance.current = 0;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const pan = (dx: number, dy: number) => {
      event.preventDefault();
      apply((v) => (v.scale > MIN_SCALE ? { ...v, x: v.x + dx, y: v.y + dy } : v));
    };
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomStep(BUTTON_STEP);
    } else if (event.key === "-") {
      event.preventDefault();
      zoomStep(-BUTTON_STEP);
    } else if (event.key === "0") {
      event.preventDefault();
      setView(INITIAL_VIEW);
    } else if (event.key === "ArrowLeft") pan(KEY_PAN_STEP, 0);
    else if (event.key === "ArrowRight") pan(-KEY_PAN_STEP, 0);
    else if (event.key === "ArrowUp") pan(0, KEY_PAN_STEP);
    else if (event.key === "ArrowDown") pan(0, -KEY_PAN_STEP);
  };

  const zoomed = view.scale > MIN_SCALE;
  const buttonClass =
    "inline-flex size-11 items-center justify-center rounded-full border border-borda bg-areia text-tinta transition-colors hover:bg-areia-clara disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={setStage}
        role="group"
        tabIndex={0}
        aria-label={texts.zoomTitle}
        aria-describedby="zoom-hint"
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        className={`flex h-[70dvh] touch-none select-none items-center justify-center overflow-hidden rounded-md bg-areia-clara focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracota ${
          zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
        }`}
      >
        <img
          src={image.url}
          alt={altOf(image, language, name)}
          draggable={false}
          onContextMenu={preventImageContextMenu}
          style={{
            ...protectedImageStyle,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
          className="max-h-full max-w-full object-contain will-change-transform"
        />
      </div>
      <p id="zoom-hint" className="sr-only">
        {texts.zoomHint}
      </p>
      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => zoomStep(-BUTTON_STEP)}
          disabled={view.scale <= MIN_SCALE}
          aria-label={texts.zoomOut}
          className={buttonClass}
        >
          <Minus className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setView(INITIAL_VIEW)}
          disabled={!zoomed}
          aria-label={texts.zoomReset}
          className={buttonClass}
        >
          <RotateCcw className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => zoomStep(BUTTON_STEP)}
          disabled={view.scale >= MAX_SCALE}
          aria-label={texts.zoomIn}
          className={buttonClass}
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function ZoomableImage({
  image,
  name,
  children,
}: {
  image: ShopImage;
  name: string;
  children: ReactNode;
}) {
  const texts = useShopTexts().pdp;
  return (
    <Dialog>
      <DialogTrigger
        aria-label={texts.zoomOpen}
        className="block w-full cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracota"
      >
        {children}
      </DialogTrigger>
      <DialogContent closeLabel={texts.zoomClose} className="max-w-4xl bg-areia">
        <DialogTitle className="sr-only">{texts.zoomTitle}</DialogTitle>
        <DialogDescription className="sr-only">{name}</DialogDescription>
        <ZoomStage image={image} name={name} />
      </DialogContent>
    </Dialog>
  );
}
