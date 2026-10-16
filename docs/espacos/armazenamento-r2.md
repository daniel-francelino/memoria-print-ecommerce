# Armazenamento — migração para Cloudflare R2

> O código está **implementado** (ver «Estado da implementação» no fim); falta criar o bucket, configurar o CORS, copiar os ficheiros existentes e testar contra o R2 real. Hoje os ficheiros da [Biblioteca multimédia](biblioteca-multimedia.md) vivem no Supabase Storage (bucket privado `media`). Este documento descreve como passar para o Cloudflare R2 mantendo a base de dados, a interface e as chaves de ficheiro como estão. Valores de preços e limites da Cloudflare e do Supabase mudam: confirmar nas páginas oficiais antes de decidir.

## Porquê

O plano gratuito do Supabase tem pouco espaço de armazenamento (a ordem de 1 GB) e a biblioteca vai guardar originais, PDF prontos para impressão (até 50 MiB) e duas cópias reduzidas de cada imagem. O R2 tem um plano gratuito maior (a ordem de 10 GB e milhões de operações por mês) e **não cobra tráfego de saída**, o que importa quando uma gráfica descarrega os mesmos PDF várias vezes (ver [Partilha e descarga](partilha-multimedia.md)). A base de dados e a autenticação continuam no Supabase: muda só onde ficam os binários.

## O que a camada atual já resolve

Todo o código passa pela interface em `src/lib/shared/storage/types.ts`; só `supabase-storage.ts` conhece o Supabase, e `index.ts` é o único sítio que escolhe o fornecedor. As **chaves de ficheiro são opacas e geradas pelo servidor** (`editorial/<uuid>`, `-thumb`, `-display`) e ficam guardadas em `media_versions`. Consequências:

- A base de dados **não muda** na mudança de fornecedor: as mesmas chaves valem no R2.
- Ficheiros existentes migram **copiando objetos com a mesma chave**, sem reescrever linhas.
- Nenhuma ligação assinada fica guardada (regra da biblioteca), por isso nada fica a apontar para o Supabase.
- As páginas e componentes não conhecem o fornecedor.

## O que muda

### 1. A segurança passa para o código

No Supabase, as políticas de `storage.objects` (ver `20261005000500_media.sql`) deixavam o próprio armazenamento recusar quem não tinha permissão, porque o servidor assinava com a **sessão da pessoa**. No R2 não existem políticas por utilizador: o servidor assina com **credenciais da aplicação**, que podem tudo no bucket. A autorização passa a ser só do servidor.

Regra a cumprir em todos os pontos: **só se assinam chaves lidas da base de dados com a sessão da pessoa** (por isso já filtradas pelas políticas das tabelas) e **nunca chaves enviadas pelo browser**. Hoje isto já se verifica nas chamadas de `signUrls` em `media.functions.ts` e `links.functions.ts`, que partem de linhas obtidas via `caller.supabase`. Deve ficar como critério de revisão e de teste (ver «Critérios de aceitação»). A mesma regra vale para `createUploadTarget` (só depois da sessão de upload criada, que verifica `media.upload`) e para `remove`.

### 2. Credenciais e configuração

Segredos **só do servidor** (nunca com prefixo `VITE_`, que iria para o browser):

| Variável | Conteúdo |
|---|---|
| `STORAGE_PROVIDER` | `supabase` (por omissão) ou `r2`; permite migrar e voltar atrás |
| `R2_ACCOUNT_ID` | Identificador da conta Cloudflare |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | Token da API S3 do R2, restrito a **este bucket** e a «Object Read & Write» |
| `R2_BUCKET` | Nome do bucket (por exemplo `memoria-media`) |

Endereço S3: `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com/<bucket>/<chave>`. Confirmar como a plataforma de alojamento (Lovable / Cloudflare) guarda segredos de servidor.

### 3. Como o servidor fala com o R2

**Recomendado: API S3 por HTTP com `aws4fetch`** (assina pedidos com SigV4; pequena, corre em Workers e em Node). Uma implementação `src/lib/shared/storage/r2-storage.ts` cumpre `ServerStorage` e `BrowserStorage`.

Alternativa: *binding* do Worker (`env.MEDIA`). É mais direta no servidor, mas não existe no desenvolvimento local do Vite, depende de poder editar a configuração do Worker no alojamento (o projeto está ligado ao Lovable) e continuaria a precisar da API S3 para os URLs assinados do browser. Descartada para já.

