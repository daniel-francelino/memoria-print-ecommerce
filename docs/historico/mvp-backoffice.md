# Backoffice Memoria Print — Documentação do MVP

> Documento de trabalho. Define o **âmbito da primeira versão** do backoffice da Memoria Print: o que entra, o que fica de fora, como os dados se organizam no Supabase e em que ordem se constrói.
>
> Complementa o [plano de prints personalizados e autorais](plano-prints-personalizados-e-autorais.md) (oferta de produto) e respeita o [Brand Book](../brand_book/brand_book.html) (cores, tipografia e tom de voz — ver secção 11).

## 1. Objetivo

Centralizar o controlo da Memoria Print num único sistema: **produtos, stock, clientes, encomendas, vendas e financeiro**.

O sistema deve:

- facilitar o registo de vendas nas **feiras** e nos **canais digitais** (site, redes sociais);
- acompanhar os **pedidos personalizados** do primeiro contacto à entrega;
- mostrar **custos e resultados** do negócio (faturação, lucro, mais vendidos);
- ser usado **no telemóvel e no tablet** durante as feiras;
- começar pelas funções essenciais e crescer conforme a necessidade.

## 2. Princípios

1. **Registar uma venda de feira em menos de 30 segundos.** É o fluxo mais crítico e o mais apressado.
2. **Uma fonte de verdade.** O que hoje vive em notas, folhas de cálculo e conversas passa a viver aqui.
3. **Começar simples.** Cada módulo do MVP resolve a dor principal; refinamentos ficam para depois.
4. **Mobile first.** Desenhar primeiro para o ecrã do telemóvel, depois para tablet e computador.
5. **Dados seus, sempre exportáveis.** Nada fica preso no sistema (ver secção 9).

## 3. Utilizadores e perfis

| Perfil | Quem | O que faz |
|---|---|---|
| **Administração** | Titulares da marca | Acesso total, incluindo financeiro e configurações |
| **Operação** | Pessoa de apoio (feiras, produção) | Regista vendas, consulta stock e encomendas; **sem** acesso a custos, lucro e configurações |

No MVP o acesso é por **email + palavra-passe** (Supabase Auth), com **uma conta por pessoa**. Qualquer pessoa pode criar conta, mas só entra depois de **aprovação interna** e atribuição de role. Não há área pública de cliente. Detalhes em [authentication.md](../fundacoes/authentication.md).

> A confirmar: quantas pessoas vão usar o sistema no início? Se for só a administração, o perfil Operação pode ficar para a fase 2.

## 4. Âmbito do MVP

### Dentro (fase 1)

| # | Módulo | Resumo |
|---|---|---|
| 1 | Produtos | Catálogo de prints (autorais e personalizados), variações, tamanhos e preços |
| 2 | Stock | Prints, embalagens e materiais, com alerta de stock baixo |
| 3 | Clientes | Cadastro e histórico de encomendas |
| 4 | Encomendas | Pedidos com estados, sobretudo personalizados |
| 5 | Vendas | Registo por canal: feira, site, redes sociais |
| 6 | Pagamentos | Valores recebidos e pendentes |
| 7 | Custos | Produção, despesas gerais e taxas de feiras |
| 8 | Relatórios | Faturação, lucro e produtos mais vendidos |
| 9 | Exportação | Exportar dados em CSV |
| 10 | Feiras | Cadastro de feiras e eventos, com datas, custos e resultado |
| 11 | Calendário | Vista única de entregas, chegada de materiais, feiras e outros compromissos |
| 12 | Notificações | Avisos dentro da app (entregas, materiais, feiras, stock, pagamentos, pedidos de acesso). Ver [notifications.md](../fundacoes/notifications.md) |
| 13 | Roles e ações | Permissões configuráveis, com o role `admin` de acesso total. Ver [roles-and-actions.md](../fundacoes/roles-and-actions.md) |

### Fase 2 (identificada, não entra no MVP)

Vêm da lista de ideias e entram logo a seguir ao MVP validado:

