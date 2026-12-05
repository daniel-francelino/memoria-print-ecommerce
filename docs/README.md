# Documentação da Memoria Print

Começar por [Módulos de gestão](modulos/README.md), que liga todas as especificações funcionais. O ecrã [Início](modulos/inicio.md) reúne, por permissões, o que o resto do sistema produz. O [MVP](historico/mvp-backoffice.md) resume o âmbito; os documentos de cada módulo detalham as regras atuais propostas.

## Estrutura das pastas

| Pasta | O que contém | Documentos |
|---|---|---|
| [modulos/](modulos/README.md) | Especificações funcionais de cada módulo de gestão (ERP) | [Índice de módulos](modulos/README.md), [Início](modulos/inicio.md), [Categorias](modulos/categorias.md), [Coleções](modulos/colecoes.md), [Produtos](modulos/produtos.md), [Variações](modulos/variacoes.md), [Stock](modulos/stock.md), [Clientes](modulos/clientes.md), [Encomendas](modulos/encomendas.md), [Acompanhamento pelo cliente](modulos/encomendas-acompanhamento-cliente.md), [Vendas](modulos/vendas.md), [Pagamentos](modulos/pagamentos.md), [Custos](modulos/custos.md), [Relatórios](modulos/relatorios.md), [Feiras](modulos/feiras.md), [Calendário](modulos/calendario.md), [Compras e fornecedores](modulos/compras-fornecedores.md), [CRM](modulos/crm.md) |
| [espacos/](espacos/) | Os outros espaços e serviços: site (CMS), PDV, multimédia, armazenamento e loja online | [Espaços e gestão do site](espacos/cms-site.md), [CMS dinâmico](espacos/cms-dynamic-architecture.md), [Site sem fallback estático](espacos/site-sem-fallback-estatico.md), [PDV](espacos/pdv.md), [Biblioteca multimédia](espacos/biblioteca-multimedia.md), [Partilha de multimédia](espacos/partilha-multimedia.md), [Armazenamento R2](espacos/armazenamento-r2.md), [Loja online e Gelato](espacos/ecommerce-gelato-pagamentos.md) |
| [fundacoes/](fundacoes/) | O que está por baixo de tudo: contas, permissões e avisos | [Autenticação](fundacoes/authentication.md), [Roles e ações](fundacoes/roles-and-actions.md), [Notificações](fundacoes/notifications.md) |
| [padroes/](padroes/) | Regras comuns de interface, código e estrutura | [Base](padroes/base.md), [Layout do admin](padroes/admin-layout-and-standards.md), [Design System](padroes/design-system.md), [Mobile e tablet](padroes/mobile-e-tablet.md), [Estrutura de pastas](padroes/project-structure.md) |
| [auditorias/](auditorias/) | Achados e planos de correção, com o estado de cada um | [Componentes reutilizáveis](auditorias/auditoria-componentes-reutilizaveis.md), [Tipagem e contratos](auditorias/auditoria-tipagem-contratos.md), [Organização do código](auditorias/auditoria-organizacao-codigo.md), [Avisos do ESLint](auditorias/auditoria-avisos-lint.md), [Enums e constantes](auditorias/auditoria-enums-constantes.md), [UI/UX do espaço Site](auditorias/site-ux-audit.md), [Revisão da documentação](auditorias/revisao-documentacao.md) |
| [historico/](historico/) | Planeamento inicial e diagnósticos antigos; não descrevem necessariamente o estado atual | [MVP](historico/mvp-backoffice.md), [Plano da landing page](historico/plano-prints-personalizados-e-autorais.md) |
| [brand_book/](brand_book/brand_book.html) | Marca, cores, tipografia e imagens | [Brand Book](brand_book/brand_book.html) |

As regras do projeto estão em [AGENTS.md](../AGENTS.md) e prevalecem sobre qualquer documento.

## Como interpretar os documentos

| Tipo | Significado |
|---|---|
| Especificação de módulo (`modulos/`, `espacos/`) | Comportamento pretendido; não prova de implementação. Cada documento indica no topo e em «Estado da implementação» o que já existe |
| Fundações (`fundacoes/`) | Código existente, propostas de evolução e configuração externa a confirmar |
| Padrões (`padroes/`) | Regras que o código deve cumprir; as que o ESLint impõe estão ligadas no `eslint.config.js` |
| Auditorias (`auditorias/`) | Fotografia de uma data, com plano e estado das correções |
| Histórico (`historico/`) | Planeamento inicial e diagnósticos; esboços antigos não devem ser usados como migrações |

## Estado observado no repositório — 5 de outubro de 2026

- Autenticação, perfis, permissões e infraestrutura de notificações têm código e migrações. Aplicação no Supabase, configuração do alojamento e testes em produção não foram verificados nesta revisão.
- Existe uma migração local de catálogo, `20261005000300_catalog.sql`, com categorias, coleções, produtos e variações. A sua existência não prova aplicação, cobertura integral da especificação ou conclusão da interface.
- O catálogo está a ser desenvolvido em paralelo com esta revisão: já se observam `categories.*`, `collections.*` e `variants.*` em `src/lib/shared/auth/actions.ts`, funções em `src/lib/erp/catalog/` e novas rotas em criação. Não foi validada a conclusão dessa integração nem a correspondência de todas as regras SQL com a especificação.
- Os restantes módulos comerciais e a Biblioteca multimédia são especificações; não considerar disponíveis operações só porque as permissões base já existem.
- O catálogo público lê a vitrine publicada no CMS ([Site sem fallback estático](espacos/site-sem-fallback-estatico.md)); o site não guarda prints no código.

Este estado é uma fotografia local, não uma auditoria do ambiente remoto. Afirmações anteriores de testes executados são relatos históricos; nesta revisão foram verificadas referências e coerência documental, sem executar testes funcionais da aplicação.

## Regra de manutenção

Cada entrega deve atualizar o estado, indicar ficheiros/migrações relevantes, registar validação efetuada e distinguir pendências externas. Uma proposta que altera outro módulo deve atualizar também esse contrato e os critérios de aceitação envolvidos. Novas migrações devem ser confrontadas com estas regras, sem tratar automaticamente diferenças no código como decisões de negócio aceites.