Mapeamento da interface:

| Interface | Supabase hoje | R2 |
|---|---|---|
| `createUploadTarget(path)` | `createSignedUploadUrl` → `{path, token}` | URL **pré-assinado `PUT`** (SigV4, ~10 min, com `Content-Type` assinado). O URL vai em `token`, que a interface já declara opaco; `path` mantém-se |
| `BrowserStorage.upload(target, body, contentType)` | `uploadToSignedUrl` | `fetch(token, { method: "PUT", body, headers: { "Content-Type": contentType } })`; `ok` se responder 2xx |
| `signUrls(paths, seconds, downloadName)` | `createSignedUrls` (um pedido de rede) | URLs pré-assinados `GET`, calculados **localmente** (sem rede, mais rápido); `downloadName` vai em `response-content-disposition` |
| `download(path)` | `download` → `Blob` | `GET` autenticado → `Blob` |
| `remove(paths)` | `remove` (lote) | `DELETE` por objeto, em paralelo (poucas chaves por vez); o R2 também tem `DeleteObjects` |

### 4. Limites que o bucket deixa de aplicar

O bucket do Supabase impunha tamanho e tipos MIME (`file_size_limit`, `allowed_mime_types`). O R2 **não tem isso**, e um `PUT` pré-assinado não limita o tamanho. Compensação, toda no servidor:

- `confirmUpload` já descarrega e valida o conteúdo, mas deve **medir antes de descarregar**: acrescentar `stat(path)` à interface (`HEAD`: tamanho e tipo) e recusar sem ler se o tamanho for diferente do declarado. Isto protege a memória do Worker, sobretudo para PDF de 50 MiB.
- Para PDF, ler só o início e o fim por **pedido com `Range`** (a validação usa `%PDF-` e `%%EOF`) em vez do ficheiro todo; interface: `read(path, { range })`.
- Miniatura e cópia de apresentação: hoje só o original é validado. Medir também estes dois objetos (teto de, por exemplo, 2 MiB cada) e apagar a sessão se passarem.
- Objetos carregados e nunca confirmados continuam a ser limpos pelo mecanismo de sessões expiradas (24 h) e pelo botão «Limpar uploads abandonados». Opcional: regra de ciclo de vida do R2 para abortar *multipart* incompletos.
- Quota (10 GB): `media_storage_used()` soma os originais, as cópias reduzidas (medidas no upload desde a migração `20261005001900`) e as sessões pendentes. Ficheiros anteriores a essa migração contam só o original.

### 5. CORS do bucket

O browser envia diretamente ao R2, por isso o bucket precisa de uma regra CORS:

- `AllowedOrigins`: domínio de produção, domínio de pré-visualização e `http://localhost:*` (desenvolvimento).
- `AllowedMethods`: `PUT` (upload) e `GET`/`HEAD` (necessário se a descarga em `.zip` for gerada no browser, opção A do documento de partilha).
- `AllowedHeaders`: `Content-Type`.
- `ExposeHeaders`: `ETag`, `Content-Length`.

Pré-visualização de PDF em `iframe` e miniaturas em `<img>` não precisam de CORS.

No painel do Cloudflare: R2 → o bucket → Settings → CORS Policy → Add/Edit. Exemplo (trocar os endereços pelos que usa; a porta do `localhost` tem de ser exatamente a do servidor de desenvolvimento):

```json
[
  {
    "AllowedOrigins": ["http://localhost:8080", "https://o-seu-dominio.pt"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag", "Content-Length"],
    "MaxAgeSeconds": 3600
  }
]
```

Sem esta regra, o browser bloqueia o envio com «CORS error» antes de o pedido chegar ao R2, e o upload falha com «Não foi possível enviar o ficheiro».

### 6. Bucket privado, sempre

Não ativar o acesso público do bucket (`r2.dev`) nem associar domínio público: os ficheiros editoriais são privados até serem **publicados** (etapa 5 da biblioteca). Quando a publicação existir, usar um **segundo bucket público** só para derivados aprovados, num domínio próprio com *cache* da Cloudflare; nunca o bucket dos originais.

