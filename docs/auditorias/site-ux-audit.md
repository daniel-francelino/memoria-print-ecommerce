# Auditoria de UI/UX do espaço «Site» (CMS)

> Auditoria de 13 de outubro de 2026 ao espaço **Site** do backoffice (`/admin/site/*`), o CMS descrito em [Espaços e gestão do site](../espacos/cms-site.md). Avalia o que está implementado contra [Base](../padroes/base.md), [Layout e padrões](../padroes/admin-layout-and-standards.md) e o design system de [AGENTS.md](../../AGENTS.md), e propõe o refinamento. Gestão (ERP) e Ponto de venda ficam fora do âmbito: o fluxo deles foi considerado correto.

## 1. Âmbito e método

**Telas auditadas (16):** visão geral, páginas (lista e editor de blocos), pré-visualização, vitrine do catálogo (lista, coleção, produto), imagens do site, próximas feiras, navegação e rodapé, SEO, configurações (4 abas), pedidos de personalizado, publicações, redirecionamentos, sitemap e robots, e o diálogo «Publicar…».

**Método:** leitura do código de `src/routes/admin/_app/site/**` e `src/components/cms/**`. **Não** foi feita sessão com o app em execução, por isso não há captura de ecrã nem teste com leitor de ecrã. Os contrastes foram calculados à mão (aproximados, ±0,1) e devem ser confirmados com uma ferramenta antes de mexer em tokens.

**Escala de gravidade**

| | Significado |
|---|---|
| **Alta** | Engana a pessoa, faz perder trabalho ou bloqueia uma tarefa principal |
| **Média** | Atrito claro, inconsistência com os padrões ou falha de acessibilidade |
| **Baixa** | Polimento |

## 2. Resumo

O módulo é sólido nos fundamentos: cópia de trabalho separada da publicada, verificação antes de publicar, versões com restauro, agendamento, filtros na URL, esqueletos de carregamento e confirmações destrutivas que nomeiam o registo. A refinar fica a **camada de compreensão**: o que cada estado significa, quanto texto se tem de percorrer para editar uma coisa e o que acontece ao trabalho ainda não salvo.

**Os cinco problemas que mais pesam**

1. **«No site» significa duas coisas.** Em várias telas o selo «No site» aparece para itens apenas *marcados* para a próxima publicação, não para os que estão no ar (ver §4.1, F-01).
2. **O formulário de um bloco é demasiado comprido.** Cada campo mostra pt, en e es empilhados, mesmo com idiomas inativos, e o botão Salvar só está no fim (F-02, F-03).
3. **Editar tem armadilhas de perda de trabalho.** Publicar com um formulário por salvar publica a versão antiga sem avisar; fechar o separador não avisa; fechar o painel de um pedido descarta a nota (F-04, F-05, F-06).
4. **O sucesso de «Publicar» ainda não é verdadeiro.** O site público lê o código, não as versões publicadas, mas o toast diz «Versão nº X publicada» (F-07).
5. **Erros de carregamento sem saída.** Oito telas mostram «Não foi possível carregar…» sem botão de tentar de novo (F-08).

## 3. O que já está bem (a preservar)

- **Padrão único de edição:** `SettingFormCard` + `useCmsForm` (validação com Zod, foco no primeiro erro, controlo de versão contra edições simultâneas, toast «Alterações salvas. Publique para levá-las ao site.»).
- **Proteção contra saída com alterações** (`UnsavedChangesProvider` + `useBlocker`) também na troca de bloco e de aba.
- **Diálogo de publicar:** lista erros que bloqueiam e avisos que não bloqueiam, com link «Abrir» para o local do problema; hash do que foi revisto; agendamento com limites; nota da versão.
- **Pré-visualização real** em iframe a larguras reais (celular, tablet, computador) e por idioma, a seguir o que se escreve antes de salvar.
- **Avisos de tom de voz** nos textos, sem bloquear.
- **Estados sempre em palavras, não só cor** (`ListingStatus`, `statusOf`), `aria-pressed` nos filtros, `aria-busy` nas listas, `aria-label` em botões só com ícone, alvos de toque de 44 px (`min-h-11`).
- **Filtros e pesquisa da vitrine na URL**, com debounce e regresso à página 1.
- **Confirmações destrutivas** que nomeiam o registo (blocos, redirecionamentos, imagens).
- **Cópia consistente em pt-BR** («Salvar», «Celular», «Arquivo»).

## 4. Achados

Formato: **ID · gravidade · onde** → problema → recomendação.

### 4.1 Transversais

