import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ChevronRight,
  Download,
  ExternalLink,
  Folder,
  LockKeyhole,
  TriangleAlert,
} from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { PasswordField } from "@/components/admin/auth-shell";
import { MediaThumb } from "@/components/media/media-thumb";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import logoMemoria from "@/assets/logo-memoria-transparent.png";
import { formatDateTime } from "@/lib/format";
import { formatBytes } from "@/lib/media/limits";
import {
  getShareFileLink,
  getShareZip,
  openShare,
  unlockShare,
} from "@/lib/media/public-share.functions";
import {
  publicStateMessages,
  type PublicShareFile,
  PublicShareState,
  type PublicShareView,
} from "@/lib/media/sharing-types";
import { downloadEntries } from "@/lib/media/zip-download";

const idOf = (value: unknown) =>
  typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : undefined;

export const Route = createFileRoute("/s/$token")({
  // A private link: never indexed, never cached, and it does not tell the next site where it came from.
  head: () => ({
    meta: [
      { title: "Ficheiros partilhados · Memoria Print" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  headers: () => ({
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  }),
  validateSearch: (search: Record<string, unknown>): { folder?: string | undefined } => ({
    folder: idOf(search["folder"]),
  }),
  component: SharePage,
});

/** Messages for the answers of a download or preview that did not work. */
const failureText = (state: PublicShareState | "empty" | "too_large") => {
  switch (state) {
    case "download_disabled":
      return "Esta ligação só permite ver os ficheiros.";
    case "exhausted":
      return "O limite de descargas desta ligação foi atingido.";
    case "expired":
      return "Esta ligação expirou.";
    case "revoked":
      return "Esta ligação foi retirada.";
    case "password_required":
      return "A sessão expirou. Volte a indicar a palavra-passe.";
    case "empty":
      return "Não há ficheiros para descarregar.";
    case "too_large":
      return "Há ficheiros a mais para um só descarregamento. Abra as pastas e descarregue por partes.";
    default:
      return "Não foi possível obter o ficheiro. Tente de novo.";
  }
};

function SharePage() {
  const { token } = Route.useParams();
  const { folder } = Route.useSearch();
  const queryClient = useQueryClient();
  const firstLoad = useRef(true);

  const query = useQuery({
    queryKey: ["share", token, folder ?? null],
    queryFn: () => {
      // Only the first opening counts as a visit; the refreshes that renew the links do not.
      const record = firstLoad.current;
      firstLoad.current = false;
      return openShare({ data: { token, ...(folder ? { folder } : {}), record } });
    },
    // The links to the pictures last 5 minutes: renew them before they run out.
    refetchInterval: 4 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["share", token] });
  const data = query.data;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl items-center px-4 py-3">
          <img src={logoMemoria} alt="Memoria Print" className="h-10 w-auto" />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        {query.isLoading ? (
          <div className="space-y-4" role="status" aria-label="A abrir a ligação">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : !data ? (
          <Notice
            title="Não foi possível abrir a ligação"
            text="Verifique a ligação à internet e tente de novo."
            action={<Button onClick={() => void query.refetch()}>Tentar novamente</Button>}
          />
        ) : data.state === PublicShareState.Ok ? (
          <ShareContent token={token} view={data.view} folder={folder} />
        ) : data.state === PublicShareState.PasswordRequired ? (
          <PasswordGate token={token} onUnlocked={refresh} />
        ) : data.state === PublicShareState.DownloadDisabled ? null : (
          <Notice
            {...publicStateMessages[
              data.state === PublicShareState.PasswordWrong ? "not_found" : data.state
            ]}
          />
        )}
      </main>

      <footer className="mx-auto max-w-4xl px-4 pb-10 text-xs text-muted-foreground">
        Ligação privada partilhada pela Memoria Print. Se a recebeu sem a esperar, ignore-a.
      </footer>
    </div>
  );
}

function Notice({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
      <TriangleAlert className="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="font-display text-2xl text-foreground">{title}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

function PasswordGate({ token, onUnlocked }: { token: string; onUnlocked: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || password === "") return;
    setBusy(true);
    setError(null);
    try {
      const result = await unlockShare({ data: { token, password } });
      if (result.state === PublicShareState.Ok) {
        await onUnlocked();
        return;
      }
      setError(
        result.state === PublicShareState.PasswordWrong
          ? "Palavra-passe errada."
          : result.state === PublicShareState.Locked
            ? "Demasiadas tentativas. Tente de novo dentro de 15 minutos."
            : result.state === PublicShareState.Expired
              ? "Esta ligação expirou."
              : result.state === PublicShareState.Revoked
                ? "Esta ligação foi retirada."
                : "Não foi possível abrir a ligação.",
      );
    } catch {
      setError("Não foi possível verificar a palavra-passe. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mx-auto max-w-sm space-y-4 rounded-2xl border border-border bg-card p-6"
    >
      <div className="flex items-center gap-2">
        <LockKeyhole className="size-5 text-primary" aria-hidden="true" />
        <h1 className="font-display text-2xl text-foreground">Ligação protegida</h1>
      </div>
      <p className="text-sm text-muted-foreground">
        Indique a palavra-passe que lhe foi enviada para ver os ficheiros.
      </p>
      <PasswordField
        id="share-gate-password"
        label="Palavra-passe"
        autoComplete="off"
        autoFocus
        error={error ?? undefined}
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Button type="submit" className="w-full" disabled={busy || password === ""}>
        {busy ? "A verificar…" : "Abrir"}
      </Button>
    </form>
  );
}

function ShareContent({
  token,
  view,
  folder,
}: {
  token: string;
  view: PublicShareView;
  folder: string | undefined;
}) {
  const navigate = useNavigate({ from: Route.fullPath });
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const open = (id: string | undefined) =>
    void navigate({ search: { folder: id }, replace: false });

  async function openFile(file: PublicShareFile, mode: "view" | "download") {
    if (busy) return;
    setMessage(null);
    setBusy(`${mode}-${file.assetId}`);
    // A tab opened by the click itself is not taken for a pop-up, even if the link comes later.
    const tab = mode === "view" ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;
    try {
      const result = await getShareFileLink({ data: { token, assetId: file.assetId, mode } });
      if (result.state !== PublicShareState.Ok) {
        tab?.close();
        setMessage(failureText(result.state));
        return;
      }
      if (tab) {
        tab.location.href = result.url;
      } else {
        const link = document.createElement("a");
        link.href = result.url;
        link.download = result.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    } catch {
      tab?.close();
      setMessage(failureText(PublicShareState.Unconfigured));
    } finally {
      setBusy(null);
    }
  }

  async function downloadAll() {
    if (busy) return;
    setMessage(null);
    setBusy("zip");
    try {
      const result = await getShareZip({ data: { token, ...(folder ? { folder } : {}) } });
      if (result.state !== PublicShareState.Ok) {
        setMessage(failureText(result.state));
        return;
      }
      const { failed } = await downloadEntries(result.entries, result.zipName, setProgress);
      if (failed.length > 0) {
        setMessage(
          `${failed.length === 1 ? "1 ficheiro não foi descarregado" : `${failed.length} ficheiros não foram descarregados`}. Tente de novo.`,
        );
      }
    } catch {
      setMessage(failureText(PublicShareState.Unconfigured));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  const root = view.trail[0];
  const hasContent = view.files.length > 0 || view.folders.length > 0;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-3xl text-foreground">
          {view.trail.length > 0
            ? (view.trail[view.trail.length - 1]?.name ?? view.name)
            : view.name}
        </h1>
        {view.message ? <p className="text-foreground">{view.message}</p> : null}
        {view.expiresAt ? (
          <p className="text-sm text-muted-foreground">
            Disponível até {formatDateTime(view.expiresAt)}.
          </p>
        ) : null}
      </div>

      {view.trail.length > 1 ? (
        <nav aria-label="Pasta aberta" className="flex flex-wrap items-center gap-1 text-sm">
          {view.trail.map((node, index) => {
            const last = index === view.trail.length - 1;
            return (
              <span key={node.id} className="flex items-center gap-1">
                {index > 0 ? (
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                ) : null}
                <button
                  type="button"
                  aria-current={last ? "page" : undefined}
                  onClick={() => open(node.id === root?.id ? undefined : node.id)}
                  className={`rounded px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${last ? "font-medium text-foreground" : "text-muted-foreground"}`}
                >
                  {node.name}
                </button>
              </span>
            );
          })}
        </nav>
      ) : null}

      {view.allowDownload && (view.files.length > 1 || view.folders.length > 0) ? (
        <Button onClick={() => void downloadAll()} disabled={busy !== null}>
          <Download aria-hidden="true" />
          {busy === "zip"
            ? progress && progress.total > 0
              ? `A descarregar ${progress.done}/${progress.total}`
              : "A preparar…"
            : view.folders.length > 0
              ? "Descarregar tudo (.zip)"
              : "Descarregar todos (.zip)"}
        </Button>
      ) : null}

      {message ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {message}
        </p>
      ) : null}

      {view.folders.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {view.folders.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => open(item.id)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Folder className="size-8 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate font-medium text-foreground">{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {view.files.length > 0 ? (
        <ul className="space-y-2">
          {view.files.map((file) => (
            <li
              key={file.assetId}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3"
            >
              <MediaThumb
                url={file.thumbUrl}
                alt=""
                document={file.mime === "application/pdf"}
                className="size-16 shrink-0 rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">{file.title}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {file.fileName} · {formatBytes(file.sizeBytes)}
                  {file.width && file.height ? ` · ${file.width} × ${file.height} px` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void openFile(file, "view")}
                >
                  <ExternalLink aria-hidden="true" />
                  Ver
                </Button>
                {view.allowDownload ? (
                  <Button
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void openFile(file, "download")}
                  >
                    <Download aria-hidden="true" />
                    {busy === `download-${file.assetId}` ? "A preparar…" : "Descarregar"}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {view.truncated ? (
        <p className="text-sm text-muted-foreground">
          Esta pasta tem mais ficheiros do que os mostrados. Use «Descarregar tudo» ou peça uma
          ligação com menos ficheiros.
        </p>
      ) : null}

      {!hasContent ? (
        <p className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center text-muted-foreground">
          Ainda não há ficheiros aqui.
        </p>
      ) : null}
    </div>
  );
}