Nota de desempenho: URLs pré-assinados mudam a cada pedido, por isso o browser não os reutiliza em *cache*. Opcional: arredondar a data de expiração a blocos fixos (por exemplo à hora) para o mesmo URL se repetir durante esse tempo.

### 7. Impacto no documento de partilha

O R2 simplifica a [partilha por ligação](partilha-multimedia.md): como o servidor assina com as credenciais do R2, **deixa de ser preciso a chave de serviço do Supabase para assinar ficheiros** a quem não tem sessão. O acesso público à base de dados faz-se com funções SQL (`security definer`) que recebem o código da ligação e devolvem apenas as chaves autorizadas; o servidor assina essas chaves no R2. Menos privilégio do que uma chave de serviço (ver esse documento).

## Passos da migração

1. **Cloudflare:** criar o bucket (privado), o token S3 restrito a esse bucket, e configurar o CORS. Pode ser necessário registar um método de pagamento mesmo para usar o plano gratuito (confirmar).
2. **Código:** implementar `r2-storage.ts` (`ServerStorage` e `BrowserStorage`), `stat` e `read` com *range*, e escolher o fornecedor por `STORAGE_PROVIDER` em `index.ts`. Instalar `aws4fetch`. Publicar com `STORAGE_PROVIDER=supabase`: nada muda para ninguém.
3. **Cópia dos ficheiros existentes** (mesma chave): `rclone` entre o endpoint S3 do Supabase Storage (gerar chaves S3 no painel) e o R2, ou a ferramenta de migração da Cloudflare (Super Slurper) com o Supabase como origem S3-compatível. Alternativa: um *script* que lê as chaves de `media_versions` (`storage_key`, `thumb_key`, `display_key`), descarrega e envia. Verificar contagem e tamanhos por chave, e o *checksum* SHA-256 dos originais (existe em `media_versions.checksum`).
4. **Ensaio:** com o fornecedor `r2` num ambiente de teste, carregar uma imagem e um PDF, ver miniaturas, abrir a ficha, descarregar, apagar, e confirmar que uma pessoa sem permissões não consegue ver nem pedir um ficheiro.
5. **Troca:** `STORAGE_PROVIDER=r2` em produção. Uploads novos já vão para o R2. Manter os ficheiros do Supabase **intactos** durante um período de segurança (por exemplo 30 dias) para poder voltar atrás.
6. **Limpeza (migração nova, mais tarde):** apagar as políticas `media upload`, `media read` e `media delete` de `storage.objects` e o bucket `media`, para que utilizadores autenticados deixem de ter acesso direto ao Supabase Storage. Só depois de confirmar a cópia e de passar o período de segurança. Ajustar o comentário da migração `20261005000500_media.sql` apenas se for útil; não editar migrações já aplicadas.
7. **Documentar:** atualizar «Armazenamento» em [biblioteca-multimedia.md](biblioteca-multimedia.md) e a [revisão da documentação](../auditorias/revisao-documentacao.md) quando a troca estiver feita.

Voltar atrás antes do passo 6 é trocar `STORAGE_PROVIDER` de volta para `supabase`; ficheiros novos carregados apenas no R2 teriam de ser copiados de volta.

## Critérios de aceitação

- Carregar JPEG, PNG, WebP e PDF; miniaturas e pré-visualização aparecem; a ficha descarrega o original com o nome certo.
- Um ficheiro acima do tamanho declarado, ou com conteúdo falso, é recusado **sem ser descarregado por inteiro** e o objeto é apagado.
- Quem não tem `media.view` (nem `products.view`, `collections.view`, `variants.view`) não obtém URLs; pedir uma chave arbitrária por ID não devolve nada.
- Um URL expirado deixa de funcionar; o pré-assinado de upload não serve para ler nem apagar.
- `STORAGE_PROVIDER=supabase` e `r2` funcionam sem alterar páginas ou base de dados.
- Todos os ficheiros existentes têm contagem, tamanho e *checksum* iguais no R2 antes da troca.
- Depois da limpeza, um utilizador autenticado não consegue ler `storage.objects` no Supabase.
- Nenhum segredo do R2 aparece no código do browser nem em respostas do servidor.

## Decisões em aberto

