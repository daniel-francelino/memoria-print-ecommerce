import { DoodleWave } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import { whatsappUrl } from "@/lib/contact";
import type { CommonTranslation } from "@/lib/i18n/common";
import { localizeBlock, type ImageRef } from "@/lib/site/blocks";
import type { Language, PublishedFair } from "@/lib/site/types";
import { cn } from "@/lib/utils";

/** Where the picture of a library image is (a thumbnail in the preview, the public copy on the site). */
export type PictureOf = (image: ImageRef | null | undefined) => string | null;

type Localized = Record<string, unknown>;

const str = (value: unknown) => (typeof value === "string" ? value : "");

/** Days of an edition, in the visitor's language: «12–14 de dezembro de 2026». */
const fairDates = (fair: PublishedFair, language: Language) => {
  const locale = language === "pt" ? "pt-PT" : language === "es" ? "es-ES" : "en-GB";
  const start = new Date(`${fair.startsOn}T12:00:00`);
  const end = new Date(`${fair.endsOn}T12:00:00`);
  const format = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return fair.startsOn === fair.endsOn ? format.format(start) : format.formatRange(start, end);
};

function Picture({ url, alt, className }: { url: string | null; alt: string; className: string }) {
  return url ? (
    <img src={url} alt={alt} loading="lazy" className={cn("object-cover", className)} />
  ) : (
    <div
      role="img"
      aria-label={alt || "Imagem por escolher"}
      className={cn(
        "flex items-center justify-center bg-areia-escura text-sm text-tinta-suave",
        className,
      )}
    >
      Imagem por escolher
    </div>
  );
}

function Heading({ eyebrow, heading }: { eyebrow?: string; heading: string }) {
  return (
    <>
      {eyebrow ? <p className="font-hand text-2xl text-terracota-escura">{eyebrow}</p> : null}
      {heading ? (
        <h2 className="font-display text-3xl leading-tight font-semibold text-tinta sm:text-4xl">
          {heading}
        </h2>
      ) : null}
    </>
  );
}

function TextSection({ t }: { t: Localized }) {
  const paragraphs = (t["paragraphs"] as string[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-3xl space-y-5">
        <Heading eyebrow={str(t["eyebrow"])} heading={str(t["heading"])} />
        {paragraphs.map((paragraph, index) => (
          <p key={index} className="text-base leading-relaxed text-tinta-suave">
            {paragraph}
          </p>
        ))}
      </FadeIn>
    </section>
  );
}

function ImageText({ t, pictureOf }: { t: Localized; pictureOf: PictureOf }) {
  const right = t["side"] === "right";
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto grid max-w-5xl items-center gap-8 md:grid-cols-2 md:gap-12">
        <Picture
          url={pictureOf(t["image"] as ImageRef | null)}
          alt={str(t["alt"])}
          className={cn("aspect-[4/5] w-full rounded-[2rem]", right && "md:order-2")}
        />
        <div className="space-y-4">
          <Heading heading={str(t["heading"])} />
          <p className="whitespace-pre-line text-base leading-relaxed text-tinta-suave">
            {str(t["text"])}
          </p>
        </div>
      </FadeIn>
    </section>
  );
}

