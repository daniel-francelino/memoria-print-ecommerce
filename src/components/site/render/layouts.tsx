import { ChevronDown, Instagram, Mail, Menu, X } from "lucide-react";
import { useState } from "react";
import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";
import { WhatsAppIcon } from "@/components/shared/icons/whatsapp-icon";
import { LanguageSwitcher } from "@/components/site/layout/language-switcher";
import { MotionLink } from "@/components/site/motion/motion-link";
import { ShopAccountLink, ShopBagLink } from "@/components/site/shop/shop-header-links";
import { siteFocusRingClass } from "@/components/site/shop/shop-styles";
import type { BlockContent } from "@/lib/shared/content/blocks";
import type { RenderLayout, RenderMenuItem } from "@/lib/shared/content/render-model";
import type { Language, Translatable } from "@/lib/shared/content/types";
import { formatPhone } from "@/lib/shared/phone";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { copyrightLine } from "@/lib/shared/content/copyright";
import { useRender } from "@/hooks/site/render/use-render";

const LOGO_WIDTH = 740;
const LOGO_HEIGHT = 410;

const text = (value: unknown, language: Language) => {
  const t = value as Translatable | undefined;
  return t?.[language]?.trim() || t?.pt?.trim() || "";
};

type Entry = { id: string; label: string; href: string; newTab: boolean; children: Entry[] };

function useMenu(menuId: unknown): Entry[] {
  const { site, language, resolve } = useRender();
  const items: RenderMenuItem[] = typeof menuId === "string" ? (site.menus[menuId] ?? []) : [];
  const entry = (item: RenderMenuItem): Entry | null => {
    const link = resolve(item.link);
    return link
      ? {
          id: item.id,
          label: text(item.label, language),
          href: link.href,
          newTab: link.newTab,
          children: [],
        }
      : null;
  };
  return items
    .filter((item) => !item.parentId)
    .flatMap((root) => {
      const parent = entry(root);
      if (!parent) return [];
      parent.children = items
        .filter((item) => item.parentId === root.id)
        .flatMap((child) => entry(child) ?? []);
      return [parent];
    });
}

function Logo() {
  const { site, resolve } = useRender();
  const home = site.links.homePageId
    ? resolve({ kind: "page", pageId: site.links.homePageId })
    : null;
  return (
    <a href={home?.href ?? "/"} className={cn("flex shrink-0 items-center", siteFocusRingClass)}>
      <img
        src={logoMemoria}
        alt="Memoria Print"
        width={LOGO_WIDTH}
        height={LOGO_HEIGHT}
        className="h-12 w-auto min-w-20 shrink-0 object-contain sm:h-14"
      />
    </a>
  );
}

const linkProps = (entry: { newTab: boolean }) =>
  entry.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {};

