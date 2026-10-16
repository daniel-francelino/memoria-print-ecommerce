# Encomendas — Acompanhamento pelo cliente, conversa e imagens de referência

> Proposta. **Etapas 1 (referências), 2 (página de acompanhamento), 3 (conversa só de texto), 4 (orçamento com aceitação) 5 (versões da arte e aprovação pelo cliente) 6 (envio de referências pelo cliente) e 7 (respostas prontas e horário de atendimento) implementadas**: link por encomenda em `/o/<código>`, ação `orders.share`, migrações `20261012000200_order_portal.sql` , `20261012000300_order_attachments.sql`, `20261012000400_order_attachments_limits.sql`, `20261012000500_order_chat.sql` (ação `orders.chat`), `20261012000600_order_quotes.sql` e `20261012000700_order_art.sql`. A página do cliente sempre pede uma senha, gerada com o link e visível e editável no modal de compartilhar (migração `20261012001300_order_portal_password.sql`); respostas prontas e horário de atendimento em `20261012001200_order_chat_extras.sql`; o aviso ao cliente por WhatsApp ou e-mail é feito à mão, pelo menu da conversa, porque o envio automático exige um serviço externo. O cliente envia referências pela página (migração `20261012001100_order_customer_uploads.sql`), no mesmo limite de 5 arquivos, mais links; imagens dentro das bolhas da conversa ficam por fazer. As versões da arte são arquivos da encomenda com `purpose = art` (fora do limite de 5 referências). Alterar o rascunho depois do aceite só gera um aviso para a equipe enviar nova versão; a revisão com motivo para encomendas já confirmadas continua por fazer. Na conversa, o backoffice e a página atualizam por consulta periódica (5 s), sem canal em tempo real; selo de não lidas na lista e filtro "Aguardando resposta" ainda por fazer. As referências usam tabelas próprias (`order_attachments`), no mesmo bucket e no mesmo caminho de envio da biblioteca, sob `orders/`, em vez do âmbito privado de `media_assets`. As demais etapas seguem por fazer. Estende o módulo [Encomendas](encomendas.md) com uma página pública, por link, onde o cliente acompanha o pedido, recebe o orçamento, aprova a arte, envia imagens de referência e **conversa com a equipe** num chat da própria encomenda. Reaproveita o desenho das ligações de [Partilha e descarga de multimédia](../espacos/partilha-multimedia.md). Texto da interface em português do Brasil, no tom da marca.

## Problema

Hoje a encomenda só existe dentro do backoffice. Para um print personalizado, tudo o que importa acontece por mensagem no Instagram ou no WhatsApp: o cliente manda uma imagem de referência, a equipe devolve um valor, o cliente "topa", a arte vai e volta, e depois ele pergunta "e o meu pedido?". Isso gera três perdas: a referência se perde no meio da conversa, a aceitação do orçamento não fica registrada, e a equipe repete a mesma resposta de andamento. Além disso, a conversa fica espalhada entre Instagram, WhatsApp e e-mail, misturada com outros assuntos e outros clientes, sem ligação à encomenda: quem assume o atendimento precisa reler tudo para entender o que foi combinado.

## O que se quer

1. **Um link por encomenda**, sem conta nem senha de usuário, que a equipe copia e manda ao cliente.
2. **Uma página pensada para quem compra**, não para quem produz: mostra só o que o cliente precisa ver e saber, no momento certo.
3. **Orçamento e aprovação de arte pela página**, com registro de quem aceitou e quando.
4. **Imagens de referência na encomenda**, anexadas pela equipe ou enviadas pelo próprio cliente, guardadas na linha a que pertencem.
5. **Um chat por encomenda**: o cliente escreve pela página quando precisa de algo sobre o pedido, a equipe responde pelo backoffice, e tudo fica guardado na encomenda, ao lado do orçamento, da arte e das entregas.

Fora do escopo desta fase: pagamento online, conta de cliente com login, chat geral fora de uma encomenda (dúvidas antes de existir pedido continuam no Instagram e no WhatsApp), notificações por WhatsApp automáticas (a equipe continua enviando o link), assinatura legal do orçamento.

## Princípios

