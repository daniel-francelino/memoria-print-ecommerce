# Módulo — Biblioteca multimédia

> Especificação proposta; as etapas 1 e 2 estão implementadas (ver «Estado da implementação»). Módulo transversal de [Módulos de gestão](../modulos/README.md): centraliza ficheiros e disponibiliza um seletor reutilizável dentro das restantes páginas.

## Objetivo e âmbito

Carregar, organizar, encontrar e reutilizar imagens, vídeos e documentos sem repetir uploads em cada módulo. Um produto pode ter uma galeria, uma coleção uma capa e uma OS referências privadas, usando a mesma infraestrutura com acesso adequado a cada contexto.

Inclui biblioteca autónoma, upload, pré-visualização, pesquisa, etiquetas, seleção contextual, associações, versões e indicação de utilização. Edição avançada de imagem/vídeo, geração de imagens, importação automática de URLs, sincronização com serviços externos e publicação no site ficam fora desta fase. A partilha por ligação com validade e palavra-passe, as pastas virtuais e a descarga em lote estão propostas em [Partilha e descarga de multimédia](partilha-multimedia.md).

## Ficheiro, versão e utilização

| Conceito | Significado |
|---|---|
| Ficheiro (`media_asset`) | Registo lógico, com título, etiquetas, âmbito de acesso e versões |
| Versão | Conteúdo binário imutável, formato, tamanho, dimensões/duração e localização de armazenamento |
| Utilização | Associação de uma versão concreta a produto, coleção, OS, pagamento, despesa ou feira |
| Derivado | Miniatura, imagem otimizada ou cartaz de vídeo gerado a partir da versão |

Um ficheiro editorial pode ser usado por vários produtos e coleções sem duplicar o binário. Cada utilização guarda a sua função (principal, galeria, capa, referência, comprovativo), ordem, texto alternativo e legenda. Alterar o texto alternativo de um produto não altera o de outro que use a mesma imagem.

Anexos privados pertencem a um contexto: por exemplo, uma OS ou um pagamento. Não reutilizar uma fotografia de cliente noutra OS por aparecer na pesquisa. Partilha entre contextos privados distintos fica fora do MVP; o comprovativo de uma despesa rateada continua na despesa original, consultado através dela.

## Âmbito de acesso e publicação

- **Editorial:** material da marca destinado a produtos, coleções e comunicação. Disponível para reutilização por pessoas autorizadas; permanece privado no armazenamento até publicação explícita.
- **Privado de uma origem:** briefing, arte em aprovação, comprovativo ou documento de evento. Leitura depende da permissão sobre essa origem, além do estado do ficheiro.
- **Publicação:** disponibilização explícita de um derivado editorial aprovado através de um destino público integrado. É independente de carregar, selecionar ou ativar um produto.

Nenhum upload fica público por omissão. Não permitir mudar um anexo privado para editorial através de um campo de visibilidade. Eventual utilização de trabalho de cliente na comunicação exige um processo separado, autorização registada e cópia editorial revista; esse processo fica para uma fase posterior.

Originais e derivados privados usam armazenamento protegido e acesso temporário autorizado. Miniaturas, pesquisa, contagens, nomes de ficheiros e lista «Utilizado em» obedecem às mesmas regras; não revelar comprovativos de pagamentos a quem tem apenas `orders.view`.

O catálogo público lê a vitrine publicada. Associar imagens no backoffice só altera o site depois de publicar. Ao publicar, criar apenas derivados editoriais próprios para o destino público; nunca expor o original privado. Retirar uma publicação deve invalidar a distribuição controlada, mas não pode garantir eliminação de cópias já descarregadas.

## Integrações nas páginas

