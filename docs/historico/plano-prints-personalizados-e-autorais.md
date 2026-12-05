# Prints Personalizados & Autorais — Análise e Plano para a Landing Page

> **Referência histórica.** O diagnóstico abaixo descreve uma versão anterior, não uma lista de trabalho atual. Em 5 de outubro de 2026, `src/routes/index.tsx` já compõe secções de percursos, personalizados, coleções e feiras através de `src/components/site/home/`. Consultar o código antes de reutilizar propostas. Regras de marca em AGENTS.md e no Brand Book; gestão atual em [Módulos](../modulos/README.md).

> Documento de trabalho. Objetivo: servir de base para implementar (1) o reposicionamento de produto em torno de **prints autorais** e **prints personalizados**, e (2) o ajuste visual da landing page para um registo mais **artesanal** e menos **"premium"/DTC**.
>
> Não substitui o [Brand Book](../brand_book/brand_book.html) — a voz, a paleta e a tipografia da marca mantêm-se exatamente como estão definidas ali. Este documento cobre o que o Brand Book não cobre (a oferta de produto) e traduz princípios do Brand Book em decisões concretas para `src/routes/index.tsx` e `src/styles.css`, que hoje não os aplicam.

## 1. Porque este documento existe

O Brand Book (secção 9, Público-Alvo, e secção 20, Aplicações) fala em "Etsy", "Amazon" e num catálogo de coleções, mas não define **como o negócio vende hoje**: a oferta real são **prints**, em dois formatos:

- **Autorais** — peças de coleção fixas, desenhadas pela marca (as três já existentes: O Litoral, O Deserto e a Caatinga, O Artesanal).
- **Personalizados** — encomendados por cada cliente a partir de uma memória, foto ou lugar próprio.

Isto não está refletido em lado nenhum: nem no Brand Book, nem na landing page atual. A landing page trata as três coleções como se fossem a totalidade do catálogo, e não existe qualquer caminho para pedir um print personalizado (nem sequer um link para comprar os autorais — ver secção 3).

## 2. Diagnóstico da landing page atual

Ficheiro: [src/routes/index.tsx](../../src/routes/index.tsx). Estrutura hoje:

1. Header fixo com nav (`#colecoes`, `#valores`, `#historia`) e CTA "Ver prints"
2. Hero com headline + imagem de sala
3. Manifesto ("Não vendemos quadros...")
4. **Coleções** — grid de 3 cards (Litoral, Deserto, Artesanal) — só autorais, sem personalização
5. Valores da marca
6. História
7. Citação
8. Convite final + CTA
9. Rodapé

**Gaps de produto:**
- Nenhuma menção a personalização em lado nenhum do site.
- Nenhum dos CTAs ("Ver prints", "Escolher a minha memória") leva a lugar nenhum real de compra — tudo aponta para `#colecoes`, uma âncora na própria página. Não há loja, formulário ou contacto.
- As 3 coleções autorais aparecem sem preço, sem tamanhos, sem forma de comprar — são puramente ilustrativas.

**Porque é que o visual puxa para "premium" e não para "artesanal":**

O Brand Book é explícito: `Premium` está na lista de **palavras que não pertencem à marca** (secção 11), e a secção 13 (Direção Visual) pede "imperfeição charmosa", "handmade moderno", "traço que oscila", texturas visíveis e composição orgânica — o oposto de uma estética de e-commerce polido. A implementação atual, no entanto, usa os recursos visuais típicos de uma DTC store premium:

