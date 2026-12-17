import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  PanelLeft,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Minus,
  Palette,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  Signature,
} from "lucide-react";
import { Button } from "@/components/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import { RICH_ACCENTS, RICH_TEXT_COLORS, type RichAccent } from "@/lib/shared/content/richtext";
import { cn } from "@/lib/shared/utils";

const DOT: Record<RichAccent, string> = {
  terracota: "bg-terracota",
  azul: "bg-azul",
  cacto: "bg-cacto",
  amarelo: "bg-amarelo",
  argila: "bg-argila",
};

const NAMES: Record<RichAccent, string> = {
  terracota: "Terracota",
  azul: "Azul",
  cacto: "Verde cacto",
  amarelo: "Amarelo",
  argila: "Argila",
};

function Tool({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant={active ? "default" : "ghost"}
      aria-label={label}
      aria-pressed={active ?? false}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="size-9"
    >
      {children}
    </Button>
  );
}

function Palette5({
  label,
  icon,
  colors,
  onPick,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  colors: readonly RichAccent[];
  onPick: (color: RichAccent | null) => void;
  disabled?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={label}
          title={label}
          disabled={disabled}
          className="size-9"
        >
          {icon}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {colors.map((color) => (
          <DropdownMenuItem key={color} onSelect={() => onPick(color)}>
            <span aria-hidden className={cn("size-3 rounded-full", DOT[color])} />
            {NAMES[color]}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => onPick(null)}>
          <Eraser aria-hidden />
          Tirar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Toolbar({
  editor,
  disabled,
  onLink,
  onImage,
  onImageText,
}: {
  editor: Editor;
  disabled: boolean;
  onLink: () => void;
  onImage?: (() => void) | undefined;
  onImageText?: (() => void) | undefined;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      h2: current.isActive("heading", { level: 2 }),
      h3: current.isActive("heading", { level: 3 }),
      bullet: current.isActive("bulletList"),
      ordered: current.isActive("orderedList"),
      quote: current.isActive("blockquote"),
      note: current.isActive("note"),
      link: current.isActive("link"),
      left: current.isActive({ textAlign: "left" }),
      center: current.isActive({ textAlign: "center" }),
      right: current.isActive({ textAlign: "right" }),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();

  return (
    <div
      role="toolbar"
      aria-label="Formatação do texto"
      className="flex flex-wrap items-center gap-0.5 border-b border-border bg-areia-clara px-2 py-1.5"
    >
      <Tool
        label="Desfazer"
        disabled={disabled || !state.canUndo}
        onClick={() => run().undo().run()}
      >
        <Undo2 aria-hidden />
      </Tool>
      <Tool
        label="Refazer"
        disabled={disabled || !state.canRedo}
        onClick={() => run().redo().run()}
      >
        <Redo2 aria-hidden />
      </Tool>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Tool
        label="Parágrafo"
        disabled={disabled}
        active={!state.h2 && !state.h3}
        onClick={() => run().setParagraph().run()}
      >
        <Pilcrow aria-hidden />
      </Tool>
      <Tool
        label="Título"
        disabled={disabled}
        active={state.h2}
        onClick={() => run().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 aria-hidden />
      </Tool>
      <Tool
        label="Subtítulo"
        disabled={disabled}
        active={state.h3}
        onClick={() => run().toggleHeading({ level: 3 }).run()}
      >
        <Heading3 aria-hidden />
      </Tool>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Tool
        label="Negrito"
        disabled={disabled}
        active={state.bold}
        onClick={() => run().toggleBold().run()}
      >
        <Bold aria-hidden />
      </Tool>
      <Tool
        label="Itálico"
        disabled={disabled}
        active={state.italic}
        onClick={() => run().toggleItalic().run()}
      >
        <Italic aria-hidden />
      </Tool>
      <Tool
        label="Sublinhado"
        disabled={disabled}
        active={state.underline}
        onClick={() => run().toggleUnderline().run()}
      >
        <UnderlineIcon aria-hidden />
      </Tool>
      <Tool
        label="Riscado"
        disabled={disabled}
        active={state.strike}
        onClick={() => run().toggleStrike().run()}
      >
        <Strikethrough aria-hidden />
      </Tool>
      <Palette5
        label="Marca-texto"
        icon={<Highlighter aria-hidden />}
        colors={RICH_ACCENTS}
        disabled={disabled}
        onPick={(color) =>
          color ? run().setMark("marker", { color }).run() : run().unsetMark("marker").run()
        }
      />
      <Palette5
        label="Cor do texto"
        icon={<Palette aria-hidden />}
        colors={RICH_TEXT_COLORS}
        disabled={disabled}
        onPick={(color) =>
          color ? run().setMark("accent", { color }).run() : run().unsetMark("accent").run()
        }
      />
      <Tool
        label="Nota manuscrita"
        disabled={disabled}
        active={state.note}
        onClick={() => run().toggleMark("note").run()}
      >
        <Signature aria-hidden />
      </Tool>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Tool
        label="Lista"
        disabled={disabled}
        active={state.bullet}
        onClick={() => run().toggleBulletList().run()}
      >
        <List aria-hidden />
      </Tool>
      <Tool
        label="Lista numerada"
        disabled={disabled}
        active={state.ordered}
        onClick={() => run().toggleOrderedList().run()}
      >
        <ListOrdered aria-hidden />
      </Tool>
      <Tool
        label="Citação"
        disabled={disabled}
        active={state.quote}
        onClick={() => run().toggleBlockquote().run()}
      >
        <Quote aria-hidden />
      </Tool>
      <Tool
        label="Linha separadora"
        disabled={disabled}
        onClick={() => run().setHorizontalRule().run()}
      >
        <Minus aria-hidden />
      </Tool>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Tool
        label="Alinhar à esquerda"
        disabled={disabled}
        active={state.left}
        onClick={() => run().setTextAlign("left").run()}
      >
        <AlignLeft aria-hidden />
      </Tool>
      <Tool
        label="Centrar"
        disabled={disabled}
        active={state.center}
        onClick={() => run().setTextAlign("center").run()}
      >
        <AlignCenter aria-hidden />
      </Tool>
      <Tool
        label="Alinhar à direita"
        disabled={disabled}
        active={state.right}
        onClick={() => run().setTextAlign("right").run()}
      >
        <AlignRight aria-hidden />
      </Tool>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Tool label="Link" disabled={disabled} active={state.link} onClick={onLink}>
        <Link2 aria-hidden />
      </Tool>
      {state.link ? (
        <Tool
          label="Tirar o link"
          disabled={disabled}
          onClick={() => run().extendMarkRange("link").unsetLink().run()}
        >
          <Link2Off aria-hidden />
        </Tool>
      ) : null}
      {onImage ? (
        <Tool label="Imagem da biblioteca" disabled={disabled} onClick={onImage}>
          <ImagePlus aria-hidden />
        </Tool>
      ) : null}
      {onImageText ? (
        <Tool label="Imagem ao lado do texto" disabled={disabled} onClick={onImageText}>
          <PanelLeft aria-hidden />
        </Tool>
      ) : null}
      <Tool
        label="Limpar a formatação"
        disabled={disabled}
        onClick={() => run().clearNodes().unsetAllMarks().run()}
      >
        <Eraser aria-hidden />
      </Tool>
    </div>
  );
}