| Módulo | Descrição |
|---|---|
| **Banco de ideias** | Ideias de prints, coleções e peças, com estado (ideia, a desenhar, aprovada, arquivada) e etiquetas |
| **Cadastro de parceiros** | Fornecedores, gráficas, artistas, lojas e organizadores de feiras, com contactos e notas |
| **Catálogo de prints** | Vista visual das artes (imagem, coleção, ficheiro original, estado) — ligada aos produtos |
| **Catálogo de itens** | Itens não-print (molduras, embalagens, extras) com ficha própria |
| **Banco de prompts** | Prompts guardados para gerar artes, com etiquetas, exemplos e ligação ao print resultante |

### Fora (por agora)

- Loja online integrada / carrinho (o site continua a ser vitrine).
- Faturação certificada e integração com a Autoridade Tributária (ver secção 10).
- Integrações automáticas com Instagram, WhatsApp ou terminais de pagamento.
- Multi-moeda e multi-idioma no backoffice (EUR e português do Brasil apenas).
- Aplicação nativa; PWA instalável é uma evolução prevista, sem comprovação de implementação nesta fase.

## 5. Requisitos por módulo

> Infraestrutura transversal proposta: [Biblioteca multimédia](../espacos/biblioteca-multimedia.md), com uploads e seleção partilhados para produtos, coleções, variações, OS, comprovativos e feiras. Distingue ficheiros editoriais de anexos privados e não publica automaticamente no site.

> Atualização de especificação: os módulos 1 a 7 têm documentação detalhada em [Módulos de gestão](../modulos/README.md). Para estes módulos, os documentos específicos prevalecem sobre o esboço desta secção e da secção 6. Em particular, [Encomendas](../modulos/encomendas.md) passa a funcionar como ordem de serviço, com estados independentes de trabalho/entrega/pagamento; a [venda](../modulos/vendas.md) é gerada no encerramento da OS; [Pagamentos](../modulos/pagamentos.md) usa uma conta a receber partilhada; [Custos](../modulos/custos.md) separa aquisição, consumo, despesa e liquidação para evitar dupla contagem. São propostas, não funcionalidades implementadas.

### 5.1 Produtos

- **Produto** = um print (ex.: *O Litoral*). Tipo: **autoral** (coleção fixa) ou **personalizado** (feito por encomenda).
- **Variações** por tamanho (A5, A4, A3…) e, se aplicável, por acabamento (papel, com/sem moldura).
- Cada variação tem **SKU**, **preço de venda** e **custo unitário estimado**.
- Estado: ativo / inativo (não se apaga produto com histórico de vendas).
- Imagem principal e coleção.

### 5.2 Stock

- Três tipos de item: **print acabado**, **embalagem**, **material** (papel, tinta, molduras…).
- Quantidade atual, **mínimo** (alerta de stock baixo) e unidade.
- **Movimentos** de stock registados (entrada, saída, ajuste) em vez de editar o número diretamente — assim há histórico e rastreio.
- Venda de um print desconta automaticamente o stock da variação; encomenda personalizada desconta materiais na produção (manual no MVP).
- Reserva para eventos: marcar quantidade levada a uma feira e regista o que voltou.

### 5.3 Clientes

- Nome, contactos (email, telemóvel), morada opcional, origem (feira, Instagram, site, recomendação), notas.
- **Histórico**: encomendas e compras, total gasto, última compra.
- Cliente opcional nas vendas de feira (venda anónima permitida para ser rápida).

### 5.4 Encomendas

Fluxo de estados, pensado para personalizados:

```
Aguardando pagamento → Criação → Aprovação → Produção → Entrega
                                                 ↘ Cancelada (em qualquer ponto)
```

| Estado | Significado | Ação típica |
|---|---|---|
| Aguardando pagamento | Pedido aceite, sinal ou pagamento por receber | Registar pagamento |
| Criação | A arte está a ser desenhada com base na memória do cliente | Anexar rascunhos |
| Aprovação | Cliente a rever a arte | Registar feedback / aprovação |
| Produção | Impressão, acabamento e embalagem | Descontar materiais |
| Entrega | Enviado ou entregue (mão, CTT…) | Registar código de seguimento |

- Cada encomenda tem: cliente, linhas (produto/variação, quantidade, preço), **briefing** (memória, foto, lugar), **prazo prometido**, anexos, notas, histórico de estados com data.
- Lista com **filtros por estado** e destaque para prazos próximos.
- Para prints autorais comprados por encomenda (site/redes), o mesmo fluxo vale, saltando "Criação" e "Aprovação".