- **Visão do cliente.** A página responde, em ordem: *o que pedi? quanto custa? o que preciso decidir agora? em que ponto está? quando chega? quanto falta pagar?* Nada de etapas internas, tarefas, custos, margem, notas internas, nomes de colegas ou números de estoque.
- **Uma ação por vez.** Quando falta uma decisão do cliente (aceitar o orçamento, aprovar a arte), ela é o destaque da página. Sem decisão pendente, a página só informa.
- **Linguagem de gente.** "Estamos criando a sua arte", não "etapa: criação". Evocar, conectar, convidar; sem "compre", "promoção", "exclusivo".
- **A equipe continua no comando.** A aceitação do cliente é registrada, mas confirmar a encomenda, receber o sinal e iniciar a produção continuam sendo ações da equipe, com as regras de [Encomendas](encomendas.md).
- **Uma conversa só, ligada ao pedido.** O que o cliente e a equipe combinam sobre uma encomenda vive nela: pedido de ajuste, dúvida de prazo, endereço corrigido. O chat não substitui as decisões formais (aceitar o orçamento, aprovar a arte), que continuam com botões e registro próprio; ele as acompanha.
- **Mínimo de dados pessoais.** A página mostra o primeiro nome. Endereço e contato completos não aparecem. Não se guarda o IP de quem visita.

## A página do cliente

Rota pública `/o/<código>`, fora de `/admin`, no mesmo desenho mínimo da página de partilha `/s/<código>`: cabeçalho com a marca, sem menu do sistema, responsiva (a maioria abre pelo celular, vindo de uma conversa).

### Estrutura, de cima para baixo

| Bloco | Conteúdo | Quando aparece |
|---|---|---|
| **Cabeçalho** | "Olá, Maria. Esta é a sua encomenda NNN", número, data do pedido, prazo prometido (ou "a combinar") | Sempre |
| **Precisa de você** | A decisão pendente em destaque: "Confira o orçamento" ou "Confira a arte", com o botão principal | Só com decisão pendente |
| **Andamento** | Linha do tempo em 4 passos que o cliente entende: **Pedido recebido → Criando a arte → Produzindo → A caminho / Pronto para retirar → Entregue** | Depois do orçamento aceito |
| **O que você pediu** | Uma linha por item: miniatura (referência ou arte aprovada), descrição, quantidade, valor, e o passo em que o item está | Sempre |
| **Suas referências** | As imagens enviadas, com "Enviar mais imagens" | Enquanto a encomenda não entrou em produção |
| **Valores** | Total, sinal, já pago, falta pagar, e "como pagar" (instruções que a equipe escreveu: Pix, transferência, etc.) | Depois do orçamento enviado |
| **Entrega** | Retirada (onde e quando) ou envio (data de envio e código de rastreio, quando houver) | Depois de pronto |
| **Conversa** | O chat da encomenda: histórico, caixa de mensagem e envio. Mostra também os marcos do pedido ("Orçamento enviado", "Arte aprovada", "Pedido enviado") como linhas discretas entre as mensagens | Sempre, enquanto a encomenda não terminar há mais de 30 dias |
| **Falar por WhatsApp** | Botão secundário para o WhatsApp da marca (o número já existe nas configurações do site) com a mensagem "Sobre a encomenda NNN", para quem prefere ou tem urgência | Sempre |

O que cada passo do andamento significa para o cliente, a partir das etapas reais da linha:

| Etapa interna (por linha) | O que o cliente lê |
|---|---|
| Briefing | "Recebemos o seu pedido e vamos entender o que você imagina." |
| Criação | "Estamos criando a sua arte." |
| Aprovação | "A arte está pronta para você conferir." (decisão pendente) |
| Produção | "Estamos produzindo." |
| Preparação | "Está quase: estamos embalando." |
| Entrega | "A caminho" ou "Pronto para retirar", conforme a forma de entrega |
| Concluída | "Entregue. Obrigada por levar um pedaço de memória com você." |

Uma encomenda com várias linhas mostra o passo de cada item; o andamento geral é o do item mais atrasado, para não prometer o que ainda não está pronto.

### O que a página nunca mostra

Custos, margem, estimativas, notas internas, tarefas, responsável, motivos de bloqueio internos (aparece apenas "Aguardando alguma informação sua", se o bloqueio for do cliente), histórico completo de alterações, dados de outros clientes, caminhos de armazenamento, links para outros arquivos do sistema.

### Estados da página

Link inexistente, expirado, revogado, encomenda cancelada ("Esta encomenda foi cancelada. Qualquer dúvida, fale com a gente"), normal. A mensagem de erro é a mesma para "link inexistente" e "link errado", para não confirmar que o código existe.

## Conversa da encomenda (chat)

