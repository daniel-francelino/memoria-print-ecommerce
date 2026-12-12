import { useRouter } from "@tanstack/react-router";
import { Truck } from "lucide-react";
import { useState } from "react";
import { Section } from "@/components/erp/fairs/fair-panels-shared";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import {
  setMarketShippingChoice,
  setMarketShippingLiveQuote,
} from "@/lib/erp/markets/markets.functions";
import { setMarketShippingSwitchSchema } from "@/lib/erp/markets/schemas";
import type { MarketDetail } from "@/lib/erp/markets/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { isSellingState } from "@/lib/shared/markets/rules";
import { MARKET_REASON_MAX } from "@/lib/shared/markets/types";

const SwitchKind = { Choice: "choice", Live: "live" } as const;
type SwitchKind = (typeof SwitchKind)[keyof typeof SwitchKind];

const TEXT = {
  title: "Envio no checkout",
  choiceLabel: "Escolha do método de envio",
  choiceHelp: "O cliente escolhe entre as opções de envio calculadas para o carrinho.",
  liveLabel: "Cotação de envio ao vivo",
  liveHelp: "O preço e o prazo do envio vêm da cotação do fornecedor no momento da compra.",
  liveNeedsChoice: "Ligue primeiro a escolha do método de envio.",
  locked:
    "Estes controles só mudam com o mercado fechado, em lista de espera ou pausado. Feche o mercado, altere e abra de novo.",
  readOnly: "Sem permissão para configurar mercados.",
  notQuoted: "O envio deste mercado não é por cotação.",
  confirm: "Confirmar",
  success: "Configuração de envio atualizada.",
  failure: "Não foi possível alterar a configuração de envio.",
  on: "ligar",
  off: "desligar",
} as const;

export function MarketShippingSwitches({ market }: { market: MarketDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState<{ kind: SwitchKind; enabled: boolean } | null>(null);

  const canConfigure = can(auth, Action.Markets.Configure);
  const locked = isSellingState(market.state);
  const notQuoted = (market.shippingMode ?? "quoted") !== "quoted";
  const editable = canConfigure && !locked && !notQuoted;
  const note = !canConfigure
    ? TEXT.readOnly
    : locked
      ? TEXT.locked
      : notQuoted
        ? TEXT.notQuoted
        : null;

  async function submit(reason: string) {
    if (!pending) return false;
    const parsed = setMarketShippingSwitchSchema.safeParse({
      marketId: market.id,
      enabled: pending.enabled,
      reason,
      version: market.version,
    });
    if (!parsed.success) return TEXT.failure;
    try {
      const run =
        pending.kind === SwitchKind.Choice ? setMarketShippingChoice : setMarketShippingLiveQuote;
      const result = await run({ data: parsed.data });
      if (!result.ok) return result.message;
    } catch {
      return TEXT.failure;
    }
    await router.invalidate();
    return null;
  }

  const target = pending ? (pending.enabled ? TEXT.on : TEXT.off) : "";
  const targetLabel = pending?.kind === SwitchKind.Choice ? TEXT.choiceLabel : TEXT.liveLabel;

  return (
    <Section title={TEXT.title} icon={Truck}>
      <div className="space-y-4">
        <SwitchRow
          id="market-shipping-choice"
          label={TEXT.choiceLabel}
          help={TEXT.choiceHelp}
          checked={market.shippingMethodChoice}
          disabled={!editable}
          onChange={(enabled) => setPending({ kind: SwitchKind.Choice, enabled })}
        />
        <SwitchRow
          id="market-shipping-live"
          label={TEXT.liveLabel}
          help={market.shippingMethodChoice ? TEXT.liveHelp : TEXT.liveNeedsChoice}
          checked={market.shippingLiveQuote}
          disabled={!editable || !market.shippingMethodChoice}
          onChange={(enabled) => setPending({ kind: SwitchKind.Live, enabled })}
        />
        {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      </div>
      <ReasonDialog
        key={`${pending?.kind}-${pending?.enabled}`}
        open={pending !== null}
        onOpenChange={(next) => !next && setPending(null)}
        icon={Truck}
        title={`${target.charAt(0).toUpperCase()}${target.slice(1)}: ${targetLabel}`}
        description="A mudança fica registrada no histórico do mercado com o motivo."
        confirmLabel={TEXT.confirm}
        maxLength={MARKET_REASON_MAX}
        destructive={false}
        onSubmit={submit}
      />
    </Section>
  );
}

function SwitchRow({
  id,
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-0.5">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-sm text-muted-foreground">{help}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-label={label}
      />
    </div>
  );
}
