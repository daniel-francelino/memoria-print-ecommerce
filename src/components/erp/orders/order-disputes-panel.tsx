import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gavel } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  buildDisputeEvidence,
  decideDisputeEvidence,
  exportDisputeEvidence,
  getOrderDisputes,
} from "@/lib/erp/payments/disputes/disputes.functions";
import {
  DISPUTE_NOTE_MAX,
  DISPUTE_NOTE_MIN,
  DisputeEvidenceAction,
  DisputePackStatus,
  DisputeState,
  disputeDueLabels,
  disputePackStatusLabels,
  disputeStateLabels,
  type DisputeOverviewRow,
} from "@/lib/erp/payments/disputes/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const TITLE = "Disputas e evidências";
const INTRO =
  "O pacote reúne o que o banco costuma pedir (pedido, pagamento, rastreio, e-mails e termos aceitos), sem dados de cartão. Depois de aprovado, envie pelo painel do Stripe e registre aqui. O resultado só muda quando o Stripe avisa.";
const BUILD = "Montar pacote";
const APPROVE = "Aprovar";
const REJECT = "Recusar";
const EXPORT = "Exportar";
const SUBMITTED = "Registrar envio";
const SAVED = "Pacote atualizado.";
const FAILED = "Não foi possível concluir. Tente de novo.";
const REJECT_DESCRIPTION = "Conte por que o pacote não serve. A decisão fica registrada.";
const SUBMIT_DESCRIPTION =
  "Confirme que o pacote foi enviado pelo painel do Stripe e anote a referência. O app não envia nada ao Stripe.";
const FILE_PREFIX = "disputa-";
const FILE_SUFFIX = ".json";

const PromptKind = {
  Reject: DisputeEvidenceAction.Rejected,
  Submit: DisputeEvidenceAction.Submitted,
} as const;
type PromptKind = (typeof PromptKind)[keyof typeof PromptKind];

type Prompt = { kind: PromptKind; packId: string };

export function OrderDisputesPanel({ orderId }: { orderId: string }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const allowed = can(auth, Action.Payments.Resolve);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const query = useQuery({
    queryKey: [QueryKey.OrderDisputes, orderId],
    queryFn: () => getOrderDisputes({ data: { orderId } }),
    enabled: allowed,
  });
  const rows = query.data?.ok ? query.data.rows : [];
  if (!allowed || rows.length === 0) return null;

  async function refresh(message: string | null) {
    await queryClient.invalidateQueries({ queryKey: [QueryKey.OrderDisputes, orderId] });
    if (message) toast.success(message);
  }

  async function run(call: () => Promise<{ ok: boolean; message?: string }>) {
    const result = await call().catch(() => ({ ok: false, message: FAILED }));
    if (!result.ok) {
      toast.error(result.message ?? FAILED);
      return false;
    }
    await refresh(SAVED);
    return true;
  }

  async function approve(packId: string | null) {
    if (!packId) return;
    await run(() =>
      decideDisputeEvidence({
        data: { packId, action: DisputeEvidenceAction.Approved, note: null },
      }),
    );
  }

  async function download(packId: string) {
    const result = await exportDisputeEvidence({ data: { packId } }).catch(() => null);
    if (!result?.ok) {
      toast.error(result?.message ?? FAILED);
      return;
    }
    const blob = new Blob([result.pack.json], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${FILE_PREFIX}${result.pack.id}${FILE_SUFFIX}`;
    link.click();
    URL.revokeObjectURL(url);
    await refresh(null);
  }

  async function submitPrompt(note: string) {
    if (!prompt) return false;
    const result = await decideDisputeEvidence({
      data: { packId: prompt.packId, action: prompt.kind, note },
    }).catch(() => ({ ok: false as const, message: FAILED }));
    if (!result.ok) return result.message ?? FAILED;
    await refresh(SAVED);
    return null;
  }

  return (
    <SectionCard icon={Gavel} title={TITLE}>
      <p className="text-sm text-muted-foreground">{INTRO}</p>
      <ul className="mt-3 space-y-2">
        {rows.map((row) => (
          <DisputeRow
            key={row.disputeId}
            row={row}
            onBuild={() => run(() => buildDisputeEvidence({ data: { disputeId: row.disputeId } }))}
            onApprove={() => approve(row.packId)}
            onExport={() => (row.packId ? download(row.packId) : undefined)}
            onPrompt={(kind) => row.packId && setPrompt({ kind, packId: row.packId })}
          />
        ))}
      </ul>
      <ReasonDialog
        key={`${prompt?.kind}-${prompt?.packId}`}
        open={prompt !== null}
        onOpenChange={(next) => !next && setPrompt(null)}
        icon={Gavel}
        title={prompt?.kind === PromptKind.Reject ? REJECT : SUBMITTED}
        description={prompt?.kind === PromptKind.Reject ? REJECT_DESCRIPTION : SUBMIT_DESCRIPTION}
        confirmLabel={prompt?.kind === PromptKind.Reject ? REJECT : SUBMITTED}
        minLength={DISPUTE_NOTE_MIN}
        maxLength={DISPUTE_NOTE_MAX}
        destructive={false}
        onSubmit={submitPrompt}
      />
    </SectionCard>
  );
}

function DisputeRow({
  row,
  onBuild,
  onApprove,
  onExport,
  onPrompt,
}: {
  row: DisputeOverviewRow;
  onBuild: () => void;
  onApprove: () => void;
  onExport: () => void;
  onPrompt: (kind: PromptKind) => void;
}) {
  const open = row.state === DisputeState.NeedsResponse;
  const status = row.packStatus;
  const due = row.dueState ? disputeDueLabels[row.dueState] : null;
  const detail = [
    disputeStateLabels[row.state],
    formatMoney(row.amountCents, row.currency),
    row.dueAt ? `prazo ${formatDateTime(row.dueAt)}` : null,
    due,
    status ? `pacote v${row.packRevision}: ${disputePackStatusLabels[status]}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const decidable = open && status === DisputePackStatus.Draft;
  const approved = status === DisputePackStatus.Approved;
  return (
    <li className="space-y-2 rounded-xl border border-border bg-background p-3 text-sm">
      <p>{detail}</p>
      <div className="flex flex-wrap gap-2">
        {open && status !== DisputePackStatus.Submitted ? (
          <Button type="button" size="sm" variant="outline" onClick={onBuild}>
            {BUILD}
          </Button>
        ) : null}
        {decidable ? (
          <>
            <Button type="button" size="sm" variant="outline" onClick={onApprove}>
              {APPROVE}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onPrompt(PromptKind.Reject)}
            >
              {REJECT}
            </Button>
          </>
        ) : null}
        {approved ? (
          <>
            <Button type="button" size="sm" variant="outline" onClick={onExport}>
              {EXPORT}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onPrompt(PromptKind.Submit)}
            >
              {SUBMITTED}
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}