### 5.5 Vendas

- **Canal**: feira, site, redes sociais (extensível — ex.: Etsy, encomenda direta).
- **Feira** ligada à venda quando o canal é feira (ver 5.9). No modo feira, a feira do dia é sugerida automaticamente.
- **Venda rápida (modo feira)**: escolher produto/tamanho com toques grandes, quantidade, forma de pagamento → concluir. Funciona em ecrã de telemóvel com uma mão.
- Desconto simples (valor ou %) por venda.
- Uma venda pode nascer de uma encomenda (entregue) ou ser independente (feira).

### 5.6 Pagamentos

- Forma de pagamento: numerário, MB Way, transferência, cartão, outro.
- Cada venda/encomenda tem **0..n pagamentos** (sinal + restante).
- Estado derivado: **pago**, **parcial**, **pendente**.
- Vista **«A receber»**: lista de valores em falta, por cliente e antiguidade.

### 5.7 Custos e despesas

- **Custo de produção** por produto/variação (papel, impressão, embalagem).
- **Despesas gerais** com categoria (material, transporte, marketing, ferramentas, outros), data, valor, fornecedor opcional e comprovativo (foto).
- **Feiras**: taxa de banca, deslocação, alojamento, etc. são despesas ligadas à feira (ver 5.9), que mostra o **resultado líquido** (vendas − custos da feira).

### 5.8 Relatórios

> Especificação detalhada: [Relatórios](../modulos/relatorios.md). Define as fórmulas, datas de referência, revisões de períodos anteriores, filtros, qualidade dos custos e permissões. Vendas líquidas e recebimentos são indicadores distintos; lucro é apresentado como resultado de gestão.

Para o MVP, um **painel** com filtro por período (mês, trimestre, ano, intervalo livre):

- **Faturação** total e por canal.
- **Custos** totais e por categoria.
- **Lucro** (faturação − custos; ver nota de método abaixo).
- **Produtos mais vendidos** (unidades e valor).
- **Resultado por evento/feira**.
- **A receber** (total pendente).

> Método de lucro no MVP: **lucro = faturação − custos de produção das unidades vendidas − despesas do período**. Mantém-se simples; refinamentos contabilísticos ficam para depois.

### 5.8.1 Exportação

- Cada listagem (vendas, encomendas, clientes, stock, despesas) exporta para **CSV**.
- Ver backup na secção 9.

### 5.9 Feiras

> Especificação detalhada: [Feiras](../modulos/feiras.md). Cada edição tem preparação e reconciliação próprias. O resultado inclui produção vendida e despesas atribuídas, seguindo [Custos](../modulos/custos.md), e distingue vendas durante o evento de vendas posteriores provenientes de OS captadas na feira.

Cada feira é um registo próprio (e pode repetir-se: a mesma feira todos os anos ou todos os meses).

- **Dados**: nome, organizador (futuramente ligado a Parceiros), local/morada, **datas de início e fim**, horário, contactos, notas.
- **Estado**: *em avaliação* → *candidatura enviada* → *confirmada* → *realizada* → *cancelada / recusada*.
- **Custos previstos e reais**: taxa de banca, deslocação, alojamento, material de exposição (despesas ligadas à feira, ver 5.7).
- **Preparação**: lista do que levar (prints por tamanho, embalagens, expositores) e o que voltou — alimenta os movimentos de stock (5.2).
- **Resultado**: depois da feira, mostra vendas totais, custos e **resultado líquido**, número de vendas, ticket médio e mais vendidos nessa feira.
- **Histórico**: comparar edições da mesma feira para decidir se compensa voltar.
- Notas pós-feira (o que correu bem, o que falhou), para orientar decisões futuras.

### 5.10 Calendário

> Especificação detalhada: [Calendário](../modulos/calendario.md). Eventos comerciais são derivados e alterados na origem; compromissos livres são os únicos registos manuais da agenda. Acesso exige permissão do Calendário e da origem. Chegadas de materiais dependem de Compras a fornecedores.

Um calendário único para ver **tudo o que tem data**, no dia a dia e nas semanas seguintes.

**O que aparece no calendário** (as entradas automáticas vêm dos outros módulos, sem duplicar registo):

