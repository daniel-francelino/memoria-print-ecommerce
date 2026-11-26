# Memoria Print — instruções de engenharia

@../AGENTS.md

Regras do projeto (design system, estrutura por espaço, sem comentários, constantes em vez de texto solto) estão em `AGENTS.md`, importado acima. Este arquivo cobre **como trabalhar**: stack, fluxo, agentes e as zonas críticas do e-commerce.

## 1. Produto e estado atual

Memoria Print: marca de prints autorais e personalizados. Um só app com quatro espaços (ver `docs/padroes/project-structure.md`): **ERP** (`/admin`), **PDV** (`/admin/pos`), **CMS** (`/admin/site`) e **site público** (`/`).

**Direção atual: e-commerce funcional.** Pagamento por **Stripe**, produção print-on-demand por **Gelato** (primeiro provedor; outros podem vir depois). O plano está em `docs/espacos/ecommerce-gelato-pagamentos.md` (proposta, não implementação; pontos da Gelato marcados `[confirmar]` precisam de validação no portal antes de codificar). Decisão já tomada: gateway = Stripe. Pendências do §11 do doc (mercados, moeda, portes, faturação, personalizados) são **decisão do dono do produto**: perguntar, nunca assumir.

Ordem de trabalho acordada: terminar o CMS (`/admin/site`) antes de ligar o site público a ele; o e-commerce se apoia nisso.

## 2. Stack

TanStack Start (React 19, Vite 8, TanStack Router/Query) · Supabase (Postgres, RLS, Auth, Storage) · Cloudflare (Workers/Nitro, R2) · Tailwind 4 + componentes estilo shadcn/Radix · zod · react-hook-form · Tiptap. Gerenciador: `bun.lock` presente, scripts via `npm run`.

Comandos de validação (usar o mais barato que cobre a mudança):

| Comando | Quando |
|---|---|
| `npm run typecheck` | toda mudança em TS |
| `npm run lint` | `--max-warnings 0`; toda mudança em `src` |
| `npm run check:consistency` | mudou SQL ou enums/permissões (SQL e TS têm de coincidir) |
| `npm run db:types` | depois de migração aplicada |
| `npm run format:check` | antes de entregar |

Não há suíte de testes automatizados ainda. **Nunca afirmar que "testes passaram"**: dizer o que foi realmente executado (typecheck, lint, build, navegador). Para lógica de dinheiro/webhooks, propor teste (`test-designer`) antes de declarar pronto; adicionar um runner (ex.: Vitest) é decisão a confirmar com o usuário.

## 3. Convenções que valem em toda tarefa

- Código, arquivos, rotas, colunas e SQL em **inglês**; texto de interface em **pt-BR** no tom da marca.
- Migrações novas em `supabase/migrations/` (`AAAAMMDDNNNNNN_nome.sql`). **Nunca editar migração já existente**; corrigir com uma nova. Escritas por função SQL protegida com `has_action(...)`, leituras por RLS, bloqueio otimista por `version`, dinheiro em **centavos inteiros**.
- Permissões novas: catálogo `Action.Módulo.Verbo` em `src/lib/shared/auth/actions.ts` + SQL; **não** atribuir automaticamente a roles existentes. Ver `docs/fundacoes/roles-and-actions.md`.
- Um espaço nunca importa de outro (PDV pode importar do ERP); o comum vai para `shared`. O ESLint impõe.
- Segredos só no servidor (sem prefixo `VITE_`). `.env.local` nunca é lido, impresso nem commitado.
- Reutilizar `src/components/shared/{ui,admin}` antes de criar componente.
- Husky roda lint-staged no commit e `lint` + `typecheck` + `check:consistency` no push. Não usar `--no-verify`.
- Projeto conectado ao **Lovable**: nunca reescrever histórico já publicado (sem force-push, rebase, amend ou squash de commits enviados).

## 4. Zonas críticas do e-commerce (exigem revisão independente)

Mudança que toque qualquer item abaixo é **crítica**: aplicar o fluxo completo (planejar → implementar → `code-reviewer` + especialista → validar).

