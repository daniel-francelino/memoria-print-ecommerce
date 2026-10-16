<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Decisões do projeto

- Design system da Memoria Print vive em `src/styles.css` com as cores oficiais exatas em hex (Terracota #D9412E, Azul #3E6FB6, Verde Cacto #587A3C, Amarelo #E8A323, Argila #B56D2A, Areia #F5EFE7) — nunca alterar tons nem usar cinzentos/puros ou gradientes.
- Tipografia: Playfair Display (títulos), DM Sans (corpo), Caveat (notas manuscritas, com moderação) — carregadas via `<link>` no `__root.tsx`, nunca `@import` remoto no CSS.
- O logotipo é um asset CDN (`src/assets/shared/logo-memoria.png.asset.json`) criado a partir da imagem enviada pela utilizadora — não regenerar o logo.
- Copy sempre em português do Brasil, seguindo o tom de voz da marca (evocar → conectar → convidar; evitar "compre", "promoção", "exclusivo").
- Estrutura de pastas por espaço (`erp`, `pdv`, `cms`, `site`, `shared`) dentro de `components`, `lib` e `hooks`, e grupos de rota em `src/routes`: ver `docs/padroes/project-structure.md`. Um espaço nunca importa de outro (o PDV pode importar do ERP); o que dois espaços usam vai para `shared`. A regra é imposta pelo ESLint.
- Sem comentários no código de `src` (nem JSDoc): o código explica-se com nomes, tipos e funções pequenas. Só ficam comentários para ferramentas (`eslint-disable … -- motivo`, `@ts-expect-error`). Sem `console`: usar `logError` de `src/lib/shared/logger.ts`. Os imports ficam num só bloco (sem linha em branco entre eles). Tudo imposto pelo ESLint e verificado no commit (husky + lint-staged).
- Sem texto solto onde há constante: permissões em `Action.Módulo.Verbo`, chaves de cache em `QueryKey.X`, estados nos enums (`OrderStatus`, `Supply`…), armazenamento do navegador por `StoredKey` e `readStored`/`writeStored`, `z.nativeEnum` em vez de `z.enum([...])`. SQL e TS têm de coincidir (`npm run check:consistency`, no `pre-push`).
