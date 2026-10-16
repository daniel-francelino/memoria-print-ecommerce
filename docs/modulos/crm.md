# Espaço CRM — Relacionamento com clientes

> Proposta, ainda não implementada. O espaço aparece desativado («Em breve») no seletor de espaços, ao lado de Gestão, Ponto de venda e Site, para o seu lugar já estar claro. Contexto e convenções em [Módulos de gestão](README.md) e [Espaços do backoffice](../espacos/cms-site.md); parte do que aqui se descreve depende de [Clientes](clientes.md), [Encomendas](encomendas.md) e do [Acompanhamento pelo cliente](encomendas-acompanhamento-cliente.md). Texto da interface em português do Brasil, no tom da marca (evocar → conectar → convidar; sem «compre», «promoção» ou «exclusivo»).

## Para que serve

A Memoria Print vende memórias: prints de lugares, de momentos, de gente. Quem compra costuma voltar (para um presente, para a próxima viagem, para completar uma coleção) e quase sempre chega por uma conversa: um comentário no Instagram, uma mensagem no WhatsApp, uma conversa na banca da feira, um pedido pelo formulário do site. Hoje o sistema guarda bem **o que foi vendido** (Clientes, Encomendas, Vendas), mas não guarda **a relação**: quem é interessado e ainda não comprou, quem pediu um orçamento e sumiu, quem fez aniversário esta semana, quem não compra há um ano, o que foi combinado na última conversa.

O CRM responde a cinco perguntas, por esta ordem:

1. **Quem está falando comigo agora e em que ponto da conversa está?** (interessados e pedidos em andamento)
2. **Quem precisa de um retorno meu?** (quem ficou sem resposta, quem recebeu orçamento e não decidiu)
3. **Quem são os meus clientes e o que já viveram com a marca?** (linha do tempo da pessoa)
4. **Quem vale a pena lembrar de voltar a procurar?** (aniversários, clientes que sumiram, quem comprou uma coleção que acaba de ganhar uma novidade)
5. **De onde vêm os clientes e o que funciona?** (origens, conversão, tempo até a primeira compra)

Não é um sistema de vendas agressivo nem de marketing automático: é a memória organizada de quem atende, para atender com mais cuidado e menos esforço.

## O que já existe e o CRM aproveita

| Já existe | Como o CRM usa |
|---|---|
| **Clientes** (nome, email, celular com país, Instagram, aniversário, morada, origem e referência da origem, notas, estado) | É a pessoa do CRM. O CRM não cria outra ficha: enriquece esta |
| Origens (Feira, Instagram, Site, Recomendação, Outro) e referência da origem | Base do relatório de origens e da atribuição de um interessado |
| Detecção de duplicados por email ou celular, sempre com confirmação | Mesma regra ao transformar um interessado em cliente |
| **Encomendas** (canal: direto, feira, site, social, outro; prazo; histórico; tarefas) e **Vendas** | Linha do tempo de compras; origem do «último pedido» e do «valor total» |
| **Pedidos de personalização do site** (`site_custom_requests`: nome, email ou celular, mensagem, estado, conversão em cliente) | Primeira fonte de interessados, já com conversão em cliente |
| **Conversa da encomenda** (chat, proposta em [Acompanhamento pelo cliente](encomendas-acompanhamento-cliente.md)) | A conversa de um pedido em andamento; o CRM mostra um resumo e leva até ela |
| **Calendário** (compromissos e eventos) e **Notificações** (`notify_users`, lembretes agendados) | Aniversários, retornos combinados e avisos de «retorno atrasado» |
| Feiras (edições, balanço, vendas) | Quem foi atendido numa feira e ainda não comprou |
| Permissões por ação (`has_action`) e auditoria | Cada ação do CRM tem a sua permissão e deixa registro |

## Princípios

- **A pessoa é o centro.** Tudo se organiza em volta da ficha do cliente; interessados são pessoas que ainda não compraram, não uma lista paralela.
- **Registrar sem digitar de novo.** O que já está nas encomendas, vendas e conversas aparece sozinho na linha do tempo. O que só a equipe sabe («prefere tons terrosos», «quer presentear a mãe em dezembro») entra com um clique, em notas curtas.
- **Nenhuma comunicação sai sozinha.** O CRM sugere e lembra; quem escreve e envia é a pessoa da equipe. Campanhas, disparos em massa e automações de mensagens ficam fora desta fase (já são exclusões de [Clientes](clientes.md)).
- **Mínimo de dados pessoais.** Só o que ajuda no atendimento. Um contato dado para uma encomenda não vira autorização de marketing: o consentimento é registrado à parte, quando houver comunicação.
- **Cuidado antes de insistência.** Sugestões respeitam o tom da marca: «Faz um tempo que a Maria não aparece. Que tal mandar um oi?», nunca «Cliente inativo, recupere agora».

