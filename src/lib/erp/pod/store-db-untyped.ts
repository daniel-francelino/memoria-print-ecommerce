import type { Caller } from "@/lib/shared/auth/server-guards";

type DbError = { message: string } | null;
type QueryResult = { data: unknown; error: DbError };

export interface UntypedQuery extends PromiseLike<QueryResult> {
  select(columns: string): UntypedQuery;
  eq(column: string, value: unknown): UntypedQuery;
  in(column: string, values: readonly unknown[]): UntypedQuery;
  order(column: string, options?: { ascending?: boolean }): UntypedQuery;
  limit(count: number): UntypedQuery;
  maybeSingle(): UntypedQuery;
}

interface UntypedClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<QueryResult>;
  from(table: string): UntypedQuery;
}

export const StoreRpcName = {
  BeginCreate: "pod_store_begin_create",
  RecordCreate: "pod_store_record_create",
  MarkCreateFailed: "pod_store_mark_create_failed",
  LinkVariants: "pod_store_link_variants",
  BeginAction: "pod_store_begin_action",
  RecordRemote: "pod_store_record_remote",
  RecordMissing: "pod_store_record_missing",
  FinishAction: "pod_store_finish_action",
  RecordUpdate: "pod_store_record_update",
  AckImage: "pod_store_ack_image",
  FinishDelete: "pod_store_finish_delete",
} as const;
export type StoreRpcName = (typeof StoreRpcName)[keyof typeof StoreRpcName];

export const StoreTable = {
  Products: "pod_store_products",
  Variants: "pod_store_variants",
  Events: "pod_store_events",
} as const;
export type StoreTable = (typeof StoreTable)[keyof typeof StoreTable];

const client = (supabase: Caller["supabase"]): UntypedClient => {
  // eslint-disable-next-line no-restricted-syntax
  return supabase as unknown as UntypedClient;
};

export const storeRpc = (
  supabase: Caller["supabase"],
  name: StoreRpcName,
  args: Record<string, unknown>,
): PromiseLike<QueryResult> => client(supabase).rpc(name, args);

export const storeTable = (supabase: Caller["supabase"], table: StoreTable): UntypedQuery =>
  client(supabase).from(table);
