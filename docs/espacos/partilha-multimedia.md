# Módulo — Partilha e descarga de multimédia

> Estende a [Biblioteca multimédia](biblioteca-multimedia.md) com ligações de partilha, pastas virtuais e descarga em lote. As etapas 1 a 3 estão **implementadas** (ver «Estado da implementação» no fim); a migração `20261005001700_media_sharing.sql` ainda não foi aplicada e nada foi testado contra o Supabase nem o R2 reais.

## Objetivo

Hoje a biblioteca é só interna: quem não tem conta não vê nada. Os três casos reais a resolver:

1. **Enviar um ficheiro ou uma pasta** a um cliente ou a uma gráfica, sem lhes criar conta, com controlo sobre quem acede e durante quanto tempo.
2. **Juntar ficheiros de pastas diferentes** numa «pasta de impressão» sem desorganizar a biblioteca: os ficheiros continuam onde estão, a pasta nova é só uma vista.
3. **Descarregar vários ficheiros ou uma pasta inteira** de uma só vez, no backoffice e (para quem recebe a ligação) fora dele.

## Conceitos

| Conceito | Significado |
|---|---|
| **Ligação de partilha** (`media_shares`) | Endereço secreto `/s/<código>` que dá acesso, sem conta, a um destino: um ficheiro, uma pasta ou uma pasta virtual. Tem validade, palavra-passe opcional, limites e pode ser revogada. |
| **Pasta virtual** (`media_virtual_folders`) | Lista de referências a ficheiros que estão noutras pastas. Não move nem copia nada: um ficheiro pode estar na sua pasta real e em várias pastas virtuais. Pode ser temporária. |
| **Descarga em lote** | Vários ficheiros (seleção, pasta, pasta virtual) num único `.zip`. |

**Partilhar não é publicar.** Na [Biblioteca multimédia](biblioteca-multimedia.md), «publicação» é a disponibilização pública de um derivado editorial aprovado (`media.publish`, etapa 5). Uma ligação de partilha é privada, com código secreto, temporária, auditada e serve o **ficheiro original**. Não altera o site nem o catálogo. As duas coisas ficam separadas, com permissões diferentes.

## O que já existe e aproveitamos

| Existe | Como ajuda |
|---|---|
| Pastas reais até 3 níveis (`media_folders`, `media_assets.folder_id`) | Destino «pasta» da partilha; estrutura do `.zip` |
| PDF até 50 MiB e `original_name` por versão | O caso de uso principal (PDF para impressão) e o nome certo no ficheiro descarregado |
| `ServerStorage.signUrls(paths, seconds, downloadName)` | Já produz ligações temporárias com nome de descarga |
| Armazenamento atrás de uma interface (`src/lib/shared/storage/`) | A ligação de partilha é do **nosso** endereço, não do fornecedor: mudar de Supabase para outro não parte links já enviados |
| Utilizações e RLS por permissão | Modelo a seguir para `media.share` |

## O que muda de fundamental: acesso sem sessão

Todo o código atual corre com a sessão da pessoa autenticada e a chave pública do Supabase (`src/lib/shared/supabase/server.ts`); as políticas do bucket só deixam ler a utilizadores autenticados. Quem recebe uma ligação não tem sessão, por isso **é preciso um caminho de acesso novo**:

