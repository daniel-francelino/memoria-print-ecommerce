import { createFileRoute } from "@tanstack/react-router";
import { CartLine } from "@/components/site/shop/cart-line";
import { ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { useCart, useCartActions } from "@/components/site/shop/use-cart";
import { siteButtonClass } from "@/lib/site/button-class";

const PAGE_TITLE = "Sacola | Memoria Print";
const ROBOTS_NOINDEX = "noindex";
const HEADING = "Sua sacola";
const EMPTY_TITLE = "Sua sacola está vazia";
const EMPTY_LEAD = "Escolha um print para começar.";
const CATALOG_LABEL = "Voltar aos prints";
const CATALOG_PATH = "/shop";
const CHECKOUT_LABEL = "Continuar";
const CHECKOUT_PATH = "/shop/checkout";
const CLEAR_LABEL = "Esvaziar a sacola";
const TOTALS_NOTE = "Frete, impostos e total aparecem no pagamento, calculados por nós.";
const BLOCKED_NOTE = "Tire da sacola os prints indisponíveis para continuar.";
const LOAD_ERROR = "Não foi possível carregar a sacola agora.";
const ACTION_ERROR = "Não foi possível atualizar a sacola. Confira os itens e tente de novo.";

export const Route = createFileRoute("/(site)/shop/cart")({
  head: () => ({ meta: [{ title: PAGE_TITLE }, { name: "robots", content: ROBOTS_NOINDEX }] }),
  component: CartPage,
});

function EmptyBag() {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-xl text-tinta">{EMPTY_TITLE}</h2>
      <p className="text-tinta-suave">{EMPTY_LEAD}</p>
      <a href={CATALOG_PATH} className="underline">
        {CATALOG_LABEL}
      </a>
    </div>
  );
}

function CartPage() {
  const query = useCart();
  const actions = useCartActions();
  const all = Object.values(actions);
  const busy = all.some((action) => action.isPending);
  const failed = all.some((action) => action.isError);
  const cart = query.data;
  const filled = cart && cart.items.length > 0 ? cart : null;
  const blocked = filled?.items.some((item) => !item.available) ?? false;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <h1 className="font-display text-3xl text-tinta">{HEADING}</h1>
      {query.isPending ? <ShopLoading /> : null}
      {query.isError ? <ShopError message={LOAD_ERROR} onRetry={() => query.refetch()} /> : null}
      {query.isSuccess && !filled ? <EmptyBag /> : null}
      {filled ? (
        <>
          {failed ? <ShopError message={ACTION_ERROR} /> : null}
          <ul>
            {filled.items.map((item) => (
              <CartLine
                key={`${item.variantId}-${item.quantity}`}
                item={item}
                currency={filled.currency}
                busy={busy}
                onQuantity={(quantity) =>
                  actions.setQuantity.mutate({ variantId: item.variantId, quantity })
                }
                onRemove={() => actions.remove.mutate(item.variantId)}
              />
            ))}
          </ul>
          <p className="text-sm text-tinta-suave">{TOTALS_NOTE}</p>
          {blocked ? <p className="text-sm text-terracota">{BLOCKED_NOTE}</p> : null}
          <div className="flex flex-wrap items-center gap-4">
            {blocked ? null : (
              <a href={CHECKOUT_PATH} className={siteButtonClass("lg")}>
                {CHECKOUT_LABEL}
              </a>
            )}
            <a href={CATALOG_PATH} className="underline">
              {CATALOG_LABEL}
            </a>
            <button
              type="button"
              disabled={busy}
              onClick={() => actions.clear.mutate()}
              className="text-sm text-tinta-suave underline disabled:opacity-60"
            >
              {CLEAR_LABEL}
            </button>
          </div>
        </>
      ) : null}
    </main>
  );
}
