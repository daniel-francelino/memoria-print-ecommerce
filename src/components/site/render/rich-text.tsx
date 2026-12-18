import type { ReactNode } from "react";
import type { Link, ResolvedLink } from "@/lib/shared/content/link";
import type { RichAccent, RichDoc, RichMark, RichNode } from "@/lib/shared/content/richtext";
import { cn } from "@/lib/shared/utils";

const MARKER: Record<RichAccent, string> = {
  terracota: "bg-terracota/20",
  azul: "bg-azul/20",
  cacto: "bg-cacto/20",
  amarelo: "bg-amarelo/40",
  argila: "bg-argila/25",
};

const ACCENT_TEXT: Record<string, string> = {
  terracota: "text-terracota-escura",
  azul: "text-azul",
  cacto: "text-cacto",
  argila: "text-argila",
  amarelo: "text-argila",
};

const ALIGN: Record<string, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

export type RichTextContext = {
  resolve: (link: Link | null | undefined) => ResolvedLink | null;
  pictureOf: (image: { versionId: string } | null | undefined) => string | null;
};

function applyMark(
  mark: RichMark,
  children: ReactNode,
  key: string,
  ctx: RichTextContext,
): ReactNode {
  switch (mark.type) {
    case "bold":
      return <strong key={key}>{children}</strong>;
    case "italic":
      return <em key={key}>{children}</em>;
    case "underline":
      return <u key={key}>{children}</u>;
    case "strike":
      return <s key={key}>{children}</s>;
    case "code":
      return (
        <code key={key} className="rounded bg-areia-escura px-1.5 py-0.5 text-[0.9em]">
          {children}
        </code>
      );
    case "note":
      return (
        <span key={key} className="font-hand text-[1.3em] text-terracota-escura">
          {children}
        </span>
      );
    case "marker": {
      const color = mark.attrs?.color;
      return (
        <mark
          key={key}
          className={cn("rounded px-1 text-inherit", color ? MARKER[color] : MARKER.amarelo)}
        >
          {children}
        </mark>
      );
    }
    case "accent": {
      const color = mark.attrs?.color;
      return (
        <span key={key} className={color ? ACCENT_TEXT[color] : undefined}>
          {children}
        </span>
      );
    }
    case "link": {
      const resolved = ctx.resolve(mark.attrs?.data);
      if (!resolved) return <span key={key}>{children}</span>;
      return (
        <a
          key={key}
          href={resolved.href}
          {...(resolved.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="font-medium text-terracota-escura underline decoration-amarelo decoration-2 underline-offset-4 hover:text-terracota"
        >
          {children}
        </a>
      );
    }
  }
}

const CHECKLIST =
  "list-none pl-0 [&>li]:flex [&>li]:gap-2 [&>li]:before:mt-0.5 [&>li]:before:font-bold [&>li]:before:text-cacto [&>li]:before:content-['✓']";

function Node({
  node,
  ctx,
  path,
  checklist,
}: {
  node: RichNode;
  ctx: RichTextContext;
  path: string;
  checklist: boolean;
}) {
  const children = (node.content ?? []).map((child, index) => (
    <Node key={index} node={child} ctx={ctx} path={`${path}.${index}`} checklist={checklist} />
  ));
  const align = ALIGN[String(node.attrs?.["textAlign"] ?? "")] ?? "";

  switch (node.type) {
    case "text": {
      let out: ReactNode = node.text ?? "";
      (node.marks ?? []).forEach((mark, index) => {
        out = applyMark(mark, out, `${path}.m${index}`, ctx);
      });
      return <>{out}</>;
    }
    case "hardBreak":
      return <br />;
    case "horizontalRule":
      return <hr className="my-8 border-borda" />;
    case "paragraph":
      return (
        <p className={cn("my-4 text-base leading-relaxed text-tinta-suave", align)}>
          {children.length > 0 ? children : <br />}
        </p>
      );
    case "heading": {
      const level = Number(node.attrs?.["level"]);
      return level === 3 ? (
        <h3 className={cn("mt-8 mb-3 font-display text-2xl font-semibold text-tinta", align)}>
          {children}
        </h3>
      ) : (
        <h2
          className={cn(
            "mt-10 mb-4 font-display text-3xl leading-tight font-semibold text-tinta",
            align,
          )}
        >
          {children}
        </h2>
      );
    }
    case "blockquote":
      return (
        <blockquote className="my-6 border-l-4 border-terracota pl-5 font-display text-xl italic text-tinta [&_p]:my-2 [&_p]:text-tinta">
          {children}
        </blockquote>
      );
    case "bulletList":
      return (
        <ul
          className={cn(
            "my-4 space-y-1.5 text-tinta-suave",
            checklist ? CHECKLIST : "list-disc pl-6 marker:text-terracota",
          )}
        >
          {children}
        </ul>
      );
    case "orderedList":
      return (
        <ol className="my-4 list-decimal space-y-1.5 pl-6 text-tinta-suave marker:text-terracota">
          {children}
        </ol>
      );
    case "listItem":
      return <li className="[&_p]:my-1">{children}</li>;
    case "imageText": {
      const url = ctx.pictureOf({ versionId: String(node.attrs?.["versionId"] ?? "") });
      const alt = String(node.attrs?.["alt"] ?? "");
      const right = node.attrs?.["side"] === "right";
      return (
        <div className="my-8 grid items-center gap-6 md:grid-cols-2 md:gap-10">
          <div className={cn(right && "md:order-2")}>
            {url ? (
              <img src={url} alt={alt} loading="lazy" className="w-full rounded-2xl" />
            ) : (
              <div
                role="img"
                aria-label={alt || "Imagem por escolher"}
                className="flex aspect-video items-center justify-center rounded-2xl bg-areia-escura text-sm text-tinta-suave"
              >
                Imagem indisponível
              </div>
            )}
          </div>
          <div className={cn(right && "md:order-1")}>{children}</div>
        </div>
      );
    }
    case "image": {
      const url = ctx.pictureOf({ versionId: String(node.attrs?.["versionId"] ?? "") });
      const alt = String(node.attrs?.["alt"] ?? "");
      const where = String(node.attrs?.["align"] ?? "center");
      return url ? (
        <figure
          className={cn(
            "my-6",
            where === "center" ? "mx-auto" : where === "right" ? "ml-auto" : "",
          )}
        >
          <img src={url} alt={alt} loading="lazy" className="max-h-[32rem] w-auto rounded-2xl" />
        </figure>
      ) : (
        <div
          role="img"
          aria-label={alt || "Imagem por escolher"}
          className="my-6 flex aspect-video items-center justify-center rounded-2xl bg-areia-escura text-sm text-tinta-suave"
        >
          Imagem indisponível
        </div>
      );
    }
  }
}

export function RichTextView({
  doc,
  ctx,
  className,
  checklist = false,
}: {
  doc: RichDoc | null | undefined;
  ctx: RichTextContext;
  className?: string;
  checklist?: boolean;
}) {
  if (!doc) return null;
  return (
    <div className={cn("rich-text", className)}>
      {doc.content.map((node, index) => (
        <Node key={index} node={node} ctx={ctx} path={String(index)} checklist={checklist} />
      ))}
    </div>
  );
}