| Tipo | Origem | Exemplo |
|---|---|---|
| Entrega de encomenda | Prazo da encomenda (5.4) | «Entregar print da Marta — sexta» |
| Aprovação a aguardar | Encomenda em estado Aprovação | «Cliente deve responder até quarta» |
| Chegada de material | Registo de compra a fornecedor | «Chega papel A4 da gráfica» |
| Feira | Datas da feira (5.9) | «Feira de Alfama — sáb e dom» |
| Preparação de feira | Data limite para preparar o que levar | «Embalar stock da feira — quinta» |
| Compromisso livre | Criado à mão | «Reunião com a gráfica», «Pagar renda» |

**Funcionalidades:**

- Vistas **mês, semana, dia e agenda** (lista cronológica, a melhor no telemóvel).
- **Cores por tipo** de entrada, dentro da paleta da marca, e filtros por tipo.
- Clicar numa entrada abre a ficha de origem (encomenda, feira, material).
- **Alertas de conflito**: avisa quando há entregas com prazo dentro de uma feira, ou material que chega depois da produção que dele depende.
- **Painel «Esta semana»** no Início: entregas, chegadas e feiras dos próximos 7 dias, com atrasados em destaque.
- Marcar entradas como **concluídas**; as automáticas concluem-se quando o estado de origem muda (ex.: encomenda entregue).
- **Chegada de material**: ao receber, regista-se a entrada correspondente no stock (5.2) com um clique.

> No MVP o calendário é interno. Sincronizar com o Google Calendar (por exemplo através de um link iCal só de leitura) fica como melhoria futura.

## 6. Modelo de dados (Supabase / Postgres)

Esboço histórico simplificado, não executável. Para implementação, usar os modelos dos módulos e as migrações revistas: roles configuráveis, categorias/variações, conta a receber partilhada, custos protegidos e versões multimédia não estão integralmente representados abaixo.

```
profiles            (id → auth.users, name, role: admin | operator)

products            (id, name, type: authorial | custom, collection, image_url, active)
product_variants    (id, product_id, sku, size, finish, price, unit_cost, active)

stock_items         (id, kind: print | packaging | material, name, unit,
                     variant_id?, quantity, min_quantity)
stock_movements     (id, stock_item_id, kind: in | out | adjust, quantity,
                     reason, ref_type?, ref_id?, created_at, created_by)

customers           (id, name, email, phone, address, source, notes)

fairs               (id, name, organizer, location, address, starts_on, ends_on,
                     opening_hours, status: evaluating | applied | confirmed |
                     done | cancelled, booth_fee_expected, notes, post_notes)
fair_packing_items  (id, fair_id, stock_item_id, qty_taken, qty_returned)

supply_orders       (id, supplier, description, ordered_on, expected_on,
                     received_on?, amount, status: ordered | received | cancelled)
calendar_entries    (id, kind: custom | prep | other, title, starts_at, ends_at?,
                     all_day, notes, done, ref_type?, ref_id?)
                    -- entregas, feiras e chegadas de material são derivadas
                    -- de orders.due_date, fairs e supply_orders (view unificada)

orders              (id, customer_id, status, brief, due_date, notes, created_at)
order_status_log    (id, order_id, status, changed_at, changed_by, note)
order_items         (id, order_id, variant_id?, description, quantity, unit_price)

sales               (id, channel: fair | site | social | other, fair_id?,
                     customer_id?, order_id?, discount, total, sold_at, sold_by)
sale_items          (id, sale_id, variant_id, quantity, unit_price, unit_cost)

payments            (id, sale_id?, order_id?, method, amount, paid_at, note)

expenses            (id, category, description, amount, spent_on,
                     fair_id?, supplier, receipt_url)
```

Notas de modelação:

- **Valores monetários em cêntimos** (inteiros) para evitar erros de arredondamento.
- `sale_items.unit_cost` guarda o **custo no momento da venda**, para que alterar custos depois não reescreva o histórico.
- Estados e canais como **enums** do Postgres.
- `created_at`/`updated_at` em todas as tabelas.
- **Row Level Security (RLS)** ativa em todas as tabelas; as políticas seguem o perfil (secção 3). Custos e lucro só visíveis a `admin`.
- Imagens e comprovativos em **Supabase Storage** (buckets privados, com URLs assinados).

