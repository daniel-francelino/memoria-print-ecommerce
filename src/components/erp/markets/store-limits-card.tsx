import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, Pencil } from "lucide-react";
import { useState } from "react";
import { MarginFloorDialog } from "@/components/erp/markets/margin-floor-dialog";
import { NumberField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { getStoreLimits, setStoreCaps } from "@/lib/erp/markets/store-limits.functions";
import type {
  MarginFloorRow,
  StoreCapState,
  StoreCapUsage,
} from "@/lib/erp/markets/store-limits-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { shopSettingsInput } from "@/lib/shared/shop/schemas";

const CARD_TITLE = "Limites da loja";
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar os limites da loja.";
const RETRY = "Tentar novamente";
const INTRO =
  "Um mercado só entra em piloto com um mínimo definido para a sua moeda. O limite de pedidos é opcional.";
const CAP_TITLE = "Limite de pedidos (válvula de segurança)";
const CAP_COPY =
  "Quando ativo, ao atingir o limite a loja deixa de aceitar novos pedidos até haver vaga. Não é a meta de vendas e vale para a loja inteira, em todos os mercados.";
const SWITCH_LABEL = "Ativar limite de pedidos";
const DAILY_LABEL = "Pedidos por dia (24 h)";
const DAILY_HINT = "Deixe vazio para não limitar por dia. Só editável com o limite ativo.";
const WEEKLY_LABEL = "Pedidos por semana (7 dias)";
const SAVE_CAPS = "Salvar limites";
const CAPS_SUCCESS = "Limites de pedidos salvos.";
const CAPS_INVALID = "Indique um limite semanal válido e um limite diário válido ou vazio.";
const USAGE_TITLE = "Em uso agora";
const USAGE_DAILY = "Últimas 24 h";
const USAGE_WEEKLY = "Últimos 7 dias";
const USAGE_UNAVAILABLE = "Contagem indisponível no momento.";
const NEXT_FREE = "próxima vaga em";
const FLOORS_TITLE = "Mínimo da loja por moeda";
const FLOORS_HINT = "Lucro mínimo por unidade, depois do custo e das taxas.";
const FLOOR_UNSET = "Não definido";
const FLOOR_EDIT = "Alterar";
const NO_PERMISSION = "Você não tem permissão para alterar estes limites.";

const digits = (value: string) => value.replace(/\D/g, "");

function UsageLine({
  label,
  count,
  cap,
  nextFreeAt,
}: {
  label: string;
  count: number;
  cap: number | null;
  nextFreeAt: string | null;
}) {
  return (
    <li className="flex flex-wrap justify-between gap-2 text-sm">
      <span>{label}</span>
      <span className="text-muted-foreground">
        {count}
        {cap === null ? "" : ` de ${cap}`}
        {nextFreeAt ? ` · ${NEXT_FREE} ${formatDateTime(nextFreeAt)}` : ""}
      </span>
    </li>
  );
}

function CapsForm({ caps, canManage }: { caps: StoreCapState; canManage: boolean }) {
  const client = useQueryClient();
  const action = useServerAction();
  const [active, setActive] = useState(caps.active);
  const [daily, setDaily] = useState(caps.dailyCap === null ? "" : String(caps.dailyCap));
  const [weekly, setWeekly] = useState(String(caps.weeklyCap));
  const [error, setError] = useState<string | null>(null);

  const refetch = () => client.invalidateQueries({ queryKey: [QueryKey.StoreLimits] });

  async function submit() {
    setError(null);
    const parsed = shopSettingsInput.safeParse({
      patch: {
        daily_order_cap: daily.trim() === "" ? null : Number(daily),
        weekly_order_cap_default: Number(weekly),
        weekly_order_cap_active: active,
      },
      version: caps.version,
    });
    if (!parsed.success) {
      setError(CAPS_INVALID);
      return;
    }
    const ok = await action.run(() => setStoreCaps({ data: parsed.data }), {
      success: CAPS_SUCCESS,
      after: refetch,
    });
    if (!ok) await refetch();
  }

  const disabled = !canManage || action.busy;

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium">{CAP_TITLE}</h3>
      <p className="text-sm text-muted-foreground">{CAP_COPY}</p>
      <div className="flex min-h-11 items-center gap-2">
        <Switch
          id="store-cap-active"
          checked={active}
          disabled={disabled}
          onCheckedChange={setActive}
        />
        <Label htmlFor="store-cap-active">{SWITCH_LABEL}</Label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          id="store-cap-daily"
          label={DAILY_LABEL}
          hint={DAILY_HINT}
          value={daily}
          onValueChange={(value) => setDaily(digits(value))}
          disabled={disabled || !active}
        />
        <NumberField
          id="store-cap-weekly"
          label={WEEKLY_LABEL}
          value={weekly}
          onValueChange={(value) => setWeekly(digits(value))}
          error={error ?? undefined}
          disabled={disabled || !active}
        />
      </div>
      {canManage ? (
        <Button
          type="button"
          variant="outline"
          disabled={action.busy}
          onClick={() => void submit()}
        >
          {SAVE_CAPS}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{NO_PERMISSION}</p>
      )}
    </div>
  );
}

