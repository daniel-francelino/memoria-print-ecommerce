import { createFileRoute, notFound } from "@tanstack/react-router";
import { Inbox, Palette, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";
import { TextField } from "@/components/shared/admin/form-fields";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { siteButtonClass } from "@/components/site/layout/site-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/shared/ui/alert";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Card } from "@/components/shared/ui/card";

/**
 * Visual catalogue of the design system (docs/design-system.md): tokens, contrast, type, variants
 * and states, drawn from the real components. Development only: in production the page does not
 * exist.
 */
export const Route = createFileRoute("/admin/_app/(shared)/design")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: DesignPage,
});

const BRAND = ["terracota", "azul", "cacto", "amarelo", "argila", "areia"] as const;
const DERIVED = [
  "areia-clara",
  "areia-escura",
  "tinta",
  "tinta-suave",
  "terracota-escura",
  "borda",
] as const;
const SEMANTIC = [
  "background",
  "foreground",
  "card",
  "primary",
  "secondary",
  "muted",
  "muted-foreground",
  "accent",
  "destructive",
  "border",
  "ring",
] as const;

const TONES: StatusTone[] = ["success", "negative", "draft", "info", "warning", "neutral"];

/** Pairs worth checking: text colour, background colour and what they stand for. */
const PAIRS: { text: string; background: string; use: string }[] = [
  { text: "tinta", background: "areia", use: "Texto principal" },
  { text: "muted-foreground", background: "areia", use: "Texto auxiliar (backoffice)" },
  { text: "muted-foreground", background: "card", use: "Texto auxiliar em cartão" },
  { text: "tinta-suave", background: "areia", use: "Texto auxiliar (site)" },
  { text: "primary-foreground", background: "primary", use: "Botão principal" },
  { text: "areia-clara", background: "terracota-escura", use: "Botão do site" },
  { text: "areia", background: "terracota", use: "Terracota da marca com texto areia" },
  { text: "terracota", background: "areia", use: "Terracota como texto" },
  { text: "terracota-escura", background: "areia", use: "Texto de erro" },
  { text: "azul", background: "card", use: "Azul como texto" },
  { text: "cacto", background: "card", use: "Verde como texto" },
  { text: "argila", background: "card", use: "Argila como texto" },
  { text: "amarelo", background: "areia", use: "Amarelo como texto (nunca)" },
];

