import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { SelectField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import {
  getPodReprintPreview,
  reprintOrderAtProvider,
} from "@/lib/erp/pod/reprint/reprint.functions";
import {
  PodReprintBearer,
  PodReprintReason,
  podReprintBearerLabels,
  podReprintReasonLabels,
} from "@/lib/erp/pod/reprint/types";
import {
  POD_SEND_REASON_MAX,
  POD_SEND_REASON_MIN,
  podBlockerLabels,
} from "@/lib/erp/pod/send-types";
import type { PodBlocker } from "@/lib/erp/pod/send-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const TITLE = "Reimpressão";
const BUTTON_LABEL = "Reimprimir";
const DIALOG_DESCRIPTION =
  "Cria um novo pedido na Gelato com a referência -R. Não gera cobrança nem receita: é só custo. Atenção: o custo se soma ao do pedido original e, se a Gelato não aceitar a reclamação, quem paga é a marca. Confirme só depois de conferir o defeito. Motivo, quem paga e a observação ficam registrados com o seu nome.";
const NO_ESTIMATE = "Sem cotação completa para estimar o custo.";
const LIMIT_REACHED = "Este pedido já atingiu o limite de reimpressões.";
const DONE = "Reimpressão enviada à Gelato.";
const FAILED = "Não foi possível reimprimir o pedido.";
const NOTE_LABEL = "Descreva o defeito ou o problema (obrigatório)";

const reasonOptions = Object.values(PodReprintReason).map((value) => ({
  value,
  label: podReprintReasonLabels[value],
}));
const bearerOptions = Object.values(PodReprintBearer).map((value) => ({
  value,
  label: podReprintBearerLabels[value],
}));

export function OrderPodReprint({ orderId }: { orderId: string }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const allowed = can(auth, Action.Pod.Reprint) && can(auth, Action.Pod.View);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(PodReprintReason.ProductionDefect);
  const [bearer, setBearer] = useState<string>(PodReprintBearer.GelatoClaim);
  const query = useQuery({
    queryKey: [QueryKey.PodReprint, orderId],
    queryFn: () => getPodReprintPreview({ data: { orderId } }),
    enabled: allowed,
  });
  const preview = query.data?.ok ? query.data.preview : null;
  if (!allowed || !preview || !preview.podOrderId) return null;

  const estimate =
    preview.estimatedCents !== null && preview.currency
      ? `Custo estimado pela cotação mais recente: ${formatMoney(preview.estimatedCents, preview.currency)}.`
      : NO_ESTIMATE;
  const limitReached = preview.used >= preview.limit;
  const blockers = preview.blockers.map((code) => podBlockerLabels[code as PodBlocker] ?? code);

  async function submit(note: string): Promise<string | null | false> {
    if (!preview?.podOrderId || preview.version === null) return false;
    const result = await reprintOrderAtProvider({
      data: {
        podOrderId: preview.podOrderId,
        version: preview.version,
        reasonCode: reason as PodReprintReason,
        bearer: bearer as PodReprintBearer,
        note,
        confirmed: true,
      },
    }).catch(() => ({ ok: false as const, message: FAILED }));
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PodReprint, orderId] });
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PodSendQueue] });
    if (!result.ok) return result.message ?? FAILED;
    toast.success(DONE);
    return null;
  }

  return (
    <SectionCard icon={Printer} title={TITLE}>
      <p className="text-sm text-muted-foreground">
        {`Pedido ${preview.referenceId} entregue. Reimpressões: ${preview.used} de ${preview.limit}. `}
        {estimate}
      </p>
      {limitReached ? <p className="text-sm text-destructive">{LIMIT_REACHED}</p> : null}
      {blockers.length > 0 ? (
        <ul className="list-disc pl-4 text-xs text-destructive">
          {blockers.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-3"
        disabled={!preview.eligible}
        onClick={() => setOpen(true)}
      >
        <Printer aria-hidden="true" />
        {BUTTON_LABEL}
      </Button>
      <ReasonDialog
        key={`${preview.podOrderId}-${preview.version}`}
        open={open}
        onOpenChange={setOpen}
        icon={Printer}
        title={`${BUTTON_LABEL}: pedido ${preview.referenceId}`}
        description={`${DIALOG_DESCRIPTION} ${estimate}`}
        confirmLabel={BUTTON_LABEL}
        minLength={POD_SEND_REASON_MIN}
        maxLength={POD_SEND_REASON_MAX}
        destructive
        onSubmit={submit}
      >
        <SelectField
          id="reprint-reason"
          label="Motivo"
          value={reason}
          onValueChange={setReason}
          options={reasonOptions}
        />
        <SelectField
          id="reprint-bearer"
          label="Quem paga o custo"
          value={bearer}
          onValueChange={setBearer}
          options={bearerOptions}
        />
        <p className="text-xs text-muted-foreground">{NOTE_LABEL}</p>
      </ReasonDialog>
    </SectionCard>
  );
}
