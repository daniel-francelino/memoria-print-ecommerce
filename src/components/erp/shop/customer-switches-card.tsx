import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ToggleRight } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  getCustomerSwitches,
  setCustomerSwitches,
} from "@/lib/erp/shop/customer-switches.functions";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import { shopSettingsInput } from "@/lib/shared/shop/schemas";

const CARD_TITLE = "Área do cliente";
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar as opções da área do cliente.";
const RETRY = "Tentar novamente";
const NO_PERMISSION = "Você não tem permissão para alterar estas opções.";
const CONFIRM_TITLE_PREFIX = "Ligar";
const CONFIRM_ACTION = "Ligar";
const CONFIRM_INTRO = "Confirme que estas condições já foram cumpridas:";

const SWITCHES = [
  {
    id: "customer-cancellation-enabled",
    field: "customer_cancellation_enabled",
    label: "Cancelamento pelo cliente",
    warning:
      "Só ligue depois de: envio ao Gelato ativo, simulado de reembolso da Stripe em modo de teste aprovado, e decisão do contador sobre o valor devido ao cancelar.",
    conditions: [
      "O envio ao Gelato está ativo.",
      "O simulado de reembolso da Stripe em modo de teste foi aprovado.",
      "O contador definiu quem baixa o valor devido ao cancelar.",
    ],
    on: "Cancelamento pelo cliente ligado.",
    off: "Cancelamento pelo cliente desligado.",
  },
  {
    id: "customer-invoices-enabled",
    field: "customer_invoices_enabled",
    label: "Documentos na área do cliente",
    warning:
      "Só ligue depois de o contador confirmar qual documento o comprador recebe. Nenhum texto fiscal é exibido.",
    conditions: ["O contador confirmou qual documento o comprador recebe."],
    on: "Documentos na área do cliente ligados.",
    off: "Documentos na área do cliente desligados.",
  },
  {
    id: "order-before-payment-enabled",
    field: "order_before_payment_enabled",
    label: "Encomenda criada antes do pagamento",
    warning:
      "Só ligue depois de o agendador chamar a rota de tarefas em produção, com pagamento só por cartão e carteiras digitais. Desligar não apaga encomendas já a aguardar pagamento.",
    conditions: [
      "O agendador externo chama a rota de tarefas em produção.",
      "O pagamento está limitado a cartão e carteiras digitais.",
      "A equipa sabe resolver pagamentos recebidos após a expiração.",
    ],
    on: "Encomenda antes do pagamento ligada.",
    off: "Encomenda antes do pagamento desligada.",
  },
] as const;

type SwitchItem = (typeof SWITCHES)[number];

export function CustomerSwitchesCard() {
  const auth = useAuth();
  const client = useQueryClient();
  const action = useServerAction();
  const [pending, setPending] = useState<SwitchItem | null>(null);
  const query = useQuery({
    queryKey: [QueryKey.CustomerSwitches],
    queryFn: () => getCustomerSwitches(),
  });
  const data = query.data;

  if (query.isPending) {
    return (
      <SectionCard title={CARD_TITLE} icon={ToggleRight}>
        <p className="text-sm text-muted-foreground">{LOADING}</p>
      </SectionCard>
    );
  }

  if (query.isError || !data?.ok) {
    const message = data && !data.ok ? data.message : LOAD_ERROR;
    return (
      <SectionCard title={CARD_TITLE} icon={ToggleRight} className="space-y-3">
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          {RETRY}
        </Button>
      </SectionCard>
    );
  }

  const { switches } = data;
  const canManage = can(auth, Action.Shop.Manage);

  function valueOf(field: SwitchItem["field"]) {
    if (field === "customer_cancellation_enabled") return switches.cancellationEnabled;
    if (field === "customer_invoices_enabled") return switches.invoicesEnabled;
    return switches.orderBeforePaymentEnabled;
  }

  const refetch = () => client.invalidateQueries({ queryKey: [QueryKey.CustomerSwitches] });

  async function apply(item: SwitchItem, next: boolean) {
    const parsed = shopSettingsInput.safeParse({
      patch: { [item.field]: next },
      version: switches.version,
    });
    if (!parsed.success) return false;
    const ok = await action.run(() => setCustomerSwitches({ data: parsed.data }), {
      success: next ? item.on : item.off,
      after: refetch,
    });
    if (!ok) await refetch();
    return ok;
  }

  function toggle(item: SwitchItem, next: boolean) {
    if (next) return setPending(item);
    void apply(item, false);
  }

  return (
    <SectionCard title={CARD_TITLE} icon={ToggleRight} className="space-y-4">
      {SWITCHES.map((item) => {
        const warningId = `${item.id}-warning`;
        const reasonId = `${item.id}-reason`;
        const describedBy = canManage ? warningId : `${warningId} ${reasonId}`;
        return (
          <div key={item.id} className="space-y-1">
            <div className="flex min-h-11 items-center gap-2">
              <Switch
                id={item.id}
                checked={valueOf(item.field)}
                disabled={!canManage || action.busy}
                aria-describedby={describedBy}
                onCheckedChange={(next) => toggle(item, next)}
              />
              <Label htmlFor={item.id}>{item.label}</Label>
            </div>
            <p id={warningId} className="text-sm text-muted-foreground">
              {item.warning}
            </p>
            {canManage ? null : (
              <p id={reasonId} className="text-sm text-muted-foreground">
                {NO_PERMISSION}
              </p>
            )}
          </div>
        );
      })}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={pending ? `${CONFIRM_TITLE_PREFIX} ${pending.label.toLowerCase()}?` : ""}
        description={
          <div className="space-y-2">
            <p>{CONFIRM_INTRO}</p>
            <ul className="list-disc space-y-1 pl-5">
              {pending?.conditions.map((condition) => (
                <li key={condition}>{condition}</li>
              ))}
            </ul>
          </div>
        }
        confirmLabel={CONFIRM_ACTION}
        busy={action.busy}
        onConfirm={() => (pending ? apply(pending, true) : false)}
      />
    </SectionCard>
  );
}
