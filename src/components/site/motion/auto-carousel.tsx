import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

const INTERVAL_MS = 4500;
const TRANSITION_SECONDS = 1.1;

export interface CarouselImage {
  src: string;
  alt: string;
}

/**
 * Slowly cross-fades through `images`, one at a time, looping forever.
 * Content still advances under prefers-reduced-motion (dots + image swap
 * stay useful), just instantly instead of via a fade.
 */
export function AutoCarousel({
  images,
  className = "",
}: {
  images: CarouselImage[];
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (images.length <= 1) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % images.length), INTERVAL_MS);
    return () => clearInterval(id);
  }, [images.length]);

  const current = images[index];
  if (!current) return null;

  return (
    <div
      className={`relative overflow-hidden rounded-[2.5rem] shadow-[0_30px_60px_-25px] shadow-argila/40 ${className}`}
    >
      <AnimatePresence mode="wait">
        <motion.img
          key={current.src}
          src={current.src}
          alt={current.alt}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: shouldReduceMotion ? 0 : TRANSITION_SECONDS, ease: "easeInOut" }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </AnimatePresence>
      {images.length > 1 && (
        <div className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 gap-1.5">
          {images.map((image, i) => (
            <span
              key={image.src}
              className={`h-1.5 rounded-full transition-all duration-500 ${
                i === index ? "w-5 bg-areia" : "w-1.5 bg-areia/50"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
