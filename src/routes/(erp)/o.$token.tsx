import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ClipboardList, MessageCircle, Package, Truck, TriangleAlert, Wallet } from "lucide-react";
import { useRef, useState } from "react";

import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";
import { WhatsAppIcon } from "@/components/shared/icons/whatsapp-icon";
import { PortalArtBlock } from "@/components/erp/orders/portal-art";
import { PortalChat } from "@/components/erp/orders/portal-chat";
import { PortalPasswordGate } from "@/components/erp/orders/portal-password-gate";
import { PortalDelivery } from "@/components/erp/orders/portal-delivery";
import { PortalReferencesBlock } from "@/components/erp/orders/portal-references";
import { PortalQuoteBlock } from "@/components/erp/orders/portal-quote";
import { stepIcon } from "@/components/erp/orders/portal-step-icons";
import { PortalTimeline } from "@/components/erp/orders/portal-timeline";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { whatsappUrl } from "@/lib/shared/contact";
import { formatDate, formatDateTime, formatMoney } from "@/lib/shared/format";
import { openOrderPortal } from "@/lib/erp/orders/portal.functions";
import {
  phaseOfStep,
  portalPhases,
  portalStepOrder,
  portalStepText,
  type PortalOrder,
} from "@/lib/erp/orders/portal-types";
import { DeliveryMethod, OrderStatus } from "@/lib/erp/orders/types";

