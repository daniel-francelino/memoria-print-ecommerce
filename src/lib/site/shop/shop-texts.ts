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

export const ACCOUNT_SCREEN_KEYS = [
  "signIn",
  "signUp",
  "forgot",
  "code",
  "password",
  "resetPassword",
  "orders",
  "orderDetail",
  "settings",
] as const;
export type AccountScreenKey = (typeof ACCOUNT_SCREEN_KEYS)[number];

export const ACCOUNT_FORM_KEYS = [
  "signIn",
  "signUp",
  "forgot",
  "password",
  "resetPassword",
] as const;
export type AccountFormKey = (typeof ACCOUNT_FORM_KEYS)[number];

export const ACCOUNT_STATE_KEYS = [
  "expired",
  "locked",
  "rateLimited",
  "generic",
  "notFound",
] as const;
export type AccountStateKey = (typeof ACCOUNT_STATE_KEYS)[number];

export const ACCOUNT_SECURITY_EVENT_KEYS = [
  "passwordChanged",
  "passwordReset",
  "credentialAdded",
  "credentialRemoved",
  "emailChanged",
  "sessionsRevoked",
  "locked",
  "googleLinked",
] as const;
export type AccountSecurityEventKey = (typeof ACCOUNT_SECURITY_EVENT_KEYS)[number];

type BlockedStatus = Exclude<CatalogStatus, typeof CatalogStatus.Ok>;