| Zona | Regras inegociáveis | Especialistas |
|---|---|---|
| **Checkout / preço** | O servidor recalcula carrinho, preço, frete e impostos; ignorar qualquer valor vindo do navegador. Centavos inteiros, moeda explícita. | `ecommerce-integrations`, `financial-auditor` |
| **Webhook Stripe** | Validar assinatura sobre o corpo bruto; gravar evento com id único **antes** de processar; idempotente; responder 2xx rápido. **A verdade do pagamento é o webhook, nunca o retorno do navegador.** | `ecommerce-integrations`, `security-analyst`, `data-integrity-auditor` |
| **Envio à Gelato** | **Pagar primeiro, produzir depois**: só enviar com pagamento confirmado. `orderReferenceId` determinístico para não duplicar pedido; reenvio seguro; arquivo de impressão validado (px, sangria). Personalizado só após aprovação da arte. | `ecommerce-integrations`, `data-integrity-auditor` |
| **Webhook Gelato** | Mesma disciplina do Stripe; máquina de estados (`pod_orders`) que não retrocede; autenticidade `[confirmar mecanismo]`. | idem |
| **Reembolso / disputa** | Reembolso por API, registrado, nunca editando `payments` (imutáveis). Receita ≠ caixa recebido ≠ lucro; custo da Gelato entra na margem. | `financial-auditor` |
| **Dados do cliente** | Nenhum dado de cartão toca servidor ou banco. RGPD/LGPD: minimizar, retenção definida. Endereço copiado de forma imutável para o pedido. | `security-analyst` |
| **Faturação fiscal** | O ERP não emite fatura certificada. Não inventar regra de IVA/OSS: marcar como decisão pendente com contador. | `business-analyst`, `financial-auditor` |

Integrações externas ficam atrás de interface (`PaymentGateway`, provedor POD) em `src/lib/erp/...` ou módulo novo `shop`/`pod`, como `storage/types.ts` faz com o R2. Use skill `stripe-gelato-integration` para os detalhes.

## 5. Princípios de trabalho (Caveman)

- **Investigar primeiro**: evidência antes de editar. **Construir enxuto**: só o pedido, reutilizando padrões. **Patch cirúrgico** em bugs. **Refactor seguro**: contratos preservados.
- **Contexto progressivo**: buscar antes de ler; carregar skills só quando necessárias.
- **Delegação seletiva**: o menor número de agentes; subagentes não delegam.
- **Verificar e parar**: validar critérios de aceitação, reportar, encerrar.

Corretude, segurança e integridade de dados vêm antes de economia de tokens.

## 6. Agentes (`.claude/agents/`)

A sessão principal coordena. Use só agentes existentes.

- **Liderança:** `product-owner`, `tech-lead` (só para trabalho complexo e multi-módulo).
- **Engenharia:** `business-analyst`, `software-architect`, `developer`, `code-reviewer`, `test-designer`, `test-engineer`, `test-reviewer`.
- **Especialistas:** `ecommerce-integrations` (Stripe, Gelato, webhooks, fluxo pedido→pagamento→produção), `security-analyst`, `financial-auditor`, `data-integrity-auditor`, `reporting-analyst`, `performance-engineer`, `seo-specialist`, `ux-ui-designer` (`/design-plan`), `design-review` (`/design-review`).

Níveis: **simples** → direto ou um especialista; **moderado** → delegar só se agregar; **complexo** → `tech-lead`; **crítico** (§4) → especialista + revisão independente. Handoffs concisos: objetivo, escopo, restrições, referências, critérios de aceitação. Não simular execução de agentes.

SEO ganha peso com a loja pública (catálogo indexável, dados estruturados de produto, páginas de coleção): usar `seo-specialist` só quando a tarefa for sobre isso. Agentes de GEO, marketing, customer success e pesquisa de produto foram removidos por falta de uso; podem ser restaurados do histórico do git.

## 7. Comandos (`.claude/commands/`)

`/discover` · `/spec` · `/plan` · `/build` · `/test` · `/review` · `/audit` · `/debug` · `/design-plan` · `/design-review` · `/ship`. Usar o menor fluxo adequado; achados de pesquisa não são requisitos aprovados.

## 8. Graphify (opcional)

Se `graphify-out/graph.json` existir e estiver atual: `graphify query/explain/path` antes de varreduras amplas, sempre confirmando no código-fonte. Ausente ou desatualizado: busca direcionada. Código e docs verificados são a autoridade.

## 9. Documentação

Docs do projeto estão em `docs/` (`espacos/`, `modulos/`, `padroes/`, `fundacoes/`, `auditorias/`, `historico/`). Seguir essa convenção, não a de pastas genéricas. Criar doc só quando necessário ou pedido; atualizar o doc do módulo quando o comportamento mudar (o §14 do doc de e-commerce lista os que mudam). Quando uma regra de `docs/modulos/pagamentos.md` ou `vendas.md` for revista pelo e-commerce, atualizar o texto, não deixar contradição.

## 10. Segurança de mudança e conclusão

- Inspecionar mudanças existentes antes de editar; preservar trabalho alheio; nunca resetar.
- Sem commit, push, deploy, migração em banco remoto, chamada a API de produção (Stripe live, Gelato real) ou operação destrutiva sem autorização explícita. Chaves **test mode** e sandbox por padrão.
- Antes de concluir: requisitos atendidos, regras de negócio verificadas, validação executada de fato, achados bloqueantes resolvidos, riscos restantes declarados.
- Resposta final curta: o que mudou, arquivos, validação realmente feita, bloqueios/riscos. Nunca inventar resultados.
