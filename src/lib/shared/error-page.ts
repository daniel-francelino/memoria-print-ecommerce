/**
 * Fallback page for an error nobody caught. It is standalone HTML (no stylesheet to load, so no
 * CSS variables): the colours are the brand ones from `src/styles.css`, written out once here.
 * Areia #F5EFE7 · areia-clara #FBF7F0 · tinta #46301F · tinta-suave #7A5C42 · terracota-escura
 * #B83623 · borda #E4D8C6.
 */
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>Esta página não carregou</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 15px/1.5 "DM Sans", system-ui, -apple-system, sans-serif; background: #F5EFE7; color: #46301F; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font: 600 1.5rem "Playfair Display", Georgia, serif; margin: 0 0 0.5rem; }
      p { color: #7A5C42; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.5rem 1rem; border-radius: 0.875rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #B83623; color: #FBF7F0; }
      .secondary { background: #FBF7F0; color: #46301F; border-color: #E4D8C6; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Esta página não carregou</h1>
      <p>Algo deu errado do nosso lado. Tente atualizar ou volte ao início.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Tentar de novo</button>
        <a class="secondary" href="/">Ir para o início</a>
      </div>
    </div>
  </body>
</html>`;
}