Um chat simples, em tempo quase real, entre o cliente (pela página) e a equipe (pelo backoffice), **uma conversa por encomenda**. Não é um aplicativo de mensagens: é o lugar onde se resolve o que diz respeito àquele pedido.

### Como o cliente usa

- Na página, o bloco **Conversa** mostra as mensagens em ordem, a mais recente embaixo, no formato conhecido de chat: as do cliente à direita, as da equipe à esquerda, cada uma com a hora. Dias diferentes são separados por um rótulo ("Hoje", "Ontem", "12 de outubro").
- A caixa de texto fica fixa no fim do bloco, com **Enviar** (Enter envia, Shift+Enter quebra a linha). Mensagens de até 2.000 caracteres, só texto nesta fase (as imagens de referência continuam no envio próprio; ver «Entrega por etapas»).
- Na primeira mensagem, a página pede **o nome** ("Como podemos te chamar?"), que fica guardado no aparelho e na conversa. Não há cadastro nem senha.
- Aviso honesto de expectativa, escrito pela equipe nas configurações ("Respondemos de segunda a sexta, das 9h às 18h. Para algo urgente, use o WhatsApp"). Fora do horário, a mensagem é enviada do mesmo jeito.
- Estados da mensagem: **enviando**, **enviada**, **vista pela equipe** (quando alguém abriu a conversa depois dela) e **falhou** (com "Tentar de novo"; o texto digitado nunca se perde).
- Novas mensagens da equipe aparecem sem recarregar a página, e o título da aba mostra "(1)" quando há mensagem não lida.
- A conversa começa com uma mensagem da casa, gerada pelo sistema: "Oi, Maria! Aqui você acompanha o seu pedido e fala com a gente."

### Como a equipe usa

- Na ficha da encomenda, o painel **Conversa** (ou aba) mostra o mesmo histórico, com a caixa de resposta. Responder exige a ação `orders.chat`.
- **Não lidas:** a lista de encomendas ganha um selo com o número de mensagens do cliente ainda não vistas, e o filtro "Aguardando resposta" (cliente falou por último). O sino de notificações avisa de cada mensagem nova (`order.customer_message`), agrupando as de uma mesma conversa para não gerar uma notificação por frase.
- Quem responde aparece como **"Memoria Print"** para o cliente; o nome de quem escreveu fica só para a equipe, no histórico interno.
- **Notas internas** (visíveis só para a equipe, em tom amarelo, no meio da conversa): servem para registrar "falei com a gráfica, entrega dia 14" sem sair da tela. Nunca vão para a página do cliente; a caixa de resposta tem o seletor claro **Responder ao cliente / Nota interna**.
- **Respostas prontas**: uma lista curta de textos que a equipe reaproveita ("Recebemos a sua referência", "Seu pedido saiu para entrega"), com os dados da encomenda preenchidos. Só insere o texto na caixa; a pessoa revisa e envia.
- Editar e apagar: a equipe pode **apagar uma mensagem própria** em até 5 minutos (some do cliente, fica registrada para a equipe como "apagada"); depois disso, não. O cliente não edita nem apaga mensagens enviadas. Nenhuma mensagem é realmente eliminada enquanto a encomenda existir.

### Marcos do pedido dentro da conversa

Os eventos importantes entram na conversa como linhas do sistema, para que quem lê o histórico entenda o contexto sem abrir outras telas: orçamento enviado, aceito ou com ajustes pedidos; arte enviada, aprovada ou com ajustes; pedido confirmado; pronto; enviado (com o rastreio); entregue; cancelado. O texto de "Pedir ajustes" do orçamento e da arte entra como **mensagem do cliente** na conversa, no lugar de um campo isolado, e a equipe responde ali mesmo.

### Quando o chat fecha

- **Encomenda cancelada:** a conversa fica visível, sem caixa de envio ("Esta encomenda foi cancelada. Para outro assunto, fale com a gente por WhatsApp").
- **Concluída:** a conversa continua aberta por 30 dias (para dúvidas pós-entrega) e depois vira só leitura. A equipe pode reabrir.
- **Link revogado:** a página, e com ela o chat, deixa de funcionar para o cliente; a equipe continua vendo o histórico.

### Abuso e segurança da conversa

