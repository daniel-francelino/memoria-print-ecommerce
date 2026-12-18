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

export const UNPAID_PHASE_KEYS = ["awaiting", "processing", "review", "expired", "failed"] as const;
export type UnpaidPhaseKey = (typeof UNPAID_PHASE_KEYS)[number];

export const THANKS_STATE_KEYS = ["paid", "slow", "review", "failed", "expired"] as const;
export type ThanksStateKey = (typeof THANKS_STATE_KEYS)[number];
export type ThanksNotice = { heading: string; lead: string; note: string };

export const ORDER_STAGE_KEYS = [
  "awaiting_production",
  "in_production",
  "printed",
  "shipped",
  "delivered",
  "cancelled",
  "issue",
] as const;

export const CHECKOUT_FIELD_KEYS = [
  "firstName",
  "lastName",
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
  "dataExported",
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
  consent: {
    purpose: string;
    accept: string;
    reject: string;
    privacy: string;
    footerLink: string;
    savedGranted: string;
    savedDenied: string;
  };
  footer: { legalNav: string; terms: string; privacy: string };
  errors: {
    catalog: string;
    product: string;
    cart: string;
    checkout: string;
    cartAction: string;
    accountRequired: string;
    cartNotClaimed: string;
    cartHandleLimit: string;
    cartTokenConflict: string;
    cartChanged: string;
    checkoutInProgress: string;
    awaitingLimit: string;
    shippingChanged: string;
    shippingStale: string;
    shippingMethodUnavailable: string;
  };
  status: Record<BlockedStatus, string>;
  index: {
    title: string;
    description: string;
    heading: string;
    lead: string;
  };
  market: {
    buyingIn: string;
    changeTitle: string;
    changeBody: string;
    changeConfirm: string;
    changeCancel: string;
    country: string;
    language: string;
    closedOption: string;
    closedPick: string;
    placeholder: string;
  };
  preferences: {
    trigger: string;
    language: string;
    currency: string;
    currencyChangeFailed: string;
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
  newsletter: {
    working: string;
    confirmedTitle: string;
    confirmedLead: string;
    unsubscribedTitle: string;
    unsubscribedLead: string;
    invalidTitle: string;
    invalidLead: string;
    resubscribe: string;
    home: string;
    confirmPageTitle: string;
    unsubscribePageTitle: string;
    confirmPromptTitle: string;
    confirmPromptLead: string;
    confirmButton: string;
  };
  newsletterAccount: {
    heading: string;
    loading: string;
    loadFailed: string;
    retry: string;
    opensNewTab: string;
    savedOn: string;
    savedOff: string;
    failed: string;
    rateLimited: string;
    policy: string;
  };
  waitlistPages: {
    working: string;
    promptConfirmTitle: string;
    promptConfirmLead: string;
    confirmButton: string;
    promptForgetTitle: string;
    promptForgetLead: string;
    forgetButton: string;
    confirmedTitle: string;
    confirmedLead: string;
    forgottenTitle: string;
    forgottenLead: string;
    invalidTitle: string;
    invalidLead: string;
    catalog: string;
    home: string;
    confirmPageTitle: string;
    forgetPageTitle: string;
  };
  product: {
    title: string;
    description: string;
    back: string;
    leadTime: (days: number) => string;
    variantLegend: string;
    from: string;
    previousPrice: string;
    quantity: string;
    add: string;
    adding: string;
    added: string;
    viewBag: string;
    quantityRange: (max: number) => string;
    addFailed: string;
    noImage: string;
  };
  favorites: {
    navLabel: string;
    title: string;
    heading: string;
    lead: string;
    add: (name: string) => string;
    remove: (name: string) => string;
    signIn: (name: string) => string;
    saveFailed: string;
    limit: string;
    empty: string;
    emptyHint: string;
    emptyCta: string;
    loadError: string;
    from: string;
    addToBag: string;
    addAll: string;
    adding: string;
    added: string;
    chooseOptions: string;
    failedItem: string;
    addSummary: (added: number, total: number) => string;
    unavailable: string;
    unavailableName: string;
    removeTooltip: string;
    removing: string;
    addToBagFor: (name: string) => string;
    removedMessage: (name: string) => string;
    savedBy: (count: string) => string;
  };
  cancellation: {
    button: string;
    dialogTitle: string;
    dialogBody: string;
    confirm: string;
    keep: string;
    working: string;
    cancelled: string;
    verifying: string;
    previousFailed: string;
    previousFailedHelp: string;
    notEligible: string;
    notEligibleHelp: string;
    quietHeading: string;
    failed: string;
  };
  invoices: {
    heading: string;
    listLabel: string;
    invoice: string;
    creditNote: string;
    open: string;
    opening: string;
    openFor: (label: string, reference: string) => string;
    loading: string;
    retry: string;
    failed: string;
  };
  receipt: {
    button: string;
    buttonFor: (number: string) => string;
    opening: string;
    retry: string;
    failed: string;
  };
  reorder: {
    button: string;
    buttonFor: (number: string) => string;
    adding: string;
    summary: (added: number, total: number) => string;
    viewBag: string;
    noneAdded: string;
    notFound: string;
    empty: string;
    marketClosed: string;
    failed: string;
    unavailable: string;
    limit: string;
    closed: string;
    lineFailed: string;
    lineIssue: (name: string, reason: string) => string;
  };
  addresses: {
    navLabel: string;
    title: string;
    heading: string;
    lead: string;
    listLabel: string;
    empty: string;
    emptyHint: string;
    count: (count: number, max: number) => string;
    add: string;
    addTitle: string;
    editTitle: string;
    loadError: string;
    fields: {
      label: string;
      line1: string;
      line2: string;
      city: string;
      region: string;
      postalCode: string;
      country: string;
      countryPlaceholder: string;
      countryEmpty: string;
    };
    errors: {
      required: string;
      tooLong: (max: number) => string;
      characters: string;
      postalPortugal: string;
      country: string;
      regionRequired: string;
    };
    save: string;
    saving: string;
    cancel: string;
    edit: string;
    editFor: (name: string) => string;
    remove: string;
    removeFor: (name: string) => string;
    deleteTitle: string;
    deleteBody: string;
    deleteConfirm: string;
    deleted: string;
    setDefault: string;
    setDefaultFor: (name: string) => string;
    defaultBadge: string;
    defaultSet: string;
    setDefaultFailed: string;
    saveFailed: string;
    deleteFailed: string;
    limit: string;
    conflict: string;
    gone: string;
    invalid: string;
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
    unavailable: string;
    sku: string;
    clearTitle: string;
    clearBody: string;
    clearCancel: string;
    clearConfirm: string;
    liveRemoved: (name: string) => string;
    liveCleared: string;
    liveSubtotal: (amount: string) => string;
  };
  checkout: {
    title: string;
    heading: string;
    lead: string;
    empty: string;
    submit: string;
    sending: string;
    invalidField: string;
    postalCodeRequired: string;
    regionRequiredLabel: string;
    termsUnavailable: string;
    genericError: string;
    attemptExpired: string;
    formInvalid: string;
    saveToAccount: string;
    saveToAccountHint: string;
    saveToAccountFailed: string;
    saveAddress: string;
    countryMismatch: (name: string) => string;
    orderNotice: { lead: string; terms: string; join: string; privacy: string; end: string };
    fields: Record<CheckoutFieldKey, string>;
  };
  checkoutGate: {
    heading: string;
    lead: string;
    bagKept: string;
    termsNote: string;
    mergedNotice: (count: number) => string;
    droppedNotice: (count: number) => string;
  };
  shipping: {
    title: string;
    loading: string;
    error: string;
    retry: string;
    unavailable: string;
    noSingleQuote: string;
    cartBlocked: string;
    eta: (min: number, max: number) => string;
    etaUpTo: (max: number) => string;
    fallbackName: (position: number) => string;
    delivery: (date: string) => string;
    confirmChanged: string;
    confirmButton: string;
    priceChanged: (previous: string, current: string) => string;
    optionsLabel: string;
    needsAddress: string;
  };
  checkoutAddresses: {
    deliverTo: (name: string) => string;
    deliverToAddress: string;
    change: string;
    choose: string;
    newAddress: string;
    newAddressTitle: string;
    useSaved: string;
    otherCountry: string;
  };
  thanks: {
    title: string;
    heading: string;
    lead: string;
    note: string;
    accountOrders: string;
    codeLabel: string;
    codeLine: (code: string) => string;
    viewOrder: string;
    payAgain: string;
    backToBag: string;
    states: Record<ThanksStateKey, ThanksNotice>;
  };
  unpaid: {
    sectionHeading: string;
    listLabel: string;
    badges: Record<UnpaidPhaseKey, string>;
    hints: Record<UnpaidPhaseKey, string>;
    codeLabel: string;
    noNumberNote: string;
    shipToLine: (name: string) => string;
    payNow: string;
    payNowFor: (code: string) => string;
    restart: string;
    paying: string;
    payUntil: (time: string) => string;
    restartHint: string;
    payError: string;
    restartNeeded: string;
    backToBag: string;
    viewPrints: string;
    closedOn: (date: string) => string;
    paidRedirect: string;
  };
  support: {
    link: string;
    generalSubject: string;
    orderSubject: string;
    newTitle: string;
    newHeading: string;
    newLead: string;
    categoryLabel: string;
    categories: { order: string; dataRequest: string; other: string };
    kindLabel: string;
    kinds: { access: string; erasure: string; rectification: string; other: string };
    dataHint: string;
    dataEraseLink: string;
    orderLabel: string;
    subjectLabel: string;
    bodyLabel: string;
    bodyCount: (used: number, max: number) => string;
    attachmentsLabel: string;
    attachmentsHint: string;
    addImages: string;
    removeImage: (name: string) => string;
    previewAlt: (name: string) => string;
    imageCount: (used: number, max: number) => string;
    honeypotLabel: string;
    submit: string;
    sending: string;
    errors: {
      category: string;
      kind: string;
      subject: string;
      body: string;
      order: string;
      orderNotFound: string;
      attachmentMime: string;
      attachmentSize: string;
      attachmentCount: string;
      attachmentUnavailable: string;
      requestTooLarge: string;
      limit: string;
      rateLimited: string;
      generic: string;
    };
    successHeading: string;
    successBody: string;
    successView: string;
    successSubject: string;
    successBack: string;
    successAgain: string;
    emailFallback: string;
    navLabel: string;
    orderHelp: string;
    ticketLink: string;
    listTitle: string;
    listHeading: string;
    listLead: string;
    listLabel: string;
    loadMore: string;
    loadError: string;
    emptyTitle: string;
    emptyBody: string;
    emptyCta: string;
    newRequest: string;
    orderRef: (number: string) => string;
    lastActivity: (date: string) => string;
    statuses: { open: string; answered: string; waitingCustomer: string; closed: string };
    statusHints: { open: string; answered: string; waitingCustomer: string; closed: string };
    threadTitle: string;
    back: string;
    openedOn: (date: string) => string;
    messagesLabel: string;
    authors: { customer: string; staff: string };
    notFoundTitle: string;
    notFoundBody: string;
    attachmentsShown: string;
    attachmentLoading: string;
    attachmentError: string;
    attachmentOpen: (name: string) => string;
    attachmentAlt: (name: string) => string;
    attachmentNameless: string;
    replyLabel: string;
    replySending: string;
    closedReopen: string;
    closedExpired: string;
    replyUnavailable: string;
    closeButton: string;
    closeTitle: string;
    closeBody: string;
    closeConfirm: string;
    closeCancel: string;
    closing: string;
    closeDone: string;
    expired: string;
    messageLimit: string;
    attachmentLimit: string;
    emptyChat: string;
    today: string;
    yesterday: string;
    notSent: string;
    discard: string;
    newMessages: string;
    sendTooltipEnter: string;
    retry: string;
    closedBanner: string;
    sendLabel: string;
    sendTooltip: string;
    attachLabel: string;
    backShort: string;
    typeMessage: string;
  };
  dataRequest: {
    heading: string;
    body: string;
    subject: string;
    link: string;
    requestHeading: string;
    eraseHint: string;
  };
  claim: {
    heading: string;
    body: string;
    signUp: string;
    signIn: string;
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
    stages: Record<(typeof ORDER_STAGE_KEYS)[number], string>;
    paymentConfirmed: string;
    statusFallback: string;
    invalid: string;
  };
  summary: {
    title: string;
    items: (count: number) => string;
    subtotal: string;
    products: string;
    shipping: string;
    total: string;
    atPayment: string;
    totalAtPayment: string;
    shippingUnknown: string;
    shippingPending: string;
    shippingUnavailable: string;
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
    itemsTitle: string;
  };
  sizeGuide: {
    button: string;
    title: string;
    close: string;
  };
  pdp: {
    addToBag: string;
    decrease: string;
    increase: string;
    quantityOf: (count: number) => string;
    defaultVariant: string;
    galleryLabel: string;
    added: string;
    zoomOpen: string;
    zoomTitle: string;
    zoomIn: string;
    zoomOut: string;
    zoomClose: string;
    zoomHint: string;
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
    terms: { lead: string; terms: string; join: string; privacy: string; end: string };
    skip: string;
    code: {
      title: {
        login: string;
        reset: string;
        signUp: string;
        linkGoogle: string;
        changeEmail: string;
      };
      help: (email: string, minutes: number) => string;
      label: string;
      confirm: string;
      resend: string;
      resendIn: (seconds: number) => string;
      resendReady: string;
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
      emptyCta: string;
      emptyFavoritesBefore: string;
      emptyFavoritesLink: string;
      emptyFavoritesAfter: string;
      total: string;
      items: (count: number) => string;
      loadMore: string;
      loadError: string;
      support: string;
      countLine: (count: string) => string;
      placedOn: string;
      shipTo: string;
      orderNumber: string;
      viewDetails: string;
      viewDetailsFor: (code: string) => string;
      moreItems: (count: number) => string;
      quantityLabel: (count: number) => string;
    };
    customOrders: {
      heading: string;
      listLabel: string;
      due: (date: string) => string;
      awaitingApproval: string;
      withLink: string;
      withoutLink: string;
      loadError: string;
    };
    orderDetail: {
      back: string;
      notFound: string;
      breadcrumbLabel: string;
      breadcrumbAccount: string;
      breadcrumbOrders: string;
      title: string;
      placedOn: (date: string) => string;
      orderNumber: (code: string) => string;
      shipTo: string;
      payment: string;
      paymentMethods: { card: string; mbway: string; transfer: string; other: string };
      paymentCard: (brand: string, last4: string) => string;
      summary: string;
      subtotal: string;
      shipping: string;
      tax: string;
      total: string;
      itemsLabel: string;
      unitPrice: (amount: string) => string;
      quantity: (count: number) => string;
      viewProduct: string;
      actions: string;
      pdf: {
        title: string;
        item: string;
        quantity: string;
        unitPrice: string;
        lineTotal: string;
        button: string;
        buttonFor: (number: string) => string;
        preparing: string;
        retry: string;
        failed: string;
      };
    };
    nav: {
      label: string;
      orders: string;
      settings: string;
      signOut: string;
      signingOut: string;
    };
    signOutFailed: string;
    header: { greeting: string; greetingNamed: (first: string) => string };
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
      manage: string;
      profile: {
        heading: string;
        firstName: string;
        lastName: string;
        phone: string;
        phoneCountry: string;
        save: string;
        saved: string;
        nameTooLong: (max: number) => string;
        nameInvalid: string;
        phoneInvalid: string;
        failed: string;
        conflict: string;
        reload: string;
      };
      danger: { heading: string; body: string; action: string };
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
      };
      more: {
        heading: string;
        email: string;
        sessions: string;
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
      revoke: string;
      revokeFor: (label: string) => string;
      revoked: string;
      revokeOthers: string;
      revokeOthersDone: string;
      stepUpHint: string;
      loadError: string;
      listUnavailable: string;
      devicesHeading: string;
      deviceCount: (count: number) => string;
      lastSeenLabel: string;
      startedLabel: string;
      countryLabel: string;
      justNow: string;
      onlyThisDeviceTitle: string;
      onlyThisDeviceBody: string;
      revoking: string;
      back: string;
      activity: {
        heading: string;
        listLabel: string;
        empty: string;
        loadError: string;
        unknown: string;
        today: string;
        yesterday: string;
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
  productBlocks: {
    learnMoreLink: string;
    learnMoreDescription: string;
    close: string;
    comparisonExpand: (title: string) => string;
    comparisonCollapse: (title: string) => string;
    comparisonFallbackTitle: string;
  };
  reviewsList: {
    heading: string;
    anonymous: string;
    starsLabel: (rating: number, max: number) => string;
    averageLabel: (average: string, count: string) => string;
    countLabel: (count: string) => string;
    showMore: string;
    loadingMore: string;
    loadMoreFailed: string;
  };
  reviewForm: {
    pageTitle: string;
    loading: string;
    invalidTitle: string;
    invalidLead: string;
    heading: string;
    lead: string;
    productLabel: string;
    ratingLegend: string;
    starsLabel: (rating: number, max: number) => string;
    bodyLabel: string;
    bodyHint: (max: number) => string;
    anonymousLabel: string;
    anonymousHelp: string;
    anonymousOnly: string;
    submit: string;
    submitting: string;
    ratingRequired: string;
    bodyRequired: string;
    failed: string;
    rateLimited: string;
    thanksTitle: string;
    thanksLead: string;
    deleteLead: string;
    deleteButton: string;
    deleteConfirm: string;
    deleteConfirmYes: string;
    deleteCancel: string;
    deleting: string;
    deleteFailed: string;
    deletedTitle: string;
    deletedLead: string;
    alreadyTitle: string;
    alreadyLead: string;
    home: string;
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
    viewBag: "Ver sacola",
    checkout: "Continuar",
    quantityOf: (quantity) => `Quantidade: ${quantity}`,
    decrease: (name) => `Diminuir a quantidade de ${name}`,
    increase: (name) => `Aumentar a quantidade de ${name}`,
    remove: (name) => `Retirar ${name} da sacola`,
    unavailable: "Indisponível de momento.",
    error: "Não foi possível atualizar a sacola. Tente novamente.",
  },
  consent: {
    purpose: "Usamos medição anónima para melhorar a loja.",
    accept: "Aceitar",
    reject: "Recusar",
    privacy: "Política de privacidade",
    footerLink: "Preferências de cookies",
    savedGranted: "Preferência guardada: estatísticas aceites.",
    savedDenied: "Preferência guardada: estatísticas recusadas.",
  },
  footer: {
    legalNav: "Informação legal",
    terms: "Termos de compra",
    privacy: "Política de privacidade",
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
    accountRequired: "Entre na sua conta para continuar. A sua sacola foi mantida.",
    cartNotClaimed: "A sacola ainda não está associada à sua conta. Tente novamente.",
    cartHandleLimit:
      "A sacola atingiu o máximo de dispositivos associados. Tente novamente mais tarde.",
    cartTokenConflict: "Não foi possível associar a sacola a este dispositivo. Tente novamente.",
    cartChanged: "A sua sacola mudou. Confira os artigos e o resumo e volte a confirmar.",
    checkoutInProgress:
      "Há um pagamento em curso para esta sacola. Aguarde a confirmação antes de tentar de novo.",
    awaitingLimit:
      "Tem encomendas a aguardar pagamento. Pague uma delas ou aguarde que expire antes de começar outra.",
    shippingChanged: "O preço do envio mudou. Confira o novo total antes de pagar.",
    shippingStale:
      "As opções de envio foram atualizadas. Confira o envio e o total antes de pagar.",
    shippingMethodUnavailable: "Esta opção de envio já não está disponível. Escolha outra opção.",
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
    buyingIn: "A comprar em",
    changeTitle: "Mudar de país?",
    changeBody:
      "O seu saco tem artigos de outro país. Ao mudar, o saco atual é descartado e começa um novo.",
    changeConfirm: "Mudar e começar novo saco",
    changeCancel: "Manter o país atual",
    country: "País de entrega",
    language: "Idioma",
    closedOption: "O meu país não está na lista",
    closedPick: "Qual é o seu país?",
    placeholder: "Escolha o país",
  },
  preferences: {
    trigger: "Idioma e moeda",
    language: "Idioma",
    currency: "Moeda",
    currencyChangeFailed:
      "Não foi possível mudar de moeda agora. A sua sacola mantém a moeda anterior.",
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
  newsletter: {
    working: "A tratar do seu pedido…",
    confirmedTitle: "Subscrição confirmada",
    confirmedLead:
      "O seu e-mail ficou na lista. Pode cancelar quando quiser, com um clique em qualquer mensagem.",
    unsubscribedTitle: "E-mail removido",
    unsubscribedLead: "O seu e-mail foi apagado da lista e não receberá mais mensagens.",
    invalidTitle: "Esta ligação já não vale",
    invalidLead:
      "A ligação pode ter expirado ou já ter sido usada. Pode pedir um novo na página inicial.",
    resubscribe: "Ir para a página inicial",
    home: "Voltar à loja",
    confirmPageTitle: "Confirmar subscrição",
    unsubscribePageTitle: "Cancelar subscrição",
    confirmPromptTitle: "Confirmar a sua subscrição",
    confirmPromptLead:
      "Para receber novidades da Memoria Print por e-mail, confirme que este e-mail é seu.",
    confirmButton: "Confirmar subscrição",
  },
  newsletterAccount: {
    heading: "Novidades por e-mail",
    loading: "A carregar a sua preferência…",
    loadFailed: "Não foi possível carregar a sua preferência.",
    retry: "Tentar novamente",
    opensNewTab: "(abre noutro separador)",
    savedOn: "Receberá novidades por e-mail.",
    savedOff: "Deixará de receber novidades por e-mail.",
    failed: "Não foi possível guardar a alteração. Tente novamente.",
    rateLimited: "Fez várias alterações seguidas. Aguarde um pouco e tente novamente.",
    policy: "Política de privacidade",
  },
  waitlistPages: {
    working: "A tratar do seu pedido…",
    promptConfirmTitle: "Confirmar o seu e-mail",
    promptConfirmLead:
      "Para receber o aviso quando a loja chegar ao seu país, confirme que este e-mail é seu.",
    confirmButton: "Confirmar e-mail",
    promptForgetTitle: "Remover o seu e-mail",
    promptForgetLead: "Se já não quer receber o aviso, remova o seu e-mail da lista de espera.",
    forgetButton: "Remover e-mail",
    confirmedTitle: "Está na lista",
    confirmedLead: "Avisamos assim que estiver disponível.",
    forgottenTitle: "E-mail removido",
    forgottenLead: "Removemos o seu e-mail. A porta fica aberta.",
    invalidTitle: "Esta ligação já foi usada ou expirou",
    invalidLead: "Pode voltar a deixar o seu e-mail na loja para receber uma nova.",
    catalog: "Ver os prints",
    home: "Ir para o início",
    confirmPageTitle: "Confirmar e-mail | Memoria Print",
    forgetPageTitle: "Remover e-mail | Memoria Print",
  },
  product: {
    title: "Print | Memoria Print",
    description: "Escolha o formato e leve este print para a sua sacola.",
    back: "Voltar aos prints",
    leadTime: (days) => `Produzido por encomenda, em cerca de ${days} dias.`,
    variantLegend: "Escolha o formato",
    from: "A partir de",
    previousPrice: "Preço anterior",
    quantity: "Quantidade",
    add: "Levar para a sacola",
    adding: "A adicionar…",
    added: "Print na sacola.",
    viewBag: "Ver sacola",
    quantityRange: (max) => `Escolha uma quantidade entre 1 e ${max}.`,
    addFailed: "Não foi possível adicionar neste momento. Tente novamente.",
    noImage: "Imagem em breve",
  },
  favorites: {
    navLabel: "Favoritos",
    title: "Favoritos | Memoria Print",
    heading: "Os seus favoritos",
    lead: "Os prints que guardou para ver mais tarde.",
    add: (name) => `Guardar ${name} nos favoritos`,
    remove: (name) => `Remover ${name} dos favoritos`,
    signIn: (name) => `Entrar para guardar ${name} nos favoritos`,
    saveFailed: "Não foi possível atualizar os favoritos. Tente novamente.",
    limit: "Atingiu o limite de favoritos. Retire algum para guardar outro.",
    empty: "Ainda não tem favoritos",
    emptyHint: "Toque no coração de um print para o guardar aqui.",
    emptyCta: "Ver os prints",
    loadError: "Não foi possível carregar os favoritos. Tente novamente.",
    from: "A partir de",
    addToBag: "Adicionar à sacola",
    addAll: "Adicionar todos à sacola",
    adding: "A adicionar…",
    added: "Adicionado à sacola",
    chooseOptions: "Escolher opções",
    failedItem: "Não foi possível adicionar. Tente novamente.",
    addSummary: (added, total) => `${added} de ${total} adicionados à sacola.`,
    unavailable: "Indisponível",
    unavailableName: "Print indisponível",
    removeTooltip: "Remover dos favoritos",
    removing: "A remover…",
    addToBagFor: (name) => `Adicionar à sacola: ${name}`,
    removedMessage: (name) => `${name} foi retirado dos favoritos.`,
    savedBy: (count) => `${count} pessoas guardaram este print`,
  },
  cancellation: {
    button: "Cancelar encomenda",
    dialogTitle: "Cancelar esta encomenda?",
    dialogBody:
      "Se confirmar, a encomenda é cancelada e o valor pago é devolvido na totalidade ao meio de pagamento original.",
    confirm: "Sim, cancelar",
    keep: "Manter encomenda",
    working: "A cancelar…",
    cancelled: "A encomenda foi cancelada. Enviámos-lhe um e-mail.",
    verifying: "Estamos a confirmar o cancelamento. Pode voltar a esta página mais tarde.",
    previousFailed:
      "A tentativa anterior de cancelamento não foi concluída. Pode tentar de novo ou",
    previousFailedHelp: "falar connosco.",
    notEligible: "Esta encomenda já não pode ser cancelada aqui.",
    notEligibleHelp: "Fale connosco se precisar de ajuda.",
    quietHeading: "Precisa de cancelar?",
    failed: "Não foi possível cancelar agora. Tente novamente.",
  },
  invoices: {
    heading: "Documentos",
    listLabel: "Documentos da encomenda",
    invoice: "Documento",
    creditNote: "Nota de crédito",
    open: "Abrir",
    opening: "A abrir…",
    openFor: (label, reference) => `Abrir ${label} ${reference}`,
    loading: "A carregar documentos…",
    retry: "Tentar novamente",
    failed: "Não foi possível abrir o documento. Tente novamente.",
  },
  receipt: {
    button: "Ver recibo de pagamento",
    buttonFor: (number) => `Ver recibo de pagamento da encomenda ${number}`,
    opening: "A abrir…",
    retry: "Tentar novamente",
    failed: "O recibo ainda não está disponível. Tente mais tarde.",
  },
  reorder: {
    button: "Pedir de novo",
    buttonFor: (number) => `Pedir de novo a encomenda ${number}`,
    adding: "A adicionar…",
    summary: (added, total) => `Adicionámos ${added} de ${total} prints à sacola.`,
    viewBag: "Ver sacola",
    noneAdded: "Não foi possível adicionar nenhum print à sacola.",
    notFound: "Não encontrámos esta encomenda.",
    empty: "Esta encomenda não tem prints para repetir.",
    marketClosed: "A loja não está disponível neste momento. Tente mais tarde.",
    failed: "Não foi possível repetir esta encomenda. Tente novamente.",
    unavailable: "já não está disponível",
    limit: "não cabe na sacola pelos limites de quantidade ou de itens",
    closed: "a loja não está disponível neste momento",
    lineFailed: "não foi possível adicionar",
    lineIssue: (name, reason) => `${name}: ${reason}.`,
  },
  addresses: {
    navLabel: "Moradas",
    title: "Moradas | Memoria Print",
    heading: "As suas moradas",
    lead: "Guarde até 5 moradas de entrega na sua conta.",
    listLabel: "Lista de moradas",
    empty: "Ainda não tem moradas guardadas",
    emptyHint: "Adicione uma morada para a ter à mão nas próximas encomendas.",
    count: (count, max) => `${count} de ${max} moradas guardadas.`,
    add: "Adicionar morada",
    addTitle: "Nova morada",
    editTitle: "Editar morada",
    loadError: "Não foi possível carregar as moradas. Tente novamente.",
    fields: {
      label: "Etiqueta",
      line1: "Morada",
      line2: "Andar, porta ou complemento",
      city: "Localidade",
      region: "Distrito ou estado",
      postalCode: "Código postal",
      country: "País",
      countryPlaceholder: "Escreva ou escolha um país",
      countryEmpty: "Nenhum país encontrado.",
    },
    errors: {
      required: "Preencha este campo.",
      tooLong: (max) => `Use no máximo ${max} caracteres.`,
      characters: "Não use caracteres especiais.",
      postalPortugal: "Use o formato 0000-000, por exemplo 4200-044.",
      country: "Escolha um país da lista.",
      regionRequired: "Indique o estado, a província ou o território.",
    },
    save: "Guardar morada",
    saving: "A guardar…",
    cancel: "Cancelar",
    edit: "Editar",
    editFor: (name) => `Editar a morada ${name}`,
    remove: "Retirar",
    removeFor: (name) => `Retirar a morada ${name}`,
    deleteTitle: "Retirar esta morada?",
    deleteBody: "A morada deixa de estar guardada na sua conta. As encomendas já feitas não mudam.",
    deleteConfirm: "Retirar morada",
    deleted: "Morada retirada.",
    setDefault: "Definir como padrão",
    setDefaultFor: (name) => `Definir a morada ${name} como padrão`,
    defaultBadge: "Padrão",
    defaultSet: "Morada padrão atualizada.",
    setDefaultFailed: "Não foi possível definir a morada padrão. Tente novamente.",
    saveFailed: "Não foi possível guardar a morada. Verifique os campos e tente novamente.",
    deleteFailed: "Não foi possível retirar a morada. Tente novamente.",
    limit: "Atingiu o limite de 5 moradas. Retire uma para adicionar outra.",
    conflict: "Esta morada foi alterada noutro dispositivo. Atualizámos a lista; tente de novo.",
    gone: "Esta morada já não existe.",
    invalid: "Verifique os campos da morada.",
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
    unavailable: "Este print não está disponível de momento. Retire-o da sacola para continuar.",
    sku: "Ref.",
    clearTitle: "Esvaziar a sacola?",
    clearBody: "Os prints saem da sacola. Pode voltar a escolhê-los quando quiser.",
    clearCancel: "Manter",
    clearConfirm: "Esvaziar",
    liveRemoved: (name) => `${name} saiu da sacola.`,
    liveCleared: "A sacola foi esvaziada.",
    liveSubtotal: (amount) => `Subtotal atualizado: ${amount}.`,
  },
  checkout: {
    title: "Pagamento | Memoria Print",
    heading: "Para onde levamos os seus prints?",
    lead: "Indique os dados de contacto e de entrega.",
    empty: "A sua sacola está vazia.",
    submit: "Comprar agora",
    sending: "A abrir o pagamento…",
    invalidField: "Confirme este campo.",
    postalCodeRequired: "Indique o código postal.",
    regionRequiredLabel: "Estado, província ou território",
    termsUnavailable: "Os termos de compra não estão disponíveis de momento. Tente mais tarde.",
    genericError: "Não foi possível abrir o pagamento. Tente novamente; a sua sacola foi mantida.",
    attemptExpired:
      "A tentativa anterior de pagamento expirou. Clique em Comprar agora para tentar de novo.",
    formInvalid: "Reveja os campos assinalados antes de continuar.",
    saveToAccount: "Guardar o meu nome e telemóvel na minha conta para a próxima vez.",
    saveToAccountHint: "Pode alterar quando quiser em Definições.",
    saveToAccountFailed:
      "Não foi possível guardar o seu nome e telemóvel na conta. Pode fazê-lo em Definições.",
    saveAddress: "Guardar esta morada para compras futuras",
    countryMismatch: (name) => `Esta sacola só pode ser entregue em ${name}.`,
    orderNotice: {
      lead: "Ao concluir o pedido, concorda com os ",
      terms: "Termos e Condições",
      join: " e com a ",
      privacy: "Política de Privacidade",
      end: ".",
    },
    fields: {
      firstName: "Nome",
      lastName: "Apelido",
      line1: "Morada",
      line2: "Complemento (opcional)",
      postalCode: "Código postal",
      city: "Localidade",
      region: "Distrito ou região (opcional)",
    },
  },
  checkoutGate: {
    heading: "Entre para finalizar a compra",
    lead: "Para pagar precisa de uma conta. Leva cerca de um minuto e pode entrar com um código enviado por e-mail.",
    bagKept: "A sua sacola fica guardada.",
    termsNote: "Ao criar conta ou entrar, aplicam-se os ",
    mergedNotice: (count) =>
      count === 1
        ? "Juntámos 1 artigo da sua sacola anterior à sacola da sua conta."
        : `Juntámos ${count} artigos da sua sacola anterior à sacola da sua conta.`,
    droppedNotice: (count) =>
      count === 1
        ? "1 artigo deixou de estar disponível e foi retirado da sacola."
        : `${count} artigos deixaram de estar disponíveis e foram retirados da sacola.`,
  },
  shipping: {
    title: "Envio",
    loading: "A calcular as opções de envio…",
    error: "Não foi possível obter as opções de envio. Tente de novo.",
    retry: "Tentar de novo",
    unavailable:
      "Não conseguimos calcular o envio deste pedido agora. Tente de novo dentro de instantes.",
    noSingleQuote:
      "Os artigos da sua sacola não podem seguir juntos num único envio. Faça pedidos separados ou fale connosco.",
    cartBlocked: "Não é possível calcular o envio para este pedido. Reveja a sacola e a morada.",
    eta: (min, max) => (min === max ? `${max} dias úteis` : `${min}-${max} dias úteis`),
    etaUpTo: (max) => `Até ${max} dias úteis`,
    fallbackName: (position) => `Opção de envio ${position}`,
    delivery: (date) => `Previsão de entrega: ${date}`,
    confirmChanged: "O envio mudou. Confira o novo total e confirme de novo.",
    confirmButton: "Confirmar novo preço",
    priceChanged: (previous, current) => `Antes ${previous}, agora ${current}`,
    optionsLabel: "Opções de envio",
    needsAddress: "Indique a morada de entrega para ver as opções de envio.",
  },
  checkoutAddresses: {
    deliverTo: (name) => `A entregar a ${name}`,
    deliverToAddress: "A entregar nesta morada",
    change: "Alterar",
    choose: "Escolher morada de entrega",
    newAddress: "Usar outra morada",
    newAddressTitle: "Nova morada",
    useSaved: "Usar uma morada guardada",
    otherCountry: "Tem moradas guardadas, mas nenhuma para este país de entrega.",
  },
  thanks: {
    title: "Obrigado | Memoria Print",
    heading: "Estamos a confirmar o seu pagamento",
    lead: "Assim que o pagamento for confirmado, receberá uma mensagem por e-mail. Pode demorar alguns minutos.",
    note: "Esta página não confirma o pagamento por si só. Não é preciso pagar de novo.",
    accountOrders: "Ver as minhas encomendas",
    codeLabel: "Código da encomenda",
    codeLine: (code) => `Código da encomenda: ${code}`,
    viewOrder: "Ver a encomenda",
    payAgain: "Tentar pagar de novo",
    backToBag: "Voltar à sacola",
    states: {
      paid: {
        heading: "Pagamento confirmado",
        lead: "Obrigado! Recebemos o seu pagamento e vamos preparar a sua encomenda.",
        note: "Pode acompanhar a encomenda na sua conta.",
      },
      slow: {
        heading: "Ainda a confirmar o pagamento",
        lead: "O pagamento ainda não foi confirmado. Pode demorar alguns minutos; enviaremos um e-mail quando estiver confirmado.",
        note: "Não é preciso pagar de novo. Pode ver o estado na sua conta.",
      },
      review: {
        heading: "Estamos a confirmar a sua encomenda",
        lead: "Recebemos o pagamento e estamos a confirmar a encomenda. Contactaremos se for preciso.",
        note: "Não é preciso pagar de novo.",
      },
      failed: {
        heading: "O pagamento não foi concluído",
        lead: "O pagamento não foi concluído. Pode tentar de novo a partir da sua conta.",
        note: "Se precisar de ajuda, fale connosco.",
      },
      expired: {
        heading: "O prazo de pagamento terminou",
        lead: "Esta encomenda expirou sem pagamento. Pode voltar à sacola e recomeçar.",
        note: "Se o pagamento tiver sido feito entretanto, receberá um e-mail.",
      },
    },
  },
  unpaid: {
    sectionHeading: "Pagamento por concluir",
    listLabel: "Encomendas por pagar",
    badges: {
      awaiting: "A aguardar pagamento",
      processing: "A confirmar pagamento",
      review: "Pagamento em revisão",
      expired: "Expirada",
      failed: "Pagamento não concluído",
    },
    hints: {
      awaiting: "Ainda não recebemos o pagamento. A encomenda só avança depois de paga.",
      processing: "Estamos a confirmar o pagamento. Não é preciso pagar de novo.",
      review:
        "Recebemos o pagamento e estamos a confirmar a encomenda. Contactaremos se for preciso.",
      expired: "O prazo de pagamento terminou. Pode voltar a montar a sacola.",
      failed: "O pagamento não foi concluído. Pode tentar de novo.",
    },
    codeLabel: "Código da encomenda",
    noNumberNote: "O número da encomenda é atribuído quando o pagamento é confirmado.",
    shipToLine: (name) => `Entrega para: ${name}`,
    payNow: "Pagar agora",
    payNowFor: (code) => `Pagar agora a encomenda ${code}`,
    restart: "Recomeçar pagamento",
    paying: "A preparar o pagamento…",
    payUntil: (time) => `Pode pagar até ${time}`,
    restartHint: "Falta pouco tempo para este pagamento. Recomece para continuar.",
    payError: "Não foi possível abrir o pagamento. Tente novamente em instantes.",
    restartNeeded: "O prazo desta tentativa terminou. Volte à sacola para recomeçar.",
    backToBag: "Voltar à sacola",
    viewPrints: "Ver os prints",
    closedOn: (date) => `Encerrada em ${date}`,
    paidRedirect: "Esta encomenda já foi paga.",
  },
  support: {
    link: "Fale connosco",
    generalSubject: "Apoio ao cliente",
    orderSubject: "Apoio à encomenda {number}",
    newTitle: "Novo pedido de apoio",
    newHeading: "Fale connosco",
    newLead: "Conte-nos o que se passa. A equipa responde na sua conta e por e-mail.",
    categoryLabel: "Assunto do pedido",
    categories: {
      order: "Encomenda",
      dataRequest: "Pedido de dados",
      other: "Outro assunto",
    },
    kindLabel: "O que pretende",
    kinds: {
      access: "Aceder aos meus dados",
      erasure: "Apagar os meus dados",
      rectification: "Corrigir os meus dados",
      other: "Outro pedido",
    },
    dataHint:
      "Pode apagar a sua conta diretamente nas definições. Para receber uma cópia dos seus dados, abra este pedido: fica registado como prova.",
    dataEraseLink: "Apagar conta",
    orderLabel: "Código da encomenda",
    subjectLabel: "Título",
    bodyLabel: "Mensagem",
    bodyCount: (used, max) => `${used} de ${max} caracteres`,
    attachmentsLabel: "Imagens",
    attachmentsHint: "Até 3 imagens JPEG, PNG ou WebP, com no máximo 5 MB cada.",
    addImages: "Adicionar imagens",
    removeImage: (name) => `Remover a imagem ${name}`,
    previewAlt: (name) => `Pré-visualização de ${name}`,
    imageCount: (used, max) => `${used} de ${max} imagens`,
    honeypotLabel: "Deixe este campo vazio",
    submit: "Enviar pedido",
    sending: "A enviar…",
    errors: {
      category: "Escolha o assunto do pedido.",
      kind: "Escolha o que pretende.",
      subject: "O título deve ter entre 3 e 120 caracteres.",
      body: "A mensagem deve ter entre 1 e 4000 caracteres.",
      order: "Confirme o código da encomenda.",
      orderNotFound: "Não encontrámos essa encomenda nesta conta.",
      attachmentMime: "Só são aceites imagens JPEG, PNG ou WebP.",
      attachmentSize: "Cada imagem pode ter no máximo 5 MB.",
      attachmentCount: "Pode juntar até 3 imagens.",
      attachmentUnavailable: "Não foi possível guardar as imagens. Tente novamente.",
      requestTooLarge:
        "Não foi possível enviar o pedido. Pode ser demasiado grande: reduza as imagens e tente novamente.",
      limit: "Tem pedidos em aberto a mais. Feche algum antes de abrir outro.",
      rateLimited: "Enviou muitos pedidos seguidos. Tente novamente mais tarde.",
      generic: "Não foi possível enviar o pedido. Tente novamente.",
    },
    successHeading: "Pedido enviado",
    successBody: "A equipa vai responder na sua conta e por e-mail.",
    successView: "Ver o pedido",
    successSubject: "Assunto",
    successBack: "Voltar ao apoio",
    successAgain: "Enviar outro pedido",
    emailFallback: "Prefere e-mail?",
    navLabel: "Suporte",
    orderHelp: "Preciso de ajuda com esta encomenda",
    ticketLink: "Abrir um pedido de apoio",
    listTitle: "Os meus pedidos de apoio",
    listHeading: "Os seus pedidos de apoio",
    listLead: "Acompanhe aqui as conversas com a equipa.",
    listLabel: "Pedidos de apoio",
    loadMore: "Ver mais pedidos de apoio",
    loadError: "Não foi possível carregar os pedidos de apoio.",
    emptyTitle: "Ainda não tem pedidos de apoio",
    emptyBody:
      "Se precisar de ajuda com uma encomenda ou com a sua conta, abra um pedido e a equipa responde aqui.",
    emptyCta: "Abrir um pedido de apoio",
    newRequest: "Novo pedido de apoio",
    orderRef: (number) => `Encomenda ${number}`,
    lastActivity: (date) => `Última atividade: ${date}`,
    statuses: {
      open: "Aberto",
      answered: "Respondido",
      waitingCustomer: "À espera da sua resposta",
      closed: "Fechado",
    },
    statusHints: {
      open: "Recebemos o seu pedido. A equipa vai responder em breve.",
      answered:
        "A equipa respondeu. Se ficou resolvido, pode fechar o pedido; se não, responda abaixo.",
      waitingCustomer: "A equipa precisa de mais informações suas. Responda abaixo para continuar.",
      closed: "Este pedido está fechado.",
    },
    threadTitle: "Pedido de apoio",
    back: "Voltar aos pedidos de apoio",
    openedOn: (date) => `Aberto em ${date}`,
    messagesLabel: "Mensagens",
    authors: { customer: "Você", staff: "Equipa Memoria Print" },
    notFoundTitle: "Pedido não encontrado",
    notFoundBody: "Este pedido de apoio não existe ou não pertence a esta conta.",
    attachmentsShown: "Imagens anexadas",
    attachmentLoading: "A carregar a imagem...",
    attachmentError: "Não foi possível abrir a imagem. Tente novamente.",
    attachmentOpen: (name) => `Abrir a imagem ${name} num novo separador`,
    attachmentAlt: (name) => `Imagem anexada: ${name}`,
    attachmentNameless: "imagem",
    replyLabel: "A sua resposta",
    replySending: "A enviar…",
    closedReopen:
      "Este pedido está fechado. Se responder nos próximos 30 dias, volta a ser aberto.",
    closedExpired:
      "Este pedido está fechado há demasiado tempo para ser reaberto. Abra um novo pedido.",
    replyUnavailable: "Não é possível responder a este pedido neste momento.",
    closeButton: "Fechar pedido",
    closeTitle: "Fechar este pedido?",
    closeBody:
      "Fica registado como resolvido. Pode voltar a abri-lo respondendo nos 30 dias seguintes.",
    closeConfirm: "Fechar pedido",
    closeCancel: "Cancelar",
    closing: "A fechar...",
    closeDone: "Pedido fechado.",
    expired: "Este pedido já não pode ser reaberto. Abra um novo pedido.",
    messageLimit: "Este pedido atingiu o limite de mensagens. Abra um novo pedido.",
    attachmentLimit: "Este pedido atingiu o limite de imagens.",
    emptyChat: "Ainda não há mensagens.",
    today: "Hoje",
    yesterday: "Ontem",
    notSent: "Não enviada",
    discard: "Descartar",
    newMessages: "Novas mensagens",
    sendTooltipEnter: "Enviar (Enter)",
    retry: "Tentar novamente",
    closedBanner: "Pedido fechado",
    sendLabel: "Enviar",
    sendTooltip: "Enviar (Ctrl+Enter)",
    attachLabel: "Anexar imagens",
    backShort: "Pedidos",
    typeMessage: "Escreva a sua mensagem",
  },
  dataRequest: {
    heading: "Os seus dados",
    body: "Para receber uma cópia dos seus dados ou fazer qualquer outro pedido sobre dados pessoais, abra um pedido de dados. A equipa responde depois de confirmar a sua identidade.",
    subject: "Pedido sobre dados pessoais",
    link: "Abrir pedido de dados",
    requestHeading: "Pedido de dados",
    eraseHint: "Pode também apagar a sua conta diretamente:",
  },
  claim: {
    heading: "As suas encomendas ficam na conta",
    body: "Entre na sua conta para ver esta e as próximas encomendas num só lugar.",
    signUp: "Criar conta",
    signIn: "Já tem conta? Entrar",
  },
  track: {
    title: "Acompanhar encomenda | Memoria Print",
    heading: "Acompanhe a sua encomenda",
    lead: "Indique a encomenda e o e-mail. Enviamos um código para confirmar que é seu.",
    order: "Código da encomenda",
    email: "E-mail da encomenda",
    code: "Código recebido por e-mail",
    request: "Enviar código",
    verify: "Ver encomenda",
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
    stages: {
      awaiting_production: "A aguardar produção",
      in_production: "Em produção",
      printed: "Impresso, a preparar o envio",
      shipped: "Enviado",
      delivered: "Entregue",
      cancelled: "Cancelado",
      issue: "Estamos a tratar de um problema",
    },
    paymentConfirmed: "Pagamento confirmado",
    statusFallback: "Em curso",
    invalid:
      "Não foi possível confirmar. Confirme a encomenda, o e-mail e o código e tente novamente.",
  },
  summary: {
    title: "Resumo",
    items: (count) => (count === 1 ? "1 print" : `${count} prints`),
    subtotal: "Subtotal",
    products: "Produtos",
    shipping: "Envio",
    total: "Valor total",
    atPayment: "No pagamento",
    totalAtPayment: "Calculado no pagamento",
    shippingUnknown: "Envio por calcular",
    shippingPending: "A calcular…",
    shippingUnavailable: "Indisponível",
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
    itemsTitle: "Revise os seus produtos",
  },
  sizeGuide: {
    button: "Guia de tamanhos",
    title: "Guia de tamanhos",
    close: "Fechar",
  },
  pdp: {
    addToBag: "Adicionar à sacola",
    decrease: "Diminuir quantidade",
    increase: "Aumentar quantidade",
    quantityOf: (count) => `Quantidade: ${count}`,
    defaultVariant: "Formato único",
    galleryLabel: "Imagens do print",
    added: "Print adicionado à sacola.",
    zoomOpen: "Ampliar imagem",
    zoomTitle: "Imagem ampliada",
    zoomIn: "Aumentar zoom",
    zoomOut: "Diminuir zoom",
    zoomClose: "Fechar",
    zoomHint:
      "Use a roda do rato, os botões ou o gesto de pinça para ampliar e arraste para mover.",
  },
  timeline: {
    label: "Estado da encomenda",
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
      orders: "As suas encomendas | Memoria Print",
      orderDetail: "Encomenda | Memoria Print",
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
      signIn: "Entre com o seu e-mail e a sua palavra-passe.",
      signUp:
        "Indique o seu e-mail. Confirmamos com um código e depois define a sua palavra-passe.",
      forgot: "Indique o seu e-mail. Enviamos um código para definir uma nova palavra-passe.",
      password: "Entre com o seu e-mail e a sua palavra-passe.",
      resetPassword: "Escolha a palavra-passe da sua conta.",
    },
    email: "E-mail",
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
    terms: {
      lead: "Ao continuar, aceita os ",
      terms: "termos de compra",
      join: " e a ",
      privacy: "política de privacidade",
      end: ".",
    },
    skip: "Saltar por agora",
    code: {
      title: {
        login: "Introduza o código",
        reset: "Introduza o código",
        signUp: "Confirme o seu e-mail",
        linkGoogle: "Confirme que a conta é sua",
        changeEmail: "Confirme o novo e-mail",
      },
      help: (email, minutes) =>
        `Enviámos um código de 6 dígitos para ${email}. Dura ${minutes} minutos.`,
      label: "Código de 6 dígitos",
      confirm: "Confirmar",
      resend: "Reenviar código",
      resendIn: (seconds) => `Reenviar em ${seconds} s`,
      resendReady: "Já pode reenviar o código.",
      another: "Usar outro e-mail",
      invalid: "Esse código não funcionou. Confirme-o ou peça um novo.",
      expired: "O código expirou. Peça um novo.",
    },
    sent: "Se este e-mail puder ser usado, enviámos um código.",
    stepUpSent: (email) => `Enviámos um código de verificação para ${email}.`,
    submit: "Continuar",
    busy: "Aguarde…",
    orders: {
      heading: "Os meus pedidos",
      listLabel: "Lista de encomendas",
      signedInAs: (email) => `Sessão iniciada como ${email}`,
      empty: "Ainda não tem encomendas nesta conta.",
      emptyCta: "Ver os prints",
      emptyFavoritesBefore: "Veja os seus produtos guardados nos ",
      emptyFavoritesLink: "favoritos",
      emptyFavoritesAfter: ".",
      total: "Total",
      items: (count) => (count === 1 ? "1 print" : `${count} prints`),
      loadMore: "Ver mais encomendas",
      loadError: "Não foi possível carregar mais encomendas.",
      support: "Fale connosco",
      countLine: (count) => (count === "1" ? "1 pedido efetuado" : `${count} pedidos efetuados`),
      placedOn: "Pedido efetuado",
      shipTo: "Enviar para",
      orderNumber: "N.º do pedido",
      viewDetails: "Ver detalhes do pedido",
      viewDetailsFor: (code) => `Ver detalhes do pedido ${code}`,
      moreItems: (count) => `+${count}`,
      quantityLabel: (count) => `Qtd.: ${count}`,
    },
    customOrders: {
      heading: "Encomendas personalizadas",
      listLabel: "Lista de encomendas personalizadas",
      due: (date) => `Entrega prevista: ${date}`,
      awaitingApproval: "Aguarda a sua aprovação",
      withLink:
        "Use a ligação do e-mail da nossa equipa ou peça-nos ajuda. A página pede a palavra-passe que a equipa lhe indicar.",
      withoutLink: "Se não encontrar a ligação, fale connosco.",
      loadError: "Não foi possível carregar as encomendas personalizadas.",
    },
    orderDetail: {
      back: "As suas encomendas",
      notFound: "Não encontrámos esta encomenda.",
      breadcrumbLabel: "Caminho de navegação",
      breadcrumbAccount: "A minha conta",
      breadcrumbOrders: "Os meus pedidos",
      title: "Detalhes do pedido",
      placedOn: (date) => `Pedido efetuado em ${date}`,
      orderNumber: (code) => `Pedido n.º ${code}`,
      shipTo: "Enviar para",
      payment: "Forma de pagamento",
      paymentMethods: {
        card: "Cartão",
        mbway: "MB WAY",
        transfer: "Transferência bancária",
        other: "Outro",
      },
      paymentCard: (brand, last4) => `${brand} terminado em ${last4}`,
      summary: "Resumo do pedido",
      subtotal: "Subtotal dos produtos",
      shipping: "Envio",
      tax: "Imposto",
      total: "Total",
      itemsLabel: "Artigos do pedido",
      unitPrice: (amount) => `${amount} por unidade`,
      quantity: (count) => `Quantidade: ${count}`,
      viewProduct: "Ver o produto",
      actions: "Ações do pedido",
      pdf: {
        title: "Detalhes do pedido",
        item: "Artigo",
        quantity: "Qtd.",
        unitPrice: "Preço unit.",
        lineTotal: "Total",
        button: "Transferir PDF do pedido",
        buttonFor: (number) => `Transferir PDF com os detalhes do pedido ${number}`,
        preparing: "A preparar…",
        retry: "Tentar novamente",
        failed: "Não foi possível gerar o PDF. Tente novamente.",
      },
    },
    nav: {
      label: "Conta",
      orders: "Encomendas",
      settings: "Definições",
      signOut: "Sair",
      signingOut: "A sair…",
    },
    signOutFailed: "Não foi possível terminar a sessão agora. Tente novamente.",
    header: { greeting: "Olá", greetingNamed: (first) => `Olá ${first}` },
    state: {
      title: {
        expired: "A sessão terminou",
        locked: "Demasiadas tentativas",
        rateLimited: "Demasiadas tentativas",
        generic: "Algo correu mal",
        notFound: "Não encontrámos esta encomenda",
      },
      body: {
        expired: "Por segurança, a sua sessão terminou. Entre de novo para continuar.",
        locked: "Demasiadas tentativas. Tente novamente mais tarde.",
        rateLimited: "Demasiadas tentativas. Tente novamente mais tarde.",
        generic: "Não foi possível concluir agora. Tente novamente.",
        notFound: "Confirme o código da encomenda ou volte à lista de encomendas.",
      },
      retry: "Tentar novamente",
      backToSignIn: "Voltar a entrar",
      backToOrders: "Voltar às encomendas",
    },
    error: {
      oauth: "Não foi possível entrar com Google. Tente novamente ou use um código por e-mail.",
    },
    passwordSaved: "Palavra-passe guardada. Os outros dispositivos terminaram a sessão.",
    settings: {
      heading: "Definições",
      lead: "Gira a forma como entra e as suas preferências.",
      manage: "Gerir",
      profile: {
        heading: "Perfil",
        firstName: "Nome",
        lastName: "Apelido",
        phone: "Telemóvel",
        phoneCountry: "Indicativo do país",
        save: "Guardar",
        saved: "Dados guardados.",
        nameTooLong: (max) => `O nome pode ter no máximo ${max} caracteres.`,
        nameInvalid: "Use apenas letras, números e sinais comuns.",
        phoneInvalid: "O telemóvel não parece válido para este país.",
        failed: "Não foi possível guardar. Tente novamente.",
        conflict: "Os seus dados foram alterados noutro lugar. Recarregue e tente novamente.",
        reload: "Recarregar",
      },
      danger: {
        heading: "Apagar conta",
        body: "Apaga a sua conta, os métodos de entrada e as sessões abertas. Encomendas, pagamentos e faturas são mantidos porque a lei obriga a conservá-los. Antes de apagar, pedimos um código de confirmação.",
        action: "Apagar a minha conta",
      },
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
      },
      more: {
        heading: "Conta e segurança",
        email: "Alterar e-mail",
        sessions: "Sessões ativas",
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
      revoke: "Terminar sessão",
      revokeFor: (label) => `Terminar a sessão em ${label}`,
      revoked: "Sessão terminada nesse dispositivo.",
      revokeOthers: "Terminar sessão nos outros dispositivos",
      revokeOthersDone: "Terminou a sessão nos outros dispositivos.",
      stepUpHint: "Por segurança, pedimos um código antes de terminar todas as sessões.",
      loadError: "Não foi possível carregar as sessões.",
      listUnavailable:
        "Não conseguimos mostrar a lista completa agora. Tente novamente dentro de instantes.",
      devicesHeading: "Dispositivos",
      deviceCount: (count) =>
        count === 1
          ? "1 dispositivo com sessão iniciada"
          : `${count} dispositivos com sessão iniciada`,
      lastSeenLabel: "Última utilização",
      startedLabel: "Iniciada",
      countryLabel: "País",
      justNow: "agora mesmo",
      onlyThisDeviceTitle: "Só este dispositivo tem a sessão iniciada",
      onlyThisDeviceBody: "Se iniciar sessão noutro lugar, aparece aqui e pode terminá-la.",
      revoking: "A terminar...",
      back: "Voltar às definições",
      activity: {
        heading: "Atividade de segurança recente",
        listLabel: "Lista de atividade de segurança",
        empty: "Ainda não há atividade de segurança.",
        loadError: "Não foi possível carregar a atividade.",
        unknown: "Atividade na conta",
        today: "Hoje",
        yesterday: "Ontem",
        events: {
          passwordChanged: "Palavra-passe alterada",
          passwordReset: "Palavra-passe redefinida",
          credentialAdded: "Método de entrada adicionado",
          credentialRemoved: "Método de entrada removido",
          emailChanged: "E-mail alterado",
          sessionsRevoked: "Sessões terminadas",
          locked: "Entrada temporariamente bloqueada",
          googleLinked: "Conta Google associada",
          dataExported: "Dados descarregados",
        },
      },
    },
    emailChange: {
      title: "Alterar e-mail | Memoria Print",
      heading: "Alterar e-mail",
      lead: "Indique o novo e-mail. Enviamos um código para essa morada para confirmar que é sua.",
      warning:
        "As encomendas acompanham o e-mail: depois da alteração, verá as encomendas feitas com o novo.",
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
      title: "Apagar conta | Memoria Print",
      heading: "Apagar conta",
      lead: "Esta ação é definitiva e não pode ser anulada.",
      deletesTitle: "O que apagamos",
      deletes: [
        "A sua conta e os métodos de entrada (código por e-mail, palavra-passe, Google).",
        "As sessões abertas e o histórico de atividade de segurança.",
        "As suas subscrições de avisos e lista de espera com este e-mail.",
      ],
      keepsTitle: "O que guardamos e porquê",
      keeps: [
        "Encomendas, pagamentos e faturas, porque a lei obriga a conservá-los.",
        "Os dados de entrega dessas encomendas, apenas enquanto for necessário para isso.",
      ],
      reentry:
        "Se mais tarde entrar com este e-mail, é criada uma conta nova e vazia; as suas encomendas voltam a aparecer porque estão associados ao e-mail.",
      stepUpHint: "Por segurança, pedimos um código antes de apagar a conta.",
      confirm: "Compreendo que a minha conta será apagada e que isto não pode ser anulado.",
      submit: "Apagar conta",
      goodbyeHeading: "Conta apagada",
      goodbyeBody: "A sua conta foi apagada. Obrigado por ter estado connosco.",
      goodbyeSignIn: "Ir para entrar",
      goodbyeShop: "Ver os prints",
      back: "Voltar às definições",
    },
  },
  productBlocks: {
    learnMoreLink: "Saiba mais sobre os nossos produtos",
    learnMoreDescription: "Informação detalhada sobre os materiais e a produção dos nossos prints.",
    close: "Fechar",
    comparisonExpand: (title) => `Mostrar ${title}`,
    comparisonCollapse: (title) => `Esconder ${title}`,
    comparisonFallbackTitle: "Comparação",
  },
  reviewsList: {
    heading: "Avaliações",
    anonymous: "Anónimo",
    starsLabel: (rating, max) => `${rating} de ${max} estrelas`,
    averageLabel: (average, count) => `${average} de 5, com base em ${count} avaliações`,
    countLabel: (count) => (count === "1" ? "1 avaliação" : `${count} avaliações`),
    showMore: "Ver mais avaliações",
    loadingMore: "A carregar…",
    loadMoreFailed: "Não foi possível carregar mais avaliações. Tente novamente.",
  },
  reviewForm: {
    pageTitle: "Avalie a sua compra",
    loading: "A carregar…",
    invalidTitle: "Esta ligação já não é válida",
    invalidLead:
      "A ligação pode ter expirado ou já ter sido utilizada. Se precisar de ajuda, fale connosco.",
    heading: "Como correu a sua compra?",
    lead: "A sua opinião ajuda outras pessoas a escolher. Demora menos de um minuto.",
    productLabel: "Produto",
    ratingLegend: "A sua classificação",
    starsLabel: (rating, max) => `${rating} de ${max} estrelas`,
    bodyLabel: "A sua avaliação",
    bodyHint: (max) => `Até ${max} caracteres.`,
    anonymousLabel: "Publicar como anónimo",
    anonymousHelp:
      "Se desmarcar, mostramos apenas o seu primeiro nome. Nunca mostramos o apelido nem o e-mail.",
    anonymousOnly: "A sua avaliação será publicada como anónima.",
    submit: "Enviar avaliação",
    submitting: "A enviar…",
    ratingRequired: "Escolha uma classificação de 1 a 5 estrelas.",
    bodyRequired: "Escreva a sua avaliação.",
    failed: "Não foi possível enviar agora. Tente novamente dentro de instantes.",
    rateLimited: "Demasiadas tentativas. Aguarde um pouco e tente novamente.",
    thanksTitle: "Obrigado pela sua avaliação",
    thanksLead:
      "Recebemo-la e está a aguardar aprovação. Depois de aprovada, aparece na página do produto.",
    deleteLead: "Mudou de ideias? Pode apagar a sua avaliação.",
    deleteButton: "Apagar a minha avaliação",
    deleteConfirm:
      "Apagar de forma definitiva? Não será possível enviar outra avaliação para este artigo.",
    deleteConfirmYes: "Sim, apagar",
    deleteCancel: "Cancelar",
    deleting: "A apagar…",
    deleteFailed: "Não foi possível apagar agora. Tente novamente dentro de instantes.",
    deletedTitle: "Avaliação apagada",
    deletedLead: "A sua avaliação foi apagada.",
    alreadyTitle: "Já recebemos a sua avaliação",
    alreadyLead: "Esta ligação só pode ser utilizada uma vez. Obrigado!",
    home: "Voltar à loja",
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
    viewBag: "View bag",
    checkout: "Continue",
    quantityOf: (quantity) => `Quantity: ${quantity}`,
    decrease: (name) => `Decrease the quantity of ${name}`,
    increase: (name) => `Increase the quantity of ${name}`,
    remove: (name) => `Remove ${name} from your bag`,
    unavailable: "Not available right now.",
    error: "We could not update your bag. Please try again.",
  },
  consent: {
    purpose: "We use anonymous analytics to improve the store.",
    accept: "Accept",
    reject: "Decline",
    privacy: "Privacy policy",
    footerLink: "Cookie preferences",
    savedGranted: "Preference saved: statistics accepted.",
    savedDenied: "Preference saved: statistics declined.",
  },
  footer: {
    legalNav: "Legal information",
    terms: "Terms of purchase",
    privacy: "Privacy policy",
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
    accountRequired: "Sign in to your account to continue. Your bag has been kept.",
    cartNotClaimed: "Your bag is not linked to your account yet. Please try again.",
    cartHandleLimit: "Your bag has reached the maximum number of linked devices. Try again later.",
    cartTokenConflict: "We could not link your bag to this device. Please try again.",
    cartChanged: "Your bag has changed. Check the items and the summary, then confirm again.",
    checkoutInProgress:
      "A payment is already pending for this bag. Wait for the confirmation before trying again.",
    awaitingLimit:
      "You have orders awaiting payment. Pay one of them or wait for it to expire before starting another.",
    shippingChanged: "The shipping price has changed. Check the new total before paying.",
    shippingStale:
      "The shipping options were updated. Check the shipping and the total before paying.",
    shippingMethodUnavailable: "This shipping option is no longer available. Choose another one.",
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
    buyingIn: "Shopping in",
    changeTitle: "Change country?",
    changeBody:
      "Your bag has items for another country. If you change, the current bag is discarded and a new one starts.",
    changeConfirm: "Change and start a new bag",
    changeCancel: "Keep current country",
    country: "Delivery country",
    language: "Language",
    closedOption: "My country is not on the list",
    closedPick: "What is your country?",
    placeholder: "Choose a country",
  },
  preferences: {
    trigger: "Language and currency",
    language: "Language",
    currency: "Currency",
    currencyChangeFailed:
      "Could not change currency right now. Your bag keeps its previous currency.",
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
  newsletter: {
    working: "Handling your request…",
    confirmedTitle: "Subscription confirmed",
    confirmedLead:
      "Your email is on the list. You can cancel any time with one click in any message.",
    unsubscribedTitle: "Email removed",
    unsubscribedLead: "Your email was deleted from the list and you will not get more messages.",
    invalidTitle: "This link is no longer valid",
    invalidLead:
      "The link may have expired or been used already. You can ask for a new one on the home page.",
    resubscribe: "Go to the home page",
    home: "Back to the shop",
    confirmPageTitle: "Confirm subscription",
    unsubscribePageTitle: "Cancel subscription",
    confirmPromptTitle: "Confirm your subscription",
    confirmPromptLead:
      "To get news from Memoria Print by email, confirm that this email address is yours.",
    confirmButton: "Confirm subscription",
  },
  newsletterAccount: {
    heading: "News by email",
    loading: "Loading your preference…",
    loadFailed: "We could not load your preference.",
    retry: "Try again",
    opensNewTab: "(opens in a new tab)",
    savedOn: "You will receive news by email.",
    savedOff: "You will no longer receive news by email.",
    failed: "We could not save the change. Please try again.",
    rateLimited: "You made several changes in a row. Wait a moment and try again.",
    policy: "Privacy policy",
  },
  waitlistPages: {
    working: "Taking care of your request…",
    promptConfirmTitle: "Confirm your email",
    promptConfirmLead:
      "To be told when the shop reaches your country, confirm that this email is yours.",
    confirmButton: "Confirm email",
    promptForgetTitle: "Remove your email",
    promptForgetLead: "If you no longer want to be told, remove your email from the waiting list.",
    forgetButton: "Remove email",
    confirmedTitle: "You are on the list",
    confirmedLead: "We will tell you as soon as it is available.",
    forgottenTitle: "Email removed",
    forgottenLead: "We removed your email. The door stays open.",
    invalidTitle: "This link was already used or has expired",
    invalidLead: "You can leave your email in the shop again to get a new one.",
    catalog: "See the prints",
    home: "Go to the home page",
    confirmPageTitle: "Confirm email | Memoria Print",
    forgetPageTitle: "Remove email | Memoria Print",
  },
  product: {
    title: "Print | Memoria Print",
    description: "Choose the size and add this print to your bag.",
    back: "Back to prints",
    leadTime: (days) => `Made to order, in about ${days} days.`,
    variantLegend: "Choose the size",
    from: "From",
    previousPrice: "Previous price",
    quantity: "Quantity",
    add: "Add to bag",
    adding: "Adding…",
    added: "Print added to your bag.",
    viewBag: "View bag",
    quantityRange: (max) => `Choose a quantity between 1 and ${max}.`,
    addFailed: "We could not add it right now. Please try again.",
    noImage: "Image coming soon",
  },
  favorites: {
    navLabel: "Favorites",
    title: "Favorites | Memoria Print",
    heading: "Your favorites",
    lead: "The prints you saved to look at later.",
    add: (name) => `Save ${name} to favorites`,
    remove: (name) => `Remove ${name} from favorites`,
    signIn: (name) => `Sign in to save ${name} to favorites`,
    saveFailed: "We could not update your favorites. Please try again.",
    limit: "You reached the favorites limit. Remove one to save another.",
    empty: "You have no favorites yet",
    emptyHint: "Tap the heart on a print to save it here.",
    emptyCta: "See the prints",
    loadError: "We could not load your favorites. Please try again.",
    from: "From",
    addToBag: "Add to bag",
    addAll: "Add all to bag",
    adding: "Adding…",
    added: "Added to your bag",
    chooseOptions: "Choose options",
    failedItem: "We could not add it. Please try again.",
    addSummary: (added, total) => `${added} of ${total} added to your bag.`,
    unavailable: "Unavailable",
    unavailableName: "Unavailable print",
    removeTooltip: "Remove from favorites",
    removing: "Removing…",
    addToBagFor: (name) => `Add to bag: ${name}`,
    removedMessage: (name) => `${name} was removed from favorites.`,
    savedBy: (count) => `${count} people saved this print`,
  },
  cancellation: {
    button: "Cancel order",
    dialogTitle: "Cancel this order?",
    dialogBody:
      "If you confirm, the order is cancelled and the amount paid is refunded in full to the original payment method.",
    confirm: "Yes, cancel",
    keep: "Keep order",
    working: "Cancelling…",
    cancelled: "The order was cancelled. We sent you an e-mail.",
    verifying: "We are confirming the cancellation. You can come back to this page later.",
    previousFailed: "The previous cancellation attempt was not completed. You can try again or",
    previousFailedHelp: "contact us.",
    notEligible: "This order can no longer be cancelled here.",
    notEligibleHelp: "Contact us if you need help.",
    quietHeading: "Need to cancel?",
    failed: "We could not cancel right now. Please try again.",
  },
  invoices: {
    heading: "Documents",
    listLabel: "Order documents",
    invoice: "Document",
    creditNote: "Credit note",
    open: "Open",
    opening: "Opening…",
    openFor: (label, reference) => `Open ${label} ${reference}`,
    loading: "Loading documents…",
    retry: "Try again",
    failed: "We could not open the document. Please try again.",
  },
  receipt: {
    button: "View payment receipt",
    buttonFor: (number) => `View payment receipt for order ${number}`,
    opening: "Opening…",
    retry: "Try again",
    failed: "The receipt is not available yet. Please try again later.",
  },
  reorder: {
    button: "Order again",
    buttonFor: (number) => `Order again from order ${number}`,
    adding: "Adding…",
    summary: (added, total) => `We added ${added} of ${total} prints to your bag.`,
    viewBag: "View bag",
    noneAdded: "We could not add any print to your bag.",
    notFound: "We could not find this order.",
    empty: "This order has no prints to repeat.",
    marketClosed: "The store is not available right now. Please try again later.",
    failed: "We could not repeat this order. Please try again.",
    unavailable: "no longer available",
    limit: "does not fit in the bag because of the quantity or item limits",
    closed: "the store is not available right now",
    lineFailed: "could not be added",
    lineIssue: (name, reason) => `${name}: ${reason}.`,
  },
  addresses: {
    navLabel: "Addresses",
    title: "Addresses | Memoria Print",
    heading: "Your addresses",
    lead: "Save up to 5 delivery addresses in your account.",
    listLabel: "Address list",
    empty: "You have no saved addresses yet",
    emptyHint: "Add an address to have it at hand for your next orders.",
    count: (count, max) => `${count} of ${max} addresses saved.`,
    add: "Add address",
    addTitle: "New address",
    editTitle: "Edit address",
    loadError: "We could not load your addresses. Please try again.",
    fields: {
      label: "Label",
      line1: "Address",
      line2: "Apartment, door or extra details",
      city: "City",
      region: "State or province",
      postalCode: "Postal code",
      country: "Country",
      countryPlaceholder: "Type or choose a country",
      countryEmpty: "No country found.",
    },
    errors: {
      required: "Fill in this field.",
      tooLong: (max) => `Use at most ${max} characters.`,
      characters: "Please avoid special characters.",
      postalPortugal: "Use the format 0000-000, for example 4200-044.",
      country: "Choose a country from the list.",
      regionRequired: "Enter the state, province or territory.",
    },
    save: "Save address",
    saving: "Saving…",
    cancel: "Cancel",
    edit: "Edit",
    editFor: (name) => `Edit the address ${name}`,
    remove: "Delete",
    removeFor: (name) => `Delete the address ${name}`,
    deleteTitle: "Delete this address?",
    deleteBody:
      "The address is no longer saved in your account. Orders already placed do not change.",
    deleteConfirm: "Delete address",
    deleted: "Address deleted.",
    setDefault: "Set as default",
    setDefaultFor: (name) => `Set the address ${name} as default`,
    defaultBadge: "Default",
    defaultSet: "Default address updated.",
    setDefaultFailed: "We could not set the default address. Please try again.",
    saveFailed: "We could not save the address. Check the fields and try again.",
    deleteFailed: "We could not delete the address. Please try again.",
    limit: "You reached the limit of 5 addresses. Delete one to add another.",
    conflict:
      "This address was changed on another device. We refreshed the list; please try again.",
    gone: "This address no longer exists.",
    invalid: "Check the address fields.",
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
    unavailable: "This print is not available right now. Remove it from your bag to continue.",
    sku: "Ref.",
    clearTitle: "Empty your bag?",
    clearBody: "The prints will leave your bag. You can choose them again whenever you like.",
    clearCancel: "Keep",
    clearConfirm: "Empty",
    liveRemoved: (name) => `${name} was removed from your bag.`,
    liveCleared: "Your bag was emptied.",
    liveSubtotal: (amount) => `Subtotal updated: ${amount}.`,
  },
  checkout: {
    title: "Payment | Memoria Print",
    heading: "Where should we send your prints?",
    lead: "Enter your contact and delivery details.",
    empty: "Your bag is empty.",
    submit: "Buy now",
    sending: "Opening payment…",
    invalidField: "Please check this field.",
    postalCodeRequired: "Enter the postal code.",
    regionRequiredLabel: "State, province or territory",
    termsUnavailable: "The terms of purchase are not available right now. Please try later.",
    genericError: "We could not open the payment. Please try again; your bag was kept.",
    attemptExpired: "The previous payment attempt expired. Click Buy now to try again.",
    formInvalid: "Please review the highlighted fields before continuing.",
    saveToAccount: "Save my name and phone to my account for next time.",
    saveToAccountHint: "You can change this any time in Settings.",
    saveToAccountFailed:
      "We couldn't save your name and phone to your account. You can do it in Settings.",
    saveAddress: "Save this address for future purchases",
    countryMismatch: (name) => `This bag can only be delivered to ${name}.`,
    orderNotice: {
      lead: "By placing your order, you agree to our ",
      terms: "Terms and Conditions",
      join: " and ",
      privacy: "Privacy Policy",
      end: ".",
    },
    fields: {
      firstName: "First name",
      lastName: "Last name",
      line1: "Address",
      line2: "Apartment, suite (optional)",
      postalCode: "Postal code",
      city: "City",
      region: "State or region (optional)",
    },
  },
  checkoutGate: {
    heading: "Sign in to complete your purchase",
    lead: "You need an account to pay. It takes about a minute and you can sign in with a code sent by email.",
    bagKept: "Your bag is kept safe.",
    termsNote: "By creating an account or signing in, the ",
    mergedNotice: (count) =>
      count === 1
        ? "We added 1 item from your previous bag to your account bag."
        : `We added ${count} items from your previous bag to your account bag.`,
    droppedNotice: (count) =>
      count === 1
        ? "1 item is no longer available and was removed from your bag."
        : `${count} items are no longer available and were removed from your bag.`,
  },
  shipping: {
    title: "Shipping",
    loading: "Calculating shipping options…",
    error: "We could not load the shipping options. Please try again.",
    retry: "Try again",
    unavailable:
      "We cannot calculate shipping for this order right now. Please try again in a moment.",
    noSingleQuote:
      "The items in your bag cannot ship together in a single shipment. Place separate orders or contact us.",
    cartBlocked: "Shipping cannot be calculated for this order. Check your bag and address.",
    eta: (min, max) => (min === max ? `${max} business days` : `${min}-${max} business days`),
    etaUpTo: (max) => `Up to ${max} business days`,
    fallbackName: (position) => `Shipping option ${position}`,
    delivery: (date) => `Estimated delivery: ${date}`,
    confirmChanged: "Shipping has changed. Check the new total and confirm again.",
    confirmButton: "Confirm new price",
    priceChanged: (previous, current) => `Was ${previous}, now ${current}`,
    optionsLabel: "Shipping options",
    needsAddress: "Add your delivery address to see the shipping options.",
  },
  checkoutAddresses: {
    deliverTo: (name) => `Delivering to ${name}`,
    deliverToAddress: "Delivering to this address",
    change: "Change",
    choose: "Choose a delivery address",
    newAddress: "Use another address",
    newAddressTitle: "New address",
    useSaved: "Use a saved address",
    otherCountry: "You have saved addresses, but none for this delivery country.",
  },
  thanks: {
    title: "Thank you | Memoria Print",
    heading: "We are confirming your payment",
    lead: "Once the payment is confirmed, you will receive an email. It may take a few minutes.",
    note: "This page does not confirm the payment by itself. There is no need to pay again.",
    accountOrders: "View my orders",
    codeLabel: "Order code",
    codeLine: (code) => `Order code: ${code}`,
    viewOrder: "View the order",
    payAgain: "Try paying again",
    backToBag: "Back to the bag",
    states: {
      paid: {
        heading: "Payment confirmed",
        lead: "Thank you! We received your payment and will prepare your order.",
        note: "You can follow the order in your account.",
      },
      slow: {
        heading: "Still confirming your payment",
        lead: "The payment has not been confirmed yet. It may take a few minutes; we will email you once it is confirmed.",
        note: "There is no need to pay again. You can check the status in your account.",
      },
      review: {
        heading: "We are confirming your order",
        lead: "We received the payment and are confirming the order. We will contact you if needed.",
        note: "There is no need to pay again.",
      },
      failed: {
        heading: "The payment was not completed",
        lead: "The payment was not completed. You can try again from your account.",
        note: "If you need help, talk to us.",
      },
      expired: {
        heading: "The payment window has ended",
        lead: "This order expired without payment. You can go back to the bag and start again.",
        note: "If the payment was made in the meantime, you will receive an email.",
      },
    },
  },
  unpaid: {
    sectionHeading: "Payment to complete",
    listLabel: "Unpaid orders",
    badges: {
      awaiting: "Awaiting payment",
      processing: "Confirming payment",
      review: "Payment under review",
      expired: "Expired",
      failed: "Payment not completed",
    },
    hints: {
      awaiting: "We have not received the payment yet. The order only moves forward once paid.",
      processing: "We are confirming the payment. There is no need to pay again.",
      review:
        "We received the payment and are confirming the order. We will contact you if needed.",
      expired: "The payment window has ended. You can build the bag again.",
      failed: "The payment was not completed. You can try again.",
    },
    codeLabel: "Order code",
    noNumberNote: "The order number is assigned once the payment is confirmed.",
    shipToLine: (name) => `Deliver to: ${name}`,
    payNow: "Pay now",
    payNowFor: (code) => `Pay now: order ${code}`,
    restart: "Restart payment",
    paying: "Preparing the payment…",
    payUntil: (time) => `You can pay until ${time}`,
    restartHint: "There is little time left for this payment. Restart to continue.",
    payError: "We could not open the payment. Please try again in a moment.",
    restartNeeded: "This attempt has ended. Go back to the bag to start again.",
    backToBag: "Back to the bag",
    viewPrints: "See the prints",
    closedOn: (date) => `Closed on ${date}`,
    paidRedirect: "This order has already been paid.",
  },
  support: {
    link: "Contact us",
    generalSubject: "Customer support",
    orderSubject: "Support for order {number}",
    newTitle: "New support request",
    newHeading: "Contact us",
    newLead: "Tell us what is going on. The team replies in your account and by e-mail.",
    categoryLabel: "Request topic",
    categories: { order: "Order", dataRequest: "Data request", other: "Something else" },
    kindLabel: "What you need",
    kinds: {
      access: "Access my data",
      erasure: "Erase my data",
      rectification: "Correct my data",
      other: "Other request",
    },
    dataHint:
      "You can delete your account directly in the settings. To receive a copy of your data, open this request: it is kept as a record.",
    dataEraseLink: "Delete account",
    orderLabel: "Order code",
    subjectLabel: "Title",
    bodyLabel: "Message",
    bodyCount: (used, max) => `${used} of ${max} characters`,
    attachmentsLabel: "Images",
    attachmentsHint: "Up to 3 JPEG, PNG or WebP images, 5 MB each at most.",
    addImages: "Add images",
    removeImage: (name) => `Remove image ${name}`,
    previewAlt: (name) => `Preview of ${name}`,
    imageCount: (used, max) => `${used} of ${max} images`,
    honeypotLabel: "Leave this field empty",
    submit: "Send request",
    sending: "Sending…",
    errors: {
      category: "Choose the request topic.",
      kind: "Choose what you need.",
      subject: "The title must have between 3 and 120 characters.",
      body: "The message must have between 1 and 4000 characters.",
      order: "Check the order code.",
      orderNotFound: "We could not find that order in this account.",
      attachmentMime: "Only JPEG, PNG or WebP images are accepted.",
      attachmentSize: "Each image can be 5 MB at most.",
      attachmentCount: "You can attach up to 3 images.",
      attachmentUnavailable: "The images could not be saved. Please try again.",
      requestTooLarge:
        "The request could not be sent. It may be too large: reduce the images and try again.",
      limit: "You have too many open requests. Close one before opening another.",
      rateLimited: "You sent many requests in a row. Please try again later.",
      generic: "The request could not be sent. Please try again.",
    },
    successHeading: "Request sent",
    successBody: "The team will reply in your account and by e-mail.",
    successView: "View the request",
    successSubject: "Subject",
    successBack: "Back to support",
    successAgain: "Send another request",
    emailFallback: "Prefer e-mail?",
    navLabel: "Support",
    orderHelp: "I need help with this order",
    ticketLink: "Open a support request",
    listTitle: "My support requests",
    listHeading: "Your support requests",
    listLead: "Follow your conversations with the team here.",
    listLabel: "Support requests",
    loadMore: "Show more requests",
    loadError: "We could not load your support requests.",
    emptyTitle: "You have no support requests yet",
    emptyBody:
      "If you need help with an order or your account, open a request and the team will reply here.",
    emptyCta: "Open a support request",
    newRequest: "New request",
    orderRef: (number) => `Order ${number}`,
    lastActivity: (date) => `Last activity: ${date}`,
    statuses: {
      open: "Open",
      answered: "Answered",
      waitingCustomer: "Waiting for your reply",
      closed: "Closed",
    },
    statusHints: {
      open: "We received your request. The team will reply shortly.",
      answered:
        "The team has replied. If it is sorted, you can close the request; if not, reply below.",
      waitingCustomer: "The team needs more information from you. Reply below to continue.",
      closed: "This request is closed.",
    },
    threadTitle: "Support request",
    back: "Back to support requests",
    openedOn: (date) => `Opened on ${date}`,
    messagesLabel: "Messages",
    authors: { customer: "You", staff: "Memoria Print team" },
    notFoundTitle: "Request not found",
    notFoundBody: "This support request does not exist or does not belong to this account.",
    attachmentsShown: "Attached images",
    attachmentLoading: "Loading the image...",
    attachmentError: "We could not open the image. Please try again.",
    attachmentOpen: (name) => `Open image ${name} in a new tab`,
    attachmentAlt: (name) => `Attached image: ${name}`,
    attachmentNameless: "image",
    replyLabel: "Your reply",
    replySending: "Sending…",
    closedReopen: "This request is closed. If you reply within 30 days, it will be reopened.",
    closedExpired:
      "This request has been closed too long to be reopened. Please open a new request.",
    replyUnavailable: "You cannot reply to this request right now.",
    closeButton: "Close request",
    closeTitle: "Close this request?",
    closeBody:
      "It will be marked as resolved. You can reopen it by replying within the next 30 days.",
    closeConfirm: "Close request",
    closeCancel: "Cancel",
    closing: "Closing...",
    closeDone: "Request closed.",
    expired: "This request can no longer be reopened. Please open a new request.",
    messageLimit: "This request reached its message limit. Please open a new request.",
    attachmentLimit: "This request reached its image limit.",
    emptyChat: "There are no messages yet.",
    today: "Today",
    yesterday: "Yesterday",
    notSent: "Not sent",
    discard: "Discard",
    newMessages: "New messages",
    sendTooltipEnter: "Send (Enter)",
    retry: "Try again",
    closedBanner: "Request closed",
    sendLabel: "Send",
    sendTooltip: "Send (Ctrl+Enter)",
    attachLabel: "Attach images",
    backShort: "Requests",
    typeMessage: "Write your message",
  },
  dataRequest: {
    heading: "Your data",
    body: "To receive a copy of your data or make any other request about personal data, open a data request. The team replies after confirming your identity.",
    subject: "Personal data request",
    link: "Open a data request",
    requestHeading: "Data request",
    eraseHint: "You can also delete your account directly:",
  },
  claim: {
    heading: "Your orders live in your account",
    body: "Sign in to see this and future orders in one place.",
    signUp: "Create account",
    signIn: "Already have an account? Sign in",
  },
  track: {
    title: "Track order | Memoria Print",
    heading: "Track your order",
    lead: "Enter the order and the email. We send a code to confirm it is yours.",
    order: "Order code",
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
    stages: {
      awaiting_production: "Awaiting production",
      in_production: "In production",
      printed: "Printed, preparing shipment",
      shipped: "Shipped",
      delivered: "Delivered",
      cancelled: "Cancelled",
      issue: "We are looking into a problem",
    },
    paymentConfirmed: "Payment confirmed",
    statusFallback: "In progress",
    invalid:
      "We could not confirm it. Please check the order, the email and the code and try again.",
  },
  summary: {
    title: "Summary",
    items: (count) => (count === 1 ? "1 print" : `${count} prints`),
    subtotal: "Subtotal",
    products: "Products",
    shipping: "Shipping",
    total: "Order total",
    atPayment: "At payment",
    totalAtPayment: "Calculated at payment",
    shippingUnknown: "Shipping to be calculated",
    shippingPending: "Calculating…",
    shippingUnavailable: "Unavailable",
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
    itemsTitle: "Review your items",
  },
  sizeGuide: {
    button: "Size guide",
    title: "Size guide",
    close: "Close",
  },
  pdp: {
    addToBag: "Add to bag",
    decrease: "Decrease quantity",
    increase: "Increase quantity",
    quantityOf: (count) => `Quantity: ${count}`,
    defaultVariant: "Single size",
    galleryLabel: "Print images",
    added: "Print added to your bag.",
    zoomOpen: "Enlarge image",
    zoomTitle: "Enlarged image",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    zoomClose: "Close",
    zoomHint: "Use the mouse wheel, the buttons or a pinch gesture to zoom, and drag to move.",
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
      signIn: "Sign in with your email and password.",
      signUp: "Enter your email. We confirm it with a code, then you set your password.",
      forgot: "Enter your email. We send a code to set a new password.",
      password: "Sign in with your email and password.",
      resetPassword: "Choose a password for your account.",
    },
    email: "Email",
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
    terms: {
      lead: "By continuing you accept the ",
      terms: "terms of purchase",
      join: " and the ",
      privacy: "privacy policy",
      end: ".",
    },
    skip: "Skip for now",
    code: {
      title: {
        login: "Enter the code",
        reset: "Enter the code",
        signUp: "Confirm your email",
        linkGoogle: "Confirm it is your account",
        changeEmail: "Confirm your new email",
      },
      help: (email, minutes) => `We sent a 6-digit code to ${email}. It lasts ${minutes} minutes.`,
      label: "6-digit code",
      confirm: "Confirm",
      resend: "Resend code",
      resendIn: (seconds) => `Resend in ${seconds} s`,
      resendReady: "You can now resend the code.",
      another: "Use another email",
      invalid: "That code did not work. Check it or ask for a new one.",
      expired: "The code expired. Ask for a new one.",
    },
    sent: "If this email can be used, we sent a code.",
    stepUpSent: (email) => `We sent a verification code to ${email}.`,
    submit: "Continue",
    busy: "Please wait…",
    orders: {
      heading: "My orders",
      listLabel: "Order list",
      signedInAs: (email) => `Signed in as ${email}`,
      empty: "You have no orders in this account yet.",
      emptyCta: "Browse the prints",
      emptyFavoritesBefore: "Check your saved items in your ",
      emptyFavoritesLink: "favorites",
      emptyFavoritesAfter: ".",
      total: "Total",
      items: (count) => (count === 1 ? "1 print" : `${count} prints`),
      loadMore: "Load more orders",
      loadError: "We could not load more orders.",
      support: "Contact us",
      countLine: (count) => (count === "1" ? "1 order placed" : `${count} orders placed`),
      placedOn: "Order placed",
      shipTo: "Ship to",
      orderNumber: "Order no.",
      viewDetails: "View order details",
      viewDetailsFor: (code) => `View details of order ${code}`,
      moreItems: (count) => `+${count}`,
      quantityLabel: (count) => `Qty: ${count}`,
    },
    customOrders: {
      heading: "Custom orders",
      listLabel: "Custom order list",
      due: (date) => `Expected delivery: ${date}`,
      awaitingApproval: "Waiting for your approval",
      withLink:
        "Use the link from our team's e-mail or ask us for help. The page asks for the password our team gives you.",
      withoutLink: "If you cannot find the link, write to us.",
      loadError: "Could not load the custom orders.",
    },
    orderDetail: {
      back: "Your orders",
      notFound: "We could not find this order.",
      breadcrumbLabel: "Breadcrumb",
      breadcrumbAccount: "My account",
      breadcrumbOrders: "My orders",
      title: "Order details",
      placedOn: (date) => `Order placed on ${date}`,
      orderNumber: (code) => `Order no. ${code}`,
      shipTo: "Ship to",
      payment: "Payment method",
      paymentMethods: {
        card: "Card",
        mbway: "MB WAY",
        transfer: "Bank transfer",
        other: "Other",
      },
      paymentCard: (brand, last4) => `${brand} ending in ${last4}`,
      summary: "Order summary",
      subtotal: "Items subtotal",
      shipping: "Shipping",
      tax: "Tax",
      total: "Total",
      itemsLabel: "Order items",
      unitPrice: (amount) => `${amount} each`,
      quantity: (count) => `Quantity: ${count}`,
      viewProduct: "View product",
      actions: "Order actions",
      pdf: {
        title: "Order details",
        item: "Item",
        quantity: "Qty",
        unitPrice: "Unit price",
        lineTotal: "Total",
        button: "Download order PDF",
        buttonFor: (number) => `Download PDF with the details of order ${number}`,
        preparing: "Preparing…",
        retry: "Try again",
        failed: "We could not create the PDF. Please try again.",
      },
    },
    nav: {
      label: "Account",
      orders: "Orders",
      settings: "Settings",
      signOut: "Sign out",
      signingOut: "Signing out…",
    },
    signOutFailed: "We could not sign you out right now. Please try again.",
    header: { greeting: "Hello", greetingNamed: (first) => `Hello ${first}` },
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
        notFound: "Check the order code or go back to your orders.",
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
      manage: "Manage",
      profile: {
        heading: "Profile",
        firstName: "First name",
        lastName: "Last name",
        phone: "Mobile phone",
        phoneCountry: "Country calling code",
        save: "Save",
        saved: "Details saved.",
        nameTooLong: (max) => `The name can have at most ${max} characters.`,
        nameInvalid: "Use only letters, numbers and common marks.",
        phoneInvalid: "The mobile number does not look valid for this country.",
        failed: "We could not save. Try again.",
        conflict: "Your details were changed elsewhere. Reload and try again.",
        reload: "Reload",
      },
      danger: {
        heading: "Delete account",
        body: "Deletes your account, sign-in methods and open sessions. Orders, payments and invoices are kept because the law requires it. Before deleting, we ask for a confirmation code.",
        action: "Delete my account",
      },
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
      },
      more: {
        heading: "Account and security",
        email: "Change e-mail",
        sessions: "Active sessions",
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
      revoke: "Sign out",
      revokeFor: (label) => `Sign out of ${label}`,
      revoked: "Signed out of that device.",
      revokeOthers: "Sign out of all other devices",
      revokeOthersDone: "You were signed out of all other devices.",
      stepUpHint: "For your security, we will ask for a code before signing out everywhere.",
      loadError: "We could not load your sessions.",
      listUnavailable: "We cannot show the full list right now. Please try again in a moment.",
      devicesHeading: "Devices",
      deviceCount: (count) => (count === 1 ? "1 device signed in" : `${count} devices signed in`),
      lastSeenLabel: "Last active",
      startedLabel: "Started",
      countryLabel: "Country",
      justNow: "just now",
      onlyThisDeviceTitle: "Only this device is signed in",
      onlyThisDeviceBody: "If you sign in somewhere else, it will show up here and you can end it.",
      revoking: "Ending...",
      back: "Back to settings",
      activity: {
        heading: "Recent security activity",
        listLabel: "Security activity list",
        empty: "No security activity yet.",
        loadError: "We could not load the activity.",
        unknown: "Account activity",
        today: "Today",
        yesterday: "Yesterday",
        events: {
          passwordChanged: "Password changed",
          passwordReset: "Password reset",
          credentialAdded: "Sign-in method added",
          credentialRemoved: "Sign-in method removed",
          emailChanged: "Email changed",
          sessionsRevoked: "Sessions signed out",
          locked: "Sign-in temporarily locked",
          googleLinked: "Google account linked",
          dataExported: "Data downloaded",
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
      submit: "Delete account",
      goodbyeHeading: "Account deleted",
      goodbyeBody: "Your account was deleted. Thank you for having been with us.",
      goodbyeSignIn: "Go to sign in",
      goodbyeShop: "See the prints",
      back: "Back to settings",
    },
  },
  productBlocks: {
    learnMoreLink: "Learn more about our products",
    learnMoreDescription: "Detailed information about the materials and production of our prints.",
    close: "Close",
    comparisonExpand: (title) => `Show ${title}`,
    comparisonCollapse: (title) => `Hide ${title}`,
    comparisonFallbackTitle: "Comparison",
  },
  reviewsList: {
    heading: "Reviews",
    anonymous: "Anonymous",
    starsLabel: (rating, max) => `${rating} out of ${max} stars`,
    averageLabel: (average, count) => `${average} out of 5, based on ${count} reviews`,
    countLabel: (count) => (count === "1" ? "1 review" : `${count} reviews`),
    showMore: "Show more reviews",
    loadingMore: "Loading…",
    loadMoreFailed: "We could not load more reviews. Please try again.",
  },
  reviewForm: {
    pageTitle: "Review your purchase",
    loading: "Loading…",
    invalidTitle: "This link is no longer valid",
    invalidLead: "The link may have expired or already been used. If you need help, contact us.",
    heading: "How was your purchase?",
    lead: "Your opinion helps others choose. It takes less than a minute.",
    productLabel: "Product",
    ratingLegend: "Your rating",
    starsLabel: (rating, max) => `${rating} of ${max} stars`,
    bodyLabel: "Your review",
    bodyHint: (max) => `Up to ${max} characters.`,
    anonymousLabel: "Publish as anonymous",
    anonymousHelp:
      "If you turn this off, we show only your first name. We never show your surname or email.",
    anonymousOnly: "Your review will be published as anonymous.",
    submit: "Send review",
    submitting: "Sending…",
    ratingRequired: "Choose a rating from 1 to 5 stars.",
    bodyRequired: "Write your review.",
    failed: "We could not send it right now. Please try again shortly.",
    rateLimited: "Too many attempts. Please wait a moment and try again.",
    thanksTitle: "Thank you for your review",
    thanksLead:
      "We received it and it is awaiting approval. Once approved, it appears on the product page.",
    deleteLead: "Changed your mind? You can delete your review.",
    deleteButton: "Delete my review",
    deleteConfirm:
      "Delete it permanently? You will not be able to send another review for this item.",
    deleteConfirmYes: "Yes, delete",
    deleteCancel: "Cancel",
    deleting: "Deleting…",
    deleteFailed: "We could not delete it right now. Please try again shortly.",
    deletedTitle: "Review deleted",
    deletedLead: "Your review has been deleted.",
    alreadyTitle: "We already received your review",
    alreadyLead: "This link can only be used once. Thank you!",
    home: "Back to the shop",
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
    viewBag: "Ver cesta",
    checkout: "Continuar",
    quantityOf: (quantity) => `Cantidad: ${quantity}`,
    decrease: (name) => `Disminuir la cantidad de ${name}`,
    increase: (name) => `Aumentar la cantidad de ${name}`,
    remove: (name) => `Quitar ${name} de la cesta`,
    unavailable: "No disponible por ahora.",
    error: "No pudimos actualizar la cesta. Inténtalo de nuevo.",
  },
  consent: {
    purpose: "Usamos medición anónima para mejorar la tienda.",
    accept: "Aceptar",
    reject: "Rechazar",
    privacy: "Política de privacidad",
    footerLink: "Preferencias de cookies",
    savedGranted: "Preferencia guardada: estadísticas aceptadas.",
    savedDenied: "Preferencia guardada: estadísticas rechazadas.",
  },
  footer: {
    legalNav: "Información legal",
    terms: "Condiciones de compra",
    privacy: "Política de privacidad",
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
    accountRequired: "Inicia sesión en tu cuenta para continuar. Tu cesta se ha conservado.",
    cartNotClaimed: "Tu cesta aún no está asociada a tu cuenta. Inténtalo de nuevo.",
    cartHandleLimit:
      "Tu cesta ha alcanzado el máximo de dispositivos asociados. Inténtalo más tarde.",
    cartTokenConflict: "No se pudo asociar la cesta a este dispositivo. Inténtalo de nuevo.",
    cartChanged: "Tu cesta ha cambiado. Revisa los artículos y el resumen y confirma de nuevo.",
    checkoutInProgress:
      "Hay un pago en curso para esta cesta. Espera la confirmación antes de intentarlo de nuevo.",
    awaitingLimit:
      "Tienes pedidos pendientes de pago. Paga uno de ellos o espera a que caduque antes de empezar otro.",
    shippingChanged: "El precio del envío ha cambiado. Revisa el nuevo total antes de pagar.",
    shippingStale:
      "Las opciones de envío se han actualizado. Revisa el envío y el total antes de pagar.",
    shippingMethodUnavailable: "Esta opción de envío ya no está disponible. Elige otra.",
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
    buyingIn: "Comprando en",
    changeTitle: "¿Cambiar de país?",
    changeBody:
      "Tu bolsa tiene artículos de otro país. Si cambias, la bolsa actual se descarta y empieza una nueva.",
    changeConfirm: "Cambiar y empezar una bolsa nueva",
    changeCancel: "Mantener el país actual",
    country: "País de entrega",
    language: "Idioma",
    closedOption: "Mi país no está en la lista",
    closedPick: "¿Cuál es tu país?",
    placeholder: "Elige el país",
  },
  preferences: {
    trigger: "Idioma y moneda",
    language: "Idioma",
    currency: "Moneda",
    currencyChangeFailed:
      "No se pudo cambiar la moneda ahora. Tu bolsa mantiene la moneda anterior.",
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
  newsletter: {
    working: "Procesando tu solicitud…",
    confirmedTitle: "Suscripción confirmada",
    confirmedLead:
      "Tu correo está en la lista. Puedes darte de baja cuando quieras, con un clic en cualquier mensaje.",
    unsubscribedTitle: "Correo eliminado",
    unsubscribedLead: "Tu correo se ha borrado de la lista y no recibirás más mensajes.",
    invalidTitle: "Este enlace ya no es válido",
    invalidLead:
      "El enlace puede haber caducado o ya se ha usado. Puedes pedir uno nuevo en la página de inicio.",
    resubscribe: "Ir a la página de inicio",
    home: "Volver a la tienda",
    confirmPageTitle: "Confirmar suscripción",
    unsubscribePageTitle: "Cancelar suscripción",
    confirmPromptTitle: "Confirma tu suscripción",
    confirmPromptLead:
      "Para recibir novedades de Memoria Print por correo, confirma que este correo es tuyo.",
    confirmButton: "Confirmar suscripción",
  },
  newsletterAccount: {
    heading: "Novedades por correo electrónico",
    loading: "Cargando tu preferencia…",
    loadFailed: "No pudimos cargar tu preferencia.",
    retry: "Intentar de nuevo",
    opensNewTab: "(se abre en otra pestaña)",
    savedOn: "Recibirás novedades por correo electrónico.",
    savedOff: "Dejarás de recibir novedades por correo electrónico.",
    failed: "No pudimos guardar el cambio. Inténtalo de nuevo.",
    rateLimited: "Hiciste varios cambios seguidos. Espera un momento e inténtalo de nuevo.",
    policy: "Política de privacidad",
  },
  waitlistPages: {
    working: "Estamos gestionando tu solicitud…",
    promptConfirmTitle: "Confirma tu correo electrónico",
    promptConfirmLead:
      "Para que te avisemos cuando la tienda llegue a tu país, confirma que este correo es tuyo.",
    confirmButton: "Confirmar correo",
    promptForgetTitle: "Elimina tu correo electrónico",
    promptForgetLead: "Si ya no quieres que te avisemos, elimina tu correo de la lista de espera.",
    forgetButton: "Eliminar correo",
    confirmedTitle: "Estás en la lista",
    confirmedLead: "Te avisamos en cuanto esté disponible.",
    forgottenTitle: "Correo eliminado",
    forgottenLead: "Hemos eliminado tu correo. La puerta sigue abierta.",
    invalidTitle: "Este enlace ya se usó o ha caducado",
    invalidLead: "Puedes volver a dejar tu correo en la tienda para recibir uno nuevo.",
    catalog: "Ver los prints",
    home: "Ir al inicio",
    confirmPageTitle: "Confirmar correo | Memoria Print",
    forgetPageTitle: "Eliminar correo | Memoria Print",
  },
  product: {
    title: "Print | Memoria Print",
    description: "Elige el formato y lleva este print a tu cesta.",
    back: "Volver a los prints",
    leadTime: (days) => `Fabricado bajo pedido, en unos ${days} días.`,
    variantLegend: "Elige el formato",
    from: "Desde",
    previousPrice: "Precio anterior",
    quantity: "Cantidad",
    add: "Añadir a la cesta",
    adding: "Añadiendo…",
    added: "Print añadido a la cesta.",
    viewBag: "Ver cesta",
    quantityRange: (max) => `Elige una cantidad entre 1 y ${max}.`,
    addFailed: "No se pudo añadir en este momento. Inténtalo de nuevo.",
    noImage: "Imagen próximamente",
  },
  favorites: {
    navLabel: "Favoritos",
    title: "Favoritos | Memoria Print",
    heading: "Tus favoritos",
    lead: "Los prints que guardaste para ver más tarde.",
    add: (name) => `Guardar ${name} en favoritos`,
    remove: (name) => `Quitar ${name} de favoritos`,
    signIn: (name) => `Inicia sesión para guardar ${name} en favoritos`,
    saveFailed: "No pudimos actualizar tus favoritos. Inténtalo de nuevo.",
    limit: "Has alcanzado el límite de favoritos. Quita alguno para guardar otro.",
    empty: "Aún no tienes favoritos",
    emptyHint: "Toca el corazón de un print para guardarlo aquí.",
    emptyCta: "Ver los prints",
    loadError: "No pudimos cargar tus favoritos. Inténtalo de nuevo.",
    from: "Desde",
    addToBag: "Añadir a la cesta",
    addAll: "Añadir todos a la cesta",
    adding: "Añadiendo…",
    added: "Añadido a la cesta",
    chooseOptions: "Elegir opciones",
    failedItem: "No pudimos añadirlo. Inténtalo de nuevo.",
    addSummary: (added, total) => `${added} de ${total} añadidos a la cesta.`,
    unavailable: "No disponible",
    unavailableName: "Print no disponible",
    removeTooltip: "Quitar de favoritos",
    removing: "Quitando…",
    addToBagFor: (name) => `Añadir a la cesta: ${name}`,
    removedMessage: (name) => `${name} se quitó de favoritos.`,
    savedBy: (count) => `${count} personas guardaron este print`,
  },
  cancellation: {
    button: "Cancelar pedido",
    dialogTitle: "¿Cancelar este pedido?",
    dialogBody:
      "Si lo confirmas, el pedido se cancela y el importe pagado se devuelve íntegramente al medio de pago original.",
    confirm: "Sí, cancelar",
    keep: "Mantener pedido",
    working: "Cancelando…",
    cancelled: "El pedido se ha cancelado. Te hemos enviado un e-mail.",
    verifying: "Estamos confirmando la cancelación. Puedes volver a esta página más tarde.",
    previousFailed:
      "El intento de cancelación anterior no se completó. Puedes intentarlo de nuevo o",
    previousFailedHelp: "escribirnos.",
    notEligible: "Este pedido ya no se puede cancelar aquí.",
    notEligibleHelp: "Escríbenos si necesitas ayuda.",
    quietHeading: "¿Necesitas cancelar?",
    failed: "No se pudo cancelar ahora. Inténtalo de nuevo.",
  },
  invoices: {
    heading: "Documentos",
    listLabel: "Documentos del pedido",
    invoice: "Documento",
    creditNote: "Nota de crédito",
    open: "Abrir",
    opening: "Abriendo…",
    openFor: (label, reference) => `Abrir ${label} ${reference}`,
    loading: "Cargando documentos…",
    retry: "Intentar de nuevo",
    failed: "No se pudo abrir el documento. Inténtalo de nuevo.",
  },
  receipt: {
    button: "Ver recibo de pago",
    buttonFor: (number) => `Ver recibo de pago del pedido ${number}`,
    opening: "Abriendo…",
    retry: "Intentar de nuevo",
    failed: "El recibo aún no está disponible. Inténtalo más tarde.",
  },
  reorder: {
    button: "Pedir de nuevo",
    buttonFor: (number) => `Pedir de nuevo el pedido ${number}`,
    adding: "Añadiendo…",
    summary: (added, total) => `Hemos añadido ${added} de ${total} prints a la cesta.`,
    viewBag: "Ver cesta",
    noneAdded: "No hemos podido añadir ningún print a la cesta.",
    notFound: "No encontramos este pedido.",
    empty: "Este pedido no tiene prints para repetir.",
    marketClosed: "La tienda no está disponible en este momento. Inténtalo más tarde.",
    failed: "No hemos podido repetir este pedido. Inténtalo de nuevo.",
    unavailable: "ya no está disponible",
    limit: "no cabe en la cesta por los límites de cantidad o de artículos",
    closed: "la tienda no está disponible en este momento",
    lineFailed: "no se ha podido añadir",
    lineIssue: (name, reason) => `${name}: ${reason}.`,
  },
  addresses: {
    navLabel: "Direcciones",
    title: "Direcciones | Memoria Print",
    heading: "Tus direcciones",
    lead: "Guarda hasta 5 direcciones de entrega en tu cuenta.",
    listLabel: "Lista de direcciones",
    empty: "Aún no tienes direcciones guardadas",
    emptyHint: "Añade una dirección para tenerla a mano en tus próximos pedidos.",
    count: (count, max) => `${count} de ${max} direcciones guardadas.`,
    add: "Añadir dirección",
    addTitle: "Nueva dirección",
    editTitle: "Editar dirección",
    loadError: "No pudimos cargar tus direcciones. Inténtalo de nuevo.",
    fields: {
      label: "Etiqueta",
      line1: "Dirección",
      line2: "Piso, puerta o complemento",
      city: "Localidad",
      region: "Provincia o estado",
      postalCode: "Código postal",
      country: "País",
      countryPlaceholder: "Escribe o elige un país",
      countryEmpty: "No se encontró ningún país.",
    },
    errors: {
      required: "Rellena este campo.",
      tooLong: (max) => `Usa como máximo ${max} caracteres.`,
      characters: "No uses caracteres especiales.",
      postalPortugal: "Usa el formato 0000-000, por ejemplo 4200-044.",
      country: "Elige un país de la lista.",
      regionRequired: "Indica el estado, la provincia o el territorio.",
    },
    save: "Guardar dirección",
    saving: "Guardando…",
    cancel: "Cancelar",
    edit: "Editar",
    editFor: (name) => `Editar la dirección ${name}`,
    remove: "Eliminar",
    removeFor: (name) => `Eliminar la dirección ${name}`,
    deleteTitle: "¿Eliminar esta dirección?",
    deleteBody:
      "La dirección deja de estar guardada en tu cuenta. Los pedidos ya hechos no cambian.",
    deleteConfirm: "Eliminar dirección",
    deleted: "Dirección eliminada.",
    setDefault: "Establecer como predeterminada",
    setDefaultFor: (name) => `Establecer la dirección ${name} como predeterminada`,
    defaultBadge: "Predeterminada",
    defaultSet: "Dirección predeterminada actualizada.",
    setDefaultFailed: "No se pudo establecer la dirección predeterminada. Inténtalo de nuevo.",
    saveFailed: "No pudimos guardar la dirección. Revisa los campos e inténtalo de nuevo.",
    deleteFailed: "No pudimos eliminar la dirección. Inténtalo de nuevo.",
    limit: "Has alcanzado el límite de 5 direcciones. Elimina una para añadir otra.",
    conflict:
      "Esta dirección se cambió en otro dispositivo. Actualizamos la lista; inténtalo de nuevo.",
    gone: "Esta dirección ya no existe.",
    invalid: "Revisa los campos de la dirección.",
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
    unavailable: "Este print no está disponible por ahora. Quítalo de la cesta para continuar.",
    sku: "Ref.",
    clearTitle: "¿Vaciar la cesta?",
    clearBody: "Los prints saldrán de la cesta. Puedes volver a elegirlos cuando quieras.",
    clearCancel: "Mantener",
    clearConfirm: "Vaciar",
    liveRemoved: (name) => `${name} salió de la cesta.`,
    liveCleared: "La cesta se ha vaciado.",
    liveSubtotal: (amount) => `Subtotal actualizado: ${amount}.`,
  },
  checkout: {
    title: "Pago | Memoria Print",
    heading: "¿Adónde llevamos tus prints?",
    lead: "Indica tus datos de contacto y de entrega.",
    empty: "Tu cesta está vacía.",
    submit: "Comprar ahora",
    sending: "Abriendo el pago…",
    invalidField: "Revisa este campo.",
    postalCodeRequired: "Indica el código postal.",
    regionRequiredLabel: "Estado, provincia o territorio",
    termsUnavailable: "Los términos de compra no están disponibles por ahora. Inténtalo más tarde.",
    genericError: "No se pudo abrir el pago. Inténtalo de nuevo; tu cesta se ha conservado.",
    attemptExpired:
      "El intento de pago anterior ha caducado. Haz clic en Comprar ahora para intentarlo de nuevo.",
    formInvalid: "Revisa los campos marcados antes de continuar.",
    saveToAccount: "Guardar mi nombre y teléfono en mi cuenta para la próxima vez.",
    saveToAccountHint: "Puedes cambiarlo cuando quieras en Ajustes.",
    saveToAccountFailed:
      "No pudimos guardar tu nombre y teléfono en tu cuenta. Puedes hacerlo en Ajustes.",
    saveAddress: "Guardar esta dirección para futuras compras",
    countryMismatch: (name) => `Esta cesta solo se puede entregar en ${name}.`,
    orderNotice: {
      lead: "Al completar el pedido, aceptas nuestros ",
      terms: "Términos y Condiciones",
      join: " y la ",
      privacy: "Política de Privacidad",
      end: ".",
    },
    fields: {
      firstName: "Nombre",
      lastName: "Apellidos",
      line1: "Dirección",
      line2: "Complemento (opcional)",
      postalCode: "Código postal",
      city: "Ciudad",
      region: "Provincia o región (opcional)",
    },
  },
  checkoutGate: {
    heading: "Inicia sesión para finalizar la compra",
    lead: "Para pagar necesitas una cuenta. Lleva cerca de un minuto y puedes entrar con un código enviado por e-mail.",
    bagKept: "Tu cesta queda guardada.",
    termsNote: "Al crear una cuenta o iniciar sesión, se aplican los ",
    mergedNotice: (count) =>
      count === 1
        ? "Hemos añadido 1 artículo de tu cesta anterior a la cesta de tu cuenta."
        : `Hemos añadido ${count} artículos de tu cesta anterior a la cesta de tu cuenta.`,
    droppedNotice: (count) =>
      count === 1
        ? "1 artículo ya no está disponible y se ha retirado de la cesta."
        : `${count} artículos ya no están disponibles y se han retirado de la cesta.`,
  },
  shipping: {
    title: "Envío",
    loading: "Calculando las opciones de envío…",
    error: "No se pudieron cargar las opciones de envío. Inténtalo de nuevo.",
    retry: "Intentar de nuevo",
    unavailable:
      "No podemos calcular el envío de este pedido ahora. Inténtalo de nuevo en unos instantes.",
    noSingleQuote:
      "Los artículos de tu cesta no pueden enviarse juntos en un solo envío. Haz pedidos separados o contáctanos.",
    cartBlocked: "No se puede calcular el envío de este pedido. Revisa la cesta y la dirección.",
    eta: (min, max) => (min === max ? `${max} días hábiles` : `${min}-${max} días hábiles`),
    etaUpTo: (max) => `Hasta ${max} días hábiles`,
    fallbackName: (position) => `Opción de envío ${position}`,
    delivery: (date) => `Entrega prevista: ${date}`,
    confirmChanged: "El envío ha cambiado. Revisa el nuevo total y confirma de nuevo.",
    confirmButton: "Confirmar nuevo precio",
    priceChanged: (previous, current) => `Antes ${previous}, ahora ${current}`,
    optionsLabel: "Opciones de envío",
    needsAddress: "Indica la dirección de entrega para ver las opciones de envío.",
  },
  checkoutAddresses: {
    deliverTo: (name) => `Entregar a ${name}`,
    deliverToAddress: "Entregar en esta dirección",
    change: "Cambiar",
    choose: "Elegir dirección de entrega",
    newAddress: "Usar otra dirección",
    newAddressTitle: "Nueva dirección",
    useSaved: "Usar una dirección guardada",
    otherCountry: "Tienes direcciones guardadas, pero ninguna para este país de entrega.",
  },
  thanks: {
    title: "Gracias | Memoria Print",
    heading: "Estamos confirmando tu pago",
    lead: "En cuanto se confirme el pago, recibirás un email. Puede tardar unos minutos.",
    note: "Esta página no confirma el pago por sí sola. No hace falta pagar de nuevo.",
    accountOrders: "Ver mis pedidos",
    codeLabel: "Código del pedido",
    codeLine: (code) => `Código del pedido: ${code}`,
    viewOrder: "Ver el pedido",
    payAgain: "Intentar pagar de nuevo",
    backToBag: "Volver a la bolsa",
    states: {
      paid: {
        heading: "Pago confirmado",
        lead: "¡Gracias! Hemos recibido tu pago y vamos a preparar tu pedido.",
        note: "Puedes seguir el pedido en tu cuenta.",
      },
      slow: {
        heading: "Aún confirmando el pago",
        lead: "El pago todavía no está confirmado. Puede tardar unos minutos; te enviaremos un email cuando se confirme.",
        note: "No hace falta pagar de nuevo. Puedes ver el estado en tu cuenta.",
      },
      review: {
        heading: "Estamos confirmando tu pedido",
        lead: "Hemos recibido el pago y estamos confirmando el pedido. Te contactaremos si hace falta.",
        note: "No hace falta pagar de nuevo.",
      },
      failed: {
        heading: "El pago no se completó",
        lead: "El pago no se completó. Puedes intentarlo de nuevo desde tu cuenta.",
        note: "Si necesitas ayuda, habla con nosotros.",
      },
      expired: {
        heading: "El plazo de pago ha terminado",
        lead: "Este pedido caducó sin pago. Puedes volver a la bolsa y empezar de nuevo.",
        note: "Si el pago se hizo entretanto, recibirás un email.",
      },
    },
  },
  unpaid: {
    sectionHeading: "Pago pendiente",
    listLabel: "Pedidos sin pagar",
    badges: {
      awaiting: "Esperando el pago",
      processing: "Confirmando el pago",
      review: "Pago en revisión",
      expired: "Caducado",
      failed: "Pago no completado",
    },
    hints: {
      awaiting: "Todavía no hemos recibido el pago. El pedido solo avanza una vez pagado.",
      processing: "Estamos confirmando el pago. No hace falta pagar de nuevo.",
      review:
        "Hemos recibido el pago y estamos confirmando el pedido. Te contactaremos si hace falta.",
      expired: "El plazo de pago ha terminado. Puedes volver a preparar la bolsa.",
      failed: "El pago no se completó. Puedes intentarlo de nuevo.",
    },
    codeLabel: "Código del pedido",
    noNumberNote: "El número de pedido se asigna cuando se confirma el pago.",
    shipToLine: (name) => `Entrega para: ${name}`,
    payNow: "Pagar ahora",
    payNowFor: (code) => `Pagar ahora el pedido ${code}`,
    restart: "Reiniciar el pago",
    paying: "Preparando el pago…",
    payUntil: (time) => `Puedes pagar hasta ${time}`,
    restartHint: "Queda poco tiempo para este pago. Reinícialo para continuar.",
    payError: "No se pudo abrir el pago. Inténtalo de nuevo en un momento.",
    restartNeeded: "Este intento ha terminado. Vuelve a la bolsa para empezar de nuevo.",
    backToBag: "Volver a la bolsa",
    viewPrints: "Ver los prints",
    closedOn: (date) => `Cerrado el ${date}`,
    paidRedirect: "Este pedido ya está pagado.",
  },
  support: {
    link: "Habla con nosotros",
    generalSubject: "Atención al cliente",
    orderSubject: "Atención al pedido {number}",
    newTitle: "Nueva solicitud de ayuda",
    newHeading: "Escríbenos",
    newLead: "Cuéntanos qué pasa. El equipo responde en tu cuenta y por correo.",
    categoryLabel: "Asunto de la solicitud",
    categories: { order: "Pedido", dataRequest: "Solicitud de datos", other: "Otro asunto" },
    kindLabel: "Qué necesitas",
    kinds: {
      access: "Acceder a mis datos",
      erasure: "Borrar mis datos",
      rectification: "Corregir mis datos",
      other: "Otra solicitud",
    },
    dataHint:
      "Puedes eliminar tu cuenta directamente en los ajustes. Para recibir una copia de tus datos, abre esta solicitud: queda registrada.",
    dataEraseLink: "Eliminar cuenta",
    orderLabel: "Código de pedido",
    subjectLabel: "Título",
    bodyLabel: "Mensaje",
    bodyCount: (used, max) => `${used} de ${max} caracteres`,
    attachmentsLabel: "Imágenes",
    attachmentsHint: "Hasta 3 imágenes JPEG, PNG o WebP, de 5 MB como máximo cada una.",
    addImages: "Añadir imágenes",
    removeImage: (name) => `Quitar la imagen ${name}`,
    previewAlt: (name) => `Vista previa de ${name}`,
    imageCount: (used, max) => `${used} de ${max} imágenes`,
    honeypotLabel: "Deja este campo vacío",
    submit: "Enviar solicitud",
    sending: "Enviando…",
    errors: {
      category: "Elige el asunto de la solicitud.",
      kind: "Elige qué necesitas.",
      subject: "El título debe tener entre 3 y 120 caracteres.",
      body: "El mensaje debe tener entre 1 y 4000 caracteres.",
      order: "Revisa el código de pedido.",
      orderNotFound: "No hemos encontrado ese pedido en esta cuenta.",
      attachmentMime: "Solo se aceptan imágenes JPEG, PNG o WebP.",
      attachmentSize: "Cada imagen puede pesar 5 MB como máximo.",
      attachmentCount: "Puedes adjuntar hasta 3 imágenes.",
      attachmentUnavailable: "No se pudieron guardar las imágenes. Inténtalo de nuevo.",
      requestTooLarge:
        "No se pudo enviar la solicitud. Puede ser demasiado grande: reduce las imágenes e inténtalo de nuevo.",
      limit: "Tienes demasiadas solicitudes abiertas. Cierra alguna antes de abrir otra.",
      rateLimited: "Has enviado muchas solicitudes seguidas. Inténtalo más tarde.",
      generic: "No se pudo enviar la solicitud. Inténtalo de nuevo.",
    },
    successHeading: "Solicitud enviada",
    successBody: "El equipo responderá en tu cuenta y por correo.",
    successView: "Ver la solicitud",
    successSubject: "Asunto",
    successBack: "Volver a atención",
    successAgain: "Enviar otra solicitud",
    emailFallback: "¿Prefieres el correo?",
    navLabel: "Soporte",
    orderHelp: "Necesito ayuda con este pedido",
    ticketLink: "Abrir una solicitud de ayuda",
    listTitle: "Mis solicitudes de ayuda",
    listHeading: "Tus solicitudes de ayuda",
    listLead: "Sigue aquí tus conversaciones con el equipo.",
    listLabel: "Solicitudes de ayuda",
    loadMore: "Ver más solicitudes",
    loadError: "No hemos podido cargar tus solicitudes de ayuda.",
    emptyTitle: "Todavía no tienes solicitudes de ayuda",
    emptyBody:
      "Si necesitas ayuda con un pedido o con tu cuenta, abre una solicitud y el equipo responderá aquí.",
    emptyCta: "Abrir una solicitud de ayuda",
    newRequest: "Nueva solicitud",
    orderRef: (number) => `Pedido ${number}`,
    lastActivity: (date) => `Última actividad: ${date}`,
    statuses: {
      open: "Abierta",
      answered: "Respondida",
      waitingCustomer: "Esperando tu respuesta",
      closed: "Cerrada",
    },
    statusHints: {
      open: "Hemos recibido tu solicitud. El equipo responderá en breve.",
      answered:
        "El equipo ha respondido. Si ya está resuelto, puedes cerrarla; si no, responde abajo.",
      waitingCustomer: "El equipo necesita más información tuya. Responde abajo para continuar.",
      closed: "Esta solicitud está cerrada.",
    },
    threadTitle: "Solicitud de ayuda",
    back: "Volver a las solicitudes de ayuda",
    openedOn: (date) => `Abierta el ${date}`,
    messagesLabel: "Mensajes",
    authors: { customer: "Tú", staff: "Equipo Memoria Print" },
    notFoundTitle: "Solicitud no encontrada",
    notFoundBody: "Esta solicitud de ayuda no existe o no pertenece a esta cuenta.",
    attachmentsShown: "Imágenes adjuntas",
    attachmentLoading: "Cargando la imagen...",
    attachmentError: "No hemos podido abrir la imagen. Inténtalo de nuevo.",
    attachmentOpen: (name) => `Abrir la imagen ${name} en una pestaña nueva`,
    attachmentAlt: (name) => `Imagen adjunta: ${name}`,
    attachmentNameless: "imagen",
    replyLabel: "Tu respuesta",
    replySending: "Enviando…",
    closedReopen:
      "Esta solicitud está cerrada. Si respondes en los próximos 30 días, se vuelve a abrir.",
    closedExpired:
      "Esta solicitud lleva demasiado tiempo cerrada para reabrirse. Abre una nueva solicitud.",
    replyUnavailable: "No es posible responder a esta solicitud ahora mismo.",
    closeButton: "Cerrar solicitud",
    closeTitle: "¿Cerrar esta solicitud?",
    closeBody:
      "Quedará marcada como resuelta. Puedes reabrirla respondiendo en los 30 días siguientes.",
    closeConfirm: "Cerrar solicitud",
    closeCancel: "Cancelar",
    closing: "Cerrando...",
    closeDone: "Solicitud cerrada.",
    expired: "Esta solicitud ya no puede reabrirse. Abre una nueva solicitud.",
    messageLimit: "Esta solicitud alcanzó el límite de mensajes. Abre una nueva solicitud.",
    attachmentLimit: "Esta solicitud alcanzó el límite de imágenes.",
    emptyChat: "Todavía no hay mensajes.",
    today: "Hoy",
    yesterday: "Ayer",
    notSent: "No enviado",
    discard: "Descartar",
    newMessages: "Nuevos mensajes",
    sendTooltipEnter: "Enviar (Enter)",
    retry: "Intentar de nuevo",
    closedBanner: "Solicitud cerrada",
    sendLabel: "Enviar",
    sendTooltip: "Enviar (Ctrl+Enter)",
    attachLabel: "Adjuntar imágenes",
    backShort: "Solicitudes",
    typeMessage: "Escribe tu mensaje",
  },
  dataRequest: {
    heading: "Tus datos",
    body: "Para recibir una copia de tus datos o hacer cualquier otra solicitud sobre datos personales, abre una solicitud de datos. El equipo responde tras confirmar tu identidad.",
    subject: "Solicitud sobre datos personales",
    link: "Abrir solicitud de datos",
    requestHeading: "Solicitud de datos",
    eraseHint: "También puedes eliminar tu cuenta directamente:",
  },
  claim: {
    heading: "Tus pedidos están en tu cuenta",
    body: "Inicia sesión para ver este y los próximos pedidos en un solo lugar.",
    signUp: "Crear cuenta",
    signIn: "¿Ya tienes cuenta? Iniciar sesión",
  },
  track: {
    title: "Seguir pedido | Memoria Print",
    heading: "Sigue tu pedido",
    lead: "Indica el pedido y el email. Enviamos un código para confirmar que es tuyo.",
    order: "Código de pedido",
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
    stages: {
      awaiting_production: "A la espera de producción",
      in_production: "En producción",
      printed: "Impreso, preparando el envío",
      shipped: "Enviado",
      delivered: "Entregado",
      cancelled: "Cancelado",
      issue: "Estamos revisando un problema",
    },
    paymentConfirmed: "Pago confirmado",
    statusFallback: "En curso",
    invalid: "No se pudo confirmar. Revisa el pedido, el email y el código e inténtalo de nuevo.",
  },
  summary: {
    title: "Resumen",
    items: (count) => (count === 1 ? "1 print" : `${count} prints`),
    subtotal: "Subtotal",
    products: "Productos",
    shipping: "Envío",
    total: "Total del pedido",
    atPayment: "En el pago",
    totalAtPayment: "Calculado en el pago",
    shippingUnknown: "Envío por calcular",
    shippingPending: "Calculando…",
    shippingUnavailable: "No disponible",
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
    itemsTitle: "Revise sus productos",
  },
  sizeGuide: {
    button: "Guía de tallas",
    title: "Guía de tallas",
    close: "Cerrar",
  },
  pdp: {
    addToBag: "Añadir a la cesta",
    decrease: "Disminuir cantidad",
    increase: "Aumentar cantidad",
    quantityOf: (count) => `Cantidad: ${count}`,
    defaultVariant: "Formato único",
    galleryLabel: "Imágenes del print",
    added: "Print añadido a tu cesta.",
    zoomOpen: "Ampliar imagen",
    zoomTitle: "Imagen ampliada",
    zoomIn: "Acercar",
    zoomOut: "Alejar",
    zoomClose: "Cerrar",
    zoomHint:
      "Usa la rueda del ratón, los botones o el gesto de pellizco para ampliar y arrastra para mover.",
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
      signIn: "Entra con tu correo y tu contraseña.",
      signUp: "Indica tu correo. Lo confirmamos con un código y después defines tu contraseña.",
      forgot: "Indica tu correo. Te enviamos un código para definir una nueva contraseña.",
      password: "Entra con tu correo y tu contraseña.",
      resetPassword: "Elige la contraseña de tu cuenta.",
    },
    email: "Correo electrónico",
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
    terms: {
      lead: "Al continuar aceptas las ",
      terms: "condiciones de compra",
      join: " y la ",
      privacy: "política de privacidad",
      end: ".",
    },
    skip: "Omitir por ahora",
    code: {
      title: {
        login: "Introduce el código",
        reset: "Introduce el código",
        signUp: "Confirma tu correo",
        linkGoogle: "Confirma que es tu cuenta",
        changeEmail: "Confirma tu nuevo correo",
      },
      help: (email, minutes) =>
        `Enviamos un código de 6 dígitos a ${email}. Dura ${minutes} minutos.`,
      label: "Código de 6 dígitos",
      confirm: "Confirmar",
      resend: "Reenviar código",
      resendIn: (seconds) => `Reenviar en ${seconds} s`,
      resendReady: "Ya puedes reenviar el código.",
      another: "Usar otro correo",
      invalid: "Ese código no funcionó. Revísalo o pide uno nuevo.",
      expired: "El código caducó. Pide uno nuevo.",
    },
    sent: "Si este correo se puede usar, hemos enviado un código.",
    stepUpSent: (email) => `Hemos enviado un código de verificación a ${email}.`,
    submit: "Continuar",
    busy: "Espera…",
    orders: {
      heading: "Mis pedidos",
      listLabel: "Lista de pedidos",
      signedInAs: (email) => `Sesión iniciada como ${email}`,
      empty: "Todavía no tienes pedidos en esta cuenta.",
      emptyCta: "Ver los prints",
      emptyFavoritesBefore: "Revisa tus productos guardados en ",
      emptyFavoritesLink: "favoritos",
      emptyFavoritesAfter: ".",
      total: "Total",
      items: (count) => (count === 1 ? "1 print" : `${count} prints`),
      loadMore: "Ver más pedidos",
      loadError: "No se pudieron cargar más pedidos.",
      support: "Habla con nosotros",
      countLine: (count) => (count === "1" ? "1 pedido realizado" : `${count} pedidos realizados`),
      placedOn: "Pedido realizado",
      shipTo: "Enviar a",
      orderNumber: "N.º de pedido",
      viewDetails: "Ver detalles del pedido",
      viewDetailsFor: (code) => `Ver detalles del pedido ${code}`,
      moreItems: (count) => `+${count}`,
      quantityLabel: (count) => `Cant.: ${count}`,
    },
    customOrders: {
      heading: "Pedidos personalizados",
      listLabel: "Lista de pedidos personalizados",
      due: (date) => `Entrega prevista: ${date}`,
      awaitingApproval: "A la espera de tu aprobación",
      withLink:
        "Usa el enlace del correo de nuestro equipo o pídenos ayuda. La página pide la contraseña que te indique el equipo.",
      withoutLink: "Si no encuentras el enlace, escríbenos.",
      loadError: "No se pudieron cargar los pedidos personalizados.",
    },
    orderDetail: {
      back: "Tus pedidos",
      notFound: "No encontramos este pedido.",
      breadcrumbLabel: "Ruta de navegación",
      breadcrumbAccount: "Mi cuenta",
      breadcrumbOrders: "Mis pedidos",
      title: "Detalles del pedido",
      placedOn: (date) => `Pedido realizado el ${date}`,
      orderNumber: (code) => `Pedido n.º ${code}`,
      shipTo: "Enviar a",
      payment: "Forma de pago",
      paymentMethods: {
        card: "Tarjeta",
        mbway: "MB WAY",
        transfer: "Transferencia bancaria",
        other: "Otro",
      },
      paymentCard: (brand, last4) => `${brand} terminada en ${last4}`,
      summary: "Resumen del pedido",
      subtotal: "Subtotal de los productos",
      shipping: "Envío",
      tax: "Impuestos",
      total: "Total",
      itemsLabel: "Artículos del pedido",
      unitPrice: (amount) => `${amount} por unidad`,
      quantity: (count) => `Cantidad: ${count}`,
      viewProduct: "Ver el producto",
      actions: "Acciones del pedido",
      pdf: {
        title: "Detalles del pedido",
        item: "Artículo",
        quantity: "Cant.",
        unitPrice: "Precio unit.",
        lineTotal: "Total",
        button: "Descargar PDF del pedido",
        buttonFor: (number) => `Descargar PDF con los detalles del pedido ${number}`,
        preparing: "Preparando…",
        retry: "Intentar de nuevo",
        failed: "No se pudo generar el PDF. Inténtalo de nuevo.",
      },
    },
    nav: {
      label: "Cuenta",
      orders: "Pedidos",
      settings: "Ajustes",
      signOut: "Cerrar sesión",
      signingOut: "Cerrando sesión…",
    },
    signOutFailed: "No se pudo cerrar la sesión ahora. Inténtalo de nuevo.",
    header: { greeting: "Hola", greetingNamed: (first) => `Hola ${first}` },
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
        notFound: "Revisa el código del pedido o vuelve a tus pedidos.",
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
      lead: "Gestiona cómo entras y tus preferencias.",
      manage: "Gestionar",
      profile: {
        heading: "Perfil",
        firstName: "Nombre",
        lastName: "Apellidos",
        phone: "Teléfono móvil",
        phoneCountry: "Prefijo del país",
        save: "Guardar",
        saved: "Datos guardados.",
        nameTooLong: (max) => `El nombre puede tener como máximo ${max} caracteres.`,
        nameInvalid: "Usa solo letras, números y signos comunes.",
        phoneInvalid: "El teléfono no parece válido para este país.",
        failed: "No se pudo guardar. Inténtalo de nuevo.",
        conflict: "Tus datos se cambiaron en otro lugar. Recarga e inténtalo de nuevo.",
        reload: "Recargar",
      },
      danger: {
        heading: "Eliminar cuenta",
        body: "Elimina tu cuenta, los métodos de acceso y las sesiones abiertas. Los pedidos, pagos y facturas se conservan porque la ley obliga a ello. Antes de eliminar, te pedimos un código de confirmación.",
        action: "Eliminar mi cuenta",
      },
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
      },
      more: {
        heading: "Cuenta y seguridad",
        email: "Cambiar correo",
        sessions: "Sesiones activas",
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
      revoke: "Cerrar sesión",
      revokeFor: (label) => `Cerrar la sesión en ${label}`,
      revoked: "Sesión cerrada en ese dispositivo.",
      revokeOthers: "Cerrar sesión en los demás dispositivos",
      revokeOthersDone: "Cerraste la sesión en los demás dispositivos.",
      stepUpHint: "Por seguridad, te pediremos un código antes de cerrar todas las sesiones.",
      loadError: "No se pudieron cargar las sesiones.",
      listUnavailable:
        "Ahora no podemos mostrar la lista completa. Inténtalo de nuevo en un momento.",
      devicesHeading: "Dispositivos",
      deviceCount: (count) =>
        count === 1
          ? "1 dispositivo con sesión iniciada"
          : `${count} dispositivos con sesión iniciada`,
      lastSeenLabel: "Último uso",
      startedLabel: "Iniciada",
      countryLabel: "País",
      justNow: "justo ahora",
      onlyThisDeviceTitle: "Solo este dispositivo tiene la sesión iniciada",
      onlyThisDeviceBody: "Si inicias sesión en otro lugar, aparecerá aquí y podrás cerrarla.",
      revoking: "Cerrando...",
      back: "Volver a ajustes",
      activity: {
        heading: "Actividad de seguridad reciente",
        listLabel: "Lista de actividad de seguridad",
        empty: "Todavía no hay actividad de seguridad.",
        loadError: "No se pudo cargar la actividad.",
        unknown: "Actividad en la cuenta",
        today: "Hoy",
        yesterday: "Ayer",
        events: {
          passwordChanged: "Contraseña cambiada",
          passwordReset: "Contraseña restablecida",
          credentialAdded: "Método de acceso añadido",
          credentialRemoved: "Método de acceso eliminado",
          emailChanged: "Email cambiado",
          sessionsRevoked: "Sesiones cerradas",
          locked: "Acceso bloqueado temporalmente",
          googleLinked: "Cuenta de Google vinculada",
          dataExported: "Datos descargados",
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
      submit: "Eliminar cuenta",
      goodbyeHeading: "Cuenta eliminada",
      goodbyeBody: "Tu cuenta se ha eliminado. Gracias por haber estado con nosotros.",
      goodbyeSignIn: "Ir a iniciar sesión",
      goodbyeShop: "Ver los prints",
      back: "Volver a ajustes",
    },
  },
  productBlocks: {
    learnMoreLink: "Más información sobre nuestros productos",
    learnMoreDescription:
      "Información detallada sobre los materiales y la producción de nuestros prints.",
    close: "Cerrar",
    comparisonExpand: (title) => `Mostrar ${title}`,
    comparisonCollapse: (title) => `Ocultar ${title}`,
    comparisonFallbackTitle: "Comparación",
  },
  reviewsList: {
    heading: "Opiniones",
    anonymous: "Anónimo",
    starsLabel: (rating, max) => `${rating} de ${max} estrellas`,
    averageLabel: (average, count) => `${average} de 5, según ${count} opiniones`,
    countLabel: (count) => (count === "1" ? "1 opinión" : `${count} opiniones`),
    showMore: "Ver más opiniones",
    loadingMore: "Cargando…",
    loadMoreFailed: "No se pudieron cargar más opiniones. Inténtalo de nuevo.",
  },
  reviewForm: {
    pageTitle: "Valora tu compra",
    loading: "Cargando…",
    invalidTitle: "Este enlace ya no es válido",
    invalidLead:
      "El enlace puede haber caducado o haberse utilizado ya. Si necesitas ayuda, contáctanos.",
    heading: "¿Qué tal ha ido tu compra?",
    lead: "Tu opinión ayuda a otras personas a elegir. Lleva menos de un minuto.",
    productLabel: "Producto",
    ratingLegend: "Tu valoración",
    starsLabel: (rating, max) => `${rating} de ${max} estrellas`,
    bodyLabel: "Tu reseña",
    bodyHint: (max) => `Hasta ${max} caracteres.`,
    anonymousLabel: "Publicar como anónimo",
    anonymousHelp:
      "Si lo desactivas, mostramos solo tu nombre de pila. Nunca mostramos tu apellido ni tu correo.",
    anonymousOnly: "Tu reseña se publicará como anónima.",
    submit: "Enviar reseña",
    submitting: "Enviando…",
    ratingRequired: "Elige una valoración de 1 a 5 estrellas.",
    bodyRequired: "Escribe tu reseña.",
    failed: "No se ha podido enviar ahora. Inténtalo de nuevo en unos instantes.",
    rateLimited: "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
    thanksTitle: "Gracias por tu reseña",
    thanksLead:
      "La hemos recibido y está pendiente de aprobación. Una vez aprobada, aparecerá en la página del producto.",
    deleteLead: "¿Has cambiado de opinión? Puedes borrar tu reseña.",
    deleteButton: "Borrar mi reseña",
    deleteConfirm:
      "¿Borrarla de forma definitiva? No podrás enviar otra reseña para este artículo.",
    deleteConfirmYes: "Sí, borrar",
    deleteCancel: "Cancelar",
    deleting: "Borrando…",
    deleteFailed: "No se ha podido borrar ahora. Inténtalo de nuevo en unos instantes.",
    deletedTitle: "Reseña borrada",
    deletedLead: "Tu reseña ha sido borrada.",
    alreadyTitle: "Ya hemos recibido tu reseña",
    alreadyLead: "Este enlace solo se puede usar una vez. ¡Gracias!",
    home: "Volver a la tienda",
  },
};

export const shopTexts: Record<Language, ShopTexts> = { pt, en, es };
