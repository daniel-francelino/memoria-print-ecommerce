import type { Language } from "@/lib/shared/content/types";
import { CatalogStatus } from "@/lib/site/shop/catalog-types";

export const DEFAULT_SHOP_LANGUAGE: Language = "pt";

export const TRACKING_STATUS_KEYS = [
  "confirmed",
  "in_progress",
  "ready",
  "delivering",
  "completed",
  "cancelled",
] as const;

export const CHECKOUT_FIELD_KEYS = [
  "email",
  "name",
  "phone",
  "line1",
  "line2",
  "postalCode",
  "city",
  "region",
] as const;
export type CheckoutFieldKey = (typeof CHECKOUT_FIELD_KEYS)[number];

type BlockedStatus = Exclude<CatalogStatus, typeof CatalogStatus.Ok>;

export interface ShopTexts {
  nav: {
    shop: string;
    bag: string;
    bagWithCount: (count: number) => string;
    collections: string;
    collectionsLabel: string;
  };
  drawer: {
    title: string;
    description: string;
    emptyTitle: string;
    emptyLead: string;
    browse: string;
    subtotal: string;
    totalsNote: string;
    viewBag: string;
    checkout: string;
    quantityOf: (quantity: number) => string;
    decrease: (name: string) => string;
    increase: (name: string) => string;
    remove: (name: string) => string;
    unavailable: string;
    error: string;
  };
  state: { loading: string; retry: string; emptyTitle: string; emptyLead: string; home: string };
  errors: { catalog: string; product: string; cart: string; checkout: string; cartAction: string };
  status: Record<BlockedStatus, string>;
  index: {
    title: string;
    description: string;
    heading: string;
    lead: string;
    previous: string;
    next: string;
    formats: (count: number) => string;
  };
  market: {
    country: string;
    language: string;
    closedOption: string;
    closedPick: string;
    placeholder: string;
  };
  waitlist: {
    title: string;
    lead: string;
    email: string;
    submit: string;
    sending: string;
    emailInvalid: string;
    disabledReason: string;
    policy: string;
  };
  product: {
    title: string;
    description: string;
    back: string;
    pickCountry: string;
    leadTime: (days: number) => string;
    variantLegend: string;
    from: string;
    quantity: string;
    add: string;
    adding: string;
    added: string;
    viewBag: string;
    quantityRange: (max: number) => string;
    addFailed: string;
    noImage: string;
  };
  card: {
    quickAdd: (name: string) => string;
    adding: string;
    chooseOptions: string;
    chooseOptionsFor: (name: string) => string;
    added: string;
    addFailed: string;
    sortLabel: string;
    sortRelevance: string;
    sortPriceAsc: string;
    sortPriceDesc: string;
    results: (count: number) => string;
  };
  catalog: {
    searchLabel: string;
    allCollections: string;
    availableOnly: string;
    clear: string;
    noResultsTitle: string;
    noResultsLead: string;
    emptyTitle: string;
    emptyLead: string;
    unavailable: string;
    unavailableReason: string;
    unavailableAction: (name: string) => string;
    pageOf: (page: number, total: number) => string;
    paginationLabel: string;
  };
  cart: {
    title: string;
    heading: string;
    emptyTitle: string;
    emptyLead: string;
    backToCatalog: string;
    checkout: string;
    clear: string;
    blockedNote: string;
    paymentNotCompleted: string;
    update: string;
    remove: string;
    unavailable: string;
    sku: string;
  };
  checkout: {
    title: string;
    heading: string;
    lead: string;
    empty: string;
    backToBag: string;
    submit: string;
    sending: string;
    invalidField: string;
    emailInvalid: string;
    termsRequired: string;
    termsUnavailable: string;
    genericError: string;
    termsLink: string;
    formInvalid: string;
    termsText: string;
    termsVersion: string;
    country: string;
    fields: Record<CheckoutFieldKey, string>;
  };
  thanks: {
    title: string;
    heading: string;
    lead: string;
    note: string;
    track: string;
    catalog: string;
  };
  track: {
    title: string;
    heading: string;
    lead: string;
    order: string;
    email: string;
    code: string;
    request: string;
    verify: string;
    busy: string;
    status: string;
    total: string;
    statuses: Record<(typeof TRACKING_STATUS_KEYS)[number], string>;
    statusFallback: string;
    invalid: string;
  };
  summary: {
    title: string;
    items: (count: number) => string;
    subtotal: string;
    shipping: string;
    total: string;
    atPayment: string;
    totalAtPayment: string;
    note: string;
  };
  line: {
    decrease: (name: string) => string;
    increase: (name: string) => string;
    remove: (name: string) => string;
    each: string;
    quantityShort: (count: number) => string;
  };
  payFlow: {
    contactTitle: string;
    deliveryTitle: string;
    termsTitle: string;
    beforePayTitle: string;
    pay: string;
    card: string;
    confirmation: string;
    withdrawal: string;
    secure: string;
  };
  pdp: {
    addToBag: string;
    shippingTitle: string;
    shippingBody: string;
    decrease: string;
    increase: string;
    quantityOf: (count: number) => string;
    defaultVariant: string;
    galleryLabel: string;
    added: string;
  };
  timeline: {
    label: string;
    done: string;
    current: string;
  };
}

