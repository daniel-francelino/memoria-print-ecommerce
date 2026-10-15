import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type TablesInsert<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
export type RpcName = keyof Database["public"]["Functions"];
export type { Json } from "./database.types";

export const withoutTableTypes = (client: SupabaseClient<Database>): SupabaseClient => client;
