import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** Row, insert and update shapes of a table, and the names of the database functions. */
export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
export type RpcName = keyof Database["public"]["Functions"];
export type { Json } from "./database.types";

/**
 * For the few places that pick one of two tables of the same shape at run time: the typed client
 * cannot follow a union of tables, so these calls go through the client without table types.
 */
export const withoutTableTypes = (client: SupabaseClient<Database>): SupabaseClient => client;