| Página / módulo | Utilização | Regras |
|---|---|---|
| [Produtos](../modulos/produtos.md) | Imagem principal, galeria e vídeos opcionais | Editorial; principal obrigatoriamente imagem; galeria ordenável |
| [Variações](../modulos/variacoes.md) | Imagem específica, por exemplo cor da t-shirt | Uma imagem opcional; na ausência, usar a principal do produto |
| [Coleções](../modulos/colecoes.md) | Capa | Uma imagem editorial com texto alternativo |
| [Encomendas](../modulos/encomendas.md) | Briefing, referências, versões de arte e aprovação | Privado da OS; aprovação fixa a versão exata |
| [Pagamentos](../modulos/pagamentos.md) | Comprovativos | Privado do pagamento; anexar não confirma recebimento |
| [Custos](../modulos/custos.md) | Fatura/recibo de fornecedor e comprovativos | Privado da despesa; um documento pode suportar vários rateios |
| [Feiras](../modulos/feiras.md) | Regulamento, planta, condições e fotografias internas | Privado da edição; despesas continuam com anexos na origem financeira |
| [Stock](../modulos/stock.md), [Vendas](../modulos/vendas.md) e [Clientes](../modulos/clientes.md) | Imagem do artigo ou ligação à origem | Reutilizar a associação existente; não copiar anexos privados para estas fichas |
| [Calendário](../modulos/calendario.md) e [Relatórios](../modulos/relatorios.md) | Navegação para os ficheiros da origem | Sem biblioteca paralela nem upload próprio nesta fase |

Uma OS pode mostrar imagens editoriais do artigo e referências privadas do cliente em áreas identificadas. Remover a imagem do produto não elimina referências privadas da OS. Se um documento comercial precisar de preservar uma imagem histórica, criar uma utilização fixada à versão; não depender da imagem principal atual do catálogo.

## Seletor partilhado

Todas as páginas usam o mesmo componente de seleção, configurado por contexto, tipos aceites, quantidade máxima, seleção única/múltipla e função da associação. O servidor valida essas regras; não confia na configuração enviada pelo browser.

1. Na ficha do produto, escolher «Adicionar imagens».
2. Abrir painel com «Biblioteca» e «Carregar ficheiros», mostrando apenas ficheiros editoriais acessíveis e compatíveis.
3. Pesquisar, filtrar e selecionar existentes ou carregar novos, sem sair da ficha nem perder alterações por guardar.
4. Confirmar a seleção, definir principal, ordem e texto alternativo.
5. Guardar o produto para confirmar as associações; voltar à ficha na mesma posição.

Exemplo: carregar três fotografias de um print, escolher uma como principal e ordenar as restantes. A mesma fotografia editorial pode depois ser selecionada como capa de coleção sem novo upload. Retirá-la da galeria do produto mantém a capa da coleção.

Nos contextos privados, o seletor mostra apenas anexos dessa origem e novos uploads destinados a ela. Não oferece a biblioteca global de comprovativos. Em formulário ainda sem registo, usar sessão temporária de upload, limitada ao autor e finalidade; a gravação converte-a numa associação autorizada.

Cancelar a seleção não associa ficheiros. Upload concluído e associação guardada são estados diferentes: um editorial carregado explicitamente na biblioteca pode permanecer sem utilização; um upload temporário abandonado é limpo após o prazo definido abaixo. Mostrar progresso por ficheiro, falhas e possibilidade de repetir só os falhados. Não prometer sucesso do formulário enquanto houver upload obrigatório incompleto.

## Biblioteca autónoma e ficha do ficheiro

Rotas propostas: `/admin/media` e `/admin/media/$assetId`; entrada «Biblioteca multimédia» no menu.

- Grelha/lista com miniatura, título, tipo, tamanho, estado e data; pesquisa por título/nome/etiqueta; filtros por tipo, âmbito autorizado, utilização e estado. Paginação e filtros no servidor.
- Ficha com pré-visualização, metadados, versões, etiquetas, autor e utilizações acessíveis. Ficheiros sem pré-visualização têm ícone e ação de descarregar autorizada.
- Pesquisa e seleção mantêm-se ao alternar páginas; alterações em lote apenas para ficheiros elegíveis, com indicação dos que falharam.
- Não reproduzir áudio/vídeo automaticamente. Controlo por teclado e alternativa textual; reordenação por botões além de arrastar.

**Pastas (implementadas em `20261005001500_media_folders.sql`):** as imagens podem ser organizadas em pastas com até 3 níveis; uma pasta é só uma etiqueta de navegação, por isso mover uma imagem não muda a sua identidade, URLs nem utilizações. O nome é único dentro da mesma pasta (sem distinguir maiúsculas), uma pasta só se elimina vazia (as imagens nunca se apagam com ela), criar e renomear exigem `media.update`, eliminar exige `media.delete`, e mover imagens (até 200 de cada vez) exige `media.update`. A pesquisa procura em toda a biblioteca; as imagens carregadas com uma pasta aberta ficam nessa pasta, e cada upload cria sempre um ficheiro novo, também quando o conteúdo já existe. Não há mover pastas; a partilha de pastas por ligação está proposta em [Partilha e descarga de multimédia](partilha-multimedia.md). Título e etiquetas continuam a servir para pesquisar. «Utilizado em» não revela nomes nem contagens de origens sem acesso. Uma eliminação bloqueada por referências não visíveis mostra apenas «O ficheiro tem utilizações que impedem a eliminação».

