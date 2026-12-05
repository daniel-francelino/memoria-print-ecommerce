import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PauseCircle, PlayCircle } from "lucide-react";
import { useState } from "react";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { getStorePause, setStorePause } from "@/lib/erp/markets/store-pause.functions";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { MARKET_REASON_MAX } from "@/lib/shared/markets/types";
import { QueryKey } from "@/lib/shared/query-keys";
import { storePauseInput } from "@/lib/shared/shop/schemas";

export function StorePauseCard() {
  const auth = useAuth();
  const client = useQueryClient();
  const action = useServerAction();
  const query = useQuery({ queryKey: [QueryKey.StorePause], queryFn: () => getStorePause() });
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const data = query.data;
  if (!data?.ok) return null;
  const { pause } = data;
  const target = !pause.paused;
  const Icon = target ? PauseCircle : PlayCircle;

  async function submit() {
    setError(null);
    const parsed = storePauseInput.safeParse({ paused: target, reason, version: pause.version });
    if (!parsed.success) {
      setError(
        reason.trim().length > MARKET_REASON_MAX
          ? `O motivo pode ter no máximo ${MARKET_REASON_MAX} caracteres.`
          : "Indique o motivo da mudança.",
      );
      return;
    }
    const ok = await action.run(() => setStorePause({ data: parsed.data }), {
      success: target ? "Loja pausada." : "Loja reaberta.",
      after: () => client.invalidateQueries({ queryKey: [QueryKey.StorePause] }),
    });
    if (ok) setOpen(false);
  }

  return (
    <SectionCard title="Pausa geral da loja" icon={PauseCircle} className="space-y-3">
      <p className="text-sm">
        {pause.paused
          ? "A loja está em pausa: novos pedidos não são aceitos em nenhum mercado. Pedidos já pagos seguem e podem ser enviados à mão."
          : "A loja está aceitando pedidos nos mercados abertos. Use a pausa para interromper novos pedidos em todos os mercados de uma vez."}
      </p>
      {pause.lastReason ? (
        <p className="text-sm text-muted-foreground">Último motivo: {pause.lastReason}</p>
      ) : null}
      {can(auth, Action.Shop.Manage) ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReason("");
            setError(null);
            setOpen(true);
          }}
        >
          <Icon className="size-4" aria-hidden="true" />
          {target ? "Pausar a loja" : "Reabrir a loja"}
        </Button>
      ) : null}
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        icon={Icon}
        title={target ? "Pausar a loja" : "Reabrir a loja"}
        description={
          target
            ? "Novos pedidos deixam de ser aceitos em todos os mercados. Pedidos já pagos continuam e o envio manual segue disponível. A mudança fica registrada com o motivo."
            : "A loja volta a aceitar pedidos nos mercados abertos. A mudança fica registrada com o motivo."
        }
        busy={action.busy}
        submitLabel="Confirmar"
        submitIcon={Icon}
        onSubmit={() => void submit()}
      >
        <TextAreaField
          id="store-pause-reason"
          label="Motivo (obrigatório)"
          rows={3}
          maxLength={MARKET_REASON_MAX}
          value={reason}
          onValueChange={setReason}
          disabled={action.busy}
          error={error ?? undefined}
        />
      </FormDialog>
    </SectionCard>
  );
}