function HeaderStandard({ content }: { content: BlockContent }) {
  const { site, language, setLanguage, resolve, preferences } = useRender();
  const [open, setOpen] = useState(false);
  const menu = useMenu(content["menuId"]);
  const cta = resolve(content["ctaLink"] as never);
  const ctaLabel = text(content["ctaLabel"], language);
  const sticky = content["sticky"] !== false;

  return (
    <header
      className={cn(
        "z-50 border-b border-borda/70 bg-areia/90 backdrop-blur-sm",
        sticky ? "sticky top-0" : "relative",
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-3 sm:py-4">
        <Logo />
        <div className="flex items-center gap-1.5 sm:gap-3">
          <nav
            aria-label="Menu principal"
            className="mr-3 hidden items-center gap-8 text-sm font-medium text-tinta-suave md:mr-5 md:flex"
          >
            {menu.map((item) =>
              item.children.length > 0 ? (
                <div key={item.id} className="group relative">
                  <a
                    href={item.href}
                    {...linkProps(item)}
                    className={cn(
                      "inline-flex items-center gap-1 transition-colors hover:text-terracota",
                      siteFocusRingClass,
                    )}
                  >
                    {item.label}
                    <ChevronDown className="size-3.5" aria-hidden />
                  </a>
                  <ul className="invisible absolute left-0 top-full z-10 min-w-48 rounded-2xl border border-borda bg-areia-clara py-2 opacity-0 shadow-[4px_6px_0_0] shadow-argila/25 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                    {item.children.map((child) => (
                      <li key={child.id}>
                        <a
                          href={child.href}
                          {...linkProps(child)}
                          className={cn(
                            "block px-4 py-2 transition-colors hover:bg-areia-escura hover:text-terracota",
                            siteFocusRingClass,
                          )}
                        >
                          {child.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <a
                  key={item.id}
                  href={item.href}
                  {...linkProps(item)}
                  className={cn("transition-colors hover:text-terracota", siteFocusRingClass)}
                >
                  {item.label}
                </a>
              ),
            )}
          </nav>
          {content["languageSwitcher"] !== false
            ? (preferences ?? (
                <LanguageSwitcher
                  language={language}
                  onChange={setLanguage}
                  languages={site.languages.active}
                />
              ))
            : null}
          <ShopAccountLink />
          <ShopBagLink />
          {cta && ctaLabel ? (
            <MotionLink
              href={cta.href}
              {...linkProps(cta)}
              className={siteButtonClass("sm", cn("hidden sm:inline-block", siteFocusRingClass))}
            >
              {ctaLabel}
            </MotionLink>
          ) : null}
          {menu.length > 0 || (cta && ctaLabel) ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? "Fechar o menu" : "Abrir o menu"}
              onClick={() => setOpen((value) => !value)}
              className={cn(
                "flex size-11 items-center justify-center rounded-full border border-borda text-tinta md:hidden",
                siteFocusRingClass,
              )}
            >
              {open ? (
                <X className="size-5" aria-hidden />
              ) : (
                <Menu className="size-5" aria-hidden />
              )}
            </button>
          ) : null}
        </div>
      </div>
      {open ? (
        <nav aria-label="Menu principal" className="border-t border-borda/70 px-6 py-4 md:hidden">
          <ul className="space-y-1">
            {menu.map((item) => (
              <li key={item.id}>
                <a
                  href={item.href}
                  {...linkProps(item)}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "block rounded-xl px-3 py-3 text-base font-medium text-tinta hover:bg-areia-escura",
                    siteFocusRingClass,
                  )}
                >
                  {item.label}
                </a>
                {item.children.length > 0 ? (
                  <ul className="ml-4 border-l border-borda pl-3">
                    {item.children.map((child) => (
                      <li key={child.id}>
                        <a
                          href={child.href}
                          {...linkProps(child)}
                          onClick={() => setOpen(false)}
                          className={cn(
                            "block rounded-xl px-3 py-2.5 text-sm text-tinta-suave hover:bg-areia-escura",
                            siteFocusRingClass,
                          )}
                        >
                          {child.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
            {cta && ctaLabel ? (
              <li className="pt-2">
                <a
                  href={cta.href}
                  {...linkProps(cta)}
                  className={siteButtonClass(
                    "md",
                    cn("block px-5 text-center", siteFocusRingClass),
                  )}
                >
                  {ctaLabel}
                </a>
              </li>
            ) : null}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}

function HeaderMinimal({ content }: { content: BlockContent }) {
  const { site, language, setLanguage } = useRender();
  return (
    <header className="border-b border-borda/70 bg-areia">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-3 sm:py-4">
        <Logo />
        {content["languageSwitcher"] !== false ? (
          <LanguageSwitcher
            language={language}
            onChange={setLanguage}
            languages={site.languages.active}
          />
        ) : null}
      </div>
    </header>
  );
}

function Contacts({ content }: { content: BlockContent }) {
  const { site } = useRender();
  const { whatsapp, email } = site.contacts;
  const instagram = site.social.instagram;
  const row = cn(
    "flex min-h-9 items-center gap-2 text-sm font-medium text-tinta-suave transition-colors hover:text-terracota",
    siteFocusRingClass,
  );
  return (
    <div className="flex flex-col items-center md:items-end">
      {content["showInstagram"] !== false && instagram ? (
        <a href={instagram} target="_blank" rel="noopener noreferrer" className={row}>
          <Instagram className="size-4" aria-hidden />
          {instagram.replace(/\/+$/, "").split("/").pop()}
        </a>
      ) : null}
      {content["showEmail"] !== false && email ? (
        <a href={`mailto:${email}`} className={row}>
          <Mail className="size-4" aria-hidden />
          {email}
        </a>
      ) : null}
      {content["showWhatsapp"] !== false && whatsapp ? (
        <a
          href={`https://wa.me/${whatsapp}`}
          target="_blank"
          rel="noopener noreferrer"
          className={row}
        >
          <WhatsAppIcon className="size-4" />
          {formatPhone(`+${whatsapp}`)}
        </a>
      ) : null}
    </div>
  );
}

function FooterLegalBar({ content, className }: { content: BlockContent; className: string }) {
  const { language, year, footerLegal } = useRender();
  return (
    <div
      className={cn(
        "mx-auto max-w-6xl border-t border-borda/70 text-center text-xs text-tinta-suave",
        className,
      )}
    >
      {footerLegal}
      <p className="mt-2">
        {copyrightLine(content["copyright"] as Translatable | undefined, language, year)}
      </p>
    </div>
  );
}

function FooterColumns({ content }: { content: BlockContent }) {
  const { language } = useRender();
  const columns = (Array.isArray(content["columns"]) ? content["columns"] : []) as {
    title?: unknown;
    menuId?: unknown;
  }[];
  const tagline = text(content["tagline"], language);
  return (
    <footer className="border-t border-borda px-6 py-8 md:py-10">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 md:flex-row md:justify-between">
        <div className="text-center md:text-left">
          <img
            src={logoMemoria}
            alt="Memoria Print"
            width={LOGO_WIDTH}
            height={LOGO_HEIGHT}
            className="mx-auto h-16 w-auto md:mx-0"
          />
          {tagline ? <p className="mt-3 max-w-xs text-sm text-tinta-suave">{tagline}</p> : null}
        </div>
        {columns.map((column, index) => (
          <FooterColumn key={index} title={text(column.title, language)} menuId={column.menuId} />
        ))}
        <Contacts content={content} />
      </div>
      <FooterLegalBar content={content} className="mt-6 pt-4" />
    </footer>
  );
}

function FooterColumn({ title, menuId }: { title: string; menuId: unknown }) {
  const menu = useMenu(menuId);
  if (menu.length === 0) return null;
  return (
    <nav aria-label={title || "Links"} className="text-center md:text-left">
      {title ? <p className="font-display text-lg font-semibold text-tinta">{title}</p> : null}
      <ul className="mt-3 text-sm font-medium text-tinta-suave">
        {menu.map((item) => (
          <li key={item.id}>
            <a
              href={item.href}
              {...linkProps(item)}
              className={cn(
                "inline-flex min-h-9 items-center transition-colors hover:text-terracota",
                siteFocusRingClass,
              )}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function FooterMinimal({ content }: { content: BlockContent }) {
  const { language } = useRender();
  const tagline = text(content["tagline"], language);
  return (
    <footer className="border-t border-borda px-6 py-6">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 text-center md:flex-row md:justify-between md:text-left">
        <div className="flex flex-col items-center gap-2 md:flex-row md:gap-4">
          <img
            src={logoMemoria}
            alt="Memoria Print"
            width={LOGO_WIDTH}
            height={LOGO_HEIGHT}
            className="h-10 w-auto"
          />
          {tagline ? <p className="text-sm text-tinta-suave">{tagline}</p> : null}
        </div>
        <Contacts content={content} />
      </div>
      <FooterLegalBar content={content} className="mt-4 pt-3" />
    </footer>
  );
}

export function LayoutView({ layout }: { layout: RenderLayout }) {
  const content = layout.content as BlockContent;
  switch (layout.component) {
    case "header.standard":
      return <HeaderStandard content={content} />;
    case "header.minimal":
      return <HeaderMinimal content={content} />;
    case "footer.columns":
      return <FooterColumns content={content} />;
    case "footer.minimal":
      return <FooterMinimal content={content} />;
    default:
      return null;
  }
}