## Formatos e limites propostos

Valores iniciais de produto, a configurar centralmente e validar no cliente e servidor:

| Tipo | Formatos aceites | Limite por ficheiro | Tratamento |
|---|---|---|---|
| Imagem | JPEG, PNG, WebP | 50 MiB e 40 milhões de píxeis | Miniatura e derivado para apresentação; preservar proporção/transparência |
| Vídeo | MP4 com H.264/AAC | 100 MiB e 2 minutos | Pré-visualização e cartaz; rejeitar codecs incompatíveis nesta fase |
| Documento | PDF | 50 MiB (PDF prontos para impressão) | Sem miniatura; pré-visualização na ficha e descarga; validado pelo cabeçalho `%PDF-` e pelo `%%EOF`; nunca usado como imagem; nunca publicação automática |

Áudio isolado, SVG, HTML, executáveis, ZIP, ficheiros de design editáveis e formatos não listados não são aceites nesta fase. Os ficheiros já existentes no repositório não são alterados por esta regra de novos uploads.

Máximo de 10 ficheiros por operação de upload. Produto: até 10 imagens e 2 vídeos; coleção: 1 imagem; variação: 1 imagem; anexos privados: até 30 versões associadas por origem nesta fase. Permitir vários lotes dentro desses limites. Versões substituídas contam para armazenamento e para o limite privado; não as apagar para contornar a preservação de histórico.

Antes de ativar uploads em produção, configurar também quota total e limite por utilizador/período segundo a capacidade de armazenamento. Ao atingir a quota, preservar os ficheiros existentes e rejeitar novos uploads com mensagem clara; não eliminar automaticamente dados em uso.

## Upload e processamento

Estados: a carregar → em validação/processamento → disponível; ou falhou/rejeitado. Arquivado e eliminação pendente pertencem ao ciclo de gestão. Só versões disponíveis podem ser confirmadas em associações.

- Criar sessão autorizada, reservar quota e atribuir caminho opaco no servidor; não usar o nome original como caminho confiável.
- Verificar tamanho, conteúdo real, formato/codec e limites de descodificação, não apenas extensão ou MIME declarado. Fazer verificação de conteúdo malicioso antes de disponibilizar documentos; indisponibilidade desse processamento mantém-os pendentes.
- Guardar checksum e metadados técnicos; gerar derivados sem alterar o original. Remover metadados de localização e outros dados privados dos derivados destinados a apresentação/publicação.
- Tentativas repetidas usam a mesma chave de idempotência: não criar vários assets nem associações para o mesmo comando.
- Sugerir reutilização por checksum apenas dentro do mesmo âmbito autorizado. Não revelar que existe uma imagem idêntica numa OS de outro contexto.
- Upload para armazenamento e gravação na base de dados não formam uma transação única: usar sessões, confirmação e limpeza compensatória para ficheiros órfãos.

Sessões temporárias expiram após 24 horas sem confirmação. A limpeza remove apenas objetos temporários sem associações, sem publicação e sem processamento ativo, revalidando o estado no momento da remoção. Não apagar editoriais guardados explicitamente na biblioteca só por estarem sem utilização.

## Versões, remoção e eliminação

«Substituir» cria nova versão; nunca sobrescreve o objeto de armazenamento. A utilização atual só muda mediante confirmação e permissão sobre a origem. Outras utilizações mantêm a versão anterior; atualização em lote exige autorização em cada origem. Aprovações de arte continuam ligadas à versão aprovada e uma nova versão exige nova aprovação na OS.

Metadados editoriais globais (título/etiquetas) são editáveis com `media.update`. Texto alternativo, principal e ordem são da utilização, geridos com a permissão do produto/coleção/variação. Texto alternativo é exigido nas imagens de conteúdo destinadas a publicação; vídeos públicos precisam de alternativa acessível adequada antes de publicar.

Para ficheiros privados, qualquer alteração de metadados, versão, estado ou associação exige também escrita na origem e cumprimento das suas regras de histórico. `media.update` ou `media.delete` isoladas não permitem modificar anexos de pagamentos ou OS.