- Texto puro: nunca interpretado como HTML ou Markdown. Links aparecem como texto, sem pré-visualização automática e com `rel="noopener noreferrer"` quando clicáveis.
- Limites por link: no máximo 20 mensagens por hora e 200 por dia, com mensagem clara ("Muitas mensagens em pouco tempo. Tente de novo em alguns minutos"). A equipe pode **silenciar** uma conversa (as mensagens chegam sem notificação) e **bloquear** o link se for abuso.
- Antes da primeira resposta da equipe, o cliente pode enviar até 5 mensagens: evita que alguém com o link vire spam enquanto ninguém olhou.
- O que se guarda: texto, nome informado, hora e o estado de leitura. Não se guarda IP, aparelho nem localização. Quem tem o link escreve como "o cliente"; por isso o nome informado nunca é usado para decidir nada (aceitar, aprovar), que continuam exigindo o botão correspondente.

### Atualização em tempo quase real

- **Página do cliente (sem sessão):** o navegador pergunta por mensagens novas a cada 5 segundos enquanto a aba está aberta e a conversa está em foco, a cada 30 segundos se a aba está em segundo plano, e para quando o link expira. Usa a função pública de leitura, não um canal em tempo real aberto (o público não tem sessão para assinar canais, e as tabelas não têm políticas para `anon`).
- **Backoffice:** atualização imediata pelo canal em tempo real do Supabase (assinatura às mensagens da encomenda aberta, com a leitura protegida pelas mesmas políticas de `orders.view`), com a consulta periódica como reserva se o canal cair.
- As duas pontas buscam "mensagens depois de tal número", nunca a conversa inteira; o histórico antigo carrega por rolagem para cima, 30 por vez.

## Orçamento

Hoje a encomenda em rascunho já guarda linhas, preços, descontos, prazo e sinal. O orçamento passa a ser **o rascunho enviado ao cliente**, sem nova entidade de negócio.

1. A equipe monta o rascunho e usa **"Enviar orçamento"**. O sistema fixa uma **versão do orçamento** (cópia das linhas, valores, sinal, prazo e condições) e mostra o link para copiar.
2. O cliente abre a página e vê o orçamento: itens, valores, sinal, prazo estimado, validade do orçamento e condições de pagamento.
3. O cliente escolhe **"Aceitar orçamento"** ou **"Pedir ajustes"** (o texto vai para a conversa, e ele pode anexar novas imagens de referência).
4. **Aceitar** registra a aceitação da versão: nome digitado, data e hora, versão aceita. A equipe é avisada. A encomenda **não é confirmada sozinha**: a equipe ainda confirma, reserva estoque e combina o sinal.
5. **Pedir ajustes** avisa a equipe e mantém o rascunho. A equipe edita, e "Enviar orçamento" cria a versão seguinte. As versões anteriores ficam no histórico; o cliente só vê a atual.
6. Alterar preço, quantidade ou prazo **depois** de aceito exige uma revisão com motivo ([Encomendas](encomendas.md), «Alterações»), uma nova versão e **nova aceitação**.

Validade do orçamento: a equipe escolhe (padrão 7 dias). Passada a validade, a página diz "Este orçamento venceu" e oferece "Falar com a gente"; a equipe pode reenviar.

Esta fase preenche o item "revisões de preço auditadas" que estava por fazer no módulo. A aceitação não substitui contrato nem tem valor de assinatura; é o registro de que o cliente concordou com aquela versão.

## Aprovação da arte

A etapa "Aprovação" já existe por linha. Falta guardar **as versões da arte** e permitir que o cliente decida.

1. A equipe anexa a arte à linha (versão 1) e usa **"Pedir aprovação"**. O cliente é avisado pela equipe, com o link.
2. A página mostra a arte em tamanho grande, com zoom, e os botões **"Aprovar esta arte"** e **"Pedir ajustes"** (o texto entra na conversa; imagem opcional).
3. **Aprovar** registra a versão exata, a data e o nome. Só então a produção da linha pode seguir; alterar a arte depois da aprovação invalida a aprovação e volta a pedir (regra já definida em Encomendas).
4. **Pedir ajustes** devolve a linha para a criação e avisa a equipe com o comentário.
5. Cada nova versão é um novo arquivo da mesma linha; o cliente vê a mais recente e, se quiser, as anteriores com a data.

A equipe também pode registrar a aprovação por conta do cliente ("aprovou pelo Instagram"), como já é possível hoje; esse caso fica marcado como **registrada pela equipe**, para se distinguir da feita na página.

## Imagens de referência na encomenda

Para prints personalizados, a referência faz parte do pedido. Hoje não há onde guardá-la na encomenda.