const pt: ShopTexts = {
  nav: {
    shop: "Loja",
    bag: "Sacola",
    bagWithCount: (count) => `Sacola, ${count}`,
    collections: "Coleções",
    collectionsLabel: "Coleções da loja",
  },
  drawer: {
    title: "A sua sacola",
    description: "Prints que escolheu e subtotal.",
    emptyTitle: "A sua sacola está vazia",
    emptyLead: "Quando escolher um print, ele aparece aqui.",
    browse: "Ver os prints",
    subtotal: "Subtotal",
    totalsNote: "Os portes e o total são calculados no pagamento.",
    viewBag: "Ver sacola",
    checkout: "Continuar",
    quantityOf: (quantity) => `Quantidade: ${quantity}`,
    decrease: (name) => `Diminuir a quantidade de ${name}`,
    increase: (name) => `Aumentar a quantidade de ${name}`,
    remove: (name) => `Retirar ${name} da sacola`,
    unavailable: "Indisponível de momento.",
    error: "Não foi possível atualizar a sacola. Tente novamente.",
  },
  state: {
    loading: "A carregar…",
    retry: "Tentar novamente",
    emptyTitle: "Em breve, novos prints por aqui",
    emptyLead: "Ainda não há prints disponíveis para este país. Volte daqui a pouco.",
    home: "Ir para o início",
  },
  errors: {
    catalog: "Não foi possível carregar os prints neste momento.",
    product: "Não foi possível carregar este print neste momento.",
    cart: "Não foi possível carregar a sacola neste momento.",
    checkout: "Não foi possível carregar o pagamento neste momento.",
    cartAction: "Não foi possível atualizar a sacola. Confirme os artigos e tente novamente.",
  },
  status: {
    [CatalogStatus.MarketNotOpen]: "A loja ainda não envia para o seu país.",
    [CatalogStatus.Unavailable]: "Indisponível de momento. Tente novamente mais tarde.",
    [CatalogStatus.ItemUnavailable]: "Este artigo não está disponível de momento.",
  },
  index: {
    title: "Prints | Memoria Print",
    description:
      "Prints autorais para guardar o que importa. Escolha um print, o formato que lhe serve e leve-o para casa.",
    heading: "Prints para guardar o que importa",
    lead: "Escolha um print, o formato que lhe serve e leve-o para casa.",
    previous: "Ver os anteriores",
    next: "Ver mais prints",
    formats: (count) => (count === 1 ? "1 formato" : `${count} formatos`),
  },
  market: {
    country: "País de entrega",
    language: "Idioma",
    closedOption: "O meu país não está na lista",
    closedPick: "Qual é o seu país?",
    placeholder: "Escolha o país",
  },
  waitlist: {
    title: "A loja ainda não chegou ao seu país",
    lead: "Deixe o seu e-mail e avisamos quando for altura de receber os seus prints.",
    email: "O seu e-mail",
    submit: "Quero receber o aviso",
    sending: "A enviar…",
    emailInvalid: "Confirme o e-mail: tem de ter o formato nome@exemplo.com.",
    disabledReason: "Marque a aceitação e preencha o e-mail para continuar.",
    policy: "Política de privacidade",
  },
  product: {
    title: "Print | Memoria Print",
    description: "Escolha o formato e leve este print para a sua sacola.",
    back: "Voltar aos prints",
    pickCountry: "Escolha o país de entrega na lista de prints para ver este artigo.",
    leadTime: (days) => `Produzido por encomenda, em cerca de ${days} dias.`,
    variantLegend: "Escolha o formato",
    from: "A partir de",
    quantity: "Quantidade",
    add: "Levar para a sacola",
    adding: "A adicionar…",
    added: "Print na sacola.",
    viewBag: "Ver sacola",
    quantityRange: (max) => `Escolha uma quantidade entre 1 e ${max}.`,
    addFailed: "Não foi possível adicionar neste momento. Tente novamente.",
    noImage: "Imagem em breve",
  },
  card: {
    quickAdd: (name) => `Adicionar ${name} à sacola`,
    adding: "A adicionar…",
    chooseOptions: "Escolher opções",
    chooseOptionsFor: (name) => `Escolher opções de ${name}`,
    added: "Adicionado à sacola",
    addFailed: "Não foi possível adicionar. Tente novamente.",
    sortLabel: "Ordenar por",
    sortRelevance: "Relevância",
    sortPriceAsc: "Preço: do mais baixo ao mais alto",
    sortPriceDesc: "Preço: do mais alto ao mais baixo",
    results: (count) => (count === 1 ? "1 print" : `${count} prints`),
  },
  catalog: {
    searchLabel: "Procurar um print",
    allCollections: "Todos os prints",
    availableOnly: "Só os disponíveis",
    clear: "Limpar filtros",
    noResultsTitle: "Nenhum print encontrado",
    noResultsLead: "Experimente outra palavra ou limpe os filtros para ver todos os prints.",
    emptyTitle: "Estamos a preparar novos prints",
    emptyLead: "Ainda não há prints para mostrar. Volte daqui a pouco.",
    unavailable: "Indisponível",
    unavailableReason: "Este print não está disponível de momento.",
    unavailableAction: (name) => `${name}: indisponível de momento`,
    pageOf: (page, total) => `Página ${page} de ${total}`,
    paginationLabel: "Páginas de prints",
  },
  cart: {
    title: "Sacola | Memoria Print",
    heading: "A sua sacola",
    emptyTitle: "A sua sacola está vazia",
    emptyLead: "Escolha um print para começar.",
    backToCatalog: "Voltar aos prints",
    checkout: "Continuar",
    clear: "Esvaziar a sacola",
    blockedNote: "Retire da sacola os prints indisponíveis para continuar.",
    paymentNotCompleted: "O pagamento não foi concluído. A sua sacola continua aqui.",
    update: "Atualizar",
    remove: "Retirar da sacola",
    unavailable: "Este print não está disponível de momento. Retire-o da sacola para continuar.",
    sku: "Ref.",
  },
  checkout: {
    title: "Pagamento | Memoria Print",
    heading: "Para onde levamos os seus prints?",
    lead: "Confirme os seus dados. O pagamento é feito num ambiente seguro, no passo seguinte.",
    empty: "A sua sacola está vazia.",
    backToBag: "Voltar à sacola",
    submit: "Ir para o pagamento",
    sending: "A abrir o pagamento…",
    invalidField: "Confirme este campo.",
    emailInvalid: "Confirme o e-mail: tem de ter o formato nome@exemplo.com.",
    termsRequired: "Para continuar, aceite os termos de compra.",
    termsUnavailable: "Os termos de compra não estão disponíveis de momento. Tente mais tarde.",
    genericError: "Não foi possível abrir o pagamento. Tente novamente; a sua sacola foi mantida.",
    termsLink: "Ler os termos",
    formInvalid: "Reveja os campos assinalados antes de continuar.",
    termsText: "Li e aceito os termos de compra",
    termsVersion: "versão",
    country: "País de entrega",
    fields: {
      email: "E-mail",
      name: "Nome completo",
      phone: "Telefone (opcional)",
      line1: "Morada",
      line2: "Complemento (opcional)",
      postalCode: "Código postal",
      city: "Localidade",
      region: "Distrito ou região (opcional)",
    },
  },
  thanks: {
    title: "Obrigado | Memoria Print",
    heading: "Estamos a confirmar o seu pagamento",
    lead: "Assim que o pagamento for confirmado, receberá uma mensagem por e-mail. Pode demorar alguns minutos.",
    note: "Esta página não confirma o pagamento por si só. Não é preciso pagar de novo.",
    track: "Acompanhar um pedido",
    catalog: "Voltar aos prints",
  },
  track: {
    title: "Acompanhar pedido | Memoria Print",
    heading: "Acompanhe o seu pedido",
    lead: "Indique o pedido e o e-mail. Enviamos um código para confirmar que é seu.",
    order: "Número do pedido",
    email: "E-mail do pedido",
    code: "Código recebido por e-mail",
    request: "Enviar código",
    verify: "Ver pedido",
    busy: "Aguarde…",
    status: "Situação",
    total: "Total",
    statuses: {
      confirmed: "Confirmado",
      in_progress: "Em preparação",
      ready: "Pronto",
      delivering: "A caminho",
      completed: "Entregue",
      cancelled: "Cancelado",
    },
    statusFallback: "Em curso",
    invalid:
      "Não foi possível confirmar. Confirme o pedido, o e-mail e o código e tente novamente.",
  },
  summary: {
    title: "Resumo",
    items: (count) => (count === 1 ? "1 print" : `${count} prints`),
    subtotal: "Subtotal",
    shipping: "Portes",
    total: "Total",
    atPayment: "No pagamento",
    totalAtPayment: "Calculado no pagamento",
    note: "Os portes e o total são calculados por nós e mostrados na página de pagamento da Stripe, antes de confirmar.",
  },
  line: {
    decrease: (name) => `Diminuir a quantidade de ${name}`,
    increase: (name) => `Aumentar a quantidade de ${name}`,
    remove: (name) => `Retirar ${name} da sacola`,
    each: "cada",
    quantityShort: (count) => `Qtd. ${count}`,
  },
  payFlow: {
    contactTitle: "Os seus dados",
    deliveryTitle: "Entrega",
    termsTitle: "Termos de compra",
    beforePayTitle: "Antes de pagar",
    pay: "Vai pagar o total calculado por nós, com os portes, que lhe mostramos na página de pagamento da Stripe antes de confirmar.",
    card: "Os dados do cartão são tratados pela Stripe. Não passam pelos nossos servidores.",
    confirmation:
      "O pagamento só fica confirmado quando o recebemos da Stripe, e não pela página a que regressa.",
    withdrawal: "Consulte os termos de compra para as condições de devolução e de livre resolução.",
    secure: "A seguir, será levado para o ambiente seguro da Stripe.",
  },
  pdp: {
    addToBag: "Adicionar à sacola",
    shippingTitle: "Envio e pagamento",
    shippingBody:
      "Os portes e o total são calculados e mostrados na página de pagamento seguro da Stripe, antes de confirmar.",
    decrease: "Diminuir quantidade",
    increase: "Aumentar quantidade",
    quantityOf: (count) => `Quantidade: ${count}`,
    defaultVariant: "Formato único",
    galleryLabel: "Imagens do print",
    added: "Print adicionado à sacola.",
  },
  timeline: {
    label: "Estado do pedido",
    done: "concluído",
    current: "atual",
  },
};

