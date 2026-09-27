import { useState } from "react";
import { motion, type Variants } from "motion/react";
import { FadeIn } from "@/components/motion/fade-in";
import { ImageLightbox } from "@/components/motion/image-lightbox";
import type { Language } from "@/lib/language";
import type { CollectionPrint } from "@/data/collections/types";

const frameVariants: Variants = {
  rest: { y: 0 },
  hover: { y: -6 },
};

export function PrintCard({
  print,
  language,
  ctaHref,
  ctaLabel,
  rotateClass = "",
  delay = 0,
  enableLightbox = false,
  closeLabel,
}: {
  print: CollectionPrint;
  language: Language;
  ctaHref: string;
  ctaLabel: string;
  rotateClass?: string;
  delay?: number;
  /** Lets people click the framed artwork to see it larger (used on /catalog). */
  enableLightbox?: boolean;
  /** Required when enableLightbox is true. */
  closeLabel?: string;
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const alt = print.alt[language];

  // A real picture frame: a thick, square-cornered band sitting directly
  // against the artwork (no rounded corners, no mat). It's built with
  // padding + background rather than a CSS border so paper-grain's texture
  // (an absolutely-positioned ::before covering the whole padding-box) has
  // somewhere to show — the image wrapper below is stacked above it with
  // z-10, so the grain only reads on the frame band, not over the art.
  //
  // Two flat (unblurred, on-brand with the site's hard sticker-shadows)
  // inset shadows fake a light source from the top-left across the band
  // itself — areia for the catch-light edge, tinta for the shadow edge —
  // instead of one flat, evenly-lit rectangle. The inner wrapper repeats
  // that same light/dark split as a thin 2px bevel border (the groove
  // where a mat or glass would meet the print), plus a soft inset shadow
  // for the frame's lip casting shadow onto the print itself.
  const framedArt = (
    <motion.div
      variants={frameVariants}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}
      className="paper-grain relative bg-argila p-3 shadow-[inset_3px_3px_0_rgba(245,239,231,0.35),inset_-3px_-3px_0_rgba(70,48,31,0.3),6px_8px_0_0_rgba(181,109,42,0.25)]"
    >
      <div
        className="relative z-10 overflow-hidden border-2 shadow-[inset_0_0_16px_rgba(70,48,31,0.45)]"
        style={{
          borderTopColor: "rgba(245,239,231,0.55)",
          borderLeftColor: "rgba(245,239,231,0.45)",
          borderBottomColor: "rgba(70,48,31,0.45)",
          borderRightColor: "rgba(70,48,31,0.35)",
        }}
      >
        <img
          src={print.image}
          alt={alt}
          width={print.format.width}
          height={print.format.height}
          loading="lazy"
          style={{ aspectRatio: `${print.format.width} / ${print.format.height}` }}
          className="w-full object-cover"
        />
      </div>
    </motion.div>
  );

  // The static tilt (rotateClass) lives on this plain wrapper — never on a
  // motion-animated element, since Motion's inline transform would silently
  // override a Tailwind `rotate-*` class on the same node.
  return (
    <div className={rotateClass}>
      <FadeIn delay={delay}>
        <motion.article initial="rest" animate="rest" whileHover="hover">
          {enableLightbox ? (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="block w-full cursor-zoom-in text-left"
            >
              {framedArt}
            </button>
          ) : (
            framedArt
          )}
          <h3 className="mt-6 font-display text-2xl font-semibold text-tinta">
            {print.title[language]}
          </h3>
          <p className="mt-2 leading-relaxed text-tinta-suave">{print.text[language]}</p>
          <a
            href={ctaHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block text-sm font-semibold text-terracota underline decoration-amarelo decoration-2 underline-offset-4 transition-colors hover:text-terracota-escura"
          >
            {ctaLabel}
          </a>
        </motion.article>
      </FadeIn>
      {enableLightbox && lightboxOpen && (
        <ImageLightbox
          src={print.image}
          alt={alt}
          caption={print.title[language]}
          closeLabel={closeLabel ?? ""}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