- **Remover da ficha:** remove apenas a associação, respeitando as regras da origem. Comprovativos confirmados e arte aprovada conservam a referência histórica; correções acrescentam versão/substituição auditada, sem apagar evidência.
- **Arquivar ficheiro:** retira-o de novas seleções, mantendo utilizações e acesso existentes. Não retira publicações automaticamente.
- **Eliminar definitivamente:** exige ausência de utilizações, referências históricas e publicações, e que não haja retenção aplicável. A verificação abrange todas as versões, incluindo origens arquivadas.

Ao eliminar, bloquear novas associações, marcar eliminação pendente e executar remoção de originais/derivados com repetição segura. Confirmar eliminação só após o armazenamento responder; manter estado de falha recuperável se necessário. Corridas entre associação e eliminação devem ser resolvidas no servidor. Retenção e pedidos sobre dados pessoais seguem o procedimento da origem, sem definir aqui prazos legais.

## Modelo de dados proposto

| Entidade | Responsabilidade |
|---|---|
| `media_assets` | Título, âmbito, contexto privado opcional, estado, etiquetas, autor e datas |
| `media_versions` | Asset, número de versão, bucket/chave únicos, checksum, MIME, tamanho, dimensões/duração e estado |
| `media_derivatives` | Versão de origem, finalidade, formato e localização |
| `media_upload_sessions` | Autor, finalidade, contexto, quota reservada, expiração e estado |
| Associações tipadas | Origem concreta, versão, função, ordem, texto alternativo e legenda |
| `media_publications` | Versão/derivado editorial, destino, estado e auditoria, quando a publicação existir |

Reutilizar `product_images` e `order_attachments` como associações a `media_versions`; acrescentar associações equivalentes de coleção, variação, pagamento, despesa e feira. Preferir chaves estrangeiras reais por origem, evitando um `entity_id` arbitrário sem integridade ou validação de autorização. Uma vista unificada pode alimentar «Utilizado em».

Garantir uma só principal por produto, uma capa por coleção e unicidade da associação versão/função na origem, exceto quando o domínio justificar repetição. Guardar ordem de forma transacional. URLs assinadas são temporárias: não as guardar como identidade do ficheiro nem em documentos persistentes.

## Permissões propostas

Estas ações ainda precisam de catálogo, tipos, dependências e políticas; não são permissões já implementadas.

| Ação | Aplicação e dependência |
|---|---|
| `media.view` | Abrir biblioteca e selecionar editoriais; privados continuam dependentes da leitura da origem |
| `media.upload` | Carregar; exige `media.view` e, em contexto, permissão de escrita na origem |
| `media.update` | Editar metadados globais e criar versões; exige `media.view`; nova versão exige também `media.upload` |
| `media.delete` | Arquivar/eliminar elegíveis; exige `media.view` e autorização da origem para privados |
| `media.publish` | Publicar/retirar derivados editoriais quando existir integração; exige `media.view` e escrita no destino |

Consultar uma imagem ou anexo já associado dentro de uma ficha exige leitura da origem, não acesso à biblioteca global. Selecionar outro editorial exige `media.view` e escrita na origem. Upload novo exige `media.upload` e escrita na origem; ter acesso à biblioteca nunca permite editar um produto ou uma OS.

Mapeamento de escrita: `products.create/update`, `collections.create/update`, `variants.create/update`, `orders.create/update`, `fairs.create/update`, `payments.register` para anexar ao lançamento em curso e `expenses.create/update` para despesas elegíveis. Depois de confirmação, comprovativos só aceitam adição/correção auditada na origem, mantendo anteriores; isso não altera valores financeiros. Consultar privados exige respetivamente `orders.view`, `fairs.view`, `payments.view` ou `expenses.view`.

Validar permissões tanto nas funções de servidor como nas políticas de metadados/armazenamento. Retirada de acesso impede novas consultas e emissão de ligações. Ligações privadas já emitidas expiram em prazo curto proposto de até 5 minutos; se for exigida revogação imediata, servir através de uma rota que revalida acesso em cada pedido. Não guardar ficheiros privados em caches públicos.

## Assets existentes e entrega por etapas

O logotipo existente não é regenerado nem substituído. Imagens atuais do site e referências CDN continuam válidas; esta documentação não migra ou publica assets. Uma importação futura deve inventariar origens, validar ficheiros e criar associações explicitamente, sem reescrever todos os caminhos de uma vez.