function Gallery({ t, pictureOf }: { t: Localized; pictureOf: PictureOf }) {
  const images = (t["images"] as { image: ImageRef | null; alt: string }[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-6xl space-y-8">
        {str(t["heading"]) ? (
          <div className="text-center">
            <Heading heading={str(t["heading"])} />
          </div>
        ) : null}
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {images.map((item, index) => (
            <li key={index}>
              <Picture
                url={pictureOf(item.image)}
                alt={item.alt}
                className="aspect-square w-full rounded-2xl"
              />
            </li>
          ))}
        </ul>
      </FadeIn>
    </section>
  );
}

function Invite({ t, tc }: { t: Localized; tc: CommonTranslation }) {
  const action = str(t["action"]);
  const href =
    action === "catalog"
      ? "/catalog"
      : whatsappUrl(action === "generic" ? tc.whatsapp.generic : tc.whatsapp.custom);
  const external = action !== "catalog";
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-4xl rounded-[2.5rem] bg-terracota px-8 py-16 text-center text-areia">
        <DoodleWave className="mx-auto w-20 text-areia/70" />
        <h2 className="mt-6 font-display text-3xl leading-tight font-semibold sm:text-4xl">
          {str(t["heading"])}
        </h2>
        {str(t["text"]) ? (
          <p className="mx-auto mt-4 max-w-lg text-areia/85">{str(t["text"])}</p>
        ) : null}
        <a
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="mt-8 inline-block rounded-full bg-areia px-8 py-3.5 text-base font-semibold text-terracota transition-colors hover:bg-areia-clara"
        >
          {str(t["button"])}
        </a>
      </FadeIn>
    </section>
  );
}

function Faq({ t }: { t: Localized }) {
  const items = (t["items"] as { question: string; answer: string }[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-3xl space-y-6">
        <Heading heading={str(t["heading"])} />
        <div className="divide-y divide-borda rounded-2xl border border-borda bg-areia-clara">
          {items.map((item, index) => (
            <details key={index} className="group px-5 py-4">
              <summary className="cursor-pointer list-none font-medium text-tinta marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {item.question}
                  <span
                    aria-hidden
                    className="text-terracota transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-tinta-suave">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </FadeIn>
    </section>
  );
}

function Fairs({
  t,
  fairs,
  language,
}: {
  t: Localized;
  fairs: PublishedFair[];
  language: Language;
}) {
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-4xl space-y-6">
        <Heading heading={str(t["heading"])} />
        {str(t["text"]) ? <p className="text-tinta-suave">{str(t["text"])}</p> : null}
        {fairs.length === 0 ? (
          <p className="rounded-2xl bg-areia-clara px-5 py-6 text-tinta-suave">{str(t["empty"])}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {fairs.map((fair) => (
              <li key={fair.id} className="rounded-2xl border border-borda bg-areia-clara p-5">
                <p className="font-hand text-xl text-terracota-escura">
                  {fairDates(fair, language)}
                </p>
                <p className="mt-1 font-display text-xl font-semibold text-tinta">{fair.name}</p>
                {fair.place ? <p className="mt-1 text-sm text-tinta-suave">{fair.place}</p> : null}
                {fair.note[language] ? (
                  <p className="mt-2 text-sm text-tinta-suave">{fair.note[language]}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </FadeIn>
    </section>
  );
}

/**
 * A generic block of a new page (docs/cms-site.md, phase 6), drawn from its content in one
 * language. Everything comes by props (texts, pictures, fairs), so the same components can serve
 * the public site when it is integrated; for now only the preview uses them.
 */
export function GenericBlock({
  type,
  content,
  language,
  tc,
  pictureOf,
  fairs,
}: {
  type: string;
  content: Record<string, unknown>;
  language: Language;
  tc: CommonTranslation;
  pictureOf: PictureOf;
  fairs: PublishedFair[];
}) {
  const t = localizeBlock(type, content, language);
  switch (type) {
    case "textSection":
      return <TextSection t={t} />;
    case "imageText":
      return <ImageText t={t} pictureOf={pictureOf} />;
    case "gallery":
      return <Gallery t={t} pictureOf={pictureOf} />;
    case "invite":
      return <Invite t={t} tc={tc} />;
    case "faq":
      return <Faq t={t} />;
    case "fairs":
      return <Fairs t={t} fairs={fairs} language={language} />;
    default:
      return null;
  }
}

/** The title of a new page, at its top. */
export function GenericPageTitle({ title }: { title: string }) {
  return (
    <header className="px-6 pt-16 pb-4 text-center">
      <h1 className="font-display text-4xl leading-tight font-semibold text-tinta sm:text-5xl">
        {title}
      </h1>
    </header>
  );
}
