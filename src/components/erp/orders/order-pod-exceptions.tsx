import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, MessageSquarePlus, PackageX, Plus, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { OrderPodExceptionCost } from "@/components/erp/orders/order-pod-exception-cost";
import { OrderPodEventsDialog } from "@/components/erp/orders/order-pod-events-dialog";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { SelectField, TextField, type SelectOption } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { podExceptionOpenInput } from "@/lib/erp/pod/exceptions-schemas";
import {
  addPodExceptionNote,
  listPodExceptions,
  openPodException,
  resolvePodException,
} from "@/lib/erp/pod/exceptions.functions";
import {
  POD_EXCEPTION_TEXT_MAX,
  POD_EXCEPTION_TEXT_MIN,
  PodExceptionKind,
  PodExceptionLogType,
  PodExceptionOpenKind,
  podExceptionAgeLabel,
  podExceptionKindLabelOf,
  podExceptionKindLabels,
  type PodExceptionView,
} from "@/lib/erp/pod/exceptions-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

const TITLE = "Ocorrências de entrega";
const DESCRIPTION =
  "Entregas que não chegaram ao destino ou ficaram retidas na alfândega. Cada ocorrência guarda um histórico de notas e fica aberta até alguém resolvê-la.";
const OPEN_TITLE = "Em aberto";
const RECENT_TITLE = "Resolvidas recentemente";
const EMPTY = "Nenhuma ocorrência em aberto. Quando uma entrega travar, registre aqui.";
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar as ocorrências de entrega.";
const REGISTER_LABEL = "Registrar ocorrência";
const NOTE_LABEL = "Adicionar nota";
const RESOLVE_LABEL = "Resolver";
const REGISTER_DESCRIPTION =
  "Conte o que aconteceu com a entrega. Para retenção na alfândega, anote o que foi pedido e, se houver, o link de rastreio.";
const NOTE_DESCRIPTION = "A nota entra no histórico da ocorrência e não pode ser apagada.";
const RESOLVE_DESCRIPTION =
  "Conte como a situação foi resolvida. A ocorrência sai da lista e o texto fica no histórico.";
const ORDER_LABEL = "Número do pedido";
const KIND_LABEL = "Tipo de ocorrência";
const URL_LABEL = "Link de rastreio (opcional)";
const URL_PLACEHOLDER = "https://";
const URL_HINT = "Precisa começar por https://.";
const TRACKING_LINK = "Abrir rastreio";
const SAVED = "Ocorrência registrada.";
const NOTE_SAVED = "Nota adicionada.";
const RESOLVED = "Ocorrência resolvida.";
const SAVE_FAILED = "Não foi possível salvar. Tente de novo.";
const NO_NOTES = "Sem notas.";
const FORM_ERROR =
  "Confira o número do pedido, o tipo e o link de rastreio (deve começar por https://).";
const NEW_TAB = "(nova aba)";
const HTTPS_PREFIX = "https://";
const DETAIL_SEPARATOR = " · ";
const REFRESH_MS = 300_000;

const ExceptionMode = {
  Register: "register",
  Note: "note",
  Resolve: "resolve",
} as const;
type ExceptionMode = (typeof ExceptionMode)[keyof typeof ExceptionMode];

type Draft = { mode: ExceptionMode; target: PodExceptionView | null };

type SaveResult = { ok: true } | { ok: false; message: string };

const kindOptions: SelectOption[] = Object.values(PodExceptionOpenKind).map((kind) => ({
  value: kind,
  label: podExceptionKindLabels[kind],
}));

const failureOf = (query: {
  isError: boolean;
  data: { ok: boolean; message?: string } | undefined;
}) => {
  if (query.isError) return LOAD_ERROR;
  if (query.data?.ok === false) return query.data.message ?? LOAD_ERROR;
  return null;
};

const settled = (result: { ok: true } | { ok: false; message: string }): SaveResult =>
  result.ok ? { ok: true } : { ok: false, message: result.message };