## Os módulos do espaço

Rotas propostas: `/admin/crm` (início do espaço), `/admin/crm/leads`, `/admin/crm/follow-ups`, `/admin/crm/customers/$customerId` (visão 360) e `/admin/crm/insights`. Menu do espaço: **Início**, **Interessados**, **Retornos**, **Clientes**, **Visão do relacionamento**.

### 1. Início do CRM

Um painel de trabalho, no mesmo estilo do [Início](inicio.md), com blocos que só existem com a permissão da origem e dizem «Tudo em dia» quando não há nada:

- **Retornos de hoje e atrasados:** quem a equipe combinou de procurar.
- **Sem resposta:** conversas e pedidos em que o cliente falou por último e ainda não houve resposta (a partir do chat da encomenda e dos pedidos do site).
- **Orçamentos em aberto:** enviados e sem decisão há N dias (7 por padrão), com o valor.
- **Aniversários da semana:** clientes que fazem aniversário nos próximos 7 dias, com o botão «Lembrar de mandar um oi».
- **Clientes que voltam a fazer sentido procurar:** quem comprou antes e está há mais de X meses sem comprar (configurável, 6 por padrão).
- **Novos interessados:** pedidos do site e interessados registrados na semana.

### 2. Interessados (pessoas ainda sem compra)

Quem entrou em contato e ainda não fechou nada: um comentário no Instagram, um pedido do site, alguém que visitou a banca. Cada interessado é uma **ficha de cliente** com o estado «Interessado», para não duplicar pessoas.

- **Funil simples, em colunas:** **Novo contato → Em conversa → Orçamento enviado → Decidindo → Virou pedido** e, à parte, **Não seguiu** (com motivo opcional: preço, prazo, desistiu, sem resposta). Arrastar muda o estado; cada mudança fica na linha do tempo.
- **Entrada em um clique:** «Novo interessado» pede só o nome e um contato (email, celular ou Instagram), a origem e uma nota. O pedido do site entra sozinho na coluna «Novo contato», com a mensagem do cliente.
- **Quando vira pedido:** ao criar a encomenda a partir do interessado, o estado muda para «Virou pedido» e a ficha passa a ser a de um cliente comum. Se a pessoa já tiver ficha, a regra de duplicados de [Clientes](clientes.md) se aplica (escolher a existente ou criar outra, com motivo).
- **Fonte e atribuição:** a origem (Feira, Instagram, Site, Recomendação, Outro) e a referência («Feira de Artesanato do Porto», «post de 12/10», «indicação da Ana») ficam gravadas desde o primeiro contato.
- **Tarefa de retorno:** qualquer interessado pode ter um próximo passo com data («mandar o orçamento até sexta»), que aparece em Retornos.

### 3. Retornos (follow-ups)

Uma lista única do que a equipe combinou de fazer por relacionamento, de qualquer cliente ou interessado.

- Um retorno tem **quem**, **o quê**, **quando** e **quem cuida**. Estados: pendente, feito, adiado, cancelado. Adiar pede nova data.
- **Fontes automáticas (sugeridas, nunca criadas sem aviso):** orçamento enviado sem resposta; cliente que falou por último e ficou sem resposta; aniversário próximo; pedido entregue (um «como foi?» alguns dias depois, desativável); cliente sem compra há muito tempo. A pessoa aceita, adia ou dispensa cada sugestão; dispensar não volta a sugerir a mesma coisa por 30 dias.
- **Notificações:** `crm.follow_up_due` (retorno do dia ou atrasado) e `crm.birthday_soon`, agrupadas por dia e respeitando as preferências de notificação, como as demais ([Notificações](../fundacoes/notifications.md)).
- **Calendário:** retornos com data aparecem no [Calendário](calendario.md) como compromissos (sem duplicar), com ligação para a ficha.

### 4. Visão 360 do cliente

A ficha de [Clientes](clientes.md) ganha, no espaço CRM, uma visão do relacionamento (a ficha comum continua sendo a de cadastro):