- **Com o armazenamento no Cloudflare R2 (recomendado, ver [Armazenamento — migração para Cloudflare R2](armazenamento-r2.md)):** o servidor assina os ficheiros com as credenciais do R2, que não dependem de quem pede. **Não é preciso a chave de serviço do Supabase.** O acesso público à base de dados faz-se por funções SQL `security definer` concedidas a `anon`, que recebem o código da ligação (e a *grant*, se houver palavra-passe), validam tudo dentro da função e devolvem **apenas** as chaves e metadados autorizados; o servidor assina essas chaves no R2. Menos privilégio do que uma chave de serviço, que acede a tudo.
- **Se o armazenamento ficar no Supabase:** o Storage não consegue validar código, palavra-passe nem validade, por isso seria necessário guardar a chave de serviço (`SUPABASE_SERVICE_ROLE_KEY`) como segredo apenas do servidor, num único módulo (`src/lib/share/*.server.ts`), com uma implementação `mediaServiceStorage()` da interface `ServerStorage`. Alternativa pior e descartada: políticas de armazenamento para `anon`; ficaria aberto ou sem controlo.
- Em qualquer caso, cada função começa por validar a ligação; nada recebe IDs de ficheiros vindos do cliente sem os confrontar com o destino da partilha, e as tabelas novas **não têm políticas para `anon`**: só as funções de leitura pública listadas abaixo são concedidas a `anon`, cada uma sem devolver mais do que a ligação autoriza.

O tema do segredo novo fica reduzido às credenciais do R2 (que a migração de armazenamento já traz); ver «Decisões em aberto».

## Ligação de partilha

### Destinos

| Destino | Conteúdo servido | Notas |
|---|---|---|
| Ficheiro | Uma versão de um ficheiro | Por omissão **fixa a versão** do momento da partilha (quem imprime não vê o ficheiro mudar). Opção «acompanhar a versão atual». |
| Pasta | Ficheiros da pasta e, opcionalmente, subpastas | **Dinâmica**: reflete o conteúdo em cada acesso. |
| Pasta virtual | Os ficheiros que tem | Dinâmica sobre a lista; a forma de fixar um conjunto é criar uma pasta virtual própria. |

Só entram ficheiros `editoriais` e com estado `ativo`. Arquivados ficam de fora (arquivar é retirar de circulação) e o administrador vê «1 ficheiro arquivado não incluído». Anexos privados (etapa 3: OS, comprovativos) **não são partilháveis** nesta fase; quando existirem, partilhar exigirá permissão sobre a origem e confirmação explícita.

### Opções

| Opção | Regra |
|---|---|
| **Validade** | 1 hora, 1 dia, 7 dias (por omissão), 30 dias, data personalizada ou sem expiração (aviso explícito). A validade é verificada **em cada pedido**, nunca depende de uma tarefa agendada. Pode ser prolongada ou encurtada; revogar é imediato. |
| **Palavra-passe** | Opcional. Guardada só como *hash* (`crypt`/bcrypt do `pgcrypto`, verificado dentro da base de dados; evita limites de CPU e de iterações do runtime Cloudflare). Mínimo de 8 caracteres, botão «Gerar». Não se mostra nem se recupera; só se substitui. |
| **Limite de descargas** | Opcional (por exemplo, 5). Conta por ficheiro descarregado ou `.zip` pedido; ao esgotar, a página diz que o limite foi atingido. |
| **Ver / descarregar** | «Só ver» mostra pré-visualização sem botão de descarga. Aviso honesto: ver implica receber o ficheiro no browser, por isso **não impede cópia**; serve para reduzir descargas acidentais. |
| **Mensagem** | Texto curto mostrado a quem recebe («Ficheiros para impressão — Feira de Natal»). |
| **Etiqueta interna** | Nome só para o backoffice («Gráfica Norte, pedido 14»). |

### Segurança