| Decisão | Recomendação |
|---|---|
| API S3 com `aws4fetch` ou *binding* do Worker | API S3, por funcionar em desenvolvimento, produção e fora da Cloudflare |
| Período de coexistência dos dois fornecedores | 30 dias com `STORAGE_PROVIDER` e ficheiros antigos intactos |
| Um bucket ou dois (originais e públicos) | Um bucket privado agora; um segundo, público, só quando houver publicação |
| Tetos das cópias reduzidas | 2 MiB cada, a rever com o tamanho real |
| Ferramenta de cópia | `rclone` ou Super Slurper; script próprio só se nenhuma servir |
| Contar as cópias reduzidas na quota | Sim, aproximadamente, para o limite do R2 refletir a realidade |

## Validação necessária

Nada foi executado: nem a implementação, nem credenciais, nem o CORS, nem a cópia. Antes de produção, testar com um bucket de ensaio: o `PUT` pré-assinado a partir do browser, a assinatura `GET` com `response-content-disposition`, o `HEAD` e o `Range`, e a recusa por permissões descrita acima.

## Estado da implementação

| Feito | Onde |
|---|---|
| Fornecedor R2 por API S3 com `aws4fetch`: URLs pré-assinados de envio (`PUT`) e de leitura (`GET`, com nome de descarga), `HEAD`, leitura de um intervalo, descarga e remoção | `src/lib/shared/storage/r2-storage.ts` |
| Escolha do fornecedor no servidor (`STORAGE_PROVIDER=r2` ou, por omissão, Supabase); `mediaPublicStorage()` para quem não tem sessão (só com R2) | `src/lib/shared/storage/server.ts` |
| No browser, um envio com endereço pré-assinado vai direto ao R2; os restantes continuam no Supabase | `src/lib/shared/storage/index.ts` |
| Interface com `stat` e `readRange`; o Supabase usa `info()` | `src/lib/shared/storage/types.ts`, `supabase-storage.ts` |
| `confirmUpload` mede antes de ler, recusa tamanhos diferentes do declarado, tipo guardado diferente do declarado e cópias reduzidas acima de 2 MiB ou que não sejam imagens | `src/lib/shared/media/media.functions.ts` |

Variáveis (só no servidor): `STORAGE_PROVIDER=r2`, `R2_ENDPOINT` (ou `R2_ACCOUNT_ID`), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`; ver `.env.example`. `R2_ENDPOINT` serve para buckets numa jurisdição (por exemplo `https://<conta>.eu.r2.cloudflarestorage.com`).

### Diferenças em relação à proposta

- Um `PUT` pré-assinado **não fixa o tipo nem o tamanho**. Por isso o servidor confere depois do envio, no `confirmUpload`, o tamanho e o tipo com que o objeto ficou guardado.
- O `confirmUpload` continua a **ler o ficheiro todo**, porque o *checksum* SHA-256 precisa de todos os bytes; a leitura por intervalo (`readRange`) existe mas não evita isto. Com PDF de 50 MiB, confirmar a memória do Worker no alojamento real.
- Com o fornecedor R2, as políticas de `storage.objects` do Supabase deixam de contar; a limpeza final (passo 6 da migração) continua por fazer.

### Ainda por fazer (fora do código)

Criar o bucket privado e o token S3, configurar o CORS, copiar os ficheiros existentes com as mesmas chaves, ensaiar com `STORAGE_PROVIDER=r2` e só então trocar em produção.


## Espaço público do site

O CMS publica as cópias para a web das imagens que o site usa ([Espaços e gestão do site](cms-site.md), fase 4). Com o R2 isto exige um **segundo bucket, público**, separado do `media` (que continua privado):

1. Criar o bucket (por exemplo `memoria-print-site`) na mesma conta.
2. Dar ao token S3 já usado acesso «Object Read & Write» também a este bucket.
3. Em Settings → Custom Domains, ligar um domínio (por exemplo `media.memoriaprint.pt`). Não usar o endereço `r2.dev` em produção.
4. Configurar no servidor `R2_PUBLIC_BUCKET` e `SITE_MEDIA_BASE_URL` (`https://…`, sem barra no fim).

Os ficheiros têm nome pelo conteúdo e `Cache-Control: public, max-age=31536000, immutable`. Não precisa de CORS (são lidos por `<img>`). Com o Supabase Storage, a migração `20261009001000_site_media.sql` cria o bucket público `site-media` e nada mais é preciso.