### Pela equipe, no backoffice

- Na linha da encomenda, uma área **"Referências"**: uma ou mais imagens (e PDF), com título curto e uma observação opcional ("quero esta paleta de cores").
- Upload por arrastar ou selecionar, vários arquivos de uma vez, no mesmo componente de envio da biblioteca. Miniaturas na linha, com zoom (o componente de miniatura com zoom já existe).
- Cada referência tem origem: **equipe** ou **cliente** (quando veio pela página).
- Referências ficam **privadas da encomenda**: aparecem na biblioteca multimédia só numa seção própria, "Encomendas" (somente leitura), e não nas listagens editoriais, em outras encomendas, em partilhas nem como imagem de produto ([Biblioteca multimédia](../espacos/biblioteca-multimedia.md), âmbito privado de uma origem).
- Remover uma referência exige motivo quando a encomenda já foi confirmada; a versão antiga fica preservada.
- Limites (da biblioteca): imagens JPEG, PNG ou WebP até 50 MiB, PDF até 50 MiB, até 5 arquivos por encomenda; para mais imagens ou arquivos, a equipe adiciona um link (pasta do Drive, WeTransfer…) que reúna todos (até 10 links). Ao cancelar a encomenda, os arquivos são removidos do armazenamento.

### Pelo cliente, na página

- "Enviar imagens de referência": até 5 arquivos por envio, só imagem e PDF, com o limite de tamanho acima e a mesma verificação de conteúdo real (não só a extensão).
- Cada envio exibe "Recebemos! A equipe vai olhar com carinho." e avisa a equipe.
- O cliente só vê e só remove o que ele mesmo enviou, enquanto a equipe não tiver confirmado a encomenda.
- Contra abuso: limite de envios por link por hora, teto de arquivos por encomenda, e arquivos ficam em **análise** (não são mostrados a mais ninguém) até passar pela verificação.

## Dados propostos

Migração futura, por exemplo `…_order_portal.sql`. Escritas só por funções `security definer`; as tabelas novas não têm políticas para `anon`.

| Tabela | Campos principais |
|---|---|
| `order_portal_links` | `id`, `order_id`, `token` (único), `status` (`active`, `revoked`), `expires_at` (nulo = até a encomenda terminar), `show_prices` (padrão sim), `created_by`, `created_at`, `revoked_at`, `last_accessed_at` |
| `order_quotes` | `id`, `order_id`, `version`, `snapshot` (linhas, valores, sinal, prazo, condições), `valid_until`, `sent_by`, `sent_at`, `status` (`sent`, `accepted`, `adjustments_requested`, `superseded`, `expired`) |
| `order_quote_responses` | `quote_id`, `kind` (`accepted`, `adjustments`), `customer_name`, `message`, `created_at`, `source` (`portal` ou `team`) |
| `order_attachments` | `id`, `order_id`, `item_id` , `purpose` (`reference`, `art`), `version_id` → versão do arquivo na biblioteca, `title`, `note`, `source` (`team`, `customer`), `status` (`pending`, `active`, `removed`), `created_at` |
| `order_art_versions` | `item_id`, `number`, `attachment_id`, `state` (`awaiting`, `approved`, `adjustments_requested`, `superseded`), `decided_at`, `decided_by_name`, `source` |
| `order_messages` | `id`, `order_id`, `number` (sequência por encomenda, para buscar "depois de"), `author` (`customer`, `team`, `system`), `kind` (`message`, `internal_note`, `event`), `body` (até 2.000), `customer_name` (quando é do cliente), `author_user_id` (quando é da equipe), `event_type` (para linhas do sistema), `created_at`, `deleted_at`, `deleted_by` |
| `order_message_reads` | `order_id`, `side` (`customer`, `team`), `last_read_number`, `updated_at`: base do "visto" e do contador de não lidas, uma linha por lado |
| `order_chat_settings` | `order_id`, `muted` (equipe), `blocked` (equipe), `closed_at`; os textos de horário e as respostas prontas são configurações globais |
| `order_portal_events` | `link_id`, `type` (`viewed`, `quote_accepted`, `adjustments_requested`, `art_approved`, `reference_uploaded`, `message_sent`), `created_at` |

