import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, ExternalLink, Link2, Wand2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError, PasswordField } from "@/components/shared/admin/auth-shell";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Alert, AlertDescription } from "@/components/shared/ui/alert";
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
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Switch } from "@/components/shared/ui/switch";
import { Textarea } from "@/components/shared/ui/textarea";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import {
  createShare,
  getShareAvailability,
  updateShare,
} from "@/lib/shared/media/sharing.functions";
import { createShareSchema, updateShareSchema } from "@/lib/shared/media/sharing-schemas";
import {
  shareKindLabels,
  shareUrlOf,
  type ShareKind,
  type ShareSummary,
} from "@/lib/shared/media/sharing-types";

/** What the dialog is for: a new link to something, or changing a link that exists. */
export type ShareDialogState =
  | { mode: "create"; kind: ShareKind; id: string; name: string }
  | { mode: "edit"; share: ShareSummary }
  | null;

type Preset = "1h" | "1d" | "7d" | "30d" | "custom" | "never" | "keep";

const HOUR = 3_600_000;
const PRESETS: { value: Exclude<Preset, "keep">; label: string; ms?: number }[] = [
  { value: "1h", label: "1 hora", ms: HOUR },
  { value: "1d", label: "1 dia", ms: 24 * HOUR },
  { value: "7d", label: "7 dias", ms: 7 * 24 * HOUR },
  { value: "30d", label: "30 dias", ms: 30 * 24 * HOUR },
  { value: "custom", label: "Data personalizada" },
  { value: "never", label: "Sem data de fim" },
];

/** A readable password without look-alike characters (no 0/O, 1/l/I). */
const generatePassword = () => {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
};

/** `datetime-local` value (local time) for a date. */
const toLocalInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/**
 * Creates a share link (shows the address to copy) or changes an existing one. The password is
 * never shown again once the link is created: it can only be replaced.
 */