export const Route = createFileRoute("/(erp)/o/$token")({
  // A private link: never indexed, never cached, and it does not tell the next site where it came from.
  head: () => ({
    meta: [
      { title: "Sua encomenda · Memoria Print" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  headers: () => ({
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  }),
  component: OrderPortalPage,
});

function OrderPortalPage() {
  const { token } = Route.useParams();
  const visited = useRef(false);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["order-portal", token],
    queryFn: async () => {
      // Only the first opening counts as a visit; the refreshes (and the password screen) do not.
      const result = await openOrderPortal({ data: { token, record: !visited.current } });
      if (result?.state === "ok") visited.current = true;
      return result;
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const data = query.data;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center px-4 py-3">
          <img src={logoMemoria} alt="Memoria Print" className="h-10 w-auto" />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        {query.isLoading ? (
          <div className="space-y-4" role="status" aria-label="Abrindo a encomenda">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : !data ? (
          <Notice
            title="Não foi possível abrir a encomenda"
            text="Verifique sua conexão à internet e tente de novo."
            action={<Button onClick={() => void query.refetch()}>Tentar novamente</Button>}
          />
        ) : data.state === "ok" ? (
          <OrderContent order={data.order} token={token} />
        ) : data.state === "password_required" || data.state === "locked" ? (
          <PortalPasswordGate
            token={token}
            locked={data.state === "locked"}
            onUnlocked={() => queryClient.invalidateQueries({ queryKey: ["order-portal", token] })}
          />
        ) : (
          <Notice
            title="Este link não está mais disponível"
            text="Se precisar de ajuda com a sua encomenda, fale com a gente."
            action={
              <Button asChild variant="outline">
                <a
                  href={whatsappUrl("Olá! Preciso de ajuda com a minha encomenda.")}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppIcon className="size-4" />
                  Falar por WhatsApp
                </a>
              </Button>
            }
          />
        )}
      </main>

      <footer className="mx-auto max-w-3xl px-4 pb-10 text-xs text-muted-foreground">
        Link privado enviado pela Memoria Print. Se você o recebeu sem esperar, ignore.
      </footer>
    </div>
  );
}

function Notice({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
      <TriangleAlert className="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="font-display text-2xl text-foreground">{title}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** The overall progress is the one of the item furthest behind, so nothing is promised too early. */
function overallPhase(order: PortalOrder) {
  if (order.lines.length === 0) return 0;
  const slowest = Math.min(...order.lines.map((line) => portalStepOrder.indexOf(line.step)));
  const step = portalStepOrder[slowest] ?? portalStepOrder[0]!;
  const key = phaseOfStep[step];
  return portalPhases.findIndex((phase) => phase.key === key);
}

function OrderContent({ order, token }: { order: PortalOrder; token: string }) {
  const [tab, setTab] = useState("order");
  // Answers of the team not read yet: the tab of the conversation shows how many.
  const [unread, setUnread] = useState(0);
  const cancelled = order.status === OrderStatus.Cancelled;
  const draft = order.status === OrderStatus.Draft;
  const phase = overallPhase(order);
  const pickup = order.deliveryMethod === DeliveryMethod.Pickup;
  const whatsapp = whatsappUrl(`Olá! Sobre a encomenda ${order.number}.`);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl text-foreground">
          {order.firstName ? `Olá, ${order.firstName}.` : "Olá."}
        </h1>
        <p className="text-foreground">Esta é a sua encomenda {order.number}.</p>
        <p className="text-sm text-muted-foreground">
          Pedido em {formatDate(order.createdAt)} · Prazo:{" "}
          {order.dueDate ? formatDate(order.dueDate) : "a combinar"}
        </p>
      </div>

      {cancelled ? null : (
        <PortalQuoteBlock token={token} number={order.number} defaultName={order.firstName ?? ""} />
      )}
      {cancelled || draft ? null : (
        <PortalArtBlock token={token} defaultName={order.firstName ?? ""} />
      )}

      {cancelled ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-foreground">
          Esta encomenda foi cancelada. Qualquer dúvida, fale com a gente.
        </p>
      ) : draft ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-foreground">
          Estamos preparando o seu pedido. Assim que estiver tudo certo, você acompanha por aqui.
        </p>
      ) : null}

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="order" className="flex-1 gap-2 sm:flex-none">
            <ClipboardList className="size-4" aria-hidden="true" />
            Encomenda
          </TabsTrigger>
          <TabsTrigger value="chat" className="flex-1 gap-2 sm:flex-none">
            <MessageCircle className="size-4" aria-hidden="true" />
            Conversa
            {unread > 0 ? <Badge aria-label={`${unread} mensagens novas`}>{unread}</Badge> : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="order" className="mt-0 space-y-6">
          {cancelled || draft ? null : (
            <section
              aria-label="Andamento"
              className="rounded-2xl border border-border bg-card p-5"
            >
              <PortalTimeline phase={phase} pickup={pickup} />
            </section>
          )}

          <section className="space-y-3" aria-label="O que você pediu">
            <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
              <Package className="size-5 text-muted-foreground" aria-hidden="true" />O que você
              pediu
            </h2>
            <ul className="space-y-2">
              {order.lines.map((line) => (
                <li
                  key={line.lineNo}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-card p-3"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {!cancelled && !draft ? (
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${
                          line.step === "delivered"
                            ? "bg-cacto text-white"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        <StepIcon step={line.step} pickup={pickup} />
                      </span>
                    ) : null}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {line.quantity}× {line.name} · {line.description}
                      </p>
                      {!cancelled && !draft ? (
                        <p className="text-xs text-muted-foreground">
                          {line.step === "delivering" && pickup
                            ? "Pronto para retirar."
                            : portalStepText[line.step]}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {line.totalCents !== null ? (
                    <p className="text-sm text-foreground">{formatMoney(line.totalCents)}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          {cancelled ? null : <PortalReferencesBlock token={token} />}

          {order.money && !cancelled ? (
            <section className="space-y-2 rounded-2xl border border-border bg-card p-5 text-sm">
              <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
                <Wallet className="size-5 text-muted-foreground" aria-hidden="true" />
                Valores
              </h2>
              <Row label="Total" value={formatMoney(order.money.totalCents)} />
              {order.money.depositCents > 0 ? (
                <Row label="Sinal combinado" value={formatMoney(order.money.depositCents)} />
              ) : null}
              <Row label="Já pago" value={formatMoney(order.money.receivedCents)} />
              <Row label="Falta pagar" value={formatMoney(order.money.toCollectCents)} strong />
            </section>
          ) : null}

          {!cancelled && !draft ? (
            <section className="space-y-3" aria-label="Entrega">
              <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
                <Truck className="size-5 text-muted-foreground" aria-hidden="true" />
                Entrega
              </h2>
              <PortalDelivery order={order} />
            </section>
          ) : null}
        </TabsContent>

        <TabsContent value="chat" forceMount className="mt-0 data-[state=inactive]:hidden">
          <PortalChat token={token} active={tab === "chat"} onUnreadChange={setUnread} />
        </TabsContent>
      </Tabs>

      <Button asChild variant="outline">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon className="size-4" />
          Falar por WhatsApp
        </a>
      </Button>
    </div>
  );
}

/** The icon of the step an item is in. */
function StepIcon({
  step,
  pickup,
}: {
  step: PortalOrder["lines"][number]["step"];
  pickup: boolean;
}) {
  const Icon = stepIcon(step, pickup);
  return <Icon className="size-4" />;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "font-medium text-foreground" : "text-foreground"}>{value}</span>
    </div>
  );
}
