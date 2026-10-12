import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Check, TriangleAlert } from "lucide-react";
import { useRef } from "react";

import logoMemoria from "@/assets/logo-memoria-transparent.png";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { PortalArtBlock } from "@/components/orders/portal-art";
import { PortalChat } from "@/components/orders/portal-chat";
import { PortalQuoteBlock } from "@/components/orders/portal-quote";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { whatsappUrl } from "@/lib/contact";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { openOrderPortal } from "@/lib/orders/portal.functions";
import {
  phaseOfStep,
  portalPhases,
  portalStepOrder,
  portalStepText,
  type PortalOrder,
} from "@/lib/orders/portal-types";
import { DeliveryMethod, OrderStatus, deliveryMethodLabels } from "@/lib/orders/types";

export const Route = createFileRoute("/o/$token")({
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
  const firstLoad = useRef(true);

  const query = useQuery({
    queryKey: ["order-portal", token],
    queryFn: () => {
      // Only the first opening counts as a visit; the refreshes do not.
      const record = firstLoad.current;
      firstLoad.current = false;
      return openOrderPortal({ data: { token, record } });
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

      {cancelled ? null : <PortalQuoteBlock token={token} number={order.number} />}
      {cancelled || draft ? null : <PortalArtBlock token={token} />}

      {cancelled ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-foreground">
          Esta encomenda foi cancelada. Qualquer dúvida, fale com a gente.
        </p>
      ) : draft ? (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-foreground">
          Estamos preparando o seu pedido. Assim que estiver tudo certo, você acompanha por aqui.
        </p>
      ) : (
        <section aria-label="Andamento" className="rounded-2xl border border-border bg-card p-5">
          <ol className="grid gap-3 sm:grid-cols-5">
            {portalPhases.map((item, index) => {
              const done = index < phase || (index === phase && item.key === "delivered");
              const current = index === phase && !done;
              return (
                <li
                  key={item.key}
                  aria-current={current ? "step" : undefined}
                  className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2"
                >
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-xs ${
                      done
                        ? "border-primary bg-primary text-primary-foreground"
                        : current
                          ? "border-primary text-primary"
                          : "border-border text-muted-foreground"
                    }`}
                  >
                    {done ? <Check className="size-4" aria-hidden="true" /> : index + 1}
                  </span>
                  <span
                    className={`text-sm ${current || done ? "font-medium text-foreground" : "text-muted-foreground"}`}
                  >
                    {item.key === "delivering" && pickup ? "Pronto para retirar" : item.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="space-y-3" aria-label="O que você pediu">
        <h2 className="font-display text-xl text-foreground">O que você pediu</h2>
        <ul className="space-y-2">
          {order.lines.map((line) => (
            <li
              key={line.lineNo}
              className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-card p-3"
            >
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
              {line.totalCents !== null ? (
                <p className="text-sm text-foreground">{formatMoney(line.totalCents)}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {order.money && !cancelled ? (
        <section className="space-y-2 rounded-2xl border border-border bg-card p-5 text-sm">
          <h2 className="font-display text-xl text-foreground">Valores</h2>
          <Row label="Total" value={formatMoney(order.money.totalCents)} />
          {order.money.depositCents > 0 ? (
            <Row label="Sinal combinado" value={formatMoney(order.money.depositCents)} />
          ) : null}
          <Row label="Já pago" value={formatMoney(order.money.receivedCents)} />
          <Row label="Falta pagar" value={formatMoney(order.money.toCollectCents)} strong />
        </section>
      ) : null}

      {!cancelled && !draft ? (
        <section className="space-y-2" aria-label="Entrega">
          <h2 className="font-display text-xl text-foreground">Entrega</h2>
          {order.fulfillments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {deliveryMethodLabels[order.deliveryMethod]}. Avisamos quando estiver pronto.
            </p>
          ) : (
            <ul className="space-y-2">
              {order.fulfillments.map((item, index) => (
                <li
                  key={index}
                  className="rounded-xl border border-border bg-card p-3 text-sm text-foreground"
                >
                  {deliveryMethodLabels[item.method]} · {formatDateTime(item.shippedAt)}
                  {item.tracking ? ` · código de rastreio ${item.tracking}` : ""}
                  {item.receivedAt ? ` · recebida em ${formatDate(item.receivedAt)}` : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <PortalChat token={token} />

      <Button asChild variant="outline">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon className="size-4" />
          Falar por WhatsApp
        </a>
      </Button>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "font-medium text-foreground" : "text-foreground"}>{value}</span>
    </div>
  );
}