function Usage({ usage, caps }: { usage: StoreCapUsage | null; caps: StoreCapState }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{USAGE_TITLE}</h3>
      {usage ? (
        <ul className="space-y-1">
          <UsageLine
            label={USAGE_DAILY}
            count={usage.orders24h}
            cap={caps.dailyCap}
            nextFreeAt={usage.nextDailyFreeAt}
          />
          <UsageLine
            label={USAGE_WEEKLY}
            count={usage.orders7d}
            cap={caps.weeklyCap}
            nextFreeAt={usage.nextWeeklyFreeAt}
          />
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{USAGE_UNAVAILABLE}</p>
      )}
    </div>
  );
}

function Floors({ floors, canConfigure }: { floors: MarginFloorRow[]; canConfigure: boolean }) {
  const [editing, setEditing] = useState<MarginFloorRow | null>(null);
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{FLOORS_TITLE}</h3>
      <p className="text-sm text-muted-foreground">{FLOORS_HINT}</p>
      <ul className="space-y-1">
        {floors.map((floor) => (
          <li key={floor.currency} className="flex min-h-11 items-center justify-between gap-2">
            <span className="text-sm">
              {floor.currency}
              {": "}
              {floor.minCents === null ? FLOOR_UNSET : formatMoney(floor.minCents, floor.currency)}
            </span>
            {canConfigure ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(floor)}>
                <Pencil className="size-4" aria-hidden="true" />
                {FLOOR_EDIT}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {editing ? (
        <MarginFloorDialog
          key={`${editing.currency}-${editing.version ?? 0}`}
          floor={editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      ) : null}
    </div>
  );
}

export function StoreLimitsCard() {
  const auth = useAuth();
  const query = useQuery({ queryKey: [QueryKey.StoreLimits], queryFn: () => getStoreLimits() });
  const data = query.data;

  if (query.isPending) {
    return (
      <SectionCard title={CARD_TITLE} icon={Gauge}>
        <p className="text-sm text-muted-foreground">{LOADING}</p>
      </SectionCard>
    );
  }

  if (query.isError || !data?.ok) {
    const message = data && !data.ok ? data.message : LOAD_ERROR;
    return (
      <SectionCard title={CARD_TITLE} icon={Gauge} className="space-y-3">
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

  const { limits } = data;

  return (
    <SectionCard title={CARD_TITLE} icon={Gauge} className="space-y-5">
      <p className="text-sm text-muted-foreground">{INTRO}</p>
      <CapsForm
        key={limits.caps.version}
        caps={limits.caps}
        canManage={can(auth, Action.Shop.Manage)}
      />
      {limits.caps.active ? <Usage usage={limits.usage} caps={limits.caps} /> : null}
      <Floors floors={limits.floors} canConfigure={can(auth, Action.Markets.Configure)} />
    </SectionCard>
  );
}