**F-01 · Alta · vários** — **O estado «No site» é ambíguo.**
Em [showcase-parts.tsx:55-65](../../src/components/cms/showcase/showcase-parts.tsx#L55-L65) o selo «No site» mostra-se quando `published && active`, ou seja, quando o item está *marcado*. O interruptor diz «entra no site na próxima publicação», e só depois de «Publicar…» é que está no ar. O mesmo selo repete-se em [pages/index.tsx:162](../../src/routes/admin/_app/site/pages/index.tsx#L162) e [fairs.tsx:132-140](../../src/routes/admin/_app/site/fairs.tsx#L132-L140). Já a tela de imagens distingue bem («No site» só quando `inLatest`, «Pública · na próxima publicação» quando só está no rascunho, [media.tsx:29-38](../../src/routes/admin/_app/site/media.tsx#L29-L38)), o que prova a incoerência entre telas.
→ Adotar o modelo único da §5 em todas as listas e selos, com um componente partilhado `SiteStateBadge`.

**F-02 · Alta · editor de blocos, SEO, navegação, mensagens** — **Idiomas empilhados.**
`TranslatableField` desenha sempre as três línguas, uma sob a outra, incluindo as **inativas**, que continuam editáveis com o selo «Inativo» ([translatable-field.tsx:61-100](../../src/components/cms/editor/translatable-field.tsx#L61-L100)). Um bloco com 6 textos tem 18 campos; «Navegação e rodapé» tem 15 só no cartão do menu. A pessoa percorre muito para comparar ou completar uma língua.
→ Seletor de idioma **ao nível do formulário** (separadores pt · en · es com indicador «completo / faltam N»), a mostrar um idioma de cada vez, com o português como referência fixa lado a lado quando se edita en/es (ver §6). Idiomas inativos não aparecem.

**F-03 · Alta · editor de blocos** — **Salvar só no fim de um formulário longo.**
O botão está no rodapé do cartão ([setting-form.tsx:44-53](../../src/components/cms/settings/setting-form.tsx#L44-L53)). Com F-02, é preciso descer metros de página para salvar e o indicador «Alterações não salvas» fica fora de vista.
→ Barra de ações **fixa** (sticky) no fundo do cartão: «Alterações não salvas · Descartar · Salvar». Atalho Ctrl/Cmd+S.

**F-04 · Alta · publicar com edição por salvar** — **A publicação ignora o que está só no ecrã.**
O diálogo de publicar lê a cópia salva ([publish-dialog.tsx:67-72](../../src/components/cms/publishing/publish-dialog.tsx#L67-L72)) e não sabe que há um formulário sujo na página. A pessoa escreve, clica «Publicar…», vê «Tudo pronto para publicar» e publica a versão antiga.
→ Se houver formulários sujos, o diálogo avisa («Tem alterações não salvas em *Hero*. Salve antes de publicar») e oferece «Salvar e continuar». Implementação: expor o estado sujo pelo `UnsavedChangesProvider` (já tem `dirtyIds`).

**F-05 · Média · todo o backoffice** — **Fechar o separador perde o trabalho.**
`enableBeforeUnload: false` em [use-unsaved-changes.tsx](../../src/hooks/shared/use-unsaved-changes.tsx). A proteção cobre navegação interna, não fechar o separador nem recarregar.
→ Ativar `beforeunload` enquanto houver formulário sujo.

**F-06 · Média · pedidos de personalizado** — **O painel lateral descarta a nota sem avisar.**
`RequestDetail` usa `useFormSubmit`, sem guarda de alterações ([requests.tsx:201-346](../../src/routes/admin/_app/site/requests.tsx#L201-L346)). Alterar estado/nota e fechar o painel (Esc, clique fora) perde tudo em silêncio, ao contrário do resto do módulo.
→ Ligar o formulário a `useUnsavedChanges`, ou guardar o rascunho da nota ao fechar.

**F-07 · Alta · publicar / mensagens de estado** — **O sucesso ainda não é verdadeiro.**
O site público ainda renderiza o código ([site/index.tsx:64-70](../../src/routes/admin/_app/site/index.tsx#L64-L70) e avisos em [pedidos](../../src/routes/admin/_app/site/requests.tsx#L105-L108), [sitemap](../../src/routes/admin/_app/site/sitemap.tsx#L59-L63), [idiomas](../../src/routes/admin/_app/site/settings.tsx#L298-L302) e [pré-visualização](../../src/components/cms/publishing/preview-frame.tsx#L151-L155)), mas o toast diz «Versão nº X publicada». [Base §4](../padroes/base.md): «Não indicar sucesso antes de confirmar a conclusão».
→ Até a integração existir: no diálogo e no toast, «Versão nº X **registada**. O site público só passa a usá-la quando a integração for ligada.» Centralizar o aviso de integração **num único banner** na visão geral (hoje a mesma ideia repete-se em cinco telas) e, no resto, um selo discreto «Integração pendente» ao lado do que depende dela (interruptor de idioma na URL, formulário de pedidos, sitemap).

**F-08 · Média · carregamento por `loader`** — **Erro sem «Tentar novamente».**
As telas que carregam por `loader` mostram `EmptyState` só com título e descrição: [visão geral](../../src/routes/admin/_app/site/index.tsx#L73-L76), [páginas](../../src/routes/admin/_app/site/pages/index.tsx#L58), editor de páginas, [configurações](../../src/routes/admin/_app/site/settings.tsx#L67-L70), [SEO](../../src/routes/admin/_app/site/seo.tsx#L57), [navegação](../../src/routes/admin/_app/site/navigation.tsx#L39), [sitemap](../../src/routes/admin/_app/site/sitemap.tsx#L65) e produto. As telas com `useQuery` já têm o botão. [Base §2](../padroes/base.md): «permitir tentar novamente».
→ `EmptyState` com ação `router.invalidate()` num componente partilhado (`LoaderError`).

**F-09 · Média · vários** — **Listas sem paginação, em desacordo com [Base §1](../padroes/base.md).**
Sem paginação nem pesquisa: [imagens do site](../../src/routes/admin/_app/site/media.tsx#L45-L48), [redirecionamentos](../../src/routes/admin/_app/site/redirects.tsx#L59-L62), [coleções da vitrine](../../src/routes/admin/_app/site/catalog/index.tsx#L117-L190) e [feiras](../../src/routes/admin/_app/site/fairs.tsx#L111-L155). Hoje são listas curtas; crescem com o uso (imagens e redirecionamentos de campanhas, em especial).
→ Paginar/pesquisar imagens e redirecionamentos já; deixar o resto com limite documentado.

**F-10 · Média · pedidos, publicações** — **Página fora da URL.**
`page` vive em `useState` ([requests.tsx:80](../../src/routes/admin/_app/site/requests.tsx#L80), [publications.tsx:38](../../src/routes/admin/_app/site/publications.tsx#L38)); recarregar ou voltar da ficha regressa à página 1. A vitrine já faz certo. [Base §5](../padroes/base.md): preservar filtros e posição.
→ Mover para `validateSearch`, como em `/site/catalog`.

**F-11 · Média · botões de cabeçalho** — **Duas ações primárias na mesma barra.**
Em «Páginas» «Nova página» e «Publicar…» são ambos botões cheios ([pages/index.tsx:52-53](../../src/routes/admin/_app/site/pages/index.tsx#L52-L53)); em «Redirecionamentos» «Novo» é *outline* e «Publicar…» cheio. [Base §5](../padroes/base.md): uma ação principal clara por página.
→ Regra: «Publicar…» é sempre o primário do espaço; a ação de criar da página fica *outline*. Mostrar na própria barra **quantas alterações estão por publicar** (ex.: «Publicar… · 3»), para que a pessoa não precise abrir o diálogo para saber (hoje o botão não diz nada).

**F-12 · Média · contraste** — **Avisos em `argila` pequeno.**
`text-argila` (#B56D2A) sobre o cartão (#FBF7F0) dá ~3,8:1, abaixo de 4,5:1, e é usado em texto de 12 px: «Sai na próxima publicação», «foge ao tom de voz», `offSiteReason`, selo «Faltando» (11 px, sobre `amarelo/15`, ainda pior). `text-muted-foreground` (`tinta-suave`) ronda 4,2-4,5:1 em `text-xs`, que é o tamanho da maior parte dos auxiliares do módulo.
→ Sem alterar os hex oficiais: usar `terracota-escura` (~5:1, já existe) para avisos, subir os auxiliares de 12 px para 13-14 px, e nunca usar `text-[0.7rem]` para informação que importa.

**F-13 · Baixa · jargão** — **Linguagem técnica para quem comunica a marca.**
«espaço público», «cópias para a web … 400 e 1600 px, sem dados de localização», «cadeias de redirecionamento», rótulos como «Personalizado (#custom)» ou «Botão do cabeçalho (#paths)» ([navigation.tsx:50-55](../../src/routes/admin/_app/site/navigation.tsx#L50-L55)).
→ Rótulos humanos («Botão do topo do site») e a explicação técnica atrás de um «Como funciona» recolhível.

**F-14 · Baixa · rótulos** — **Rótulos com espaço final e «Voltar» a fazer de «Cancelar».**
`label="Nota "`, `"Nota da versão "`, `"Nota interna "`, `"Texto curto "` (espaço final, provavelmente um truque para marcar opcional) e botões «Voltar» com seta em diálogos que cancelam uma ação.
→ Marcar opcionais com «(opcional)» no `Field` e usar «Cancelar» nos diálogos (reservar «Voltar» para navegação).

### 4.2 Por tela

**Visão geral** ([site/index.tsx](../../src/routes/admin/_app/site/index.tsx))

- **V-01 · Média.** Os quatro «Atalhos» repetem a barra lateral e omitem o que mais importa (Vitrine, Pedidos). Troque por **«O que fazer agora»**, contextual: *Publicar N alterações* · *N pedidos novos* · *N itens incompletos* · *Fazer a primeira publicação* (quando não há nenhuma).
- **V-02 · Média.** Sem versão publicada, o cartão só diz «Ainda não há nenhuma versão publicada.» Falta o próximo passo (botão «Rever e publicar»).
- **V-03 · Baixa.** «Alterações não publicadas» lista os nomes das áreas; não mostra *o quê* mudou. Mostrar contagem por área («Início · 2 blocos»).

**Páginas e editor** ([pages/index.tsx](../../src/routes/admin/_app/site/pages/index.tsx), [pages/$pageKey.tsx](../../src/routes/admin/_app/site/pages/$pageKey.tsx))

- **P-01 · Média.** Em ecrãs < 1536 px (a maioria dos portáteis) a pré-visualização cai **abaixo** do formulário ([$pageKey.tsx:250-258](../../src/routes/admin/_app/site/pages/$pageKey.tsx#L250-L258)): para ver o efeito da edição é preciso descer. → Botão «Pré-visualizar» que abre painel lateral (Sheet) em `lg`, mantendo a coluna fixa só em `2xl`.
- **P-02 · Média.** A linha de cada bloco tem até quatro botões de ícone (subir, descer, ocultar, excluir) numa coluna de 16 rem ([$pageKey.tsx:309-397](../../src/routes/admin/_app/site/pages/$pageKey.tsx#L309-L397)); o nome fica truncado. → Menu «⋯» por bloco com ações secundárias; manter só o olho (visibilidade) à vista; reordenar por arrastar com setas como alternativa de teclado.
- **P-03 · Média.** O editor só abre com «Editar» a partir da lista; não há «Pré-visualizar» nem «Ver publicada» para páginas novas ([pages/index.tsx:193-200](../../src/routes/admin/_app/site/pages/index.tsx#L193-L200)).
- **P-04 · Baixa.** «1 blocos» na página fixa ([pages/index.tsx:80](../../src/routes/admin/_app/site/pages/index.tsx#L80)); a página nova já trata o singular.
- **P-05 · Média.** O link «SEO desta página» vai para `/site/seo` genérico ([$pageKey.tsx:408-415](../../src/routes/admin/_app/site/pages/$pageKey.tsx#L408-L415)), não para o cartão da página em causa. → Âncora ou `search`.
- **P-06 · Baixa.** A nota «A pré-visualização ainda mostra as imagens do código» ([$pageKey.tsx:495-500](../../src/routes/admin/_app/site/pages/$pageKey.tsx#L495-L500)) mostra-se em cada bloco com imagem. → Uma vez, no `PreviewFrame`.

**Diálogo de publicar** ([publish-dialog.tsx](../../src/components/cms/publishing/publish-dialog.tsx))

- **D-01 · Média.** «O que muda» só lista áreas, não conteúdo. → Lista expansível por área com os blocos/itens alterados.
- **D-02 · Média.** O agendamento usa `datetime-local` sem indicar o fuso. A equipa e o público podem estar em fusos diferentes (Brasil/Portugal). → Mostrar o fuso («horário de Lisboa») e a hora resultante no outro.
- **D-03 · Baixa.** Depois de publicar o diálogo fecha só com toast; sem atalho «Ver site» / «Ver versão». → Toast com ação.
- **D-04 · Baixa.** «Cancelar agendamento» dentro do diálogo não confirma, ao contrário da tela de Publicações.

**Publicações** ([publications.tsx](../../src/routes/admin/_app/site/publications.tsx))

- **H-01 · Alta (verificar).** `currentId` e `scheduledId` são calculados **só sobre as linhas da página atual** ([publications.tsx:49-56](../../src/routes/admin/_app/site/publications.tsx#L49-L56)). Se a versão agendada está na página 1 e a pessoa está na página 2, `scheduledId` fica indefinido e aparece «Restaurar esta versão» em versões antigas, que o servidor deverá recusar. → Devolver `live` e `scheduled` no resultado da listagem, não deduzi-los das linhas.
- **H-02 · Média.** O botão «Restaurar» **desaparece** quando há versão agendada ou quando é a atual ([publications.tsx:168](../../src/routes/admin/_app/site/publications.tsx#L168)), sem explicação. → Mostrá-lo desativado com a razão («Cancele o agendamento para restaurar»).
- **H-03 · Média.** Restaurar avisa que as alterações não publicadas serão perdidas, mas não diz quais. → Listar as áreas afetadas na confirmação.
- **H-04 · Baixa.** Comentário duplicado no código (linhas 49-50) e sem forma de ver o conteúdo de uma versão antes de a restaurar.

**Vitrine do catálogo** ([catalog/index.tsx](../../src/routes/admin/_app/site/catalog/index.tsx), [produto](../../src/routes/admin/_app/site/catalog/products/$productId.tsx))

- **C-01 · Média.** Sem ações em lote (marcar vários produtos «No site», destaque). Com 31 prints atuais e crescimento previsto, ativar uma coleção inteira obriga a 31 cliques.
- **C-02 · Média.** O interruptor desativado dá a razão **só a leitores de ecrã** ([showcase-parts.tsx:123-127](../../src/components/cms/showcase/showcase-parts.tsx#L123-L127)). Quem vê não percebe porque não pode ligar. → Texto visível ou tooltip («Ative o produto no ERP primeiro»).
- **C-03 · Baixa.** No editor do produto, o interruptor «Mostrar no site» está desativado sem razão junto dele; a razão está no cartão «No ERP», acima ([$productId.tsx:164-168](../../src/routes/admin/_app/site/catalog/products/$productId.tsx#L164-L168)).
- **C-04 · Baixa.** A pré-visualização do cartão não permite experimentar o zoom que o catálogo público tem.

**Imagens do site** ([media.tsx](../../src/routes/admin/_app/site/media.tsx))

- **M-01 · Média.** O parágrafo introdutório é muito técnico e ocupa o topo ([media.tsx:73-79](../../src/routes/admin/_app/site/media.tsx#L73-L79)). → «Como funciona» recolhível.
- **M-02 · Média.** Sem filtro por estado («Sem uso», «Na próxima publicação»), embora o ecrã conte as sem uso. → Filtros em chip como em Pedidos.

**Próximas feiras** ([fairs.tsx](../../src/routes/admin/_app/site/fairs.tsx)) — descrição e selos coerentes; aplica-se F-01. **FA-01 · Baixa:** o texto de descrição diz que as feiras aparecem «no bloco das páginas novas», o que é restritivo e confunde; esclarecer em que páginas aparecem.

**Navegação e rodapé** ([navigation.tsx](../../src/routes/admin/_app/site/navigation.tsx))

- **N-01 · Média.** Sem pré-visualização do cabeçalho/rodapé (as páginas têm). Reutilizar o `PreviewFrame` no `home`.
- **N-02 · Média.** O botão do print aparece em dois sítios com nomes quase iguais: «Botão de cada print» (texto do botão, aqui) e «Quero este print» (mensagem do WhatsApp, em Configurações → Mensagens). → Unir sob «Botão de cada print» com dois campos: *rótulo* e *mensagem*.
- **N-03 · Baixa.** Três cartões, três botões Salvar. Se o idioma passar a ser separador (F-02), um só Salvar para a página.

**SEO** ([seo.tsx](../../src/routes/admin/_app/site/seo.tsx))

- **S-01 · Média.** A pré-visualização de resultado de busca existe só para os valores gerais; os cartões por página ([seo.tsx:222-275](../../src/routes/admin/_app/site/seo.tsx#L222-L275)) não têm. → Reutilizar `SearchPreview` em cada um.
- **S-02 · Baixa.** A imagem de compartilhamento não tem pré-visualização do cartão social.
- **S-03 · Baixa.** Os contadores `x/70` são neutros. → Avisar a partir de ~90 % e explicar os mínimos úteis (título < 30 curto demais).

**Configurações** ([settings.tsx](../../src/routes/admin/_app/site/settings.tsx))

- **ST-01 · Média.** «Contatos» e «Redes sociais» são dois cartões com dois botões Salvar na mesma aba ([settings.tsx:87-96](../../src/routes/admin/_app/site/settings.tsx#L87-L96)); não é óbvio que são independentes.
- **ST-02 · Média.** O número de WhatsApp não tem teste. → Botão «Testar» que abre `wa.me` com uma mensagem de exemplo; validar o código do país.
- **ST-03 · Média.** As mensagens aceitam `{{print}}` e `{{collection}}` mas só se documentam na descrição do cartão ([settings.tsx:345](../../src/routes/admin/_app/site/settings.tsx#L345)); não há inserção por botão, nem texto resultante. → Chips «Inserir {{print}}» e pré-visualização da mensagem final com um print de exemplo.
- **ST-04 · Média.** O interruptor «Idioma no endereço» não tem efeito até à integração ([settings.tsx:286-303](../../src/routes/admin/_app/site/settings.tsx#L286-L303)). → Desativado com selo «Integração pendente» (F-07).
- **ST-05 · Baixa.** A faixa de aviso não mostra o estado atual («Visível agora», «Agendada para 12/11», «Expirada») nem como fica.

**Pedidos de personalizado** ([requests.tsx](../../src/routes/admin/_app/site/requests.tsx))

- **R-01 · Alta (quando o formulário entrar no ar).** Sem contador de «Novos» na barra lateral nem na visão geral; é a única tela do módulo com prazo de resposta. Ligar às notificações existentes.
- **R-02 · Média.** Sem pesquisa por nome/email/telefone nem contagem por estado nos filtros.
- **R-03 · Média.** Falta ação rápida «Marcar como contactado» e ela deveria ocorrer ao abrir o WhatsApp/email; hoje é preciso abrir o painel, mudar o estado e Salvar.
- **R-04 · Baixa.** O link do WhatsApp usa só dígitos do telefone, sem código do país ([requests.tsx:75](../../src/routes/admin/_app/site/requests.tsx#L75)); números sem prefixo geram um link inválido. Também não leva mensagem pré-preenchida.

**Redirecionamentos e sitemap** ([redirects.tsx](../../src/routes/admin/_app/site/redirects.tsx), [sitemap.tsx](../../src/routes/admin/_app/site/sitemap.tsx))

- **RD-01 · Média.** Sem forma de testar um redirecionamento (abrir origem → destino). Adicionar «Testar» por linha depois da integração.
- **RD-02 · Baixa.** `/sitemap` e `/robots.txt` são apresentados como código a copiar. Acrescentar o estado: *«Ainda não servidos»* vs *«Servidos em …»* com link de abrir.

### 4.3 Estrutura e navegação (arquitetura de informação)

**A-01 · Média** — A barra lateral mistura trabalho de conteúdo com configuração técnica: «Conteúdo» tem 7 itens, entre eles SEO e Configurações; «Imagens do site» é uma tela de manutenção, não de conteúdo.

| Hoje | Proposta |
|---|---|
| **Conteúdo:** Páginas · Vitrine do catálogo · Imagens do site · Próximas feiras · Navegação e rodapé · SEO · Configurações | **Conteúdo:** Páginas · Vitrine do catálogo · Próximas feiras |
| **Contatos:** Pedidos de personalizado | **Marca e presença:** Navegação e rodapé · SEO · Configurações |
| **Publicação:** Publicações · Redirecionamentos · Sitemap e robots | **Contatos:** Pedidos de personalizado (com contador) |
| | **Publicação:** Publicações · Imagens publicadas · Redirecionamentos · Sitemap e robots |

**A-02 · Baixa** — O espaço chama-se «Site» no seletor e no cabeçalho, «CMS» na documentação e o ecrã «Vitrine do catálogo» na lista é «Catálogo» noutros pontos. Fixar os nomes: *Site* (espaço), *Vitrine* (o que vem do ERP), *Páginas* (textos).

## 5. Modelo único de estados (resolve F-01)

Um item do site (página, bloco, coleção, produto, feira, imagem) está sempre num de quatro estados, com a mesma cor, o mesmo texto e o mesmo ícone em todas as telas:

| Estado | Texto | Quando | Estilo (tokens da marca) |
|---|---|---|---|
| Fora | **Fora do site** | Não marcado, ou não existe na última versão publicada | `areia-escura`, texto `tinta` |
| Marcado | **Entra na próxima publicação** | Marcado, ainda não publicado | contorno `azul`, texto `azul` + ícone de relógio |
| No ar | **No ar** | Existe na versão atualmente servida | `cacto` + texto `areia` |
| A sair | **Sai na próxima publicação** | Está no ar, mas foi desmarcado ou deixou de estar ativo no ERP | contorno `terracota-escura` + ícone |

Mais, ortogonal: **«Incompleto: falta …»** (contorno `destructive`), nunca substituindo o estado. O interruptor continua a dizer «Marcar para o site», e o toast mantém a frase «entra no site na próxima publicação».

Para o estado «No ar» ser verdadeiro é preciso a visão geral/listas saberem o que está na última versão (`inLatest` já existe para imagens); estender o mesmo conceito a páginas, coleções, produtos e feiras.

## 6. Proposta: editor de bloco

Esboço (desktop). O seletor de idioma passa a controlar o formulário inteiro; a barra de ações fica fixa.

```
┌ Hero ─────────────────────────────── [pt ✓] [en ✓] [es · faltam 2] ┐
│ Ver em: [ Português ▾ ] (referência)        ◐ Pré-visualizar       │
│                                                                     │
│  Título *                          │  Referência (pt)              │
│  ┌───────────────────────────────┐ │  Há memórias à espera         │
│  │ …                             │ │  de uma parede                │
│  └───────────────────────────────┘ │                               │
│  34/80                              │                               │
│  Subtítulo …                                                         │
│  …                                                                   │
├─────────────────────────────────────────────────────────────────────┤
│ ● Alterações não salvas        [ Descartar ]  [ Salvar  Ctrl+S ]    │  ← fixa
└─────────────────────────────────────────────────────────────────────┘
```

- Idioma ativo escolhido num só sítio; en/es mostram o texto em português ao lado como referência.
- Cada separador indica estado de completude; clicar num «faltam 2» salta ao primeiro campo vazio.
- Barra inferior fixa, com a contagem de erros se falhar a validação («2 campos por corrigir»).
- Em ecrãs estreitos: a referência passa para um painel recolhível acima do campo.

## 7. Conformidade com [Base](../padroes/base.md)

| Regra | Estado | Nota |
|---|---|---|
| §1 Paginação / pesquisa | Parcial | Vitrine de produtos, pedidos e publicações paginam; imagens, redirecionamentos, coleções e feiras não (F-09); página fora da URL (F-10) |
| §2 Esqueletos / bloqueio de ações | Bom | Loaders com `pendingComponent`; `busy` desativa botões |
| §2 Tentar novamente após erro | Falha | F-08 |
| §3 Validação / foco no primeiro erro | Bom | `focusFirstInvalid`, Zod no cliente e no servidor |
| §3 Avisar antes de descartar | Parcial | F-04, F-05, F-06 |
| §4 Feedback / sucesso verdadeiro | Parcial | F-07 |
| §4 Confirmar ações destrutivas | Bom | Falta só cancelar agendamento no diálogo (D-04) |
| §5 Ação principal clara | Parcial | F-11 |
| §5 Preservar filtros ao voltar | Parcial | F-10 |
| §6 Estados não só por cor | Bom | Selo com texto em todos os estados |
| §6 Contraste legível | Falha | F-12 |
| §6 Áreas de toque | Bom | `min-h-11` em controlos; ícones de linha de bloco a rever (P-02) |

## 8. Plano de refinamento

Cada fase é independente e deixa o módulo utilizável.

**Fase 1 · Honestidade e perda de trabalho** (maior retorno, baixo risco)
F-04, F-05, F-06, F-07, H-01, H-02, F-08. Cobrir com testes: publicar com formulário sujo; recarregar com formulário sujo; restaurar com agendamento fora da página.

**Fase 2 · Linguagem de estados**
F-01 (componente `SiteStateBadge` + modelo da §5), F-11 (contador no «Publicar…»), F-12 (tokens de aviso), V-01/V-02, C-02/C-03.

**Fase 3 · Editor**
F-02, F-03 (idioma por separador + barra fixa), P-01, P-02, P-05, N-01. É a maior mudança; reutiliza `TranslatableField`.

**Fase 4 · Escala e acabamentos**
F-09, F-10, C-01 (ações em lote), M-02, R-01 a R-03, ST-02 a ST-04, A-01 (reorganização do menu), F-13, F-14.

**Critérios de aceitação (por fase)**

- [ ] Nenhuma ação deixa trabalho por salvar sem aviso (navegação interna, fechar separador, fechar painel, publicar).
- [ ] O mesmo estado tem o mesmo texto, cor e ícone em todas as listas.
- [ ] Toda a tela com erro de carregamento oferece «Tentar novamente».
- [ ] Texto informativo de 12-14 px com contraste ≥ 4,5:1.
- [ ] Preencher um bloco em três idiomas exige no máximo um deslocamento vertical por idioma e um único Salvar visível.
- [ ] Layout revisado em celular, tablet e computador (checklist de [Base](../padroes/base.md)).

## 9. Decisões em aberto

1. ~~A integração com o site vem antes ou depois do refinamento?~~ **Decidido:** a integração só acontece quando o CMS estiver fechado. Consequências: F-07 mantém-se como regra permanente até lá («registada», não «publicada»); R-01 e ST-04 passam para a Fase 4 e o selo «Integração pendente» deve desaparecer num único ponto quando a integração for ligada (uma constante, não cinco avisos).
2. **O estado «No ar» pode ser calculado para páginas, coleções, produtos e feiras** (como já existe em imagens)? Exige guardar, por versão, o que foi incluído.
3. **Fusos horários da equipa** (Brasil/Portugal) para o agendamento (D-02)?
4. **Os pedidos de personalizado terão prazo de resposta (SLA)?** Define se o contador de «Novos» (R-01) vira alerta.
5. **Reorganização do menu (A-01):** aceitável mover «Imagens do site» para «Publicação»?

## 10. Estado da implementação (13 de outubro de 2026)

As quatro fases foram aplicadas. Validação feita: `tsc --noEmit`, `eslint` (sem erros) e `vite build`. **Não** foi testado no navegador nem contra a base de dados: falta percorrer as telas com o app em execução.

**Migrações novas a aplicar** (sem elas, partes das telas falham ou degradam):

| Migração | Para quê | Sem ela |
|---|---|---|
| `20261013000100_site_live_ids.sql` | Saber o que está *no ar* (F-01) | Os selos caem para «Entra na próxima publicação» (nunca mostram «No ar») |
| `20261013000200_site_requests_search.sql` | Pesquisa e contagens dos pedidos (R-02) | A tela de pedidos e o contador do menu dão erro |

**Feito**

- **Fase 1:** F-04 (aviso de alterações por salvar ao publicar), F-05 (`beforeunload`), F-06 (guarda no painel de pedidos), F-07 (texto «registada» e constante única em `src/lib/cms/common/integration.ts`), F-08 (`LoaderError` com «Tentar novamente»), H-01 (agendada vem do servidor), H-02, H-03.
- **Fase 2:** F-01 (`SiteStateBadge`, quatro estados, em vitrine, páginas, feiras e imagens), F-11 (contador no «Publicar…», «Nova página» em *outline*), F-12 (avisos em `terracota-escura`; auxiliares do espaço Site em `#7A5C42`, só dentro do Site), V-01/V-02, C-02/C-03, F-14, D-02 (fuso + hora de Lisboa).
- **Fase 3:** F-02/F-03 (separadores de idioma, barra de salvar fixa, Descartar, Ctrl/Cmd+S, salto ao primeiro campo vazio), P-01 (pré-visualização em painel), P-02 (menu «⋯» por bloco), P-04, P-05, P-06, N-01 (pré-visualização na navegação), N-02 (rótulos e mensagem do botão do print ligados).
- **Fase 4:** F-09/F-10 (imagens e redirecionamentos com pesquisa e paginação; página na URL em pedidos e publicações), C-01 (ações em lote na vitrine), M-01/M-02, R-01 (contador no menu e na visão geral), R-02, R-03 (contactar marca «Em conversa»), R-04, S-01, S-03, ST-02, ST-03, ST-04, ST-05, A-01 (menu reorganizado), F-13, D-01 (áreas por publicar são links), FA-01.

**Não feito (e porquê)**

- **P-02 arrastar para reordenar:** `@dnd-kit` já está no projeto, mas a ordem por «Subir/Descer» no menu cobre o teclado; fica como melhoria.
- **V-03, D-01 em profundidade, H-04:** mostrar *o que* mudou dentro de cada área, ou o conteúdo de uma versão antiga, exige comparar *snapshots* no servidor.
- **F-09 em coleções e feiras:** listas curtas por natureza; ficam sem paginação, com o limite documentado.
- **S-02, C-04, ST-01, D-03, D-04:** polimento de baixo impacto.
- **RD-01, RD-02:** testar redirecionamentos e o estado do sitemap só fazem sentido depois da integração.

## 11. Notas de verificação

Itens marcados «verificar» (H-01) dependem do comportamento do servidor, que não foi executado. A tela de pedidos também depende do formulário público, ainda inexistente. Os valores de contraste são estimativas à mão e os tokens (`argila`, `tinta-suave`) são cores oficiais da marca: qualquer alteração de uso deve passar pelo [Brand Book](../brand_book/brand_book.html).
