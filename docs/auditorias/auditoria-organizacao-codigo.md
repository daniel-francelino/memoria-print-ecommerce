# Auditoria: organização do código

> Auditoria de 15 de outubro de 2026 ao ponto 10 de [base.md](../padroes/base.md) («Organização do código»). Revê a estrutura de `src`, as fronteiras definidas pelo ESLint, as opções do TypeScript e a auditoria de componentes reutilizáveis. Regista o estado e as prioridades; não altera código de aplicação. A validação de lint foi iniciada, mas ainda não terminou nesta revisão.

## 1. Resumo

A organização por espaço e módulo está **bem implantada**: `components`, `lib` e `hooks` seguem `erp`, `pdv`, `cms`, `site` e `shared`, e o ESLint impede dependências entre espaços que não são permitidas. A separação entre apresentação, negócio e acesso a dados é **parcial**. Há componentes que chamam funções de servidor diretamente e ficheiros extensos que reúnem várias responsabilidades. A higiene de código morto e imports sem uso **não está protegida de forma confiável** pelas configurações atuais.

| Requisito | Estado | Evidência |
|---|---|---|
| Organizar funcionalidades por módulo | ✅ Cumprido | Pastas por espaço e módulo, com rotas agrupadas por espaço; ver [project-structure.md](../padroes/project-structure.md). |
| Separar apresentação, negócio e acesso a dados | 🟡 Parcial | Há funções de servidor em `lib` e hooks por módulo, mas componentes e rotas ainda consomem funções de servidor diretamente. |
| Extrair lógica partilhada | 🟡 Parcial | Existem hooks/utilitários compartilhados e `shared` por domínio; a reutilização de componentes e pequenas peças ainda tem duplicações documentadas em [auditoria-componentes-reutilizaveis.md](auditoria-componentes-reutilizaveis.md). |
| Usar nomes claros e consistentes | ✅ Em geral | Nomes em inglês, kebab-case e sufixo `.functions.ts` para funções de servidor são convenções documentadas e observáveis. |
| Remover código morto, imports e comentários sem finalidade | ⚪ Não comprovado | `noUnusedLocals` e `noUnusedParameters` estão desligados, assim como a regra ESLint `@typescript-eslint/no-unused-vars`. Não há ferramenta de análise de exports mortos configurada. |

## 2. O que está bem

- A estrutura por espaço torna visível a responsabilidade de cada arquivo e ajuda a evitar dependências acidentais entre áreas.
- `eslint.config.js` aplica as fronteiras de importação para `components`, `lib` e `hooks`; o PDV pode depender do ERP, conforme a arquitetura.
- Funções de servidor, esquemas, tipos e regras de negócio estão majoritariamente agrupados em `lib/<espaço>/<módulo>`; hooks específicos estão em `hooks/<espaço>/<módulo>`.
- A documentação de estrutura inclui regras para novos arquivos, rotas e nomes, reduzindo decisões ad hoc.

## 3. Constatações

### O1 · Alta · A camada de apresentação ainda acessa dados e operações diretamente

**Evidência.** A auditoria de componentes reutilizáveis registou 87 componentes que importam funções de servidor e 45 componentes com `useQuery`/`useMutation`. Os hooks por módulo cobrem catálogo, encomendas, vendas e stock, mas ainda não cobrem todas as áreas.

**Impacto.** Componentes de tela acumulam carregamento, mutações e apresentação. Isso aumenta o custo de revisão e dificulta reutilizar ou alterar uma regra sem tocar na interface.

**Recomendação.** Em funcionalidades novas, colocar consultas e mutações em hooks do módulo e deixar os componentes de apresentação receberem dados e callbacks. Migrar código existente por prioridade de tamanho, mudança frequente e repetição; não criar hooks que apenas repassem uma chamada sem encapsular estado ou comportamento.

### O2 · Média · Ficheiros grandes concentram mais de uma responsabilidade

**Evidência.** A auditoria de componentes encontrou 12 arquivos acima de 500 linhas; exemplos: `components/erp/fairs/fair-panels.tsx` (1.494 linhas), `components/pdv/sell/pos-sell.tsx` (1.112), `components/cms/editor/block-fields.tsx` (895) e páginas de edição de CMS e biblioteca de mídia.

**Impacto.** Ficheiros extensos tornam mudanças locais mais difíceis de entender e aumentam o risco de regressão em componentes relacionados.

**Recomendação.** Dividir quando houver responsabilidades com ciclo de mudança próprio: painel, diálogo, formulário, consulta ou regra reutilizável. Priorizar `fair-panels.tsx`, `pos-sell.tsx` e `block-fields.tsx`, mantendo a divisão dentro do mesmo módulo.

### O3 · Média · Imports e código morto não são verificados pelo compilador

**Evidência.** `tsconfig.json` define `noUnusedLocals: false` e `noUnusedParameters: false`. Em `eslint.config.js`, `@typescript-eslint/no-unused-vars` está explicitamente desligada. A auditoria não encontrou uma ferramenta configurada para exports sem consumidores.

**Impacto.** Imports, variáveis e parâmetros sem uso podem permanecer sem falha de lint ou compilação; exports sem referências também podem acumular-se.

**Recomendação.** Ativar a regra de imports/variáveis não utilizados de forma compatível com os padrões atuais, corrigindo os achados em lotes pequenos. Depois, avaliar um verificador de exports mortos para execução periódica ou CI. Comentários devem ser removidos quando já não explicam uma restrição, decisão ou exceção ainda válida.

### O4 · Baixa · A extração de lógica partilhada exige critério para evitar uma camada genérica excessiva

**Evidência.** A auditoria de componentes já identificou cópias de linhas de detalhe, avisos e secções de formulário, além de componentes locais com função semelhante a elementos partilhados.

**Impacto.** Duplicação gera diferenças visuais e de comportamento; abstrair cedo demais cria APIs genéricas difíceis de entender.

**Recomendação.** Antes de criar uma abstração, procurar no espaço atual e em `shared`. Extrair quando existir repetição real em mais de um contexto ou uma regra comum com responsabilidade clara; manter em módulo específico quando a semelhança for apenas visual.

## 4. Plano recomendado

1. **Higiene automática:** habilitar verificação de imports e variáveis sem uso e resolver os avisos existentes.
2. **Separação de camadas:** escolher um módulo de alto impacto e mover consulta/mutação para hooks próprios, separando a vista quando a mesma unidade exceder responsabilidades claras.
3. **Redução de arquivos extensos:** dividir os três arquivos prioritários por componentes/responsabilidades nomeadas.
4. **Reutilização seletiva:** tratar os casos de repetição levantados na [auditoria de componentes](auditoria-componentes-reutilizaveis.md), sem ampliar abstrações de uma só utilização.
5. **Manutenção:** atualizar esta fotografia quando a estrutura ou as regras de lint mudarem; validar com `npm run lint` e `tsc --noEmit` após as alterações de implementação.

## 5. Limites desta auditoria

Esta é uma revisão estática da estrutura, configuração e evidências registradas nos documentos relacionados. Não prova que todo arquivo está corretamente nomeado, que todo comentário é dispensável ou que um export sem referência é código morto em execução. Não foram feitas alterações na aplicação. O resultado final de `npm run lint` não foi confirmado nesta auditoria.
