# Roadmap de produto: loja online Memoria Print

> **Estado: proposta, aguardando aprovação do dono.** Nenhuma decisão abaixo está aprovada. Nenhuma data nem nenhum país está comprometido.
> Data: 26 de novembro de 2026 (revisão 2: venda internacional por mercado habilitado). Autoria: Product Owner (define o quê e o porquê; a solução técnica fica para Arquitetura e Tech Lead).

## Alterações desta revisão

Revisão 2, pedida pelo dono. O foco deixa de ser «só Portugal, EUR» e passa a ser **venda internacional** (Europa e América do Norte), liberada **país a país**, conforme a Gelato consegue produzir e entregar em cada destino.

| # | O que mudou | Onde |
|---|---|---|
| R1 | Novo conceito de **mercado habilitado** (país ligado/desligado pela equipe, sem deploy), com critérios de entrada verificáveis por país | §1.1 |
| R2 | **Ondas de lançamento** (piloto, UE via OSS, Reino Unido, EUA, Canadá), com ordem justificada, critérios de entrada e saída e teto de pedidos. Sem países nem datas comprometidos | §1.1 e Fase 7 |
| R3 | Controle técnico/operacional de liberação, em nível de produto: aviso ou lista de espera para países fechados, bloqueio de checkout, preços, portes e prazos por país | §1.1 e Fases 1 e 3 |
| R4 | Impostos internacionais (UE/OSS, Reino Unido, EUA, Canadá), duties e DDP vs DAP, marcados como decisão com contabilista ou [confirmar] | §6 (D31, D32), §7 |
| R5 | Moeda e preço por mercado, arredondamento, risco cambial, taxas por método e moeda, margem mínima por país | Fases 1 e 2, D29 |
| R6 | Pagamentos por região (cartão, carteiras, SEPA, iDEAL, Bancontact, MB WAY só para clientes de Portugal, ACH e Interac), 3DS/SCA | Fase 2, D39 |
| R7 | Conformidade internacional (RGPD, CCPA e leis estaduais, direito de livre resolução UE/UK, regras de consumo, cookies) | Fases 0, 3 e 5, §7 |
| R8 | Idiomas por mercado: D20 reaberta com opções. Regra de copy do AGENTS.md (pt-BR) fica em conflito com vendas internacionais | D20, A12, §6 |
| R9 | Logística e pós-venda internacionais: prazos, entrega falhada, alfândega retida, devolução e reimpressão entre países, suporte multi-idioma | Fases 4A, 5 e 6 |
| R10 | **MVP reavaliado**: corte com arquitetura de mercados desde a Fase 1, para que abrir um país seja configuração e validação, não nova fase de código | §4 |
| R11 | **Fase 7 antiga (expansão) absorvida** pelas ondas 2 a 5 e por uma linha separada para LATAM/Brasil, decidida pelo dono | §3 Fase 7, D34 |
| R12 | Decisões do dono atualizadas (D1 e D4 mudam de natureza) e novas decisões (D27 a D39) | §6 |
| R13 | Mapa de riscos ampliado (fiscal multi-jurisdição, margem por país, chargebacks internacionais, fraude, alfândega) | §7 |
| R14 | Revisão por especialistas com seo-specialist (hreflang), ux-ui-designer (seletor de país e checkout), security-analyst e financial-auditor (multi-moeda) | §8 |
| R15 | Verificação de cobertura na documentação oficial, com URLs e o que ficou [confirmar] | Fontes e limites |

Identificadores de fases (0, 1, 2, 3, 4A, 4B, 5, 6) e de decisões (D1 a D26) foram mantidos. D1 e D4 são reescritas. D2, D3, D7, D20 e D22 mudam de conteúdo. As demais decisões mantêm o sentido.

---

## Fontes e limites desta proposta

- **Base técnica e de fluxos:** [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md) («doc de proposta»). Este roadmap reutiliza os fluxos (§3), o mapeamento de estados (§4.2), o modelo de gateway (§6) e as decisões (§11), e **revê** as fases (§10). Não repete esse conteúdo; referencia-o.
- **CMS:** [cms-site.md](cms-site.md), [cms-dynamic-architecture.md](cms-dynamic-architecture.md) e [site-sem-fallback-estatico.md](site-sem-fallback-estatico.md). Usados para o estado do pré-requisito (Fase 0).
- **Módulos do ERP lidos:** [Encomendas](../modulos/encomendas.md) (estados separados, sinal), [Acompanhamento pelo cliente](../modulos/encomendas-acompanhamento-cliente.md), [Pagamentos](../modulos/pagamentos.md), [Vendas](../modulos/vendas.md), [Variações](../modulos/variacoes.md), [Produtos](../modulos/produtos.md) e [Custos](../modulos/custos.md) (este último em pesquisa dirigida). [Clientes](../modulos/clientes.md) e [Stock](../modulos/stock.md) foram pesquisados por termos, não lidos integralmente. A regra de stock de variações por encomenda vem de [Variações](../modulos/variacoes.md). Os padrões de `docs/padroes/` não foram usados, por não serem necessários a esta proposta.

### Verificação de cobertura na documentação oficial (revisão 2)