Funções para o backoffice: `create_order_portal_link`, `revoke_order_portal_link`, `send_order_quote`, `attach_order_reference`, `remove_order_attachment`, `request_art_approval`, `send_team_message` (resposta ou nota interna), `delete_team_message`, `mark_chat_read`, `set_chat_state` (silenciar, bloquear, reabrir). Funções públicas (as únicas concedidas a `anon`): `resolve_order_portal`, `respond_order_quote`, `decide_order_art`, `submit_order_reference`, `send_customer_message`, `list_customer_messages` (só as mensagens do tipo `message` e `event`, nunca `internal_note`) e `mark_customer_read`. Cada uma valida o código, o estado do link e a regra de negócio dentro da própria função, e devolve apenas o que o cliente pode ver.

Códigos de erro: `forbidden`, `link_not_found`, `link_revoked`, `link_expired`, `quote_expired`, `quote_superseded`, `already_answered`, `attachment_invalid`, `too_many_attachments`, `too_many_requests`, `order_cancelled`, `message_invalid`, `chat_closed`, `chat_blocked`, `message_too_old_to_delete`.

## Segurança

- **Código do link:** 32 bytes aleatórios em base64url, como nas ligações de partilha. Não derivado de IDs. A resposta de erro é igual para código desconhecido e para link inválido.
- **Quem tem o link tem acesso.** Por isso a página só mostra o primeiro nome e nunca mostra contatos, endereço completo nem dados internos. O link pode ser revogado a qualquer momento, e um novo código invalida o anterior.
- **Arquivos:** assinados no clique, com validade curta (miniaturas 5 minutos, ampliação 5 minutos), nunca na carga da página; o caminho do armazenamento nunca sai do servidor. Exige o armazenamento no R2 ([Armazenamento](../espacos/armazenamento-r2.md)), como a partilha de multimédia.
- **Envios do cliente:** validação de tipo, tamanho e conteúdo real; limite por link e por hora; análise antes de serem exibidos; nenhum arquivo do cliente vai para a biblioteca editorial.
- **Cabeçalhos:** `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`. Sem *analytics* nem rastreadores de terceiros.
- **Registro:** `order_portal_events` guarda tipo e data; não guarda IP nem dados do aparelho. A equipe vê, por link, a última visita e as respostas do cliente.
- **Conversa:** a função pública de leitura devolve só mensagens do cliente, da equipe (sem o nome de quem escreveu) e marcos do sistema; notas internas e nomes de colegas nunca saem do servidor. Texto puro, sem HTML. Limites por link e por hora, contagem de mensagens antes da primeira resposta e bloqueio manual (ver «Abuso e segurança da conversa»). Eventos `message_sent` guardam só tipo e data, nunca o texto.
- **Aceite e aprovação** gravam a versão exata decidida, para que alterações posteriores não reescrevam o que o cliente viu.

## Interface da equipe (backoffice)

- Na ficha da encomenda, ação **"Compartilhar com o cliente"** no cabeçalho: cria o link, mostra "Copiar link" e "Abrir como o cliente vê" (pré-visualização), e permite revogar ou gerar um novo.
- **"Enviar orçamento"** no rascunho, com a validade, as condições de pagamento e o texto "como pagar". Aviso quando a versão enviada já foi alterada no rascunho ("o cliente ainda vê a versão 2").
- Indicador de **resposta do cliente** na lista e na ficha: "Orçamento aceito", "Pediu ajustes", "Arte aprovada", "Novas referências". Notificações novas em [Notificações](../fundacoes/notifications.md): `order.customer_response`, `order.customer_upload` e `order.customer_message`.
- Painel **"Conversa"** na ficha (resposta, nota interna, respostas prontas, silenciar e bloquear), selo de **não lidas** e filtro "Aguardando resposta" na lista de encomendas, e notificação `order.customer_message` agrupada por conversa.
- Painel **"Referências"** por linha (equipe e cliente, com a origem de cada uma) e painel **"Arte"** com as versões e a decisão de cada uma.
- Selo **"Link ativo"** na lista de encomendas, com tooltip da última visita.

## Permissões

| Ação | Aplicação |
|---|---|
| `orders.share` (nova) | Criar, copiar e revogar o link, enviar orçamento, pedir aprovação da arte; exige `orders.view` e `orders.update` |
| `orders.chat` (nova) | Ver e responder a conversa, escrever notas internas, silenciar e bloquear; exige `orders.view`. Quem só tem `orders.view` vê que há mensagens, mas não o conteúdo |
| `orders.update` (existe) | Anexar e remover referências e versões de arte |
| `orders.view` (existe) | Ver o painel de respostas do cliente |
| `payments.view` (existe) | Sem ela, quem só tem `orders.view` não vê o que já foi pago, também no painel de respostas |