- **Código:** 32 bytes aleatórios (256 bits), codificados em base64url. Impossível de adivinhar; não é derivado de IDs. Guardado em coluna com acesso restrito por RLS a `media.share`, para permitir **copiar de novo** a ligação mais tarde (alternativa: guardar só o *hash* e mostrar a ligação uma única vez; ver decisões).
- **Palavra-passe:** depois de validada, cria-se uma *grant* de curta duração (cookie `HttpOnly`, `SameSite=Lax`, ligado a esta ligação, 30 minutos, guardada como *hash* em `media_share_grants`). Mudar a palavra-passe ou revogar invalida as grants.
- **Tentativas:** 5 palavras-passe erradas bloqueiam a ligação 15 minutos (`failed_attempts`, `locked_until`), com mensagem clara. A resposta de erro é igual para «código desconhecido» e «palavra-passe errada» antes da autenticação, para não confirmar a existência.
- **Ligações assinadas curtas:** cada ficheiro é assinado **no clique** (60 s para descarga, 300 s para pré-visualização), nunca na carga da página, para que a revogação tenha efeito quase imediato. Cópias já descarregadas não se recuperam (igual ao resto da biblioteca).
- **Cabeçalhos** da página pública e das respostas: `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`. Sem *analytics* nem menus do backoffice.
- **Nomes de ficheiro:** descarga com `original_name` normalizado (sem caracteres perigosos, máximo 200); nunca o caminho de armazenamento (que continua opaco).
- **Exposição por movimento:** como pastas e pastas virtuais são dinâmicas, **mover um ficheiro para uma pasta com ligação ativa torna-o visível a quem tem a ligação**. A pasta mostra um selo «Partilhada» e mover/adicionar a ela pede confirmação («Esta pasta tem uma ligação ativa; o ficheiro ficará acessível a quem a tiver»). O mesmo se aplica a criar subpastas numa pasta partilhada com subpastas.
- **Eliminar:** eliminar um ficheiro ou pasta partilhados revoga ou esvazia as ligações (estado `target_deleted`); a ligação mostra «Este conteúdo já não está disponível». A partilha **não bloqueia** eliminar nem arquivar, ao contrário das utilizações em produtos.

### Auditoria

`media_share_events` regista: criada, vista, palavra-passe falhada, ficheiro descarregado, `.zip` descarregado, revogada, prolongada. Cada evento tem data, tipo e, quando aplicável, o ficheiro; **não se guarda o endereço IP** por omissão (dado pessoal, sem necessidade clara; decisão em aberto). O backoffice mostra por ligação: último acesso, visualizações e descargas.

### Backoffice

- Ação **«Partilhar»** na ficha do ficheiro, no menu da pasta e na pasta virtual. Abre o diálogo com destino (resumo), validade, palavra-passe, limite, ver/descarregar e mensagem. Ao criar, mostra a ligação com «Copiar» e, se houver palavra-passe, uma nota para a enviar **por outro canal**.
- Lista **`/admin/media/shares`** («Ligações partilhadas»): destino, estado (ativa, expira em…, expirada, revogada, protegida), último acesso, descargas, ações copiar / prolongar / revogar. Filtros e paginação no servidor, como as outras listas.
- Selo «Partilhada» em ficheiros, pastas e pastas virtuais com ligação ativa, com tooltip a indicar quando termina.
- Título da secção: «Partilha». Todo o texto em português do Brasil, tom da marca (sem «exclusivo»).

### Página pública `/s/$token`

Fora de `/admin`, sem autenticação, com o cabeçalho mínimo da marca. Estados: ligação inexistente, expirada, revogada, bloqueada, palavra-passe necessária, esgotada, vazia, normal. A vista normal mostra a mensagem, a lista/grelha de ficheiros (miniatura, nome, tipo, tamanho, data), a navegação por subpastas (quando incluídas), «Descarregar» por ficheiro e «Descarregar tudo (.zip)». PDF abre numa pré-visualização. Responsiva e acessível (teclado, foco, contraste).

## Pastas virtuais

Para o caso «tenho tudo organizado, mas hoje preciso de imprimir ficheiros de pastas diferentes».

