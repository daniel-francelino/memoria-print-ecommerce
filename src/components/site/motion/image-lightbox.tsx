import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { preventImageContextMenu, protectedImageStyle } from "@/lib/shared/protected-image";

/**
 * Rendered through a portal to document.body so the fixed overlay always
 * covers the viewport, even though PrintCard's hover animation puts an
 * inline transform on an ancestor (which would otherwise turn `fixed` into
 * a scoped positioning context).
 */
export function ImageLightbox({
  src,
  alt,
  caption,
  closeLabel,
  onClose,
}: {
  src: string;
  alt: string;
  caption?: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const shouldReduceMotion = useReducedMotion();
  const overlayInitial = shouldReduceMotion ? false : { opacity: 0 };
  const figureInitial = shouldReduceMotion ? false : { opacity: 0, scale: 0.96 };

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={overlayInitial}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-tinta/85 p-6 sm:p-10"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={alt}
      >
        <motion.figure
          initial={figureInitial}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.2 }}
          className="relative max-h-full max-w-full"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="relative inline-block max-h-[85vh] max-w-full">
            <img
              src={src}
              alt={alt}
              draggable={false}
              onContextMenu={preventImageContextMenu}
              style={protectedImageStyle}
              className="max-h-[85vh] max-w-full rounded-lg object-contain shadow-2xl"
            />
            <span className="absolute bottom-3 right-3 rounded-md bg-tinta/60 px-2 py-1 font-sans text-xs font-medium tracking-wide text-areia backdrop-blur-sm">
              Memoria Print
            </span>
          </div>
          {caption && (
            <figcaption className="mt-3 text-center font-display text-lg text-areia">
              {caption}
            </figcaption>
          )}
        </motion.figure>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-areia text-tinta transition-colors hover:bg-areia-clara sm:right-8 sm:top-8"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
