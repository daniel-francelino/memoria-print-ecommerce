import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { podExceptionCostInput } from "@/lib/erp/pod/exceptions-schemas";
import {
  linkPodExceptionReprint,
  listPodExceptionReprints,
  recordPodExceptionCost,
} from "@/lib/erp/pod/exceptions.functions";
import {
  POD_EXCEPTION_TEXT_MAX,
  POD_EXCEPTION_TEXT_MIN,
  PodExceptionCostBearer,
  PodExceptionCostKind,
  podExceptionCostBearerLabels,
  podExceptionCostKindLabels,
  type PodExceptionView,
} from "@/lib/erp/pod/exceptions-types";
import { podReprintReasonLabels, type PodReprintReason } from "@/lib/erp/pod/reprint/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const LABEL = "Registrar custo";
const DESCRIPTION =
  "Anote o custo desta ocorrência e quem paga. É só um registro de custo: não cria cobrança, reembolso nem receita, e impostos de importação seguem pendentes do contador.";
const AMOUNT_LABEL = "Valor (em centavos)";
const CURRENCY_LABEL = "Moeda (ex.: EUR)";
const NOTE_HINT = "Descreva o custo na observação abaixo.";
const FORM_ERROR = "Confira o valor, a moeda e a observação do custo.";
const SAVED = "Custo registrado.";
const FAILED = "Não foi possível registrar o custo.";
const NO_REPRINT = "none";
const REPRINT_LABEL = "Vincular a uma reimpressão";
const NO_REPRINT_LABEL = "Nenhuma (custo avulso)";
const REPRINT_HINT =
  "Com reimpressão, o custo já é o cobrado pela Gelato no novo pedido: não informe valor nem moeda.";
const CENTS_PATTERN = /^\d{1,10}$/;

const kindOptions = Object.values(PodExceptionCostKind).map((value) => ({
  value,
  label: podExceptionCostKindLabels[value],
}));
const bearerOptions = Object.values(PodExceptionCostBearer).map((value) => ({
  value,
  label: podExceptionCostBearerLabels[value],
}));

export function OrderPodExceptionCost({ view }: { view: PodExceptionView }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>(PodExceptionCostKind.Reshipment);
  const [bearer, setBearer] = useState<string>(PodExceptionCostBearer.Brand);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [reprint, setReprint] = useState(NO_REPRINT);
  const reprints = useQuery({
    queryKey: [QueryKey.PodExceptions, view.id, "reprints"],
    queryFn: () => listPodExceptionReprints({ data: { exceptionId: view.id } }),
    enabled: open,
  });
  const reprintOptions = [
    { value: NO_REPRINT, label: NO_REPRINT_LABEL },
    ...(reprints.data?.ok ? reprints.data.reprints : []).map((row) => ({
      value: row.podOrderId,
      label: `${podReprintReasonLabels[row.reasonCode as PodReprintReason] ?? row.reasonCode} · ${formatDateTime(row.createdAt)}`,
    })),
  ];
  const linked = reprint !== NO_REPRINT;

  async function submit(note: string) {
    if (linked)
      return finish(
        linkPodExceptionReprint({
          data: {
            exceptionId: view.id,
            version: view.version,
            requestKey,
            reprintPodOrderId: reprint,
            note,
          },
        }),
      );
    if (!CENTS_PATTERN.test(amount.trim())) return FORM_ERROR;
    const parsed = podExceptionCostInput.safeParse({
      exceptionId: view.id,
      version: view.version,
      requestKey,
      costKind: kind,
      bearer,
      amountCents: Number(amount),
      currency,
      note,
    });
    if (!parsed.success) return FORM_ERROR;
    return finish(recordPodExceptionCost({ data: parsed.data }));
  }

  async function finish(call: Promise<{ ok: boolean; message?: string }>) {
    const result = await call.catch(() => ({ ok: false, message: FAILED }));
    if (!result.ok) return result.message ?? FAILED;
    toast.success(SAVED);
    setRequestKey(crypto.randomUUID());
    setAmount("");
    setReprint(NO_REPRINT);
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PodExceptions] });
    return null;
  }

  if (!can(auth, Action.Payments.Resolve)) return null;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`${LABEL}: Pedido #${view.orderNumber}`}
        onClick={() => setOpen(true)}
      >
        <Coins aria-hidden="true" />
        {LABEL}
      </Button>
      <ReasonDialog
        key={`${view.id}-${view.version}`}
        open={open}
        onOpenChange={setOpen}
        icon={Coins}
        title={`${LABEL}: Pedido #${view.orderNumber}`}
        description={DESCRIPTION}
        confirmLabel={LABEL}
        minLength={POD_EXCEPTION_TEXT_MIN}
        maxLength={POD_EXCEPTION_TEXT_MAX}
        destructive={false}
        onSubmit={submit}
      >
        <SelectField
          id="pod-exception-cost-reprint"
          label={REPRINT_LABEL}
          value={reprint}
          onValueChange={setReprint}
          options={reprintOptions}
        />
        {linked ? <p className="text-xs text-muted-foreground">{REPRINT_HINT}</p> : null}
        {linked ? null : (
          <>
            <SelectField
              id="pod-exception-cost-kind"
              label="Tipo de custo"
              value={kind}
              onValueChange={setKind}
              options={kindOptions}
            />
            <SelectField
              id="pod-exception-cost-bearer"
              label="Quem paga"
              value={bearer}
              onValueChange={setBearer}
              options={bearerOptions}
            />
            <TextField
              id="pod-exception-cost-amount"
              label={AMOUNT_LABEL}
              required
              value={amount}
              onValueChange={setAmount}
              maxLength={10}
              inputMode="numeric"
            />
            <TextField
              id="pod-exception-cost-currency"
              label={CURRENCY_LABEL}
              required
              value={currency}
              onValueChange={setCurrency}
              maxLength={3}
              hint={NOTE_HINT}
            />
          </>
        )}
      </ReasonDialog>
    </>
  );
}
