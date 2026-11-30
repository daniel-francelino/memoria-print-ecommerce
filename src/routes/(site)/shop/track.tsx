import { createFileRoute } from "@tanstack/react-router";
import { TrackForm } from "@/components/site/shop/track-form";
import { requestTrackingCode, verifyTrackingCode } from "@/lib/site/shop/tracking.functions";

const PAGE_TITLE = "Acompanhar pedido | Memoria Print";
const ROBOTS_NOINDEX = "noindex";
const HEADING = "Acompanhe o seu pedido";
const LEAD = "Informe o pedido e o e-mail. Enviamos um código para você confirmar que é seu.";

export const Route = createFileRoute("/(site)/shop/track")({
  head: () => ({ meta: [{ title: PAGE_TITLE }, { name: "robots", content: ROBOTS_NOINDEX }] }),
  component: TrackPage,
});

function TrackPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-6 py-12">
      <h1 className="font-display text-3xl text-tinta">{HEADING}</h1>
      <p className="text-tinta-suave">{LEAD}</p>
      <TrackForm
        onRequest={(input) => requestTrackingCode({ data: input })}
        onVerify={(input) => verifyTrackingCode({ data: input })}
      />
    </main>
  );
}