| Onde (index.tsx / styles.css) | O que faz hoje | Porque lê como "premium" e não "artesanal" |
|---|---|---|
| Cards de coleção (`rounded-3xl`, `shadow-[0_20px_45px_-25px]`) | Cantos muito arredondados + sombra suave e difusa em todos os cards | É a linguagem visual padrão de Shopify/Framer templates de decoração "premium" — sem nenhuma imperfeição ou textura |
| Imagens (`hero-sala.jpg`, `prateleira.jpg`, prints) | Fotografia editorial limpa, sem grão nem textura visível | O Brand Book pede luz quente e espaços habitados, mas também texturas visíveis (linho, papel, barro) — hoje as imagens não têm esse grão nem imperfeição |
| Grid perfeitamente simétrico e alinhado | `grid gap-10 sm:grid-cols-2 lg:grid-cols-3` sem variação | O Brand Book pede "assimetria calculada" e "composição que cresceu naturalmente" — o grid atual é rígido e regular, tipo catálogo |
| Doodles (`DoodleWave`, `DoodleStar`, etc.) | Únicos elementos com traço orgânico/hand-drawn | É o único ponto do site que já cumpre o brand book — deveria ser reforçado, não é suficiente sozinho |
| `font-hand` (Caveat) | Usado só em 5 frases soltas | Está "com moderação" a mais — o Brand Book pede moderação, mas hoje quase não aparece nada manuscrito perto do produto (seria o sítio certo: uma nota ao lado de cada print, tipo "escrito à mão pela autora") |
| Ausência de qualquer imagem de processo | Zero fotos de mãos, mesa de trabalho, esboços, embalagem | O Brand Book (secção 18 e 20) descreve isto como parte central da fotografia e da experiência de unboxing — é o que mais comunicaria "artesanal" e hoje não existe |
| Botões `rounded-full` sólidos com sombra colorida | `shadow-[0_12px_30px_-12px] shadow-terracota/50` | Sombra colorida sob botão é um padrão visual muito "SaaS/produto digital premium", não "loja de ateliê" |

Resumindo: a paleta de cores, a tipografia e o copy já seguem o Brand Book corretamente. O que falta é **textura, imperfeição e prova de mão humana** — exatamente os três princípios que o próprio Brand Book já define mas que a implementação ainda não usa.

## 3. Nova oferta de produto: Autorais vs Personalizados

Dois percursos claros, cada um com a sua secção e o seu CTA — não misturar num grid só.

### Prints Autorais
- O que já existe: Litoral, Deserto e Caatinga, Artesanal.
- Comunicação: "escolhe entre o que já existe" — coleção fechada e curada.
- CTA: "Ver a coleção" / "Escolher um print pronto".

### Prints Personalizados
- Encomenda a partir de uma memória, foto ou lugar do próprio cliente.
- Precisa de um **percurso explicado em 3 passos** (linguagem do Brand Book, nunca "configurador de produto"):
  1. *Conta-nos a tua memória* — uma foto, um lugar, uma sensação.
  2. *Nós interpretamos-na* — a curadoria da marca traduz isso em traço e paleta da Memoria Print.
  3. *Recebes o print* — a tua memória, na tua parede.
- CTA: "Pedir o meu print personalizado" / "Contar a minha memória".
- Este é o produto que mais precisa de copy "evoca → conecta → convida" (secção 12 do Brand Book) porque é o que exige mais confiança do cliente antes de comprar algo que ainda não existe.

Nenhum dos dois deve parecer uma "opção de checkout". O personalizado em particular deve ler como um convite a uma conversa/encomenda, não como um formulário SaaS de configuração.

## 4. Nova estrutura sugerida para a landing page

Ordem revista (mantém o que já funciona, acrescenta o que falta):

1. Header — igual, mas CTA passa a "Ver os prints" apontando para uma secção que já apresenta as duas ofertas, não só para coleções.
2. Hero — mantém-se. É o ponto mais forte do site atual.
3. Manifesto — mantém-se.
4. **Nova secção: "Dois caminhos, uma memória"** — apresentação lado a lado de Autoral vs Personalizado, cada um com uma linha de copy e o seu CTA. Esta secção substitui a ambiguidade atual.
5. Coleções autorais — grid atual, mas rotulado como tal e já com CTA de compra real (ver secção 6, gap técnico).
6. **Nova secção: "Como nasce um print personalizado"** — os 3 passos, com fotografia de processo (mão a escrever, esboço, embalagem) em vez de só produto acabado.
7. Valores da marca — mantém-se.
8. História — mantém-se.
9. Citação — mantém-se.
10. Convite final — ajustar copy para reconhecer as duas ofertas ("uma memória à espera de ganhar moldura — a tua, ou uma das nossas").
11. Rodapé — mantém-se.