- **Cabeçalho:** nome, contatos (email, celular, Instagram), origem, estado de relacionamento, aniversário e as **etiquetas**.
- **Resumo em números, só com a permissão da origem:** quantas encomendas e vendas, valor total, ticket médio, primeira e última compra, há quanto tempo não compra, canal mais usado. Valores exigem `sales.view` ou `payments.view`; sem elas, só contagens.
- **Linha do tempo única**, da mais recente para a mais antiga, com tudo da pessoa: interações registradas, encomendas (criada, confirmada, entregue), orçamentos, vendas, pagamentos (sem valores para quem não os vê), pedidos do site e mensagens do chat (resumo), retornos feitos. Cada linha leva ao registro de origem.
- **Notas de relacionamento:** curtas, com autor e data, para o que ajuda no próximo atendimento («gosta de molduras brancas», «mora fora, envio sempre por correio»). Visíveis só para quem tem a permissão do CRM; nunca vão para o cliente nem para exportações gerais.
- **Registrar uma interação:** «Registrar conversa» com canal (Instagram, WhatsApp, e-mail, telefone, pessoalmente), uma frase do que foi falado e, se quiser, um retorno com data. Serve para o que acontece fora do sistema.
- **Preferências e cuidados:** comunicações permitidas (sim, não, não perguntado), melhor canal e horário, observações («não ligar»). Um «não» é respeitado por todas as sugestões do CRM.
- **Relacionados:** pessoas que compram juntas ou que compartilham contato (famílias e presentes), como ligação opcional, sem juntar fichas.

### 5. Segmentos e etiquetas

- **Etiquetas livres** (por cliente): «presenteia», «coleciona Douro», «revende», «VIP da casa». Geridas pela equipe, com cor da paleta da marca e limite de quantidade, sem criar tom novo.
- **Segmentos prontos**, calculados a partir dos dados existentes, sem configuração: clientes novos (1ª compra nos últimos 30 dias), recorrentes (2 ou mais compras), que não compram há 6 meses ou mais, que aniversariam este mês, de uma feira específica, com orçamento em aberto.
- **Segmentos próprios (fase posterior):** combinação de filtros (origem, etiqueta, valor, última compra) salva com um nome.
- Um segmento serve para **ver e organizar**, não para disparar mensagens. Exportar a lista exige `data.export` e `crm.view`.

### 6. Visão do relacionamento (relatórios do CRM)

Estende [Relatórios](relatorios.md) com a pergunta «como está a relação com os clientes?», com os mesmos princípios (cálculo na base de dados, definição visível, sem valor fiscal):

- **Origem dos clientes:** quantos chegaram por feira, Instagram, site, indicação, e quantos desses compraram.
- **Conversão do funil:** de «Novo contato» a «Virou pedido», e o tempo médio entre o primeiro contato e a primeira compra.
- **Orçamentos:** enviados, aceitos, recusados e sem resposta; valor médio; tempo de decisão.
- **Recorrência:** parcela de clientes que compraram mais de uma vez e o intervalo médio entre compras.
- **Clientes que sumiram e voltaram:** quem reativou depois de um retorno.
- **Aniversários e datas:** quantos clientes têm data cadastrada, e quantos retornos de aniversário viraram conversa.

Gráficos seguem a [biblioteca de gráficos dos relatórios](relatorios.md) (tendência, ranking, funil como barras horizontais) e as cores da marca.

## Integração com os outros espaços

| Espaço | Integração |
|---|---|
| **Gestão** | O CRM lê Clientes, Encomendas, Vendas e Pagamentos; escreve só em Clientes (estado de relacionamento, etiquetas, preferências), nas notas, nas interações e nos retornos. Nunca altera valores, estoque nem estado de encomenda |
| **Ponto de venda** | No PDV, ao identificar o cliente, mostra um resumo curto («cliente desde 2025, 3 compras, aniversário em 2 semanas, prefere molduras brancas») e permite registrar o contato de um interessado da banca em segundos |
| **Site** | O formulário de personalização cria o interessado; no futuro, o acompanhamento e o chat da encomenda aparecem na linha do tempo |
| **Calendário e Notificações** | Retornos e aniversários viram compromissos e avisos, sem duplicar |

## Dados propostos

Migração futura, por exemplo `…_crm.sql`. Chaves reais, escritas só por funções `security definer` com `has_action`, tabelas só com políticas de leitura, como nos demais módulos.