## 7. Ecrãs principais

1. **Início** — resumo do dia/mês, atalhos «Nova venda» e «Nova encomenda», painel «Esta semana» (entregas, materiais, feiras) e alertas (stock baixo, prazos a chegar).
2. **Nova venda (modo feira)** — grelha de produtos, carrinho, pagamento, concluir.
3. **Encomendas** — lista por estado (vista de quadro e de lista) e ficha da encomenda.
4. **Produtos** — lista, ficha com variações e preços.
5. **Stock** — lista com alertas, registo de movimento.
6. **Clientes** — lista, ficha com histórico.
7. **Pagamentos / A receber**.
8. **Despesas**.
9. **Feiras** — lista por estado, ficha da feira (custos, o que levar, resultado).
10. **Calendário** — mês, semana, dia e agenda; compras a fornecedores e chegadas de material.
11. **Relatórios**.
12. **Configurações** — canais, categorias, utilizadores, exportação.

## 8. Experiência em feira (mobile e tablet)

- **PWA** instalável é uma evolução futura; nesta fase o modo feira funciona no navegador, com acesso rápido a «Nova venda».
- Alvos de toque grandes (mínimo 44 px), pouca digitação, teclado numérico para valores.
- **Ligação fraca:** preservar o rascunho e permitir repetir o pedido de forma idempotente. A venda só fica confirmada após sucesso do servidor. Confirmação offline e sincronização entre dispositivos estão fora desta fase, conforme [Vendas](../modulos/vendas.md).
- Leitura clara ao sol: contraste alto, sem depender de hover.
- Layout responsivo: telemóvel (uma coluna), tablet (duas colunas: produtos + carrinho), computador (gestão).

## 9. Backup e exportação

| Necessidade | Solução |
|---|---|
| Backup automático da base de dados | Backups diários do Supabase (verificar o plano contratado e o período de retenção) |
| Exportação para consulta | CSV com filtros e permissões; não é uma cópia de segurança completa nem substitui restauro |
| Cópia de segurança externa | Procedimento ainda por definir para dados, schema, relações, autenticação e objetos de Storage; validar o que cada mecanismo efetivamente inclui |
| Exportação manual | Botão «Exportar» em cada listagem |
| Ficheiros (imagens, comprovativos) | Cópia periódica do Storage |
| Restauro | Procedimento documentado e **testado pelo menos uma vez** antes de usar dados reais |

## 10. Notas legais (Portugal)

- Este sistema é de **controlo interno** e não implementa emissão de documentos fiscais. O enquadramento aplicável à marca e uma eventual integração com faturação devem ser validados separadamente; esta documentação não constitui uma validação legal.
- Definir o procedimento de tratamento de dados pessoais, acesso, exportação e anonimização compatível com a retenção dos documentos da marca. Arquivo não equivale a eliminação; ver [Clientes](../modulos/clientes.md) e [Biblioteca multimédia](../espacos/biblioteca-multimedia.md).
- Confirmar com contabilista o tratamento de vendas em feiras e de despesas.

## 11. Stack técnica e design

- **Frontend**: o mesmo projeto (TanStack Start + React + Tailwind), numa área protegida, p.ex. sob `/admin`, **separada da landing page pública**.
- **Dados e auth**: Supabase (Postgres, Auth, Storage, RLS).
- **Formulários e validação**: react-hook-form + zod; dados com TanStack Query.
- **Design**: usa o design system da marca em `src/styles.css` — cores oficiais exatas (Terracota, Azul, Verde Cacto, Amarelo, Argila, Areia), Playfair Display / DM Sans / Caveat, sem gradientes nem cinzentos puros. Backoffice é uma ferramenta de trabalho: prioriza clareza e legibilidade sobre decoração (Caveat só em detalhes pontuais).
- **Copy** do backoffice em português do Brasil.
- **Lovable**: o repositório está ligado ao Lovable; manter a branch principal sempre funcional e não reescrever histórico já publicado.

## 12. Fases de construção