export function ShareDialog({
  state,
  onClose,
  onChanged,
}: {
  state: ShareDialogState;
  onClose: () => void;
  /** Runs after a link was created or changed, to refresh what shows it. */
  onChanged: () => void | Promise<void>;
}) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {state ? (
          <ShareForm
            key={state.mode === "edit" ? state.share.id : state.id}
            state={state}
            onClose={onClose}
            onChanged={onChanged}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ShareForm({
  state,
  onClose,
  onChanged,
}: {
  state: NonNullable<ShareDialogState>;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const editing = state.mode === "edit" ? state.share : null;
  const form = useFormSubmit();
  const availability = useQuery({
    queryKey: ["media-share-availability"],
    queryFn: () => getShareAvailability(),
    staleTime: 60_000,
  });
  const unavailable = availability.data?.ok === true && !availability.data.available;

  const keepable = editing
    ? editing.expiresAt === null || new Date(editing.expiresAt).getTime() > Date.now()
    : false;

  const [label, setLabel] = useState(editing?.label ?? (state.mode === "create" ? state.name : ""));
  const [message, setMessage] = useState(editing?.message ?? "");
  const [preset, setPreset] = useState<Preset>(editing ? (keepable ? "keep" : "7d") : "7d");
  const [custom, setCustom] = useState(toLocalInput(new Date(Date.now() + 7 * 24 * HOUR)));
  const [passwordOn, setPasswordOn] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordAction, setPasswordAction] = useState<"keep" | "set" | "clear">("keep");
  const [maxOn, setMaxOn] = useState(editing ? editing.maxDownloads !== null : false);
  const [max, setMax] = useState(String(editing?.maxDownloads ?? 5));
  const [allowDownload, setAllowDownload] = useState(editing?.allowDownload ?? true);
  const [includeSubfolders, setIncludeSubfolders] = useState(editing?.includeSubfolders ?? true);
  const [followLatest, setFollowLatest] = useState(false);
  const [created, setCreated] = useState<{ token: string; hadPassword: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const kind: ShareKind | null = editing
    ? editing.kind
    : state.mode === "create"
      ? state.kind
      : null;

  const expiresAt = (): string | null | undefined => {
    if (preset === "keep") return editing?.expiresAt ?? null;
    if (preset === "never") return null;
    if (preset === "custom") {
      const date = new Date(custom);
      return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
    }
    const ms = PRESETS.find((item) => item.value === preset)?.ms ?? 0;
    return new Date(Date.now() + ms).toISOString();
  };

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const when = expiresAt();
    if (when === undefined) {
      form.setError("Indique uma data e hora válidas para o fim do link.");
      return;
    }
    const maxDownloads = maxOn ? Number(max) : null;

    if (state.mode === "create") {
      void form.submit(
        createShareSchema,
        {
          kind: state.kind,
          targetId: state.id,
          label,
          message: message || undefined,
          expiresAt: when,
          password: passwordOn ? password : null,
          maxDownloads,
          allowDownload,
          includeSubfolders,
          followLatest,
        },
        (data) => createShare({ data }),
        async (result) => {
          setCreated({ token: result.token, hadPassword: passwordOn });
          await onChanged();
        },
      );
      return;
    }

    void form.submit(
      updateShareSchema,
      {
        id: state.share.id,
        label,
        message: message || undefined,
        expiresAt: when,
        maxDownloads,
        allowDownload,
        passwordAction,
        password: passwordAction === "set" ? password : undefined,
      },
      (data) => updateShare({ data }),
      async () => {
        toast.success("Link salvo.");
        await onChanged();
        onClose();
      },
    );
  }

  const url = created ? shareUrlOf(window.location.origin, created.token) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  }

  if (created) {
    return (
      <>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
            Link criado
          </DialogTitle>
          <DialogDescription>
            Quem tiver este link vê o que compartilhou, sem precisar de conta.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              readOnly
              value={url}
              aria-label="Link de compartilhamento"
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button type="button" onClick={() => void copy()}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              Copiar
            </Button>
          </div>
          {created.hadPassword ? (
            <Alert>
              <AlertDescription>
                O link tem senha. Envie <strong>por outro canal</strong> (por exemplo, por
                mensagem), nunca no mesmo lugar que o link. Não fica salva: só pode ser substituída.
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" asChild>
            <a href={url} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden="true" />
              Abrir
            </a>
          </Button>
          <Button type="button" onClick={onClose}>
            <Check aria-hidden="true" />
            Concluir
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form ref={form.formRef} onSubmit={onSubmit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
          {editing ? "Editar link" : "Compartilhar por link"}
        </DialogTitle>
        <DialogDescription>
          {kind ? `${shareKindLabels[kind]}: ` : ""}
          {editing
            ? (editing.targetName ?? editing.label)
            : state.mode === "create"
              ? state.name
              : ""}
          . Quem receber o link acessa sem conta, só enquanto estiver válida.
        </DialogDescription>
      </DialogHeader>

      {unavailable ? (
        <Alert variant="destructive">
          <AlertDescription>
            O compartilhamento precisa do armazenamento Cloudflare R2 configurado (variável
            STORAGE_PROVIDER=r2). Veja docs/armazenamento-r2.md.
          </AlertDescription>
        </Alert>
      ) : null}

      <Field
        id="share-label"
        label="Etiqueta"
        required
        hint="Só para si: «Gráfica Norte, pedido 14»."
        error={form.errors["label"]}
        value={label}
        maxLength={80}
        disabled={form.busy}
        onChange={(event) => setLabel(event.target.value)}
      />

      <div className="space-y-1.5">
        <Label htmlFor="share-message">Mensagem para quem recebe</Label>
        <Textarea
          id="share-message"
          rows={2}
          maxLength={500}
          value={message}
          disabled={form.busy}
          placeholder="Arquivos para impressão — Feira de Natal"
          onChange={(event) => setMessage(event.target.value)}
        />
        {form.errors["message"] ? (
          <p className="text-xs text-destructive">{form.errors["message"]}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="share-expiry">Válida durante</Label>
        <Select value={preset} onValueChange={(value) => setPreset(value as Preset)}>
          <SelectTrigger id="share-expiry" disabled={form.busy}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {editing && keepable ? (
              <SelectItem value="keep">
                {editing.expiresAt ? "Manter a data atual" : "Manter sem data de fim"}
              </SelectItem>
            ) : null}
            {PRESETS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {preset === "custom" ? (
          <Input
            type="datetime-local"
            aria-label="Fim do link"
            value={custom}
            min={toLocalInput(new Date())}
            disabled={form.busy}
            onChange={(event) => setCustom(event.target.value)}
          />
        ) : null}
        {preset === "never" ? (
          <p className="text-xs text-muted-foreground">
            O link só deixa de funcionar quando a revogar. Prefira uma data de fim.
          </p>
        ) : null}
        {form.errors["expiresAt"] ? (
          <p className="text-xs text-destructive">{form.errors["expiresAt"]}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="share-access">Quem recebe pode</Label>
        <Select
          value={allowDownload ? "download" : "view"}
          onValueChange={(value) => setAllowDownload(value === "download")}
        >
          <SelectTrigger id="share-access" disabled={form.busy}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="download">Ver e baixar</SelectItem>
            <SelectItem value="view">Só ver</SelectItem>
          </SelectContent>
        </Select>
        {!allowDownload ? (
          <p className="text-xs text-muted-foreground">
            «Só ver» evita downloads por engano, mas não impede copiar o que se vê na tela.
          </p>
        ) : null}
      </div>

      {kind === "folder" ? (
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="share-subfolders">Incluir subpastas</Label>
          <Switch
            id="share-subfolders"
            checked={includeSubfolders}
            disabled={form.busy || editing !== null}
            onCheckedChange={setIncludeSubfolders}
          />
        </div>
      ) : null}

      {kind === "asset" && !editing ? (
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5">
            <Label htmlFor="share-latest">Acompanhar novas versões</Label>
            <InfoTip label="O que significa acompanhar novas versões">
              Desligado, o link mostra sempre a versão que existe agora. Ligado, passa mostrando a
              versão mais recente do arquivo.
            </InfoTip>
          </span>
          <Switch
            id="share-latest"
            checked={followLatest}
            disabled={form.busy}
            onCheckedChange={setFollowLatest}
          />
        </div>
      ) : null}

      <div className="space-y-2">
        {editing ? (
          <>
            <Label htmlFor="share-password-action">Senha</Label>
            <Select
              value={passwordAction}
              onValueChange={(value) => setPasswordAction(value as "keep" | "set" | "clear")}
            >
              <SelectTrigger id="share-password-action" disabled={form.busy}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="keep">
                  {editing.hasPassword ? "Manter a senha atual" : "Sem senha"}
                </SelectItem>
                <SelectItem value="set">
                  {editing.hasPassword ? "Definir uma nova" : "Proteger com senha"}
                </SelectItem>
                {editing.hasPassword ? (
                  <SelectItem value="clear">Remover a senha</SelectItem>
                ) : null}
              </SelectContent>
            </Select>
            {passwordAction === "set" ? (
              <PasswordInput
                value={password}
                onChange={setPassword}
                error={form.errors["password"]}
                disabled={form.busy}
              />
            ) : null}
            {passwordAction !== "keep" ? (
              <p className="text-xs text-muted-foreground">
                As sessões abertas com a senha anterior terminam.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="share-password-on">Proteger com senha</Label>
              <Switch
                id="share-password-on"
                checked={passwordOn}
                disabled={form.busy}
                onCheckedChange={setPasswordOn}
              />
            </div>
            {passwordOn ? (
              <PasswordInput
                value={password}
                onChange={setPassword}
                error={form.errors["password"]}
                disabled={form.busy}
              />
            ) : null}
          </>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="share-max-on">Limitar descargas</Label>
          <Switch
            id="share-max-on"
            checked={maxOn}
            disabled={form.busy}
            onCheckedChange={setMaxOn}
          />
        </div>
        {maxOn ? (
          <Field
            id="share-max"
            label="Número máximo de descargas"
            type="number"
            min={1}
            max={10000}
            hint="Um arquivo ou um .zip contam como uma descarga."
            error={form.errors["maxDownloads"]}
            value={max}
            disabled={form.busy}
            onChange={(event) => setMax(event.target.value)}
          />
        ) : null}
      </div>

      <FormError message={form.error} />

      <DialogFooter>
        <Button type="button" variant="outline" disabled={form.busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" /> Voltar{" "}
        </Button>
        <Button type="submit" disabled={form.busy || unavailable}>
          <Link2 aria-hidden="true" />
          {form.busy ? "Salvando…" : editing ? "Salvar" : "Criar link"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Password field with a button that fills in a generated one. */
function PasswordInput({
  value,
  onChange,
  error,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
  disabled: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <PasswordField
        id="share-password"
        label="Senha"
        autoComplete="new-password"
        hint="Pelo menos 8 caracteres. Não volta a ser mostrada."
        error={error}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => onChange(generatePassword())}
      >
        <Wand2 aria-hidden="true" />
        Gerar senha
      </Button>
    </div>
  );
}
