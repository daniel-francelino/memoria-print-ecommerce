import {
  GELATO_ORDER_CANCEL_PATH,
  GELATO_ORDER_SEARCH_PATH,
  GELATO_QUOTE_PATH,
} from "@/lib/shared/pod/gelato/endpoints";

export const GelatoUnconfirmed = {
  SearchReferenceFilter: false,
  QuoteRequiresFullRecipient: false,
  QuoteContract: false,
  CancelContract: false,
  DuplicateReferenceResponse: false,
} as const;

export const GelatoUnconfirmedEndpoint = {
  Quote: GELATO_QUOTE_PATH,
  Search: GELATO_ORDER_SEARCH_PATH,
  Cancel: GELATO_ORDER_CANCEL_PATH,
} as const;

export const GELATO_SEARCH_REFERENCE_FIELD = "orderReferenceIds";
export const GELATO_SEARCH_INCONCLUSIVE_REASON = "search_filter_unconfirmed";
export const GELATO_SEARCH_EMPTY_REASON = "search_returned_unrelated_orders";
export const GELATO_QUOTE_CONTRACT_REASON = "quote_contract_unconfirmed";
export const GELATO_QUOTE_COUNTRY_LEVEL_REASON = "quote_country_level_recipient";
export const GELATO_CREATE_AMBIGUOUS_STATUSES: ReadonlySet<number> = new Set([409, 422]);
export const GELATO_CREATE_AMBIGUOUS_REASON = "create_rejected_ambiguous";