const en: ShopTexts = {
  nav: {
    shop: "Shop",
    bag: "Bag",
    bagWithCount: (count) => `Bag, ${count}`,
    collections: "Collections",
    collectionsLabel: "Shop collections",
  },
  drawer: {
    title: "Your bag",
    description: "The prints you chose and the subtotal.",
    emptyTitle: "Your bag is empty",
    emptyLead: "When you pick a print, it shows up here.",
    browse: "Browse the prints",
    subtotal: "Subtotal",
    totalsNote: "Shipping and the total are calculated at payment.",
    viewBag: "View bag",
    checkout: "Continue",
    quantityOf: (quantity) => `Quantity: ${quantity}`,
    decrease: (name) => `Decrease the quantity of ${name}`,
    increase: (name) => `Increase the quantity of ${name}`,
    remove: (name) => `Remove ${name} from your bag`,
    unavailable: "Not available right now.",
    error: "We could not update your bag. Please try again.",
  },
  state: {
    loading: "Loading…",
    retry: "Try again",
    emptyTitle: "New prints coming soon",
    emptyLead: "There are no prints available for this country yet. Please check back soon.",
    home: "Go to the home page",
  },
  errors: {
    catalog: "We could not load the prints right now.",
    product: "We could not load this print right now.",
    cart: "We could not load your bag right now.",
    checkout: "We could not load the payment step right now.",
    cartAction: "We could not update your bag. Please check the items and try again.",
  },
  status: {
    [CatalogStatus.MarketNotOpen]: "The shop does not ship to your country yet.",
    [CatalogStatus.Unavailable]: "Unavailable right now. Please try again later.",
    [CatalogStatus.ItemUnavailable]: "This item is not available right now.",
  },
  index: {
    title: "Prints | Memoria Print",
    description:
      "Original prints to keep what matters. Pick a print, choose the size that suits you and take it home.",
    heading: "Prints to keep what matters",
    lead: "Pick a print, choose the size that suits you and take it home.",
    previous: "See previous",
    next: "See more prints",
    formats: (count) => (count === 1 ? "1 size" : `${count} sizes`),
  },
  market: {
    country: "Delivery country",
    language: "Language",
    closedOption: "My country is not on the list",
    closedPick: "What is your country?",
    placeholder: "Choose a country",
  },
  waitlist: {
    title: "The shop has not reached your country yet",
    lead: "Leave your email and we will let you know when it is time to receive your prints.",
    email: "Your email",
    submit: "Notify me",
    sending: "Sending…",
    emailInvalid: "Please check the email: it must look like name@example.com.",
    disabledReason: "Tick the consent box and fill in the email to continue.",
    policy: "Privacy policy",
  },
  product: {
    title: "Print | Memoria Print",
    description: "Choose the size and add this print to your bag.",
    back: "Back to prints",
    pickCountry: "Choose the delivery country in the prints list to see this item.",
    leadTime: (days) => `Made to order, in about ${days} days.`,
    variantLegend: "Choose the size",
    from: "From",
    quantity: "Quantity",
    add: "Add to bag",
    adding: "Adding…",
    added: "Print added to your bag.",
    viewBag: "View bag",
    quantityRange: (max) => `Choose a quantity between 1 and ${max}.`,
    addFailed: "We could not add it right now. Please try again.",
    noImage: "Image coming soon",
  },
  card: {
    quickAdd: (name) => `Add ${name} to your bag`,
    adding: "Adding…",
    chooseOptions: "Choose options",
    chooseOptionsFor: (name) => `Choose options for ${name}`,
    added: "Added to your bag",
    addFailed: "We could not add it. Please try again.",
    sortLabel: "Sort by",
    sortRelevance: "Relevance",
    sortPriceAsc: "Price: low to high",
    sortPriceDesc: "Price: high to low",
    results: (count) => (count === 1 ? "1 print" : `${count} prints`),
  },
  catalog: {
    searchLabel: "Search for a print",
    allCollections: "All prints",
    availableOnly: "Available only",
    clear: "Clear filters",
    noResultsTitle: "No prints found",
    noResultsLead: "Try another word or clear the filters to see every print.",
    emptyTitle: "We are preparing new prints",
    emptyLead: "There are no prints to show yet. Please check back soon.",
    unavailable: "Unavailable",
    unavailableReason: "This print is not available right now.",
    unavailableAction: (name) => `${name}: not available right now`,
    pageOf: (page, total) => `Page ${page} of ${total}`,
    paginationLabel: "Print pages",
  },
  cart: {
    title: "Bag | Memoria Print",
    heading: "Your bag",
    emptyTitle: "Your bag is empty",
    emptyLead: "Choose a print to get started.",
    backToCatalog: "Back to prints",
    checkout: "Continue",
    clear: "Empty the bag",
    blockedNote: "Remove the unavailable prints from your bag to continue.",
    paymentNotCompleted: "The payment was not completed. Your bag is still here.",
    update: "Update",
    remove: "Remove from bag",
    unavailable: "This print is not available right now. Remove it from your bag to continue.",
    sku: "Ref.",
  },
  checkout: {
    title: "Payment | Memoria Print",
    heading: "Where should we send your prints?",
    lead: "Confirm your details. Payment happens in a secure environment, in the next step.",
    empty: "Your bag is empty.",
    backToBag: "Back to bag",
    submit: "Go to payment",
    sending: "Opening payment…",
    invalidField: "Please check this field.",
    emailInvalid: "Please check the email: it must look like name@example.com.",
    termsRequired: "To continue, accept the terms of purchase.",
    termsUnavailable: "The terms of purchase are not available right now. Please try later.",
    genericError: "We could not open the payment. Please try again; your bag was kept.",
    termsLink: "Read the terms",
    formInvalid: "Please review the highlighted fields before continuing.",
    termsText: "I have read and accept the terms of purchase",
    termsVersion: "version",
    country: "Delivery country",
    fields: {
      email: "Email",
      name: "Full name",
      phone: "Phone (optional)",
      line1: "Address",
      line2: "Apartment, suite (optional)",
      postalCode: "Postal code",
      city: "City",
      region: "State or region (optional)",
    },
  },
  thanks: {
    title: "Thank you | Memoria Print",
    heading: "We are confirming your payment",
    lead: "Once the payment is confirmed, you will receive an email. It may take a few minutes.",
    note: "This page does not confirm the payment by itself. There is no need to pay again.",
    track: "Track an order",
    catalog: "Back to prints",
  },
  track: {
    title: "Track order | Memoria Print",
    heading: "Track your order",
    lead: "Enter the order and the email. We send a code to confirm it is yours.",
    order: "Order number",
    email: "Order email",
    code: "Code received by email",
    request: "Send code",
    verify: "View order",
    busy: "Please wait…",
    status: "Status",
    total: "Total",
    statuses: {
      confirmed: "Confirmed",
      in_progress: "Being prepared",
      ready: "Ready",
      delivering: "On its way",
      completed: "Delivered",
      cancelled: "Cancelled",
    },
    statusFallback: "In progress",
    invalid:
      "We could not confirm it. Please check the order, the email and the code and try again.",
  },
  summary: {
    title: "Summary",
    items: (count) => (count === 1 ? "1 print" : `${count} prints`),
    subtotal: "Subtotal",
    shipping: "Shipping",
    total: "Total",
    atPayment: "At payment",
    totalAtPayment: "Calculated at payment",
    note: "Shipping and the total are calculated by us and shown on the Stripe payment page, before you confirm.",
  },
  line: {
    decrease: (name) => `Decrease the quantity of ${name}`,
    increase: (name) => `Increase the quantity of ${name}`,
    remove: (name) => `Remove ${name} from the bag`,
    each: "each",
    quantityShort: (count) => `Qty ${count}`,
  },
  payFlow: {
    contactTitle: "Your details",
    deliveryTitle: "Delivery",
    termsTitle: "Terms of purchase",
    beforePayTitle: "Before you pay",
    pay: "You will pay the total calculated by us, with shipping, shown on the Stripe payment page before you confirm.",
    card: "Card details are handled by Stripe. They never pass through our servers.",
    confirmation:
      "The payment is only confirmed when we receive it from Stripe, not by the page you return to.",
    withdrawal: "See the terms of purchase for the return and withdrawal conditions.",
    secure: "Next, you will be taken to Stripe's secure environment.",
  },
  pdp: {
    addToBag: "Add to bag",
    shippingTitle: "Shipping and payment",
    shippingBody:
      "Shipping and the total are calculated and shown on Stripe's secure payment page before you confirm.",
    decrease: "Decrease quantity",
    increase: "Increase quantity",
    quantityOf: (count) => `Quantity: ${count}`,
    defaultVariant: "Single size",
    galleryLabel: "Print images",
    added: "Print added to your bag.",
  },
  timeline: {
    label: "Order status",
    done: "done",
    current: "current",
  },
};