/** WCAG 2.1 relative luminance of an `rgb(...)`/`#rrggbb` colour read from the computed style. */
function parseColor(value: string): [number, number, number] | null {
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return null;
  probe.fillStyle = "black";
  probe.fillStyle = value;
  const normalized = probe.fillStyle; // «#rrggbb» or «rgba(...)»
  if (normalized.startsWith("#")) {
    const n = Number.parseInt(normalized.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const match = normalized.match(/\d+(\.\d+)?/g);
  return match && match.length >= 3 ? [Number(match[0]), Number(match[1]), Number(match[2])] : null;
}

const luminance = ([r, g, b]: [number, number, number]) => {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

const ratio = (a: [number, number, number], b: [number, number, number]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

function token(name: string): string {
  const root = getComputedStyle(document.documentElement);
  return root.getPropertyValue(`--${name}`).trim();
}

/** Resolves a token that may point to another one (`--primary: var(--terracota-escura)`). */
function resolved(name: string): [number, number, number] | null {
  const probe = document.createElement("span");
  probe.style.color = `var(--${name})`;
  document.body.appendChild(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return parseColor(value);
}

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="heading-card text-foreground">{title}</h2>
        {note ? <InfoTip label={`Sobre ${title}`}>{note}</InfoTip> : null}
      </div>
      {children}
    </section>
  );
}

function Swatch({ name }: { name: string }) {
  const [value, setValue] = useState("");
  useEffect(() => setValue(token(name)), [name]);
  return (
    <div className="space-y-1.5">
      <div
        className="h-14 rounded-xl border border-border"
        style={{ backgroundColor: `var(--${name})` }}
        role="img"
        aria-label={name}
      />
      <p className="text-xs font-medium text-foreground">{name}</p>
      <p className="text-2xs text-muted-foreground">{value || "—"}</p>
    </div>
  );
}

function Swatches({ names }: { names: readonly string[] }) {
  return (
    <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
      {names.map((name) => (
        <Swatch key={name} name={name} />
      ))}
    </div>
  );
}

function ContrastTable() {
  const [rows, setRows] = useState<{ use: string; text: string; bg: string; value: number }[]>([]);
  useEffect(() => {
    setRows(
      PAIRS.flatMap((pair) => {
        const text = resolved(pair.text);
        const background = resolved(pair.background);
        if (!text || !background) return [];
        return [
          { use: pair.use, text: pair.text, bg: pair.background, value: ratio(text, background) },
        ];
      }),
    );
  }, []);
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Uso</th>
            <th className="px-3 py-2 font-medium">Texto sobre fundo</th>
            <th className="px-3 py-2 font-medium">Rácio</th>
            <th className="px-3 py-2 font-medium">Texto normal (4,5)</th>
            <th className="px-3 py-2 font-medium">Grande / ícone (3)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.text}-${row.bg}`} className="border-t border-border">
              <td className="px-3 py-2 text-foreground">{row.use}</td>
              <td className="px-3 py-2 text-muted-foreground">
                {row.text} / {row.bg}
              </td>
              <td className="px-3 py-2 font-medium text-foreground">{row.value.toFixed(2)}</td>
              <td className="px-3 py-2">
                <StatusBadge
                  tone={row.value >= 4.5 ? "success" : "negative"}
                  icon={Palette}
                  className="font-normal"
                >
                  {row.value >= 4.5 ? "Passa" : "Falha"}
                </StatusBadge>
              </td>
              <td className="px-3 py-2">
                <StatusBadge
                  tone={row.value >= 3 ? "success" : "negative"}
                  icon={Palette}
                  className="font-normal"
                >
                  {row.value >= 3 ? "Passa" : "Falha"}
                </StatusBadge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DesignPage() {
  const [name, setName] = useState("");

  return (
    <div className="space-y-10">
      <PageHeader
        title="Design system"
        description="Catálogo visual dos tokens e componentes. Só existe em desenvolvimento."
        breadcrumbs={[{ label: "Design system" }]}
      />

      <Section title="Cores da marca" note="Tons oficiais: nunca se alteram.">
        <Swatches names={BRAND} />
      </Section>

      <Section title="Cores derivadas">
        <Swatches names={DERIVED} />
      </Section>

      <Section title="Tokens semânticos">
        <Swatches names={SEMANTIC} />
      </Section>

      <Section
        title="Contraste"
        note="Calculado a partir dos tokens que estão a ser usados agora (WCAG 2.1)."
      >
        <ContrastTable />
      </Section>

      <Section title="Tipografia">
        <Card className="space-y-3 p-6">
          <p className="heading-page text-foreground">heading-page · Playfair Display</p>
          <p className="heading-section text-foreground">heading-section · Playfair Display</p>
          <p className="heading-card text-foreground">heading-card · Playfair Display</p>
          <p className="text-sm text-foreground">Texto corrente (DM Sans, text-sm).</p>
          <p className="text-xs text-muted-foreground">
            Texto auxiliar (text-xs, muted-foreground).
          </p>
          <p className="text-2xs text-muted-foreground">Texto mínimo (text-2xs).</p>
          <p className="font-hand text-2xl text-terracota-escura">Nota manuscrita (Caveat)</p>
        </Card>
      </Section>

      <Section title="Raios e sombras">
        <div className="flex flex-wrap gap-4">
          {(
            [
              ["sm", "rounded-sm"],
              ["md", "rounded-md"],
              ["lg", "rounded-lg"],
              ["xl", "rounded-xl"],
              ["2xl", "rounded-2xl"],
              ["full", "rounded-full"],
            ] as const
          ).map(([label, cls]) => (
            <div
              key={label}
              className={`flex size-20 items-center justify-center border border-border bg-card text-xs text-muted-foreground shadow ${cls}`}
            >
              {label}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Botões" note="Cada variante nos estados normal, desabilitado e com ícone.">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Principal</Button>
          <Button variant="secondary">Secundário</Button>
          <Button variant="outline">Contorno</Button>
          <Button variant="ghost">Fantasma</Button>
          <Button variant="link">Link</Button>
          <Button variant="destructive">
            <Trash2 aria-hidden="true" />
            Excluir
          </Button>
          <Button disabled>Desabilitado</Button>
          <Button size="icon" variant="outline" aria-label="Editar">
            <Pencil aria-hidden="true" />
          </Button>
        </div>
        <div className="rounded-2xl bg-areia p-6">
          <p className="mb-3 text-xs text-muted-foreground">
            Botão do site público (siteButtonClass)
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <span className={siteButtonClass("sm", "inline-block")}>Pequeno</span>
            <span className={siteButtonClass("md", "inline-block")}>Médio</span>
            <span className={siteButtonClass("lg", "inline-block")}>Grande</span>
          </div>
        </div>
      </Section>

      <Section
        title="Selos de estado"
        note="Rótulo em texto principal; o sentido vai no ícone, na borda e no tom."
      >
        <div className="flex flex-wrap items-center gap-2">
          {TONES.map((tone) => (
            <StatusBadge key={tone} tone={tone} icon={Inbox}>
              {tone}
            </StatusBadge>
          ))}
          <Badge>default</Badge>
          <Badge variant="secondary">secondary</Badge>
          <Badge variant="destructive">destructive</Badge>
          <Badge variant="outline">outline</Badge>
        </div>
      </Section>

      <Section title="Campos">
        <Card className="grid gap-5 p-6 sm:grid-cols-2">
          <TextField
            id="design-normal"
            label="Normal"
            value={name}
            onValueChange={setName}
            hint="Dica de formato."
          />
          <TextField
            id="design-required"
            label="Obrigatório"
            required
            value=""
            onValueChange={() => undefined}
            error="Diga como devemos chamar esta peça."
          />
          <TextField
            id="design-disabled"
            label="Desabilitado"
            value="Só leitura"
            onValueChange={() => undefined}
            disabled
          />
          <TextField
            id="design-counter"
            label="Com contador"
            value={name}
            onValueChange={setName}
            maxLength={40}
            counter
          />
        </Card>
      </Section>

      <Section title="Avisos e dicas">
        <div className="space-y-3">
          <Alert>
            <AlertTitle>Informação</AlertTitle>
            <AlertDescription>Alerta padrão sobre o fundo da página.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <AlertTitle>Erro</AlertTitle>
            <AlertDescription>Alerta destrutivo, com texto em terracota-escura.</AlertDescription>
          </Alert>
          <div className="flex items-center gap-3 text-sm text-foreground">
            <WarningTip label="Algo para olhar." />
            <WarningTip label="Algo que bloqueia." tone="error" />
            <InfoTip label="Ajuda">Texto de ajuda numa dica.</InfoTip>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => toast.success("Salvo com sucesso.")}>
              Toast de sucesso
            </Button>
            <Button variant="outline" onClick={() => toast.error("Não foi possível salvar.")}>
              Toast de erro
            </Button>
            <Button variant="outline" onClick={() => toast.info("Uma informação.")}>
              Toast informativo
            </Button>
            <Button variant="outline" onClick={() => toast.warning("Um aviso.")}>
              Toast de aviso
            </Button>
          </div>
        </div>
      </Section>

      <Section title="Estados de lista">
        <div className="grid gap-4 lg:grid-cols-2">
          <ListSkeleton rows={2} height="h-16" />
          <EmptyState
            icon={Inbox}
            title="Nada por aqui ainda"
            description="Quando houver registros, eles aparecem nesta lista."
            action={<Button variant="outline">Novo registro</Button>}
          />
        </div>
      </Section>
    </div>
  );
}
