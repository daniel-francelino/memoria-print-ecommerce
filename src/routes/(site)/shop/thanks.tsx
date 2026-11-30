import { createFileRoute } from "@tanstack/react-router";

const PAGE_TITLE = "Obrigado | Memoria Print";
const ROBOTS_NOINDEX = "noindex";
const HEADING = "Estamos confirmando o seu pagamento";
const LEAD =
  "Assim que o pagamento for confirmado, você recebe uma mensagem por e-mail. Isso pode levar alguns minutos.";
const NOTE = "Esta página não confirma o pagamento por si só. Não é preciso pagar de novo.";
const TRACK_LABEL = "Acompanhar um pedido";
const TRACK_PATH = "/shop/track";
const CATALOG_LABEL = "Voltar aos prints";
const CATALOG_PATH = "/shop";

export const Route = createFileRoute("/(site)/shop/thanks")({
  head: () => ({ meta: [{ title: PAGE_TITLE }, { name: "robots", content: ROBOTS_NOINDEX }] }),
  component: ThanksPage,
});

function ThanksPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-6 py-12">
      <h1 className="font-display text-3xl text-tinta">{HEADING}</h1>
      <p role="status" className="text-tinta">
        {LEAD}
      </p>
      <p className="text-sm text-tinta-suave">{NOTE}</p>
      <div className="flex flex-wrap gap-4">
        <a href={TRACK_PATH} className="underline">
          {TRACK_LABEL}
        </a>
        <a href={CATALOG_PATH} className="underline">
          {CATALOG_LABEL}
        </a>
      </div>
    </main>
  );
}
