import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { MethodFeeDialog } from "@/components/erp/markets/method-fee-dialog";
import { NumberField, TextAreaField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { getStoreLimits, setFxBuffer } from "@/lib/erp/markets/store-limits.functions";
import type { MethodFeeRow } from "@/lib/erp/markets/store-limits-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney } from "@/lib/shared/format";
import { MARKET_REASON_MAX } from "@/lib/shared/markets/types";
import { QueryKey } from "@/lib/shared/query-keys";
import { fxBufferInput } from "@/lib/shared/shop/schemas";

const CARD_TITLE = "Moedas: câmbio e taxas";
const INTRO =
  "Preços em moedas diferentes do euro só abrem com a margem de câmbio definida e com a taxa de cada método na moeda.";
const BUFFER_TITLE = "Margem de câmbio";
const BUFFER_HINT =
  "Pontos-base (100 = 1%) somados ao custo convertido para cobrir câmbio e variação. Vale só para moedas não base.";
const BUFFER_LABEL = "Margem (pontos-base)";
const BUFFER_UNSET = "Não definida: preços em outras moedas ficam bloqueados.";
const REASON_LABEL = "Motivo (obrigatório)";
const SAVE_BUFFER = "Salvar margem";
const BUFFER_SUCCESS = "Margem de câmbio salva.";
const BUFFER_INVALID = "Indique a margem (de 0 a 10000) e o motivo.";
const FEES_TITLE = "Taxas por moeda";
const FEES_EMPTY = "Nenhuma taxa por moeda definida.";
const FEE_ADD = "Adicionar taxa";
const FEE_EDIT = "Alterar";
const NO_PERMISSION = "Você não tem permissão para alterar estes valores.";
const BPS_SUFFIX = "pontos-base";

const digits = (value: string) => value.replace(/\D/g, "");

function FxBufferForm({ bps, canConfigure }: { bps: number | null; canConfigure: boolean }) {
  const client = useQueryClient();
  const action = useServerAction();
  const [value, setValue] = useState(bps === null ? "" : String(bps));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refetch = () => client.invalidateQueries({ queryKey: [QueryKey.StoreLimits] });

  async function submit() {
    setError(null);
    const parsed = fxBufferInput.safeParse({
      bps: value === "" ? Number.NaN : Number(value),
      reason,
    });
    if (!parsed.success) {
      setError(BUFFER_INVALID);
      return;
    }
    const ok = await action.run(() => setFxBuffer({ data: parsed.data }), {
      success: BUFFER_SUCCESS,
      after: refetch,
    });
    if (ok) setReason("");
    else await refetch();
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium">{BUFFER_TITLE}</h3>
      <p className="text-sm text-muted-foreground">{BUFFER_HINT}</p>
      {bps === null ? <p className="text-sm text-muted-foreground">{BUFFER_UNSET}</p> : null}
      <NumberField
        id="fx-buffer-bps"
        label={BUFFER_LABEL}
        value={value}
        onValueChange={(next) => setValue(digits(next))}
        disabled={!canConfigure || action.busy}
      />
      <TextAreaField
        id="fx-buffer-reason"
        label={REASON_LABEL}
        rows={2}
        maxLength={MARKET_REASON_MAX}
        value={reason}
        onValueChange={setReason}
        error={error ?? undefined}
        disabled={!canConfigure || action.busy}
      />
      {canConfigure ? (
        <Button
          type="button"
          variant="outline"
          disabled={action.busy}
          onClick={() => void submit()}
        >
          {SAVE_BUFFER}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{NO_PERMISSION}</p>
      )}
    </div>
  );
}

type Editing = { fee: MethodFeeRow | null };

function MethodFees({
  fees,
  methods,
  canManage,
}: {
  fees: MethodFeeRow[];
  methods: string[];
  canManage: boolean;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{FEES_TITLE}</h3>
      {fees.length === 0 ? <p className="text-sm text-muted-foreground">{FEES_EMPTY}</p> : null}
      <ul className="space-y-1">
        {fees.map((fee) => (
          <li
            key={`${fee.method}-${fee.currency}`}
            className="flex min-h-11 items-center justify-between gap-2"
          >
            <span className="text-sm">
              {fee.method} {fee.currency}
              {": "}
              {fee.feeBps} {BPS_SUFFIX} + {formatMoney(fee.feeFixedCents, fee.currency)}
            </span>
            {canManage ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing({ fee })}>
                <Pencil className="size-4" aria-hidden="true" />
                {FEE_EDIT}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {canManage ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setEditing({ fee: null })}>
          <Plus className="size-4" aria-hidden="true" />
          {FEE_ADD}
        </Button>
      ) : null}
      {editing ? (
        <MethodFeeDialog
          key={`${editing.fee?.method ?? "new"}-${editing.fee?.currency ?? ""}-${editing.fee?.version ?? 0}`}
          fee={editing.fee}
          methods={methods}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      ) : null}
    </div>
  );
}

export function CurrencyEconomicsCard() {
  const auth = useAuth();
  const query = useQuery({ queryKey: [QueryKey.StoreLimits], queryFn: () => getStoreLimits() });
  const data = query.data;
  if (!data?.ok || !data.limits.fxBuffer) return null;
  const { fxBuffer, methodFees, methods } = data.limits;

  return (
    <SectionCard title={CARD_TITLE} icon={Coins} className="space-y-5">
      <p className="text-sm text-muted-foreground">{INTRO}</p>
      <FxBufferForm
        key={fxBuffer.bps ?? "unset"}
        bps={fxBuffer.bps}
        canConfigure={can(auth, Action.Markets.Configure)}
      />
      {methodFees ? (
        <MethodFees
          fees={methodFees}
          methods={methods}
          canManage={can(auth, Action.Markets.Configure) && can(auth, Action.Costs.Manage)}
        />
      ) : null}
    </SectionCard>
  );
}