- **Criar:** a partir da seleção («Adicionar a pasta virtual…» junto de «Mover para…»), escolhendo uma existente ou criando «Nova pasta virtual».
- **Modo de recolha:** como a seleção é feita ao navegar por pastas diferentes, escolhe-se uma pasta virtual **ativa** e cada cartão ganha um botão «+». Uma barra fixa mostra «A preparar: Impressão feira (7)» com «Concluir» e «Partilhar». Evita ter de selecionar tudo numa só página.
- **Vista, não cópia:** remover um ficheiro da pasta virtual só remove a referência; apagar a pasta virtual nunca apaga ficheiros. Um ficheiro eliminado ou arquivado desaparece das pastas virtuais (aviso na lista).
- **Temporária:** opção «Apagar a pasta depois de…» (7, 30, 90 dias; por omissão 30), ou «Manter». Só apaga a lista; os ficheiros ficam. Aviso antes de expirar e botão «Tornar permanente». Tal como nas partilhas, a visibilidade respeita a data em cada pedido; a limpeza física é apenas arrumação.
- **Ordem e nota por ficheiro:** ordem manual (arrastar, como na galeria do produto) e nota opcional por item («2 cópias, A3, papel 300 g»), que a gráfica vê na página pública. Útil, mas pode ficar para depois da primeira versão.
- **Permissões:** criar e editar exige `media.update`; partilhar exige `media.share`. Visíveis a quem tem `media.view`.

## Descarga em lote

### No backoffice

| Origem | Ação |
|---|---|
| 1 ficheiro | Descarga direta do original (existe) |
| Seleção (2 ou mais) | «Descarregar» na barra da seleção → `.zip` |
| Pasta | Menu da pasta → «Descarregar pasta (.zip)», com subpastas e estrutura preservada |
| Pasta virtual | «Descarregar tudo (.zip)», estrutura plana |

Antes de começar mostra «12 ficheiros · 84 MB». Exige `media.view`, a mesma permissão que já permite descarregar um original. Com progresso por ficheiro, cancelamento e erro parcial claro («2 ficheiros falharam; repetir só esses»).

### Como gerar o `.zip` (decisão técnica)

O alojamento por omissão é Cloudflare Workers (`@lovable.dev/vite-tanstack-config` com `nitro`): pouca memória por pedido, limite de CPU e de pedidos a subserviços. Construir o `.zip` inteiro no servidor é arriscado.

| Opção | Prós | Contras |
|---|---|---|
| **A. No browser** (ZIP em *streaming*, ex. `fflate`, a partir de ligações assinadas) | Sem custo nem limites de servidor; mesma interface do armazenamento | Memória do browser; PDF de 50 MiB × muitos pode ser pesado; precisa de teto |
| **B. Servidor em *streaming*** (ZIP sem compressão, lido do armazenamento e escrito na resposta) | Funciona para o público sem lógica no cliente; um único pedido | Limite de pedidos a subserviços por invocação (a confirmar no plano usado); exige `ServerStorage.stream()` em vez de `download()` que devolve `Blob` |
| **C. Trabalho em segundo plano** gera o `.zip` num objeto temporário e devolve ligação | Robusto para volumes grandes | Mais infraestrutura (fila, limpeza) |

**Recomendação:** começar por **A**, com tetos (por exemplo 100 ficheiros e 500 MB por `.zip`, acima disso «divida em partes»), usando a File System Access API quando existir para não reter tudo em memória. Avançar para **B** se o público precisar de `.zip` grandes; **C** só se aparecer necessidade real. PDF e imagens já estão comprimidos: o `.zip` usa modo «guardar», sem compressão.

### Regras do `.zip`

- Nome do ficheiro: `<etiqueta>-AAAA-MM-DD.zip`.
- Nome de cada entrada: `original_name` (ou título + extensão); duplicados ganham sufixo ` (2)`; normalização Unicode, remoção de `/ \ : * ? " < > |` e de `..`, máximo 200 caracteres, para impedir *zip-slip* e nomes inválidos no Windows.
- Pastas reais preservam a hierarquia relativa à pasta descarregada; seleção e pasta virtual ficam planas.
- A versão descarregada é a atual (ou a fixada, nas partilhas de ficheiro).

## Modelo de dados proposto

