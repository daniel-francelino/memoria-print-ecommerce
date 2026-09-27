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

  // The "frame" (outer band + paper mat) simulates a print hanging in a
  // picture frame; the image keeps its own natural aspect ratio via
  // print.format instead of a fixed crop, since pieces aren't all the same
  // shape.
  const framedArt = (
    <motion.div
      variants={frameVariants}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}
      className="rounded-[1.5rem] bg-argila p-3 shadow-[6px_8px_0_0] shadow-argila/25"
    >
      <div className="paper-grain rounded-[1.1rem] bg-areia-clara p-3">
        <div className="overflow-hidden rounded-md">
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
