import { useRouter } from "@tanstack/react-router";
import { ArrowRightLeft } from "lucide-react";
import { useState } from "react";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { SelectField, TextAreaField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { joinCodes } from "@/lib/erp/markets/format";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { setMarketState } from "@/lib/erp/markets/markets.functions";
import { setMarketStateSchema } from "@/lib/erp/markets/schemas";
import type { MarketDetail } from "@/lib/erp/markets/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  checkTransition,
  isSellingState,
  isTransitionAllowed,
  unmetCriteria,
} from "@/lib/shared/markets/rules";
import { MARKET_REASON_MAX, MarketState, marketStateLabels } from "@/lib/shared/markets/types";

const STATES = Object.values(MarketState);

export function MarketStateActions({ market }: { market: MarketDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<MarketState | "">("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const canSwitch = can(auth, Action.Markets.Switch);
  if (!canSwitch && !can(auth, Action.Shop.Manage)) return null;

  const reachable = STATES.filter(
    (state) =>
      isTransitionAllowed(market.state, state) && (canSwitch || state === MarketState.Paused),
  );
  if (reachable.length === 0) return null;
  const verdict = target
    ? checkTransition(
        market.state,
        target,
        market.criteria.map(({ code, status }) => ({ code, status })),
        market.everSelling,
      )
    : null;
  const missing = unmetCriteria(market.criteria);
  const blocked =
    verdict && !verdict.ok
      ? verdict.error === "market_criteria_unmet"
        ? `Faltam critérios para esta mudança: ${joinCodes(missing)}. Cada um tem de estar cumprido ou, no E11, não se aplicar.`
        : market.state === MarketState.Paused && target === MarketState.Open && !market.everSelling
          ? "Este mercado nunca esteve em piloto ou aberto; reabra-o em piloto."
          : "Esta mudança de estado não é possível a partir do estado atual."
      : null;
  const stopsSelling =
    target !== "" &&
    isSellingState(market.state) &&
    (target === MarketState.Closed || target === MarketState.Paused);

  async function submit() {
    setError(null);
    const parsed = setMarketStateSchema.safeParse({
      marketId: market.id,
      to: target,
      reason,
      version: market.version,
    });
    if (!parsed.success) {
      setError(
        !target
          ? "Escolha o novo estado."
          : reason.trim().length > MARKET_REASON_MAX
            ? `O motivo pode ter no máximo ${MARKET_REASON_MAX} caracteres.`
            : "Indique o motivo da mudança.",
      );
      return;
    }
    const ok = await action.run(() => setMarketState({ data: parsed.data }), {
      success: "Estado do mercado atualizado.",
      after: () => router.invalidate(),
    });
    if (ok) setOpen(false);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setTarget("");
          setReason("");
          setError(null);
          setOpen(true);
        }}
      >
        <ArrowRightLeft className="size-4" aria-hidden="true" />
        Mudar estado
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        icon={ArrowRightLeft}
        title="Mudar estado do mercado"
        description="A mudança fica registrada com o motivo. Abrir um mercado é uma decisão da equipe e exige critérios cumpridos ou, no E11, não aplicáveis."
        busy={action.busy}
        submitLabel="Confirmar"
        submitIcon={ArrowRightLeft}
        submitDisabled={!target || blocked !== null}
        onSubmit={() => void submit()}
      >
        <SelectField
          id="market-target"
          label="Novo estado"
          required
          value={target}
          onValueChange={(value) => setTarget(value as MarketState)}
          options={reachable.map((state) => ({ value: state, label: marketStateLabels[state] }))}
          placeholder="Escolha o estado"
          disabled={action.busy}
          error={blocked ?? undefined}
        />
        {stopsSelling ? (
          <p className="text-sm text-muted-foreground">
            Novas compras deixam de ser aceitas neste mercado.
          </p>
        ) : null}
        <TextAreaField
          id="market-reason"
          label="Motivo (obrigatório)"
          rows={3}
          maxLength={MARKET_REASON_MAX}
          value={reason}
          onValueChange={setReason}
          disabled={action.busy}
          error={error ?? undefined}
        />
      </FormDialog>
    </>
  );
}