Migração futura, por exemplo `…_media_sharing.sql`. Chaves reais, sem `entity_id` genérico (regra da biblioteca). Escritas só por funções `security definer` com `has_action`, como nas pastas.

| Tabela | Campos principais |
|---|---|
| `media_virtual_folders` | `id`, `name` (1–60), `note`, `expires_at` (nulo = permanente), `created_by`, `created_at` |
| `media_virtual_folder_items` | `virtual_folder_id` → pasta (cascade), `asset_id` → ficheiro (cascade), `position`, `note`, `added_by`, `added_at`; chave `(virtual_folder_id, asset_id)` |
| `media_shares` | `id`, `token` (único), `label`, `message`, destino por FK real: `asset_id` + `pinned_version_id`, ou `folder_id` + `include_subfolders`, ou `virtual_folder_id` (exatamente um, por `check`), `allow_download`, `expires_at`, `password_hash`, `max_downloads`, `download_count`, `failed_attempts`, `locked_until`, `status` (`active`, `revoked`, `target_deleted`), `created_by`, `created_at`, `revoked_at`, `last_accessed_at` |
| `media_share_grants` | `share_id`, `token_hash`, `expires_at` (sessão depois de validada a palavra-passe) |
| `media_share_events` | `share_id`, `type`, `asset_id` opcional, `created_at` |

- **RLS:** `media_virtual_folders` e itens: leitura com `media.view`. `media_shares` e eventos: leitura com `media.share` (coluna `token` e `password_hash` nunca expostos em vistas para outros papéis). **Nenhuma política para `anon`.** Sem políticas de escrita: tudo por funções.
- **Funções** (códigos de erro mapeados para português, como nas pastas): `create_virtual_folder`, `rename_virtual_folder`, `delete_virtual_folder`, `add_to_virtual_folder`, `remove_from_virtual_folder`, `create_media_share`, `update_media_share`, `revoke_media_share`, e as de leitura pública `resolve_media_share` / `verify_share_password` / `record_share_event`. Com o R2 estas são as **únicas** funções concedidas a `anon`: validam o código, a validade, o estado, o bloqueio e a grant dentro da própria função, e devolvem só o que a ligação autoriza. Se o armazenamento ficar no Supabase, em vez disso `revoke` de `public, anon, authenticated` e chamada só pela chave de serviço.
- Códigos de erro: `forbidden`, `share_not_found`, `share_expired`, `share_revoked`, `share_locked`, `share_limit_reached`, `password_required`, `password_wrong`, `target_deleted`, `too_many_assets`, `virtual_folder_duplicate`.
- Uma pasta virtual referencia ficheiros, não versões: serve sempre a versão atual do ficheiro.

## Permissões propostas

Acrescentam-se ao catálogo (`src/lib/shared/auth/actions.ts` e tabela `actions`):

| Ação | Aplicação |
|---|---|
| `media.share` | Criar, prolongar e revogar ligações e ver o registo de acessos; exige `media.view` |
| `media.update` (já existe) | Criar e editar pastas virtuais |
| `media.view` (já existe) | Ver pastas virtuais e descarregar em lote |

`media.share` fica fora do perfil por omissão de quem só consulta; atribui-se explicitamente porque expõe ficheiros fora da empresa. Por omissão cada pessoa vê as suas ligações e quem tem `media.share` vê todas (a confirmar).

## Entrega por etapas

1. **Descarga em lote no backoffice** (seleção e pasta, `.zip` no browser). Sem migração nova, entrega valor logo.
2. **Pastas virtuais** (migração, seleção a partir da biblioteca, modo de recolha, temporárias).
3. **Ligações de partilha** (depois da [migração para o R2](armazenamento-r2.md)): funções `anon` de leitura pública, `/s/$token`, validade, revogação, palavra-passe, limite de descargas, selos e lista «Ligações partilhadas», eventos.
4. **Melhorias**: `.zip` no servidor para o público (opção B), notas por item, limpeza agendada, estatísticas.