## 5. Direção visual concreta: "menos premium, mais artesanal"

Traduzir os princípios já escritos no Brand Book (secções 13 e 17) em decisões de implementação:

- **Quebrar a simetria do grid.** Aplicar rotações leves alternadas (`rotate-[-1.5deg]`, `rotate-[1deg]`) aos cards de coleção, como se estivessem pousados numa mesa, não alinhados numa prateleira de loja.
- **Reduzir a sombra difusa genérica.** Trocar `shadow-[0_20px_45px_-25px]` por algo mais próximo de uma sombra de papel pousado (mais curta, mais dura, ligeiramente deslocada) ou por um contorno desenhado à mão (uma moldura doodle, já existe o vocabulário — ver `DoodleWave`/`DoodleStar` em [index.tsx](../../src/routes/index.tsx)).
- **Trazer textura para as imagens.** Fundo dos cards (`bg-areia-clara`) pode ganhar uma textura subtil de papel (ver Brand Book secção 13: "fundo com textura de papel"), e as fotos de produto devem mostrar o print sobre superfícies texturadas (linho, madeira, mesa de trabalho) — não só a parede da sala.
- **Mostrar a mão humana.** Pelo menos uma imagem de processo (mão a desenhar/embrulhar) na nova secção "Como nasce um print personalizado" — hoje o site só mostra produto acabado em ambientes perfeitos.
- **Usar a Caveat como assinatura, não como decoração.** Em vez de notas soltas ("chega a casa"), usar o hand-writing para "assinar" cada print autoral (ex.: uma frase manuscrita por baixo de cada card, como se fosse a nota de embalagem descrita no Brand Book secção 20) — reforça autoria e mão humana em vez de produção em série.
- **Botões sem sombra colorida.** Substituir `shadow-terracota/50` por algo mais discreto ou por um traço doodle por baixo do botão (sublinhado ondulado, já usado no `<em>` do hero) — a sombra colorida "flutuante" é o detalhe mais tipicamente "startup premium" do site atual.
- **Evitar qualquer novo elemento de urgência/loja.** Nada de badges "Bestseller", contadores de stock, "a partir de X€" destacado a negrito, ou selos "edição limitada" — o Brand Book proíbe exatamente este registo (secção 11).

## 6. Gap técnico — resolvido: contacto e encomendas via WhatsApp

Decisão tomada e já implementada em [src/routes/index.tsx](../../src/routes/index.tsx): tanto os pedidos de prints autorais como os de personalizados são encaminhados por **WhatsApp** (`+351 926 855 686`), sem checkout próprio nem loja externa por agora.

- Os três CTAs de conversão (botão "Ver prints" no header, "Escolher a minha memória" no hero, "Ver os prints" no convite final) abrem um link `wa.me` com mensagem pré-preenchida, em vez de apontar para `#colecoes`.
- Os links de navegação informativos (`Coleções`, `A marca`, `A história`) continuam como âncoras internas — não são pontos de conversão.
- O rodapé passou a mostrar Instagram (`@memoriaprint_`), site (`memoriaprint.pt`) e WhatsApp lado a lado, cada um com o seu ícone e link.

Falta ainda decidir, quando a secção "Dois caminhos, uma memória" (secção 4) for implementada: se o CTA de **Personalizados** deve levar a uma mensagem de WhatsApp diferente da dos Autorais (com texto pré-preenchido específico, ex.: "Quero encomendar um print personalizado" vs. "Quero saber mais sobre a coleção X") — hoje todos os CTAs partilham a mesma mensagem genérica.

## 7. O que NÃO mudar

- Cores oficiais (hex exatos), tipografia (Playfair Display / DM Sans / Caveat) e tom de voz em português do Brasil — já corretos e alinhados ao Brand Book.
- O logotipo (`src/assets/shared/logo-memoria.png.asset.json`) — não regenerar.
- A estrutura de copy "evoca → conecta → convida" para qualquer texto novo, incluindo os três passos da personalização.
