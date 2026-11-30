const LOADING_LABEL = "Carregando…";
const RETRY_LABEL = "Tentar de novo";
const EMPTY_TITLE = "Em breve, novos prints por aqui";
const EMPTY_LEAD = "Ainda não há prints disponíveis para este país. Volte daqui a pouco.";
const SKELETON_COUNT = 6;

export function ShopLoading() {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{LOADING_LABEL}</span>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-3" aria-hidden="true">
        {Array.from({ length: SKELETON_COUNT }, (_, index) => (
          <div key={index} className="aspect-[4/5] animate-pulse rounded-md bg-areia" />
        ))}
      </div>
    </div>
  );
}

export function ShopError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p className="text-terracota">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="text-sm text-tinta underline">
          {RETRY_LABEL}
        </button>
      ) : null}
    </div>
  );
}

export function ShopEmpty() {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-display text-xl text-tinta">{EMPTY_TITLE}</h2>
      <p className="text-sm text-tinta-suave">{EMPTY_LEAD}</p>
    </div>
  );
}