1. Infraestrutura privada, permissões, uploads de imagens/PDF, processamento e seletor partilhado.
2. Biblioteca editorial, galeria de produto, capa de coleção e imagem de variação.
3. Contextos privados de OS, comprovativos e feiras, com versões e histórico.
4. Vídeo e derivados; só ativar formatos quando validação/processamento estiverem disponíveis.
5. Publicação de derivados editoriais quando existir integração do catálogo público.

## Critérios de aceitação

- Adicionar três imagens ao produto, escolher principal e reordenar com rato ou teclado.
- Reutilizar uma imagem como capa sem novo upload; removê-la do produto mantém a coleção.
- Mostrar imagem específica da variação e usar a principal do produto quando não existe uma específica.
- Abrir seletor, carregar e cancelar sem criar associação nem perder dados do formulário.
- Rejeitar formato/tamanho inválido, MIME falsificado e imagem acima do limite de píxeis; falhas não disponibilizam ficheiros incompletos.
- Repetir upload/confirmação sem duplicar versão ou associação e limpar apenas temporários abandonados elegíveis.
- Não revelar anexos de OS/comprovativos sem leitura da origem, mesmo por ID, miniatura, pesquisa, checksum ou URL solicitada diretamente.
- Nova versão de arte não altera aprovação anterior; substituição no produto não muda outras utilizações.
- Bloquear eliminação de ficheiro usado, incluindo histórico/arquivados, também perante associação simultânea.
- Ativar produto ou carregar imagem não publica ficheiros; anexos privados não podem tornar-se editoriais por mudança de visibilidade.
- Biblioteca e uploads funcionam com permissões próprias sem conceder edição de módulos de origem.

## Estado da implementação

Etapas 1 e 2 (infraestrutura privada, uploads de imagem, biblioteca editorial, galeria de produto, capa de coleção e imagem de variação), em `supabase/migrations/20261005000500_media.sql`. Rotas `/admin/media` e `/admin/media/$assetId`; entrada «Biblioteca multimédia» no menu «Catálogo».

**Armazenamento:** os ficheiros ficam no **Supabase Storage**, no bucket privado `media` (criado pela migração, só JPEG/PNG/WebP e PDF, 50 MiB por ficheiro). A base de dados guarda apenas o registo lógico (`media_assets`), o binário imutável (`media_versions`, com chave opaca, checksum, tipo, tamanho e dimensões) e as utilizações. Nenhum ficheiro vai para a base de dados e nenhuma URL fica guardada.

| Feito | Ainda não |
|---|---|
| Upload em 4 passos: o servidor valida e reserva quota (10 GB, contando originais e cópias reduzidas; 200 uploads por pessoa e dia) e assina caminhos opacos; o browser envia o original e duas cópias redimensionadas (miniatura e apresentação, sem metadados EXIF); o servidor **descarrega e verifica o conteúdo real** (JPEG/PNG/WebP pelos bytes, tamanho, 40 milhões de píxeis) e calcula o checksum; só então entra na biblioteca | Vídeo e PDF (etapa 4) |
| Confirmação **idempotente**; **ficheiro repetido não é recusado nem ignorado**: entra como ficheiro novo e, se o nome já existir, ganha um número à maneira do Windows («foto», «foto (1)», «foto (2)»; sem distinguir maiúsculas), indicado no resultado do upload; o checksum fica guardado mas deixou de ser único; sessões que expiram ao fim de 24 h e botão «Limpar uploads abandonados» (`media.delete`) | Substituir um ficheiro por **nova versão** (a estrutura de versões existe; a interface cria sempre a versão 1) |
| Biblioteca com grelha, pesquisa por título/etiqueta, filtros (ativos, arquivados, sem utilização) e paginação no servidor; ficha com pré-visualização, título, etiquetas, «Utilizado em» (respeita o acesso), descarregar original, arquivar/reativar e eliminar | Contextos privados de OS, comprovativos e feiras (etapa 3) |
| Eliminação em 3 passos (bloqueia novas utilizações, remove os objetos, apaga os registos); recusada se houver utilizações | Publicação de derivados no site (etapa 5) e URLs revogáveis |
| **Seletor partilhado** (biblioteca + carregar, sem sair da página; cancelar não associa nada) | Pastas virtuais e alterações em lote |
| **Produto:** galeria até 10 imagens, uma principal, ordem por botões, texto alternativo, guardada numa transação; miniatura da principal nas listas | Vídeos do produto |
| **Coleção:** capa; **variação:** imagem própria, com a principal do produto como alternativa; miniaturas nas listas | Quota por pessoa em bytes e limites configuráveis centralmente (hoje são constantes em `src/lib/shared/media/limits.ts`) |
| Permissões `media.view/upload/update/delete`; escrever numa origem exige também a permissão dessa origem (por exemplo `products.update`) | Ação `media.publish` |