| Tabela | Campos principais |
|---|---|
| `customers` (existente) | Novas colunas: `relationship_stage` (`lead`, `customer`, `inactive`, `declined`), `contact_consent` (`yes`, `no`, `unknown`), `preferred_channel`, `lost_reason`, `last_interaction_at` |
| `crm_interactions` | `id`, `customer_id`, `channel`, `direction` (`in`, `out`), `summary` (até 500), `created_by`, `occurred_at`. Registro manual do que acontece fora do sistema |
| `crm_notes` | `id`, `customer_id`, `body` (até 1.000), `created_by`, `created_at`, `pinned` |
| `crm_follow_ups` | `id`, `customer_id`, `title`, `due_date`, `status` (`pending`, `done`, `snoozed`, `cancelled`), `assigned_to`, `source` (`manual`, `quote`, `unanswered`, `birthday`, `delivered`, `inactive`), `created_by`, `done_at`, `snoozed_until` |
| `crm_suggestions_dismissed` | `customer_id`, `kind`, `until`: evita repetir uma sugestão dispensada |
| `crm_tags` / `crm_customer_tags` | Etiqueta (nome único sem distinguir maiúsculas, cor da paleta) e ligação com o cliente |
| `crm_funnel_log` | `customer_id`, `from_stage`, `to_stage`, `changed_by`, `changed_at`, `reason`: alimenta a conversão do funil |

Funções: `crm_add_lead`, `crm_move_stage`, `crm_add_interaction`, `crm_add_note`, `crm_save_follow_up`, `crm_complete_follow_up`, `crm_snooze_follow_up`, `crm_dismiss_suggestion`, `crm_tag_customer`, e as de leitura: `crm_dashboard()` (retornos, sem resposta, orçamentos em aberto, aniversários, clientes que sumiram), `crm_customer_timeline(customer, page)` (paginada, respeitando a permissão de cada origem) e `crm_insights(from, to)`.

Códigos de erro: `forbidden`, `customer_not_found`, `lead_duplicate`, `follow_up_not_found`, `note_invalid`, `tag_limit`, `stage_invalid`.

Os cálculos de «sem compra há muito tempo», aniversários e orçamentos em aberto são feitos na base de dados, sobre as tabelas de origem, sem totais guardados e editáveis. Indicadores e histórico são consultas paginadas; nada descarrega registros para somar no navegador (limite de 1.000 registros por pedido do Supabase).

## Permissões propostas

| Ação | Aplicação |
|---|---|
| `crm.view` | Entrar no espaço, ver interessados, retornos, notas e a linha do tempo; exige `customers.view` |
| `crm.manage` | Criar e mover interessados, registrar interações, notas, retornos e etiquetas; exige `crm.view` |
| `crm.insights` | Ver a visão do relacionamento (conversão, origens, recorrência); exige `crm.view`. Valores monetários exigem ainda `sales.view` |
| `customers.update` (existe) | Alterar contato, aniversário, consentimento e preferências na ficha |
| `data.export` (existe) | Exportar segmentos, junto com `crm.view` |

O espaço só aparece no seletor para quem tem `crm.view`. Quem só atende (por exemplo, no PDV) pode ter o resumo curto do cliente sem entrar no espaço. Notas de relacionamento nunca aparecem a quem não tem `crm.view`, nem em respostas de listas de Clientes.

## Privacidade

- Recolher apenas o necessário para o atendimento. Não guardar, em notas ou interações, dados que não ajudem (saúde, religião, política, situação familiar sensível).
- O consentimento para comunicações é registrado por pessoa e por canal, com data e origem; sem consentimento, as sugestões de «mandar um oi» continuam possíveis como lembrete interno, mas nenhuma mensagem automática sai.
- O pedido de remoção ou correção de dados segue a política de privacidade e vale para a ficha, as notas, as interações e as etiquetas; arquivar um cliente esconde o cliente dos retornos e dos segmentos.
- Logs de auditoria não repetem o conteúdo de notas nem de contatos.

## Estado no sistema e dependências