export interface ShopTexts {
  nav: {
    bag: string;
    bagWithCount: (count: number) => string;
    collections: string;
    collectionsLabel: string;
    home: string;
    account: string;
    signIn: string;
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
    unavailableAction: (name: string) => string;
    showMore: string;
    showing: (shown: number, total: number) => string;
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
  account: {
    title: Record<AccountScreenKey, string>;
    heading: Record<AccountFormKey, string>;
    lead: Record<AccountFormKey, string>;
    email: string;
    emailHint: string;
    password: {
      label: string;
      show: string;
      invalid: string;
      useCode: string;
      forgot: string;
    };
    newPassword: string;
    confirmPassword: string;
    policy: { hint: string; short: string; common: string; email: string; mismatch: string };
    method: { code: string; password: string; google: string; or: string };
    link: { forgot: string; signUp: string; hasAccount: string; usePassword: string };
    terms: string;
    skip: string;
    code: {
      title: { login: string; reset: string; linkGoogle: string; changeEmail: string };
      help: (email: string, minutes: number) => string;
      label: string;
      confirm: string;
      resend: string;
      resendIn: (seconds: number) => string;
      another: string;
      invalid: string;
      expired: string;
    };
    sent: string;
    stepUpSent: (email: string) => string;
    submit: string;
    busy: string;
    orders: {
      heading: string;
      listLabel: string;
      signedInAs: (email: string) => string;
      empty: string;
      emptyHint: string;
      emptyCta: string;
      total: string;
      items: (count: number) => string;
      loadMore: string;
      loadError: string;
      support: string;
    };
    orderDetail: { back: string; notFound: string };
    nav: { label: string; orders: string; settings: string; signOut: string };
    signOutFailed: string;
    state: {
      title: Record<AccountStateKey, string>;
      body: Record<AccountStateKey, string>;
      retry: string;
      backToSignIn: string;
      backToOrders: string;
    };
    error: { oauth: string };
    passwordSaved: string;
    settings: {
      heading: string;
      lead: string;
      linkedNotice: string;
      unlinkedNotice: string;
      failed: string;
      methods: {
        heading: string;
        code: string;
        codeState: string;
        password: string;
        passwordSet: string;
        passwordNotSet: string;
        setPassword: string;
        changePassword: string;
        google: string;
        googleLinked: string;
        googleNotLinked: string;
        linkGoogle: string;
        unlink: string;
        unlinkTitle: string;
        unlinkBody: string;
        unlinkConfirm: string;
        cancel: string;
        stepUpHint: string;
      };
      language: {
        heading: string;
        label: string;
        save: string;
        saved: string;
        conflict: string;
        reload: string;
        failed: string;
        options: { pt: string; en: string; es: string };
      };
      more: {
        heading: string;
        email: string;
        sessions: string;
        erase: string;
      };
    };
    linkGoogle: {
      title: string;
      heading: string;
      lead: (email: string) => string;
    };
    sessions: {
      title: string;
      heading: string;
      lead: string;
      listLabel: string;
      current: string;
      unknownDevice: string;
      country: (name: string) => string;
      createdAt: (date: string) => string;
      lastSeen: (date: string) => string;
      revoke: string;
      revokeFor: (label: string) => string;
      revoked: string;
      revokeOthers: string;
      revokeOthersDone: string;
      stepUpHint: string;
      noOthers: string;
      loadError: string;
      listUnavailable: string;
      back: string;
      activity: {
        heading: string;
        listLabel: string;
        empty: string;
        loadError: string;
        unknown: string;
        events: Record<AccountSecurityEventKey, string>;
      };
    };
    emailChange: {
      title: string;
      heading: string;
      lead: string;
      warning: string;
      newEmail: string;
      send: string;
      sent: string;
      codeHelp: (email: string) => string;
      confirm: string;
      resend: string;
      another: string;
      invalid: string;
      doneHeading: string;
      done: string;
      back: string;
    };
    erase: {
      title: string;
      heading: string;
      lead: string;
      deletesTitle: string;
      deletes: string[];
      keepsTitle: string;
      keeps: string[];
      reentry: string;
      stepUpHint: string;
      confirm: string;
      submit: string;
      goodbyeHeading: string;
      goodbyeBody: string;
      goodbyeSignIn: string;
      goodbyeShop: string;
      back: string;
    };
  };
}

const pt: ShopTexts = {
  nav: {
    bag: "Sacola",
    bagWithCount: (count) => `Sacola, ${count}`,
    collections: "Coleções",
    collectionsLabel: "Coleções da loja",
    home: "Início",
    account: "A minha conta",
    signIn: "Entrar",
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
    unavailableAction: (name) => `${name}: indisponível de momento`,
    showMore: "Mostrar mais prints",
    showing: (shown, total) => `A mostrar ${shown} de ${total}`,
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
  account: {
    title: {
      signIn: "Entrar | Memoria Print",
      signUp: "Criar conta | Memoria Print",
      forgot: "Recuperar palavra-passe | Memoria Print",
      code: "Introduzir código | Memoria Print",
      password: "Entrar com palavra-passe | Memoria Print",
      resetPassword: "Definir palavra-passe | Memoria Print",
      orders: "Os seus pedidos | Memoria Print",
      orderDetail: "Pedido | Memoria Print",
      settings: "Definições | Memoria Print",
    },
    heading: {
      signIn: "Entrar",
      signUp: "Criar conta",
      forgot: "Recuperar palavra-passe",
      password: "Entrar com palavra-passe",
      resetPassword: "Definir palavra-passe",
    },
    lead: {
      signIn: "Indique o seu e-mail. Enviamos um código para entrar, sem palavra-passe.",
      signUp: "Indique o seu e-mail. Enviamos um código para criar a sua conta.",
      forgot: "Indique o seu e-mail. Enviamos um código para definir uma nova palavra-passe.",
      password: "Entre com o seu e-mail e a sua palavra-passe.",
      resetPassword: "Escolha a palavra-passe da sua conta.",
    },
    email: "E-mail",
    emailHint: "Os pedidos feitos com este e-mail aparecem na sua conta.",
    password: {
      label: "Palavra-passe",
      show: "Mostrar palavra-passe",
      invalid:
        "E-mail ou palavra-passe incorretos. Também pode entrar com um código enviado por e-mail.",
      useCode: "Enviar-me um código",
      forgot: "Esqueci-me da palavra-passe",
    },
    newPassword: "Nova palavra-passe",
    confirmPassword: "Confirmar palavra-passe",
    policy: {
      hint: "10 ou mais caracteres. Quanto mais longa, melhor. Pode colar.",
      short: "Use pelo menos 10 caracteres.",
      common: "Esta palavra-passe é demasiado comum. Escolha outra.",
      email: "A palavra-passe não pode conter parte do seu e-mail.",
      mismatch: "As palavras-passe não coincidem.",
    },
    method: {
      code: "Continuar com código por e-mail",
      password: "Entrar com palavra-passe",
      google: "Continuar com Google",
      or: "ou",
    },
    link: {
      forgot: "Esqueci-me da palavra-passe",
      signUp: "Novo por aqui? Criar conta",
      hasAccount: "Já tem conta? Entrar",
      usePassword: "Usar palavra-passe",
    },
    terms: "Ao continuar, aceita os termos de compra e a política de privacidade.",
    skip: "Saltar por agora",
    code: {
      title: {
        login: "Introduza o código",
        reset: "Introduza o código",
        linkGoogle: "Confirme que a conta é sua",
        changeEmail: "Confirme o novo e-mail",
      },
      help: (email, minutes) =>
        `Enviámos um código de 6 dígitos para ${email}. Dura ${minutes} minutos.`,
      label: "Código de 6 dígitos",
      confirm: "Confirmar",
      resend: "Reenviar código",
      resendIn: (seconds) => `Reenviar em ${seconds} s`,
      another: "Usar outro e-mail",
      invalid: "Esse código não funcionou. Confirme-o ou peça um novo.",
      expired: "O código expirou. Peça um novo.",
    },
    sent: "Se este e-mail puder ser usado, enviámos um código.",
    stepUpSent: (email) => `Enviámos um código de verificação para ${email}.`,
    submit: "Continuar",
    busy: "Aguarde…",
    orders: {
      heading: "Os seus pedidos",
      listLabel: "Lista de pedidos",
      signedInAs: (email) => `Sessão iniciada como ${email}`,
      empty: "Ainda não tem pedidos nesta conta.",
      emptyHint: "Os pedidos feitos com outro e-mail não aparecem aqui.",
      emptyCta: "Ver os prints",
      total: "Total",
      items: (count) => (count === 1 ? "1 print" : `${count} prints`),
      loadMore: "Ver mais pedidos",
      loadError: "Não foi possível carregar mais pedidos.",
      support: "Fale connosco",
    },
    orderDetail: {
      back: "Os seus pedidos",
      notFound: "Não encontrámos este pedido.",
    },
    nav: {
      label: "Conta",
      orders: "Pedidos",
      settings: "Definições",
      signOut: "Sair",
    },
    signOutFailed: "Não foi possível terminar a sessão agora. Tente novamente.",
    state: {
      title: {
        expired: "A sessão terminou",
        locked: "Demasiadas tentativas",
        rateLimited: "Demasiadas tentativas",
        generic: "Algo correu mal",
        notFound: "Não encontrámos este pedido",
      },
      body: {
        expired: "Por segurança, a sua sessão terminou. Entre de novo para continuar.",
        locked: "Demasiadas tentativas. Tente novamente mais tarde.",
        rateLimited: "Demasiadas tentativas. Tente novamente mais tarde.",
        generic: "Não foi possível concluir agora. Tente novamente.",
        notFound: "Confirme o número do pedido ou volte à lista de pedidos.",
      },
      retry: "Tentar novamente",
      backToSignIn: "Voltar a entrar",
      backToOrders: "Voltar aos pedidos",
    },
    error: {
      oauth: "Não foi possível entrar com Google. Tente novamente ou use um código por e-mail.",
    },
    passwordSaved: "Palavra-passe guardada. Os outros dispositivos terminaram a sessão.",
    settings: {
      heading: "Definições",
      lead: "Gira a forma como entra e as suas preferências.",
      linkedNotice: "Google ligado à sua conta.",
      unlinkedNotice: "Google desligado da sua conta.",
      failed: "Não foi possível concluir agora. Tente novamente.",
      methods: {
        heading: "Formas de entrar",
        code: "Código por e-mail",
        codeState: "Sempre disponível",
        password: "Palavra-passe",
        passwordSet: "Definida",
        passwordNotSet: "Não definida",
        setPassword: "Definir palavra-passe",
        changePassword: "Alterar palavra-passe",
        google: "Google",
        googleLinked: "Ligado",
        googleNotLinked: "Não ligado",
        linkGoogle: "Ligar Google",
        unlink: "Desligar Google",
        unlinkTitle: "Desligar o Google?",
        unlinkBody:
          "Deixa de poder entrar com Google. Pode continuar a entrar com um código por e-mail.",
        unlinkConfirm: "Desligar",
        cancel: "Cancelar",
        stepUpHint: "Vamos pedir-lhe que confirme que é você antes de continuar.",
      },
      language: {
        heading: "Idioma",
        label: "Idioma preferido",
        save: "Guardar idioma",
        saved: "Idioma guardado.",
        conflict: "As preferências mudaram noutro lugar. Recarregue a página e tente novamente.",
        reload: "Recarregar",
        failed: "Não foi possível guardar o idioma. Tente novamente.",
        options: { pt: "Português", en: "English", es: "Español" },
      },
      more: {
        heading: "Conta e segurança",
        email: "Alterar e-mail",
        sessions: "Sessões ativas",
        erase: "Apagar conta",
      },
    },
    linkGoogle: {
      title: "Confirmar conta | Memoria Print",
      heading: "Confirme que a conta é sua",
      lead: (email) =>
        `Já existe uma conta com este e-mail. Enviámos um código de 6 dígitos para ${email} para ligar o Google.`,
    },
    sessions: {
      title: "Sessões ativas | Memoria Print",
      heading: "Sessões ativas",
      lead: "Os dispositivos onde tem a sessão iniciada. Termine os que não reconhece.",
      listLabel: "Lista de sessões",
      current: "Este dispositivo",
      unknownDevice: "Dispositivo desconhecido",
      country: (name) => `País: ${name}`,
      createdAt: (date) => `Iniciada em ${date}`,
      lastSeen: (date) => `Última utilização: ${date}`,
      revoke: "Terminar sessão",
      revokeFor: (label) => `Terminar a sessão em ${label}`,
      revoked: "Sessão terminada nesse dispositivo.",
      revokeOthers: "Terminar sessão nos outros dispositivos",
      revokeOthersDone: "Terminou a sessão nos outros dispositivos.",
      stepUpHint: "Por segurança, pedimos um código antes de terminar todas as sessões.",
      noOthers: "Não há outras sessões ativas.",
      loadError: "Não foi possível carregar as sessões.",
      listUnavailable:
        "Não conseguimos mostrar a lista completa agora. Tente novamente dentro de instantes.",
      back: "Voltar às definições",
      activity: {
        heading: "Atividade de segurança recente",
        listLabel: "Lista de atividade de segurança",
        empty: "Ainda não há atividade de segurança.",
        loadError: "Não foi possível carregar a atividade.",
        unknown: "Atividade na conta",
        events: {
          passwordChanged: "Palavra-passe alterada",
          passwordReset: "Palavra-passe redefinida",
          credentialAdded: "Método de entrada adicionado",
          credentialRemoved: "Método de entrada removido",
          emailChanged: "E-mail alterado",
          sessionsRevoked: "Sessões terminadas",
          locked: "Entrada temporariamente bloqueada",
          googleLinked: "Conta Google associada",
        },
      },
    },
    emailChange: {
      title: "Alterar e-mail | Memoria Print",
      heading: "Alterar e-mail",
      lead: "Indique o novo e-mail. Enviamos um código para essa morada para confirmar que é sua.",
      warning:
        "Os pedidos acompanham o e-mail: depois da alteração, verá os pedidos feitos com o novo.",
      newEmail: "Novo e-mail",
      send: "Enviar código",
      sent: "Se a morada puder ser usada, enviaremos um código.",
      codeHelp: (email) => `Introduza o código de 6 dígitos enviado para ${email}.`,
      confirm: "Confirmar alteração",
      resend: "Reenviar código",
      another: "Usar outro e-mail",
      invalid: "Esse código não funcionou. Confirme-o ou peça um novo.",
      doneHeading: "E-mail alterado",
      done: "O seu e-mail foi atualizado. Avisámos a morada anterior e terminámos a sessão nos outros dispositivos.",
      back: "Voltar às definições",
    },
    erase: {
      title: "Eliminar conta | Memoria Print",
      heading: "Eliminar conta",
      lead: "Esta ação é definitiva e não pode ser anulada.",
      deletesTitle: "O que eliminamos",
      deletes: [
        "A sua conta e os métodos de entrada (código por e-mail, palavra-passe, Google).",
        "As sessões abertas e o histórico de atividade de segurança.",
        "As suas subscrições de avisos e lista de espera com este e-mail.",
      ],
      keepsTitle: "O que guardamos e porquê",
      keeps: [
        "Pedidos, pagamentos e faturas, porque a lei obriga a conservá-los.",
        "Os dados de entrega desses pedidos, apenas enquanto for necessário para isso.",
      ],
      reentry:
        "Se mais tarde entrar com este e-mail, é criada uma conta nova e vazia; os seus pedidos voltam a aparecer porque estão associados ao e-mail.",
      stepUpHint: "Por segurança, pedimos um código antes de eliminar a conta.",
      confirm: "Compreendo que a minha conta será eliminada e que isto não pode ser anulado.",
      submit: "Eliminar a minha conta",
      goodbyeHeading: "Conta eliminada",
      goodbyeBody: "A sua conta foi eliminada. Obrigado por ter estado connosco.",
      goodbyeSignIn: "Ir para entrar",
      goodbyeShop: "Ver os prints",
      back: "Voltar às definições",
    },
  },
};

const en: ShopTexts = {
  nav: {
    bag: "Bag",
    bagWithCount: (count) => `Bag, ${count}`,
    collections: "Collections",
    collectionsLabel: "Shop collections",
    home: "Home",
    account: "My account",
    signIn: "Sign in",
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
    unavailableAction: (name) => `${name}: not available right now`,
    showMore: "Show more prints",
    showing: (shown, total) => `Showing ${shown} of ${total}`,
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
  account: {
    title: {
      signIn: "Sign in | Memoria Print",
      signUp: "Create account | Memoria Print",
      forgot: "Reset password | Memoria Print",
      code: "Enter code | Memoria Print",
      password: "Sign in with password | Memoria Print",
      resetPassword: "Set password | Memoria Print",
      orders: "Your orders | Memoria Print",
      orderDetail: "Order | Memoria Print",
      settings: "Settings | Memoria Print",
    },
    heading: {
      signIn: "Sign in",
      signUp: "Create account",
      forgot: "Reset password",
      password: "Sign in with password",
      resetPassword: "Set password",
    },
    lead: {
      signIn: "Enter your email. We send a code so you can sign in, no password needed.",
      signUp: "Enter your email. We send a code to create your account.",
      forgot: "Enter your email. We send a code to set a new password.",
      password: "Sign in with your email and password.",
      resetPassword: "Choose a password for your account.",
    },
    email: "Email",
    emailHint: "Orders placed with this email show up in your account.",
    password: {
      label: "Password",
      show: "Show password",
      invalid: "Email or password incorrect. You can also sign in with an email code.",
      useCode: "Send me a code instead",
      forgot: "Forgot password",
    },
    newPassword: "New password",
    confirmPassword: "Confirm password",
    policy: {
      hint: "10 or more characters. Longer is better. Paste is fine.",
      short: "Use at least 10 characters.",
      common: "This password is too common. Choose another one.",
      email: "The password cannot contain part of your email.",
      mismatch: "The passwords do not match.",
    },
    method: {
      code: "Continue with email code",
      password: "Sign in with password",
      google: "Continue with Google",
      or: "or",
    },
    link: {
      forgot: "Forgot password",
      signUp: "New here? Create account",
      hasAccount: "Already have an account? Sign in",
      usePassword: "Use a password instead",
    },
    terms: "By continuing you accept the terms of purchase and the privacy policy.",
    skip: "Skip for now",
    code: {
      title: {
        login: "Enter the code",
        reset: "Enter the code",
        linkGoogle: "Confirm it is your account",
        changeEmail: "Confirm your new email",
      },
      help: (email, minutes) => `We sent a 6-digit code to ${email}. It lasts ${minutes} minutes.`,
      label: "6-digit code",
      confirm: "Confirm",
      resend: "Resend code",
      resendIn: (seconds) => `Resend in ${seconds} s`,
      another: "Use another email",
      invalid: "That code did not work. Check it or ask for a new one.",
      expired: "The code expired. Ask for a new one.",
    },
    sent: "If this email can be used, we sent a code.",
    stepUpSent: (email) => `We sent a verification code to ${email}.`,
    submit: "Continue",
    busy: "Please wait…",
    orders: {
      heading: "Your orders",
      listLabel: "Order list",
      signedInAs: (email) => `Signed in as ${email}`,
      empty: "You have no orders in this account yet.",
      emptyHint: "Orders placed with another email are not shown here.",
      emptyCta: "Browse the prints",
      total: "Total",
      items: (count) => (count === 1 ? "1 print" : `${count} prints`),
      loadMore: "Load more orders",
      loadError: "We could not load more orders.",
      support: "Talk to us",
    },
    orderDetail: {
      back: "Your orders",
      notFound: "We could not find this order.",
    },
    nav: {
      label: "Account",
      orders: "Orders",
      settings: "Settings",
      signOut: "Sign out",
    },
    signOutFailed: "We could not sign you out right now. Please try again.",
    state: {
      title: {
        expired: "Your session ended",
        locked: "Too many attempts",
        rateLimited: "Too many attempts",
        generic: "Something went wrong",
        notFound: "We could not find this order",
      },
      body: {
        expired: "For your security your session ended. Sign in again to continue.",
        locked: "Too many attempts. Try again later.",
        rateLimited: "Too many attempts. Try again later.",
        generic: "We could not complete this right now. Please try again.",
        notFound: "Check the order number or go back to your orders.",
      },
      retry: "Try again",
      backToSignIn: "Back to sign in",
      backToOrders: "Back to orders",
    },
    error: {
      oauth: "We could not sign you in with Google. Try again or use an email code.",
    },
    passwordSaved: "Password saved. Other devices were signed out.",
    settings: {
      heading: "Settings",
      lead: "Manage how you sign in and your preferences.",
      linkedNotice: "Google is now linked to your account.",
      unlinkedNotice: "Google was unlinked from your account.",
      failed: "We could not finish that now. Try again.",
      methods: {
        heading: "Ways to sign in",
        code: "E-mail code",
        codeState: "Always available",
        password: "Password",
        passwordSet: "Set",
        passwordNotSet: "Not set",
        setPassword: "Set password",
        changePassword: "Change password",
        google: "Google",
        googleLinked: "Linked",
        googleNotLinked: "Not linked",
        linkGoogle: "Link Google",
        unlink: "Unlink Google",
        unlinkTitle: "Unlink Google?",
        unlinkBody:
          "You will no longer be able to sign in with Google. You can still sign in with an e-mail code.",
        unlinkConfirm: "Unlink",
        cancel: "Cancel",
        stepUpHint: "We will ask you to confirm it is you before continuing.",
      },
      language: {
        heading: "Language",
        label: "Preferred language",
        save: "Save language",
        saved: "Language saved.",
        conflict: "Your preferences changed elsewhere. Reload the page and try again.",
        reload: "Reload",
        failed: "We could not save the language. Try again.",
        options: { pt: "Português", en: "English", es: "Español" },
      },
      more: {
        heading: "Account and security",
        email: "Change e-mail",
        sessions: "Active sessions",
        erase: "Delete account",
      },
    },
    linkGoogle: {
      title: "Confirm account | Memoria Print",
      heading: "Confirm it is your account",
      lead: (email) =>
        `An account with this e-mail already exists. We sent a 6-digit code to ${email} to link Google.`,
    },
    sessions: {
      title: "Active sessions | Memoria Print",
      heading: "Active sessions",
      lead: "The devices where you are signed in. Sign out of any you do not recognise.",
      listLabel: "Session list",
      current: "This device",
      unknownDevice: "Unknown device",
      country: (name) => `Country: ${name}`,
      createdAt: (date) => `Signed in on ${date}`,
      lastSeen: (date) => `Last used: ${date}`,
      revoke: "Sign out",
      revokeFor: (label) => `Sign out of ${label}`,
      revoked: "Signed out of that device.",
      revokeOthers: "Sign out of all other devices",
      revokeOthersDone: "You were signed out of all other devices.",
      stepUpHint: "For your security, we will ask for a code before signing out everywhere.",
      noOthers: "There are no other active sessions.",
      loadError: "We could not load your sessions.",
      listUnavailable: "We cannot show the full list right now. Please try again in a moment.",
      back: "Back to settings",
      activity: {
        heading: "Recent security activity",
        listLabel: "Security activity list",
        empty: "No security activity yet.",
        loadError: "We could not load the activity.",
        unknown: "Account activity",
        events: {
          passwordChanged: "Password changed",
          passwordReset: "Password reset",
          credentialAdded: "Sign-in method added",
          credentialRemoved: "Sign-in method removed",
          emailChanged: "Email changed",
          sessionsRevoked: "Sessions signed out",
          locked: "Sign-in temporarily locked",
          googleLinked: "Google account linked",
        },
      },
    },
    emailChange: {
      title: "Change email | Memoria Print",
      heading: "Change email",
      lead: "Enter the new email. We send a code to that address to confirm it is yours.",
      warning:
        "Your orders follow your email: after the change you will see the orders made with the new one.",
      newEmail: "New email",
      send: "Send code",
      sent: "If the address can be used, we will send you a code.",
      codeHelp: (email) => `Enter the 6-digit code we sent to ${email}.`,
      confirm: "Confirm change",
      resend: "Resend code",
      another: "Use another email",
      invalid: "That code did not work. Check it or ask for a new one.",
      doneHeading: "Email changed",
      done: "Your email was updated. We notified the previous address and signed out your other devices.",
      back: "Back to settings",
    },
    erase: {
      title: "Delete account | Memoria Print",
      heading: "Delete account",
      lead: "This is permanent and cannot be undone.",
      deletesTitle: "What we delete",
      deletes: [
        "Your account and sign-in methods (email code, password, Google).",
        "Open sessions and your security activity history.",
        "Your newsletter and waitlist subscriptions for this email.",
      ],
      keepsTitle: "What we keep, and why",
      keeps: [
        "Orders, payments and invoices, because the law requires us to keep them.",
        "The delivery details of those orders, only as long as that requires.",
      ],
      reentry:
        "If you sign in with this email later, a new empty account is created; your orders show up again because they are linked to the email.",
      stepUpHint: "For your security, we will ask for a code before deleting the account.",
      confirm: "I understand my account will be deleted and this cannot be undone.",
      submit: "Delete my account",
      goodbyeHeading: "Account deleted",
      goodbyeBody: "Your account was deleted. Thank you for having been with us.",
      goodbyeSignIn: "Go to sign in",
      goodbyeShop: "See the prints",
      back: "Back to settings",
    },
  },
};

const es: ShopTexts = {
  nav: {
    bag: "Cesta",
    bagWithCount: (count) => `Cesta, ${count}`,
    collections: "Colecciones",
    collectionsLabel: "Colecciones de la tienda",
    home: "Inicio",
    account: "Mi cuenta",
    signIn: "Iniciar sesión",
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
    unavailableAction: (name) => `${name}: no disponible por ahora`,
    showMore: "Mostrar más prints",
    showing: (shown, total) => `Mostrando ${shown} de ${total}`,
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
  account: {
    title: {
      signIn: "Iniciar sesión | Memoria Print",
      signUp: "Crear cuenta | Memoria Print",
      forgot: "Restablecer contraseña | Memoria Print",
      code: "Introducir código | Memoria Print",
      password: "Iniciar sesión con contraseña | Memoria Print",
      resetPassword: "Definir contraseña | Memoria Print",
      orders: "Tus pedidos | Memoria Print",
      orderDetail: "Pedido | Memoria Print",
      settings: "Ajustes | Memoria Print",
    },
    heading: {
      signIn: "Iniciar sesión",
      signUp: "Crear cuenta",
      forgot: "Restablecer contraseña",
      password: "Iniciar sesión con contraseña",
      resetPassword: "Definir contraseña",
    },
    lead: {
      signIn: "Indica tu correo. Te enviamos un código para entrar, sin contraseña.",
      signUp: "Indica tu correo. Te enviamos un código para crear tu cuenta.",
      forgot: "Indica tu correo. Te enviamos un código para definir una nueva contraseña.",
      password: "Entra con tu correo y tu contraseña.",
      resetPassword: "Elige la contraseña de tu cuenta.",
    },
    email: "Correo electrónico",
    emailHint: "Los pedidos hechos con este correo aparecen en tu cuenta.",
    password: {
      label: "Contraseña",
      show: "Mostrar contraseña",
      invalid:
        "Correo o contraseña incorrectos. También puedes entrar con un código enviado por correo.",
      useCode: "Enviarme un código",
      forgot: "He olvidado la contraseña",
    },
    newPassword: "Nueva contraseña",
    confirmPassword: "Confirmar contraseña",
    policy: {
      hint: "10 o más caracteres. Cuanto más larga, mejor. Puedes pegarla.",
      short: "Usa al menos 10 caracteres.",
      common: "Esta contraseña es demasiado común. Elige otra.",
      email: "La contraseña no puede contener parte de tu correo.",
      mismatch: "Las contraseñas no coinciden.",
    },
    method: {
      code: "Continuar con código por correo",
      password: "Entrar con contraseña",
      google: "Continuar con Google",
      or: "o",
    },
    link: {
      forgot: "He olvidado la contraseña",
      signUp: "¿Primera vez? Crear cuenta",
      hasAccount: "¿Ya tienes cuenta? Iniciar sesión",
      usePassword: "Usar contraseña",
    },
    terms: "Al continuar aceptas las condiciones de compra y la política de privacidad.",
    skip: "Omitir por ahora",
    code: {
      title: {
        login: "Introduce el código",
        reset: "Introduce el código",
        linkGoogle: "Confirma que es tu cuenta",
        changeEmail: "Confirma tu nuevo correo",
      },
      help: (email, minutes) =>
        `Enviamos un código de 6 dígitos a ${email}. Dura ${minutes} minutos.`,
      label: "Código de 6 dígitos",
      confirm: "Confirmar",
      resend: "Reenviar código",
      resendIn: (seconds) => `Reenviar en ${seconds} s`,
      another: "Usar otro correo",
      invalid: "Ese código no funcionó. Revísalo o pide uno nuevo.",
      expired: "El código caducó. Pide uno nuevo.",
    },
    sent: "Si este correo se puede usar, hemos enviado un código.",
    stepUpSent: (email) => `Hemos enviado un código de verificación a ${email}.`,
    submit: "Continuar",
    busy: "Espera…",
    orders: {
      heading: "Tus pedidos",
      listLabel: "Lista de pedidos",
      signedInAs: (email) => `Sesión iniciada como ${email}`,
      empty: "Todavía no tienes pedidos en esta cuenta.",
      emptyHint: "Los pedidos hechos con otro correo no aparecen aquí.",
      emptyCta: "Ver los prints",
      total: "Total",
      items: (count) => (count === 1 ? "1 print" : `${count} prints`),
      loadMore: "Ver más pedidos",
      loadError: "No se pudieron cargar más pedidos.",
      support: "Habla con nosotros",
    },
    orderDetail: {
      back: "Tus pedidos",
      notFound: "No encontramos este pedido.",
    },
    nav: {
      label: "Cuenta",
      orders: "Pedidos",
      settings: "Ajustes",
      signOut: "Cerrar sesión",
    },
    signOutFailed: "No se pudo cerrar la sesión ahora. Inténtalo de nuevo.",
    state: {
      title: {
        expired: "Tu sesión terminó",
        locked: "Demasiados intentos",
        rateLimited: "Demasiados intentos",
        generic: "Algo salió mal",
        notFound: "No encontramos este pedido",
      },
      body: {
        expired: "Por seguridad tu sesión terminó. Inicia sesión de nuevo para continuar.",
        locked: "Demasiados intentos. Inténtalo más tarde.",
        rateLimited: "Demasiados intentos. Inténtalo más tarde.",
        generic: "No se pudo completar ahora. Inténtalo de nuevo.",
        notFound: "Revisa el número del pedido o vuelve a tus pedidos.",
      },
      retry: "Intentar de nuevo",
      backToSignIn: "Volver a iniciar sesión",
      backToOrders: "Volver a los pedidos",
    },
    error: {
      oauth:
        "No pudimos iniciarte sesión con Google. Inténtalo de nuevo o usa un código por correo.",
    },
    passwordSaved: "Contraseña guardada. Se cerró la sesión en los demás dispositivos.",
    settings: {
      heading: "Ajustes",
      lead: "Gestione cómo entra y sus preferencias.",
      linkedNotice: "Google quedó vinculado a su cuenta.",
      unlinkedNotice: "Google se desvinculó de su cuenta.",
      failed: "No se pudo completar ahora. Inténtelo de nuevo.",
      methods: {
        heading: "Formas de entrar",
        code: "Código por correo",
        codeState: "Siempre disponible",
        password: "Contraseña",
        passwordSet: "Definida",
        passwordNotSet: "Sin definir",
        setPassword: "Definir contraseña",
        changePassword: "Cambiar contraseña",
        google: "Google",
        googleLinked: "Vinculado",
        googleNotLinked: "No vinculado",
        linkGoogle: "Vincular Google",
        unlink: "Desvincular Google",
        unlinkTitle: "¿Desvincular Google?",
        unlinkBody:
          "Ya no podrá entrar con Google. Podrá seguir entrando con un código por correo.",
        unlinkConfirm: "Desvincular",
        cancel: "Cancelar",
        stepUpHint: "Le pediremos que confirme que es usted antes de continuar.",
      },
      language: {
        heading: "Idioma",
        label: "Idioma preferido",
        save: "Guardar idioma",
        saved: "Idioma guardado.",
        conflict:
          "Las preferencias cambiaron en otro lugar. Recargue la página e inténtelo de nuevo.",
        reload: "Recargar",
        failed: "No se pudo guardar el idioma. Inténtelo de nuevo.",
        options: { pt: "Português", en: "English", es: "Español" },
      },
      more: {
        heading: "Cuenta y seguridad",
        email: "Cambiar correo",
        sessions: "Sesiones activas",
        erase: "Eliminar cuenta",
      },
    },
    linkGoogle: {
      title: "Confirmar cuenta | Memoria Print",
      heading: "Confirme que la cuenta es suya",
      lead: (email) =>
        `Ya existe una cuenta con este correo. Enviamos un código de 6 dígitos a ${email} para vincular Google.`,
    },
    sessions: {
      title: "Sesiones activas | Memoria Print",
      heading: "Sesiones activas",
      lead: "Los dispositivos en los que has iniciado sesión. Cierra los que no reconozcas.",
      listLabel: "Lista de sesiones",
      current: "Este dispositivo",
      unknownDevice: "Dispositivo desconocido",
      country: (name) => `País: ${name}`,
      createdAt: (date) => `Iniciada el ${date}`,
      lastSeen: (date) => `Último uso: ${date}`,
      revoke: "Cerrar sesión",
      revokeFor: (label) => `Cerrar la sesión en ${label}`,
      revoked: "Sesión cerrada en ese dispositivo.",
      revokeOthers: "Cerrar sesión en los demás dispositivos",
      revokeOthersDone: "Cerraste la sesión en los demás dispositivos.",
      stepUpHint: "Por seguridad, te pediremos un código antes de cerrar todas las sesiones.",
      noOthers: "No hay otras sesiones activas.",
      loadError: "No se pudieron cargar las sesiones.",
      listUnavailable:
        "Ahora no podemos mostrar la lista completa. Inténtalo de nuevo en un momento.",
      back: "Volver a ajustes",
      activity: {
        heading: "Actividad de seguridad reciente",
        listLabel: "Lista de actividad de seguridad",
        empty: "Todavía no hay actividad de seguridad.",
        loadError: "No se pudo cargar la actividad.",
        unknown: "Actividad en la cuenta",
        events: {
          passwordChanged: "Contraseña cambiada",
          passwordReset: "Contraseña restablecida",
          credentialAdded: "Método de acceso añadido",
          credentialRemoved: "Método de acceso eliminado",
          emailChanged: "Email cambiado",
          sessionsRevoked: "Sesiones cerradas",
          locked: "Acceso bloqueado temporalmente",
          googleLinked: "Cuenta de Google vinculada",
        },
      },
    },
    emailChange: {
      title: "Cambiar email | Memoria Print",
      heading: "Cambiar email",
      lead: "Indica el nuevo email. Enviamos un código a esa dirección para confirmar que es tuya.",
      warning:
        "Tus pedidos siguen a tu email: tras el cambio, verás los pedidos hechos con el nuevo.",
      newEmail: "Nuevo email",
      send: "Enviar código",
      sent: "Si la dirección puede usarse, te enviaremos un código.",
      codeHelp: (email) => `Escribe el código de 6 dígitos que enviamos a ${email}.`,
      confirm: "Confirmar cambio",
      resend: "Reenviar código",
      another: "Usar otro email",
      invalid: "Ese código no funcionó. Revísalo o pide uno nuevo.",
      doneHeading: "Email cambiado",
      done: "Tu email se ha actualizado. Avisamos a la dirección anterior y cerramos la sesión en los demás dispositivos.",
      back: "Volver a ajustes",
    },
    erase: {
      title: "Eliminar cuenta | Memoria Print",
      heading: "Eliminar cuenta",
      lead: "Esta acción es definitiva y no se puede deshacer.",
      deletesTitle: "Qué eliminamos",
      deletes: [
        "Tu cuenta y tus métodos de acceso (código por email, contraseña, Google).",
        "Las sesiones abiertas y el historial de actividad de seguridad.",
        "Tu suscripción a avisos y a la lista de espera con este email.",
      ],
      keepsTitle: "Qué conservamos y por qué",
      keeps: [
        "Pedidos, pagos y facturas, porque la ley nos obliga a conservarlos.",
        "Los datos de entrega de esos pedidos, solo mientras sea necesario para ello.",
      ],
      reentry:
        "Si más adelante vuelves a entrar con este email, se crea una cuenta nueva y vacía; tus pedidos aparecen de nuevo porque están asociados al email.",
      stepUpHint: "Por seguridad, te pediremos un código antes de eliminar la cuenta.",
      confirm: "Entiendo que se eliminará mi cuenta y que no se puede deshacer.",
      submit: "Eliminar mi cuenta",
      goodbyeHeading: "Cuenta eliminada",
      goodbyeBody: "Tu cuenta se ha eliminado. Gracias por haber estado con nosotros.",
      goodbyeSignIn: "Ir a iniciar sesión",
      goodbyeShop: "Ver los prints",
      back: "Volver a ajustes",
    },
  },
};

export const shopTexts: Record<Language, ShopTexts> = { pt, en, es };
