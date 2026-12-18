import { Mark, Node, mergeAttributes } from "@tiptap/core";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import Highlight from "@tiptap/extension-highlight";
import Link from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Link2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { MediaPicker } from "@/components/shared/media/media-picker";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import type { Link as SiteLinkValue } from "@/lib/shared/content/link";
import { docText, type RichAccent, type RichDoc } from "@/lib/shared/content/richtext";
import type { Language } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { LinkPicker } from "@/components/cms/menus/link-picker";
import { Toolbar } from "./rich-text-editor-toolbar";

const MARKER_CLASS: Record<RichAccent, string> = {
  terracota: "bg-terracota/20",
  azul: "bg-azul/20",
  cacto: "bg-cacto/20",
  amarelo: "bg-amarelo/40",
  argila: "bg-argila/25",
};

const ACCENT_CLASS: Record<string, string> = {
  terracota: "text-terracota-escura",
  azul: "text-azul",
  cacto: "text-cacto",
  argila: "text-argila",
};

const Marker = Highlight.extend({
  name: "marker",
  addAttributes() {
    return {
      color: {
        default: "amarelo",
        parseHTML: (element: HTMLElement) => element.getAttribute("data-color") ?? "amarelo",
        renderHTML: (attributes: Record<string, unknown>) => ({
          "data-color": String(attributes["color"] ?? "amarelo"),
          class: MARKER_CLASS[(attributes["color"] as RichAccent) ?? "amarelo"],
        }),
      },
    };
  },
}).configure({ multicolor: true });

const AccentText = Mark.create({
  name: "accent",
  addAttributes() {
    return {
      color: {
        default: "terracota",
        parseHTML: (element: HTMLElement) => element.getAttribute("data-accent") ?? "terracota",
        renderHTML: (attributes: Record<string, unknown>) => ({
          "data-accent": String(attributes["color"] ?? "terracota"),
          class: ACCENT_CLASS[String(attributes["color"] ?? "terracota")],
        }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-accent]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", HTMLAttributes, 0];
  },
});

const HandwrittenNote = Mark.create({
  name: "note",
  parseHTML() {
    return [{ tag: "span[data-note]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-note": "",
        class: "font-hand text-[1.3em] text-terracota-escura",
      }),
      0,
    ];
  },
});

const parseJson = (value: string | null) => {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const SiteLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      data: {
        default: null,
        parseHTML: (element: HTMLElement) => parseJson(element.getAttribute("data-link")),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes["data"] ? { "data-link": JSON.stringify(attributes["data"]) } : {},
      },
    };
  },
}).configure({
  openOnClick: false,
  autolink: false,
  linkOnPaste: false,
  isAllowedUri: () => true,
});

const makeImage = (pictureOf: (versionId: string) => string | null) =>
  Node.create({
    name: "image",
    group: "block",
    atom: true,
    draggable: true,
    addAttributes() {
      return {
        versionId: { default: "" },
        alt: { default: "" },
        align: { default: "center" },
      };
    },
    parseHTML() {
      return [{ tag: "img[data-version]" }];
    },
    renderHTML({ node }) {
      return [
        "img",
        {
          "data-version": node.attrs["versionId"],
          src: pictureOf(String(node.attrs["versionId"])) ?? "",
          alt: node.attrs["alt"],
          class: "my-4 max-h-72 rounded-xl border border-borda",
        },
      ];
    },
  });

const makeImageText = (pictureOf: (versionId: string) => string | null) =>
  Node.create({
    name: "imageText",
    group: "block",
    content: "(heading | paragraph | bulletList | orderedList)+",
    isolating: true,
    defining: true,
    draggable: true,
    addAttributes() {
      return {
        versionId: { default: "" },
        alt: { default: "" },
        side: { default: "left" },
      };
    },
    parseHTML() {
      return [{ tag: "div[data-image-text]", contentElement: "[data-image-text-body]" }];
    },
    renderHTML({ node }) {
      return [
        "div",
        {
          "data-image-text": "",
          "data-version": node.attrs["versionId"],
          "data-side": node.attrs["side"],
          class: cn(
            "my-4 flex gap-4 rounded-xl border border-dashed border-borda p-3",
            node.attrs["side"] === "right" && "flex-row-reverse",
          ),
        },
        [
          "img",
          {
            src: pictureOf(String(node.attrs["versionId"])) ?? "",
            alt: node.attrs["alt"],
            contenteditable: "false",
            class: "h-32 w-32 shrink-0 rounded-lg object-cover",
          },
        ],
        ["div", { "data-image-text-body": "", class: "min-w-0 flex-1" }, 0],
      ];
    },
  });

