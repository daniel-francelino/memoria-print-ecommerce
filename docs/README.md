# Documentação da Memoria Print

Começar por [Módulos de gestão](modulos.md), que liga todas as especificações funcionais. O ecrã [Início](inicio.md) reúne, por permissões, o que o resto do sistema produz. O [MVP](mvp-backoffice.md) resume o âmbito; os documentos de cada módulo detalham as regras atuais propostas.

## Como interpretar os documentos

| Tipo | Referências | Significado |
|---|---|---|
| Regras do projeto | [AGENTS.md](../AGENTS.md), [Brand Book](brand_book/brand_book.html) | Marca, linguagem e restrições do projeto; as decisões de AGENTS.md prevalecem |
| Espaços, site (CMS) e PDV | [Espaços e gestão do site](cms-site.md), [PDV](pdv.md) | Proposta dos espaços ERP / CMS / PDV e da gestão de conteúdos do site público |
| Estrutura de pastas | [Estrutura por espaço](project-structure.md) | Organização de `src` por espaço (erp, pdv, cms, site, shared), módulos e regras de importação; inclui as rotas |
| Arquitetura do CMS | [CMS dinâmico](cms-dynamic-architecture.md) | Evolução proposta do Site: componentes, menus, layouts e páginas livres (substitui partes de cms-site.md) |
| Vídeo na Biblioteca e no CMS | [Vídeo](media-video-architecture.md) | Proposta para aceitar vídeo (MP4), publicá-lo no site e usá-lo nos blocos (Feiras) |
| Auditorias | [UI/UX do espaço Site](site-ux-audit.md), [Organização do código](auditoria-organizacao-codigo.md) | Achados e planos de refinamento do CMS e da estrutura/camadas do código |
| Padrões transversais | [Base](base.md), [Layout](admin-layout-and-standards.md), [Design System](design-system.md), [Auditoria de tipagem](auditoria-tipagem-contratos.md), [Auditoria de componentes](auditoria-componentes-reutilizaveis.md), [Auditoria dos avisos do ESLint](auditoria-avisos-lint.md), [Auditoria de enums e constantes](auditoria-enums-constantes.md), [Mobile, tablet e PWA](pwa-e-mobile.md), [Permissões](roles-and-actions.md) | Regras comuns de interface, comportamento e acesso |
| Especificações de negócio | [Índice de módulos](modulos.md) | Comportamento pretendido; não prova de implementação |
| Implementação das fundações | [Autenticação](authentication.md), [Notificações](notifications.md) | Código existente, propostas de evolução e configuração externa a confirmar |
| Planeamento inicial | [MVP](mvp-backoffice.md) | Visão geral; esboços antigos não devem ser usados como migrações |
| Referência histórica | [Plano da landing page](plano-prints-personalizados-e-autorais.md) | Diagnóstico da altura em que foi escrito; não descreve necessariamente o site atual |
| Revisão e pendências | [Revisão da documentação](revisao-documentacao.md) | Contradições corrigidas, lacunas e decisões ainda em aberto |

## Estado observado no repositório — 5 de outubro de 2026

- Autenticação, perfis, permissões e infraestrutura de notificações têm código e migrações. Aplicação no Supabase, configuração do alojamento e testes em produção não foram verificados nesta revisão.
- Existe uma migração local de catálogo, `20261005000300_catalog.sql`, com categorias, coleções, produtos e variações. A sua existência não prova aplicação, cobertura integral da especificação ou conclusão da interface.
- O catálogo está a ser desenvolvido em paralelo com esta revisão: já se observam `categories.*`, `collections.*` e `variants.*` em `src/lib/shared/auth/actions.ts`, funções em `src/lib/erp/catalog/` e novas rotas em criação. Não foi validada a conclusão dessa integração nem a correspondência de todas as regras SQL com a especificação.
- Os restantes módulos comerciais e a Biblioteca multimédia são especificações; não considerar disponíveis operações só porque as permissões base já existem.
- O catálogo público lê a vitrine publicada no CMS ([Site sem fallback estático](site-sem-fallback-estatico.md)); o site não guarda prints no código.

Este estado é uma fotografia local, não uma auditoria do ambiente remoto. Afirmações anteriores de testes executados são relatos históricos; nesta revisão foram verificadas referências e coerência documental, sem executar testes funcionais da aplicação.

## Regra de manutenção

Cada entrega deve atualizar o estado, indicar ficheiros/migrações relevantes, registar validação efetuada e distinguir pendências externas. Uma proposta que altera outro módulo deve atualizar também esse contrato e os critérios de aceitação envolvidos. Novas migrações devem ser confrontadas com estas regras, sem tratar automaticamente diferenças no código como decisões de negócio aceites.