A página pública não usa permissões: depende só do código do link e das regras de cada função. `orders.share` e `orders.chat` não vêm no perfil de quem só consulta.

## Dependências e estado atual

- **Âmbito privado da biblioteca.** Hoje `media_assets.scope` só aceita `editorial`. As referências e as artes dependem de abrir o âmbito privado de uma origem (a encomenda), com leitura condicionada a `orders.view`. É a primeira etapa de [Biblioteca multimédia](../espacos/biblioteca-multimedia.md), item 3 de «Entrega por etapas», e vem antes de tudo o que é arquivo.
- **Tempo real.** O backoffice usa o canal em tempo real do Supabase para a conversa aberta; a página do cliente usa consulta periódica pela função pública (sem canal aberto para anônimos). Confirmar no plano do Supabase o limite de conexões em tempo real e de pedidos por segundo.
- **R2 configurado.** Como a partilha de multimédia, links de cliente e arquivos assinados exigem o armazenamento no R2.
- **Já existe e aproveitamos:** etapas por linha (briefing, criação, aprovação, produção…), entregas e rastreio, conta a receber com sinal e saldo, ações de histórico, componente de miniatura com zoom, padrão de página pública `/s/$token`, WhatsApp da marca nas configurações do site, notificações.
- **Itens que esta proposta fecha** do "por fazer" de [Encomendas](encomendas.md): revisões de preço auditadas, versões de arte e anexos. O chat é novo e não substitui nenhum item existente.

## Entrega por etapas

1. **Referências na encomenda (backoffice).** Âmbito privado da encomenda, painel "Referências" por linha, upload de várias imagens, miniaturas com zoom. Já entrega valor sozinho, sem página pública.
2. **Página de acompanhamento só de leitura.** Link por encomenda, andamento, itens, valores, entrega, botão de WhatsApp, revogação e pré-visualização.
3. **Conversa (chat) só de texto.** Tabelas de mensagens, envio pelo cliente e pela equipe, não lidas, notas internas, marcos do sistema, limites e bloqueio. Depende só do link da etapa 2 e é o que mais reduz o vai e vem pelo Instagram, por isso vem antes do orçamento.
4. **Orçamento com aceitação.** Versões do orçamento, "Enviar orçamento", aceitar ou pedir ajustes (o texto entra na conversa), avisos para a equipe.
5. **Versões da arte e aprovação pelo cliente.**
6. **Envio de referências e imagens pelo cliente** (na página e dentro da conversa), com análise e limites. Fica por último por ser o único ponto em que um desconhecido grava arquivos no sistema.
7. **Melhorias da conversa:** respostas prontas, aviso ao cliente por e-mail ou WhatsApp (com consentimento registrado), horário de atendimento configurável.

## Critérios de aceitação