| Afirmação | Resultado | Fonte |
|---|---|---|
| Gelato tem produção em **33 países** e **mais de 100 hubs** | **Confirmado** na documentação oficial de pedidos | [developers.gelato.com/docs/orders/order_details](https://developers.gelato.com/docs/orders/order_details/) |
| Nem todo produto pode ser produzido em todos os locais; o pedido pode ser dividido em vários hubs | **Confirmado** (mesma página) | idem |
| O pedido informa o país de produção (`fulfillmentCountry`) | **Confirmado** (campo nos exemplos de pedido e de webhook) | idem; [webhooks](https://developers.gelato.com/docs/webhooks) |
| Lista de destinos de envio **por produto** e cotação por país | **Não encontrado** nas páginas lidas. A página de cotação existe, mas sem lista de países | [catálogo](https://developers.gelato.com/docs/products/catalog/get/), [cotação](https://developers.gelato.com/reference/quote). **[confirmar]** no portal, por produto e destino |
| MB WAY é para clientes **só de Portugal**; contas Stripe em vários países podem aceitá-lo; moeda de apresentação EUR; limite de 0,50 € a 5 000 € | **Confirmado** | [docs.stripe.com/payments/mb-way](https://docs.stripe.com/payments/mb-way) |
| Métodos agrupados por região (Europa com SEPA Direct Debit, iDEAL, Bancontact, BLIK, P24, EPS, Multibanco; EUA e Canadá com ACH, Interac; Reino Unido com Bacs) | **Confirmado como agrupamento**. Disponibilidade por país da conta e do cliente **[confirmar]** por método | [docs.stripe.com/payments/payment-methods/overview](https://docs.stripe.com/payments/payment-methods/overview) |
| Stripe Tax calcula imposto em União Europeia, Reino Unido, EUA (sales tax e taxas locais) e Canadá (GST e taxas provinciais) | **Confirmado como cobertura de cálculo**. Não substitui registo fiscal nem parecer | [docs.stripe.com/tax/supported-countries](https://docs.stripe.com/tax/supported-countries) |
| Regras de OSS, IOSS, limites, nexo econômico, duties, DDP/DAP, registo no Reino Unido, Quebec | **Não verificado** nesta revisão. Marcado como decisão com contabilista ou [confirmar] | — |

Tudo o que depende da Gelato por produto e destino, de taxas por método ou de regras fiscais permanece **[confirmar]** até ser verificado no portal ou com parecer. Não há cobertura inventada neste documento.

---

## 0. Revisão do ponto de partida

Antes do roadmap, estes achados mudam premissas do doc de proposta ou de documentos existentes. Os itens que alteram regras já aprovadas dependem de decisão do dono (D22 e D26 na §6).

| # | Achado | Fonte | Consequência no roadmap |
|---|---|---|---|
| A1 | **A ordem «CMS antes da integração» já foi quebrada.** O site público lê o CMS desde 13–14 de outubro (fase 6) e o fallback para o código foi removido a 15 de outubro. Mas o próprio CMS registra pendências: verificações ao publicar, testes automáticos, script de migração de imagens, vídeo das feiras, e «pelo menos uma publicação em produção» ainda por fazer. Nada disto foi testado no navegador nem contra a base de dados | [cms-dynamic §16](cms-dynamic-architecture.md), [site-sem-fallback §5 (etapa 0) e §11](site-sem-fallback-estatico.md) | A Fase 0 **fecha o CMS** com critérios verificáveis (G1 a G7). A loja só entra depois. Registar o desvio de ordem como fato, sem reabrir o contexto |
| A2 | O doc de proposta usa «a aguardar pagamento» como **estado** da encomenda (§3.1). `encomendas.md` proíbe usar esse rótulo como substituto do estado de produção e define três indicadores separados: trabalho, entrega e pagamento | [Encomendas](../modulos/encomendas.md) (Estados separados) | Pagamento é tratado como **indicador**, não como etapa de produção |
| A3 | O doc de proposta mapeia «OS Bloqueada» como estado (§4.2). Em `encomendas.md`, «Bloqueada» é **indicador com motivo e data** que não apaga o progresso | [Encomendas](../modulos/encomendas.md) | Falha na Gelato é bloqueio com motivo, na mesma lógica |
| A4 | `vendas.md` diz que o site é canal registado pela equipe e que **não há carrinho nem pagamento online**. A loja inverte isto | [Vendas](../modulos/vendas.md) | Mudança de regra: D22 |
| A5 | `pagamentos.md` define reembolso como «por registar» até o dinheiro sair. Com API, o gateway **executa** o reembolso e confirma por evento | [Pagamentos](../modulos/pagamentos.md) | Mudança de regra: D26. Pagamentos segue como fonte única do dinheiro |
| A6 | A página de acompanhamento **sempre pede senha**. O doc de proposta recomenda o link existente para compra como convidado. Uma senha no meio da compra é atrito; sem senha, o link é um segredo que precisa de proteção | [Acompanhamento](../modulos/encomendas-acompanhamento-cliente.md) | Decisão D9 |
| A7 | `variacoes.md` só tem dois fornecimentos (stock e por encomenda). Produção externa é o terceiro caso. `custos.md` estabelece que ausência de custo é «Por apurar», **nunca zero** | [Variações](../modulos/variacoes.md), [Custos](../modulos/custos.md) | O custo Gelato segue a mesma regra. Variações Gelato não têm stock |
| A8 | Nenhum módulo lido define regime de IVA. O doc de proposta afirma que o preço é «montante final, como no resto do sistema»; não encontrei essa regra em `produtos.md` nem em `variacoes.md` | [Produtos](../modulos/produtos.md), [Variações](../modulos/variacoes.md) | Decisão D4 com verificação. Não tratar como regra existente |
| A9 | O doc de proposta põe a faturação na «Fase 6 · Produção real». Pela própria §12, a faturação é **pré-requisito para a primeira venda** | [doc de proposta §10 e §12](ecommerce-gelato-pagamentos.md) | Faturação passa a ser **porta de lançamento**, não fase final, e em cada país aberto |
| A10 | Fase 4 do doc de proposta junta envio manual e automático. Mantê-los juntos faz o MVP depender de webhooks da Gelato, que é o trecho de maior risco e o menos verificado | [doc de proposta §10](ecommerce-gelato-pagamentos.md) | Dividido em 4A (envio assistido pela equipe) e 4B (automação). Ver §4 |
| A11 | Preço de venda visível é hoje opcional e escondido por omissão (`show_price = false`) | [cms-site](cms-site.md) | A loja exige preço visível por mercado. Decisão D4 |
| A12 | **Idioma da copy.** O AGENTS.md exige copy em português do Brasil. Com vendas internacionais, isso não basta: cada mercado pede idioma próprio (D20). Mudar o AGENTS.md é decisão do dono, não deste roadmap | [AGENTS.md](../../AGENTS.md), D20 | D20 reaberta |
| A13 | O doc de proposta cita LGPD e RGPD. Para Portugal e UE, a referência é o RGPD. Para EUA e Canadá, as leis locais. A LGPD só entra se o Brasil for mercado (D34) | [doc de proposta §9.1](ecommerce-gelato-pagamentos.md) | Tratado em §7 e D34 |
| A14 | **MB WAY é método só para clientes de Portugal.** Não é método regional para outros países | [Stripe MB WAY](https://docs.stripe.com/payments/mb-way) | Em qualquer outro mercado, MB WAY não aparece no checkout |
| A15 | A Gelato produz em 33 países com mais de 100 hubs, mas nem todo produto roda em todos os locais. Logo, cobertura é por **produto e destino**, não por país | [Gelato, pedidos](https://developers.gelato.com/docs/orders/order_details/) | Critério de entrada de mercado verifica produto a produto (§1.1) |
| A16 | O doc de proposta considera o preço de referência e os portes como um valor só. Com vários destinos, portes, prazo, impostos e duties mudam por país | [doc de proposta §5](ecommerce-gelato-pagamentos.md) | Preço, portes e prazo são por mercado (Fases 1 e 3) |

---

## 1. Visão e objetivo

A Memoria Print vende prints autorais e personalizados. Hoje a venda acontece por Instagram, WhatsApp e feiras, e o ERP registra o que foi vendido, mas não recebe pagamento online nem coloca pedidos em produção sozinho. O objetivo é que o site passe a **vender internacionalmente**, na Europa e na América do Norte. A venda abre **país a país**, conforme a Gelato consegue produzir e entregar em cada destino, o custo e a margem fecham, e os impostos, textos e pagamentos daquele país estão resolvidos.

O princípio que ordena tudo: **pagar primeiro, produzir depois.** Nenhum pedido vai à produção sem pagamento confirmado por evento assinado do gateway. Personalizados só vão à produção depois de arte aprovada e pagamento suficiente. Essa regra vale em todos os mercados e em todas as fases, inclusive no envio manual da Fase 4A.

### 1.1 Modelo de liberação por país (market rollout)

**Conceito.** Um **mercado habilitado** é um país de destino com todos os critérios de entrada cumpridos e **ligado** pela equipe. Um país pode estar em um destes estados:

| Estado | Significado para o cliente | Significado para a operação |
|---|---|---|
| **Fechado** | O país não aparece como destino de compra. Pode haver lista de espera, com consentimento | Nenhuma venda; nenhum custo cotado ativo |
| **Lista de espera** | Aviso no site de que o país está previsto; o visitante deixa o e-mail, com consentimento | Demanda medida; nada vendido |
| **Piloto** | Compra liberada, com teto de pedidos e acompanhamento reforçado | Operação observada; pedidos contados contra o teto |
| **Aberto** | Compra liberada, sem teto específico do piloto | Operação normal, com alertas por país |
| **Pausado** | Novos pedidos bloqueados; pedidos já pagos seguem | Usado quando a Gelato, o fisco ou a qualidade pedem pausa |

**Critérios de entrada por país.** Cada critério é verificável e tem um dono. Um país só passa para **Piloto** ou **Aberto** quando todos estão cumpridos e registados.

| # | Critério | Como se verifica | Dono da validação |
|---|---|---|---|
| E1 | **Gelato produz e entrega** o produto no país, com a produção no hub indicado | Cotação e pedido de teste com os produtos da oferta inicial, por destino; `fulfillmentCountry` conferido **[confirmar]** | Equipe técnica (ecommerce-integrations) |
| E2 | **Custo e prazo cotados** para o destino, com data | Cotação registada com data; prazo estimado informado ao cliente como estimativa | Equipe e financeiro |
| E3 | **Preço e margem mínima** validados para o país, com moeda local | Preço por mercado ≥ custo Gelato do destino + portes + taxa do gateway + margem mínima (D18) | financial-auditor |
| E4 | **Moeda** definida e arredondamento aprovado | Moeda do mercado (D29) e regra de arredondamento registada | Dono e financeiro |
| E5 | **Impostos e obrigações fiscais resolvidos**: registo, taxa, DDP ou DAP, cálculo, faturação | Parecer escrito de contabilista ou jurista para o país; regime aplicado no cálculo ([confirmar]) | Contabilista (D31, D32, D33) |
| E6 | **Textos legais e idioma** publicados no idioma do mercado | Condições gerais, privacidade, devolução e cookies revisados e publicados (D20) | Jurista e dono |
| E7 | **Métodos de pagamento** disponíveis no país, testados em modo de teste e em produção | Lista de métodos por país confirmada na conta Stripe [confirmar]; 3DS/SCA testado | Equipe técnica (ecommerce-integrations) |
| E8 | **Política de devolução e reimpressão** aplicável ao país | Texto e processo aprovados (D14, D15, D35) | Dono e jurista |
| E9 | **Suporte** no idioma e no fuso do mercado | Canal, horário e responsável definidos; resposta-modelo aprovada | Dono e equipe de atendimento |
| E10 | **Entrega e alfândega** previstas para o país | Prazo estimado e regra de custo de importação (D31) mostrados no checkout; retenção aduaneira com procedimento | Equipe operacional |
| E11 | **SEO por idioma** pronto (quando o país tem idioma próprio) | Endereços por idioma e `hreflang` conforme D20 e D23 | seo-specialist |

**Ondas de lançamento.** A ordem **não é prometida**. É uma proposta, justificada por complexidade (fiscal, legal, logística), e depende do dono e do que a Gelato confirmar para cada destino.

| Onda | Escopo | Por que nesta posição | Critério de entrada | Critério de saída | Teto de pedidos |
|---|---|---|---|---|---|
| **Onda 1 · Piloto** | Um país só. Recomendação: **Portugal** (D28) | Uma jurisdição fiscal, um idioma, uma moeda; MB WAY é método real do cliente; a equipe já opera ali. Teste de todo o ciclo com risco baixo | E1 a E11 cumpridos para o país piloto; gate da Fase 6 | Pedidos entregues sem problema acima do limite; margem por país na faixa; zero envios duplicados; zero pagamentos sem envio sem motivo; prazo de decisão do dono | Teto baixo e fixo, definido pelo dono (D38) |
| **Onda 2 · UE via OSS** | Demais países da UE, **um país de cada vez** | Mesmo regime de venda à distância para a UE (OSS, [confirmar com contabilista]); IVA do país de destino; reaproveita a infraestrutura fiscal da Onda 1. Idiomas e métodos variam por país, então a abertura é por país, não por bloco | Onda 1 em saída; E1 a E11 por país; regime OSS confirmado [confirmar] | Por país: pedidos, margem e entrega dentro dos limites; sem alerta fiscal aberto | Teto por país (D38) |
| **Onda 3 · Reino Unido** | Reino Unido | Fora da UE: IVA próprio, regras de importação e duties; exige registo e cálculo próprios **[confirmar]**. Mais complexo que a UE, mas sem mudança de moeda para o núcleo (GBP) | Onda 2 com pelo menos um país em saída; E1 a E11; parecer de IVA e importação | Pedidos e alfândega dentro dos limites; margem por país na faixa | Teto (D38) |
| **Onda 4 · EUA** | EUA, estado a estado quando necessário | Sales tax por estado e nexo econômico **[confirmar]** exigem controle contínuo de vendas por estado. Só depois de a operação fiscal estar madura | Ondas 1 a 3 com saída; parecer de nexo e sales tax; E1 a E11 | Mesmos critérios, mais limites de nexo por estado não atingidos | Teto (D38) |
| **Onda 5 · Canadá** | Canadá, província a província quando necessário | GST/HST e taxas provinciais **[confirmar]**; Quebec com exigências de idioma e privacidade **[confirmar]**; envio e duties cruzados com os EUA | Onda 4 com saída (ou decisão do dono por ordem diferente); E1 a E11; parecer de Quebec | Mesmos critérios, mais regras de Quebec | Teto (D38) |
| **Fora desta sequência** | LATAM e Brasil | Pix, LGPD, fiscalidade brasileira e idioma pt-BR próprios. Decisão separada | Decisão do dono (D34) | — | — |

> **Como a ordem pode mudar.** Se a Gelato confirmar produção e prazo melhores em um destino fora da sequência, o dono pode antecipá-lo, desde que cumpra E1 a E11. A sequência é proposta; o gate é o critério.

**Controle técnico e operacional de liberação (nível de produto).** Estes são requisitos de produto. A solução fica para Arquitetura.

- **Ligar e desligar país pela equipe, sem deploy.** Quem tem permissão no ERP muda o estado do país. Mudança registada com autor, data e motivo.
- **Lista de espera ou aviso para país fechado.** O visitante vê que o país está previsto, sem preço de compra. Se houver captação de e-mail, há consentimento e finalidade declarada.
- **Bloqueio de checkout para destino não habilitado.** O servidor recusa o destino mesmo que o navegador tente enviar outro. O cliente vê o motivo e não perde o carrinho dos outros países.
- **Preço, portes e prazo por país.** Cada mercado tem seus valores. Mudar preço de um país não muda o de outro.
- **Pausar sem apagar.** Pausar um país bloqueia novos pagamentos e mantém os pedidos já pagos. Desligar país não cancela pedidos em curso.
- **Abrir um país novo é configuração e validação, não nova fase de código.** Se o país precisar de método de pagamento, regra fiscal ou idioma que o produto ainda não suporta, isso vira item de backlog próprio antes da abertura, não atalho.

### Métricas de sucesso

Hoje não há venda online, portanto não há linha de base. Os alvos abaixo são **propostas**, a confirmar pelo dono.

| Métrica | Definição | Proposta de alvo |
|---|---|---|
| **M1 · Pedidos pagos** | Pedidos de site com pagamento confirmado, menos reembolsos totais, por mercado | Alvo de volume a definir pelo dono antes da Fase 6 |
| **M2 · Pago até produzido** | Pedidos pagos enviados à produção em até 1 dia útil | 100 %; qualquer exceção gera alerta |
| **M3 · Margem por pedido e por mercado** | Preço recebido menos custo Gelato faturado do destino, portes, taxa do gateway e conversão cambial | Não inferior à margem mínima do mercado (D18), em todos os pedidos |
| **M4 · Conversão por mercado** | Pedidos pagos sobre visitas à loja, por país | Linha de base medida nas primeiras 4 semanas do piloto; sem alvo antes disso |
| **M5 · Qualidade e entrega por mercado** | Pedidos com reimpressão, reclamação de produção, entrega falhada ou retenção aduaneira, por 100 pedidos | Abaixo de 2 por 100; acima disso, pausar o mercado e revisar |

---

## 2. Personas e jornadas

| Persona | Objetivo | Jornada resumida | O que mais importa | O que a loja não pode fazer |
|---|---|---|---|---|
| **P1 · Cliente de print autoral** (em qualquer mercado habilitado) | Comprar um print pronto, de forma simples | País → catálogo → produto → variação → carrinho → morada → portes e impostos → termos → pagamento → confirmação → acompanhamento → entrega | Preço final claro no seu país, com impostos e taxas de importação quando houver; prazo estimado; pagamento que conhece; nada de conta obrigatória | Esconder preço ou custo de importação; pedir cadastro; prometer prazo que não controla; cobrar sem confirmar a compra; mostrar um método que o país não tem |
| **P2 · Cliente de personalizado** (em mercado habilitado para personalizado) | Encomendar um print feito sob medida | Pedido (site ou WhatsApp) → orçamento na página → aceite → pagamento → criação da arte → aprovação → produção → entrega | Ver e aprovar a arte antes de pagar o restante; saber o que acontece em cada passo; conversar no próprio idioma sem perder contexto | Produzir sem aprovação; mudar a arte depois de aprovada sem nova aprovação; tratar como compra de catálogo; aplicar regra de devolução errada ao país |
| **P3 · Equipe operacional** | Atender, produzir, expedir, conciliar, liberar países | Atendimento na conversa da encomenda; envio à Gelato; acompanhamento; alfândega e entrega falhada; reembolso e disputa; faturação; margem por país; liberação de mercado | Ver o que está pago e não enviado; ter o motivo de cada bloqueio; não duplicar pedidos; ver margem e entrega por país | Depender de planilha ou de memória para saber o que foi pago; reenviar pedido sem checar o anterior; ligar país sem os critérios cumpridos |

Notas de papel: quem é cliente da loja não tem conta no MVP (D8). A equipe continua com as permissões já definidas no ERP; novas ações (`shop.manage`, `payments.refund`, `pod.send`, e as do doc de proposta §7.4) não são atribuídas automaticamente a perfis existentes. Ligar e desligar mercado é uma ação própria (D37).

---

## 3. Fases

Visão geral. Cada fase deixa o sistema funcional e o site atual intacto, como pede o doc de proposta §10. Os mercados entram por configuração a partir da Fase 1; a Fase 7 não é uma fase de código, e sim as ondas de expansão.

| Fase | Nome | Valor entregue | Entregável testável |
|---|---|---|---|
| **0** | Decisões, contas, cobertura, textos legais e **CMS fechado** (gate) | Evita construir sobre premissas erradas; fecha o pré-requisito de ordem; fecha o mercado piloto | Decisões registradas; contas de teste; cobertura Gelato por produto e destino do piloto; CMS com G1 a G7 |
| **1** | Catálogo de produção Gelato e **infraestrutura de mercados** | Custo, margem, ficheiro e portes validados por país antes de vender; países ligados e desligados sem deploy | Variações mapeadas; custo e portes por destino; mercado piloto configurado e validado (E1 a E4) |
| **2** | Pagamento no ERP (Stripe), multi-moeda e métodos por mercado | Primeiro dinheiro online, com moeda e método por país, sem loja pública | Pagar uma OS por link na moeda do mercado; webhook repetido não duplica; reembolso na moeda original |
| **3** | Loja internacional, por mercado habilitado | Canal de venda 24 horas para print autoral, no idioma e na moeda do país | Compra de teste de ponta a ponta no mercado piloto; país fechado bloqueia checkout |
| **4A** | Produção assistida (**MVP**) | Pedido pago vai à Gelato com um clique da equipe, com bloqueios de segurança | Pedido de teste enviado; falha simulada bloqueia e permite corrigir e reenviar |
| **4B** | Produção automática | Pedido segue sozinho; estados e tracking chegam sem intervenção | Compra de teste termina em «entregue» sem intervenção humana |
| **5** | Personalizados e pós-venda internacionais | Personalizados vendidos online; devolução, reimpressão, alfândega e disputa tratadas entre países | Personalizado percorre orçamento → pagamento → arte → aprovação → envio; devolução de teste em outro país |
| **6** | Lançamento do piloto (Onda 1) e otimização | Primeiras vendas reais com teto; medição de conversão e margem por país | Primeira venda real acompanhada até a entrega; painéis de conversão e margem por país |
| **7** | **Ondas de expansão** (Ondas 2 a 5), sem fase de código própria | Cada país aberto por configuração e validação | Cada onda com critérios de entrada e saída cumpridos (§1.1) |

---

### Fase 0 · Decisões, contas, cobertura, textos legais e CMS fechado (gate)

**Objetivo.** Ter as decisões de negócio tomadas, as contas de teste prontas, a cobertura da Gelato confirmada para o mercado piloto, os textos legais revisados e o CMS fechado, para que a loja não seja construída sobre premissas em aberto.

**Valor.** Cada decisão de D1 a D5 e D27 a D33 muda preço, portes, margem ou obrigação legal. Decidir depois custa retrabalho em todas as fases seguintes, e em cada país.

**Escopo incluído**
- Responder as decisões bloqueantes da Fase 0 e 1 (§6), por escrito, com data.
- Escolher o **mercado piloto** (D28) e confirmar a cobertura Gelato dos produtos da oferta inicial para esse destino (E1).
- Contas Stripe (modo de teste) e Gelato (chave de teste), com segredos fora do repositório. Plano Gelato escolhido em modo de teste (D12).
- Verificação do contrato Gelato: cada item **[confirmar]** do doc de proposta §4 vira «verificado» (com fonte: portal ou chamada de teste) ou «risco aceito» pelo dono. Lista na §3 desta fase, abaixo.
- Textos legais (condições gerais de venda, privacidade, devolução e cancelamento, identificação do vendedor, cookies) revistos por jurista para o **país piloto**. O livro de reclamações é verificado por país (PT tem exigência própria; outros países **[confirmar com jurista]**).
- Enquadramento fiscal com contabilista: IVA do país piloto (D4), regime para vendas à UE (D32), software de faturação (D33).
- Memorando fiscal multi-jurisdição (não é parecer de implementação): lista de regimes para as Ondas 2 a 5 e o que cada um exige **[confirmar com contabilista]**.
- **CMS fechado** (gate da loja), com os critérios abaixo.

**Critérios do gate CMS (G1 a G7).** Origem: [site-sem-fallback §5 e §7](site-sem-fallback-estatico.md) e [cms-dynamic §16](cms-dynamic-architecture.md).

- **G1 · Verificações ao publicar.** As verificações da [site-sem-fallback §6](site-sem-fallback-estatico.md) estão implementadas: campo obrigatório vazio em página de sistema bloqueia; montra vazia no catálogo bloqueia; primeira publicação sem blocos visíveis bloqueia.
- **G2 · Falha segura testada.** Testes de contrato e de componentes da [site-sem-fallback §5 (etapa 4)](site-sem-fallback-estatico.md) passam. Sem versão publicada, `/` e `/catalog` respondem 503 com `noindex`; `robots.txt` bloqueia; `sitemap.xml` não lista URLs.
- **G3 · Imagens na Biblioteca.** Imagens de Início, personalizados, feiras e história estão na Biblioteca e escolhidas nos campos. O script de migração foi executado e conferido print a print. Nenhuma posição fica vazia por falta de ficheiro.
- **G4 · Vídeo das feiras decidido.** Decisão D23 tomada e aplicada.
- **G5 · Publicação real.** Pelo menos uma publicação feita em produção, com pré-visualização igual ao site público.
- **G6 · Papéis testados.** Testes manuais com um papel sem `site.publish` e outro sem `site.view`, como pede [cms-site §16](cms-site.md). Teste feito no navegador e contra a base de dados, não só por compilação.
- **G7 · Dependências limpas.** Dependências do CMS instaladas e travadas (`bun.lock` atualizado com o Tiptap, conforme [cms-dynamic §16](cms-dynamic-architecture.md)). O desvio de ordem (A1) fica registado nos documentos de CMS.

**Itens Gelato a confirmar nesta fase** (copiados do doc de proposta §4, para validação no portal ou em teste): estrutura e obtenção do `productUid`; **lista de destinos por produto** (E1); endpoint de cotação com portes e prazo por destino; campos obrigatórios do pedido; autenticação do webhook; lista completa de eventos e se o tracking tem evento próprio; regras de cancelamento; requisitos e tempo de acesso do ficheiro por URL; custo por chamada e limites de uso; regra de produção por hub e de divisão de pedido.

**Fora de escopo**
- Código de produção da loja ou das integrações. Só um teste de conexão em modo de teste.
- Novos componentes de loja no CMS (página de produto, carrinho, checkout, seletor de país): entram na Fase 3, com o próprio planejamento.
- Parecer final de impostos de cada onda. Nesta fase só o memorando e o regime do país piloto.

**Dependências:** D1 a D5, D12, D20, D22, D23, D24, D26, D27 a D33; jurista; contabilista; conta Stripe; conta Gelato.

**Histórias de usuário**

- **US0.1 · Dono registra as decisões.** Como dono, quero responder as decisões bloqueantes por escrito, para que as fases seguintes tenham premissas fechadas.
  - Critérios de aceitação:
    - A tabela da §6 mostra cada decisão como «decidida» ou «em aberto», com data.
    - Nenhuma fase começa com decisão bloqueante em aberto.
- **US0.2 · Equipe tem as contas de teste.** Como equipe técnica, quero contas de teste da Stripe e da Gelato, para validar as integrações antes de qualquer cobrança real.
  - Critérios de aceitação:
    - As chaves ficam como segredos do servidor, nunca em código, nunca com prefixo público.
    - Uma varredura do repositório não encontra chaves (verificação feita pelo security-analyst).
- **US0.3 · Contrato e cobertura Gelato verificados.** Como equipe técnica, quero cada item **[confirmar]** verificado, para que as fases 1 e 4 não partam de suposições.
  - Critérios de aceitação:
    - Cada item da lista acima tem fonte (portal ou teste) ou é registado como risco aceito pelo dono.
    - Para o país piloto, E1 está cumprido: produtos da oferta com destino confirmado.
- **US0.4 · Textos legais revistos.** Como dono, quero textos legais revistos por jurista para o país piloto, para publicá-los antes de vender.
  - Critérios de aceitação:
    - Condições gerais, privacidade e política de devolução têm parecer registado para o país piloto.
    - A exceção do personalizado ao direito de livre resolução tem parecer escrito ([confirmar com jurista]).
    - Idioma dos textos decidido para o país piloto (D20).
- **US0.5 · CMS fechado.** Como dono, quero o CMS fechado antes de a loja existir, para que o site não dependa de conteúdo incompleto.
  - Critérios de aceitação:
    - G1 a G7 cumpridos, com evidência anexada a cada um.
- **US0.6 · Memorando fiscal.** Como dono, quero saber quais regimes fiscais cada onda exige, antes de decidir a ordem.
  - Critérios de aceitação:
    - Memorando com regime por região (UE via OSS, Reino Unido, EUA, Canadá) e o que é [confirmar] ou decisão do contabilista.
    - Nenhum país é marcado como aberto por causa do memorando.

**Riscos**
- Publicar com a Biblioteca incompleta deixa o site sem imagens ([site-sem-fallback §9](site-sem-fallback-estatico.md)). Mitigação: G3 e G5.
- Parecer jurídico demora mais que a fase técnica. Mitigação: textos entram como critério de publicação da Fase 3, não de início da Fase 1.
- Contrato Gelato diferente do descrito, ou cobertura menor do que o esperado. Mitigação: US0.3 antes da Fase 1; mercado piloto escolhido só depois de E1.

**Definição de pronto:** decisões bloqueantes registradas; contas de teste em funcionamento; cobertura do piloto confirmada; contrato Gelato confirmado ou risco aceito; textos legais do piloto em revisão ou aprovados; memorando fiscal entregue; G1 a G7 cumpridos.

**Decisões do dono antes:** D1, D2, D3, D4, D5, D6, D7, D12, D20, D22, D23, D24, D26, D27, D28, D31, D32, D33.

---

### Fase 1 · Catálogo de produção Gelato e infraestrutura de mercados

**Objetivo.** Saber, antes de vender, o que cada variação autoral custa para produzir e entregar em cada destino, se o ficheiro serve para a impressão, e ter os mercados como configuração que a equipe liga e desliga.

**Valor.** Sem custo cotado e ficheiro validado, qualquer preço pode dar prejuízo, e a falha só aparece depois da venda. Sem mercado como configuração, cada país novo vira fase de código. Esta fase é a base da margem (M3), da qualidade (M5) e da liberação por país (§1.1).

**Escopo incluído**
- Mapear variação autoral a um produto Gelato (identificador de produto da Gelato).
- Mostrar o custo cotado por destino, com data da cotação.
- Cadastro de **mercados**: país, moeda, idioma, estado (§1.1), preço e margem mínima por mercado (D18).
- Margem mínima: a ativação de uma variação para venda em um mercado é verificada contra custo do destino + portes + taxa do gateway + margem mínima. Aplicada por mercado.
- Especificação de ficheiro por variação (dimensões, margens, orientação).
- Gerar o ficheiro de impressão a partir do original privado, com validação de resolução e proporção.
- Cotação de portes e prazo para cada destino habilitado (D3). Destino sem cotação não aceita compra.
- Regra de produção por hub: a variação indica em quais países é produzida; destino fora desses países é recusado ou tratado como caso à parte (D31).
- Variações de produção externa não têm stock (regra de [Stock](../modulos/stock.md)).
- Ligar e desligar mercado sem deploy, com registo (§1.1, D37).

**Fora de escopo**
- Envio de pedido à Gelato (Fase 4).
- Checkout, carrinho, pagamento (Fases 2 e 3).
- Produtos que não são print (t-shirts, ímanes, postais), D13.
- Personalizados (Fase 5).
- Abrir mais de um mercado antes da aprovação do piloto (Fase 6). Infraestrutura suporta vários; o uso começa pelo piloto.

**Dependências:** Fase 0 (contas, cobertura Gelato, D1 a D4, D27 a D29); D11 (ficheiro); D12 (plano); D17 (separação de fornecimento); D18 (margem por mercado); D37 (controle de liberação).

**Histórias de usuário**

- **US1.1 · Mapear variação.** Como equipe, quero ligar uma variação autoral a um produto Gelato, para que o sistema saiba o que produzir.
  - Critérios de aceitação:
    - Só aceita um produto válido no ambiente de teste.
    - A variação mostra o produto escolhido, os destinos em que é produzido e permite trocá-lo antes de qualquer venda.
    - Variação sem mapeamento não pode ser marcada como vendável online.
- **US1.2 · Ver custo cotado por destino.** Como gestor, quero ver o custo cotado com data, para decidir o preço com base no que a Gelato cobra para cada destino.
  - Critérios de aceitação:
    - Custo desconhecido aparece como «Por apurar», nunca como zero ([Custos](../modulos/custos.md)).
    - Custo visível só com `costs.view`.
    - Cada nova cotação fica registada com data, destino, valor antigo e valor novo.
- **US1.3 · Margem mínima por mercado.** Como gestor, quero que o sistema impeça vender abaixo da margem mínima em cada país, para não perder dinheiro por venda.
  - Critérios de aceitação:
    - Ativar uma variação para venda em um mercado com preço abaixo de custo + portes + taxa do gateway + margem mínima é **bloqueado** (D18).
    - O bloqueio mostra o valor que faltou e o mercado.
    - Alterar o preço aplica-se só a novas vendas ([Variações](../modulos/variacoes.md)).
- **US1.4 · Ficheiro de impressão válido.** Como equipe, quero gerar o ficheiro de impressão a partir do original, para que a Gelato imprima com qualidade.
  - Critérios de aceitação:
    - O ficheiro tem a resolução e a proporção da especificação da variação.
    - Original pequeno demais gera recusa com motivo, sem gerar ficheiro fraco.
    - O original privado nunca fica acessível ao público.
    - O ficheiro fica associado à variação e à versão do original.
- **US1.5 · Portes e prazo por destino.** Como gestor, quero ver o porte e o prazo estimados para cada destino habilitado, para definir a política de portes com dados reais.
  - Critérios de aceitação:
    - Para cada mercado habilitado, a cotação devolve preço e prazo.
    - Variação sem cotação para um destino não aceita esse destino.
    - Prazo mostrado é estimativa, não promessa.
- **US1.6 · Ligar e desligar mercado.** Como equipe com a permissão própria, quero ligar ou desligar um país no ERP, sem deploy, para abrir ou fechar a venda por país.
  - Critérios de aceitação:
    - Só ativa o mercado quando os critérios E1 a E11 estão marcados como cumpridos, com evidência.
    - Mudança de estado fica registada com autor, data e motivo.
    - Desligar não altera pedidos já pagos.
- **US1.7 · Mercado sem cobertura.** Como visitante de um país fechado, quero saber que a loja ainda não envia para o meu país, sem erro.
  - Critérios de aceitação:
    - País fechado mostra aviso e, se D36 permitir, lista de espera com consentimento.
    - Nenhum preço de compra aparece para país fechado.

**Riscos**
- Cotação da Gelato muda sem aviso e a margem diminui. Mitigação: data da cotação por destino; alerta de variação de custo (doc de proposta §12).
- Produto não produzido no destino pretendido. Mitigação: regra de produção por hub; destino recusado com motivo (E1).
- Ficheiro com resolução insuficiente gera reclamação (M5). Mitigação: validação na geração; recusa de publicar variação sem ficheiro válido.
- Preço de referência sem portes gera margem errada. Mitigação: portes entram no cálculo de margem (D3, E3).
- Mercado ligado sem critérios cumpridos. Mitigação: US1.6 só liga com evidência.

**Definição de pronto:** duas variações reais mapeadas; custo cotado com data por destino; ficheiro gerado e validado; cotação de portes para o destino piloto; mercado piloto configurado e validado; ligar e desligar testados; testes de margem por mercado e de ficheiro passam.

**Decisões do dono antes:** D1, D2, D3, D4, D11, D12, D13, D17, D18, D28, D29, D31, D37.

---

### Fase 2 · Pagamento no ERP (Stripe), multi-moeda e métodos por mercado

**Objetivo.** Receber pagamento online de uma ordem de serviço existente, na moeda e com o método do mercado, com reconciliação automática, antes de abrir a loja ao público.

**Valor.** O primeiro dinheiro online entra por canal automático, com o ciclo completo testado (pagar, confirmar, reembolsar) em moeda e método reais. Também permite cobrar OS existentes por link, o que serve o piloto de personalizados (ver §4).

**Escopo incluído**
- Link de pagamento para uma OS confirmada, com valor igual ao saldo devido no momento, na moeda do mercado.
- **Métodos por mercado** (D39): cartão e carteiras (Apple Pay, Google Pay, Link) em todos os mercados habilitados; SEPA Direct Debit, iDEAL, Bancontact e outros locais da Europa conforme o país; MB WAY **somente** para clientes de Portugal; Multibanco conforme D7; ACH e Interac para EUA e Canadá conforme aplicável. Disponibilidade por país e por conta **[confirmar]** em cada página de método.
- **3DS e SCA** (autenticação forte na UE e no Reino Unido) tratados pelo gateway; o fluxo não pode ser desligado pela equipe **[confirmar]**.
- **Moeda de apresentação** = moeda do mercado (D29). Estados pendente e expirado visíveis na OS.
- Confirmação por evento assinado do gateway, que cria o recebimento sozinho.
- Reembolso total ou parcial pelo ERP, **na moeda original** do recebimento, executado pelo gateway e confirmado por evento.
- Taxas de conversão e taxas por método e moeda registadas como custo por venda (E3).
- Alerta de disputa (sem fluxo de resposta; isso é Fase 5).
- Movimentos do gateway imutáveis, com referência externa.

**Fora de escopo**
- Carrinho, checkout público e página de obrigado (Fase 3).
- Envio à Gelato (Fase 4).
- Pix e outros métodos de LATAM (D34).
- Cripto e métodos sem parecer (Fase 7, se houver demanda).

**Dependências:** Fase 0 (conta Stripe, D6, D7, D39); aprovação das alterações de regra de [Pagamentos](../modulos/pagamentos.md) e [Vendas](../modulos/vendas.md) (D22, D26); D29 (moedas).

**Histórias de usuário**

- **US2.1 · Gerar link de pagamento na moeda do mercado.** Como equipe, quero enviar um link de pagamento de uma OS confirmada ao cliente, na moeda certa.
  - Critérios de aceitação:
    - O valor é o saldo devido no servidor, na moeda do mercado; o valor enviado pelo navegador é ignorado.
    - Pagamento acima do saldo devido é recusado.
    - Gerar novo link torna o anterior inválido.
    - O link expira; o prazo fica visível.
- **US2.2 · Pagamento vira recebimento.** Como financeiro, quero que o pagamento confirmado vire recebimento sem digitação.
  - Critérios de aceitação:
    - Evento sem assinatura válida é rejeitado e registado.
    - O mesmo evento recebido duas vezes não gera dois recebimentos (teste de reenvio).
    - O recebimento mostra origem (gateway), moeda, valor e referência externa.
- **US2.3 · Pagamento pendente não conta.** Como financeiro, quero que um pagamento ainda não confirmado não entre no recebido, para não contar dinheiro que não chegou.
  - Critérios de aceitação:
    - Pendente aparece como pendente, não como recebido ([Pagamentos](../modulos/pagamentos.md): «uma intenção de pagamento não aumenta R»).
    - Pagamento expirado libera o link e mantém a OS como estava.
- **US2.4 · Métodos certos em cada país.** Como cliente, quero ver só os métodos que funcionam no meu país.
  - Critérios de aceitação:
    - MB WAY não aparece para cliente fora de Portugal.
    - Cada método do país piloto foi testado em modo de teste.
    - Método indisponível no país não é oferecido ao cliente.
- **US2.5 · Reembolso pelo ERP.** Como financeiro, quero reembolsar total ou parcialmente pelo ERP, na moeda original, para não usar o painel do gateway.
  - Critérios de aceitação:
    - Não excede o recebido líquido, na moeda original.
    - Exige `payments.refund` (ação proposta em [Pagamentos](../modulos/pagamentos.md)).
    - O reembolso só entra como efetivo depois da confirmação do gateway. Falha do gateway não altera o saldo.
- **US2.6 · Movimentos imutáveis.** Como financeiro, quero que movimentos do gateway não possam ser editados, para manter a conciliação confiável.
  - Critérios de aceitação:
    - Correção é feita por estorno de registo com motivo, nunca por edição.
    - O movimento mostra `external_ref`.

**Riscos**
- Webhook perdido ou repetido: duplica ou não registra. Mitigação: registo de eventos com identificador único; reprocessamento; alerta de pagamento sem recebimento.
- Duplicidade com registo manual (ex.: a equipe lança o mesmo MB WAY à mão). Mitigação: movimentos do gateway não se registam manualmente.
- Disputa de cartão (chargeback) sem evidências. Mitigação: alerta na Fase 2; fluxo de resposta na Fase 5.
- Câmbio e taxa de conversão corroem a margem. Mitigação: E3 e M3 por mercado; revisão de preço por moeda.

**Definição de pronto:** pagamento de OS de teste por cartão e por MB WAY cria recebimento sem intervenção; reenvio do webhook não duplica; reembolso parcial na moeda original reflete-se em Pagamentos; 3DS testado; testes do webhook passam.

**Decisões do dono antes:** D6, D7, D26, D29, D39.

---

### Fase 3 · Loja internacional, por mercado habilitado

**Objetivo.** Um visitante compra um print autoral de ponta a ponta, no idioma, na moeda e com os impostos do seu país, sem intervenção da equipe antes da produção. Países não habilitados não vendem.

**Valor.** Canal de venda sempre aberto para o produto mais simples, em cada país liberado. Tira do WhatsApp as compras que não precisam de conversa.

**Escopo incluído**
- **Seletor de país, idioma e moeda.** Mostra só mercados habilitados. Para país fechado, aviso e lista de espera (D36). Idioma e moeda do seletor seguem D20 e D29.
- Página de produto com preço final e variações compráveis no mercado escolhido.
- **Impostos e custo de importação transparentes**: o checkout mostra o que o cliente paga, incluindo imposto e, quando o modelo for DAP, duties e taxas de importação (D31). Estimativa claramente marcada, se o valor final depender da alfândega.
- Carrinho anónimo, recuperável no mesmo navegador. Carrinho pertence a um mercado; trocar de país pede confirmação e recalcula.
- Checkout: morada estruturada e validada pelo país, portes e prazo estimado, aceite explícito de termos (no idioma do mercado), pagamento por link do gateway (Stripe Checkout hospedado, conforme doc de proposta §6.4).
- Bloqueio de checkout para destino não habilitado, feito pelo servidor.
- Página de obrigado e e-mail de confirmação; o pedido só é confirmado após o evento do pagamento.
- Acompanhamento do pedido pelo link (acesso definido em D9).
- Pedido da loja entra no ERP como OS de origem «site», com os três indicadores separados, e com mercado e moeda registados. Entra na fila «pago, a produzir».
- Fatura emitida por venda conforme D33 e o regime do país.
- Textos de sistema do checkout e páginas de loja editáveis no CMS, por idioma. Os componentes de loja são **novos** no CMS e seguem o registo de componentes de [cms-dynamic](cms-dynamic-architecture.md).
- SEO internacional básico: endereço por idioma e `hreflang` conforme D20 e D23; título, descrição e endereço canónico de cada página de produto; sitemap só com páginas publicadas e habilitadas.
- Eventos de funil por mercado (US3.10).
- Cookies e consentimento conforme o país (D21).

**Fora de escopo**
- Envio automático à Gelato (Fase 4B).
- Personalizados na loja (Fase 5).
- Cupons, descontos e promoções (D24).
- Contas de cliente (D8).
- Mercados fora do piloto antes da aprovação do piloto (Fase 6).

**Dependências:** Fases 1 e 2; Fase 0 (gate CMS, termos do piloto, IVA, faturação); D8, D9, D20, D21, D23, D29, D31, D33, D35, D36.

**Histórias de usuário**

- **US3.1 · Escolher país e ver preço final.** Como cliente, quero escolher meu país e ver o preço final, para saber quanto pago antes de comprar.
  - Critérios de aceitação:
    - Só aparecem mercados habilitados.
    - Preço final aparece conforme D4 (IVA incluído ou separado, por região).
    - Variação sem mapeamento Gelato ou sem cotação para o destino não aparece como comprável.
    - Prazo de produção aparece como estimativa.
- **US3.2 · Carrinho.** Como cliente, quero um carrinho que não perca o que escolhi.
  - Critérios de aceitação:
    - O carrinho continua no mesmo navegador até expirar.
    - O preço é recalculado no servidor a cada carregamento, na moeda do mercado.
    - Se o preço mudou entre adicionar e pagar, o cliente é avisado antes de pagar.
    - Trocar de país pede confirmação e recalcula o carrinho.
    - Quantidade máxima por item definida pelo dono antes da Fase 3 (valor não proposto aqui).
- **US3.3 · Morada, portes e impostos.** Como cliente, quero ver o valor final com portes e impostos antes de pagar.
  - Critérios de aceitação:
    - Morada estruturada, validada pelo país.
    - País não habilitado não passa do checkout; o servidor recusa mesmo se o navegador enviar outro destino.
    - Total mostrado = total cobrado (teste automático).
    - Custo de importação e impostos aparecem conforme D31, com a parte estimada claramente marcada.
- **US3.4 · Aceite de termos no idioma do país.** Como cliente, quero saber as condições antes de pagar, no meu idioma.
  - Critérios de aceitação:
    - Aceite explícito, sem caixa pré-marcada.
    - Versão dos termos, idioma e data do aceite ficam registados.
    - Sem aceite, o pagamento não começa.
    - Para autorais, o direito de livre resolução (quando aplicável ao país) fica visível antes do pagamento ([confirmar com jurista]).
- **US3.5 · Pagar e receber confirmação.** Como cliente, quero pagar sem sair da expectativa de confirmação.
  - Critérios de aceitação:
    - A página de obrigado mostra «a confirmar pagamento» até o evento do gateway chegar; não mostra «pedido confirmado» antes disso.
    - E-mail de confirmação só depois do pagamento confirmado, no idioma do pedido.
    - Pagamento falhado devolve o cliente ao carrinho com os itens.
- **US3.6 · Acompanhar pedido.** Como cliente, quero ver o estado do meu pedido de qualquer país.
  - Critérios de aceitação:
    - O link do e-mail leva à página de acompanhamento, com o acesso definido em D9.
    - A página mostra pagamento e produção, sem dados internos (regra de [acompanhamento](../modulos/encomendas-acompanhamento-cliente.md)), e no idioma do pedido.
- **US3.7 · Equipe vê a fila.** Como equipe, quero ver os pedidos pagos que ainda vão à produção, por mercado.
  - Critérios de aceitação:
    - Pedido da loja aparece como OS de origem «site», com mercado e moeda.
    - Pagamento, trabalho e entrega são indicadores separados.
- **US3.8 · Fatura da venda.** Como cliente e como dono, quero a fatura de cada venda conforme o regime do país.
  - Critérios de aceitação:
    - Fatura emitida conforme D33 e o regime do país ([confirmar com contabilista]).
    - Numeração sem lacunas ([confirmar regra]).
    - Cliente recebe a fatura por e-mail, se D33 permitir.
- **US3.9 · Páginas encontráveis por idioma.** Como dono, quero que as páginas de produto sejam encontráveis por busca no idioma certo.
  - Critérios de aceitação:
    - Cada página de produto publicada tem título, descrição e endereço canónico.
    - Páginas com idioma próprio têm `hreflang` correto (seo-specialist).
    - O sitemap lista só páginas publicadas e de mercados habilitados.
    - Sem versão publicada, o site continua em 503 (regra de [site-sem-fallback](site-sem-fallback-estatico.md)).
- **US3.10 · Funil medido por mercado.** Como dono, quero saber onde o cliente desiste em cada país.
  - Critérios de aceitação:
    - Eventos definidos e enviados: visualização de produto, adição ao carrinho, início do checkout, pagamento confirmado, com o mercado.
    - Coleta respeita o consentimento do país (D21).
- **US3.11 · Seletor de idioma e país sem armadilha.** Como visitante, quero trocar de país e de idioma sem perder o que vi.
  - Critérios de aceitação:
    - Trocar de idioma mantém o produto em que estou quando existe no outro idioma.
    - O seletor não mostra idioma ou país que a loja não oferece.

**Riscos**
- Abandono no checkout por preço, impostos ou custo de importação inesperados. Mitigação: total e imposto visíveis antes da morada final; teste de conversão por mercado na Fase 6.
- Preço do site diverge do ERP (o CMS já avisa «preço desatualizado»). Mitigação: preço do checkout vem sempre do ERP, por mercado.
- Fraude de cartão, mais alta em compras internacionais. Mitigação: limites de tentativas; alerta de valor anómalo; regra de risco do gateway [confirmar] (doc de proposta §9.1).
- Termos incompletos ou no idioma errado. Mitigação: G/US0.4 antes desta fase, por mercado.
- Conteúdo duplicado entre idiomas e países (SEO). Mitigação: `hreflang` e endereços por idioma (US3.9).

**Definição de pronto:** compra de teste de ponta a ponta no mercado piloto em modo de teste; país fechado bloqueado pelo servidor; total mostrado = cobrado; impostos e importação mostrados conforme D31; sem aceite, sem pagamento; webhook controla a confirmação; fatura emitida; SEO internacional básico verificado; Fase 0 concluída.

**Decisões do dono antes:** D1, D2, D4, D5, D8, D9, D16, D20, D21, D23, D24, D26, D29, D31, D33, D35, D36.

---

### Fase 4A · Produção assistida (MVP)

**Objetivo.** A equipe envia um pedido pago à Gelato com um clique, com bloqueios que impedem o erro mais caro (produzir sem pagamento, ou produzir duas vezes), e acompanha a entrega em cada destino.

**Valor.** Põe a produção em marcha sem automação de webhooks da Gelato, que é o trecho mais arriscado e o menos verificado. Também mede o volume, os estados e as entregas reais por país antes de automatizar.

**Escopo incluído**
- Botão «Enviar à Gelato» na OS, com bloqueios: pagamento confirmado, morada completa, variação mapeada para o destino, ficheiro válido, mercado habilitado.
- Um pedido Gelato por OS. Reenvio só depois de a equipe confirmar, na Gelato, que o anterior falhou.
- Lista de pedidos pagos e não enviados, com idade do pedido e mercado.
- Estado de bloqueio com motivo quando a Gelato recusa.
- Tracking colado pela equipe, com e-mail ao cliente no idioma do pedido.
- **Entrega por destino:** registo de entrega falhada e de retenção aduaneira, com ação da equipe (nova tentativa, correção de morada, devolução).
- Cancelamento na Gelato antes da produção, confirmado manualmente pela equipe.

**Fora de escopo**
- Webhooks da Gelato (Fase 4B).
- Envio automático (Fase 4B).
- Reembolso automático por recusa da Gelato (decisão caso a caso).
- Resolver alfândega de terceiros (a equipe acompanha e comunica).

**Dependências:** Fase 3 (fila e OS da loja); Fase 1 (mapeamento e ficheiro por destino); Fase 2 (estado de pagamento); D11, D12, D16, D35, D38.

**Histórias de usuário**

- **US4A.1 · Enviar pedido pago.** Como equipe, quero enviar um pedido pago à Gelato, para que seja produzido no destino certo.
  - Critérios de aceitação:
    - O botão fica desativado sem pagamento confirmado, com o motivo na tela.
    - Mercado não habilitado ou destino sem produção confirmada bloqueia o envio com motivo.
    - Clique duplo ou reenvio acidental não cria segundo pedido na Gelato.
    - Referência do pedido Gelato = identificador da OS.
- **US4A.2 · Ver pagos e não enviados.** Como equipe, quero ver o que está pago e parado, por mercado.
  - Critérios de aceitação:
    - Lista ordenada por idade.
    - Alerta visível para pedido parado além do limite (proposta: 1 dia útil, D18 ou decisão operacional).
- **US4A.3 · Tratar recusa da Gelato.** Como equipe, quero corrigir e reenviar um pedido recusado, sem perder o histórico.
  - Critérios de aceitação:
    - A OS mostra indicador «bloqueada» com motivo e data.
    - Corrigir morada ou ficheiro e reenviar é possível; o histórico do primeiro envio fica visível.
    - Nenhum reembolso é disparado automaticamente.
- **US4A.4 · Aviso de envio.** Como cliente, quero saber quando o pedido saiu, com o código de rastreio.
  - Critérios de aceitação:
    - E-mail enviado quando a equipe marca o envio com tracking, no idioma do pedido.
    - Tracking aparece na página de acompanhamento.
- **US4A.5 · Entrega falhada ou alfândega retida.** Como equipe, quero tratar entrega falhada e retenção aduaneira sem perder o pedido.
  - Critérios de aceitação:
    - Estado «entrega com problema» com motivo, data e transportadora.
    - Ações possíveis: nova tentativa, correção de morada, devolução conforme D35; cada ação fica registada.
    - Cliente é avisado no idioma do pedido com o próximo passo.
- **US4A.6 · Cancelar antes da produção.** Como equipe, quero cancelar na Gelato quando o cliente desiste antes da produção.
  - Critérios de aceitação:
    - Cancelamento só é permitido se a equipe confirma o estado na Gelato.
    - Reembolso total fica registado como pendência ou executado conforme Fase 2.

**Riscos**
- Operação manual lenta com volume alto. Mitigação: volume limitado pelo teto do piloto (D38); 4B entra com dados.
- Erro de digitação na morada. Mitigação: dados copiados do pedido, nunca digitados de novo.
- Pagamento confirmado mas pedido esquecido. Mitigação: lista de pagos e não enviados e alerta (US4A.2).
- Entregas falhadas e alfândega retida crescem com cada país. Mitigação: métrica M5 por mercado; pausar o mercado se passar do limite.

**Definição de pronto:** pedido de teste enviado com um clique no mercado piloto; bloqueio sem pagamento confirmado testado; bloqueio por destino não produzido testado; reenvio após falha simulada testado; e-mail de envio com tracking testado; entrega falhada registada.

**Decisões do dono antes:** D11, D12, D16, D35, D38.

---

### Fase 4B · Produção automática

**Objetivo.** O pedido segue sozinho depois do pagamento, e os estados, o tracking e as exceções de entrega chegam sem intervenção humana.

**Valor.** Reduz tempo até produção e erro humano, sobretudo quando há vários países. Só faz sentido com 4A rodando e com dados reais de erro.

**Gate de entrada.** 4A em uso por período definido pelo dono (proposta: 4 semanas), com zero envios duplicados e zero pedidos pagos não enviados sem motivo registado, no mercado piloto.

**Escopo incluído**
- Envio automático após o evento de pagamento, com idempotência.
- Webhooks da Gelato para estados, tracking e exceções de entrega (mecanismo de autenticação **[confirmar]**).
- Mapeamento de estados da Gelato para os indicadores da OS (doc de proposta §4.2, com as correções A2 e A3).
- Reenvio e cancelamento pelo ERP.
- Alertas de pedido pago e não enviado, de falha de envio, de entrega com problema e de evento desconhecido.
- Reprocessamento de eventos e histórico.

**Fora de escopo**
- Personalizados (Fase 5). Personalizados continuam com envio manual, após aprovação da arte.

**Dependências:** Fase 4A em uso; webhooks da Gelato verificados (Fase 0); D11, D12.

**Histórias de usuário**

- **US4B.1 · Envio automático.** Como dono, quero que o pedido pago vá sozinho para a produção.
  - Critérios de aceitação:
    - Evento de pagamento repetido não cria segundo pedido.
    - Falha de envio gera alerta e nova tentativa conforme regra definida.
    - Mercado pausado ou desligado não envia novos pedidos.
- **US4B.2 · Estados refletidos.** Como equipe, quero ver o estado real da Gelato sem consultar o painel dela.
  - Critérios de aceitação:
    - Cada estado da Gelato mapeado para um indicador da OS.
    - Evento fora de ordem não faz o estado voltar (ex.: «entregue» não volta a «enviado»).
    - Evento desconhecido é registado sem quebrar o processamento.
- **US4B.3 · Avisos ao cliente.** Como cliente, quero saber em que ponto está o meu pedido, sem receber aviso duplicado, no meu idioma.
  - Critérios de aceitação:
    - Um e-mail por marco (produção, envio, entrega, exceção de entrega).
    - Nenhum marco é enviado duas vezes.
- **US4B.4 · Reprocessar e ver histórico.** Como equipe, quero reprocessar um evento falhado e ver o que aconteceu.
  - Critérios de aceitação:
    - Reprocessar um evento já processado não altera o resultado.
    - O histórico mostra eventos recebidos, processados e falhados.

**Riscos**
- Webhook sem autenticação verificada. Mitigação: validar o mecanismo antes da Fase 4B; rejeitar sem validação.
- Estados fora de ordem. Mitigação: US4B.2.
- Perda de eventos. Mitigação: reprocessamento e alerta de pagado e não enviado.

**Definição de pronto:** compra de teste termina em «entregue» sem intervenção, no mercado piloto; eventos repetidos e fora de ordem tratados; alertas testados.

**Decisões do dono antes:** D12 (plano Gelato, para o volume da automação), gate de entrada.

---

### Fase 5 · Personalizados e pós-venda internacionais

**Objetivo.** Vender personalizados online com arte aprovada antes da produção, e tratar devolução, reimpressão, alfândega e disputa, inclusive quando o cliente está em outro país.

**Valor.** Personalizado é uma das duas ofertas e o cliente P2 precisa de um caminho de pagamento claro. Pós-venda protege margem e reputação, e em vários países é onde a regra legal muda.

**Escopo incluído**
- Pedido de personalizado do site (`site_custom_requests`) → orçamento na OS → aceite → pagamento por link (total ou sinal, D10) → criação da arte → aprovação do cliente.
- Envio à Gelato só com aprovação da arte **e** pagamento suficiente (regra do doc de proposta §3.2).
- Alteração de arte depois da aprovação invalida a aprovação e bloqueia o envio.
- Cancelamento antes da produção (regra D16).
- Devolução de autorais dentro do prazo legal do país (D14, D35).
- Reimpressão por defeito de produção (D15), com reimpressão no destino ou no hub mais próximo, conforme a Gelato (**[confirmar]**).
- Alfândega retida e entrega falhada entre países: ação da equipe e custo de reenvio (D31, D35).
- Disputa: alerta com evidências (morada, tracking, e-mail, aprovação de arte) e prazo de resposta visível.
- Suporte no idioma do cliente, com resposta-modelo aprovada por idioma (E9).
- Livro de reclamações, se aplicável ao país ([confirmar com jurista]).

**Fora de escopo**
- Devolução automática pela Gelato (depende do contrato, Fase 0).
- Seguro de transporte.
- Personalizados em múltiplos produtos ao mesmo tempo.
- Personalizados em países cujo regime de exceção não esteja confirmado por jurista.

**Dependências:** Fases 2, 4A e 4B; D10, D14, D15, D16, D31, D35; parecer jurídico sobre a exceção do personalizado por país.

**Histórias de usuário**

- **US5.1 · Pagar o personalizado.** Como cliente, quero pagar o orçamento que aceitei, na moeda do meu país.
  - Critérios de aceitação:
    - O valor do link é igual ao valor aceite.
    - Pagamento sem aceite do orçamento é bloqueado.
    - Orçamento aceite não muda sem nova versão e novo aceite.
- **US5.2 · Aprovar a arte.** Como cliente, quero aprovar a arte antes de ela ser produzida.
  - Critérios de aceitação:
    - Aprovação fica registada com versão, data e aceite.
    - Uma aprovação por versão.
- **US5.3 · Arte mudou.** Como equipe, quero que uma arte alterada não seja produzida com a aprovação antiga.
  - Critérios de aceitação:
    - Nova versão invalida a aprovação anterior.
    - Envio à Gelato fica bloqueado até nova aprovação.
- **US5.4 · Devolver autoral.** Como cliente, quero devolver um print autoral dentro do prazo do meu país.
  - Critérios de aceitação:
    - Pedido de devolução fica registado com data e motivo.
    - Reembolso segue a Fase 2; estado «devolução pedida» aparece na página de acompanhamento.
    - Prazo e custo de devolução são os do país (D35); personalizados não entram nesta regra quando a exceção for confirmada (D14).
- **US5.5 · Reimprimir por defeito.** Como cliente, quero uma reimpressão quando a produção falhou.
  - Critérios de aceitação:
    - Pedido exige descrição e foto do defeito.
    - Equipe aprova; reimpressão tem custo Gelato registado e não gera nova cobrança.
    - Reimpressão no mesmo destino, salvo decisão de D35.
- **US5.6 · Disputa.** Como equipe, quero ter as evidências do pedido quando há disputa, de qualquer país.
  - Critérios de aceitação:
    - Alerta com prazo de resposta visível.
    - Evidências (morada, tracking, e-mail, aprovação de arte) reunidas no pedido, sem busca manual.
- **US5.7 · Entrega entre países.** Como equipe, quero resolver entrega e alfândega de pedido internacional sem perder o cliente.
  - Critérios de aceitação:
    - Procedimento por tipo de exceção (entrega falhada, retenção, endereço inválido) com prazo de resposta.
    - Custo de reenvio registado e atribuído (cliente, marca ou Gelato, conforme D35).

**Riscos**
- Aprovação ambígua (cliente aprova sem ver a arte final). Mitigação: versão e aceite registados (US5.2).
- Exceção do personalizado não clara antes do pagamento, gerando contestação. Mitigação: texto visível antes do pagamento, por país (parecer jurídico, US3.4).
- Custo de reimpressão ou reenvio sem limite. Mitigação: D15, D35 e registo de custo.
- Regras de devolução diferentes por país geram reclamação. Mitigação: E8 por país antes de abrir.

**Definição de pronto:** personalizado de teste percorre o fluxo completo; alteração de arte após aprovação bloqueia o envio; devolução, reimpressão e exceção de entrega testadas, incluindo um caso fora do país piloto; parecer jurídico anexado por país.

**Decisões do dono antes:** D10, D14, D15, D16, D31, D35.

---

### Fase 6 · Lançamento do piloto (Onda 1) e otimização

**Objetivo.** Abrir o mercado piloto com teto de pedidos, medir conversão, margem e entrega com dados reais, e corrigir antes de abrir o próximo país.

**Valor.** Primeiras vendas reais com risco limitado. Preços, portes e prazos passam a ser revistos com custo real, por país, antes de qualquer expansão.

**Escopo incluído**
- Soft launch no mercado piloto, com público definido pelo dono e teto de pedidos (D38).
- Possibilidade de pausar a loja ou um país sem novo deploy, por permissão própria (D25, D37).
- Painel de conversão (M4), de margem real (M3) e de entrega (M5), por mercado.
- SEO internacional completo, se D23 antecipar a fase 6 do CMS.
- Testes de carga leves e revisão de monitorização.
- Revisão de preços, portes e prazos com custo real, por destino.

**Fora de escopo**
- Campanhas pagas e marketing automatizado.
- Abertura de outros países (Ondas 2 a 5, Fase 7).

**Gate de lançamento (checklist).** Faturação emitida em teste conforme D33; termos publicados no idioma do piloto; contas Stripe e Gelato em produção com chaves reais; monitorização ativa; alerta de pagado e não enviado ativo; plano de pausa testado; critérios E1 a E11 do piloto cumpridos com evidência.

**Gate de saída do piloto (para abrir a Onda 2).** Critérios de saída da Onda 1 (§1.1) cumpridos por um período definido pelo dono.

**Histórias de usuário**

- **US6.1 · Lançar com teto.** Como dono, quero abrir o piloto com limite de pedidos, para controlar o risco da operação.
  - Critérios de aceitação:
    - O teto é aplicado no servidor, por mercado.
    - Ao atingir o teto, o checkout mostra mensagem de pausa, sem erro.
- **US6.2 · Pausar mercado ou loja.** Como dono, quero pausar um país ou a loja inteira sem novo deploy.
  - Critérios de aceitação:
    - Pausa é feita por quem tem a permissão definida em D25.
    - Pausa bloqueia novos pagamentos e mantém os pedidos existentes.
- **US6.3 · Painel de conversão e margem por país.** Como dono, quero ver conversão, pedidos pagos e margem por período e por país.
  - Critérios de aceitação:
    - M4 calculada a partir dos eventos de US3.10.
    - M3 usa o valor faturado pela Gelato do destino, portes, taxa do gateway e conversão cambial.
    - Dados sem informação pessoal identificável.
- **US6.4 · Divergência de custo.** Como gestor, quero saber quando a fatura da Gelato foge da cotação.
  - Critérios de aceitação:
    - Divergência acima de um limite gera alerta, por destino.
- **US6.5 · Busca.** Como dono, quero que o catálogo seja indexado sem erros.
  - Critérios de aceitação:
    - Sitemap sem erros de rastreio.
    - Páginas de produto sem duplicação de endereço entre idiomas e países.

**Riscos**
- Lançamento com dados de teste misturados aos reais. Mitigação: separação de ambientes e checklist de lançamento.
- Conversão baixa sem diagnóstico. Mitigação: eventos de funil (US3.10) já definidos na Fase 3.
- Pressão para abrir o próximo país antes do gate de saída. Mitigação: critérios de saída (§1.1) como regra de produto.

**Definição de pronto:** primeira venda real acompanhada até a entrega no piloto; painel de conversão, margem e entrega por país ativo; alertas testados; decisão de revisão de preços e portes tomada; gate de saída da Onda 1 avaliado.

**Decisões do dono antes:** D25, D23, D21, D38.

---

### Fase 7 · Ondas de expansão (Ondas 2 a 5)

Substitui a antiga Fase 7 («expansão»). Não é uma fase de código. Cada país aberto nesta fase é **configuração e validação**: ligar o mercado (US1.6) depois de E1 a E11 cumpridos. Se um país precisar de método de pagamento, regra fiscal ou idioma que o produto ainda não suporta, isso entra no backlog como item próprio antes da abertura.

- **Onda 2 · UE via OSS.** Países da UE um a um, conforme cobertura Gelato, idioma e método (D32).
- **Onda 3 · Reino Unido.** Após parecer de IVA e importação (D32, D31) [confirmar].
- **Onda 4 · EUA.** Após parecer de sales tax e nexo econômico por estado [confirmar]. Abertura por estado quando necessário.
- **Onda 5 · Canadá.** Após parecer de GST/HST e taxas provinciais, e de exigências de Quebec [confirmar].
- **Fora da sequência:** LATAM e Brasil, só por decisão (D34). Pix, LGPD e fiscalidade brasileira.
- **Também fora:** produtos que não são print (D13), moedas além das dos mercados abertos (D29) e métodos sem parecer. Cupons e promoções só com revisão de tom (D24).
- **Segundo fornecedor de produção:** se a dependência de uma única Gelato virar risco, decisão separada (ver §7).

---

## 4. MVP internacional: corte recomendado

**Recomendação.** MVP = **Fase 0 → 1 → 2 → 3 → 4A → Onda 1 (piloto)**, para **print autoral**, em **um mercado piloto**, com a **arquitetura de mercados habilitados desde a Fase 1**. Abrir o segundo país é configuração e validação (Fase 7), não nova fase de código.

**Mercado piloto (recomendação, D28).** Portugal, pelos critérios abaixo. Só vale se E1 (cobertura Gelato) for confirmado para os produtos da oferta inicial:
- Uma jurisdição fiscal e um idioma para o piloto; regime de IVA do país conhecido pela equipe (E5, [confirmar com contabilista]).
- MB WAY é método real para o cliente (A14), reduzindo o atrito de pagamento no piloto.
- A equipe já opera ali. Alternativa: outro país da UE com produção Gelato confirmada para a oferta.

**Por que este corte**
1. **Vende de verdade e mede.** Com a Fase 3 o cliente paga sozinho; com a Fase 4A a produção começa sem depender de automação; com a Onda 1 o risco fica em um país.
2. **Não paga para um país que ainda não está pronto.** Mercados habilitados desde a Fase 1 evitam que a loja venda em um destino sem custo, sem imposto ou sem produção. Um país só liga com E1 a E11.
3. **Remove o risco mais caro.** Automação de produção é onde a marca pode pagar produção sem pagamento ou duplicar pedidos. Na 4A, a equipe aciona o envio, e o sistema bloqueia o que não pode ser enviado. Com a automação na 4B, o mesmo bloqueio continua.
4. **Não depende do que não foi verificado.** Webhooks da Gelato, tracking automático e lista de destinos por produto ficam para depois de confirmados (US0.3).
5. **Personalizados ficam fora da loja no MVP.** Exigem aprovação de arte, exceção legal por país ainda não confirmada e fluxo de devolução. O piloto pode vender personalizado por OS com link de pagamento da Fase 2, desde que a equipe envie à Gelato só depois da arte aprovada e registada. Isso é operação assistida, não loja.
6. **Faturação e textos legais são gates, não extras.** Sem elas, a primeira venda real não deve acontecer (A9), e cada país novo repete o gate.

**O que fica para depois**
- 4B (automação), Fase 5 completa (personalizados online e pós-venda internacional), Fase 6 completa (painéis por país, SEO internacional).
- Ondas 2 a 5 (Fase 7), uma de cada vez, cada uma com critério de entrada e saída.
- LATAM e Brasil, produtos fora de prints, moedas além das dos mercados abertos, cupons.

**Risco do corte.** Sem a Fase 4B, a equipe envia cada pedido manualmente, em todos os países. Com baixo volume no piloto, é aceitável. Se o volume subir antes da 4B, o gate de entrada da 4B vira prioridade. Abrir a Onda 2 antes de a Onda 1 sair não é recomendado, porque multiplica o trabalho manual.

**Alternativa mais estreita.** Se D33 exigir integração automática de faturação e o dono não aceitar emissão manual anexada, o MVP não deve ser lançado até essa integração existir. Não recomendo lançar sem faturação válida.

---

## 5. Backlog priorizado (MoSCoW)

Critério: **Must** = sem isso a venda real não acontece ou é ilegal/insegura; **Should** = necessário para o MVP ou para a abertura de país, mas com alternativa operacional; **Could** = melhora com dados; **Won't** = fora deste roadmap, por agora.

| ID | Item | Fase | Prioridade | Bloqueado por |
|---|---|---|---|---|
| B01 | Decisões bloqueantes registradas (D1 a D6, D12, D20, D22, D23, D27 a D29, D31 a D33) | 0 | Must | — |
| B02 | Gate CMS G1 a G7 | 0 | Must | — |
| B03 | Contas de teste Stripe e Gelato, segredos seguros | 0 | Must | B01 |
| B04 | Contrato Gelato verificado (itens [confirmar]) | 0 | Must | B03 |
| B05 | Cobertura Gelato dos produtos da oferta para o mercado piloto (E1) | 0 | Must | B04 |
| B06 | Textos legais do piloto revistos por jurista | 0 | Must | B01 |
| B07 | Enquadramento fiscal do piloto e memorando multi-jurisdição | 0 | Must | B01 |
| B08 | Mapear variação a produto Gelato, com destinos de produção | 1 | Must | B05 |
| B09 | Custo cotado por destino com data; «Por apurar» | 1 | Must | B08 |
| B10 | Cadastro de mercados (estado, moeda, idioma, preço, margem) | 1 | Must | B01 |
| B11 | Margem mínima por mercado bloqueia ativação | 1 | Must | B09, B10, D18 |
| B12 | Ficheiro de impressão validado | 1 | Must | B08, D11 |
| B13 | Cotação de portes e prazo por destino habilitado | 1 | Must | B05, D1, D3 |
| B14 | Ligar e desligar mercado sem deploy, com registo e critérios (US1.6) | 1 | Must | B10, D37 |
| B15 | Link de pagamento para OS confirmada, na moeda do mercado | 2 | Must | B03, D29 |
| B16 | Webhook assinado, idempotente, recebimento automático | 2 | Must | B15 |
| B17 | Pagamento pendente não conta como recebido | 2 | Must | B16 |
| B18 | Métodos por mercado (MB WAY só PT) e 3DS/SCA testados | 2 | Must | B15, D39 |
| B19 | Reembolso total e parcial na moeda original | 2 | Must | B16, D26 |
| B20 | Movimentos imutáveis e conciliação por moeda | 2 | Must | B16 |
| B21 | Seletor de país, idioma e moeda, com só mercados habilitados | 3 | Must | B14, D20, D29 |
| B22 | Catálogo público com preço por mercado e variações compráveis | 3 | Must | B09, B11, D4 |
| B23 | Carrinho com preço recalculado no servidor, por mercado | 3 | Must | B22 |
| B24 | Checkout: morada, portes, impostos e importação mostrados, total, aceite de termos | 3 | Must | B13, B23, B06, D31 |
| B25 | Bloqueio de checkout para destino não habilitado, pelo servidor | 3 | Must | B14, B24 |
| B26 | Confirmação só após evento de pagamento | 3 | Must | B16, B24 |
| B27 | Fatura por venda conforme regime do país | 3 | Must | B07, D33, B26 |
| B28 | Pedido da loja na fila como OS de origem «site», com mercado e moeda | 3 | Must | B26 |
| B29 | Acompanhamento do pedido pelo link, no idioma do pedido | 3 | Must | D9, B28 |
| B30 | Envio à Gelato acionado pela equipe, com bloqueios por mercado e destino | 4A | Must | B12, B28 |
| B31 | Lista de pagos e não enviados com alerta, por mercado | 4A | Must | B30 |
| B32 | E-mail com tracking no idioma do pedido | 4A | Must | B30 |
| B33 | Entrega falhada e alfândega retida registadas, com ações da equipe | 4A | Must | B30, D35 |
| B34 | SEO internacional básico: `hreflang`, endereços canónicos, sitemap | 3 | Should | B22, D20, D23 |
| B35 | Eventos de funil por mercado | 3 | Should | D21 |
| B36 | Seletor e páginas com troca de idioma sem perda | 3 | Should | B21, D20 |
| B37 | Envio automático e webhooks da Gelato (incl. exceções de entrega) | 4B | Should | B30, gate 4B |
| B38 | Pagamento por link no personalizado | 5 | Should | B15, D10 |
| B39 | Arte aprovada antes do envio; alteração invalida | 5 | Must (antes de vender personalizado) | — |
| B40 | Devolução de autorais dentro do prazo do país | 5 | Must (antes de abrir o país) | D14, D35, E8 |
| B41 | Reimpressão por defeito | 5 | Should | D15 |
| B42 | Disputa com evidências, de qualquer país | 5 | Should | B16 |
| B43 | Procedimento de exceção de entrega entre países | 5 | Should | B33, D35 |
| B44 | Teto de pedidos por mercado e pausa de mercado ou loja | 6 | Must (lançamento) | D25, D38 |
| B45 | Painel de conversão, margem e entrega por país | 6 | Should | B35, B20 |
| B46 | Rotas por idioma completas | 6 | Could | D23 |
| B47 | Ondas 2 a 5 (cada país é configuração + validação, um por vez) | 7 | Should (por onda) | Critérios de entrada e saída (§1.1), pareceres fiscais |
| B48 | Produtos fora de prints | 7 | Won't (agora) | D13 |
| B49 | LATAM e Brasil (Pix, LGPD, fiscal brasileiro) | 7 | Won't (agora) | D34 |
| B50 | Cupons e promoções | 7 | Won't (agora) | D24 |
| B51 | Segundo fornecedor de produção | 7 | Could | Risco de fornecedor único (§7) |

---

## 6. Decisões necessárias do dono

Cada decisão tem opções, uma recomendação e a fase que ela bloqueia. As recomendações são propostas; **quem decide é o dono**. Decisões com «[confirmar]» dependem de verificação externa antes de serem fechadas. D1 e D4 mudam de natureza nesta revisão (ver nota). As demais mantêm o identificador.

| ID | Decisão | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| D1 | **Política de mercados (antes «Mercados de venda»)** | (a) Só Portugal, para sempre; (b) mercados habilitados um a um, Europa e América do Norte, com ordem e critérios (§1.1); (c) LATAM dentro, fora ou depois (D34) | (b). Cada país entra só com E1 a E11 cumpridos. Ordem das ondas em D27 | 0, 1, 2, 3 |
| D2 | **Moedas** (antes «Moeda») | EUR apenas; moeda do mercado para cada país habilitado; uma moeda base com conversão | Moeda do mercado para cada país habilitado (D29), com preço e margem próprios. EUR para o piloto, se Portugal | 1, 2, 3 |
| D3 | **Portes e entrega** | (a) porte cotado por destino, cobrado ao cliente; (b) preço fixo por zona, incluído no preço | (a) por destino para o mercado habilitado, pois os destinos e os custos variam por país. Preço fixo por zona só no piloto, se a cotação medida for estável. Reavaliar com dados na Fase 6 | 1, 3 |
| D4 | **Preço e impostos por região** (antes «Preço e IVA») | Preço final com imposto incluído em todos os mercados; preço sem imposto e imposto somado no checkout; regra por região (ex.: IVA incluído na UE e Reino Unido; sales tax somada nos EUA e Canadá) | Regra por região, validada pelo contabilista. Para o piloto, preço final com IVA incluído, se o contabilista confirmar e o ERP guardar a base (A8). Nos EUA e Canadá, sales tax somada no checkout **[confirmar]** | 0, 1 (margem), 3 |
| D5 | **Faturação no piloto** | (a) software certificado integrado ao checkout; (b) emissão manual por software certificado, anexada à venda | (b) no MVP; (a) quando o volume justificar. Sem uma das duas, não vender (A9) | 3 (lançamento) |
| D6 | **Gateway de pagamento** | Stripe; gateway português (Eupago, Easypay, ifthenpay, SIBS, Mollie) | Stripe, conforme doc de proposta §6.3. Para vendas internacionais, a Stripe cobre mais países e moedas. Trocar só se o custo de MB WAY ou Multibanco pesar, por dados | 2 |
| D7 | **Métodos no piloto** (antes «Métodos no MVP») | Cartão e MB WAY; cartão, MB WAY e Multibanco; carteiras e métodos locais do país piloto | Cartão, carteiras e MB WAY no piloto. Multibanco quando a fatia de volume justificar. Métodos de outros países em D39 | 2, 3 |
| D8 | **Conta ou convidado** | Convidado; conta com senha | Convidado, sem conta no MVP (doc de proposta §11, decisão 8). Revisar se a recompra internacional pedir conta | 3 |
| D9 | **Acesso ao acompanhamento** | (a) senha, como hoje; (b) link com validade e revogação, sem senha; (c) código de uso único enviado por e-mail | (c): protege o acesso sem exigir senha na compra. Validar com o security-analyst. Se o atrito for baixo, (b) | 3 |
| D10 | **Pagamento do personalizado** | Total ao aceitar o orçamento; sinal e restante antes de produzir | Total ao aceitar (doc de proposta §11, decisão 4). Sinal só se a equipe e o cliente acordarem por escrito | 5 |
| D11 | **Ficheiro para a Gelato** | (a) URL de longa duração; (b) URL assinado gerado no momento do envio, com validade suficiente para o download | (b). Validade e tempo de download dependem do contrato da Gelato **[confirmar]** | 1, 4A |
| D12 | **Plano Gelato** | Gratuito; Gelato+ | Começar pelo plano que o teste permitir; decidir antes do lançamento com o volume previsto pelo dono, por destino | 0, 1 (custo), 4B |
| D13 | **Produtos fora de prints** | No roadmap atual; Fase 7 ou depois | Fora do roadmap atual. Um produto de cada vez, depois que o print autoral tiver dados | 1 |
| D14 | **Livre resolução e devolução de autorais** | Cumprir o prazo legal de cada país; política mais generosa | Cumprir o mínimo legal de cada país e comunicá-lo claramente. Política extra só por decisão do dono. Exceção do personalizado por país confirmada pelo jurista **[confirmar com jurista]** | 3, 5 |
| D15 | **Reimpressão por defeito** | Reimprimir sem nova cobrança; reembolso | Reimprimir sem nova cobrança quando a falha de produção for comprovada pela equipe; registar o custo | 5 |
| D16 | **Cancelamento pelo cliente** | Até enviar à Gelato; até a produção começar; até o envio | Até o pedido ser enviado à Gelato (4A). Depois disso, sem cancelamento; só devolução pela regra de D14 e D35 | 3, 4A, 5 |
| D17 | **Oferta de feira e oferta online** | Mesmo SKU com estoque próprio; SKUs separados | SKUs separados, porque o fornecimento é diferente (stock e produção externa). Assim não se misturam ofertas (doc de proposta §11, decisão 12) | 1 |
| D18 | **Margem mínima por mercado e prazo de alerta** | Valor percentual ou absoluto, por mercado ou global; aviso ou bloqueio | Valor definido pelo dono, por mercado; bloqueio de ativação (não só aviso). Alerta de pedido parado: proposta de 1 dia útil | 1, 4A |
| D19 | **Teto de pedidos no piloto** (antes «no lançamento») | Sem teto; teto diário; teto total do piloto | Teto baixo e fixo no piloto, definido pelo dono (ver D38) | 6 |
| D20 | **Idiomas do site, do checkout e dos textos legais, por mercado** (reaberta) | (a) pt-BR para tudo, como hoje pela regra do AGENTS.md; (b) pt-PT para Portugal e en para os demais; (c) en como base e idioma local por mercado (es, fr, de, pt-PT); (d) en e fr-CA para Quebec, com demais idiomas por mercado | Por mercado: idioma do país piloto no checkout e textos legais, com parecer do jurista. Idiomas adicionais só com o mercado que os exige. **Mudar o AGENTS.md (regra de copy pt-BR) é decisão do dono**, não deste roadmap (A12) | 0, 3, 7 |
| D21 | **Analytics e consentimento por país** | Ferramenta de eventos com banner de consentimento em toda a loja; consentimento só onde a lei exige; sem analytics até consentir | Eventos só com consentimento onde a lei exige (RGPD na UE e Reino Unido; regras locais nos EUA e Canadá **[confirmar]**). Ferramenta a escolher pela equipe técnica | 3 (eventos), 6 |
| D22 | **Aprovar as mudanças de regra existentes** | Aprovar; manter as regras atuais e adaptar a loja | Aprovar: canal «site» automático (A4); pagamento como indicador (A2); «Bloqueada» como indicador (A3) | 2, 3 |
| D23 | **Vídeo das feiras no CMS** e rotas por idioma | (a) Biblioteca aceita vídeo; (b) vídeo como ativo da marca; (c) retirar o vídeo. Rotas por idioma na Fase 3 ou na Fase 6 | (a), com (c) como contingência ([cms-site §8](cms-site.md)). Rotas por idioma antecipadas para a Fase 3 se o SEO internacional for prioridade de lançamento | 0 (G4), 3 (SEO) |
| D24 | **Cupons e promoções** | Fora do roadmap; no piloto | Fora do roadmap. A palavra «promoção» é contra o tom de voz da marca ([AGENTS.md](../../AGENTS.md)). Exceção separada: preço anterior riscado derivado do histórico, atrás de flag desligada ([shop-promotions.md](shop-promotions.md)); sem a palavra «promoção» | 3 (escopo) |
| D25 | **Quem pausa a loja ou um mercado** | Permissão própria; mesma permissão de publicar | Permissão própria (`shop.manage`), separada de publicar o conteúdo | 6 |
| D26 | **Regras de reembolso e pagamento** | Aprovar as regras da Fase 2 (reembolso executado pelo gateway, na moeda original, confirmado por evento); manter as regras atuais | Aprovar, junto com D22. Sem isso, o reembolso pelo gateway não tem regra clara no ERP | 2 |
| **D27** | **Ordem das ondas** (nova) | Ordem proposta em §1.1 (UE via OSS, Reino Unido, EUA, Canadá); outra ordem; abrir mais de um país por onda | Ordem proposta, por complexidade fiscal e legal. Confirmar depois da cobertura Gelato de cada destino (E1). Não prometer país ou data antes disso | 7 (e planejamento da 1) |
| **D28** | **Mercado piloto** (novo) | Portugal; outro país da UE com produção Gelato confirmada; outro país do mapa | Portugal, pelos critérios da §4 (uma jurisdição, MB WAY real, equipe presente). Só se E1 for confirmado | 0, 1, 6 |
| **D29** | **Moedas por mercado** (novo) | Moeda local do país habilitado; moeda base com conversão; conjunto fixo de moedas | Moeda local do país habilitado, com preço e margem próprios. Arredondamento por moeda definido pelo financeiro. Risco cambial registado em M3 | 1, 2, 3 |
| **D30** | **Idioma inicial do piloto** (novo, ligado a D20) | pt-PT; pt-BR; en | Decidir com D20. Se o piloto for Portugal, pt-PT é a leitura natural para textos legais; pt-BR só se a regra de copy for mantida para o produto | 0, 3 |
| **D31** | **DDP ou DAP por região** (nova) | DDP (a marca paga duties e impostos de importação, e cobra do cliente conforme preço); DAP (o cliente paga duties e impostos na entrega); misto por país | DAP onde a alfândega é do cliente e a regra é clara; DDP só se o custo de importação couber na margem (E3) e a transparência no checkout for mantida. Decisão com contabilista. Custo de importação mostrado no checkout (US3.3) **[confirmar]** | 1, 3, 5 |
| **D32** | **Estratégia fiscal por região** (nova) | Registo e cálculo por região (UE via OSS, Reino Unido com registo próprio, EUA por estado, Canadá por província); cálculo por ferramenta com registo feito pelo contabilista; atrasar regiões sem parecer | Por região, com parecer de contabilista antes da onda. UE via OSS como primeira região fiscal depois do piloto; EUA e Canadá só depois de nexo e sales tax confirmados **[confirmar com contabilista]** | 0, 7 |
| **D33** | **Quem emite a fatura em cada país** (nova; antes «Faturação certificada») | Emissão pela Memoria Print com software certificado em Portugal para todos; emissão local por país; emissão manual anexada à venda; emissão automática no checkout | Emissão pela Memoria Print como vendedor, com software certificado e fatura no regime do país, validada por contabilista. Emissão automática quando o volume justificar. Forma de emissão por país **[confirmar com contabilista]** | 0, 3 (lançamento) |
| **D34** | **LATAM e Brasil** (nova) | Fora do roadmap; dentro depois da Fase 7; dentro com Pix e LGPD | Fora do roadmap até decisão separada. Exige Pix (com elegibilidade confirmada da Stripe **[confirmar]**), LGPD e fiscal brasileiro | 7 |
| **D35** | **Devolução, reimpressão e entrega falhada entre países** (nova) | Quem paga o reenvio ou a devolução por país; prazo de devolução por país; reimpressão no hub mais próximo ou no mesmo destino | Cumprir o mínimo legal de cada país; reenvio por erro da marca paga pela marca; por recusa ou erro do cliente, pelo cliente. Reimpressão no mesmo destino até a Gelato confirmar o hub mais próximo **[confirmar]** | 3, 4A, 5 |
| **D36** | **Lista de espera para países fechados** (nova) | Sem lista; lista com captação de e-mail e consentimento; só aviso | Lista com consentimento e finalidade declarada, se a lei do país permitir. Usar para medir demanda antes de abrir | 1, 3 |
| **D37** | **Quem liga e desliga um país** (nova) | Permissão própria; mesma permissão de publicar; dono apenas | Permissão própria (`shop.markets`, a validar), com registo de cada mudança e critérios E1 a E11 verificados antes | 1 |
| **D38** | **Teto de pedidos por mercado e por onda** (nova) | Teto total do lançamento; teto por mercado; teto por semana | Teto por mercado e por semana, valor definido pelo dono. Onda seguinte só depois do gate de saída (§1.1) | 4A, 6, 7 |
| **D39** | **Métodos de pagamento por região** (nova) | Lista por região, somente com métodos confirmados na Stripe; lista mínima por região | Lista mínima por região, com métodos confirmados na conta Stripe de cada mercado **[confirmar]**. MB WAY só para clientes de Portugal (A14). 3DS/SCA sempre que o gateway exigir | 2, 3, 7 |

**As três decisões mais urgentes:** D28 com D1 (mercado piloto e política de mercados; sem o piloto e sua cobertura Gelato não há Fase 1 real), D4 com D31 (preço e impostos por região, mais DDP ou DAP; afetam margem, preço e checkout desde a Fase 1) e D33 (quem emite a fatura, porta de lançamento de qualquer país).

---

## 7. Dependências e riscos transversais

| Tema | Risco | Mitigação transversal | Fases |
|---|---|---|---|
| **Segurança de webhooks** | Evento falso marca pagamento como pago, ou produz pedido sem pagamento | Validar assinatura antes de qualquer efeito. Gravar o evento antes de responder 2xx. Não confiar no redirect do navegador. Mecanismo da Gelato **[confirmar]** | 2, 4A, 4B |
| **Idempotência** | Duplicação de recebimento ou de pedido na Gelato | Chave por evento do gateway, por sessão e por OS. Reenvio manual exige confirmação do anterior | 2, 4A, 4B |
| **Preço e total no servidor** | Browser altera preço, moeda ou total | Servidor recalcula tudo, por mercado; o navegador não envia valores monetários como verdade | 2, 3 |
| **Fiscal multi-jurisdição** | Imposto errado, registo em falta, fatura inválida, numeração com lacunas, regime de um país aplicado a outro | Regime por região (D32); cálculo e registo por contabilista; cada onda com parecer antes de abrir; guardar a base do imposto por venda **[confirmar]** | 0, 3, 7 |
| **Margem por país** | Custo Gelato do destino, portes, impostos, duties, conversão e taxa do gateway corroem a margem | Margem mínima por mercado bloqueante (D18, E3); custo real por pedido (M3); revisão por destino na Fase 6 | 1, 6, 7 |
| **Câmbio** | Variação da moeda entre preço e recebimento | Preço revisado por moeda; conversão e taxa registadas no custo; alerta de desvio | 1, 2 |
| **Chargebacks internacionais** | Disputa de cartão estrangeiro, com prazo e evidências diferentes | Evidências no pedido por país (morada, tracking, e-mail, aprovação de arte); alerta; termos claros; limites de risco do gateway **[confirmar]** | 2, 5, 7 |
| **Fraude** | Compras internacionais com cartão roubado ou morada inválida | Limites de tentativas; validação de morada; alerta de valor anómalo; regras de risco do gateway **[confirmar]** | 3, 7 |
| **Alfândega e entrega** | Pedido retido, duties inesperados, entrega falhada, devolução cara | Custo de importação mostrado (D31); procedimento de exceção (US4A.5, US5.7); métrica M5 por país; pausa do país | 4A, 5, 7 |
| **RGPD (UE e Reino Unido)** | Dados de cliente, ficheiros de personalização e analytics sem base legal | Minimizar dados; consentimento (D21); prazos de retenção; apagamento a pedido, preservando o que a lei exige. Para o Reino Unido, UK GDPR **[confirmar com jurista]** | 0, 3, 5, 7 |
| **Privacidade nos EUA e Canadá** | Leis estaduais e provinciais diferentes (ex.: CCPA na Califórnia; Quebec) | Lista de leis por estado e província antes da onda **[confirmar com jurista]**; aviso de privacidade por região | 0, 3, 7 |
| **Ficheiros do cliente** | Original privado exposto, ou ficheiro da Gelato com acesso longo | Original privado; URL assinado com validade limitada (D11); retenção definida | 1, 4A, 5 |
| **Custo POD versus preço** | Margem negativa após portes, reimpressão, impostos e taxa do gateway | Margem mínima bloqueante por mercado (D18); custo real por pedido (M3); revisão na Fase 6 | 1, 6, 7 |
| **Taxas do gateway** | Custo de MB WAY, Multibanco e conversão cambial não previsto | Taxas oficiais por método e moeda **[confirmar]**; blogs dão só ordem de grandeza (doc de proposta §6.2) | 0, 2 |
| **Disputa e chargeback** | Perda do valor e taxa | Evidências no pedido; termos claros; alerta; fraude com limites de tentativa | 2, 5 |
| **Fornecedor único e cobertura** | Gelato retira um produto ou um destino, ou atrasa; plano B inexistente | Monitorizar estados; pedido parado com alerta; país pausado sem deploy (§1.1); reimpressão; segundo fornecedor como decisão separada (B51) | 1, 4A, 4B, 7 |
| **Permissões** | Ação nova atribuída a quem não deve | Permissões novas sem atribuição automática; teste com papéis sem permissão (padrão do CMS); ligar país é ação própria (D37) | 0, 1, 2, 3, 6 |
| **Regras existentes** | Documentos de Pagamentos e Vendas continuam a dizer «não há cartão online» | Atualizar os documentos da §14 do doc de proposta quando a regra for aprovada (D22, D26). Não mudar a regra sem aprovação | 2, 3 |
| **CMS** | Loja nova exige componentes que o CMS ainda não tem; seletor de país e idioma; site público já ligado | Componentes de loja planeados depois do gate G1 a G7. Não criar componentes sem decisão de produto | 0, 3 |
| **Idioma e SEO internacional** | Conteúdo duplicado, `hreflang` errado, idioma sem texto legal | Endereços por idioma (D23); `hreflang` revisado (seo-specialist); idioma só se houver texto legal e atendimento | 3, 6, 7 |
| **Termos legais por país** | Exceção do personalizado ou prazo de devolução errado num país | Parecer por país antes da abertura; texto visível antes do pagamento; E8 | 0, 3, 5, 7 |
| **Suporte multi-idioma e fuso** | Cliente sem resposta no próprio idioma ou horário | Canal, horário e resposta-modelo por mercado (E9); aviso de expectativa no site | 5, 6, 7 |
| **Acesso ao acompanhamento** | Link com dados pessoais exposto | Mínimo de dados (primeiro nome, sem contacto completo); D9 validada pelo security-analyst | 3 |

---

## 8. Revisão por especialistas

Uso dos agentes disponíveis, por fase. Cada fase é revista antes de começar, e antes de ser marcada como pronta. Pareceres jurídicos e contábeis são externos ao sistema de agentes e aparecem como [confirmar com jurista] ou [confirmar com contabilista].

| Fase | Revisão antes de começar | Revisão antes de fechar |
|---|---|---|
| **0** Decisões, cobertura e CMS | business-analyst (regras e decisões), tech-lead (gate CMS), security-analyst (segredos, RGPD e leis de privacidade), financial-auditor (IVA, margem e memorando multi-jurisdição), ecommerce-integrations (cobertura Gelato por destino) | tech-lead (G1 a G7), test-designer (testes de falha segura do CMS) |
| **1** Catálogo Gelato e mercados | ecommerce-integrations (contrato e cobertura por destino), software-architect (mercados habilitados e ficheiro), financial-auditor (margem por mercado e câmbio) | developer, code-reviewer, data-integrity-auditor (histórico de custo e de estado de mercado) |
| **2** Pagamentos multi-moeda | ecommerce-integrations (Stripe, métodos por região, 3DS/SCA), security-analyst (webhook e assinatura), financial-auditor (multi-moeda, taxas e reembolso) | data-integrity-auditor (idempotência e imutabilidade por moeda), test-designer (reenvio de evento e moeda) |
| **3** Loja internacional | ux-ui-designer (seletor de país e idioma, carrinho, checkout, impostos visíveis), seo-specialist (hreflang e SEO internacional), business-analyst (termos e fluxo por mercado), security-analyst (dados, fraude e consentimento) | financial-auditor (total = cobrado, multi-moeda), test-designer (compra de teste em mercado piloto e em país fechado), code-reviewer |
| **4A** Produção assistida | ecommerce-integrations (criação de pedido e cobertura por destino), tech-lead (bloqueios por mercado) | data-integrity-auditor (duplicação), test-designer (falha simulada e destino não produzido) |
| **4B** Produção automática | ecommerce-integrations (webhooks e estados), security-analyst (autenticação de webhook) | data-integrity-auditor (estados fora de ordem), test-designer |
| **5** Personalizados e pós-venda | business-analyst (regras por país), ux-ui-designer (aprovação de arte e página de devolução), security-analyst (ficheiros do cliente) | financial-auditor (reembolso, reimpressão e custo de reenvio), code-reviewer |
| **6** Piloto | seo-specialist (rastreio e idioma), tech-lead (checklist e pausa) | financial-auditor (margem real por país), ux-ui-designer (página de pausa e de teto) |
| **7** Ondas 2 a 5 | business-analyst (critérios de entrada e saída por onda), financial-auditor (fiscal por região, multi-moeda), seo-specialist (hreflang de cada idioma novo), ux-ui-designer (seletor de país e idioma), security-analyst (privacidade por estado e província) | revisão por onda, antes de ligar o país (US1.6) |

---

## 9. Próximos passos propostos

1. Dono responde D28 com D1 (piloto e política de mercados), D4 com D31 (preço, impostos e DDP ou DAP) e D33 (quem emite a fatura). Sem elas, a Fase 1 não tem margem nem piloto.
2. Dono confirma o desvio de ordem (A1) e aprova o gate CMS G1 a G7 como pré-requisito da loja.
3. Dono decide D20 (idiomas por mercado) e, se quiser manter a regra de copy pt-BR, confirma que a regra vale para o produto. Mudar o AGENTS.md é decisão separada.
4. Dono decide D22 e D26 (mudança de regras de Vendas e Pagamentos). Só então os documentos de módulo são atualizados.
5. Equipe técnica faz o spike de contrato Gelato (US0.3) para o destino piloto, com a lista de produtos e países, e o teste de conexão com a Stripe em modo de teste, com os métodos do país piloto.
6. Contabilista emite o memorando multi-jurisdição (US0.6) e, depois, um parecer por onda antes de cada abertura.
7. Depois do gate, a Fase 1 começa com a revisão de ecommerce-integrations e software-architect.

Este roadmap não compromete datas, países nem ordem de ondas. Os prazos das fases dependem do fechamento do gate da Fase 0, das respostas do dono e da confirmação, pela Gelato e pelos pareceres, da cobertura de cada destino.

---

## Documentos relacionados

| Documento | Para que serve |
|---|---|
| [ecommerce-roadmap.md](ecommerce-roadmap.md) | Fases, decisões D1 a D39, mercados habilitados e ondas (fonte de escopo e prioridade) |
| [ecommerce-arquitetura.md](ecommerce-arquitetura.md) | Desenho técnico: módulos, modelo de dados, máquinas de estados, plano de tarefas por fase, ADRs, riscos |
| [ecommerce-arquitetura-fluxos.md](ecommerce-arquitetura-fluxos.md) | Desenho técnico: fluxos, contratos das interfaces, runtime Cloudflare, loja pública, segurança, operação |
| [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md) | Proposta técnica inicial (fluxos, API Gelato, gateway, modelo de dados) |
| [ecommerce-mcp-ia.md](ecommerce-mcp-ia.md) | Servidor MCP para operar a loja com IA |