Visão geral inicial; a ordem operacional atual, incluindo biblioteca e contas a receber antes dos fluxos dependentes, está em [Módulos de gestão](../modulos/README.md#entrega-por-etapas).

| Fase | Conteúdo | Resultado |
|---|---|---|
| **0 — Fundações** | Projeto Supabase, auth, perfis, roles e ações, notificações (sino e infraestrutura), RLS, layout do backoffice, navegação | Login funcional e shell vazio |
| **1 — Catálogo e stock** | Produtos, variações, preços, stock e movimentos | Dados reais carregados |
| **2 — Vendas e feiras** | Clientes, cadastro de feiras, vendas por canal, modo feira, pagamentos | Usável numa feira real |
| **3 — Encomendas e calendário** | Fluxo de estados, briefing, anexos, prazos; compras a fornecedores; calendário com entregas, materiais e feiras | Personalizados e agenda acompanhados ponta a ponta |
| **4 — Financeiro** | Despesas, resultado por feira, painel de relatórios, exportação CSV | Visão de custos e lucro |
| **5 — Validação** | Teste com produtos e pedidos reais, ajustes, backup testado | MVP aprovado |
| **Depois** | Banco de ideias, parceiros, catálogo de prints/itens, banco de prompts | Fase 2 |

## 13. Critérios de aceitação do MVP

- [ ] Registar uma venda de feira no telemóvel em **menos de 30 segundos**.
- [ ] O stock desconta corretamente ao vender e alerta quando fica abaixo do mínimo.
- [ ] Uma encomenda personalizada percorre todos os estados, com histórico.
- [ ] Os valores **pagos e pendentes** de cada encomenda batem certo.
- [ ] O painel mostra faturação, custos, lucro e mais vendidos para um período escolhido.
- [ ] É possível cadastrar uma feira, acompanhar o seu estado e consultar o resultado líquido depois de realizada.
- [ ] O calendário mostra, sem registo duplicado, as entregas de encomendas, as chegadas de material e as feiras.
- [ ] O painel «Esta semana» destaca o que está atrasado ou em conflito.
- [ ] Todas as listagens exportam para CSV.
- [ ] Utilizador Operação **não** vê custos nem lucro.
- [ ] Um restauro de backup foi testado com sucesso.
- [ ] Testado com **produtos e pedidos reais** durante, pelo menos, uma feira ou um mês de operação.

## 14. Questões em aberto

Esta lista é histórica. As propostas atuais já definem registo manual por canal, sem vendas confirmadas offline, estados de feira, notificações internas e calendário sem sincronização externa. As decisões ainda necessárias e dependências estão consolidadas na [Revisão da documentação](../auditorias/revisao-documentacao.md); não tratar perguntas já respondidas pelos módulos como bloqueios novos.

1. Quantas pessoas usam o sistema e com que perfis (secção 3)?
2. A venda offline na feira é obrigatória no MVP ou basta tolerar rede fraca?
3. Quais são os tamanhos, acabamentos e preços atuais? (para carregar o catálogo)
4. Há fornecedores/gráficas fixos cujo custo deva entrar já no custo unitário?
5. As vendas do site e das redes são registadas à mão no início? Há algum site/loja de onde importar?
6. Existe já alguma folha de cálculo com histórico a importar (clientes, vendas, despesas)?
7. Como se tratam IVA e faturação hoje? Precisa o backoffice de calcular IVA ou apenas registar valores finais?
8. Qual a política de retenção/backup pretendida (frequência e destino da cópia externa)?
9. Que estados de uma feira fazem sentido na prática (há candidatura, sorteio, lista de espera)?
10. Que compromissos entram no calendário além de entregas, materiais e feiras (pagamentos, reuniões, prazos de candidatura)?
11. Querem receber lembretes (email ou notificação) ou basta o painel «Esta semana»?
12. Interessa sincronizar o calendário com o Google Calendar já no início?


- GERENCIAR SITE (CMS); *(Especificado em [Espaços e gestão do site](../espacos/cms-site.md).)*
- CRIAR UM PDV; *(Especificado em [PDV](../espacos/pdv.md); fronteira entre espaços em [Espaços e gestão do site](../espacos/cms-site.md).)*
- Fornecedores e Material que precisa comprar, porque tem embalagens, cartão de visita, e outras coisas, material para produção. hoje temos o produto, mas é o produto que vamos vender. *(Especificado em [Fornecedores e compras](../modulos/compras-fornecedores.md).)*