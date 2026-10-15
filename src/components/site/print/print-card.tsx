import { useState } from "react";
import { motion, type Variants } from "motion/react";
import { FadeIn } from "@/components/site/motion/fade-in";
import { ImageLightbox } from "@/components/site/motion/image-lightbox";
import { preventImageContextMenu, protectedImageStyle } from "@/lib/shared/protected-image";
import type { Language } from "@/lib/shared/language";
import type { CollectionPrint } from "@/lib/shared/content/collections-types";

const liftVariants: Variants = {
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
  /** Lets people click the artwork to see it larger (used on /catalog). */
  enableLightbox?: boolean;
  /** Required when enableLightbox is true. */
  closeLabel?: string;
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const alt = print.alt[language];

  // Just the print itself, at its own natural aspect ratio (print.format) —
  // no frame treatment.
  const art = (
    <motion.div
      variants={liftVariants}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}
      className="overflow-hidden rounded-2xl"
    >
      <img
        src={print.image}
        alt={alt}
        width={print.format.width}
        height={print.format.height}
        loading="lazy"
        decoding="async"
        draggable={false}
        onContextMenu={preventImageContextMenu}
        style={{
          aspectRatio: `${print.format.width} / ${print.format.height}`,
          ...protectedImageStyle,
        }}
        className="w-full object-cover"
      />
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
              {art}
            </button>
          ) : (
            art
          )}
          <h3 className="mt-4 font-display text-lg font-semibold text-tinta">
            {print.title[language]}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-tinta-suave">{print.text[language]}</p>
          <a
            href={ctaHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block text-sm font-semibold text-terracota underline decoration-amarelo decoration-2 underline-offset-4 transition-colors hover:text-terracota-escura"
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