const entryLabels: Record<PodExceptionLogType, string> = {
  [PodExceptionLogType.Opened]: "Aberta",
  [PodExceptionLogType.Note]: "Nota",
  [PodExceptionLogType.Cost]: "Custo",
  [PodExceptionLogType.Resolved]: "Resolvida",
};

export function OrderPodExceptions() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const enabled = can(auth, Action.Shop.View) && can(auth, Action.Pod.View);
  const canWrite = can(auth, Action.Pod.Send);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [orderNumber, setOrderNumber] = useState("");
  const [kind, setKind] = useState<string>(PodExceptionKind.DeliveryFailed);
  const [trackingUrl, setTrackingUrl] = useState("");
  const inFlight = useRef(false);
  const list = useQuery({
    queryKey: [QueryKey.PodExceptions],
    queryFn: () => listPodExceptions(),
    enabled,
    refetchInterval: REFRESH_MS,
  });

  const open = list.data?.ok ? list.data.open : [];
  const recent = list.data?.ok ? list.data.recent : [];
  const failure = failureOf(list);
  const now = list.dataUpdatedAt;

  function close() {
    setDraft(null);
    setOrderNumber("");
    setKind(PodExceptionKind.DeliveryFailed);
    setTrackingUrl("");
  }

  async function save(call: () => Promise<SaveResult>, success: string) {
    if (inFlight.current) return false;
    inFlight.current = true;
    try {
      const result = await call().catch(() => ({ ok: false as const, message: SAVE_FAILED }));
      if (!result.ok) return result.message;
      toast.success(success);
      await queryClient.invalidateQueries({ queryKey: [QueryKey.PodExceptions] });
      return null;
    } finally {
      inFlight.current = false;
    }
  }

  async function register(text: string) {
    const parsed = podExceptionOpenInput.safeParse({
      orderNumber,
      kind,
      reason: text,
      trackingUrl,
    });
    if (!parsed.success) return FORM_ERROR;
    return save(() => openPodException({ data: parsed.data }).then(settled), SAVED);
  }

  async function submit(text: string) {
    if (!draft) return false;
    const { mode, target } = draft;
    if (mode === ExceptionMode.Register) return register(text);
    if (!target) return false;
    const data = { exceptionId: target.id, version: target.version, text };
    if (mode === ExceptionMode.Note) {
      return save(() => addPodExceptionNote({ data }).then(settled), NOTE_SAVED);
    }
    return save(() => resolvePodException({ data }).then(settled), RESOLVED);
  }

  if (!enabled) return null;

  const dialog = dialogOf(draft);

  return (
    <SectionCard icon={PackageX} title={TITLE}>
      <p className="mb-3 text-sm text-muted-foreground">{DESCRIPTION}</p>
      {canWrite ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setDraft({ mode: ExceptionMode.Register, target: null })}
        >
          <Plus aria-hidden="true" />
          {REGISTER_LABEL}
        </Button>
      ) : null}
      {failure ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {failure}
        </p>
      ) : null}
      {list.isPending ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {LOADING}
        </p>
      ) : null}
      {!failure && !list.isPending && open.length === 0 ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {EMPTY}
        </p>
      ) : null}
      {open.length > 0 ? (
        <div className="mt-3 space-y-2">
          <h3 className="text-sm font-medium text-foreground">{OPEN_TITLE}</h3>
          <ul className="space-y-2">
            {open.map((view) => (
              <ExceptionRow
                key={view.id}
                view={view}
                now={now}
                canWrite={canWrite}
                onPick={(mode) => setDraft({ mode, target: view })}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {recent.length > 0 ? (
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-medium text-foreground">{RECENT_TITLE}</h3>
          <ul className="space-y-2">
            {recent.map((view) => (
              <ExceptionRow key={view.id} view={view} now={now} canWrite={false} />
            ))}
          </ul>
        </div>
      ) : null}
      <ReasonDialog
        key={`${dialog.mode}-${draft?.target?.id ?? ""}`}
        open={draft !== null}
        onOpenChange={(next) => !next && close()}
        icon={dialog.icon}
        title={dialog.title(draft?.target ?? null)}
        description={dialog.description}
        confirmLabel={dialog.confirm}
        minLength={POD_EXCEPTION_TEXT_MIN}
        maxLength={POD_EXCEPTION_TEXT_MAX}
        destructive={false}
        onSubmit={submit}
      >
        {draft?.mode === ExceptionMode.Register ? (
          <>
            <TextField
              id="pod-exception-order"
              label={ORDER_LABEL}
              required
              value={orderNumber}
              onValueChange={setOrderNumber}
              maxLength={40}
            />
            <SelectField
              id="pod-exception-kind"
              label={KIND_LABEL}
              required
              value={kind}
              onValueChange={setKind}
              options={kindOptions}
            />
            <TextField
              id="pod-exception-url"
              label={URL_LABEL}
              value={trackingUrl}
              onValueChange={setTrackingUrl}
              maxLength={500}
              placeholder={URL_PLACEHOLDER}
              hint={URL_HINT}
              inputMode="text"
            />
          </>
        ) : null}
      </ReasonDialog>
    </SectionCard>
  );
}

const dialogOf = (draft: Draft | null) => {
  const mode = draft?.mode ?? ExceptionMode.Register;
  const named = (label: string) => (target: PodExceptionView | null) =>
    target ? `${label}: Pedido #${target.orderNumber}` : label;
  if (mode === ExceptionMode.Note) {
    return {
      mode,
      icon: MessageSquarePlus,
      title: named(NOTE_LABEL),
      description: NOTE_DESCRIPTION,
      confirm: NOTE_LABEL,
    };
  }
  if (mode === ExceptionMode.Resolve) {
    return {
      mode,
      icon: CircleCheck,
      title: named(RESOLVE_LABEL),
      description: RESOLVE_DESCRIPTION,
      confirm: RESOLVE_LABEL,
    };
  }
  return {
    mode,
    icon: TriangleAlert,
    title: named(REGISTER_LABEL),
    description: REGISTER_DESCRIPTION,
    confirm: REGISTER_LABEL,
  };
};

function ExceptionRow({
  view,
  now,
  canWrite,
  onPick,
}: {
  view: PodExceptionView;
  now: number;
  canWrite: boolean;
  onPick?: (mode: ExceptionMode) => void;
}) {
  const link = view.entries.find((entry) => entry.url?.startsWith(HTTPS_PREFIX))?.url ?? null;
  const notes = view.entries.filter((entry) => entry.text);
  const detail = [
    podExceptionKindLabelOf(view.kind),
    view.carrier,
    podExceptionAgeLabel(view.resolvedAt ?? view.openedAt, now),
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);
  return (
    <li className="space-y-2 rounded-xl border border-border bg-background p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span>
          Pedido #{view.orderNumber}
          <span className="block text-xs text-muted-foreground">{detail}</span>
        </span>
        <span className="flex flex-wrap gap-2">
          <OrderPodEventsDialog
            orderId={view.orderId}
            orderNumber={view.orderNumber}
            canReprocess={canWrite}
          />
          {onPick ? <OrderPodExceptionCost view={view} /> : null}
          {canWrite && onPick ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`${NOTE_LABEL}: Pedido #${view.orderNumber}`}
                onClick={() => onPick(ExceptionMode.Note)}
              >
                <MessageSquarePlus aria-hidden="true" />
                {NOTE_LABEL}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`${RESOLVE_LABEL}: Pedido #${view.orderNumber}`}
                onClick={() => onPick(ExceptionMode.Resolve)}
              >
                <CircleCheck aria-hidden="true" />
                {RESOLVE_LABEL}
              </Button>
            </>
          ) : null}
        </span>
      </div>
      {link ? (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${TRACKING_LINK}: Pedido #${view.orderNumber} ${NEW_TAB}`}
          className="inline-flex min-h-11 items-center py-2 text-xs text-primary underline md:min-h-8"
        >
          {TRACKING_LINK}
        </a>
      ) : null}
      {notes.length > 0 ? (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
          {notes.map((entry, index) => (
            <li key={`${entry.at}-${entry.type}-${index}`}>
              {entryLabels[entry.type]}
              {DETAIL_SEPARATOR}
              {entry.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">{NO_NOTES}</p>
      )}
    </li>
  );
}
