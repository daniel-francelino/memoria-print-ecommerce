import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { History, Play, Receipt, ShoppingCart, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { MoneyField } from "@/components/admin/form-fields";
import { PosHeader } from "@/components/pos/pos-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { PosPageSkeleton } from "@/components/pos/pos-skeleton";
import { adminHead } from "@/lib/auth/head";
import { listFairOptions } from "@/lib/fairs/fairs.functions";
import { fairTitle } from "@/lib/fairs/types";
import { formatDateTime, formatMoney, parseEurosToCents } from "@/lib/format";
import { listPosSessions, openPosSession } from "@/lib/pos/pos.functions";
import { sessionCode, PosSessionStatus } from "@/lib/pos/types";
import { listChannels } from "@/lib/sales/sales.functions";

export const Route = createFileRoute("/admin/_app/pos/")({
  head: adminHead("Ponto de venda"),
  beforeLoad: ({ context }) => requireAction(context, "pos.use"),
  loader: async ({ context }) => {
    const [sessions, channels, fairs] = await Promise.all([
      listPosSessions(),
      listChannels(),
      can(context.auth, "fairs.view") ? listFairOptions({ data: {} }) : null,
    ]);
    return { sessions, channels, fairs };
  },
  pendingMs: 150,
  pendingComponent: PosPageSkeleton,
  component: PosEntry,
});

const LAST_FLOAT_KEY = "memoria.pos.float";

const readFloat = () => {
  try {
    return window.localStorage.getItem(LAST_FLOAT_KEY) ?? "";
  } catch {
    return "";
  }
};

function PosEntry() {
  const { sessions, channels, fairs } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const router = useRouter();
  const navigate = useNavigate();

  const mine = sessions.ok ? sessions.mine : null;
  const recent = sessions.ok
    ? sessions.sessions.filter((item) => item.status === PosSessionStatus.Closed)
    : [];

  const [channel, setChannel] = useState("direct");
  const [fairId, setFairId] = useState("");
  const [floatText, setFloatText] = useState(readFloat);
  const [device, setDevice] = useState("");
  const [blind, setBlind] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    if (busy) return;
    setError(null);
    const floatCents = floatText.trim() === "" ? 0 : parseEurosToCents(floatText);
    if (floatCents === undefined || floatCents === null) {
      setError("Indique o troco inicial em euros, por exemplo 20,00.");
      return;
    }
    if (channel === "fair" && !fairId) {
      setError("Escolha a feira onde vai vender.");
      return;
    }

    setBusy(true);
    let result: Awaited<ReturnType<typeof openPosSession>>;
    try {
      result = await openPosSession({
        data: {
          channel,
          fairId: fairId || null,
          floatCents,
          ...(device.trim() ? { deviceLabel: device.trim() } : {}),
          blindCount: blind,
        },
      });
    } catch {
      setError("Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.");
      return;
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    try {
      window.localStorage.setItem(LAST_FLOAT_KEY, floatText);
    } catch {
      /* storage unavailable */
    }
    toast.success("Caixa aberta.");
    await router.invalidate();
    await navigate({ to: "/admin/pos/sell" });
  }

  if (!sessions.ok) {
    return (
      <div className="min-h-dvh">
        <PosHeader title="Ponto de venda" backTo="/admin" backLabel="Sair do PDV" />
        <p role="alert" className="p-6 text-center text-destructive">
          {sessions.message}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      <PosHeader title="Ponto de venda" backTo="/admin" backLabel="Sair do PDV" />

      <div className="mx-auto w-full max-w-xl space-y-6 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {mine ? (
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <div>
              <p className="text-sm text-muted-foreground">Caixa aberta</p>
              <h2 className="font-display text-2xl text-foreground">
                {sessionCode(mine.number)}
                {mine.fairName ? ` · ${mine.fairName}` : ""}
              </h2>
              <p className="text-sm text-muted-foreground">
                Desde {formatDateTime(mine.openedAt)} · {mine.salesCount} venda(s) ·{" "}
                {formatMoney(mine.salesCents)}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button asChild size="lg">
                <Link to="/admin/pos/sell">
                  <ShoppingCart aria-hidden="true" />
                  Vender
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/admin/pos/cash">
                  <Wallet aria-hidden="true" />
                  Caixa e fecho
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="sm:col-span-2">
                <Link to="/admin/pos/sales">
                  <Receipt aria-hidden="true" />
                  Últimas vendas e recibos
                </Link>
              </Button>
            </div>
          </section>
        ) : (
          <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <div>
              <h2 className="font-display text-2xl text-foreground">Abrir caixa</h2>
              <p className="text-sm text-muted-foreground">
                Escolha onde vai vender e quanto dinheiro tem na caixa para trocos.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pos-channel">Canal</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger id="pos-channel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {channels.ok
                    ? channels.channels.map((item) => (
                        <SelectItem key={item.key} value={item.key}>
                          {item.name}
                        </SelectItem>
                      ))
                    : null}
                </SelectContent>
              </Select>
            </div>

            {fairs?.ok ? (
              <div className="space-y-1.5">
                <Label htmlFor="pos-fair">
                  Feira{channel === "fair" ? " (obrigatória)" : " (opcional)"}
                </Label>
                <Select
                  value={fairId || "none"}
                  onValueChange={(value) => setFairId(value === "none" ? "" : value)}
                >
                  <SelectTrigger id="pos-fair">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem feira</SelectItem>
                    {fairs.fairs.map((fair) => (
                      <SelectItem key={fair.id} value={fair.id}>
                        {fairTitle(fair)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Com feira, só se vende o que está na banca.
                </p>
              </div>
            ) : null}

            <MoneyField
              id="pos-float"
              label="Troco inicial (€)"
              hint="Dinheiro que já está na caixa para dar trocos. Pode ser 0."
              value={floatText}
              onValueChange={setFloatText}
              disabled={busy}
            />

            <div className="space-y-1.5">
              <Label htmlFor="pos-device">Dispositivo (opcional)</Label>
              <Input
                id="pos-device"
                maxLength={60}
                placeholder="Por exemplo: celular da banca"
                value={device}
                onChange={(event) => setDevice(event.target.value)}
              />
            </div>

            <div className="flex items-start gap-3">
              <Checkbox
                id="pos-blind"
                checked={blind}
                onCheckedChange={(checked) => setBlind(checked === true)}
              />
              <Label htmlFor="pos-blind" className="font-normal leading-snug">
                Contagem às cegas no fecho: só se vê a diferença depois de contar.
              </Label>
            </div>

            <FormError message={error} />

            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={busy}
              onClick={() => void open()}
            >
              <Play aria-hidden="true" />
              {busy ? "Abrindo…" : "Abrir caixa e vender"}
            </Button>
          </section>
        )}

        {can(auth, "pos.manage_sessions") ? (
          <Button asChild variant="outline" className="w-full">
            <Link to="/admin/pos/sessions">
              <History aria-hidden="true" />
              Todas as sessões
            </Link>
          </Button>
        ) : null}

        {recent.length > 0 ? (
          <section aria-labelledby="pos-recent" className="space-y-2">
            <h2 id="pos-recent" className="font-display text-lg text-foreground">
              Últimas caixas fechadas
            </h2>
            <ul className="space-y-2">
              {recent.slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 text-sm"
                >
                  <span>
                    <strong>{sessionCode(item.number)}</strong>
                    {item.fairName ? ` · ${item.fairName}` : ""}
                    <span className="block text-muted-foreground">
                      {item.closedAt ? formatDateTime(item.closedAt) : ""} · {item.salesCount}{" "}
                      venda(s)
                    </span>
                  </span>
                  <span className="text-right">
                    {formatMoney(item.salesCents)}
                    {item.differenceCents ? (
                      <span
                        className={
                          item.differenceCents < 0
                            ? "block text-xs text-terracota"
                            : "block text-xs text-muted-foreground"
                        }
                      >
                        Dif. {formatMoney(item.differenceCents)}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
