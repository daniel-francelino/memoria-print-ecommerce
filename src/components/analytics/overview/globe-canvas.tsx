import { useEffect, useRef } from "react";
import type { Globe, Marker } from "cobe";
import type { GlobeMarker } from "@/lib/analytics/overview/globe-markers";

type Rgb = [number, number, number];

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const MAX_DEVICE_PIXEL_RATIO = 2;
const ROTATION_STEP = 0.004;
const START_PHI = 0;
const THETA = 0.25;
const MAP_SAMPLES = 16000;
const MAP_BRIGHTNESS = 2;
const MAP_FADE = 0.3;
const CHANNEL_MAX = 255;
const HEX_SHORT_LENGTH = 3;
const HEX_LONG_LENGTH = 6;
const HEX_RADIX = 16;
const MARKER_ELEVATION = 0.02;

const Token = {
  Surface: "--areia-escura",
  Land: "--muted-foreground",
  Marker: "--primary",
  Glow: "--background",
} as const;

const FALLBACK: Record<(typeof Token)[keyof typeof Token], Rgb> = {
  [Token.Surface]: [0.929, 0.89, 0.827],
  [Token.Land]: [0.478, 0.361, 0.259],
  [Token.Marker]: [0.722, 0.212, 0.137],
  [Token.Glow]: [0.961, 0.937, 0.906],
};

const rgbOfHex = (value: string): Rgb | null => {
  const digits = value.trim().replace(/^#/, "");
  const full =
    digits.length === HEX_SHORT_LENGTH
      ? digits
          .split("")
          .map((char) => char + char)
          .join("")
      : digits;
  if (full.length !== HEX_LONG_LENGTH || !/^[0-9a-f]+$/i.test(full)) return null;
  const channel = (start: number) =>
    parseInt(full.slice(start, start + 2), HEX_RADIX) / CHANNEL_MAX;
  return [channel(0), channel(2), channel(4)];
};

const tokenColorOf = (token: (typeof Token)[keyof typeof Token]): Rgb => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token);
  return rgbOfHex(raw) ?? FALLBACK[token];
};

const cobeMarkersOf = (markers: readonly GlobeMarker[]): Marker[] =>
  markers.map((marker) => ({ location: marker.location, size: marker.size }));

export default function GlobeCanvas({
  markers,
  onUnavailable,
}: {
  markers: readonly GlobeMarker[];
  onUnavailable: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const globeRef = useRef<Globe | null>(null);
  const markersRef = useRef(markers);
  const unavailableRef = useRef(onUnavailable);

  useEffect(() => {
    unavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  useEffect(() => {
    markersRef.current = markers;
    globeRef.current?.update({ markers: cobeMarkersOf(markers) });
  }, [markers]);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!context) {
      unavailableRef.current();
      return;
    }
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    let disposed = false;
    let onScreen = true;
    let frame = 0;
    let phi = START_PHI;

    const sizeOf = () => Math.max(1, Math.round(box.clientWidth));
    const ratioOf = () => Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    const running = () => !disposed && onScreen && !document.hidden;

    const step = () => {
      frame = 0;
      const globe = globeRef.current;
      if (!globe || !running()) return;
      phi += ROTATION_STEP;
      globe.update({ phi });
      frame = requestAnimationFrame(step);
    };

    const sync = () => {
      if (reduced) return;
      if (running() && frame === 0 && globeRef.current) frame = requestAnimationFrame(step);
      if (!running() && frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const resize = () => {
      const size = sizeOf();
      globeRef.current?.update({
        width: size,
        height: size,
        devicePixelRatio: ratioOf(),
        phi,
      });
    };

    const release = () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      globeRef.current?.destroy();
      globeRef.current = null;
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      release();
      unavailableRef.current();
    };

    const resizeObserver = new ResizeObserver(resize);
    const visibilityObserver = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      sync();
    });

    canvas.addEventListener("webglcontextlost", onContextLost);
    document.addEventListener("visibilitychange", sync);

    import("cobe")
      .then(({ default: createGlobe }) => {
        if (disposed) return;
        const size = sizeOf();
        globeRef.current = createGlobe(canvas, {
          width: size,
          height: size,
          devicePixelRatio: ratioOf(),
          phi,
          theta: THETA,
          mapSamples: MAP_SAMPLES,
          mapBrightness: MAP_BRIGHTNESS,
          mapFade: MAP_FADE,
          shading: 0,
          dark: 0,
          diffuse: 1,
          baseColor: tokenColorOf(Token.Surface),
          mapColor: tokenColorOf(Token.Land),
          markerColor: tokenColorOf(Token.Marker),
          glowColor: tokenColorOf(Token.Glow),
          markerElevation: MARKER_ELEVATION,
          markers: cobeMarkersOf(markersRef.current),
        });
        resizeObserver.observe(box);
        visibilityObserver.observe(box);
        sync();
      })
      .catch(() => {
        if (!disposed) unavailableRef.current();
      });

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      document.removeEventListener("visibilitychange", sync);
      release();
    };
  }, []);

  return (
    <div ref={boxRef} className="mx-auto aspect-square w-full max-w-md rounded-2xl bg-areia-clara">
      <canvas ref={canvasRef} aria-hidden="true" className="size-full" />
    </div>
  );
}
