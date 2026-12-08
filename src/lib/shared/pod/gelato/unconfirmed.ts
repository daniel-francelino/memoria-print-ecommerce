import {
  GELATO_ORDER_CANCEL_PATH,
  GELATO_STORE_CREATE_FROM_TEMPLATE_PATH,
  GELATO_STORE_PRODUCTS_PATH,
  GELATO_ORDER_SEARCH_PATH,
  GELATO_QUOTE_PATH,
} from "@/lib/shared/pod/gelato/endpoints";

export const GelatoUnconfirmed = {
  SearchReferenceFilter: false,
  QuoteRequiresFullRecipient: false,
  QuoteContract: false,
  CancelContract: false,
  DuplicateReferenceResponse: false,
  StoreListTagFilter: false,
  StoreEcommerceHostSharesApiKey: false,
  StoreEmptyDescriptionAccepted: false,
  StoreUpdateKeepsVariants: false,
  StoreListQueryStringPaging: false,
} as const;

export const GelatoUnconfirmedEndpoint = {
  Quote: GELATO_QUOTE_PATH,
  Search: GELATO_ORDER_SEARCH_PATH,
  Cancel: GELATO_ORDER_CANCEL_PATH,
  StoreList: GELATO_STORE_PRODUCTS_PATH,
  StoreCreateFromTemplate: GELATO_STORE_CREATE_FROM_TEMPLATE_PATH,
} as const;

export const GELATO_SEARCH_REFERENCE_FIELD = "orderReferenceIds";
export const GELATO_SEARCH_INCONCLUSIVE_REASON = "search_filter_unconfirmed";
export const GELATO_SEARCH_EMPTY_REASON = "search_returned_unrelated_orders";
export const GELATO_QUOTE_CONTRACT_REASON = "quote_contract_unconfirmed";
export const GELATO_QUOTE_COUNTRY_LEVEL_REASON = "quote_country_level_recipient";
export const GELATO_CREATE_AMBIGUOUS_STATUSES: ReadonlySet<number> = new Set([409, 422]);
export const GELATO_CREATE_AMBIGUOUS_REASON = "create_rejected_ambiguous";

export const GELATO_STORE_LIST_INCONCLUSIVE_REASON = "store_list_tag_unconfirmed";
export const GELATO_STORE_LIST_UNPARSABLE_REASON = "store_list_item_unparsable";
export const GELATO_STORE_LIST_TRUNCATED_REASON = "store_list_truncated";
export const GELATO_STORE_UNEXPECTED_CREATE_REASON = "create_response_unreadable";
export const GELATO_DELETE_NOT_APPLIED_REASON = "delete_not_applied";