## Critérios de aceitação

- Criar uma ligação a um PDF com validade de 1 hora; abrir sem sessão e descarregar; depois de expirar, a página diz «Esta ligação expirou» e nenhuma ligação assinada anterior é emitida.
- Revogar uma ligação: o próximo pedido falha; uma ligação assinada já emitida deixa de funcionar em, no máximo, 5 minutos.
- Ligação com palavra-passe: sem ela não se vê nem a lista; 5 erros bloqueiam 15 minutos; mudar a palavra-passe fecha as sessões abertas.
- Partilhar uma pasta com subpastas: o conteúdo reflete o estado atual; mover um ficheiro para lá pede confirmação e, depois, aparece na ligação.
- Selecionar ficheiros de 3 pastas, adicioná-los a uma pasta virtual e partilhar: as pastas originais ficam intactas; remover da pasta virtual não toca nos ficheiros; apagar a pasta virtual não apaga ficheiros.
- Pasta virtual temporária deixa de ser visível ao fim do prazo mesmo sem tarefa de limpeza.
- Descarregar uma seleção de 5 ficheiros e uma pasta com subpastas: `.zip` com os nomes originais, estrutura correta, sem nomes duplicados ou inválidos.
- Um ficheiro arquivado, eliminado ou privado nunca aparece numa ligação.
- Quem não tem `media.share` não vê a ação nem a lista; tentar pela API devolve `forbidden`.
- A página pública não é indexável, não envia *referrer*, não usa cache e não revela o caminho de armazenamento nem ligações a outros ficheiros do servidor.
- Nenhuma tabela nova responde a pedidos `anon`.

## Decisões em aberto

| Decisão | Recomendação |
|---|---|
| Chave de serviço do Supabase para o acesso público | Evitar: migrar primeiro para o R2 e usar funções `anon` que validam o código; só se o armazenamento ficar no Supabase aceitar a chave, num módulo isolado |
| Guardar o código para poder copiar a ligação de novo, ou só o *hash* | Guardar o código com RLS estrita (ver de novo é muito usado); a alternativa é mais rígida mas obriga a recriar a ligação |
| Registar o IP nos eventos | Não, por omissão; se for exigido, guardar *hash* com *sal* diário |
| Permitir «sem expiração» | Sim, com aviso, e destaque na lista de ligações sem validade |
| Nome da funcionalidade | «Pasta virtual» no ecrã; alternativas: «Seleção», «Lote de impressão» |
| Limites do `.zip` (ficheiros e MB) | 100 ficheiros e 500 MB na opção A; rever com uso real |
| Limite de pedidos a subserviços do alojamento | Confirmar no plano usado antes de escolher a opção B |
| Quem vê todas as ligações | Quem tem `media.share` vê todas; sem a ação, nenhuma |

## Estado da implementação

Etapas 1 a 3 feitas; da etapa 4 só falta o que está indicado em «Ainda não». Migração: `supabase/migrations/20261005001700_media_sharing.sql`.

