import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { RichTextView, type RichTextContext } from "@/components/site/render/rich-text";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/shared/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/shared/ui/dialog";
import { cn } from "@/lib/shared/utils";
import type { ShopComparisonBlock, ShopRichBlock } from "@/lib/site/shop/catalog-types";
import { blockDoc, blockText, pictureLookup } from "@/lib/site/shop/block-view";
import { descriptionLinkResolver } from "@/lib/site/shop/product-description";
import type { RichDoc } from "@/lib/shared/content/richtext";

const NO_PICTURE = () => null;

const useRichContext = (doc: RichDoc | null): RichTextContext => {
  const language = useShopLanguage();
  return useMemo(
    () => ({
      resolve: descriptionLinkResolver(language),
      pictureOf: doc ? pictureLookup(doc) : NO_PICTURE,
    }),
    [language, doc],
  );
};

export function ProductDetailsBlock({ block }: { block: ShopRichBlock }) {
  const language = useShopLanguage();
  const doc = useMemo(() => blockDoc(block.body, language), [block.body, language]);
  const ctx = useRichContext(doc);
  if (!doc) return null;
  const title = blockText(block.title, language);
  return (
    <section className="border-t border-borda pt-6">
      {title ? <h2 className="font-display text-xl text-tinta">{title}</h2> : null}
      <RichTextView doc={doc} ctx={ctx} checklist className="[&>*:first-child]:mt-2" />
    </section>
  );
}

export function LearnMoreDialog({ block }: { block: ShopRichBlock }) {
  const language = useShopLanguage();
  const texts = useShopTexts().productBlocks;
  const doc = useMemo(() => blockDoc(block.body, language), [block.body, language]);
  const ctx = useRichContext(doc);
  if (!doc) return null;
  const title = blockText(block.title, language) || texts.learnMoreLink;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="w-fit cursor-pointer rounded-sm text-sm font-medium text-tinta underline underline-offset-4 hover:text-terracota-escura focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracota"
        >
          {texts.learnMoreLink}
        </button>
      </DialogTrigger>
      <DialogContent
        closeLabel={texts.close}
        className="h-[calc(100dvh-1.5rem)] max-w-4xl border-borda bg-areia p-5 sm:p-10"
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="font-display text-2xl leading-tight text-tinta sm:text-4xl">
            {title}
          </DialogTitle>
          <DialogDescription className="sr-only">{texts.learnMoreDescription}</DialogDescription>
        </DialogHeader>
        <RichTextView doc={doc} ctx={ctx} className="[&>*:first-child]:mt-0" />
      </DialogContent>
    </Dialog>
  );
}

function ComparisonColumn({ column }: { column: ShopComparisonBlock["columns"][number] }) {
  const language = useShopLanguage();
  const doc = useMemo(() => blockDoc(column.bullets, language), [column.bullets, language]);
  const ctx = useRichContext(doc);
  const heading = blockText(column.heading, language);
  const note = blockText(column.note, language);
  return (
    <div className="relative flex min-h-72 flex-col justify-between gap-6 overflow-hidden rounded-lg bg-areia-escura p-5">
      {column.image ? (
        <img
          src={column.image.url}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
      <div className="absolute inset-0 bg-areia/75" aria-hidden="true" />
      <div className="relative">
        <h3 className="border-b border-tinta pb-2 font-display text-2xl text-tinta">{heading}</h3>
        <RichTextView doc={doc} ctx={ctx} checklist className="text-sm [&>*:first-child]:mt-3" />
      </div>
      {note ? (
        <p className="relative border-l-2 border-tinta pl-3 text-sm text-tinta">{note}</p>
      ) : null}
    </div>
  );
}

const COLUMNS_CLASS: Record<number, string> = {
  1: "sm:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
};

export function ProductComparison({ block }: { block: ShopComparisonBlock }) {
  const language = useShopLanguage();
  const texts = useShopTexts().productBlocks;
  if (block.columns.length === 0) return null;
  const title = blockText(block.title, language) || texts.comparisonFallbackTitle;
  const subtitle = blockText(block.subtitle, language);
  const columns = block.columns.slice(0, 3);
  return (
    <Collapsible defaultOpen={false} className="group rounded-lg border border-borda bg-areia">
      <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-lg p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracota">
        <span className="flex flex-col">
          <span className="font-semibold text-tinta">{title}</span>
          {subtitle ? <span className="text-sm text-tinta-suave">{subtitle}</span> : null}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 text-tinta transition-transform group-data-[state=open]:rotate-180"
        />
        <span className="sr-only group-data-[state=open]:hidden">
          {texts.comparisonExpand(title)}
        </span>
        <span className="sr-only group-data-[state=closed]:hidden">
          {texts.comparisonCollapse(title)}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div
          className={cn(
            "grid grid-cols-1 gap-3 p-4 pt-0",
            COLUMNS_CLASS[columns.length] ?? COLUMNS_CLASS[3],
          )}
        >
          {columns.map((column, index) => (
            <ComparisonColumn key={index} column={column} />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