- Gerar o link de uma encomenda e abri-lo sem sessão: aparece só o primeiro nome do cliente, o andamento e os itens, nunca custo, margem, notas internas, tarefas, responsável ou contatos.
- Revogar o link: o próximo pedido mostra "Este link não está mais disponível"; gerar um novo link invalida o anterior.
- Uma encomenda com dois itens em etapas diferentes mostra o passo de cada item e o andamento geral do mais atrasado.
- Enviar o orçamento versão 2 depois de pedido de ajustes: o cliente vê só a versão 2, a versão 1 fica no histórico da equipe.
- Aceitar o orçamento registra versão, nome, data e hora e avisa a equipe, sem confirmar a encomenda, sem reservar estoque e sem registrar dinheiro recebido.
- Alterar preço ou prazo depois do aceite exige revisão com motivo e nova aceitação.
- Aprovar a arte registra a versão exata; trocar a arte depois invalida a aprovação e a produção dessa linha volta a ficar bloqueada.
- Anexar três referências a uma linha pelo backoffice: aparecem na linha com miniatura e zoom, só para quem pode ver a encomenda; não aparecem na biblioteca editorial nem em outra encomenda.
- Um arquivo enviado pelo cliente fica em análise e só aparece para a equipe depois de verificado; formato, tamanho ou conteúdo inválido é recusado com mensagem clara.
- Passado o prazo do orçamento, a página mostra "Este orçamento venceu" e não permite aceitar.
- Encomenda cancelada mostra o aviso de cancelamento e nenhuma ação.
- O cliente escreve na conversa pela página e a equipe vê a mensagem na ficha em até alguns segundos, com selo de não lida na lista e notificação agrupada; ao responder, a resposta aparece na página do cliente em até 5 segundos, sem recarregar.
- A equipe escreve uma nota interna: ela aparece para a equipe e nunca na página do cliente, nem pela função pública.
- O nome de quem respondeu pela equipe não aparece para o cliente; a resposta aparece como "Memoria Print".
- Ao pedir ajustes do orçamento ou da arte, o texto aparece como mensagem do cliente na conversa; orçamento enviado, arte aprovada e pedido entregue aparecem como marcos do sistema.
- A mensagem tem texto puro: `<b>oi</b>` aparece literalmente; um link não gera pré-visualização.
- Passar do limite de mensagens por hora recusa o envio com mensagem clara e sem perder o texto digitado; um link bloqueado pela equipe deixa de aceitar mensagens.
- Em encomenda cancelada a conversa fica só leitura; em concluída, fica aberta por 30 dias.
- Apagar uma mensagem da equipe em até 5 minutos a remove da página do cliente e a mantém marcada como apagada para a equipe; depois de 5 minutos, a ação é recusada.
- Quem não tem `orders.chat` não vê o conteúdo da conversa nem a caixa de resposta; chamar pela API devolve `forbidden`.
- A página pública não é indexável, não envia *referrer*, não usa cache e não revela caminho de armazenamento.
- Nenhuma tabela nova (incluindo as de mensagens) responde a pedidos `anon`; quem não tem `orders.share` não vê a ação, e chamar pela API devolve `forbidden`.

## Decisões em aberto

| Decisão | Recomendação |
|---|---|
| O cliente precisa de senha ou confirmação extra para abrir o link? | Não, por omissão: o link já é secreto e a página mostra pouco. Oferecer senha opcional por link, igual à partilha, para encomendas sensíveis |
| Mostrar valores na página? | Sim, por omissão; a equipe pode desligar por link (`show_prices`) quando só quer enviar o andamento |
| Aceite com nome digitado, ou só um botão? | Nome digitado: dá um registro melhor e evita cliques acidentais, sem virar assinatura |
| Validade do link | Até a encomenda ser concluída ou cancelada, mais 30 dias para o cliente rever; revogável a qualquer momento |
| O cliente pode cancelar pela página? | Não nesta fase: "Fale com a gente" leva ao WhatsApp, e o cancelamento segue as regras de Encomendas |
| Quem avisa o cliente de que algo mudou? | A equipe, copiando o link, nesta fase. Avisos automáticos por WhatsApp ou e-mail ficam para depois, com consentimento registrado |
| Chat dentro da página, ou só o botão de WhatsApp? | Chat por encomenda, com o WhatsApp como alternativa: a conversa fica ligada ao pedido e ao histórico, e o botão atende quem prefere ou tem urgência |
| Como o cliente sabe que a equipe respondeu? | Nesta fase, voltando à página (e a equipe avisa pelo canal habitual quando for importante). Aviso automático por e-mail ou WhatsApp, com consentimento registrado, na etapa 7. Notificações push do navegador não, por exigirem permissão e atrapalharem em celulares |
| Nome mostrado para o cliente | «Memoria Print», sem o nome de quem escreveu, para não expor a equipe e para o atendimento não depender de uma pessoa; trocar para o primeiro nome se a marca preferir um tom mais pessoal |
| Imagens dentro do chat | Sim, na etapa 6, pelo mesmo caminho do envio de referências (análise antes de aparecer); a etapa 3 é só texto |
| Notificar a equipe a cada mensagem? | Agrupar por conversa (uma notificação por conversa com novidade) e permitir silenciar; evita barulho quando o cliente escreve em várias mensagens curtas |
| Quanto tempo guardar as conversas | Enquanto a encomenda existir, com a mesma regra de retenção dos dados do cliente; sem eliminar mensagens soltas, só marcar como apagadas |
| Cliente pode encerrar ou apagar a própria conversa | Não: é registro do pedido; o pedido de remoção de dados segue a política de privacidade, não um botão na página |
| Análise de arquivos do cliente | Verificação automática de formato e conteúdo; se o serviço de verificação estiver indisponível, o arquivo fica pendente em vez de aparecer |
| Imagens de referência de cliente em material de divulgação | Nunca automaticamente; exige autorização registrada, como já definido na biblioteca |