| Feito | Onde |
|---|---|
| **Descarga em lote** de uma seleção (até 100 ficheiros e 500 MB), de uma pasta com subpastas (estrutura preservada) e de uma pasta virtual; um ficheiro sai tal como está, vários saem num `.zip` montado no browser (sem compressão), com nomes seguros e sem duplicados | `src/lib/shared/media/download.functions.ts`, `zip-download.ts`, `zip-names.ts`, `src/hooks/shared/media/use-batch-download.ts`; botão «Descarregar» na seleção e «Descarregar pasta (.zip)» no menu de cada pasta |
| **Pastas virtuais**: criar, editar, eliminar, adicionar e retirar ficheiros, duração (sempre, 7, 30 ou 90 dias; só a lista desaparece), «Adicionar a pasta virtual…» na seleção, **modo de recolha** com botão «+» nos ficheiros e barra fixa, página de lista e de detalhe | `/admin/media/virtual`, `/admin/media/virtual/$folderId`, `src/components/shared/media/{virtual-folder-dialog,add-to-virtual-folder-dialog,collect-bar}.tsx` |
| **Ligações de partilha** para ficheiro, pasta (com ou sem subpastas) e pasta virtual: validade (1 h a «sem data de fim»), palavra-passe (bcrypt na base de dados, 5 erros bloqueiam 15 min), limite de descargas, «só ver», mensagem, revogar, editar e prolongar; lista «Ligações partilhadas» com estado, descargas, visitas e último acesso | `/admin/media/shares`, `src/components/shared/media/share-dialog.tsx`, `src/lib/shared/media/sharing.functions.ts` |
| **Página pública** `/s/<código>`: pede palavra-passe quando é preciso, lista ficheiros e subpastas, pré-visualiza, descarrega um ficheiro ou tudo em `.zip`; não indexável, sem *cache*, sem *referrer* | `src/routes/s.$token.tsx`, `src/lib/shared/media/public-share.functions.ts` |
| **Exposição por movimento**: selo «Partilhada» em ficheiros, pastas e pastas virtuais; mover (diálogo ou arrastar), carregar, criar subpasta ou adicionar a uma pasta partilhada pede confirmação ou avisa | `src/hooks/shared/media/use-share-targets.ts`, `use-media-drag-move.ts`, `move-media-dialog.tsx` |
| Permissão nova `media.share` (exige `media.view`); sem políticas para `anon` nas tabelas; só 4 funções públicas concedidas a `anon` | migração, `src/lib/shared/auth/actions.ts` |

### Diferenças em relação à especificação

- O **código** da ligação fica guardado tal como está (copiar de novo é possível); só quem tem `media.share` o lê e a palavra-passe e os contadores de bloqueio nunca saem da base de dados (permissões por coluna).
- Não se regista o IP nem outros dados do visitante; os eventos guardam só o tipo, a data e, quando aplicável, o ficheiro.
- Os links dos ficheiros da página pública duram 5 minutos (miniaturas), 60 segundos (descarga de um ficheiro) e 15 minutos (`.zip`); a página renova as miniaturas a cada 4 minutos.
- A `.zip` do público também é montada no browser (opção A) e conta como uma descarga. Pastas grandes têm de ser descarregadas por partes.
- Eliminar o conteúdo partilhado marca a ligação como «Conteúdo removido» (estado `target_deleted`) e não a apaga, para manter o histórico.
- Sem o R2 configurado, **criar e abrir ligações está desativado** (o diálogo avisa). A descarga em lote e as pastas virtuais funcionam com qualquer armazenamento.

### Ainda não

Nota e ordem manual por ficheiro nas pastas virtuais; limpeza agendada de ligações, sessões e pastas virtuais expiradas (já invisíveis; as pastas virtuais expiradas são apagadas quando se cria uma nova); `.zip` no servidor para o público; estatísticas além das visitas e descargas.

## Validação

Feito: o SQL da migração foi executado num Postgres em memória (PGlite) com 62 verificações (criar e validar, palavra-passe, bloqueio, validade, limite de descargas, versão fixada ou a mais recente, pastas e subpastas, arquivar, eliminar o destino, e o que `anon` e `authenticated` conseguem ler); a assinatura dos endereços do R2 e os nomes do `.zip` foram verificados com testes unitários; `tsc`, `eslint` e `vite build` passam.

Por fazer, antes de usar em produção: aplicar a migração; configurar o R2 e o CORS ([armazenamento](armazenamento-r2.md)); testar no browser o envio, a pré-visualização, a descarga e o `.zip`; confirmar que as políticas reais do Supabase (`has_action`, papéis `anon` e `authenticated`) se comportam como no ensaio; e que `anon` não consegue ler nenhuma das tabelas nem chamar as funções internas.