Notas:
- As ligações de apresentação são assinadas com validade de **1 hora** (material editorial); os anexos privados, quando existirem, usarão até 5 minutos.
- Quem só tem `products.view`, `collections.view` ou `variants.view` vê as imagens associadas, mesmo sem `media.view`; escolher novas imagens exige `media.view`.
- A verificação do conteúdo foi testada com ficheiros reais (JPEG, JPEG progressivo, PNG, WebP com e sem perdas e com transparência) e a lógica SQL num Postgres local; o **armazenamento real do Supabase não foi testado**: antes de usar em produção, carregar uma imagem, confirmar que aparece e que um utilizador sem permissões não a consegue ler.

### Armazenamento e PDF (implementado)

> O código já suporta o Cloudflare R2 (variável `STORAGE_PROVIDER=r2`), por causa do limite do plano gratuito do Supabase; falta configurar e migrar os ficheiros. Ver [Armazenamento — migração para Cloudflare R2](armazenamento-r2.md). A partilha por ligação, as pastas virtuais e a descarga em lote estão em [Partilha e descarga de multimédia](partilha-multimedia.md). A interface abaixo e as chaves de ficheiro mantêm-se.

- **Camada de armazenamento** (`src/lib/shared/storage/`): tudo o que lê, escreve ou remove ficheiros passa por `ServerStorage` / `BrowserStorage` (`types.ts`). Só `supabase-storage.ts` conhece o Supabase Storage, e `index.ts` é o único sítio que escolhe o fornecedor (`mediaServerStorage`, `mediaBrowserStorage`). Para mudar de fornecedor, implementa-se essa interface e troca-se o retorno nesse ficheiro; as funcionalidades não mudam. As políticas do bucket (SQL) continuam nas migrações e têm de ser reproduzidas no novo fornecedor.
- **PDF:** aceites na biblioteca (`application/pdf`, até 50 MiB). Migração `20261005001600_media_documents.sql`: aceita o tipo, torna largura e altura opcionais só para documentos, não guarda chaves de miniatura e impede, por *trigger*, que um documento seja imagem de produto, capa ou variação. O seletor de imagens mostra só imagens.

### Ordenação, armazenamento e repetidos (`20261005001900_media_library_upgrades.sql`)

- **Ordenar:** a biblioteca ordena por mais recentes (padrão), mais antigos, nome (A–Z e Z–A) e tamanho (maior e menor). A ordenação é feita no servidor, por isso vale para todas as páginas, e o tamanho do ficheiro fica no registo (`media_assets.size_bytes`, mantido pelo sistema). A caixa «selecionar página» fica ao lado do caminho da pasta, sem texto.
- **Armazenamento:** a barra no topo da biblioteca mostra quanto está usado do limite de **10 GB** (originais e cópias reduzidas, mais uploads por confirmar), com aviso a partir de 80 % e alerta a partir de 95 %. O limite é verificado no servidor antes de cada upload e a recusa indica quanto resta. Os ficheiros carregados antes desta migração têm as cópias reduzidas por medir (contam só o original), por isso o valor pode ficar ligeiramente abaixo do real; o painel do R2 continua a ser a medida definitiva do bucket.
- **Repetidos:** ver acima; o ficheiro repetido ocupa espaço e conta para o limite.
- **Contagem (`20261005002000_media_storage_accounting.sql`):** o valor mostrado soma só os ficheiros que estão na biblioteca (originais e cópias), sem os que estão a ser eliminados. O espaço reservado por uploads em curso (24 h) é um valor à parte, que só conta para decidir se um novo upload cabe. «Verificar com o bucket» (`media.delete`) lista os objetos do bucket e compara com a biblioteca: total real, objetos que a biblioteca não conhece, ficheiros registados sem objeto e cópias em falta. É só leitura.
