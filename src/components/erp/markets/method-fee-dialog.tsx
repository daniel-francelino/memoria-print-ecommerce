import { useQueryClient } from "@tanstack/react-query";
import { Percent } from "lucide-react";
import { useState } from "react";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import {
  MoneyField,
  NumberField,
  SelectField,
  TextField,
} from "@/components/shared/admin/form-fields";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { setMethodFeeCurrency } from "@/lib/erp/markets/store-limits.functions";
import type { MethodFeeRow } from "@/lib/erp/markets/store-limits-types";
import { centsToEurosInput, parseEurosToCents } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { methodFeeCurrencyInput } from "@/lib/shared/shop/schemas";

const TITLE = "Taxa do método por moeda";
const DESCRIPTION =
  "Taxa cobrada pelo método de pagamento nesta moeda: percentual mais valor fixo. Sem taxa definida, os preços nesta moeda ficam bloqueados.";
const METHOD_LABEL = "Método";
const CURRENCY_LABEL = "Moeda (código de 3 letras)";
const BPS_LABEL = "Percentual (pontos-base, 100 = 1%)";
const FIXED_LABEL = "Valor fixo";
const SUBMIT_LABEL = "Salvar";
const SUCCESS = "Taxa por moeda salva.";
const INVALID = "Confira o método, a moeda, o percentual e o valor fixo.";
const CURRENCY_LENGTH = 3;

const digits = (value: string) => value.replace(/\D/g, "");

export function MethodFeeDialog({
  fee,
  methods,
  open,
  onOpenChange,
}: {
  fee: MethodFeeRow | null;
  methods: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const action = useServerAction();
  const [method, setMethod] = useState(fee?.method ?? methods[0] ?? "");
  const [currency, setCurrency] = useState(fee?.currency ?? "");
  const [bps, setBps] = useState(fee ? String(fee.feeBps) : "");
  const [fixed, setFixed] = useState(centsToEurosInput(fee?.feeFixedCents ?? null));
  const [error, setError] = useState<string | null>(null);

  const refetch = () => client.invalidateQueries({ queryKey: [QueryKey.StoreLimits] });

  async function submit() {
    setError(null);
    const cents = parseEurosToCents(fixed);
    const parsed = methodFeeCurrencyInput.safeParse({
      method,
      currency: currency.trim().toUpperCase(),
      feeBps: bps === "" ? Number.NaN : Number(bps),
      feeFixedCents: cents ?? Number.NaN,
      version: fee?.version ?? null,
    });
    if (!parsed.success) {
      setError(INVALID);
      return;
    }
    const ok = await action.run(() => setMethodFeeCurrency({ data: parsed.data }), {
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
      icon={Percent}
      title={TITLE}
      description={DESCRIPTION}
      busy={action.busy}
      submitLabel={SUBMIT_LABEL}
      onSubmit={() => void submit()}
    >
      <SelectField
        id="method-fee-method"
        label={METHOD_LABEL}
        value={method}
        onValueChange={setMethod}
        options={methods.map((code) => ({ value: code, label: code }))}
        disabled={action.busy || fee !== null}
      />
      <TextField
        id="method-fee-currency"
        label={CURRENCY_LABEL}
        value={currency}
        onValueChange={(value) => setCurrency(value.toUpperCase())}
        maxLength={CURRENCY_LENGTH}
        disabled={action.busy || fee !== null}
      />
      <NumberField
        id="method-fee-bps"
        label={BPS_LABEL}
        value={bps}
        onValueChange={(value) => setBps(digits(value))}
        disabled={action.busy}
      />
      <MoneyField
        id="method-fee-fixed"
        label={FIXED_LABEL}
        value={fixed}
        onValueChange={setFixed}
        error={error ?? undefined}
        disabled={action.busy}
      />
    </FormDialog>
  );
}