export function RichTextEditor({
  value,
  onChange,
  max,
  language,
  activeLanguages,
  placeholder,
  disabled = false,
  invalid = false,
  pictureOf,
  rememberPicture,
  label,
  images = true,
  imageText = false,
}: {
  value: RichDoc;
  onChange: (doc: RichDoc) => void;
  max: number;
  language: Language;
  activeLanguages: Language[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  pictureOf: (versionId: string) => string | null;
  rememberPicture: (versionId: string, url: string | null) => void;
  label: string;
  images?: boolean;
  imageText?: boolean;
}) {
  const auth = useAuth();
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState<SiteLinkValue | null>(null);
  const [imageOpen, setImageOpen] = useState<"image" | "imageText" | null>(null);

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        codeBlock: false,
        code: false,
        link: false,
      }),
      SiteLink,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Marker,
      AccentText,
      HandwrittenNote,
      makeImage(pictureOf),
      makeImageText(pictureOf),
      CharacterCount.configure({ limit: max }),
      Placeholder.configure({ placeholder: placeholder ?? "Escreva o texto…" }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [max, placeholder],
  );

  const editor = useEditor({
    extensions,
    content: value,
    editable: !disabled,
    immediatelyRender: false,
    onUpdate: ({ editor: current }) => onChange(current.getJSON() as RichDoc),
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-invalid": invalid ? "true" : "false",
        lang: language,
        class: "rich-editor-content min-h-48 px-4 py-3 outline-none",
      },
    },
  });

  if (!editor) {
    return <div className="min-h-64 rounded-xl border border-border bg-card" aria-busy />;
  }

  const chars = editor.storage.characterCount?.characters?.() ?? docText(value).length;

  function openLink() {
    if (!editor) return;
    const current = editor.getAttributes("link")["data"] as SiteLinkValue | undefined;
    setLinkValue(current ?? null);
    setLinkOpen(true);
  }

  function applyLink() {
    if (!editor || !linkValue) return;
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: "#", data: linkValue } as never)
      .run();
    setLinkOpen(false);
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-card",
        invalid ? "border-destructive" : "border-border",
      )}
    >
      <Toolbar
        editor={editor}
        disabled={disabled}
        onLink={openLink}
        onImage={images ? () => setImageOpen("image") : undefined}
        onImageText={imageText ? () => setImageOpen("imageText") : undefined}
      />
      <EditorContent editor={editor} />
      <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
        <span>
          {editor.isActive("image") ? (
            <label className="flex items-center gap-2">
              Texto alternativo da imagem
              <Input
                className="h-8 w-56"
                value={String(editor.getAttributes("image")["alt"] ?? "")}
                maxLength={300}
                onChange={(event) =>
                  editor.chain().updateAttributes("image", { alt: event.target.value }).run()
                }
              />
            </label>
          ) : editor.isActive("imageText") ? (
            <span className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                Texto alternativo da imagem
                <Input
                  className="h-8 w-56"
                  value={String(editor.getAttributes("imageText")["alt"] ?? "")}
                  maxLength={300}
                  onChange={(event) =>
                    editor.chain().updateAttributes("imageText", { alt: event.target.value }).run()
                  }
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  editor
                    .chain()
                    .updateAttributes("imageText", {
                      side:
                        editor.getAttributes("imageText")["side"] === "right" ? "left" : "right",
                    })
                    .run()
                }
              >
                Imagem à{" "}
                {editor.getAttributes("imageText")["side"] === "right" ? "direita" : "esquerda"}
              </Button>
            </span>
          ) : (
            "Selecione um texto para formatar."
          )}
        </span>
        <span className={chars >= max * 0.9 ? "font-medium text-terracota-escura" : undefined}>
          {chars}/{max} caracteres
        </span>
      </div>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
              Link do texto
            </DialogTitle>
            <DialogDescription>
              O texto selecionado passa a levar ao destino escolhido.
            </DialogDescription>
          </DialogHeader>
          <LinkPicker
            id="rich-link"
            label="Destino"
            value={linkValue}
            onChange={setLinkValue}
            activeLanguages={activeLanguages}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLinkOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={!linkValue} onClick={applyLink}>
              <Link2 aria-hidden />
              Aplicar o link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {imageOpen && can(auth, Action.Media.View) ? (
        <MediaPicker
          open
          onOpenChange={(open) => setImageOpen(open ? imageOpen : null)}
          max={1}
          title="Escolher uma imagem para o texto"
          onConfirm={(items) => {
            const version = items[0]?.version;
            if (version && editor) {
              rememberPicture(version.id, version.thumbUrl);
              editor
                .chain()
                .focus()
                .insertContent(
                  imageOpen === "imageText"
                    ? {
                        type: "imageText",
                        attrs: { versionId: version.id, alt: "", side: "left" },
                        content: [{ type: "paragraph" }],
                      }
                    : { type: "image", attrs: { versionId: version.id, alt: "" } },
                )
                .run();
            }
            setImageOpen(null);
          }}
        />
      ) : null}
    </div>
  );
}
