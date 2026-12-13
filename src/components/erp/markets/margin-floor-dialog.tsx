import { useQueryClient } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import { useState } from "react";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { MoneyField, TextAreaField } from "@/components/shared/admin/form-fields";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { setMarginFloor } from "@/lib/erp/markets/store-limits.functions";
import type { MarginFloorRow } from "@/lib/erp/markets/store-limits-types";
import { centsToEurosInput, parseEurosToCents } from "@/lib/shared/format";
import { MARKET_REASON_MAX } from "@/lib/shared/markets/types";
import { QueryKey } from "@/lib/shared/query-keys";
import { marginFloorInput } from "@/lib/shared/shop/schemas";

const TITLE_PREFIX = "Mínimo da loja em";
const DESCRIPTION =
  "Lucro mínimo por unidade nesta moeda, depois do custo de produção e das taxas. Subir o valor tira da loja os produtos que ficam abaixo dele. A mudança fica registrada com o motivo.";
const AMOUNT_LABEL = "Valor mínimo";
const REASON_LABEL = "Motivo (obrigatório)";
const SUBMIT_LABEL = "Salvar";
const SUCCESS = "Mínimo da loja salvo.";
const AMOUNT_INVALID = "Indique um valor válido.";
const REASON_REQUIRED = "Indique o motivo da mudança.";
const REASON_TOO_LONG = `O motivo pode ter no máximo ${MARKET_REASON_MAX} caracteres.`;

const reasonMessage = (reason: string) =>
  reason.trim().length > MARKET_REASON_MAX ? REASON_TOO_LONG : REASON_REQUIRED;

export function MarginFloorDialog({
  floor,
  open,
  onOpenChange,
}: {
  floor: MarginFloorRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const action = useServerAction();
  const [amount, setAmount] = useState(centsToEurosInput(floor.minCents));
  const [reason, setReason] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const refetch = () => client.invalidateQueries({ queryKey: [QueryKey.StoreLimits] });

  async function submit() {
    setAmountError(null);
    setReasonError(null);
    const cents = parseEurosToCents(amount);
    if (cents === null || cents === undefined) {
      setAmountError(AMOUNT_INVALID);
      return;
    }
    const parsed = marginFloorInput.safeParse({
      currency: floor.currency,
      cents,
      reason,
      version: floor.version,
    });
    if (!parsed.success) {
      const reasonInvalid = parsed.error.issues.some((issue) => issue.path[0] === "reason");
      setReasonError(reasonInvalid ? reasonMessage(reason) : null);
      setAmountError(reasonInvalid ? null : AMOUNT_INVALID);
      return;
    }
    const ok = await action.run(() => setMarginFloor({ data: parsed.data }), {
      success: SUCCESS,
      after: refetch,
    });
    if (ok) onOpenChange(false);
    else await refetch();
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={Banknote}
      title={`${TITLE_PREFIX} ${floor.currency}`}
      description={DESCRIPTION}
      busy={action.busy}
      submitLabel={SUBMIT_LABEL}
      onSubmit={() => void submit()}
    >
      <MoneyField
        id={`margin-floor-${floor.currency}`}
        label={AMOUNT_LABEL}
        value={amount}
        onValueChange={setAmount}
        error={amountError ?? undefined}
        disabled={action.busy}
      />
      <TextAreaField
        id={`margin-floor-reason-${floor.currency}`}
        label={REASON_LABEL}
        rows={3}
        maxLength={MARKET_REASON_MAX}
        value={reason}
        onValueChange={setReason}
        disabled={action.busy}
        error={reasonError ?? undefined}
      />
    </FormDialog>
  );
}