const es: ShopTexts = {
  nav: {
    shop: "Tienda",
    bag: "Cesta",
    bagWithCount: (count) => `Cesta, ${count}`,
    collections: "Colecciones",
    collectionsLabel: "Colecciones de la tienda",
  },
  drawer: {
    title: "Tu cesta",
    description: "Los prints que elegiste y el subtotal.",
    emptyTitle: "Tu cesta está vacía",
    emptyLead: "Cuando elijas un print, aparecerá aquí.",
    browse: "Ver los prints",
    subtotal: "Subtotal",
    totalsNote: "Los gastos de envío y el total se calculan en el pago.",
    viewBag: "Ver cesta",
    checkout: "Continuar",
    quantityOf: (quantity) => `Cantidad: ${quantity}`,
    decrease: (name) => `Disminuir la cantidad de ${name}`,
    increase: (name) => `Aumentar la cantidad de ${name}`,
    remove: (name) => `Quitar ${name} de la cesta`,
    unavailable: "No disponible por ahora.",
    error: "No pudimos actualizar la cesta. Inténtalo de nuevo.",
  },
  state: {
    loading: "Cargando…",
    retry: "Intentarlo de nuevo",
    emptyTitle: "Pronto, nuevos prints por aquí",
    emptyLead: "Todavía no hay prints disponibles para este país. Vuelve en un rato.",
    home: "Ir al inicio",
  },
  errors: {
    catalog: "No se pudieron cargar los prints en este momento.",
    product: "No se pudo cargar este print en este momento.",
    cart: "No se pudo cargar la cesta en este momento.",
    checkout: "No se pudo cargar el pago en este momento.",
    cartAction: "No se pudo actualizar la cesta. Revisa los artículos e inténtalo de nuevo.",
  },
  status: {
    [CatalogStatus.MarketNotOpen]: "La tienda todavía no envía a tu país.",
    [CatalogStatus.Unavailable]: "No disponible por ahora. Inténtalo de nuevo más tarde.",
    [CatalogStatus.ItemUnavailable]: "Este artículo no está disponible por ahora.",
  },
  index: {
    title: "Prints | Memoria Print",
    description:
      "Prints de autor para guardar lo que importa. Elige un print, el formato que te encaje y llévalo a casa.",
    heading: "Prints para guardar lo que importa",
    lead: "Elige un print, el formato que te encaje y llévalo a casa.",
    previous: "Ver los anteriores",
    next: "Ver más prints",
    formats: (count) => (count === 1 ? "1 formato" : `${count} formatos`),
  },
  market: {
    country: "País de entrega",
    language: "Idioma",
    closedOption: "Mi país no está en la lista",
    closedPick: "¿Cuál es tu país?",
    placeholder: "Elige el país",
  },
  waitlist: {
    title: "La tienda todavía no ha llegado a tu país",
    lead: "Déjanos tu email y te avisamos cuando sea el momento de recibir tus prints.",
    email: "Tu email",
    submit: "Quiero recibir el aviso",
    sending: "Enviando…",
    emailInvalid: "Revisa el email: debe tener el formato nombre@ejemplo.com.",
    disabledReason: "Marca la aceptación y rellena el email para continuar.",
    policy: "Política de privacidad",
  },
  product: {
    title: "Print | Memoria Print",
    description: "Elige el formato y lleva este print a tu cesta.",
    back: "Volver a los prints",
    pickCountry: "Elige el país de entrega en la lista de prints para ver este artículo.",
    leadTime: (days) => `Fabricado bajo pedido, en unos ${days} días.`,
    variantLegend: "Elige el formato",
    from: "Desde",
    quantity: "Cantidad",
    add: "Añadir a la cesta",
    adding: "Añadiendo…",
    added: "Print añadido a la cesta.",
    viewBag: "Ver cesta",
    quantityRange: (max) => `Elige una cantidad entre 1 y ${max}.`,
    addFailed: "No se pudo añadir en este momento. Inténtalo de nuevo.",
    noImage: "Imagen próximamente",
  },
  card: {
    quickAdd: (name) => `Añadir ${name} a la cesta`,
    adding: "Añadiendo…",
    chooseOptions: "Elegir opciones",
    chooseOptionsFor: (name) => `Elegir opciones de ${name}`,
    added: "Añadido a la cesta",
    addFailed: "No se pudo añadir. Inténtalo de nuevo.",
    sortLabel: "Ordenar por",
    sortRelevance: "Relevancia",
    sortPriceAsc: "Precio: de menor a mayor",
    sortPriceDesc: "Precio: de mayor a menor",
    results: (count) => (count === 1 ? "1 print" : `${count} prints`),
  },
  catalog: {
    searchLabel: "Buscar un print",
    allCollections: "Todos los prints",
    availableOnly: "Solo los disponibles",
    clear: "Quitar filtros",
    noResultsTitle: "No encontramos ningún print",
    noResultsLead: "Prueba con otra palabra o quita los filtros para ver todos los prints.",
    emptyTitle: "Estamos preparando nuevos prints",
    emptyLead: "Todavía no hay prints para mostrar. Vuelve en un rato.",
    unavailable: "No disponible",
    unavailableReason: "Este print no está disponible por ahora.",
    unavailableAction: (name) => `${name}: no disponible por ahora`,
    pageOf: (page, total) => `Página ${page} de ${total}`,
    paginationLabel: "Páginas de prints",
  },
  cart: {
    title: "Cesta | Memoria Print",
    heading: "Tu cesta",
    emptyTitle: "Tu cesta está vacía",
    emptyLead: "Elige un print para empezar.",
    backToCatalog: "Volver a los prints",
    checkout: "Continuar",
    clear: "Vaciar la cesta",
    blockedNote: "Quita de la cesta los prints no disponibles para continuar.",
    paymentNotCompleted: "El pago no se completó. Tu cesta sigue aquí.",
    update: "Actualizar",
    remove: "Quitar de la cesta",
    unavailable: "Este print no está disponible por ahora. Quítalo de la cesta para continuar.",
    sku: "Ref.",
  },
  checkout: {
    title: "Pago | Memoria Print",
    heading: "¿Adónde llevamos tus prints?",
    lead: "Confirma tus datos. El pago se hace en un entorno seguro, en el paso siguiente.",
    empty: "Tu cesta está vacía.",
    backToBag: "Volver a la cesta",
    submit: "Ir al pago",
    sending: "Abriendo el pago…",
    invalidField: "Revisa este campo.",
    emailInvalid: "Revisa el email: debe tener el formato nombre@ejemplo.com.",
    termsRequired: "Para continuar, acepta los términos de compra.",
    termsUnavailable: "Los términos de compra no están disponibles por ahora. Inténtalo más tarde.",
    genericError: "No se pudo abrir el pago. Inténtalo de nuevo; tu cesta se ha conservado.",
    termsLink: "Leer los términos",
    formInvalid: "Revisa los campos marcados antes de continuar.",
    termsText: "He leído y acepto los términos de compra",
    termsVersion: "versión",
    country: "País de entrega",
    fields: {
      email: "Email",
      name: "Nombre completo",
      phone: "Teléfono (opcional)",
      line1: "Dirección",
      line2: "Complemento (opcional)",
      postalCode: "Código postal",
      city: "Ciudad",
      region: "Provincia o región (opcional)",
    },
  },
  thanks: {
    title: "Gracias | Memoria Print",
    heading: "Estamos confirmando tu pago",
    lead: "En cuanto se confirme el pago, recibirás un email. Puede tardar unos minutos.",
    note: "Esta página no confirma el pago por sí sola. No hace falta pagar de nuevo.",
    track: "Seguir un pedido",
    catalog: "Volver a los prints",
  },
  track: {
    title: "Seguir pedido | Memoria Print",
    heading: "Sigue tu pedido",
    lead: "Indica el pedido y el email. Enviamos un código para confirmar que es tuyo.",
    order: "Número de pedido",
    email: "Email del pedido",
    code: "Código recibido por email",
    request: "Enviar código",
    verify: "Ver pedido",
    busy: "Espera…",
    status: "Estado",
    total: "Total",
    statuses: {
      confirmed: "Confirmado",
      in_progress: "En preparación",
      ready: "Listo",
      delivering: "En camino",
      completed: "Entregado",
      cancelled: "Cancelado",
    },
    statusFallback: "En curso",
    invalid: "No se pudo confirmar. Revisa el pedido, el email y el código e inténtalo de nuevo.",
  },
  summary: {
    title: "Resumen",
    items: (count) => (count === 1 ? "1 print" : `${count} prints`),
    subtotal: "Subtotal",
    shipping: "Gastos de envío",
    total: "Total",
    atPayment: "En el pago",
    totalAtPayment: "Calculado en el pago",
    note: "Los gastos de envío y el total los calculamos nosotros y se muestran en la página de pago de Stripe, antes de confirmar.",
  },
  line: {
    decrease: (name) => `Reducir la cantidad de ${name}`,
    increase: (name) => `Aumentar la cantidad de ${name}`,
    remove: (name) => `Quitar ${name} de la cesta`,
    each: "cada uno",
    quantityShort: (count) => `Cant. ${count}`,
  },
  payFlow: {
    contactTitle: "Tus datos",
    deliveryTitle: "Entrega",
    termsTitle: "Términos de compra",
    beforePayTitle: "Antes de pagar",
    pay: "Pagarás el total calculado por nosotros, con el envío, que te mostramos en la página de pago de Stripe antes de confirmar.",
    card: "Los datos de la tarjeta los gestiona Stripe. No pasan por nuestros servidores.",
    confirmation:
      "El pago solo queda confirmado cuando lo recibimos de Stripe, y no por la página a la que vuelves.",
    withdrawal:
      "Consulta los términos de compra para las condiciones de devolución y desistimiento.",
    secure: "A continuación, irás al entorno seguro de Stripe.",
  },
  pdp: {
    addToBag: "Añadir a la cesta",
    shippingTitle: "Envío y pago",
    shippingBody:
      "El envío y el total se calculan y se muestran en la página de pago seguro de Stripe antes de confirmar.",
    decrease: "Disminuir cantidad",
    increase: "Aumentar cantidad",
    quantityOf: (count) => `Cantidad: ${count}`,
    defaultVariant: "Formato único",
    galleryLabel: "Imágenes del print",
    added: "Print añadido a tu cesta.",
  },
  timeline: {
    label: "Estado del pedido",
    done: "completado",
    current: "actual",
  },
};

export const shopTexts: Record<Language, ShopTexts> = { pt, en, es };