- **Seletor de espaços:** a opção «CRM» já aparece desativada, com «Em breve», no seletor de espaços (`src/components/shared/admin/space-switcher.tsx`). O espaço se deduz da rota, como os demais: `/admin/crm/*` → CRM. Habilitar é tirar o `soon`, definir `to` e `action` e acrescentar o menu em `nav-config.ts`.
- **Já pronto no sistema:** Clientes com Instagram e aniversário, origens, detecção de duplicados, encomendas por canal, vendas, pedidos de personalização do site, calendário e notificações.
- **Depende de:** o chat e o acompanhamento da encomenda (para «sem resposta» e para a conversa dentro da linha do tempo); orçamentos com versões e aceite (para «orçamentos em aberto»); o âmbito privado da biblioteca, se um dia houver anexos em interações.
- **Fora do escopo:** disparo de campanhas, automações de mensagem, integração com WhatsApp Business ou API do Instagram, pontuação de clientes por inteligência artificial, programa de fidelidade, cobrança.

## Entrega por etapas

1. **Cliente com relacionamento.** Notas, registro de interações, etiquetas e a linha do tempo única na ficha do cliente. É a base e entrega valor sozinha.
2. **Retornos e avisos.** Lista de retornos, sugestões (orçamento sem resposta, aniversário, pedido entregue), notificações e ligação com o calendário.
3. **Interessados e funil.** Estado «Interessado», colunas do funil, entrada do pedido do site, conversão em pedido.
4. **Início do CRM e segmentos prontos.**
5. **Visão do relacionamento.** Origens, conversão, recorrência, orçamentos.
6. **PDV:** resumo curto do cliente e captura de interessados na banca.
7. **Fase posterior:** segmentos próprios, preferências avançadas, comunicações com consentimento e histórico de envio.

## Critérios de aceitação

- O espaço CRM aparece desativado, com «Em breve», no seletor, e não leva a nenhuma rota até ser habilitado.
- Um pedido de personalização do site cria um interessado na coluna «Novo contato», com a mensagem original; transformar em cliente respeita a detecção de duplicados com confirmação e motivo.
- Mover um interessado entre colunas fica registrado na linha do tempo com autor e data; «Não seguiu» pede motivo opcional e tira a pessoa dos retornos automáticos.
- A linha do tempo de um cliente reúne encomendas, vendas, interações, retornos e pedidos do site em ordem; quem não tem `payments.view` não vê valores nela.
- Um orçamento sem resposta há 7 dias gera a sugestão de retorno, que pode ser aceita, adiada ou dispensada; dispensar não repete a sugestão por 30 dias.
- O aniversário de um cliente gera um lembrete na semana certa, e um cliente com comunicação «não» continua aparecendo apenas como lembrete interno, sem nenhuma mensagem automática.
- Um retorno atrasado gera uma notificação agrupada por dia e aparece no calendário sem duplicar.
- Notas de relacionamento só aparecem a quem tem `crm.view`; nunca em exportações gerais nem em listas de Clientes.
- Os números da visão do relacionamento (origens, conversão, recorrência) reconciliam com Clientes, Encomendas e Vendas e vêm da base de dados, sem somas no navegador.
- Quem não tem `crm.view` não vê o espaço no seletor; chamar as funções pela API devolve `forbidden`.
- Arquivar um cliente o retira dos retornos e segmentos sem apagar o histórico.

## Decisões em aberto

| Decisão | Recomendação |
|---|---|
| Interessado é uma ficha de cliente com estado, ou uma tabela própria? | Ficha de cliente com `relationship_stage`: evita duplicar pessoas e dispensa uma conversão de dados quando a pessoa compra |
| O CRM registra mensagens do Instagram e do WhatsApp automaticamente? | Não nesta fase: exige integrações externas e consentimento. A equipe registra a conversa em uma frase; o chat da encomenda cobre o que acontece dentro do sistema |
| Quantos dias sem compra tornam um cliente «a procurar»? | 6 meses por padrão, configurável; o ciclo de compra de quem presenteia é mais longo que o de quem coleciona |
| O consentimento de comunicação é obrigatório na ficha? | Não obrigatório, mas «não perguntado» como valor padrão e visível; só `no` bloqueia sugestões de contato ativo |
| Etiquetas livres ou lista fechada? | Livres, com limite (por exemplo 30) e cores da paleta, geridas por quem tem `crm.manage` |
| Quem vê as notas de relacionamento? | Só `crm.view`; o PDV mostra um resumo curto, sem notas |
| Nome do espaço | «CRM» no seletor (nome conhecido); alternativas: «Relacionamento», «Clientes+» |
| Funil: etapas fixas ou configuráveis? | Fixas nesta fase (cinco etapas + «Não seguiu»), para manter relatórios comparáveis; configuração depois, se o uso pedir |
