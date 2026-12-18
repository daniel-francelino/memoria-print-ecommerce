export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      actions: {
        Row: {
          admin_only: boolean;
          description: string;
          key: string;
          module: string;
          requires: string[];
        };
        ComputedFields: never;
        Insert: {
          admin_only?: boolean;
          description: string;
          key: string;
          module: string;
          requires?: string[];
        };
        Update: {
          admin_only?: boolean;
          description?: string;
          key?: string;
          module?: string;
          requires?: string[];
        };
        Relationships: [];
      };
      calendar_entries: {
        Row: {
          assignee_id: string | null;
          created_at: string;
          created_by: string;
          description: string | null;
          end_time: string | null;
          ends_on: string | null;
          id: string;
          remind_days: number | null;
          start_time: string | null;
          starts_on: string;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          assignee_id?: string | null;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          end_time?: string | null;
          ends_on?: string | null;
          id?: string;
          remind_days?: number | null;
          start_time?: string | null;
          starts_on: string;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          visibility?: string;
        };
        Update: {
          assignee_id?: string | null;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          end_time?: string | null;
          ends_on?: string | null;
          id?: string;
          remind_days?: number | null;
          start_time?: string | null;
          starts_on?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_entries_assignee_id_fkey";
            columns: ["assignee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      collection_covers: {
        Row: {
          alt_text: string | null;
          collection_id: string;
          created_at: string;
          created_by: string | null;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          alt_text?: string | null;
          collection_id: string;
          created_at?: string;
          created_by?: string | null;
          version_id: string;
        };
        Update: {
          alt_text?: string | null;
          collection_id?: string;
          created_at?: string;
          created_by?: string | null;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "collection_covers_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: true;
            referencedRelation: "collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collection_covers_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      collections: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          launch_date: string | null;
          name: string;
          slug: string;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          launch_date?: string | null;
          name: string;
          slug?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          launch_date?: string | null;
          name?: string;
          slug?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cost_closures: {
        Row: {
          closed_at: string;
          closed_by: string | null;
          order_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string;
          closed_by?: string | null;
          order_item_id: string;
        };
        Update: {
          closed_at?: string;
          closed_by?: string | null;
          order_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cost_closures_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "cost_closures_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "cost_closures_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      cost_revisions: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: number;
          new_cost: number | null;
          new_quality: string;
          old_cost: number | null;
          old_quality: string | null;
          reason: string;
          sale_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: never;
          new_cost?: number | null;
          new_quality: string;
          old_cost?: number | null;
          old_quality?: string | null;
          reason: string;
          sale_item_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: never;
          new_cost?: number | null;
          new_quality?: string;
          old_cost?: number | null;
          old_quality?: string | null;
          reason?: string;
          sale_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cost_revisions_sale_item_id_fkey";
            columns: ["sale_item_id"];
            isOneToOne: false;
            referencedRelation: "sale_items";
            referencedColumns: ["id"];
          },
        ];
      };
      currencies: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          exponent: number;
          name: string;
          rounding: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          exponent?: number;
          name: string;
          rounding?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          exponent?: number;
          name?: string;
          rounding?: string;
        };
        Relationships: [];
      };
      customer_account_erasures: {
        Row: {
          email_hmac: string;
          erased_at: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          email_hmac: string;
          erased_at?: string;
          id?: string;
        };
        Update: {
          email_hmac?: string;
          erased_at?: string;
          id?: string;
        };
        Relationships: [];
      };
      customer_accounts: {
        Row: {
          created_at: string;
          currency: string | null;
          display_name: string | null;
          email_norm: string;
          first_name: string | null;
          id: string;
          last_login_at: string | null;
          last_name: string | null;
          locale: string | null;
          phone_country: string | null;
          phone_e164: string | null;
          status: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          currency?: string | null;
          display_name?: string | null;
          email_norm: string;
          first_name?: string | null;
          id?: string;
          last_login_at?: string | null;
          last_name?: string | null;
          locale?: string | null;
          phone_country?: string | null;
          phone_e164?: string | null;
          status?: string;
          version?: number;
        };
        Update: {
          created_at?: string;
          currency?: string | null;
          display_name?: string | null;
          email_norm?: string;
          first_name?: string | null;
          id?: string;
          last_login_at?: string | null;
          last_name?: string | null;
          locale?: string | null;
          phone_country?: string | null;
          phone_e164?: string | null;
          status?: string;
          version?: number;
        };
        Relationships: [];
      };
      customer_addresses: {
        Row: {
          account_id: string;
          city: string;
          country: string;
          created_at: string;
          id: string;
          is_default: boolean;
          label: string | null;
          line1: string;
          line2: string | null;
          postal_code: string;
          region: string | null;
          updated_at: string;
          version: number;
          customer_address_json: Json | null;
        };
        ComputedFields: "customer_address_json";
        Insert: {
          account_id: string;
          city: string;
          country: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          label?: string | null;
          line1: string;
          line2?: string | null;
          postal_code: string;
          region?: string | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          account_id?: string;
          city?: string;
          country?: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          label?: string | null;
          line1?: string;
          line2?: string | null;
          postal_code?: string;
          region?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "customer_addresses_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_audit: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          customer_id: string;
          id: number;
          note: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          customer_id: string;
          id?: never;
          note?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          customer_id?: string;
          id?: never;
          note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customer_audit_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_credentials: {
        Row: {
          account_id: string;
          created_at: string;
          failed_count: number;
          id: string;
          identifier: string | null;
          kind: string;
          last_failed_at: string | null;
          last_used_at: string | null;
          lock_streak: number;
          locked_until: string | null;
          secret_hash: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          created_at?: string;
          failed_count?: number;
          id?: string;
          identifier?: string | null;
          kind: string;
          last_failed_at?: string | null;
          last_used_at?: string | null;
          lock_streak?: number;
          locked_until?: string | null;
          secret_hash?: string | null;
        };
        Update: {
          account_id?: string;
          created_at?: string;
          failed_count?: number;
          id?: string;
          identifier?: string | null;
          kind?: string;
          last_failed_at?: string | null;
          last_used_at?: string | null;
          lock_streak?: number;
          locked_until?: string | null;
          secret_hash?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customer_credentials_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_favorites: {
        Row: {
          account_id: string;
          created_at: string;
          product_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          created_at?: string;
          product_id: string;
        };
        Update: {
          account_id?: string;
          created_at?: string;
          product_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_favorites_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_favorites_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_login_codes: {
        Row: {
          attempts: number;
          code_hash: string;
          created_at: string;
          email_norm: string;
          expires_at: string;
          flow_id: string | null;
          id: string;
          new_email_norm: string | null;
          purpose: string;
          requester_ip_hash: string | null;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code_hash: string;
          created_at?: string;
          email_norm: string;
          expires_at: string;
          flow_id?: string | null;
          id?: string;
          new_email_norm?: string | null;
          purpose: string;
          requester_ip_hash?: string | null;
          used_at?: string | null;
        };
        Update: {
          attempts?: number;
          code_hash?: string;
          created_at?: string;
          email_norm?: string;
          expires_at?: string;
          flow_id?: string | null;
          id?: string;
          new_email_norm?: string | null;
          purpose?: string;
          requester_ip_hash?: string | null;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customer_login_codes_flow_id_fkey";
            columns: ["flow_id"];
            isOneToOne: false;
            referencedRelation: "customer_oauth_flows";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_login_fail_log: {
        Row: {
          created_at: string;
          email_norm: string;
          id: number;
          ip_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_norm: string;
          id?: never;
          ip_hash: string;
        };
        Update: {
          created_at?: string;
          email_norm?: string;
          id?: never;
          ip_hash?: string;
        };
        Relationships: [];
      };
      customer_oauth_flows: {
        Row: {
          account_id: string | null;
          created_at: string;
          expires_at: string;
          google_email_norm: string | null;
          google_sub: string | null;
          id: string;
          intent: string;
          state_hash: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          created_at?: string;
          expires_at: string;
          google_email_norm?: string | null;
          google_sub?: string | null;
          id?: string;
          intent: string;
          state_hash: string;
          used_at?: string | null;
        };
        Update: {
          account_id?: string | null;
          created_at?: string;
          expires_at?: string;
          google_email_norm?: string | null;
          google_sub?: string | null;
          id?: string;
          intent?: string;
          state_hash?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customer_oauth_flows_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_security_events: {
        Row: {
          account_id: string;
          created_at: string;
          id: string;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          created_at?: string;
          id?: string;
          kind: string;
        };
        Update: {
          account_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_security_events_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_sessions: {
        Row: {
          account_id: string;
          country: string | null;
          created_at: string;
          expires_at: string;
          id: string;
          idle_expires_at: string;
          last_seen_at: string;
          method: string;
          prev_token_hash: string | null;
          prev_token_until: string | null;
          public_id: string;
          revoked_at: string | null;
          step_up_at: string | null;
          token_hash: string;
          ua_label: string | null;
          via_reset: boolean;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          country?: string | null;
          created_at?: string;
          expires_at: string;
          id?: string;
          idle_expires_at: string;
          last_seen_at?: string;
          method: string;
          prev_token_hash?: string | null;
          prev_token_until?: string | null;
          public_id?: string;
          revoked_at?: string | null;
          step_up_at?: string | null;
          token_hash: string;
          ua_label?: string | null;
          via_reset?: boolean;
        };
        Update: {
          account_id?: string;
          country?: string | null;
          created_at?: string;
          expires_at?: string;
          id?: string;
          idle_expires_at?: string;
          last_seen_at?: string;
          method?: string;
          prev_token_hash?: string | null;
          prev_token_until?: string | null;
          public_id?: string;
          revoked_at?: string | null;
          step_up_at?: string | null;
          token_hash?: string;
          ua_label?: string | null;
          via_reset?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "customer_sessions_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_sources: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
          status?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          status?: string;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          address_line1: string | null;
          address_line2: string | null;
          address_recipient: string | null;
          birth_date: string | null;
          city: string | null;
          country: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          email_norm: string | null;
          id: string;
          instagram: string | null;
          name: string;
          notes: string | null;
          phone: string | null;
          phone_country: string | null;
          phone_norm: string | null;
          postal_code: string | null;
          source_id: string | null;
          source_ref: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          address_line1?: string | null;
          address_line2?: string | null;
          address_recipient?: string | null;
          birth_date?: string | null;
          city?: string | null;
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          email_norm?: never;
          id?: string;
          instagram?: string | null;
          name: string;
          notes?: string | null;
          phone?: string | null;
          phone_country?: string | null;
          phone_norm?: never;
          postal_code?: string | null;
          source_id?: string | null;
          source_ref?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          address_line1?: string | null;
          address_line2?: string | null;
          address_recipient?: string | null;
          birth_date?: string | null;
          city?: string | null;
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          email_norm?: never;
          id?: string;
          instagram?: string | null;
          name?: string;
          notes?: string | null;
          phone?: string | null;
          phone_country?: string | null;
          phone_norm?: never;
          postal_code?: string | null;
          source_id?: string | null;
          source_ref?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customers_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "customer_sources";
            referencedColumns: ["id"];
          },
        ];
      };
      dispute_evidence_packs: {
        Row: {
          amount_cents: number;
          built_by: string;
          created_at: string;
          currency: string;
          dispute_id: string;
          id: string;
          order_id: string;
          payment_id: string;
          revision: number;
          snapshot: NonNullable<Json>;
          snapshot_hash: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          built_by: string;
          created_at?: string;
          currency: string;
          dispute_id: string;
          id?: string;
          order_id: string;
          payment_id: string;
          revision: number;
          snapshot: NonNullable<Json>;
          snapshot_hash: string;
        };
        Update: {
          amount_cents?: number;
          built_by?: string;
          created_at?: string;
          currency?: string;
          dispute_id?: string;
          id?: string;
          order_id?: string;
          payment_id?: string;
          revision?: number;
          snapshot?: NonNullable<Json>;
          snapshot_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dispute_evidence_packs_built_by_fkey";
            columns: ["built_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_dispute_id_fkey";
            columns: ["dispute_id"];
            isOneToOne: false;
            referencedRelation: "payment_disputes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "dispute_evidence_packs_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
        ];
      };
      dispute_evidence_reviews: {
        Row: {
          action: string;
          actor_id: string;
          created_at: string;
          dispute_id: string;
          id: string;
          note: string | null;
          pack_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id: string;
          created_at?: string;
          dispute_id: string;
          id?: string;
          note?: string | null;
          pack_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string;
          created_at?: string;
          dispute_id?: string;
          id?: string;
          note?: string | null;
          pack_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dispute_evidence_reviews_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dispute_evidence_reviews_dispute_id_fkey";
            columns: ["dispute_id"];
            isOneToOne: false;
            referencedRelation: "payment_disputes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dispute_evidence_reviews_pack_id_fkey";
            columns: ["pack_id"];
            isOneToOne: false;
            referencedRelation: "dispute_evidence_packs";
            referencedColumns: ["id"];
          },
        ];
      };
      email_events: {
        Row: {
          event_type: string;
          id: string;
          occurred_at: string | null;
          processed_at: string | null;
          provider: string;
          provider_event_id: string;
          received_at: string;
          recipient_domain: string;
          recipient_hash: string;
        };
        ComputedFields: never;
        Insert: {
          event_type: string;
          id?: string;
          occurred_at?: string | null;
          processed_at?: string | null;
          provider: string;
          provider_event_id: string;
          received_at?: string;
          recipient_domain: string;
          recipient_hash: string;
        };
        Update: {
          event_type?: string;
          id?: string;
          occurred_at?: string | null;
          processed_at?: string | null;
          provider?: string;
          provider_event_id?: string;
          received_at?: string;
          recipient_domain?: string;
          recipient_hash?: string;
        };
        Relationships: [];
      };
      email_suppressions: {
        Row: {
          created_at: string;
          reason: string;
          recipient_hash: string;
          source_event: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          reason: string;
          recipient_hash: string;
          source_event?: string | null;
        };
        Update: {
          created_at?: string;
          reason?: string;
          recipient_hash?: string;
          source_event?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "email_suppressions_source_event_fkey";
            columns: ["source_event"];
            isOneToOne: false;
            referencedRelation: "email_events";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_allocations: {
        Row: {
          amount_cents: number;
          component: string | null;
          expense_id: string;
          fair_id: string | null;
          id: string;
          nature: string;
          order_id: string | null;
          order_item_id: string | null;
          sale_id: string | null;
          target_label: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          component?: string | null;
          expense_id: string;
          fair_id?: string | null;
          id?: string;
          nature: string;
          order_id?: string | null;
          order_item_id?: string | null;
          sale_id?: string | null;
          target_label?: string | null;
        };
        Update: {
          amount_cents?: number;
          component?: string | null;
          expense_id?: string;
          fair_id?: string | null;
          id?: string;
          nature?: string;
          order_id?: string | null;
          order_item_id?: string | null;
          sale_id?: string | null;
          target_label?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expense_allocations_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expense_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_allocations_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_allocations_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_allocations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "expense_allocations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "expense_allocations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_allocations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "expense_allocations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "expense_allocations_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "expense_allocations_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "expense_allocations_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_allocations_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_margin";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "expense_allocations_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_totals";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "expense_allocations_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_categories: {
        Row: {
          active: boolean;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          id?: string;
          name: string;
        };
        Update: {
          active?: boolean;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      expense_installments: {
        Row: {
          amount_cents: number;
          due_on: string;
          expense_id: string;
          id: string;
          number: number;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          due_on: string;
          expense_id: string;
          id?: string;
          number: number;
        };
        Update: {
          amount_cents?: number;
          due_on?: string;
          expense_id?: string;
          id?: string;
          number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "expense_installments_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expense_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_installments_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_payments: {
        Row: {
          amount_cents: number;
          created_at: string;
          created_by: string | null;
          expense_id: string;
          id: string;
          idempotency_key: string | null;
          installment_id: string | null;
          kind: string;
          method: string;
          paid_on: string;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          created_by?: string | null;
          expense_id: string;
          id?: string;
          idempotency_key?: string | null;
          installment_id?: string | null;
          kind: string;
          method: string;
          paid_on: string;
          reason?: string | null;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          created_by?: string | null;
          expense_id?: string;
          id?: string;
          idempotency_key?: string | null;
          installment_id?: string | null;
          kind?: string;
          method?: string;
          paid_on?: string;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expense_payments_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expense_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_payments_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_payments_installment_id_fkey";
            columns: ["installment_id"];
            isOneToOne: false;
            referencedRelation: "expense_installment_status";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_payments_installment_id_fkey";
            columns: ["installment_id"];
            isOneToOne: false;
            referencedRelation: "expense_installments";
            referencedColumns: ["id"];
          },
        ];
      };
      expenses: {
        Row: {
          amount_cents: number;
          category_id: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          due_on: string | null;
          id: string;
          nature: string;
          occurred_on: string;
          purchase_id: string | null;
          reference: string | null;
          status: string;
          supplier: string | null;
          supplier_id: string | null;
          updated_at: string;
          updated_by: string | null;
          void_reason: string | null;
          voided_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          category_id?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description: string;
          due_on?: string | null;
          id?: string;
          nature: string;
          occurred_on: string;
          purchase_id?: string | null;
          reference?: string | null;
          status?: string;
          supplier?: string | null;
          supplier_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
        };
        Update: {
          amount_cents?: number;
          category_id?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          due_on?: string | null;
          id?: string;
          nature?: string;
          occurred_on?: string;
          purchase_id?: string | null;
          reference?: string | null;
          status?: string;
          supplier?: string | null;
          supplier_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          void_reason?: string | null;
          voided_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "expense_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchase_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchases";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      fair_budget_items: {
        Row: {
          amount_cents: number | null;
          category: string;
          description: string | null;
          fair_id: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents?: number | null;
          category: string;
          description?: string | null;
          fair_id: string;
          id?: string;
        };
        Update: {
          amount_cents?: number | null;
          category?: string;
          description?: string | null;
          fair_id?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fair_budget_items_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
        ];
      };
      fair_events: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          detail: string | null;
          fair_id: string;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          detail?: string | null;
          fair_id: string;
          id?: never;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          detail?: string | null;
          fair_id?: string;
          id?: never;
        };
        Relationships: [
          {
            foreignKeyName: "fair_events_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
        ];
      };
      fair_packing_items: {
        Row: {
          fair_id: string;
          id: string;
          planned_quantity: number;
          stock_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          fair_id: string;
          id?: string;
          planned_quantity: number;
          stock_item_id: string;
        };
        Update: {
          fair_id?: string;
          id?: string;
          planned_quantity?: number;
          stock_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fair_packing_items_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_packing_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "fair_packing_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_packing_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
        ];
      };
      fair_series: {
        Row: {
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          name: string;
        };
        Update: {
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      fair_stock_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          id: string;
          idempotency_key: string | null;
          kind: string;
          movement_id: string | null;
          note: string | null;
          packing_item_id: string;
          quantity: number;
          sale_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          kind: string;
          movement_id?: string | null;
          note?: string | null;
          packing_item_id: string;
          quantity: number;
          sale_id?: string | null;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          kind?: string;
          movement_id?: string | null;
          note?: string | null;
          packing_item_id?: string;
          quantity?: number;
          sale_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fair_stock_events_movement_id_fkey";
            columns: ["movement_id"];
            isOneToOne: false;
            referencedRelation: "stock_movements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_stock_events_packing_item_id_fkey";
            columns: ["packing_item_id"];
            isOneToOne: false;
            referencedRelation: "fair_packing_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_stock_events_packing_item_id_fkey";
            columns: ["packing_item_id"];
            isOneToOne: false;
            referencedRelation: "fair_packing_status";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_stock_events_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_margin";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "fair_stock_events_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_totals";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "fair_stock_events_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      fair_tasks: {
        Row: {
          assignee_id: string | null;
          created_at: string;
          done_at: string | null;
          due_date: string | null;
          fair_id: string;
          id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          assignee_id?: string | null;
          created_at?: string;
          done_at?: string | null;
          due_date?: string | null;
          fair_id: string;
          id?: string;
          title: string;
        };
        Update: {
          assignee_id?: string | null;
          created_at?: string;
          done_at?: string | null;
          due_date?: string | null;
          fair_id?: string;
          id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fair_tasks_assignee_id_fkey";
            columns: ["assignee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_tasks_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
        ];
      };
      fairs: {
        Row: {
          access_notes: string | null;
          address: string | null;
          application_due: string | null;
          archived: boolean;
          balance_closed_at: string | null;
          cancel_reason: string | null;
          contact: string | null;
          created_at: string;
          created_by: string | null;
          edition: string | null;
          ends_on: string | null;
          final_notes: string | null;
          id: string;
          kind: string;
          name: string;
          notes: string | null;
          organizer: string | null;
          power: string | null;
          responsible_id: string | null;
          rules: string | null;
          series_id: string | null;
          setup_on: string | null;
          signup_url: string | null;
          stand_size: string | null;
          starts_on: string | null;
          status: string;
          teardown_on: string | null;
          updated_at: string;
          updated_by: string | null;
          venue_name: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          access_notes?: string | null;
          address?: string | null;
          application_due?: string | null;
          archived?: boolean;
          balance_closed_at?: string | null;
          cancel_reason?: string | null;
          contact?: string | null;
          created_at?: string;
          created_by?: string | null;
          edition?: string | null;
          ends_on?: string | null;
          final_notes?: string | null;
          id?: string;
          kind?: string;
          name: string;
          notes?: string | null;
          organizer?: string | null;
          power?: string | null;
          responsible_id?: string | null;
          rules?: string | null;
          series_id?: string | null;
          setup_on?: string | null;
          signup_url?: string | null;
          stand_size?: string | null;
          starts_on?: string | null;
          status?: string;
          teardown_on?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          venue_name?: string | null;
          version?: number;
        };
        Update: {
          access_notes?: string | null;
          address?: string | null;
          application_due?: string | null;
          archived?: boolean;
          balance_closed_at?: string | null;
          cancel_reason?: string | null;
          contact?: string | null;
          created_at?: string;
          created_by?: string | null;
          edition?: string | null;
          ends_on?: string | null;
          final_notes?: string | null;
          id?: string;
          kind?: string;
          name?: string;
          notes?: string | null;
          organizer?: string | null;
          power?: string | null;
          responsible_id?: string | null;
          rules?: string | null;
          series_id?: string | null;
          setup_on?: string | null;
          signup_url?: string | null;
          stand_size?: string | null;
          starts_on?: string | null;
          status?: string;
          teardown_on?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          venue_name?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "fairs_responsible_id_fkey";
            columns: ["responsible_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fairs_series_id_fkey";
            columns: ["series_id"];
            isOneToOne: false;
            referencedRelation: "fair_series";
            referencedColumns: ["id"];
          },
        ];
      };
      fx_reference_rates: {
        Row: {
          as_of: string;
          base: string;
          created_at: string;
          entered_by: string | null;
          id: number;
          quote: string;
          rate_micro: number;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          as_of: string;
          base: string;
          created_at?: string;
          entered_by?: string | null;
          id?: never;
          quote: string;
          rate_micro: number;
          source: string;
        };
        Update: {
          as_of?: string;
          base?: string;
          created_at?: string;
          entered_by?: string | null;
          id?: never;
          quote?: string;
          rate_micro?: number;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fx_reference_rates_base_fkey";
            columns: ["base"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "fx_reference_rates_quote_fkey";
            columns: ["quote"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      jobs: {
        Row: {
          attempts: number;
          claim_token: string | null;
          completed_at: string | null;
          created_at: string;
          dedupe_key: string;
          id: string;
          kind: string;
          last_error: string | null;
          locked_by: string | null;
          locked_until: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          payload_redacted_at: string | null;
          run_at: string;
          state: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          claim_token?: string | null;
          completed_at?: string | null;
          created_at?: string;
          dedupe_key: string;
          id?: string;
          kind: string;
          last_error?: string | null;
          locked_by?: string | null;
          locked_until?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          payload_redacted_at?: string | null;
          run_at?: string;
          state?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          claim_token?: string | null;
          completed_at?: string | null;
          created_at?: string;
          dedupe_key?: string;
          id?: string;
          kind?: string;
          last_error?: string | null;
          locked_by?: string | null;
          locked_until?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          payload_redacted_at?: string | null;
          run_at?: string;
          state?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      legal_document_versions: {
        Row: {
          content_hash: string;
          id: string;
          kind: string;
          locale: string;
          made_to_order_summary: string | null;
          published_at: string;
          published_by: string | null;
          source_ref: string | null;
          version_label: string;
          withdrawal_summary: string | null;
        };
        ComputedFields: never;
        Insert: {
          content_hash: string;
          id?: string;
          kind: string;
          locale: string;
          made_to_order_summary?: string | null;
          published_at?: string;
          published_by?: string | null;
          source_ref?: string | null;
          version_label: string;
          withdrawal_summary?: string | null;
        };
        Update: {
          content_hash?: string;
          id?: string;
          kind?: string;
          locale?: string;
          made_to_order_summary?: string | null;
          published_at?: string;
          published_by?: string | null;
          source_ref?: string | null;
          version_label?: string;
          withdrawal_summary?: string | null;
        };
        Relationships: [];
      };
      market_criteria: {
        Row: {
          code: string;
          evidence: string | null;
          market_id: string;
          status: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          evidence?: string | null;
          market_id: string;
          status?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          code?: string;
          evidence?: string | null;
          market_id?: string;
          status?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "market_criteria_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
        ];
      };
      market_payment_methods: {
        Row: {
          created_at: string;
          created_by: string | null;
          enabled: boolean;
          market_id: string;
          method: string;
          position: number;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          enabled?: boolean;
          market_id: string;
          method: string;
          position?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          enabled?: boolean;
          market_id?: string;
          method?: string;
          position?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "market_payment_methods_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "market_payment_methods_method_fkey";
            columns: ["method"];
            isOneToOne: false;
            referencedRelation: "payment_method_catalog";
            referencedColumns: ["code"];
          },
        ];
      };
      market_settings: {
        Row: {
          fx_buffer_bps: number | null;
          multi_currency_ready: boolean;
          quote_max_age_active: boolean;
          quote_max_age_days: number;
          singleton: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          fx_buffer_bps?: number | null;
          multi_currency_ready?: boolean;
          quote_max_age_active?: boolean;
          quote_max_age_days?: number;
          singleton?: boolean;
          updated_at?: string;
        };
        Update: {
          fx_buffer_bps?: number | null;
          multi_currency_ready?: boolean;
          quote_max_age_active?: boolean;
          quote_max_age_days?: number;
          singleton?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      market_shipping_rates: {
        Row: {
          active: boolean;
          amount_cents: number | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          id: string;
          market_id: string;
          method: string;
          mode: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
          zone: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          amount_cents?: number | null;
          created_at?: string;
          created_by?: string | null;
          currency: string;
          id?: string;
          market_id: string;
          method?: string;
          mode?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          zone?: string;
        };
        Update: {
          active?: boolean;
          amount_cents?: number | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          id?: string;
          market_id?: string;
          method?: string;
          mode?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          zone?: string;
        };
        Relationships: [
          {
            foreignKeyName: "market_shipping_rates_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "market_shipping_rates_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
        ];
      };
      market_state_log: {
        Row: {
          actor_id: string | null;
          actor_kind: string;
          created_at: string;
          criteria_snapshot: NonNullable<Json>;
          from_state: string | null;
          id: number;
          market_id: string;
          reason: string;
          to_state: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          actor_kind?: string;
          created_at?: string;
          criteria_snapshot?: NonNullable<Json>;
          from_state?: string | null;
          id?: never;
          market_id: string;
          reason: string;
          to_state: string;
        };
        Update: {
          actor_id?: string | null;
          actor_kind?: string;
          created_at?: string;
          criteria_snapshot?: NonNullable<Json>;
          from_state?: string | null;
          id?: never;
          market_id?: string;
          reason?: string;
          to_state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "market_state_log_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
        ];
      };
      market_tax_rules: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          created_by: string | null;
          duty_mode: string;
          id: string;
          kind: string;
          market_id: string;
          notes: string;
          rate_bps: number | null;
          tax_mode: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          created_by?: string | null;
          duty_mode?: string;
          id?: string;
          kind: string;
          market_id: string;
          notes: string;
          rate_bps?: number | null;
          tax_mode?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          duty_mode?: string;
          id?: string;
          kind?: string;
          market_id?: string;
          notes?: string;
          rate_bps?: number | null;
          tax_mode?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "market_tax_rules_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
        ];
      };
      market_variant_price_log: {
        Row: {
          actor_id: string | null;
          created_at: string;
          currency: string;
          economics: Json | null;
          event: string;
          id: number;
          market_id: string;
          previous_price_cents: number | null;
          price_cents: number;
          price_id: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          currency: string;
          economics?: Json | null;
          event: string;
          id?: never;
          market_id: string;
          previous_price_cents?: number | null;
          price_cents: number;
          price_id: string;
          variant_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          currency?: string;
          economics?: Json | null;
          event?: string;
          id?: never;
          market_id?: string;
          previous_price_cents?: number | null;
          price_cents?: number;
          price_id?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "market_variant_price_log_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "market_variant_price_log_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "market_variant_price_log_price_id_fkey";
            columns: ["price_id"];
            isOneToOne: false;
            referencedRelation: "market_variant_prices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "market_variant_price_log_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      market_variant_prices: {
        Row: {
          activated_at: string | null;
          activated_by: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          id: string;
          market_id: string;
          price_cents: number;
          retired_at: string | null;
          retired_by: string | null;
          state: string;
          updated_at: string;
          updated_by: string | null;
          variant_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          activated_at?: string | null;
          activated_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency: string;
          id?: string;
          market_id: string;
          price_cents: number;
          retired_at?: string | null;
          retired_by?: string | null;
          state?: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id: string;
          version?: number;
        };
        Update: {
          activated_at?: string | null;
          activated_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          id?: string;
          market_id?: string;
          price_cents?: number;
          retired_at?: string | null;
          retired_by?: string | null;
          state?: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "market_variant_prices_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "market_variant_prices_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "market_variant_prices_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      markets: {
        Row: {
          country_code: string;
          created_at: string;
          created_by: string | null;
          currency: string;
          default_locale: string | null;
          duty_mode: string | null;
          id: string;
          locales: string[];
          min_margin_kind: string | null;
          min_margin_value: number | null;
          name: string;
          notes: string | null;
          offers: string[];
          payment_methods: string[];
          shipping_live_quote: boolean;
          shipping_method_choice: boolean;
          shipping_mode: string | null;
          state: string;
          tax_mode: string | null;
          updated_at: string;
          updated_by: string | null;
          url_prefix: string | null;
          version: number;
          weekly_order_cap: number | null;
        };
        ComputedFields: never;
        Insert: {
          country_code: string;
          created_at?: string;
          created_by?: string | null;
          currency: string;
          default_locale?: string | null;
          duty_mode?: string | null;
          id?: string;
          locales?: string[];
          min_margin_kind?: string | null;
          min_margin_value?: number | null;
          name: string;
          notes?: string | null;
          offers?: string[];
          payment_methods?: string[];
          shipping_live_quote?: boolean;
          shipping_method_choice?: boolean;
          shipping_mode?: string | null;
          state?: string;
          tax_mode?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          url_prefix?: string | null;
          version?: number;
          weekly_order_cap?: number | null;
        };
        Update: {
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          default_locale?: string | null;
          duty_mode?: string | null;
          id?: string;
          locales?: string[];
          min_margin_kind?: string | null;
          min_margin_value?: number | null;
          name?: string;
          notes?: string | null;
          offers?: string[];
          payment_methods?: string[];
          shipping_live_quote?: boolean;
          shipping_method_choice?: boolean;
          shipping_mode?: string | null;
          state?: string;
          tax_mode?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          url_prefix?: string | null;
          version?: number;
          weekly_order_cap?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "markets_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      media_assets: {
        Row: {
          created_at: string;
          created_by: string | null;
          folder_id: string | null;
          id: string;
          kind: string;
          scope: string;
          size_bytes: number;
          status: string;
          tags: string[];
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          folder_id?: string | null;
          id?: string;
          kind?: string;
          scope?: string;
          size_bytes?: number;
          status?: string;
          tags?: string[];
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          folder_id?: string | null;
          id?: string;
          kind?: string;
          scope?: string;
          size_bytes?: number;
          status?: string;
          tags?: string[];
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "media_assets_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "media_folder_counts";
            referencedColumns: ["folder_id"];
          },
          {
            foreignKeyName: "media_assets_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "media_folders";
            referencedColumns: ["id"];
          },
        ];
      };
      media_folders: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          parent_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          parent_id?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          parent_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "media_folders_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "media_folder_counts";
            referencedColumns: ["folder_id"];
          },
          {
            foreignKeyName: "media_folders_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "media_folders";
            referencedColumns: ["id"];
          },
        ];
      };
      media_share_events: {
        Row: {
          asset_id: string | null;
          created_at: string;
          id: number;
          share_id: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          asset_id?: string | null;
          created_at?: string;
          id?: never;
          share_id: string;
          type: string;
        };
        Update: {
          asset_id?: string | null;
          created_at?: string;
          id?: never;
          share_id?: string;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "media_share_events_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_share_events_share_id_fkey";
            columns: ["share_id"];
            isOneToOne: false;
            referencedRelation: "media_shares";
            referencedColumns: ["id"];
          },
        ];
      };
      media_share_grants: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          share_id: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          share_id: string;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          share_id?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "media_share_grants_share_id_fkey";
            columns: ["share_id"];
            isOneToOne: false;
            referencedRelation: "media_shares";
            referencedColumns: ["id"];
          },
        ];
      };
      media_shares: {
        Row: {
          allow_download: boolean;
          asset_id: string | null;
          created_at: string;
          created_by: string | null;
          download_count: number;
          expires_at: string | null;
          failed_attempts: number;
          folder_id: string | null;
          has_password: boolean | null;
          id: string;
          include_subfolders: boolean;
          label: string;
          last_accessed_at: string | null;
          locked_until: string | null;
          max_downloads: number | null;
          message: string | null;
          password_hash: string | null;
          pinned_version_id: string | null;
          revoked_at: string | null;
          status: string;
          token: string;
          virtual_folder_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          allow_download?: boolean;
          asset_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          download_count?: number;
          expires_at?: string | null;
          failed_attempts?: number;
          folder_id?: string | null;
          has_password?: never;
          id?: string;
          include_subfolders?: boolean;
          label: string;
          last_accessed_at?: string | null;
          locked_until?: string | null;
          max_downloads?: number | null;
          message?: string | null;
          password_hash?: string | null;
          pinned_version_id?: string | null;
          revoked_at?: string | null;
          status?: string;
          token?: string;
          virtual_folder_id?: string | null;
        };
        Update: {
          allow_download?: boolean;
          asset_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          download_count?: number;
          expires_at?: string | null;
          failed_attempts?: number;
          folder_id?: string | null;
          has_password?: never;
          id?: string;
          include_subfolders?: boolean;
          label?: string;
          last_accessed_at?: string | null;
          locked_until?: string | null;
          max_downloads?: number | null;
          message?: string | null;
          password_hash?: string | null;
          pinned_version_id?: string | null;
          revoked_at?: string | null;
          status?: string;
          token?: string;
          virtual_folder_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "media_shares_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_shares_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "media_folder_counts";
            referencedColumns: ["folder_id"];
          },
          {
            foreignKeyName: "media_shares_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "media_folders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_shares_pinned_version_id_fkey";
            columns: ["pinned_version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_shares_virtual_folder_id_fkey";
            columns: ["virtual_folder_id"];
            isOneToOne: false;
            referencedRelation: "media_virtual_folder_counts";
            referencedColumns: ["virtual_folder_id"];
          },
          {
            foreignKeyName: "media_shares_virtual_folder_id_fkey";
            columns: ["virtual_folder_id"];
            isOneToOne: false;
            referencedRelation: "media_virtual_folders";
            referencedColumns: ["id"];
          },
        ];
      };
      media_upload_sessions: {
        Row: {
          asset_id: string | null;
          created_at: string;
          created_by: string;
          display_key: string;
          expires_at: string;
          id: string;
          mime: string;
          original_name: string | null;
          size_bytes: number;
          status: string;
          storage_key: string;
          thumb_key: string;
        };
        ComputedFields: never;
        Insert: {
          asset_id?: string | null;
          created_at?: string;
          created_by?: string;
          display_key: string;
          expires_at?: string;
          id?: string;
          mime: string;
          original_name?: string | null;
          size_bytes: number;
          status?: string;
          storage_key: string;
          thumb_key: string;
        };
        Update: {
          asset_id?: string | null;
          created_at?: string;
          created_by?: string;
          display_key?: string;
          expires_at?: string;
          id?: string;
          mime?: string;
          original_name?: string | null;
          size_bytes?: number;
          status?: string;
          storage_key?: string;
          thumb_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "media_upload_sessions_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id"];
          },
        ];
      };
      media_versions: {
        Row: {
          asset_id: string;
          checksum: string;
          created_at: string;
          created_by: string | null;
          display_key: string | null;
          extra_bytes: number;
          height: number | null;
          id: string;
          mime: string;
          original_name: string | null;
          size_bytes: number;
          storage_key: string;
          thumb_key: string | null;
          version_number: number;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          asset_id: string;
          checksum: string;
          created_at?: string;
          created_by?: string | null;
          display_key?: string | null;
          extra_bytes?: number;
          height?: number | null;
          id?: string;
          mime: string;
          original_name?: string | null;
          size_bytes: number;
          storage_key: string;
          thumb_key?: string | null;
          version_number?: number;
          width?: number | null;
        };
        Update: {
          asset_id?: string;
          checksum?: string;
          created_at?: string;
          created_by?: string | null;
          display_key?: string | null;
          extra_bytes?: number;
          height?: number | null;
          id?: string;
          mime?: string;
          original_name?: string | null;
          size_bytes?: number;
          storage_key?: string;
          thumb_key?: string | null;
          version_number?: number;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "media_versions_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id"];
          },
        ];
      };
      media_virtual_folder_items: {
        Row: {
          added_at: string;
          added_by: string | null;
          asset_id: string;
          virtual_folder_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by?: string | null;
          asset_id: string;
          virtual_folder_id: string;
        };
        Update: {
          added_at?: string;
          added_by?: string | null;
          asset_id?: string;
          virtual_folder_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "media_virtual_folder_items_asset_id_fkey";
            columns: ["asset_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "media_virtual_folder_items_virtual_folder_id_fkey";
            columns: ["virtual_folder_id"];
            isOneToOne: false;
            referencedRelation: "media_virtual_folder_counts";
            referencedColumns: ["virtual_folder_id"];
          },
          {
            foreignKeyName: "media_virtual_folder_items_virtual_folder_id_fkey";
            columns: ["virtual_folder_id"];
            isOneToOne: false;
            referencedRelation: "media_virtual_folders";
            referencedColumns: ["id"];
          },
        ];
      };
      media_virtual_folders: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          name: string;
          note: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          name: string;
          note?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          name?: string;
          note?: string | null;
        };
        Relationships: [];
      };
      newsletter_export_log: {
        Row: {
          actor: string | null;
          created_at: string;
          filter_locale: string | null;
          filter_status: string | null;
          id: number;
          row_count: number;
        };
        ComputedFields: never;
        Insert: {
          actor?: string | null;
          created_at?: string;
          filter_locale?: string | null;
          filter_status?: string | null;
          id?: never;
          row_count: number;
        };
        Update: {
          actor?: string | null;
          created_at?: string;
          filter_locale?: string | null;
          filter_status?: string | null;
          id?: never;
          row_count?: number;
        };
        Relationships: [];
      };
      newsletter_subscribers: {
        Row: {
          confirm_token_hash: string | null;
          confirmed_at: string | null;
          consent_text_version: string;
          consented_at: string;
          created_at: string;
          email_norm: string;
          id: string;
          last_mail_at: string | null;
          locale: string;
          mail_count: number;
          source: string;
          status: string;
          unsubscribed_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          confirm_token_hash?: string | null;
          confirmed_at?: string | null;
          consent_text_version: string;
          consented_at?: string;
          created_at?: string;
          email_norm: string;
          id?: string;
          last_mail_at?: string | null;
          locale: string;
          mail_count?: number;
          source: string;
          status: string;
          unsubscribed_at?: string | null;
          updated_at?: string;
        };
        Update: {
          confirm_token_hash?: string | null;
          confirmed_at?: string | null;
          consent_text_version?: string;
          consented_at?: string;
          created_at?: string;
          email_norm?: string;
          id?: string;
          last_mail_at?: string | null;
          locale?: string;
          mail_count?: number;
          source?: string;
          status?: string;
          unsubscribed_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      notification_kinds: {
        Row: {
          available: boolean;
          default_lead_days: number[] | null;
          kind: string;
          required_action: string;
          schedulable: boolean;
          severity: Database["public"]["Enums"]["notification_severity"];
          title: string;
        };
        ComputedFields: never;
        Insert: {
          available?: boolean;
          default_lead_days?: number[] | null;
          kind: string;
          required_action: string;
          schedulable?: boolean;
          severity?: Database["public"]["Enums"]["notification_severity"];
          title: string;
        };
        Update: {
          available?: boolean;
          default_lead_days?: number[] | null;
          kind?: string;
          required_action?: string;
          schedulable?: boolean;
          severity?: Database["public"]["Enums"]["notification_severity"];
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_kinds_required_action_fkey";
            columns: ["required_action"];
            isOneToOne: false;
            referencedRelation: "actions";
            referencedColumns: ["key"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          enabled: boolean;
          kind: string;
          lead_days: number[] | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          kind: string;
          lead_days?: number[] | null;
          user_id: string;
        };
        Update: {
          enabled?: boolean;
          kind?: string;
          lead_days?: number[] | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_kind_fkey";
            columns: ["kind"];
            isOneToOne: false;
            referencedRelation: "notification_kinds";
            referencedColumns: ["kind"];
          },
          {
            foreignKeyName: "notification_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          body: string | null;
          created_at: string;
          dedupe_key: string;
          id: string;
          kind: string;
          link: string | null;
          read_at: string | null;
          ref_id: string | null;
          ref_type: string | null;
          severity: Database["public"]["Enums"]["notification_severity"];
          snoozed_until: string | null;
          status: Database["public"]["Enums"]["notification_status"];
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          dedupe_key: string;
          id?: string;
          kind: string;
          link?: string | null;
          read_at?: string | null;
          ref_id?: string | null;
          ref_type?: string | null;
          severity?: Database["public"]["Enums"]["notification_severity"];
          snoozed_until?: string | null;
          status?: Database["public"]["Enums"]["notification_status"];
          title: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          dedupe_key?: string;
          id?: string;
          kind?: string;
          link?: string | null;
          read_at?: string | null;
          ref_id?: string | null;
          ref_type?: string | null;
          severity?: Database["public"]["Enums"]["notification_severity"];
          snoozed_until?: string | null;
          status?: Database["public"]["Enums"]["notification_status"];
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_kind_fkey";
            columns: ["kind"];
            isOneToOne: false;
            referencedRelation: "notification_kinds";
            referencedColumns: ["kind"];
          },
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      order_art_versions: {
        Row: {
          attachment_id: string;
          created_at: string;
          created_by: string | null;
          decided_at: string | null;
          decided_by_name: string | null;
          decision_message: string | null;
          id: string;
          item_id: string;
          number: number;
          order_id: string;
          source: string | null;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          attachment_id: string;
          created_at?: string;
          created_by?: string | null;
          decided_at?: string | null;
          decided_by_name?: string | null;
          decision_message?: string | null;
          id?: string;
          item_id: string;
          number: number;
          order_id: string;
          source?: string | null;
          state?: string;
        };
        Update: {
          attachment_id?: string;
          created_at?: string;
          created_by?: string | null;
          decided_at?: string | null;
          decided_by_name?: string | null;
          decision_message?: string | null;
          id?: string;
          item_id?: string;
          number?: number;
          order_id?: string;
          source?: string | null;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_art_versions_attachment_id_fkey";
            columns: ["attachment_id"];
            isOneToOne: false;
            referencedRelation: "order_attachments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_art_versions_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_art_versions_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_art_versions_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_art_versions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_art_versions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_art_versions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_art_versions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_art_versions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_attachment_uploads: {
        Row: {
          attachment_id: string | null;
          created_at: string;
          created_by: string | null;
          display_key: string;
          expires_at: string;
          id: string;
          item_id: string | null;
          link_id: string | null;
          mime: string;
          order_id: string;
          original_name: string | null;
          purpose: string;
          size_bytes: number;
          status: string;
          storage_key: string;
          thumb_key: string;
        };
        ComputedFields: never;
        Insert: {
          attachment_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_key: string;
          expires_at?: string;
          id?: string;
          item_id?: string | null;
          link_id?: string | null;
          mime: string;
          order_id: string;
          original_name?: string | null;
          purpose?: string;
          size_bytes: number;
          status?: string;
          storage_key: string;
          thumb_key: string;
        };
        Update: {
          attachment_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_key?: string;
          expires_at?: string;
          id?: string;
          item_id?: string | null;
          link_id?: string | null;
          mime?: string;
          order_id?: string;
          original_name?: string | null;
          purpose?: string;
          size_bytes?: number;
          status?: string;
          storage_key?: string;
          thumb_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_attachment_uploads_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "order_portal_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_attachment_uploads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_attachments: {
        Row: {
          checksum: string;
          created_at: string;
          created_by: string | null;
          display_key: string | null;
          extra_bytes: number;
          height: number | null;
          id: string;
          item_id: string | null;
          mime: string;
          note: string | null;
          order_id: string;
          original_name: string | null;
          purpose: string;
          remove_reason: string | null;
          removed_at: string | null;
          removed_by: string | null;
          size_bytes: number;
          source: string;
          status: string;
          storage_key: string;
          thumb_key: string | null;
          title: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          checksum: string;
          created_at?: string;
          created_by?: string | null;
          display_key?: string | null;
          extra_bytes?: number;
          height?: number | null;
          id?: string;
          item_id?: string | null;
          mime: string;
          note?: string | null;
          order_id: string;
          original_name?: string | null;
          purpose?: string;
          remove_reason?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          size_bytes: number;
          source?: string;
          status?: string;
          storage_key: string;
          thumb_key?: string | null;
          title: string;
          width?: number | null;
        };
        Update: {
          checksum?: string;
          created_at?: string;
          created_by?: string | null;
          display_key?: string | null;
          extra_bytes?: number;
          height?: number | null;
          id?: string;
          item_id?: string | null;
          mime?: string;
          note?: string | null;
          order_id?: string;
          original_name?: string | null;
          purpose?: string;
          remove_reason?: string | null;
          removed_at?: string | null;
          removed_by?: string | null;
          size_bytes?: number;
          source?: string;
          status?: string;
          storage_key?: string;
          thumb_key?: string | null;
          title?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_attachments_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_attachments_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_attachments_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_attachments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_attachments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_attachments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_attachments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_attachments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_charges: {
        Row: {
          amount_cents: number;
          created_at: string;
          currency: string;
          id: string;
          kind: string;
          label: string;
          order_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          currency: string;
          id?: string;
          kind: string;
          label: string;
          order_id: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          kind?: string;
          label?: string;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_charges_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "order_charges_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_charges_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_charges_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_charges_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_charges_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_chat_config: {
        Row: {
          id: boolean;
          service_hours: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: boolean;
          service_hours?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: boolean;
          service_hours?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      order_chat_settings: {
        Row: {
          blocked: boolean;
          closed_at: string | null;
          customer_name: string | null;
          last_number: number;
          muted: boolean;
          order_id: string;
        };
        ComputedFields: never;
        Insert: {
          blocked?: boolean;
          closed_at?: string | null;
          customer_name?: string | null;
          last_number?: number;
          muted?: boolean;
          order_id: string;
        };
        Update: {
          blocked?: boolean;
          closed_at?: string | null;
          customer_name?: string | null;
          last_number?: number;
          muted?: boolean;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_chat_settings_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_chat_settings_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_chat_settings_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_chat_settings_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_chat_settings_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_chat_templates: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          id: string;
          sort_order: number;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          sort_order?: number;
          title: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          sort_order?: number;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_fulfillment_items: {
        Row: {
          fulfillment_id: string;
          movement_id: string | null;
          order_item_id: string;
          quantity: number;
        };
        ComputedFields: never;
        Insert: {
          fulfillment_id: string;
          movement_id?: string | null;
          order_item_id: string;
          quantity: number;
        };
        Update: {
          fulfillment_id?: string;
          movement_id?: string | null;
          order_item_id?: string;
          quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_fulfillment_items_fulfillment_id_fkey";
            columns: ["fulfillment_id"];
            isOneToOne: false;
            referencedRelation: "order_fulfillments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_fulfillment_items_movement_id_fkey";
            columns: ["movement_id"];
            isOneToOne: false;
            referencedRelation: "stock_movements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_fulfillment_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_fulfillment_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_fulfillment_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      order_fulfillments: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          idempotency_key: string | null;
          method: string;
          order_id: string;
          received_at: string | null;
          shipped_at: string;
          tracking: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          idempotency_key?: string | null;
          method: string;
          order_id: string;
          received_at?: string | null;
          shipped_at?: string;
          tracking?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          idempotency_key?: string | null;
          method?: string;
          order_id?: string;
          received_at?: string | null;
          shipped_at?: string;
          tracking?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_fulfillments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_fulfillments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_fulfillments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_fulfillments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_fulfillments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_item_cost_estimates: {
        Row: {
          created_at: string;
          order_item_id: string;
          unit_cost_cents: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          order_item_id: string;
          unit_cost_cents?: number | null;
        };
        Update: {
          created_at?: string;
          order_item_id?: string;
          unit_cost_cents?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_item_cost_estimates_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_item_cost_estimates_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_item_cost_estimates_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      order_items: {
        Row: {
          approved_at: string | null;
          art_approval: boolean;
          briefing: string | null;
          created_at: string;
          description: string;
          discount_cents: number;
          id: string;
          lead_time_days: number | null;
          line_no: number;
          offer: string;
          order_id: string;
          personalization: string | null;
          product_name: string;
          quantity: number;
          quantity_cancelled: number;
          quantity_delivered: number;
          quantity_prepared: number;
          quantity_shipped: number;
          sku: string;
          stage: string;
          stage_changed_at: string | null;
          stock_item_id: string | null;
          supply: string;
          unit_price_cents: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          art_approval?: boolean;
          briefing?: string | null;
          created_at?: string;
          description: string;
          discount_cents?: number;
          id?: string;
          lead_time_days?: number | null;
          line_no: number;
          offer: string;
          order_id: string;
          personalization?: string | null;
          product_name: string;
          quantity: number;
          quantity_cancelled?: number;
          quantity_delivered?: number;
          quantity_prepared?: number;
          quantity_shipped?: number;
          sku: string;
          stage?: string;
          stage_changed_at?: string | null;
          stock_item_id?: string | null;
          supply: string;
          unit_price_cents: number;
          variant_id: string;
        };
        Update: {
          approved_at?: string | null;
          art_approval?: boolean;
          briefing?: string | null;
          created_at?: string;
          description?: string;
          discount_cents?: number;
          id?: string;
          lead_time_days?: number | null;
          line_no?: number;
          offer?: string;
          order_id?: string;
          personalization?: string | null;
          product_name?: string;
          quantity?: number;
          quantity_cancelled?: number;
          quantity_delivered?: number;
          quantity_prepared?: number;
          quantity_shipped?: number;
          sku?: string;
          stage?: string;
          stage_changed_at?: string | null;
          stock_item_id?: string | null;
          supply?: string;
          unit_price_cents?: number;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "order_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      order_message_reads: {
        Row: {
          last_read_number: number;
          order_id: string;
          side: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          last_read_number?: number;
          order_id: string;
          side: string;
          updated_at?: string;
        };
        Update: {
          last_read_number?: number;
          order_id?: string;
          side?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_message_reads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_message_reads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_message_reads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_message_reads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_message_reads_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_messages: {
        Row: {
          author: string;
          author_user_id: string | null;
          body: string;
          created_at: string;
          customer_name: string | null;
          deleted_at: string | null;
          deleted_by: string | null;
          event_type: string | null;
          id: string;
          kind: string;
          number: number;
          order_id: string;
        };
        ComputedFields: never;
        Insert: {
          author: string;
          author_user_id?: string | null;
          body: string;
          created_at?: string;
          customer_name?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          event_type?: string | null;
          id?: string;
          kind?: string;
          number: number;
          order_id: string;
        };
        Update: {
          author?: string;
          author_user_id?: string | null;
          body?: string;
          created_at?: string;
          customer_name?: string | null;
          deleted_at?: string | null;
          deleted_by?: string | null;
          event_type?: string | null;
          id?: string;
          kind?: string;
          number?: number;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_messages_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_messages_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_messages_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_messages_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_messages_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_portal_events: {
        Row: {
          created_at: string;
          id: number;
          link_id: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          link_id: string;
          type: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          link_id?: string;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_portal_events_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "order_portal_links";
            referencedColumns: ["id"];
          },
        ];
      };
      order_portal_grants: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          link_id: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          link_id: string;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          link_id?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_portal_grants_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "order_portal_links";
            referencedColumns: ["id"];
          },
        ];
      };
      order_portal_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          failed_attempts: number;
          id: string;
          last_accessed_at: string | null;
          locked_until: string | null;
          order_id: string;
          password: string;
          revoked_at: string | null;
          show_prices: boolean;
          status: string;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          failed_attempts?: number;
          id?: string;
          last_accessed_at?: string | null;
          locked_until?: string | null;
          order_id: string;
          password?: string;
          revoked_at?: string | null;
          show_prices?: boolean;
          status?: string;
          token?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          failed_attempts?: number;
          id?: string;
          last_accessed_at?: string | null;
          locked_until?: string | null;
          order_id?: string;
          password?: string;
          revoked_at?: string | null;
          show_prices?: boolean;
          status?: string;
          token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_portal_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_portal_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_portal_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_portal_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_portal_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_quote_responses: {
        Row: {
          created_at: string;
          customer_name: string;
          id: string;
          kind: string;
          message: string | null;
          quote_id: string;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          customer_name: string;
          id?: string;
          kind: string;
          message?: string | null;
          quote_id: string;
          source?: string;
        };
        Update: {
          created_at?: string;
          customer_name?: string;
          id?: string;
          kind?: string;
          message?: string | null;
          quote_id?: string;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_quote_responses_quote_id_fkey";
            columns: ["quote_id"];
            isOneToOne: false;
            referencedRelation: "order_quotes";
            referencedColumns: ["id"];
          },
        ];
      };
      order_quotes: {
        Row: {
          id: string;
          order_id: string;
          payment_notes: string | null;
          sent_at: string;
          sent_by: string | null;
          snapshot: NonNullable<Json>;
          status: string;
          valid_until: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          order_id: string;
          payment_notes?: string | null;
          sent_at?: string;
          sent_by?: string | null;
          snapshot: NonNullable<Json>;
          status?: string;
          valid_until: string;
          version: number;
        };
        Update: {
          id?: string;
          order_id?: string;
          payment_notes?: string | null;
          sent_at?: string;
          sent_by?: string | null;
          snapshot?: NonNullable<Json>;
          status?: string;
          valid_until?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_quotes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_quotes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_quotes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_quotes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_quotes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_reference_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          note: string | null;
          order_id: string;
          source: string;
          title: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          note?: string | null;
          order_id: string;
          source?: string;
          title: string;
          url: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          note?: string | null;
          order_id?: string;
          source?: string;
          title?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_reference_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_reference_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_reference_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_reference_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_reference_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_shipping_costs: {
        Row: {
          billed_at: string | null;
          billed_items_cents: number | null;
          billed_shipping_cents: number | null;
          created_at: string;
          currency: string;
          expected_items_cents: number;
          items_drift_cents: number | null;
          order_id: string;
          quote_id: number;
          quoted_shipping_cents: number;
          shipping_drift_cents: number | null;
        };
        ComputedFields: never;
        Insert: {
          billed_at?: string | null;
          billed_items_cents?: number | null;
          billed_shipping_cents?: number | null;
          created_at?: string;
          currency: string;
          expected_items_cents: number;
          items_drift_cents?: never;
          order_id: string;
          quote_id: number;
          quoted_shipping_cents: number;
          shipping_drift_cents?: never;
        };
        Update: {
          billed_at?: string | null;
          billed_items_cents?: number | null;
          billed_shipping_cents?: number | null;
          created_at?: string;
          currency?: string;
          expected_items_cents?: number;
          items_drift_cents?: never;
          order_id?: string;
          quote_id?: number;
          quoted_shipping_cents?: number;
          shipping_drift_cents?: never;
        };
        Relationships: [
          {
            foreignKeyName: "order_shipping_costs_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "order_shipping_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_shipping_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_shipping_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_shipping_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_shipping_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_shipping_costs_quote_id_fkey";
            columns: ["quote_id"];
            isOneToOne: false;
            referencedRelation: "shop_shipping_quotes";
            referencedColumns: ["id"];
          },
        ];
      };
      order_shipping_overrides: {
        Row: {
          actor_id: string | null;
          created_at: string;
          from_method: string | null;
          id: number;
          order_id: string;
          reason: string;
          to_method: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          from_method?: string | null;
          id?: never;
          order_id: string;
          reason: string;
          to_method: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          from_method?: string | null;
          id?: never;
          order_id?: string;
          reason?: string;
          to_method?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_shipping_overrides_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_shipping_overrides_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_shipping_overrides_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_shipping_overrides_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_shipping_overrides_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_shipping_overrides_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_status_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          from_status: string | null;
          id: number;
          order_id: string;
          reason: string | null;
          to_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: never;
          order_id: string;
          reason?: string | null;
          to_status?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: never;
          order_id?: string;
          reason?: string | null;
          to_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_status_log_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_status_log_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_status_log_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_status_log_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_status_log_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_tasks: {
        Row: {
          assignee_id: string | null;
          created_at: string;
          created_by: string | null;
          due_date: string | null;
          id: string;
          order_id: string;
          order_item_id: string | null;
          status: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          assignee_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          due_date?: string | null;
          id?: string;
          order_id: string;
          order_item_id?: string | null;
          status?: string;
          title: string;
        };
        Update: {
          assignee_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          due_date?: string | null;
          id?: string;
          order_id?: string;
          order_item_id?: string | null;
          status?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_tasks_assignee_id_fkey";
            columns: ["assignee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_tasks_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_tasks_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_tasks_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_tasks_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_tasks_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_tasks_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_tasks_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "order_tasks_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          blocked_at: string | null;
          blocked_reason: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          channel: string;
          checkout_id: string | null;
          completed_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          customer_id: string | null;
          delivery_address: Json | null;
          delivery_method: string;
          deposit_cents: number;
          due_date: string | null;
          fair_id: string | null;
          id: string;
          idempotency_key: string | null;
          notes: string | null;
          number: string | null;
          payment_terms: string | null;
          priority: string;
          public_code: string;
          responsible_id: string | null;
          shipment_blocked_at: string | null;
          shipment_blocked_reason: string | null;
          shipment_eta_max_days: number | null;
          shipment_eta_min_days: number | null;
          shipment_live_quote_id: number | null;
          shipment_method: string | null;
          shipment_options: Json | null;
          shipment_override_at: string | null;
          shipment_override_by: string | null;
          shipment_override_method: string | null;
          shipment_override_reason: string | null;
          shipment_price_cents: number | null;
          shipment_quotes_valid_until: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
          portal_references_open: boolean | null;
        };
        ComputedFields: "portal_references_open";
        Insert: {
          blocked_at?: string | null;
          blocked_reason?: string | null;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          channel?: string;
          checkout_id?: string | null;
          completed_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          customer_id?: string | null;
          delivery_address?: Json | null;
          delivery_method?: string;
          deposit_cents?: number;
          due_date?: string | null;
          fair_id?: string | null;
          id?: string;
          idempotency_key?: string | null;
          notes?: string | null;
          number?: string | null;
          payment_terms?: string | null;
          priority?: string;
          public_code?: string;
          responsible_id?: string | null;
          shipment_blocked_at?: string | null;
          shipment_blocked_reason?: string | null;
          shipment_eta_max_days?: number | null;
          shipment_eta_min_days?: number | null;
          shipment_live_quote_id?: number | null;
          shipment_method?: string | null;
          shipment_options?: Json | null;
          shipment_override_at?: string | null;
          shipment_override_by?: string | null;
          shipment_override_method?: string | null;
          shipment_override_reason?: string | null;
          shipment_price_cents?: number | null;
          shipment_quotes_valid_until?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          blocked_at?: string | null;
          blocked_reason?: string | null;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          channel?: string;
          checkout_id?: string | null;
          completed_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          customer_id?: string | null;
          delivery_address?: Json | null;
          delivery_method?: string;
          deposit_cents?: number;
          due_date?: string | null;
          fair_id?: string | null;
          id?: string;
          idempotency_key?: string | null;
          notes?: string | null;
          number?: string | null;
          payment_terms?: string | null;
          priority?: string;
          public_code?: string;
          responsible_id?: string | null;
          shipment_blocked_at?: string | null;
          shipment_blocked_reason?: string | null;
          shipment_eta_max_days?: number | null;
          shipment_eta_min_days?: number | null;
          shipment_live_quote_id?: number | null;
          shipment_method?: string | null;
          shipment_options?: Json | null;
          shipment_override_at?: string | null;
          shipment_override_by?: string | null;
          shipment_override_method?: string | null;
          shipment_override_reason?: string | null;
          shipment_price_cents?: number | null;
          shipment_quotes_valid_until?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "orders_checkout_id_fkey";
            columns: ["checkout_id"];
            isOneToOne: false;
            referencedRelation: "shop_checkouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "orders_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_responsible_id_fkey";
            columns: ["responsible_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_shipment_live_quote_id_fkey";
            columns: ["shipment_live_quote_id"];
            isOneToOne: false;
            referencedRelation: "shop_shipping_quotes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_shipment_override_by_fkey";
            columns: ["shipment_override_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_disputes: {
        Row: {
          amount_cents: number;
          closed_at: string | null;
          created_at: string;
          currency: string;
          evidence_due_at: string | null;
          external_id: string;
          id: string;
          opened_at: string;
          outcome: string | null;
          payment_id: string;
          provider: string;
          reason: string | null;
          state: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          closed_at?: string | null;
          created_at?: string;
          currency: string;
          evidence_due_at?: string | null;
          external_id: string;
          id?: string;
          opened_at?: string;
          outcome?: string | null;
          payment_id: string;
          provider: string;
          reason?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          amount_cents?: number;
          closed_at?: string | null;
          created_at?: string;
          currency?: string;
          evidence_due_at?: string | null;
          external_id?: string;
          id?: string;
          opened_at?: string;
          outcome?: string | null;
          payment_id?: string;
          provider?: string;
          reason?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_disputes_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "payment_disputes_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_exceptions: {
        Row: {
          created_at: string;
          dedupe_key: string | null;
          details: NonNullable<Json>;
          details_redacted_at: string | null;
          event_id: string | null;
          id: string;
          kind: string;
          resolution: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          session_id: string | null;
          state: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          dedupe_key?: string | null;
          details?: NonNullable<Json>;
          details_redacted_at?: string | null;
          event_id?: string | null;
          id?: string;
          kind: string;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          session_id?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          created_at?: string;
          dedupe_key?: string | null;
          details?: NonNullable<Json>;
          details_redacted_at?: string | null;
          event_id?: string | null;
          id?: string;
          kind?: string;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          session_id?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_exceptions_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "payment_gateway_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_exceptions_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "payment_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_exceptions_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["session_id"];
          },
        ];
      };
      payment_fx_attempts: {
        Row: {
          attempts: number;
          last_attempt_at: string;
          subject_id: string;
          subject_kind: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          last_attempt_at?: string;
          subject_id: string;
          subject_kind: string;
        };
        Update: {
          attempts?: number;
          last_attempt_at?: string;
          subject_id?: string;
          subject_kind?: string;
        };
        Relationships: [];
      };
      payment_fx_records: {
        Row: {
          balance_transaction_id: string;
          checkout_id: string | null;
          created_at: string;
          dispute_id: string | null;
          id: number;
          kind: string;
          occurred_at: string;
          payment_id: string;
          presentment_amount_cents: number;
          presentment_currency: string;
          provider: string;
          provider_rate_pres_to_settled: string | null;
          reference_as_of: string | null;
          reference_rate_settled_to_pres_micro: number | null;
          refund_id: string | null;
          settled_currency: string;
          settled_gross_cents: number;
          settled_net_cents: number;
          stripe_fee_cents: number;
        };
        ComputedFields: never;
        Insert: {
          balance_transaction_id: string;
          checkout_id?: string | null;
          created_at?: string;
          dispute_id?: string | null;
          id?: never;
          kind: string;
          occurred_at: string;
          payment_id: string;
          presentment_amount_cents: number;
          presentment_currency: string;
          provider: string;
          provider_rate_pres_to_settled?: string | null;
          reference_as_of?: string | null;
          reference_rate_settled_to_pres_micro?: number | null;
          refund_id?: string | null;
          settled_currency: string;
          settled_gross_cents: number;
          settled_net_cents: number;
          stripe_fee_cents: number;
        };
        Update: {
          balance_transaction_id?: string;
          checkout_id?: string | null;
          created_at?: string;
          dispute_id?: string | null;
          id?: never;
          kind?: string;
          occurred_at?: string;
          payment_id?: string;
          presentment_amount_cents?: number;
          presentment_currency?: string;
          provider?: string;
          provider_rate_pres_to_settled?: string | null;
          reference_as_of?: string | null;
          reference_rate_settled_to_pres_micro?: number | null;
          refund_id?: string | null;
          settled_currency?: string;
          settled_gross_cents?: number;
          settled_net_cents?: number;
          stripe_fee_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_fx_records_checkout_id_fkey";
            columns: ["checkout_id"];
            isOneToOne: false;
            referencedRelation: "shop_checkouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_fx_records_dispute_id_fkey";
            columns: ["dispute_id"];
            isOneToOne: false;
            referencedRelation: "payment_disputes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_fx_records_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_fx_records_presentment_currency_fkey";
            columns: ["presentment_currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "payment_fx_records_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: false;
            referencedRelation: "payment_refunds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_fx_records_settled_currency_fkey";
            columns: ["settled_currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      payment_gateway_events: {
        Row: {
          attempts: number;
          event_id: string;
          id: string;
          last_error: string | null;
          livemode: boolean;
          next_attempt_at: string | null;
          payload: NonNullable<Json>;
          payload_redacted_at: string | null;
          payment_id: string | null;
          processed_at: string | null;
          provider: string;
          received_at: string;
          session_id: string | null;
          state: string;
          type: string;
          gateway_event_charge_refunded: Json | null;
          gateway_event_checkout_lock: {
            allowed_methods: string[];
            amount_cents: number;
            checkout_id: string | null;
            created_at: string;
            created_by: string | null;
            currency: string;
            expires_at: string;
            external_id: string | null;
            id: string;
            idempotency_key: string;
            kind: string;
            order_id: string | null;
            provider: string;
            receivable_id: string | null;
            state: string;
            superseded_by: string | null;
            updated_at: string;
            url_hint: string | null;
            version: number;
          } | null;
          gateway_event_lock_session: {
            allowed_methods: string[];
            amount_cents: number;
            checkout_id: string | null;
            created_at: string;
            created_by: string | null;
            currency: string;
            expires_at: string;
            external_id: string | null;
            id: string;
            idempotency_key: string;
            kind: string;
            order_id: string | null;
            provider: string;
            receivable_id: string | null;
            state: string;
            superseded_by: string | null;
            updated_at: string;
            url_hint: string | null;
            version: number;
          } | null;
          gateway_event_peek_session: string | null;
        };
        ComputedFields:
          | "gateway_event_charge_refunded"
          | "gateway_event_checkout_lock"
          | "gateway_event_lock_session"
          | "gateway_event_peek_session";
        Insert: {
          attempts?: number;
          event_id: string;
          id?: string;
          last_error?: string | null;
          livemode: boolean;
          next_attempt_at?: string | null;
          payload: NonNullable<Json>;
          payload_redacted_at?: string | null;
          payment_id?: string | null;
          processed_at?: string | null;
          provider: string;
          received_at?: string;
          session_id?: string | null;
          state?: string;
          type: string;
        };
        Update: {
          attempts?: number;
          event_id?: string;
          id?: string;
          last_error?: string | null;
          livemode?: boolean;
          next_attempt_at?: string | null;
          payload?: NonNullable<Json>;
          payload_redacted_at?: string | null;
          payment_id?: string | null;
          processed_at?: string | null;
          provider?: string;
          received_at?: string;
          session_id?: string | null;
          state?: string;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_gateway_events_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_gateway_events_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "payment_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_gateway_events_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["session_id"];
          },
        ];
      };
      payment_installments: {
        Row: {
          amount_cents: number;
          due_date: string;
          id: string;
          label: string;
          position: number;
          receivable_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          due_date: string;
          id?: string;
          label: string;
          position: number;
          receivable_id: string;
        };
        Update: {
          amount_cents?: number;
          due_date?: string;
          id?: string;
          label?: string;
          position?: number;
          receivable_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_method_catalog: {
        Row: {
          active: boolean;
          allowed_countries: string[] | null;
          allowed_currencies: string[] | null;
          code: string;
          created_at: string;
          fee_bps: number | null;
          fee_currency: string | null;
          fee_fixed_cents: number | null;
          kind: string;
          name: string;
          notes: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          allowed_countries?: string[] | null;
          allowed_currencies?: string[] | null;
          code: string;
          created_at?: string;
          fee_bps?: number | null;
          fee_currency?: string | null;
          fee_fixed_cents?: number | null;
          kind: string;
          name: string;
          notes?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          active?: boolean;
          allowed_countries?: string[] | null;
          allowed_currencies?: string[] | null;
          code?: string;
          created_at?: string;
          fee_bps?: number | null;
          fee_currency?: string | null;
          fee_fixed_cents?: number | null;
          kind?: string;
          name?: string;
          notes?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_method_catalog_fee_currency_fkey";
            columns: ["fee_currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      payment_method_fee_log: {
        Row: {
          actor_id: string | null;
          affected_active_prices: number;
          created_at: string;
          id: number;
          method: string;
          new_fee_bps: number | null;
          new_fee_currency: string | null;
          new_fee_fixed_cents: number | null;
          old_fee_bps: number | null;
          old_fee_currency: string | null;
          old_fee_fixed_cents: number | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          affected_active_prices?: number;
          created_at?: string;
          id?: never;
          method: string;
          new_fee_bps?: number | null;
          new_fee_currency?: string | null;
          new_fee_fixed_cents?: number | null;
          old_fee_bps?: number | null;
          old_fee_currency?: string | null;
          old_fee_fixed_cents?: number | null;
        };
        Update: {
          actor_id?: string | null;
          affected_active_prices?: number;
          created_at?: string;
          id?: never;
          method?: string;
          new_fee_bps?: number | null;
          new_fee_currency?: string | null;
          new_fee_fixed_cents?: number | null;
          old_fee_bps?: number | null;
          old_fee_currency?: string | null;
          old_fee_fixed_cents?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_method_fee_log_method_fkey";
            columns: ["method"];
            isOneToOne: false;
            referencedRelation: "payment_method_catalog";
            referencedColumns: ["code"];
          },
        ];
      };
      payment_method_fees: {
        Row: {
          created_at: string;
          currency: string;
          fee_bps: number;
          fee_fixed_cents: number;
          method: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          currency: string;
          fee_bps: number;
          fee_fixed_cents: number;
          method: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          currency?: string;
          fee_bps?: number;
          fee_fixed_cents?: number;
          method?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_method_fees_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "payment_method_fees_method_fkey";
            columns: ["method"];
            isOneToOne: false;
            referencedRelation: "payment_method_catalog";
            referencedColumns: ["code"];
          },
        ];
      };
      payment_reconcile_checks: {
        Row: {
          checked_at: string;
          checks: number;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          checked_at?: string;
          checks?: number;
          session_id: string;
        };
        Update: {
          checked_at?: string;
          checks?: number;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_reconcile_checks_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "payment_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_reconcile_checks_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["session_id"];
          },
        ];
      };
      payment_refund_lookup_attempts: {
        Row: {
          attempts: number;
          last_attempt_at: string;
          last_error: string | null;
          refund_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          last_attempt_at?: string;
          last_error?: string | null;
          refund_id: string;
        };
        Update: {
          attempts?: number;
          last_attempt_at?: string;
          last_error?: string | null;
          refund_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_refund_lookup_attempts_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: true;
            referencedRelation: "payment_refunds";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_refunds: {
        Row: {
          amount_cents: number;
          created_at: string;
          currency: string;
          external_id: string | null;
          id: string;
          idempotency_key: string;
          original_payment_id: string;
          payment_id: string | null;
          provider: string;
          reason: string;
          receivable_id: string;
          requested_by: string | null;
          state: string;
          updated_at: string;
          version: number;
          payment_refund_json: Json | null;
        };
        ComputedFields: "payment_refund_json";
        Insert: {
          amount_cents: number;
          created_at?: string;
          currency: string;
          external_id?: string | null;
          id?: string;
          idempotency_key: string;
          original_payment_id: string;
          payment_id?: string | null;
          provider: string;
          reason: string;
          receivable_id: string;
          requested_by?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          currency?: string;
          external_id?: string | null;
          id?: string;
          idempotency_key?: string;
          original_payment_id?: string;
          payment_id?: string | null;
          provider?: string;
          reason?: string;
          receivable_id?: string;
          requested_by?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_refunds_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "payment_refunds_original_payment_id_fkey";
            columns: ["original_payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_refunds_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: true;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_refunds_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_refunds_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_refunds_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_refunds_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_sessions: {
        Row: {
          allowed_methods: string[];
          amount_cents: number;
          checkout_id: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          expires_at: string;
          external_id: string | null;
          id: string;
          idempotency_key: string;
          kind: string;
          order_id: string | null;
          provider: string;
          receivable_id: string | null;
          state: string;
          superseded_by: string | null;
          updated_at: string;
          url_hint: string | null;
          version: number;
          payment_session_json: Json | null;
        };
        ComputedFields: "payment_session_json";
        Insert: {
          allowed_methods?: string[];
          amount_cents: number;
          checkout_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency: string;
          expires_at: string;
          external_id?: string | null;
          id?: string;
          idempotency_key: string;
          kind: string;
          order_id?: string | null;
          provider: string;
          receivable_id?: string | null;
          state?: string;
          superseded_by?: string | null;
          updated_at?: string;
          url_hint?: string | null;
          version?: number;
        };
        Update: {
          allowed_methods?: string[];
          amount_cents?: number;
          checkout_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          expires_at?: string;
          external_id?: string | null;
          id?: string;
          idempotency_key?: string;
          kind?: string;
          order_id?: string | null;
          provider?: string;
          receivable_id?: string | null;
          state?: string;
          superseded_by?: string | null;
          updated_at?: string;
          url_hint?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payment_sessions_checkout_fkey";
            columns: ["checkout_id"];
            isOneToOne: false;
            referencedRelation: "shop_checkouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_sessions_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "payment_sessions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "payment_sessions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "payment_sessions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_sessions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "payment_sessions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "payment_sessions_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_sessions_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_sessions_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_sessions_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_sessions_superseded_by_fkey";
            columns: ["superseded_by"];
            isOneToOne: false;
            referencedRelation: "payment_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_sessions_superseded_by_fkey";
            columns: ["superseded_by"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["session_id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_cents: number;
          batch_id: string;
          currency: string;
          effect_cents: number;
          effective_date: string;
          external_ref: string | null;
          id: string;
          idempotency_key: string | null;
          kind: string;
          method: string;
          method_detail: Json | null;
          original_id: string | null;
          provider: string | null;
          reason: string | null;
          receivable_id: string;
          recorded_at: string;
          recorded_by: string | null;
          reference: string | null;
          source: string;
          tendered_cents: number | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          batch_id: string;
          currency?: string;
          effect_cents: number;
          effective_date: string;
          external_ref?: string | null;
          id?: string;
          idempotency_key?: string | null;
          kind: string;
          method: string;
          method_detail?: Json | null;
          original_id?: string | null;
          provider?: string | null;
          reason?: string | null;
          receivable_id: string;
          recorded_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          source?: string;
          tendered_cents?: number | null;
        };
        Update: {
          amount_cents?: number;
          batch_id?: string;
          currency?: string;
          effect_cents?: number;
          effective_date?: string;
          external_ref?: string | null;
          id?: string;
          idempotency_key?: string | null;
          kind?: string;
          method?: string;
          method_detail?: Json | null;
          original_id?: string | null;
          provider?: string | null;
          reason?: string | null;
          receivable_id?: string;
          recorded_at?: string;
          recorded_by?: string | null;
          reference?: string | null;
          source?: string;
          tendered_cents?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "payments_original_id_fkey";
            columns: ["original_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_alert_markers: {
        Row: {
          created_at: string;
          marker: string;
          order_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          marker: string;
          order_id: string;
        };
        Update: {
          created_at?: string;
          marker?: string;
          order_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pod_alert_markers_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_alert_markers_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_alert_markers_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_alert_markers_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_alert_markers_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      pod_cost_quotes: {
        Row: {
          country_code: string;
          currency: string;
          environment: string;
          eta_max_days: number | null;
          eta_min_days: number | null;
          id: number;
          link_id: string;
          product_cents: number | null;
          product_uid: string;
          provider: string;
          quote_ref: string | null;
          quoted_at: string;
          recorded_by: string | null;
          region: string | null;
          shipment_method: string | null;
          shipping_cents: number | null;
          source: string;
          valid_until: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          country_code: string;
          currency: string;
          environment?: string;
          eta_max_days?: number | null;
          eta_min_days?: number | null;
          id?: never;
          link_id: string;
          product_cents?: number | null;
          product_uid: string;
          provider: string;
          quote_ref?: string | null;
          quoted_at?: string;
          recorded_by?: string | null;
          region?: string | null;
          shipment_method?: string | null;
          shipping_cents?: number | null;
          source?: string;
          valid_until?: string | null;
          variant_id: string;
        };
        Update: {
          country_code?: string;
          currency?: string;
          environment?: string;
          eta_max_days?: number | null;
          eta_min_days?: number | null;
          id?: never;
          link_id?: string;
          product_cents?: number | null;
          product_uid?: string;
          provider?: string;
          quote_ref?: string | null;
          quoted_at?: string;
          recorded_by?: string | null;
          region?: string | null;
          shipment_method?: string | null;
          shipping_cents?: number | null;
          source?: string;
          valid_until?: string | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pod_cost_quotes_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_cost_quotes_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "pod_variant_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_cost_quotes_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_cost_quotes_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_event_reprocess_log: {
        Row: {
          actor_id: string;
          attempts_seen: number;
          created_at: string;
          event_id: string;
          id: string;
          outcome: string;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id: string;
          attempts_seen: number;
          created_at?: string;
          event_id: string;
          id?: string;
          outcome: string;
          reason: string;
        };
        Update: {
          actor_id?: string;
          attempts_seen?: number;
          created_at?: string;
          event_id?: string;
          id?: string;
          outcome?: string;
          reason?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pod_event_reprocess_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_event_reprocess_log_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "pod_events";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_events: {
        Row: {
          attempts: number;
          confirmed_at: string | null;
          confirmed_external_id: string | null;
          confirmed_status: string | null;
          event_id: string;
          id: string;
          last_error: string | null;
          livemode: boolean;
          next_attempt_at: string | null;
          payload: NonNullable<Json>;
          pod_order_id: string | null;
          processed_at: string | null;
          provider: string;
          received_at: string;
          state: string;
          store_observation: Json | null;
          store_observed_at: string | null;
          type: string;
          pod_event_claims: string[] | null;
        };
        ComputedFields: "pod_event_claims";
        Insert: {
          attempts?: number;
          confirmed_at?: string | null;
          confirmed_external_id?: string | null;
          confirmed_status?: string | null;
          event_id: string;
          id?: string;
          last_error?: string | null;
          livemode: boolean;
          next_attempt_at?: string | null;
          payload: NonNullable<Json>;
          pod_order_id?: string | null;
          processed_at?: string | null;
          provider: string;
          received_at?: string;
          state?: string;
          store_observation?: Json | null;
          store_observed_at?: string | null;
          type: string;
        };
        Update: {
          attempts?: number;
          confirmed_at?: string | null;
          confirmed_external_id?: string | null;
          confirmed_status?: string | null;
          event_id?: string;
          id?: string;
          last_error?: string | null;
          livemode?: boolean;
          next_attempt_at?: string | null;
          payload?: NonNullable<Json>;
          pod_order_id?: string | null;
          processed_at?: string | null;
          provider?: string;
          received_at?: string;
          state?: string;
          store_observation?: Json | null;
          store_observed_at?: string | null;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pod_events_pod_order_id_fkey";
            columns: ["pod_order_id"];
            isOneToOne: false;
            referencedRelation: "pod_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_events_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
        ];
      };
      pod_exception_costs: {
        Row: {
          amount_cents: number | null;
          bearer: string;
          cost_kind: string;
          country_code: string;
          created_at: string;
          currency: string;
          exception_id: string;
          id: string;
          note: string;
          order_id: string;
          pod_order_id: string;
          recorded_by: string;
          reprint_pod_order_id: string | null;
          request_key: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents?: number | null;
          bearer: string;
          cost_kind: string;
          country_code: string;
          created_at?: string;
          currency: string;
          exception_id: string;
          id?: string;
          note: string;
          order_id: string;
          pod_order_id: string;
          recorded_by: string;
          reprint_pod_order_id?: string | null;
          request_key: string;
        };
        Update: {
          amount_cents?: number | null;
          bearer?: string;
          cost_kind?: string;
          country_code?: string;
          created_at?: string;
          currency?: string;
          exception_id?: string;
          id?: string;
          note?: string;
          order_id?: string;
          pod_order_id?: string;
          recorded_by?: string;
          reprint_pod_order_id?: string | null;
          request_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pod_exception_costs_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_exception_costs_exception_id_fkey";
            columns: ["exception_id"];
            isOneToOne: false;
            referencedRelation: "pod_exceptions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_exception_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exception_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exception_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_exception_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exception_costs_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exception_costs_pod_order_fkey";
            columns: ["pod_order_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "pod_orders";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "pod_exception_costs_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_exception_costs_reprint_pod_order_id_fkey";
            columns: ["reprint_pod_order_id"];
            isOneToOne: true;
            referencedRelation: "pod_reprints";
            referencedColumns: ["pod_order_id"];
          },
        ];
      };
      pod_exceptions: {
        Row: {
          action_log: NonNullable<Json>;
          carrier: string | null;
          id: string;
          kind: string;
          note: string | null;
          opened_at: string;
          opened_by: string | null;
          order_id: string;
          pod_order_id: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          state: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          action_log?: NonNullable<Json>;
          carrier?: string | null;
          id?: string;
          kind: string;
          note?: string | null;
          opened_at?: string;
          opened_by?: string | null;
          order_id: string;
          pod_order_id?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          action_log?: NonNullable<Json>;
          carrier?: string | null;
          id?: string;
          kind?: string;
          note?: string | null;
          opened_at?: string;
          opened_by?: string | null;
          order_id?: string;
          pod_order_id?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_exceptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exceptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exceptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_exceptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exceptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_exceptions_pod_order_fkey";
            columns: ["pod_order_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "pod_orders";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "pod_exceptions_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_order_items: {
        Row: {
          created_at: string;
          file_url_expires_at: string | null;
          id: string;
          item_reference: string;
          order_id: string;
          order_item_id: string;
          pod_order_id: string;
          print_file_id: string;
          product_uid: string;
          quantity: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          file_url_expires_at?: string | null;
          id?: string;
          item_reference: string;
          order_id: string;
          order_item_id: string;
          pod_order_id: string;
          print_file_id: string;
          product_uid: string;
          quantity: number;
        };
        Update: {
          created_at?: string;
          file_url_expires_at?: string | null;
          id?: string;
          item_reference?: string;
          order_id?: string;
          order_item_id?: string;
          pod_order_id?: string;
          print_file_id?: string;
          product_uid?: string;
          quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_order_items_order_item_fkey";
            columns: ["order_item_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id", "order_id"];
          },
          {
            foreignKeyName: "pod_order_items_order_item_fkey";
            columns: ["order_item_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id", "order_id"];
          },
          {
            foreignKeyName: "pod_order_items_order_item_fkey";
            columns: ["order_item_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "pod_order_items_pod_order_fkey";
            columns: ["pod_order_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "pod_orders";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "pod_order_items_print_file_id_fkey";
            columns: ["print_file_id"];
            isOneToOne: false;
            referencedRelation: "print_files";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_orders: {
        Row: {
          attempt_no: number;
          billed_cents: number | null;
          blocked_reason: string | null;
          cancel_from_state: string | null;
          confirmed_previous_failed_at: string | null;
          confirmed_previous_failed_by: string | null;
          created_at: string;
          currency: string;
          external_id: string | null;
          id: string;
          last_error: string | null;
          lease_expires_at: string | null;
          manual_reason: string | null;
          manual_send: boolean;
          order_id: string;
          provider: string;
          reason: string;
          reference_id: string;
          resend_searched_at: string | null;
          resend_searched_reference: string | null;
          sent_at: string;
          sent_by: string;
          ship_to: NonNullable<Json>;
          shipment_charged_cents: number | null;
          shipment_drift_cents: number | null;
          shipment_method: string | null;
          shipment_quoted_cents: number | null;
          state: string;
          updated_at: string;
          version: number;
          pod_cancel_refund_alert: undefined | null;
        };
        ComputedFields: "pod_cancel_refund_alert";
        Insert: {
          attempt_no?: number;
          billed_cents?: number | null;
          blocked_reason?: string | null;
          cancel_from_state?: string | null;
          confirmed_previous_failed_at?: string | null;
          confirmed_previous_failed_by?: string | null;
          created_at?: string;
          currency: string;
          external_id?: string | null;
          id?: string;
          last_error?: string | null;
          lease_expires_at?: string | null;
          manual_reason?: string | null;
          manual_send?: boolean;
          order_id: string;
          provider: string;
          reason?: string;
          reference_id: string;
          resend_searched_at?: string | null;
          resend_searched_reference?: string | null;
          sent_at?: string;
          sent_by: string;
          ship_to: NonNullable<Json>;
          shipment_charged_cents?: number | null;
          shipment_drift_cents?: number | null;
          shipment_method?: string | null;
          shipment_quoted_cents?: number | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          attempt_no?: number;
          billed_cents?: number | null;
          blocked_reason?: string | null;
          cancel_from_state?: string | null;
          confirmed_previous_failed_at?: string | null;
          confirmed_previous_failed_by?: string | null;
          created_at?: string;
          currency?: string;
          external_id?: string | null;
          id?: string;
          last_error?: string | null;
          lease_expires_at?: string | null;
          manual_reason?: string | null;
          manual_send?: boolean;
          order_id?: string;
          provider?: string;
          reason?: string;
          reference_id?: string;
          resend_searched_at?: string | null;
          resend_searched_reference?: string | null;
          sent_at?: string;
          sent_by?: string;
          ship_to?: NonNullable<Json>;
          shipment_charged_cents?: number | null;
          shipment_drift_cents?: number | null;
          shipment_method?: string | null;
          shipment_quoted_cents?: number | null;
          state?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_orders_confirmed_previous_failed_by_fkey";
            columns: ["confirmed_previous_failed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_orders_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_orders_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_orders_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_orders_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_orders_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_orders_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_orders_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_orders_sent_by_fkey";
            columns: ["sent_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_providers: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          environment: string;
          name: string;
          notes: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          environment?: string;
          name: string;
          notes?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          environment?: string;
          name?: string;
          notes?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [];
      };
      pod_reprint_settings: {
        Row: {
          max_per_order: number;
          singleton: boolean;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          max_per_order?: number;
          singleton?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          max_per_order?: number;
          singleton?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [];
      };
      pod_reprints: {
        Row: {
          cost_bearer: string;
          created_at: string;
          currency: string;
          estimated_cost_cents: number | null;
          id: string;
          note: string;
          order_id: string;
          pod_order_id: string;
          previous_pod_order_id: string;
          reason_code: string;
          requested_by: string;
        };
        ComputedFields: never;
        Insert: {
          cost_bearer: string;
          created_at?: string;
          currency: string;
          estimated_cost_cents?: number | null;
          id?: string;
          note: string;
          order_id: string;
          pod_order_id: string;
          previous_pod_order_id: string;
          reason_code: string;
          requested_by: string;
        };
        Update: {
          cost_bearer?: string;
          created_at?: string;
          currency?: string;
          estimated_cost_cents?: number | null;
          id?: string;
          note?: string;
          order_id?: string;
          pod_order_id?: string;
          previous_pod_order_id?: string;
          reason_code?: string;
          requested_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pod_reprints_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_reprints_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_reprints_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_reprints_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_reprints_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_reprints_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pod_reprints_pod_order_fkey";
            columns: ["pod_order_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "pod_orders";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "pod_reprints_previous_fkey";
            columns: ["previous_pod_order_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "pod_orders";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "pod_reprints_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_shipments: {
        Row: {
          carrier: string | null;
          created_at: string;
          created_by: string | null;
          delivered_at: string | null;
          id: string;
          pod_order_id: string;
          shipped_at: string | null;
          source: string;
          state: string;
          tracking_code: string | null;
          tracking_url: string | null;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          carrier?: string | null;
          created_at?: string;
          created_by?: string | null;
          delivered_at?: string | null;
          id?: string;
          pod_order_id: string;
          shipped_at?: string | null;
          source: string;
          state?: string;
          tracking_code?: string | null;
          tracking_url?: string | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          carrier?: string | null;
          created_at?: string;
          created_by?: string | null;
          delivered_at?: string | null;
          id?: string;
          pod_order_id?: string;
          shipped_at?: string | null;
          source?: string;
          state?: string;
          tracking_code?: string | null;
          tracking_url?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_shipments_pod_order_id_fkey";
            columns: ["pod_order_id"];
            isOneToOne: false;
            referencedRelation: "pod_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_status_map: {
        Row: {
          confirmed: boolean;
          internal_state: string;
          provider: string;
          provider_state: string;
          rank_note: string | null;
        };
        ComputedFields: never;
        Insert: {
          confirmed?: boolean;
          internal_state: string;
          provider: string;
          provider_state: string;
          rank_note?: string | null;
        };
        Update: {
          confirmed?: boolean;
          internal_state?: string;
          provider?: string;
          provider_state?: string;
          rank_note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pod_status_map_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
        ];
      };
      pod_store_events: {
        Row: {
          action: string;
          actor_id: string | null;
          code: string | null;
          created_at: string;
          from_state: string | null;
          gelato_status: string | null;
          id: number;
          outcome: string;
          reason: string | null;
          store_product_id: string;
          to_state: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          code?: string | null;
          created_at?: string;
          from_state?: string | null;
          gelato_status?: string | null;
          id?: never;
          outcome: string;
          reason?: string | null;
          store_product_id: string;
          to_state?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          code?: string | null;
          created_at?: string;
          from_state?: string | null;
          gelato_status?: string | null;
          id?: never;
          outcome?: string;
          reason?: string | null;
          store_product_id?: string;
          to_state?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pod_store_events_store_product_id_fkey";
            columns: ["store_product_id"];
            isOneToOne: false;
            referencedRelation: "pod_store_products";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_store_products: {
        Row: {
          correlation_tag: string;
          created_at: string;
          created_by: string | null;
          gelato_product_id: string | null;
          gelato_status: string | null;
          id: string;
          image_version_id: string;
          last_error: string | null;
          last_error_code: string | null;
          last_observed_at: string | null;
          last_webhook_at: string | null;
          links_synced: boolean;
          op: string | null;
          op_lease_expires_at: string | null;
          placeholder_name: string;
          product_id: string;
          provider: string;
          pushed_at: string | null;
          pushed_description_hash: string | null;
          pushed_title: string | null;
          remote_missing: boolean;
          state: string;
          store_id: string;
          template_id: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          correlation_tag: string;
          created_at?: string;
          created_by?: string | null;
          gelato_product_id?: string | null;
          gelato_status?: string | null;
          id?: string;
          image_version_id: string;
          last_error?: string | null;
          last_error_code?: string | null;
          last_observed_at?: string | null;
          last_webhook_at?: string | null;
          links_synced?: boolean;
          op?: string | null;
          op_lease_expires_at?: string | null;
          placeholder_name: string;
          product_id: string;
          provider?: string;
          pushed_at?: string | null;
          pushed_description_hash?: string | null;
          pushed_title?: string | null;
          remote_missing?: boolean;
          state: string;
          store_id: string;
          template_id: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          correlation_tag?: string;
          created_at?: string;
          created_by?: string | null;
          gelato_product_id?: string | null;
          gelato_status?: string | null;
          id?: string;
          image_version_id?: string;
          last_error?: string | null;
          last_error_code?: string | null;
          last_observed_at?: string | null;
          last_webhook_at?: string | null;
          links_synced?: boolean;
          op?: string | null;
          op_lease_expires_at?: string | null;
          placeholder_name?: string;
          product_id?: string;
          provider?: string;
          pushed_at?: string | null;
          pushed_description_hash?: string | null;
          pushed_title?: string | null;
          remote_missing?: boolean;
          state?: string;
          store_id?: string;
          template_id?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_store_products_image_version_id_fkey";
            columns: ["image_version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_store_products_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_store_products_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
        ];
      };
      pod_store_variants: {
        Row: {
          connection_status: string;
          created_at: string;
          expected_product_uid: string;
          gelato_variant_id: string | null;
          id: string;
          link_id: string | null;
          live: boolean;
          product_uid: string | null;
          store_product_id: string;
          template_variant_id: string;
          updated_at: string;
          variant_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          connection_status?: string;
          created_at?: string;
          expected_product_uid: string;
          gelato_variant_id?: string | null;
          id?: string;
          link_id?: string | null;
          live?: boolean;
          product_uid?: string | null;
          store_product_id: string;
          template_variant_id: string;
          updated_at?: string;
          variant_id: string;
          version?: number;
        };
        Update: {
          connection_status?: string;
          created_at?: string;
          expected_product_uid?: string;
          gelato_variant_id?: string | null;
          id?: string;
          link_id?: string | null;
          live?: boolean;
          product_uid?: string | null;
          store_product_id?: string;
          template_variant_id?: string;
          updated_at?: string;
          variant_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_store_variants_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "pod_variant_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_store_variants_store_product_id_fkey";
            columns: ["store_product_id"];
            isOneToOne: false;
            referencedRelation: "pod_store_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_store_variants_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_variant_destinations: {
        Row: {
          country_code: string;
          created_at: string;
          created_by: string | null;
          evidence: string | null;
          fulfillment_country: string | null;
          link_id: string;
          status: string;
          updated_at: string;
          updated_by: string | null;
          verified_at: string | null;
          verified_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          country_code: string;
          created_at?: string;
          created_by?: string | null;
          evidence?: string | null;
          fulfillment_country?: string | null;
          link_id: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
          version?: number;
        };
        Update: {
          country_code?: string;
          created_at?: string;
          created_by?: string | null;
          evidence?: string | null;
          fulfillment_country?: string | null;
          link_id?: string;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_variant_destinations_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "pod_variant_links";
            referencedColumns: ["id"];
          },
        ];
      };
      pod_variant_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          product_uid: string;
          provider: string;
          spec: NonNullable<Json>;
          status: string;
          updated_at: string;
          updated_by: string | null;
          variant_id: string;
          verified_at: string | null;
          verified_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          product_uid: string;
          provider: string;
          spec?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id: string;
          verified_at?: string | null;
          verified_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          product_uid?: string;
          provider?: string;
          spec?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string;
          verified_at?: string | null;
          verified_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pod_variant_links_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_variant_links_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_cash_movements: {
        Row: {
          amount_cents: number;
          created_at: string;
          created_by: string;
          id: string;
          kind: string;
          reason: string;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          created_by?: string;
          id?: string;
          kind: string;
          reason: string;
          session_id: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          created_by?: string;
          id?: string;
          kind?: string;
          reason?: string;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_cash_movements_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "pos_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_order_deposits: {
        Row: {
          batch_id: string | null;
          created_at: string;
          created_by: string;
          id: string;
          idempotency_key: string;
          order_id: string;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          idempotency_key: string;
          order_id: string;
          session_id: string;
        };
        Update: {
          batch_id?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          idempotency_key?: string;
          order_id?: string;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_order_deposits_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pos_order_deposits_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pos_order_deposits_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_order_deposits_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pos_order_deposits_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "pos_order_deposits_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "pos_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_session_events: {
        Row: {
          action: string;
          created_at: string;
          created_by: string | null;
          detail: string | null;
          id: number;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          created_at?: string;
          created_by?: string | null;
          detail?: string | null;
          id?: never;
          session_id: string;
        };
        Update: {
          action?: string;
          created_at?: string;
          created_by?: string | null;
          detail?: string | null;
          id?: never;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_session_events_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "pos_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_sessions: {
        Row: {
          blind_count: boolean;
          channel: string;
          close_note: string | null;
          closed_at: string | null;
          closed_by: string | null;
          counted_cash_cents: number | null;
          device_label: string | null;
          difference_cents: number | null;
          expected_cash_cents: number | null;
          fair_id: string | null;
          id: string;
          number: number;
          opened_at: string;
          opened_by: string;
          opening_float_cents: number;
          reopened_count: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          blind_count?: boolean;
          channel: string;
          close_note?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_cash_cents?: number | null;
          device_label?: string | null;
          difference_cents?: number | null;
          expected_cash_cents?: number | null;
          fair_id?: string | null;
          id?: string;
          number?: never;
          opened_at?: string;
          opened_by?: string;
          opening_float_cents?: number;
          reopened_count?: number;
          status?: string;
        };
        Update: {
          blind_count?: boolean;
          channel?: string;
          close_note?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_cash_cents?: number | null;
          device_label?: string | null;
          difference_cents?: number | null;
          expected_cash_cents?: number | null;
          fair_id?: string | null;
          id?: string;
          number?: never;
          opened_at?: string;
          opened_by?: string;
          opening_float_cents?: number;
          reopened_count?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_sessions_channel_fkey";
            columns: ["channel"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "pos_sessions_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
        ];
      };
      print_file_access_log: {
        Row: {
          accessed_at: string;
          accessed_by: string | null;
          id: number;
          print_file_id: string;
          purpose: string;
        };
        ComputedFields: never;
        Insert: {
          accessed_at?: string;
          accessed_by?: string | null;
          id?: never;
          print_file_id: string;
          purpose: string;
        };
        Update: {
          accessed_at?: string;
          accessed_by?: string | null;
          id?: never;
          print_file_id?: string;
          purpose?: string;
        };
        Relationships: [
          {
            foreignKeyName: "print_file_access_log_print_file_id_fkey";
            columns: ["print_file_id"];
            isOneToOne: false;
            referencedRelation: "print_files";
            referencedColumns: ["id"];
          },
        ];
      };
      print_files: {
        Row: {
          created_at: string;
          created_by: string | null;
          height_px: number | null;
          id: string;
          link_id: string;
          measured_at: string | null;
          measured_by: string | null;
          media_version_id: string | null;
          mime: string;
          order_attachment_id: string | null;
          reject_detail: Json | null;
          reject_reason: string | null;
          size_bytes: number;
          source_checksum: string;
          spec: NonNullable<Json>;
          spec_hash: string;
          status: string;
          storage_key: string;
          updated_at: string;
          updated_by: string | null;
          variant_id: string;
          version: number;
          width_px: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          height_px?: number | null;
          id?: string;
          link_id: string;
          measured_at?: string | null;
          measured_by?: string | null;
          media_version_id?: string | null;
          mime: string;
          order_attachment_id?: string | null;
          reject_detail?: Json | null;
          reject_reason?: string | null;
          size_bytes: number;
          source_checksum: string;
          spec: NonNullable<Json>;
          spec_hash: string;
          status?: string;
          storage_key: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id: string;
          version?: number;
          width_px?: number | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          height_px?: number | null;
          id?: string;
          link_id?: string;
          measured_at?: string | null;
          measured_by?: string | null;
          media_version_id?: string | null;
          mime?: string;
          order_attachment_id?: string | null;
          reject_detail?: Json | null;
          reject_reason?: string | null;
          size_bytes?: number;
          source_checksum?: string;
          spec?: NonNullable<Json>;
          spec_hash?: string;
          status?: string;
          storage_key?: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string;
          version?: number;
          width_px?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "print_files_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "pod_variant_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "print_files_media_version_id_fkey";
            columns: ["media_version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "print_files_order_attachment_id_fkey";
            columns: ["order_attachment_id"];
            isOneToOne: false;
            referencedRelation: "order_attachments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "print_files_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_attribute_options: {
        Row: {
          attribute_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          short_code: string | null;
          sort_order: number;
          status: string;
          swatch: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          attribute_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          short_code?: string | null;
          sort_order?: number;
          status?: string;
          swatch?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          attribute_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          short_code?: string | null;
          sort_order?: number;
          status?: string;
          swatch?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "product_attribute_options_attribute_id_fkey";
            columns: ["attribute_id"];
            isOneToOne: false;
            referencedRelation: "product_attributes";
            referencedColumns: ["id"];
          },
        ];
      };
      product_attribute_usage: {
        Row: {
          attribute_id: string;
          created_at: string;
          created_by: string | null;
          product_id: string;
        };
        ComputedFields: never;
        Insert: {
          attribute_id: string;
          created_at?: string;
          created_by?: string | null;
          product_id: string;
        };
        Update: {
          attribute_id?: string;
          created_at?: string;
          created_by?: string | null;
          product_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_attribute_usage_attribute_id_fkey";
            columns: ["attribute_id"];
            isOneToOne: false;
            referencedRelation: "product_attributes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_attribute_usage_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_attributes: {
        Row: {
          category_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          required: boolean;
          sort_order: number;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          required?: boolean;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          required?: boolean;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "product_attributes_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      product_categories: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          name: string;
          slug: string;
          sort_order: number;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          name: string;
          slug?: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          name?: string;
          slug?: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      product_images: {
        Row: {
          alt_text: string | null;
          caption: string | null;
          created_at: string;
          created_by: string | null;
          product_id: string;
          role: string;
          sort_order: number;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          alt_text?: string | null;
          caption?: string | null;
          created_at?: string;
          created_by?: string | null;
          product_id: string;
          role: string;
          sort_order?: number;
          version_id: string;
        };
        Update: {
          alt_text?: string | null;
          caption?: string | null;
          created_at?: string;
          created_by?: string | null;
          product_id?: string;
          role?: string;
          sort_order?: number;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_images_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      product_reviews: {
        Row: {
          body: string | null;
          created_at: string;
          deleted_at: string | null;
          display_name: string | null;
          id: string;
          locale: string;
          moderated_at: string | null;
          moderated_by: string | null;
          order_item_id: string;
          product_id: string;
          rating: number | null;
          rejection_reason: string | null;
          status: string;
          variant_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          display_name?: string | null;
          id?: string;
          locale: string;
          moderated_at?: string | null;
          moderated_by?: string | null;
          order_item_id: string;
          product_id: string;
          rating?: number | null;
          rejection_reason?: string | null;
          status?: string;
          variant_id: string;
          version?: number;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          display_name?: string | null;
          id?: string;
          locale?: string;
          moderated_at?: string | null;
          moderated_by?: string | null;
          order_item_id?: string;
          product_id?: string;
          rating?: number | null;
          rejection_reason?: string | null;
          status?: string;
          variant_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "product_reviews_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "product_reviews_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "product_reviews_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_reviews_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_reviews_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_slug_history: {
        Row: {
          created_at: string;
          locale: string;
          product_id: string;
          slug: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          locale: string;
          product_id: string;
          slug: string;
        };
        Update: {
          created_at?: string;
          locale?: string;
          product_id?: string;
          slug?: string;
        };
        Relationships: [];
      };
      product_slugs: {
        Row: {
          created_at: string;
          locale: string;
          product_id: string;
          slug: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          locale: string;
          product_id: string;
          slug: string;
        };
        Update: {
          created_at?: string;
          locale?: string;
          product_id?: string;
          slug?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_slugs_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_variant_changes: {
        Row: {
          changed_at: string;
          changed_by: string | null;
          field: string;
          id: number;
          new_value: string | null;
          old_value: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          changed_by?: string | null;
          field: string;
          id?: never;
          new_value?: string | null;
          old_value?: string | null;
          variant_id: string;
        };
        Update: {
          changed_at?: string;
          changed_by?: string | null;
          field?: string;
          id?: never;
          new_value?: string | null;
          old_value?: string | null;
          variant_id?: string;
        };
        Relationships: [];
      };
      product_variant_costs: {
        Row: {
          cost_cents: number;
          updated_at: string;
          updated_by: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          cost_cents: number;
          updated_at?: string;
          updated_by?: string | null;
          variant_id: string;
        };
        Update: {
          cost_cents?: number;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_variant_costs_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: true;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_variant_options: {
        Row: {
          attribute_id: string;
          option_id: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          attribute_id: string;
          option_id: string;
          variant_id: string;
        };
        Update: {
          attribute_id?: string;
          option_id?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_variant_options_attribute_id_fkey";
            columns: ["attribute_id"];
            isOneToOne: false;
            referencedRelation: "product_attributes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_variant_options_option_id_fkey";
            columns: ["option_id"];
            isOneToOne: false;
            referencedRelation: "product_attribute_options";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_variant_options_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_variants: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          lead_time_days: number | null;
          price_cents: number;
          product_id: string;
          signature: string;
          sku: string;
          sku_key: string | null;
          status: string;
          supply: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_time_days?: number | null;
          price_cents?: number;
          product_id: string;
          signature?: string;
          sku: string;
          sku_key?: never;
          status?: string;
          supply?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_time_days?: number | null;
          price_cents?: number;
          product_id?: string;
          signature?: string;
          sku?: string;
          sku_key?: never;
          status?: string;
          supply?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      production_cost_entries: {
        Row: {
          amount_cents: number | null;
          component: string;
          created_at: string;
          created_by: string | null;
          id: string;
          movement_id: string | null;
          note: string | null;
          order_item_id: string;
          quantity: number | null;
        };
        ComputedFields: never;
        Insert: {
          amount_cents?: number | null;
          component: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          movement_id?: string | null;
          note?: string | null;
          order_item_id: string;
          quantity?: number | null;
        };
        Update: {
          amount_cents?: number | null;
          component?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          movement_id?: string | null;
          note?: string | null;
          order_item_id?: string;
          quantity?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "production_cost_entries_movement_id_fkey";
            columns: ["movement_id"];
            isOneToOne: true;
            referencedRelation: "stock_movements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "production_cost_entries_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "production_cost_entries_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "production_cost_entries_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          art_code: string;
          category_id: string;
          collection_id: string | null;
          created_at: string;
          created_by: string | null;
          customization_notes: string | null;
          description: string | null;
          id: string;
          name: string;
          offer: string;
          requires_art_approval: boolean;
          status: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          art_code: string;
          category_id: string;
          collection_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          customization_notes?: string | null;
          description?: string | null;
          id?: string;
          name: string;
          offer: string;
          requires_art_approval?: boolean;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          art_code?: string;
          category_id?: string;
          collection_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          customization_notes?: string | null;
          description?: string | null;
          id?: string;
          name?: string;
          offer?: string;
          requires_art_approval?: boolean;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_audit: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: number;
          new_value: Json | null;
          old_value: Json | null;
          profile_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          new_value?: Json | null;
          old_value?: Json | null;
          profile_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          new_value?: Json | null;
          old_value?: Json | null;
          profile_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profile_audit_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          email: string;
          id: string;
          name: string;
          role_id: string | null;
          status: Database["public"]["Enums"]["account_status"];
          updated_at: string;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          email: string;
          id: string;
          name?: string;
          role_id?: string | null;
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
          username: string;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          email?: string;
          id?: string;
          name?: string;
          role_id?: string | null;
          status?: Database["public"]["Enums"]["account_status"];
          updated_at?: string;
          username?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_lines: {
        Row: {
          description: string;
          id: string;
          line_no: number;
          purchase_id: string;
          quantity: number;
          quantity_cancelled: number;
          quantity_received: number;
          stock_item_id: string | null;
          supplier_item_id: string | null;
          unit_factor: number;
          unit_label: string;
          unit_price_cents: number | null;
        };
        ComputedFields: never;
        Insert: {
          description: string;
          id?: string;
          line_no: number;
          purchase_id: string;
          quantity: number;
          quantity_cancelled?: number;
          quantity_received?: number;
          stock_item_id?: string | null;
          supplier_item_id?: string | null;
          unit_factor?: number;
          unit_label?: string;
          unit_price_cents?: number | null;
        };
        Update: {
          description?: string;
          id?: string;
          line_no?: number;
          purchase_id?: string;
          quantity?: number;
          quantity_cancelled?: number;
          quantity_received?: number;
          stock_item_id?: string | null;
          supplier_item_id?: string | null;
          unit_factor?: number;
          unit_label?: string;
          unit_price_cents?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_lines_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchase_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_lines_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchases";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_lines_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "purchase_lines_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_lines_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_lines_supplier_item_id_fkey";
            columns: ["supplier_item_id"];
            isOneToOne: false;
            referencedRelation: "supplier_items";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_receipt_lines: {
        Row: {
          id: string;
          line_id: string;
          quantity: number;
          receipt_id: string;
          stock_movement_id: string | null;
          unit_price_cents: number | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          line_id: string;
          quantity: number;
          receipt_id: string;
          stock_movement_id?: string | null;
          unit_price_cents?: number | null;
        };
        Update: {
          id?: string;
          line_id?: string;
          quantity?: number;
          receipt_id?: string;
          stock_movement_id?: string | null;
          unit_price_cents?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_receipt_lines_line_id_fkey";
            columns: ["line_id"];
            isOneToOne: false;
            referencedRelation: "purchase_lines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_receipt_lines_receipt_id_fkey";
            columns: ["receipt_id"];
            isOneToOne: false;
            referencedRelation: "purchase_receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_receipt_lines_stock_movement_id_fkey";
            columns: ["stock_movement_id"];
            isOneToOne: false;
            referencedRelation: "stock_movements";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_receipts: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          idempotency_key: string | null;
          note: string | null;
          purchase_id: string;
          received_on: string;
          reverse_reason: string | null;
          reversed_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          idempotency_key?: string | null;
          note?: string | null;
          purchase_id: string;
          received_on: string;
          reverse_reason?: string | null;
          reversed_at?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          idempotency_key?: string | null;
          note?: string | null;
          purchase_id?: string;
          received_on?: string;
          reverse_reason?: string | null;
          reversed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_receipts_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchase_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_receipts_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchases";
            referencedColumns: ["id"];
          },
        ];
      };
      purchases: {
        Row: {
          cancel_reason: string | null;
          created_at: string;
          created_by: string | null;
          expected_on: string | null;
          id: string;
          notes: string | null;
          number: string;
          ordered_on: string | null;
          placed_via: string | null;
          shipping_cents: number;
          status: string;
          supplier_id: string;
          supplier_ref: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          cancel_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          expected_on?: string | null;
          id?: string;
          notes?: string | null;
          number?: string;
          ordered_on?: string | null;
          placed_via?: string | null;
          shipping_cents?: number;
          status?: string;
          supplier_id: string;
          supplier_ref?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          cancel_reason?: string | null;
          created_at?: string;
          created_by?: string | null;
          expected_on?: string | null;
          id?: string;
          notes?: string | null;
          number?: string;
          ordered_on?: string | null;
          placed_via?: string | null;
          shipping_cents?: number;
          status?: string;
          supplier_id?: string;
          supplier_ref?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "purchases_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      rate_limit_hits: {
        Row: {
          count: number;
          key: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          count?: number;
          key: string;
          window_start: string;
        };
        Update: {
          count?: number;
          key?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      receivable_adjustments: {
        Row: {
          created_at: string;
          created_by: string | null;
          delta_cents: number;
          id: number;
          reason: string;
          receivable_id: string;
          source_id: string | null;
          source_type: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          delta_cents: number;
          id?: never;
          reason: string;
          receivable_id: string;
          source_id?: string | null;
          source_type: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          delta_cents?: number;
          id?: never;
          reason?: string;
          receivable_id?: string;
          source_id?: string | null;
          source_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receivable_adjustments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "receivable_adjustments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "receivable_adjustments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "receivable_adjustments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
        ];
      };
      receivables: {
        Row: {
          base_cents: number;
          created_at: string;
          currency: string;
          customer_id: string | null;
          id: string;
          order_id: string | null;
          sale_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          base_cents: number;
          created_at?: string;
          currency?: string;
          customer_id?: string | null;
          id?: string;
          order_id?: string | null;
          sale_id?: string | null;
        };
        Update: {
          base_cents?: number;
          created_at?: string;
          currency?: string;
          customer_id?: string | null;
          id?: string;
          order_id?: string | null;
          sale_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "receivables_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "receivables_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sale_margin";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sale_totals";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      return_policies: {
        Row: {
          country_code: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
          window_days: number;
        };
        ComputedFields: never;
        Insert: {
          country_code: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          window_days: number;
        };
        Update: {
          country_code?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          window_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: "return_policies_country_code_fkey";
            columns: ["country_code"];
            isOneToOne: true;
            referencedRelation: "markets";
            referencedColumns: ["country_code"];
          },
        ];
      };
      return_request_events: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          from_state: string | null;
          id: number;
          note: string | null;
          return_id: string;
          to_state: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          from_state?: string | null;
          id?: never;
          note?: string | null;
          return_id: string;
          to_state?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          from_state?: string | null;
          id?: never;
          note?: string | null;
          return_id?: string;
          to_state?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "return_request_events_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "return_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      return_request_items: {
        Row: {
          created_at: string;
          id: string;
          order_item_id: string;
          quantity: number;
          return_id: string;
          value_cents: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          order_item_id: string;
          quantity: number;
          return_id: string;
          value_cents: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          order_item_id?: string;
          quantity?: number;
          return_id?: string;
          value_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "return_request_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "return_request_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "return_request_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_request_items_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "return_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      return_requests: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          country: string;
          created_at: string;
          currency: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          delivered_at: string;
          id: string;
          lines_cents: number;
          order_id: string;
          reason: string;
          received_at: string | null;
          received_by: string | null;
          refund_cents: number | null;
          refund_id: string | null;
          requested_at: string;
          requested_by: string | null;
          shipping_cost_bearer: string | null;
          state: string;
          updated_at: string;
          version: number;
          window_days: number;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          country: string;
          created_at?: string;
          currency: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          delivered_at: string;
          id?: string;
          lines_cents: number;
          order_id: string;
          reason: string;
          received_at?: string | null;
          received_by?: string | null;
          refund_cents?: number | null;
          refund_id?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          shipping_cost_bearer?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
          window_days: number;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          country?: string;
          created_at?: string;
          currency?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          delivered_at?: string;
          id?: string;
          lines_cents?: number;
          order_id?: string;
          reason?: string;
          received_at?: string | null;
          received_by?: string | null;
          refund_cents?: number | null;
          refund_id?: string | null;
          requested_at?: string;
          requested_by?: string | null;
          shipping_cost_bearer?: string | null;
          state?: string;
          updated_at?: string;
          version?: number;
          window_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: "return_requests_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "return_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "return_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "return_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "return_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "return_requests_refund_id_fkey";
            columns: ["refund_id"];
            isOneToOne: false;
            referencedRelation: "payment_refunds";
            referencedColumns: ["id"];
          },
        ];
      };
      review_requests: {
        Row: {
          attempts: number;
          created_at: string;
          due_at: string;
          id: string;
          order_item_id: string;
          prev_token_expires_at: string | null;
          prev_token_hash: string | null;
          sent_at: string | null;
          skip_reason: string | null;
          status: string;
          token_expires_at: string | null;
          token_hash: string | null;
          token_used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          due_at: string;
          id?: string;
          order_item_id: string;
          prev_token_expires_at?: string | null;
          prev_token_hash?: string | null;
          sent_at?: string | null;
          skip_reason?: string | null;
          status?: string;
          token_expires_at?: string | null;
          token_hash?: string | null;
          token_used_at?: string | null;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          due_at?: string;
          id?: string;
          order_item_id?: string;
          prev_token_expires_at?: string | null;
          prev_token_hash?: string | null;
          sent_at?: string | null;
          skip_reason?: string | null;
          status?: string;
          token_expires_at?: string | null;
          token_hash?: string | null;
          token_used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "review_requests_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "review_requests_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "review_requests_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      review_sweep_cursor: {
        Row: {
          after_at: string | null;
          after_item: string | null;
          id: boolean;
        };
        ComputedFields: never;
        Insert: {
          after_at?: string | null;
          after_item?: string | null;
          id?: boolean;
        };
        Update: {
          after_at?: string | null;
          after_item?: string | null;
          id?: boolean;
        };
        Relationships: [];
      };
      role_actions: {
        Row: {
          action_key: string;
          role_id: string;
        };
        ComputedFields: never;
        Insert: {
          action_key: string;
          role_id: string;
        };
        Update: {
          action_key?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_actions_action_key_fkey";
            columns: ["action_key"];
            isOneToOne: false;
            referencedRelation: "actions";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "role_actions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      role_audit: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: number;
          new_value: Json | null;
          old_value: Json | null;
          role_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          new_value?: Json | null;
          old_value?: Json | null;
          role_id?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          new_value?: Json | null;
          old_value?: Json | null;
          role_id?: string | null;
        };
        Relationships: [];
      };
      roles: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          is_system: boolean;
          key: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_system?: boolean;
          key: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          is_system?: boolean;
          key?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sale_item_costs: {
        Row: {
          cost_cents: number | null;
          quality: string;
          sale_item_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cost_cents?: number | null;
          quality: string;
          sale_item_id: string;
          updated_at?: string;
        };
        Update: {
          cost_cents?: number | null;
          quality?: string;
          sale_item_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_item_costs_sale_item_id_fkey";
            columns: ["sale_item_id"];
            isOneToOne: true;
            referencedRelation: "sale_items";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_items: {
        Row: {
          category_id: string | null;
          collection_id: string | null;
          description: string;
          discount_cents: number;
          id: string;
          line_no: number;
          offer: string;
          order_item_id: string | null;
          quantity: number;
          sale_id: string;
          sku: string;
          stock_item_id: string | null;
          unit_price_cents: number;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          collection_id?: string | null;
          description: string;
          discount_cents?: number;
          id?: string;
          line_no: number;
          offer: string;
          order_item_id?: string | null;
          quantity: number;
          sale_id: string;
          sku: string;
          stock_item_id?: string | null;
          unit_price_cents: number;
          variant_id?: string | null;
        };
        Update: {
          category_id?: string | null;
          collection_id?: string | null;
          description?: string;
          discount_cents?: number;
          id?: string;
          line_no?: number;
          offer?: string;
          order_item_id?: string | null;
          quantity?: number;
          sale_id?: string;
          sku?: string;
          stock_item_id?: string | null;
          unit_price_cents?: number;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sale_items_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "sale_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_item_costs_calc";
            referencedColumns: ["order_item_id"];
          },
          {
            foreignKeyName: "sale_items_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_margin";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_totals";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "sale_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_return_items: {
        Row: {
          credit_cents: number;
          quantity: number;
          return_id: string;
          sale_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          credit_cents: number;
          quantity: number;
          return_id: string;
          sale_item_id: string;
        };
        Update: {
          credit_cents?: number;
          quantity?: number;
          return_id?: string;
          sale_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_return_items_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "sale_returns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_return_items_sale_item_id_fkey";
            columns: ["sale_item_id"];
            isOneToOne: false;
            referencedRelation: "sale_items";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_returns: {
        Row: {
          created_at: string;
          created_by: string | null;
          credit_cents: number;
          id: string;
          idempotency_key: string | null;
          reason: string;
          restocked: boolean;
          sale_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          credit_cents: number;
          id?: string;
          idempotency_key?: string | null;
          reason: string;
          restocked?: boolean;
          sale_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          credit_cents?: number;
          id?: string;
          idempotency_key?: string | null;
          reason?: string;
          restocked?: boolean;
          sale_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_returns_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_margin";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "sale_returns_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sale_totals";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "sale_returns_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      sales: {
        Row: {
          channel: string;
          channel_ref: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          customer_id: string | null;
          discount_cents: number;
          fair_id: string | null;
          id: string;
          idempotency_key: string | null;
          number: string;
          order_id: string | null;
          pos_session_id: string | null;
          receivable_id: string | null;
          sale_date: string;
          shipping_cents: number;
          status: string;
          subtotal_cents: number;
          tax_cents: number;
          total_cents: number;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
          zero_reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          channel: string;
          channel_ref?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          customer_id?: string | null;
          discount_cents?: number;
          fair_id?: string | null;
          id?: string;
          idempotency_key?: string | null;
          number?: string;
          order_id?: string | null;
          pos_session_id?: string | null;
          receivable_id?: string | null;
          sale_date?: string;
          shipping_cents?: number;
          status?: string;
          subtotal_cents?: number;
          tax_cents?: number;
          total_cents?: number;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          zero_reason?: string | null;
        };
        Update: {
          channel?: string;
          channel_ref?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          customer_id?: string | null;
          discount_cents?: number;
          fair_id?: string | null;
          id?: string;
          idempotency_key?: string | null;
          number?: string;
          order_id?: string | null;
          pos_session_id?: string | null;
          receivable_id?: string | null;
          sale_date?: string;
          shipping_cents?: number;
          status?: string;
          subtotal_cents?: number;
          tax_cents?: number;
          total_cents?: number;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
          zero_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_channel_fkey";
            columns: ["channel"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "sales_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "sales_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "sales_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "sales_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "sales_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "sales_pos_session_id_fkey";
            columns: ["pos_session_id"];
            isOneToOne: false;
            referencedRelation: "pos_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "sales_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "sales_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "sales_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_channels: {
        Row: {
          active: boolean;
          key: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          key: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          active?: boolean;
          key?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      shop_analytics_daily: {
        Row: {
          country_code: string;
          day: string;
          event: string;
          language: string;
          product_id: string | null;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          country_code: string;
          day: string;
          event: string;
          language?: string;
          product_id?: string | null;
          total?: number;
        };
        Update: {
          country_code?: string;
          day?: string;
          event?: string;
          language?: string;
          product_id?: string | null;
          total?: number;
        };
        Relationships: [];
      };
      shop_bag_country_daily: {
        Row: {
          country_code: string;
          day: string;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          country_code: string;
          day: string;
          total?: number;
        };
        Update: {
          country_code?: string;
          day?: string;
          total?: number;
        };
        Relationships: [];
      };
      shop_cart_handles: {
        Row: {
          cart_id: string;
          created_at: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          cart_id: string;
          created_at?: string;
          token_hash: string;
        };
        Update: {
          cart_id?: string;
          created_at?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shop_cart_handles_cart_id_fkey";
            columns: ["cart_id"];
            isOneToOne: false;
            referencedRelation: "shop_carts";
            referencedColumns: ["id"];
          },
        ];
      };
      shop_cart_items: {
        Row: {
          added_price_cents: number;
          added_price_revision: number;
          cart_id: string;
          created_at: string;
          quantity: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_price_cents: number;
          added_price_revision: number;
          cart_id: string;
          created_at?: string;
          quantity: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          added_price_cents?: number;
          added_price_revision?: number;
          cart_id?: string;
          created_at?: string;
          quantity?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shop_cart_items_cart_id_fkey";
            columns: ["cart_id"];
            isOneToOne: false;
            referencedRelation: "shop_carts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_cart_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      shop_carts: {
        Row: {
          account_id: string | null;
          country_code: string;
          created_at: string;
          currency: string;
          expires_at: string;
          id: string;
          last_seen_at: string;
          market_id: string;
          region: string | null;
          revision: number;
          ship_country: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          country_code: string;
          created_at?: string;
          currency: string;
          expires_at: string;
          id?: string;
          last_seen_at?: string;
          market_id: string;
          region?: string | null;
          revision?: number;
          ship_country?: string | null;
          token_hash: string;
        };
        Update: {
          account_id?: string | null;
          country_code?: string;
          created_at?: string;
          currency?: string;
          expires_at?: string;
          id?: string;
          last_seen_at?: string;
          market_id?: string;
          region?: string | null;
          revision?: number;
          ship_country?: string | null;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shop_carts_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_carts_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "shop_carts_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
        ];
      };
      shop_checkouts: {
        Row: {
          account_id: string | null;
          below_floor: boolean;
          cart_id: string | null;
          client_ip_hash: string | null;
          created_at: string;
          currency: string;
          customer_email: string;
          customer_name: string;
          customer_phone: string | null;
          duty_estimate_cents: number | null;
          eta_max_days: number | null;
          eta_min_days: number | null;
          expires_at: string;
          id: string;
          idempotency_key: string;
          lines: NonNullable<Json>;
          locale: string;
          market_id: string;
          order_id: string | null;
          paid_at: string | null;
          request_hash: string | null;
          scrubbed_at: string | null;
          ship_to: NonNullable<Json>;
          shipment_method: string | null;
          shipping_cents: number;
          shipping_eta_max: number | null;
          shipping_eta_min: number | null;
          shipping_live_quote_id: number | null;
          shipping_options: Json | null;
          shipping_quote_ids: number[] | null;
          shipping_quotes_valid_until: string | null;
          shipping_rate_id: string | null;
          state: string;
          subtotal_cents: number;
          tax_cents: number;
          tax_included: boolean;
          terms_accepted_at: string;
          terms_version_id: string;
          total_cents: number;
          updated_at: string;
          shop_checkout_order_payload: Json | null;
        };
        ComputedFields: "shop_checkout_order_payload";
        Insert: {
          account_id?: string | null;
          below_floor?: boolean;
          cart_id?: string | null;
          client_ip_hash?: string | null;
          created_at?: string;
          currency: string;
          customer_email: string;
          customer_name: string;
          customer_phone?: string | null;
          duty_estimate_cents?: number | null;
          eta_max_days?: number | null;
          eta_min_days?: number | null;
          expires_at: string;
          id?: string;
          idempotency_key: string;
          lines: NonNullable<Json>;
          locale: string;
          market_id: string;
          order_id?: string | null;
          paid_at?: string | null;
          request_hash?: string | null;
          scrubbed_at?: string | null;
          ship_to: NonNullable<Json>;
          shipment_method?: string | null;
          shipping_cents: number;
          shipping_eta_max?: number | null;
          shipping_eta_min?: number | null;
          shipping_live_quote_id?: number | null;
          shipping_options?: Json | null;
          shipping_quote_ids?: number[] | null;
          shipping_quotes_valid_until?: string | null;
          shipping_rate_id?: string | null;
          state?: string;
          subtotal_cents: number;
          tax_cents: number;
          tax_included: boolean;
          terms_accepted_at: string;
          terms_version_id: string;
          total_cents: number;
          updated_at?: string;
        };
        Update: {
          account_id?: string | null;
          below_floor?: boolean;
          cart_id?: string | null;
          client_ip_hash?: string | null;
          created_at?: string;
          currency?: string;
          customer_email?: string;
          customer_name?: string;
          customer_phone?: string | null;
          duty_estimate_cents?: number | null;
          eta_max_days?: number | null;
          eta_min_days?: number | null;
          expires_at?: string;
          id?: string;
          idempotency_key?: string;
          lines?: NonNullable<Json>;
          locale?: string;
          market_id?: string;
          order_id?: string | null;
          paid_at?: string | null;
          request_hash?: string | null;
          scrubbed_at?: string | null;
          ship_to?: NonNullable<Json>;
          shipment_method?: string | null;
          shipping_cents?: number;
          shipping_eta_max?: number | null;
          shipping_eta_min?: number | null;
          shipping_live_quote_id?: number | null;
          shipping_options?: Json | null;
          shipping_quote_ids?: number[] | null;
          shipping_quotes_valid_until?: string | null;
          shipping_rate_id?: string | null;
          state?: string;
          subtotal_cents?: number;
          tax_cents?: number;
          tax_included?: boolean;
          terms_accepted_at?: string;
          terms_version_id?: string;
          total_cents?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shop_checkouts_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_checkouts_cart_id_fkey";
            columns: ["cart_id"];
            isOneToOne: false;
            referencedRelation: "shop_carts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_checkouts_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "shop_checkouts_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_checkouts_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_checkouts_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_checkouts_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_checkouts_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_checkouts_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_checkouts_shipping_live_quote_id_fkey";
            columns: ["shipping_live_quote_id"];
            isOneToOne: false;
            referencedRelation: "shop_shipping_quotes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_checkouts_shipping_rate_id_fkey";
            columns: ["shipping_rate_id"];
            isOneToOne: false;
            referencedRelation: "market_shipping_rates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_checkouts_terms_version_id_fkey";
            columns: ["terms_version_id"];
            isOneToOne: false;
            referencedRelation: "legal_document_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      shop_client_event_daily: {
        Row: {
          collection_id: string | null;
          country_code: string;
          day: string;
          event: string;
          language: string;
          origin: string;
          product_id: string | null;
          rule_version: number;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          collection_id?: string | null;
          country_code: string;
          day: string;
          event: string;
          language?: string;
          origin?: string;
          product_id?: string | null;
          rule_version: number;
          total?: number;
        };
        Update: {
          collection_id?: string | null;
          country_code?: string;
          day?: string;
          event?: string;
          language?: string;
          origin?: string;
          product_id?: string | null;
          rule_version?: number;
          total?: number;
        };
        Relationships: [];
      };
      shop_economics_log: {
        Row: {
          actor_id: string | null;
          created_at: string;
          currency: string | null;
          field: string;
          id: number;
          new_value: number | null;
          old_value: number | null;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          currency?: string | null;
          field: string;
          id?: never;
          new_value?: number | null;
          old_value?: number | null;
          reason: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          currency?: string | null;
          field?: string;
          id?: never;
          new_value?: number | null;
          old_value?: number | null;
          reason?: string;
        };
        Relationships: [];
      };
      shop_funnel_events: {
        Row: {
          country_code: string | null;
          created_at: string;
          event: string;
          id: number;
          locale: string | null;
          visitor_hash: string | null;
        };
        ComputedFields: never;
        Insert: {
          country_code?: string | null;
          created_at?: string;
          event: string;
          id?: never;
          locale?: string | null;
          visitor_hash?: string | null;
        };
        Update: {
          country_code?: string | null;
          created_at?: string;
          event?: string;
          id?: never;
          locale?: string | null;
          visitor_hash?: string | null;
        };
        Relationships: [];
      };
      shop_invoices: {
        Row: {
          created_at: string;
          created_by: string | null;
          credits_invoice_id: string | null;
          document_attachment_id: string;
          id: string;
          issued_at: string;
          issuer_ref: string;
          kind: string;
          number: string;
          order_id: string;
          series: string;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          credits_invoice_id?: string | null;
          document_attachment_id: string;
          id?: string;
          issued_at: string;
          issuer_ref: string;
          kind?: string;
          number: string;
          order_id: string;
          series?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          credits_invoice_id?: string | null;
          document_attachment_id?: string;
          id?: string;
          issued_at?: string;
          issuer_ref?: string;
          kind?: string;
          number?: string;
          order_id?: string;
          series?: string;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "shop_invoices_credits_fkey";
            columns: ["credits_invoice_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "shop_invoices";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "shop_invoices_document_fkey";
            columns: ["document_attachment_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "order_attachments";
            referencedColumns: ["id", "order_id"];
          },
          {
            foreignKeyName: "shop_invoices_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_invoices_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_invoices_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_invoices_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_invoices_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      shop_margin_floors: {
        Row: {
          currency: string;
          min_cents: number;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          currency: string;
          min_cents: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          currency?: string;
          min_cents?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "shop_margin_floors_currency_fkey";
            columns: ["currency"];
            isOneToOne: true;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      shop_order_before_payment_log: {
        Row: {
          actor_id: string | null;
          created_at: string;
          enabled: boolean;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          enabled: boolean;
          id?: never;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          enabled?: boolean;
          id?: never;
        };
        Relationships: [];
      };
      shop_pause_log: {
        Row: {
          actor_id: string | null;
          created_at: string;
          id: number;
          paused: boolean;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          paused: boolean;
          reason: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          paused?: boolean;
          reason?: string;
        };
        Relationships: [];
      };
      shop_render_city_daily: {
        Row: {
          actor: string;
          cities: NonNullable<Json>;
          country_code: string;
          day: string;
          rule_version: number;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          cities?: NonNullable<Json>;
          country_code: string;
          day: string;
          rule_version: number;
        };
        Update: {
          actor?: string;
          cities?: NonNullable<Json>;
          country_code?: string;
          day?: string;
          rule_version?: number;
        };
        Relationships: [];
      };
      shop_render_daily: {
        Row: {
          actor: string;
          country_code: string;
          day: string;
          kind: string;
          language: string;
          ref_host: string;
          rule_version: number;
          source_class: string;
          total: number;
          utm_medium: string;
          utm_source: string;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          country_code: string;
          day: string;
          kind: string;
          language?: string;
          ref_host?: string;
          rule_version: number;
          source_class: string;
          total?: number;
          utm_medium?: string;
          utm_source?: string;
        };
        Update: {
          actor?: string;
          country_code?: string;
          day?: string;
          kind?: string;
          language?: string;
          ref_host?: string;
          rule_version?: number;
          source_class?: string;
          total?: number;
          utm_medium?: string;
          utm_source?: string;
        };
        Relationships: [];
      };
      shop_render_item_daily: {
        Row: {
          actor: string;
          collection_id: string | null;
          day: string;
          kind: string;
          product_id: string | null;
          rule_version: number;
          total: number;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          collection_id?: string | null;
          day: string;
          kind: string;
          product_id?: string | null;
          rule_version: number;
          total?: number;
        };
        Update: {
          actor?: string;
          collection_id?: string | null;
          day?: string;
          kind?: string;
          product_id?: string | null;
          rule_version?: number;
          total?: number;
        };
        Relationships: [];
      };
      shop_settings: {
        Row: {
          account_code_max_attempts: number;
          account_code_ttl_minutes: number;
          account_max_codes_per_email_day: number;
          account_max_codes_per_ip_day: number;
          account_max_failures_global_hour: number;
          account_max_failures_per_day: number;
          account_max_failures_per_email_day: number;
          account_password_lock_minutes: number;
          account_password_max_failures: number;
          account_session_idle_days: number;
          account_session_max_days: number;
          account_step_up_minutes: number;
          analytics_city_enabled: boolean;
          analytics_client_enabled: boolean;
          analytics_render_enabled: boolean;
          cart_ttl_days: number;
          checkout_retention_active: boolean;
          checkout_retention_days: number;
          checkout_ttl_minutes: number;
          customer_cancellation_enabled: boolean;
          customer_invoices_enabled: boolean;
          daily_order_cap: number | null;
          funnel_retention_days: number;
          invoice_required_to_release: boolean;
          max_cart_lines: number;
          max_quantity_per_item: number;
          order_before_payment_enabled: boolean;
          pii_retention_days: number | null;
          pii_retention_months: number | null;
          pod_auto_send: boolean;
          previous_price_display: boolean;
          singleton: boolean;
          store_paused: boolean;
          tracking_code_ttl_minutes: number;
          tracking_max_attempts: number;
          tracking_max_failures_per_day: number;
          updated_at: string;
          updated_by: string | null;
          version: number;
          waitlist_daily_cap: number;
          waitlist_retention_days: number | null;
          waitlist_unconfirmed_days: number;
          weekly_order_cap: number | null;
          weekly_order_cap_active: boolean;
          weekly_order_cap_default: number;
        };
        ComputedFields: never;
        Insert: {
          account_code_max_attempts?: number;
          account_code_ttl_minutes?: number;
          account_max_codes_per_email_day?: number;
          account_max_codes_per_ip_day?: number;
          account_max_failures_global_hour?: number;
          account_max_failures_per_day?: number;
          account_max_failures_per_email_day?: number;
          account_password_lock_minutes?: number;
          account_password_max_failures?: number;
          account_session_idle_days?: number;
          account_session_max_days?: number;
          account_step_up_minutes?: number;
          analytics_city_enabled?: boolean;
          analytics_client_enabled?: boolean;
          analytics_render_enabled?: boolean;
          cart_ttl_days?: number;
          checkout_retention_active?: boolean;
          checkout_retention_days?: number;
          checkout_ttl_minutes?: number;
          customer_cancellation_enabled?: boolean;
          customer_invoices_enabled?: boolean;
          daily_order_cap?: number | null;
          funnel_retention_days?: number;
          invoice_required_to_release?: boolean;
          max_cart_lines?: number;
          max_quantity_per_item?: number;
          order_before_payment_enabled?: boolean;
          pii_retention_days?: number | null;
          pii_retention_months?: number | null;
          pod_auto_send?: boolean;
          previous_price_display?: boolean;
          singleton?: boolean;
          store_paused?: boolean;
          tracking_code_ttl_minutes?: number;
          tracking_max_attempts?: number;
          tracking_max_failures_per_day?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          waitlist_daily_cap?: number;
          waitlist_retention_days?: number | null;
          waitlist_unconfirmed_days?: number;
          weekly_order_cap?: number | null;
          weekly_order_cap_active?: boolean;
          weekly_order_cap_default?: number;
        };
        Update: {
          account_code_max_attempts?: number;
          account_code_ttl_minutes?: number;
          account_max_codes_per_email_day?: number;
          account_max_codes_per_ip_day?: number;
          account_max_failures_global_hour?: number;
          account_max_failures_per_day?: number;
          account_max_failures_per_email_day?: number;
          account_password_lock_minutes?: number;
          account_password_max_failures?: number;
          account_session_idle_days?: number;
          account_session_max_days?: number;
          account_step_up_minutes?: number;
          analytics_city_enabled?: boolean;
          analytics_client_enabled?: boolean;
          analytics_render_enabled?: boolean;
          cart_ttl_days?: number;
          checkout_retention_active?: boolean;
          checkout_retention_days?: number;
          checkout_ttl_minutes?: number;
          customer_cancellation_enabled?: boolean;
          customer_invoices_enabled?: boolean;
          daily_order_cap?: number | null;
          funnel_retention_days?: number;
          invoice_required_to_release?: boolean;
          max_cart_lines?: number;
          max_quantity_per_item?: number;
          order_before_payment_enabled?: boolean;
          pii_retention_days?: number | null;
          pii_retention_months?: number | null;
          pod_auto_send?: boolean;
          previous_price_display?: boolean;
          singleton?: boolean;
          store_paused?: boolean;
          tracking_code_ttl_minutes?: number;
          tracking_max_attempts?: number;
          tracking_max_failures_per_day?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          waitlist_daily_cap?: number;
          waitlist_retention_days?: number | null;
          waitlist_unconfirmed_days?: number;
          weekly_order_cap?: number | null;
          weekly_order_cap_active?: boolean;
          weekly_order_cap_default?: number;
        };
        Relationships: [];
      };
      shop_shipping_quotes: {
        Row: {
          batch_id: string;
          below_floor: boolean;
          cart_hash: string;
          cart_id: string;
          country_code: string;
          created_at: string;
          currency: string;
          eta_max: number | null;
          eta_min: number | null;
          expires_at: string;
          id: number;
          items_cents: number;
          line_items: NonNullable<Json>;
          market_id: string;
          method: string;
          method_name: string | null;
          postal_hash: string | null;
          provider: string;
          quote_ref: string | null;
          rank: number;
          shipping_cents: number;
        };
        ComputedFields: never;
        Insert: {
          batch_id: string;
          below_floor?: boolean;
          cart_hash: string;
          cart_id: string;
          country_code: string;
          created_at?: string;
          currency: string;
          eta_max?: number | null;
          eta_min?: number | null;
          expires_at: string;
          id?: never;
          items_cents: number;
          line_items: NonNullable<Json>;
          market_id: string;
          method: string;
          method_name?: string | null;
          postal_hash?: string | null;
          provider: string;
          quote_ref?: string | null;
          rank: number;
          shipping_cents: number;
        };
        Update: {
          batch_id?: string;
          below_floor?: boolean;
          cart_hash?: string;
          cart_id?: string;
          country_code?: string;
          created_at?: string;
          currency?: string;
          eta_max?: number | null;
          eta_min?: number | null;
          expires_at?: string;
          id?: never;
          items_cents?: number;
          line_items?: NonNullable<Json>;
          market_id?: string;
          method?: string;
          method_name?: string | null;
          postal_hash?: string | null;
          provider?: string;
          quote_ref?: string | null;
          rank?: number;
          shipping_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "shop_shipping_quotes_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "shop_shipping_quotes_market_id_fkey";
            columns: ["market_id"];
            isOneToOne: false;
            referencedRelation: "markets";
            referencedColumns: ["id"];
          },
        ];
      };
      shop_tracking_codes: {
        Row: {
          attempts: number;
          code_hash: string;
          created_at: string;
          email_norm: string;
          expires_at: string;
          id: string;
          order_id: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code_hash: string;
          created_at?: string;
          email_norm: string;
          expires_at: string;
          id?: string;
          order_id: string;
          used_at?: string | null;
        };
        Update: {
          attempts?: number;
          code_hash?: string;
          created_at?: string;
          email_norm?: string;
          expires_at?: string;
          id?: string;
          order_id?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "shop_tracking_codes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_tracking_codes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_tracking_codes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shop_tracking_codes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "shop_tracking_codes_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      shop_waitlist: {
        Row: {
          confirm_token_hash: string;
          confirmed_at: string | null;
          consent_text_version: string;
          consented_at: string;
          country_code: string;
          created_at: string;
          email_norm: string;
          id: string;
          last_mail_at: string | null;
          locale: string;
          mail_count: number;
        };
        ComputedFields: never;
        Insert: {
          confirm_token_hash: string;
          confirmed_at?: string | null;
          consent_text_version: string;
          consented_at?: string;
          country_code: string;
          created_at?: string;
          email_norm: string;
          id?: string;
          last_mail_at?: string | null;
          locale: string;
          mail_count?: number;
        };
        Update: {
          confirm_token_hash?: string;
          confirmed_at?: string | null;
          consent_text_version?: string;
          consented_at?: string;
          country_code?: string;
          created_at?: string;
          email_norm?: string;
          id?: string;
          last_mail_at?: string | null;
          locale?: string;
          mail_count?: number;
        };
        Relationships: [];
      };
      site_blocks: {
        Row: {
          anchor: string | null;
          appearance: NonNullable<Json>;
          component: string;
          content: NonNullable<Json>;
          id: string;
          name: string | null;
          schema_version: number;
          scope: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          anchor?: string | null;
          appearance?: NonNullable<Json>;
          component: string;
          content: NonNullable<Json>;
          id?: string;
          name?: string | null;
          schema_version?: number;
          scope?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          anchor?: string | null;
          appearance?: NonNullable<Json>;
          component?: string;
          content?: NonNullable<Json>;
          id?: string;
          name?: string | null;
          schema_version?: number;
          scope?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [];
      };
      site_category_content_blocks: {
        Row: {
          block_id: string;
          category_id: string;
          kind: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          block_id: string;
          category_id: string;
          kind: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          block_id?: string;
          category_id?: string;
          kind?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "site_category_content_blocks_block_id_kind_fkey";
            columns: ["block_id", "kind"];
            isOneToOne: false;
            referencedRelation: "site_content_blocks";
            referencedColumns: ["id", "kind"];
          },
          {
            foreignKeyName: "site_category_content_blocks_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      site_collection_listings: {
        Row: {
          accent: string | null;
          collection_id: string;
          cover_version_id: string | null;
          description: NonNullable<Json>;
          featured: boolean;
          published: boolean;
          sort_order: number;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          accent?: string | null;
          collection_id: string;
          cover_version_id?: string | null;
          description?: NonNullable<Json>;
          featured?: boolean;
          published?: boolean;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          accent?: string | null;
          collection_id?: string;
          cover_version_id?: string | null;
          description?: NonNullable<Json>;
          featured?: boolean;
          published?: boolean;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "site_collection_listings_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: true;
            referencedRelation: "collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_collection_listings_cover_version_id_fkey";
            columns: ["cover_version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      site_content_blocks: {
        Row: {
          body: NonNullable<Json>;
          created_at: string;
          id: string;
          image_alt: NonNullable<Json>;
          image_version_id: string | null;
          kind: string;
          name: string;
          title: Json | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          body: NonNullable<Json>;
          created_at?: string;
          id?: string;
          image_alt?: NonNullable<Json>;
          image_version_id?: string | null;
          kind: string;
          name: string;
          title?: Json | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          body?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          image_alt?: NonNullable<Json>;
          image_version_id?: string | null;
          kind?: string;
          name?: string;
          title?: Json | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "site_content_blocks_image_version_id_fkey";
            columns: ["image_version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      site_custom_requests: {
        Row: {
          created_at: string;
          customer_id: string | null;
          email: string | null;
          handled_at: string | null;
          handled_by: string | null;
          id: string;
          internal_note: string | null;
          language: string;
          message: string;
          name: string;
          number: number;
          order_id: string | null;
          phone: string | null;
          print_ref: string | null;
          status: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          customer_id?: string | null;
          email?: string | null;
          handled_at?: string | null;
          handled_by?: string | null;
          id?: string;
          internal_note?: string | null;
          language?: string;
          message: string;
          name: string;
          number?: never;
          order_id?: string | null;
          phone?: string | null;
          print_ref?: string | null;
          status?: string;
          version?: number;
        };
        Update: {
          created_at?: string;
          customer_id?: string | null;
          email?: string | null;
          handled_at?: string | null;
          handled_by?: string | null;
          id?: string;
          internal_note?: string | null;
          language?: string;
          message?: string;
          name?: string;
          number?: never;
          order_id?: string | null;
          phone?: string | null;
          print_ref?: string | null;
          status?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "site_custom_requests_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_custom_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "site_custom_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "site_custom_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_custom_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "site_custom_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      site_fair_listings: {
        Row: {
          fair_id: string;
          note: NonNullable<Json>;
          place: string | null;
          published: boolean;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          fair_id: string;
          note?: NonNullable<Json>;
          place?: string | null;
          published?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          fair_id?: string;
          note?: NonNullable<Json>;
          place?: string | null;
          published?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "site_fair_listings_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: true;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
        ];
      };
      site_layouts: {
        Row: {
          component: string;
          content: NonNullable<Json>;
          created_at: string;
          id: string;
          is_default: boolean;
          name: string;
          region: string;
          schema_version: number;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          component: string;
          content: NonNullable<Json>;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name: string;
          region: string;
          schema_version?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          component?: string;
          content?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name?: string;
          region?: string;
          schema_version?: number;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [];
      };
      site_media_publications: {
        Row: {
          height: number;
          large_key: string;
          large_url: string;
          published_at: string;
          published_by: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          small_key: string;
          small_url: string;
          status: string;
          version_id: string;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          height: number;
          large_key: string;
          large_url: string;
          published_at?: string;
          published_by?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          small_key: string;
          small_url: string;
          status?: string;
          version_id: string;
          width: number;
        };
        Update: {
          height?: number;
          large_key?: string;
          large_url?: string;
          published_at?: string;
          published_by?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          small_key?: string;
          small_url?: string;
          status?: string;
          version_id?: string;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: "site_media_publications_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: true;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      site_menu_items: {
        Row: {
          id: string;
          label: NonNullable<Json>;
          link: NonNullable<Json>;
          menu_id: string;
          parent_id: string | null;
          sort_order: number;
          visible: boolean;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          label: NonNullable<Json>;
          link: NonNullable<Json>;
          menu_id: string;
          parent_id?: string | null;
          sort_order: number;
          visible?: boolean;
        };
        Update: {
          id?: string;
          label?: NonNullable<Json>;
          link?: NonNullable<Json>;
          menu_id?: string;
          parent_id?: string | null;
          sort_order?: number;
          visible?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "site_menu_items_menu_id_fkey";
            columns: ["menu_id"];
            isOneToOne: false;
            referencedRelation: "site_menus";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_menu_items_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "site_menu_items";
            referencedColumns: ["id"];
          },
        ];
      };
      site_menus: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [];
      };
      site_page_blocks: {
        Row: {
          block_id: string;
          page_id: string;
          sort_order: number;
          visible: boolean;
        };
        ComputedFields: never;
        Insert: {
          block_id: string;
          page_id: string;
          sort_order: number;
          visible?: boolean;
        };
        Update: {
          block_id?: string;
          page_id?: string;
          sort_order?: number;
          visible?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "site_page_blocks_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "site_blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_page_blocks_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "site_pages";
            referencedColumns: ["id"];
          },
        ];
      };
      site_pages: {
        Row: {
          created_at: string;
          footer_id: string | null;
          header_id: string | null;
          id: string;
          marked: boolean;
          parent_id: string | null;
          seo: NonNullable<Json>;
          slug: NonNullable<Json>;
          sort_order: number;
          system_key: string | null;
          title: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          footer_id?: string | null;
          header_id?: string | null;
          id?: string;
          marked?: boolean;
          parent_id?: string | null;
          seo?: NonNullable<Json>;
          slug: NonNullable<Json>;
          sort_order?: number;
          system_key?: string | null;
          title: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          footer_id?: string | null;
          header_id?: string | null;
          id?: string;
          marked?: boolean;
          parent_id?: string | null;
          seo?: NonNullable<Json>;
          slug?: NonNullable<Json>;
          sort_order?: number;
          system_key?: string | null;
          title?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "site_pages_footer_id_fkey";
            columns: ["footer_id"];
            isOneToOne: false;
            referencedRelation: "site_layouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_pages_header_id_fkey";
            columns: ["header_id"];
            isOneToOne: false;
            referencedRelation: "site_layouts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_pages_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "site_pages";
            referencedColumns: ["id"];
          },
        ];
      };
      site_product_listings: {
        Row: {
          alt: NonNullable<Json>;
          description: NonNullable<Json>;
          featured: boolean;
          image_version_id: string | null;
          product_id: string;
          published: boolean;
          show_price: boolean;
          sort_order: number;
          text: NonNullable<Json>;
          title: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          alt?: NonNullable<Json>;
          description?: NonNullable<Json>;
          featured?: boolean;
          image_version_id?: string | null;
          product_id: string;
          published?: boolean;
          show_price?: boolean;
          sort_order?: number;
          text?: NonNullable<Json>;
          title?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          alt?: NonNullable<Json>;
          description?: NonNullable<Json>;
          featured?: boolean;
          image_version_id?: string | null;
          product_id?: string;
          published?: boolean;
          show_price?: boolean;
          sort_order?: number;
          text?: NonNullable<Json>;
          title?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "site_product_listings_image_version_id_fkey";
            columns: ["image_version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "site_product_listings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: true;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      site_redirects: {
        Row: {
          created_at: string;
          from_path: string;
          id: string;
          note: string | null;
          status_code: number;
          to_target: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          from_path: string;
          id?: string;
          note?: string | null;
          status_code?: number;
          to_target: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          created_at?: string;
          from_path?: string;
          id?: string;
          note?: string | null;
          status_code?: number;
          to_target?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [];
      };
      site_releases: {
        Row: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          changed: string[];
          id: string;
          live_from: string;
          note: string | null;
          number: number;
          published_at: string;
          published_by: string | null;
          snapshot: NonNullable<Json>;
          source_release_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          changed?: string[];
          id?: string;
          live_from?: string;
          note?: string | null;
          number?: never;
          published_at?: string;
          published_by?: string | null;
          snapshot: NonNullable<Json>;
          source_release_id?: string | null;
        };
        Update: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          changed?: string[];
          id?: string;
          live_from?: string;
          note?: string | null;
          number?: never;
          published_at?: string;
          published_by?: string | null;
          snapshot?: NonNullable<Json>;
          source_release_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "site_releases_source_release_id_fkey";
            columns: ["source_release_id"];
            isOneToOne: false;
            referencedRelation: "site_releases";
            referencedColumns: ["id"];
          },
        ];
      };
      site_settings: {
        Row: {
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: NonNullable<Json>;
          version?: number;
        };
        Update: {
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
          version?: number;
        };
        Relationships: [];
      };
      stock_item_costs: {
        Row: {
          cost_cents: number;
          item_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          cost_cents: number;
          item_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          cost_cents?: number;
          item_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stock_item_costs_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: true;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "stock_item_costs_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: true;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_item_costs_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: true;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_items: {
        Row: {
          alert_cycle: number;
          buy_flagged_at: string | null;
          buy_flagged_by: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          kind: string;
          low_alert: boolean;
          min_quantity: number;
          name: string;
          status: string;
          track_quantity: boolean;
          unit: string;
          updated_at: string;
          updated_by: string | null;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          alert_cycle?: number;
          buy_flagged_at?: string | null;
          buy_flagged_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind: string;
          low_alert?: boolean;
          min_quantity?: number;
          name: string;
          status?: string;
          track_quantity?: boolean;
          unit?: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string | null;
        };
        Update: {
          alert_cycle?: number;
          buy_flagged_at?: string | null;
          buy_flagged_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          low_alert?: boolean;
          min_quantity?: number;
          name?: string;
          status?: string;
          track_quantity?: boolean;
          unit?: string;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stock_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: true;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          counted_quantity: number | null;
          created_at: string;
          created_by: string | null;
          id: string;
          idempotency_key: string | null;
          item_id: string;
          kind: string;
          occurred_at: string;
          origin_id: string | null;
          origin_type: string | null;
          quantity: number;
          reason: string;
          reverses_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          counted_quantity?: number | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          idempotency_key?: string | null;
          item_id: string;
          kind: string;
          occurred_at?: string;
          origin_id?: string | null;
          origin_type?: string | null;
          quantity: number;
          reason: string;
          reverses_id?: string | null;
        };
        Update: {
          counted_quantity?: number | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          idempotency_key?: string | null;
          item_id?: string;
          kind?: string;
          occurred_at?: string;
          origin_id?: string | null;
          origin_type?: string | null;
          quantity?: number;
          reason?: string;
          reverses_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "stock_movements_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_reverses_id_fkey";
            columns: ["reverses_id"];
            isOneToOne: true;
            referencedRelation: "stock_movements";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_reservations: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          item_id: string;
          origin_id: string;
          origin_item_id: string;
          origin_type: string;
          quantity_initial: number;
          quantity_remaining: number;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          item_id: string;
          origin_id: string;
          origin_item_id: string;
          origin_type: string;
          quantity_initial: number;
          quantity_remaining: number;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          item_id?: string;
          origin_id?: string;
          origin_item_id?: string;
          origin_type?: string;
          quantity_initial?: number;
          quantity_remaining?: number;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_reservations_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "stock_reservations_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_reservations_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_items: {
        Row: {
          code: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          last_paid_on: string | null;
          last_price_cents: number | null;
          lead_time_days: number | null;
          min_order_qty: number | null;
          name: string;
          preferred: boolean;
          price_cents: number | null;
          status: string;
          stock_item_id: string | null;
          supplier_id: string;
          unit_factor: number;
          unit_label: string;
          updated_at: string;
          updated_by: string | null;
          url: string | null;
        };
        ComputedFields: never;
        Insert: {
          code?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          last_paid_on?: string | null;
          last_price_cents?: number | null;
          lead_time_days?: number | null;
          min_order_qty?: number | null;
          name: string;
          preferred?: boolean;
          price_cents?: number | null;
          status?: string;
          stock_item_id?: string | null;
          supplier_id: string;
          unit_factor?: number;
          unit_label?: string;
          updated_at?: string;
          updated_by?: string | null;
          url?: string | null;
        };
        Update: {
          code?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          last_paid_on?: string | null;
          last_price_cents?: number | null;
          lead_time_days?: number | null;
          min_order_qty?: number | null;
          name?: string;
          preferred?: boolean;
          price_cents?: number | null;
          status?: string;
          stock_item_id?: string | null;
          supplier_id?: string;
          unit_factor?: number;
          unit_label?: string;
          updated_at?: string;
          updated_by?: string | null;
          url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "supplier_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_items_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          address: string | null;
          contact_name: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          free_shipping_cents: number | null;
          id: string;
          kind: string;
          lead_time_days: number | null;
          min_order_cents: number | null;
          name: string;
          notes: string | null;
          payment_terms_days: number | null;
          phone: string | null;
          status: string;
          tax_id: string | null;
          updated_at: string;
          updated_by: string | null;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          contact_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          free_shipping_cents?: number | null;
          id?: string;
          kind?: string;
          lead_time_days?: number | null;
          min_order_cents?: number | null;
          name: string;
          notes?: string | null;
          payment_terms_days?: number | null;
          phone?: string | null;
          status?: string;
          tax_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
        };
        Update: {
          address?: string | null;
          contact_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          free_shipping_cents?: number | null;
          id?: string;
          kind?: string;
          lead_time_days?: number | null;
          min_order_cents?: number | null;
          name?: string;
          notes?: string | null;
          payment_terms_days?: number | null;
          phone?: string | null;
          status?: string;
          tax_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          website?: string | null;
        };
        Relationships: [];
      };
      support_attachment_purge: {
        Row: {
          attempts: number;
          id: number;
          queued_at: string;
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          id?: never;
          queued_at?: string;
          storage_path: string;
        };
        Update: {
          attempts?: number;
          id?: never;
          queued_at?: string;
          storage_path?: string;
        };
        Relationships: [];
      };
      support_messages: {
        Row: {
          author_kind: string;
          author_user_id: string | null;
          body: string;
          created_at: string;
          id: string;
          redacted_at: string | null;
          ticket_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_kind: string;
          author_user_id?: string | null;
          body: string;
          created_at?: string;
          id?: string;
          redacted_at?: string | null;
          ticket_id: string;
        };
        Update: {
          author_kind?: string;
          author_user_id?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          redacted_at?: string | null;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_messages_author_user_id_fkey";
            columns: ["author_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_messages_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_ticket_attachments: {
        Row: {
          created_at: string;
          id: string;
          message_id: string;
          mime: string;
          original_name: string | null;
          position: number;
          size_bytes: number;
          storage_path: string;
          ticket_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          message_id: string;
          mime: string;
          original_name?: string | null;
          position: number;
          size_bytes: number;
          storage_path: string;
          ticket_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message_id?: string;
          mime?: string;
          original_name?: string | null;
          position?: number;
          size_bytes?: number;
          storage_path?: string;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_attachments_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "support_messages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_ticket_attachments_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_ticket_events: {
        Row: {
          actor_user_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          ticket_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          ticket_id: string;
        };
        Update: {
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_events_actor_user_id_fkey";
            columns: ["actor_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_ticket_events_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_ticket_notes: {
        Row: {
          author_user_id: string | null;
          body: string;
          created_at: string;
          id: string;
          redacted_at: string | null;
          ticket_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_user_id?: string | null;
          body: string;
          created_at?: string;
          id?: string;
          redacted_at?: string | null;
          ticket_id: string;
        };
        Update: {
          author_user_id?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          redacted_at?: string | null;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_notes_author_user_id_fkey";
            columns: ["author_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_ticket_notes_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          account_id: string | null;
          assignee_id: string | null;
          category: string;
          closed_at: string | null;
          created_at: string;
          id: string;
          last_customer_at: string;
          last_staff_at: string | null;
          locale: string;
          number: number;
          order_number: string | null;
          redacted_at: string | null;
          request_kind: string | null;
          status: string;
          subject: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          assignee_id?: string | null;
          category: string;
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          last_customer_at?: string;
          last_staff_at?: string | null;
          locale?: string;
          number?: never;
          order_number?: string | null;
          redacted_at?: string | null;
          request_kind?: string | null;
          status?: string;
          subject: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          account_id?: string | null;
          assignee_id?: string | null;
          category?: string;
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          last_customer_at?: string;
          last_staff_at?: string | null;
          locale?: string;
          number?: never;
          order_number?: string | null;
          redacted_at?: string | null;
          request_kind?: string | null;
          status?: string;
          subject?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "support_tickets_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "customer_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_assignee_id_fkey";
            columns: ["assignee_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      variant_images: {
        Row: {
          alt_text: string | null;
          created_at: string;
          created_by: string | null;
          variant_id: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          alt_text?: string | null;
          created_at?: string;
          created_by?: string | null;
          variant_id: string;
          version_id: string;
        };
        Update: {
          alt_text?: string | null;
          created_at?: string;
          created_by?: string | null;
          variant_id?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "variant_images_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: true;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "variant_images_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "media_versions";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      expense_installment_status: {
        Row: {
          amount_cents: number;
          due_on: string;
          expense_id: string;
          id: string;
          number: number;
          paid_method: string | null;
          paid_on: string | null;
          payment_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "expense_installments_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expense_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_installments_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_overview: {
        Row: {
          amount_cents: number;
          category_id: string | null;
          category_name: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          due_on: string | null;
          id: string;
          nature: string;
          occurred_on: string;
          paid_cents: number;
          reference: string | null;
          settlement: string | null;
          status: string;
          supplier: string | null;
          supplier_id: string | null;
          updated_at: string;
          updated_by: string | null;
          void_reason: string | null;
          voided_at: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "expenses_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "expense_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      fair_packing_status: {
        Row: {
          at_fair: number;
          carried: number;
          customer_returns: number;
          fair_id: string;
          id: string;
          is_carried: boolean;
          is_reserved: boolean;
          lost: number;
          name: string;
          planned_quantity: number;
          reinforced: number;
          returned: number;
          sold: number;
          stock_item_id: string;
          unit: string;
          variant_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "fair_packing_items_fair_id_fkey";
            columns: ["fair_id"];
            isOneToOne: false;
            referencedRelation: "fairs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_packing_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_balances";
            referencedColumns: ["item_id"];
          },
          {
            foreignKeyName: "fair_packing_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fair_packing_items_stock_item_id_fkey";
            columns: ["stock_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_overview";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: true;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      installment_calc: {
        Row: {
          amount_cents: number;
          currency: string | null;
          due_date: string;
          id: string;
          label: string;
          paid_cents: number | null;
          position: number;
          receivable_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
        ];
      };
      installment_status: {
        Row: {
          amount_cents: number;
          due_date: string;
          id: string;
          label: string;
          paid_cents: number | null;
          position: number;
          receivable_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_balances";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_gateway_indicator";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivable_overview";
            referencedColumns: ["receivable_id"];
          },
          {
            foreignKeyName: "payment_installments_receivable_id_fkey";
            columns: ["receivable_id"];
            isOneToOne: false;
            referencedRelation: "receivables";
            referencedColumns: ["id"];
          },
        ];
      };
      media_folder_counts: {
        Row: {
          asset_count: number | null;
          folder_id: string;
        };
        ComputedFields: never;
        Insert: {
          asset_count?: never;
          folder_id?: string | null;
        };
        Update: {
          asset_count?: never;
          folder_id?: string | null;
        };
        Relationships: [];
      };
      media_share_stats: {
        Row: {
          share_id: string;
          views: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "media_share_events_share_id_fkey";
            columns: ["share_id"];
            isOneToOne: false;
            referencedRelation: "media_shares";
            referencedColumns: ["id"];
          },
        ];
      };
      media_usages: {
        Row: {
          asset_id: string | null;
          kind: string | null;
          label: string | null;
          ref_id: string | null;
          version_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      media_virtual_folder_counts: {
        Row: {
          asset_count: number | null;
          virtual_folder_id: string;
        };
        ComputedFields: never;
        Insert: {
          asset_count?: never;
          virtual_folder_id?: string | null;
        };
        Update: {
          asset_count?: never;
          virtual_folder_id?: string | null;
        };
        Relationships: [];
      };
      order_cost_summary: {
        Row: {
          actual_cents: number | null;
          closed_lines: number;
          customer_name: string | null;
          effective_cents: number | null;
          estimate_incomplete: boolean | null;
          estimated_cents: number | null;
          lines: number;
          number: string | null;
          order_id: string;
          quality: string | null;
          status: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      order_item_costs: {
        Row: {
          actual_cents: number | null;
          closed: boolean | null;
          effective_cents: number | null;
          estimated_cents: number | null;
          order_id: string;
          order_item_id: string;
          pending_entries: number;
          quality: string | null;
          quantity: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_item_costs_calc: {
        Row: {
          actual_cents: number | null;
          closed: boolean | null;
          estimated_cents: number | null;
          order_id: string;
          order_item_id: string;
          pending_entries: number;
          quality: string | null;
          quantity: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
        ];
      };
      order_totals: {
        Row: {
          agreed_cents: number | null;
          charges_cents: number;
          currency: string;
          current_cents: number | null;
          order_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "orders_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      pod_cost_quotes_current: {
        Row: {
          country_code: string;
          currency: string;
          environment: string;
          eta_max_days: number | null;
          eta_min_days: number | null;
          id: number;
          link_id: string;
          product_cents: number | null;
          product_uid: string;
          provider: string;
          quote_ref: string | null;
          quoted_at: string;
          region: string | null;
          shipment_method: string | null;
          shipping_cents: number | null;
          source: string;
          valid_until: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "pod_cost_quotes_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_cost_quotes_link_id_fkey";
            columns: ["link_id"];
            isOneToOne: false;
            referencedRelation: "pod_variant_links";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pod_cost_quotes_provider_fkey";
            columns: ["provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_cost_quotes_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_overview: {
        Row: {
          cancel_reason: string | null;
          created_at: string;
          effective_status: string | null;
          expected_on: string | null;
          id: string;
          line_count: number;
          notes: string | null;
          number: string;
          open_lines: number;
          ordered_on: string | null;
          overdue: boolean | null;
          placed_via: string | null;
          received_lines: number;
          shipping_cents: number;
          status: string;
          supplier_id: string;
          supplier_name: string;
          supplier_ref: string | null;
          total_cents: number | null;
          version: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "purchases_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      receivable_balances: {
        Row: {
          currency: string;
          customer_id: string | null;
          due_cents: number | null;
          next_due_date: string | null;
          order_id: string | null;
          overdue: boolean | null;
          receivable_id: string;
          received_cents: number;
          sale_id: string | null;
          status: string | null;
          to_collect_cents: number | null;
          to_refund_cents: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "receivables_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "receivables_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sale_margin";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sale_totals";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      receivable_gateway_indicator: {
        Row: {
          indicator: string | null;
          lost_disputes: number;
          open_disputes: number;
          open_exceptions: number;
          open_refund_cents: number;
          open_refunds: number;
          receivable_id: string;
          session_amount_cents: number | null;
          session_currency: string | null;
          session_expires_at: string | null;
          session_id: string | null;
          session_provider: string | null;
          session_state: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "payment_sessions_currency_fkey";
            columns: ["session_currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      receivable_overview: {
        Row: {
          channel: string | null;
          currency: string;
          customer_id: string | null;
          customer_name: string | null;
          due_cents: number | null;
          next_due_date: string | null;
          order_id: string | null;
          order_number: string | null;
          overdue: boolean | null;
          receivable_id: string;
          received_cents: number;
          sale_id: string | null;
          sale_number: string | null;
          sale_status: string | null;
          status: string | null;
          to_collect_cents: number | null;
          to_refund_cents: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "receivables_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "receivables_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_cost_summary";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order_totals";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_order_overview";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "shop_orders_without_invoice";
            referencedColumns: ["order_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sale_margin";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sale_totals";
            referencedColumns: ["sale_id"];
          },
          {
            foreignKeyName: "receivables_sale_fk";
            columns: ["sale_id"];
            isOneToOne: true;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_channel_fkey";
            columns: ["channel"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["key"];
          },
        ];
      };
      sale_margin: {
        Row: {
          channel: string;
          cost_cents: number | null;
          cost_currency: string | null;
          currency: string;
          margin_cents: number | null;
          net_cents: number | null;
          number: string;
          provisional: boolean | null;
          sale_date: string;
          sale_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "sales_channel_fkey";
            columns: ["channel"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "sales_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      sale_totals: {
        Row: {
          currency: string;
          net_cents: number | null;
          returned_cents: number;
          sale_id: string;
          tax_cents: number;
          total_cents: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "sales_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      shop_order_overview: {
        Row: {
          country_code: string | null;
          currency: string;
          order_id: string;
          order_number: string | null;
          order_status: string;
          order_version: number;
          paid: boolean;
          pod_attempt_no: number | null;
          pod_external_id: string | null;
          pod_provider: string | null;
          pod_state: string | null;
          ready_auto: boolean | null;
          ready_manual: boolean | null;
          send_blockers: string[] | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "orders_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pod_orders_provider_fkey";
            columns: ["pod_provider"];
            isOneToOne: false;
            referencedRelation: "pod_providers";
            referencedColumns: ["code"];
          },
        ];
      };
      shop_orders_without_invoice: {
        Row: {
          currency: string;
          order_id: string;
          order_number: string | null;
          order_status: string;
          order_version: number;
          paid_at: string | null;
          total_cents: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "shop_checkouts_currency_fkey";
            columns: ["currency"];
            isOneToOne: false;
            referencedRelation: "currencies";
            referencedColumns: ["code"];
          },
        ];
      };
      stock_balances: {
        Row: {
          available: number | null;
          item_id: string;
          physical: number;
          reserved: number;
        };
        ComputedFields: never;
        Insert: {
          available?: never;
          item_id?: string | null;
          physical?: never;
          reserved?: never;
        };
        Update: {
          available?: never;
          item_id?: string | null;
          physical?: never;
          reserved?: never;
        };
        Relationships: [];
      };
      stock_overview: {
        Row: {
          available: number | null;
          buy_flagged_at: string | null;
          collection_id: string | null;
          id: string;
          is_empty: boolean | null;
          is_low: boolean | null;
          kind: string;
          min_quantity: number;
          name: string;
          physical: number;
          reserved: number;
          status: string;
          track_quantity: boolean;
          unit: string;
          variant_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "products_collection_id_fkey";
            columns: ["collection_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: true;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      access_share_file: {
        Args: {
          p_asset: string | null;
          p_download: boolean | null;
          p_grant: string | null;
          p_token: string | null;
        };
        Returns: Json;
      };
      access_share_zip: {
        Args: { p_folder?: string | null; p_grant: string | null; p_token: string | null };
        Returns: Json;
      };
      active_share_targets: {
        Args: Record<PropertyKey, never>;
        Returns: {
          expires_at: string;
          include_subfolders: boolean;
          target_id: string;
          target_kind: string;
        }[];
      };
      add_cost_entry: {
        Args: {
          p_amount: number | null;
          p_component: string | null;
          p_note: string | null;
          p_order_item: string | null;
        };
        Returns: string;
      };
      add_fair_task: {
        Args: {
          p_assignee: string | null;
          p_due: string | null;
          p_fair: string | null;
          p_title: string | null;
        };
        Returns: string;
      };
      add_order_item: {
        Args: {
          p_item: Json | null;
          p_order: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: number;
      };
      add_order_reference_link: {
        Args: {
          p_note: string | null;
          p_order: string | null;
          p_title: string | null;
          p_url: string | null;
        };
        Returns: string;
      };
      add_order_task: {
        Args: {
          p_assignee: string | null;
          p_due: string | null;
          p_item: string | null;
          p_order: string | null;
          p_title: string | null;
        };
        Returns: string;
      };
      add_to_virtual_folder: {
        Args: { p_assets: string[] | null; p_id: string | null };
        Returns: number;
      };
      advance_order_item: {
        Args: { p_action: string | null; p_item: string | null; p_note: string | null };
        Returns: undefined;
      };
      archive_fair: { Args: { p_fair: string | null }; Returns: undefined };
      begin_delete_media_asset: { Args: { p_asset: string | null }; Returns: string[] };
      calendar_assignees: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
        }[];
      };
      calendar_events: {
        Args: { p_from: string | null; p_limit?: number | null; p_to: string | null };
        Returns: Json;
      };
      cancel_order: {
        Args: { p_order: string | null; p_reason: string | null; p_version: number | null };
        Returns: undefined;
      };
      cancel_purchase: {
        Args: { p_id: string | null; p_reason: string | null };
        Returns: undefined;
      };
      chat_closed_reason: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          > | null;
          s: Omit<
            Database["public"]["Tables"]["order_chat_settings"]["Row"],
            Database["public"]["Tables"]["order_chat_settings"]["ComputedFields"]
          > | null;
        };
        Returns: string;
      };
      chat_customer_list: {
        Args: {
          p_after?: number | null;
          p_before?: number | null;
          p_limit?: number | null;
          p_token: string | null;
        };
        Returns: Json;
      };
      chat_customer_mark_read: {
        Args: { p_number: number | null; p_token: string | null };
        Returns: undefined;
      };
      chat_customer_send: {
        Args: { p_body: string | null; p_name: string | null; p_token: string | null };
        Returns: Json;
      };
      chat_next_number: { Args: { p_order: string | null }; Returns: number };
      chat_public_config: { Args: Record<PropertyKey, never>; Returns: Json };
      chat_set_state: {
        Args: {
          p_blocked: boolean | null;
          p_closed: boolean | null;
          p_muted: boolean | null;
          p_order: string | null;
        };
        Returns: undefined;
      };
      chat_team_delete: { Args: { p_id: string | null }; Returns: undefined };
      chat_team_mark_read: {
        Args: { p_number?: number | null; p_order: string | null };
        Returns: undefined;
      };
      chat_team_send: {
        Args: { p_body: string | null; p_kind: string | null; p_order: string | null };
        Returns: number;
      };
      chat_unread_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          order_id: string;
          unread: number;
        }[];
      };
      check_role_actions: { Args: { p_role: string | null }; Returns: undefined };
      claim_expired_order_uploads: { Args: { p_limit?: number | null }; Returns: string[] };
      claim_expired_upload_sessions: { Args: { p_limit?: number | null }; Returns: string[] };
      clone_product: {
        Args: {
          p_copy_gallery: boolean | null;
          p_copy_variants: boolean | null;
          p_name: string | null;
          p_sku_suffix: string | null;
          p_source: string | null;
        };
        Returns: string;
      };
      close_fair_balance: { Args: { p_fair: string | null }; Returns: undefined };
      close_item_cost: { Args: { p_order_item: string | null }; Returns: undefined };
      confirm_expense: { Args: { p_id: string | null }; Returns: undefined };
      confirm_fulfillment_receipt: { Args: { p_fulfillment: string | null }; Returns: undefined };
      confirm_order: {
        Args: { p_order: string | null; p_version: number | null };
        Returns: undefined;
      };
      consume_material_for_order: {
        Args: {
          p_idem: string | null;
          p_order_item: string | null;
          p_quantity: number | null;
          p_stock_item: string | null;
        };
        Returns: string;
      };
      create_media_folder: {
        Args: { p_name: string | null; p_parent: string | null };
        Returns: string;
      };
      create_media_share: {
        Args: {
          p_allow_download: boolean | null;
          p_expires_at: string | null;
          p_follow_latest: boolean | null;
          p_include_subfolders: boolean | null;
          p_kind: string | null;
          p_label: string | null;
          p_max_downloads: number | null;
          p_message: string | null;
          p_password: string | null;
          p_target: string | null;
        };
        Returns: Json;
      };
      create_order: {
        Args: {
          p_channel: string | null;
          p_customer: string | null;
          p_delivery: string | null;
          p_deposit: number | null;
          p_due: string | null;
          p_items: Json | null;
          p_notes: string | null;
          p_priority: string | null;
          p_responsible: string | null;
          p_terms: string | null;
        };
        Returns: string;
      };
      create_order_portal_link: {
        Args: { p_order: string | null; p_show_prices: boolean | null };
        Returns: string;
      };
      create_product: {
        Args: {
          p_attribute_ids: string[] | null;
          p_category: string | null;
          p_collection: string | null;
          p_description: string | null;
          p_name: string | null;
          p_notes: string | null;
          p_offer: string | null;
        };
        Returns: string;
      };
      create_received_purchase: {
        Args: {
          p_idem: string | null;
          p_lines: Json | null;
          p_notes: string | null;
          p_received_on: string | null;
          p_ref: string | null;
          p_shipping: number | null;
          p_supplier: string | null;
          p_via: string | null;
        };
        Returns: string;
      };
      create_sale: {
        Args: {
          p_channel: string | null;
          p_channel_ref: string | null;
          p_customer: string | null;
          p_discount_cents: number | null;
          p_discount_percent: number | null;
          p_due: string | null;
          p_fair?: string | null;
          p_idem: string | null;
          p_items: Json | null;
          p_payments: Json | null;
          p_shipping_cents: number | null;
          p_zero_reason: string | null;
        };
        Returns: string;
      };
      create_virtual_folder: {
        Args: {
          p_days: number | null;
          p_mode: string | null;
          p_name: string | null;
          p_note: string | null;
        };
        Returns: string;
      };
      custom_order_link_prepare: {
        Args: { p_actor?: string | null; p_idem: string | null; p_order: string | null };
        Returns: Json;
      };
      custom_request_attach_order: {
        Args: { p_order: string | null; p_request: string | null; p_version: number | null };
        Returns: string;
      };
      customer_account_currency_set: {
        Args: { p_currency: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_account_erase: {
        Args: { p_email: string | null; p_email_hmac: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_account_lock: { Args: { p_email: string | null }; Returns: undefined };
      customer_account_preferences_set: {
        Args: { p_locale: string | null; p_token_hash: string | null; p_version: number | null };
        Returns: Json;
      };
      customer_address_json: {
        Args: {
          p_row: Omit<
            Database["public"]["Tables"]["customer_addresses"]["Row"],
            Database["public"]["Tables"]["customer_addresses"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      customer_address_normalise: { Args: { p_address: Json | null }; Returns: Json };
      customer_address_set_default: {
        Args: { p_id: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_addresses_create: {
        Args: { p_address: Json | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_addresses_delete: {
        Args: { p_id: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_addresses_list: { Args: { p_token_hash: string | null }; Returns: Json };
      customer_addresses_update: {
        Args: {
          p_address: Json | null;
          p_id: string | null;
          p_token_hash: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      customer_auth_purge: { Args: { p_limit: number | null }; Returns: number };
      customer_cancel_eligible: { Args: { p_order: string | null }; Returns: boolean };
      customer_cancel_order_of: {
        Args: { p_number: string | null; p_token_hash: string | null };
        Returns: string;
      };
      customer_cancel_prepare: {
        Args: { p_number: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_code_check: {
        Args: {
          p_code_hash: string | null;
          p_email: string | null;
          p_ip_hash: string | null;
          p_purpose: string | null;
        };
        Returns: string;
      };
      customer_code_issue: {
        Args: {
          p_code_hash: string | null;
          p_email: string | null;
          p_ip_hash: string | null;
          p_locale: string | null;
          p_purpose: string | null;
        };
        Returns: Json;
      };
      customer_credential_remove: {
        Args: {
          p_kind: string | null;
          p_new_token_hash: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      customer_custom_orders_list: { Args: { p_token_hash: string | null }; Returns: Json };
      customer_data_export: { Args: { p_token_hash: string | null }; Returns: Json };
      customer_email_change_confirm: {
        Args: {
          p_code_hash: string | null;
          p_ip_hash: string | null;
          p_new_email: string | null;
          p_new_token_hash: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      customer_email_change_request: {
        Args: {
          p_code: string | null;
          p_code_hash: string | null;
          p_ip_hash: string | null;
          p_locale: string | null;
          p_new_email: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      customer_favorites_ids: { Args: { p_token_hash: string | null }; Returns: Json };
      customer_favorites_list: {
        Args: { p_market: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_favorites_set: {
        Args: { p_on: boolean | null; p_product: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_google_link_verify: {
        Args: {
          p_code_hash: string | null;
          p_country: string | null;
          p_ip_hash: string | null;
          p_prev_token_hash: string | null;
          p_state_hash: string | null;
          p_token_hash: string | null;
          p_ua_label: string | null;
        };
        Returns: Json;
      };
      customer_google_linked_notice: { Args: { p_account: string | null }; Returns: undefined };
      customer_invoice_document: {
        Args: { p_document: string | null; p_number: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_invoices_list: {
        Args: { p_number: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_login_code_live: { Args: { p_id: string | null }; Returns: boolean };
      customer_login_failure_count: {
        Args: { p_email: string | null; p_ip_hash: string | null; p_window: string | null };
        Returns: number;
      };
      customer_login_request: {
        Args: {
          p_code_hash: string | null;
          p_email: string | null;
          p_ip_hash: string | null;
          p_locale: string | null;
          p_purpose: string | null;
        };
        Returns: Json;
      };
      customer_login_verify: {
        Args: {
          p_code_hash: string | null;
          p_country: string | null;
          p_email: string | null;
          p_ip_hash: string | null;
          p_prev_token_hash: string | null;
          p_purpose: string | null;
          p_token_hash: string | null;
          p_ua_label: string | null;
        };
        Returns: Json;
      };
      customer_oauth_complete: {
        Args: {
          p_code_hash: string | null;
          p_country: string | null;
          p_email: string | null;
          p_email_verified: boolean | null;
          p_ip_hash: string | null;
          p_prev_token_hash: string | null;
          p_state_hash: string | null;
          p_sub: string | null;
          p_token_hash: string | null;
          p_ua_label: string | null;
        };
        Returns: Json;
      };
      customer_oauth_start: {
        Args: { p_intent: string | null; p_state_hash: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_order_cancel_state: {
        Args: { p_number: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_order_get: {
        Args: { p_number: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_order_lines: {
        Args: { p_limit: number | null; p_order: string | null; p_prices: boolean | null };
        Returns: Json;
      };
      customer_order_receipt_ref: {
        Args: { p_number: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_order_reorder_lines: {
        Args: { p_number: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_order_view: { Args: { p_order: string | null }; Returns: Json };
      customer_orders_list: {
        Args: { p_cursor: string | null; p_limit: number | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_password_attempt: {
        Args: { p_account: string | null; p_pre: string | null };
        Returns: boolean;
      };
      customer_password_set: {
        Args: {
          p_new_token_hash: string | null;
          p_pre: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      customer_password_sign_in: {
        Args: {
          p_country: string | null;
          p_email: string | null;
          p_pre: string | null;
          p_prev_token_hash: string | null;
          p_token_hash: string | null;
          p_ua_label: string | null;
        };
        Returns: Json;
      };
      customer_pii_anonymise_due: { Args: { p_limit?: number | null }; Returns: Json };
      customer_profile_set: {
        Args: { p_profile: Json | null; p_token_hash: string | null; p_version: number | null };
        Returns: Json;
      };
      customer_security_events_list: {
        Args: { p_limit: number | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_security_notice: {
        Args: { p_account: string | null; p_kind: string | null; p_notify: boolean | null };
        Returns: undefined;
      };
      customer_session_account: { Args: { p_token_hash: string | null }; Returns: string };
      customer_session_email: { Args: { p_token_hash: string | null }; Returns: string };
      customer_session_get: { Args: { p_token_hash: string | null }; Returns: Json };
      customer_session_guard: {
        Args: { p_require_step_up: boolean | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_session_keep_one: {
        Args: {
          p_account: string | null;
          p_new_token_hash: string | null;
          p_session: string | null;
        };
        Returns: undefined;
      };
      customer_session_open: {
        Args: {
          p_account: string | null;
          p_country: string | null;
          p_method: string | null;
          p_prev_token_hash: string | null;
          p_token_hash: string | null;
          p_ua_label: string | null;
        };
        Returns: string;
      };
      customer_session_revoke: { Args: { p_token_hash: string | null }; Returns: boolean };
      customer_session_revoke_by_id: {
        Args: { p_public_id: string | null; p_token_hash: string | null };
        Returns: boolean;
      };
      customer_sessions_list: { Args: { p_token_hash: string | null }; Returns: Json };
      customer_sessions_revoke_others: {
        Args: { p_new_token_hash: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_step_up_request: {
        Args: {
          p_code_hash: string | null;
          p_ip_hash: string | null;
          p_locale: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      customer_step_up_verify_code: {
        Args: { p_code_hash: string | null; p_ip_hash: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_step_up_verify_password: {
        Args: { p_pre: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_support_attachment_get: {
        Args: { p_attachment: string | null; p_number: number | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_support_close: {
        Args: { p_number: number | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_support_create: {
        Args: {
          p_attachments: Json | null;
          p_body: string | null;
          p_category: string | null;
          p_order_number: string | null;
          p_request_kind: string | null;
          p_subject: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      customer_support_get: {
        Args: { p_number: number | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_support_list: {
        Args: { p_cursor: string | null; p_limit: number | null; p_token_hash: string | null };
        Returns: Json;
      };
      customer_support_reply: {
        Args: {
          p_attachments: Json | null;
          p_body: string | null;
          p_number: number | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      customer_unpaid_order_get: {
        Args: { p_code: string | null; p_session_hash: string | null };
        Returns: Json;
      };
      customer_unpaid_orders_list: {
        Args: { p_limit: number | null; p_session_hash: string | null };
        Returns: Json;
      };
      dashboard_attention: { Args: Record<PropertyKey, never>; Returns: Json };
      dashboard_focus_ids: { Args: { p_kind: string | null }; Returns: string[] };
      dashboard_pipeline: { Args: Record<PropertyKey, never>; Returns: Json };
      dashboard_start: { Args: Record<PropertyKey, never>; Returns: Json };
      dashboard_week: { Args: { p_limit?: number | null; p_to: string | null }; Returns: Json };
      decide_order_art: {
        Args: {
          p_item: string | null;
          p_kind: string | null;
          p_message: string | null;
          p_name: string | null;
          p_token: string | null;
          p_version: string | null;
        };
        Returns: Json;
      };
      delete_expense_draft: { Args: { p_id: string | null }; Returns: undefined };
      delete_fair: { Args: { p_fair: string | null }; Returns: undefined };
      delete_fair_budget_item: { Args: { p_id: string | null }; Returns: undefined };
      delete_fair_task: { Args: { p_task: string | null }; Returns: undefined };
      delete_media_folder: { Args: { p_id: string | null }; Returns: undefined };
      delete_order_chat_template: { Args: { p_id: string | null }; Returns: undefined };
      delete_virtual_folder: { Args: { p_id: string | null }; Returns: undefined };
      dispute_evidence_build: { Args: { p_dispute: string | null }; Returns: Json };
      dispute_evidence_cap: { Args: { p: Json | null; p_max: number | null }; Returns: Json };
      dispute_evidence_decide: {
        Args: { p_action: string | null; p_note?: string | null; p_pack: string | null };
        Returns: Json;
      };
      dispute_evidence_export: { Args: { p_pack: string | null }; Returns: Json };
      dispute_evidence_overview: { Args: { p_order?: string | null }; Returns: Json };
      dispute_evidence_snapshot: { Args: { p_dispute: string | null }; Returns: Json };
      duplicate_fair: {
        Args: {
          p_edition: string | null;
          p_ends: string | null;
          p_fair: string | null;
          p_starts: string | null;
        };
        Returns: string;
      };
      email_event_ingest: {
        Args: {
          p_event_id: string | null;
          p_occurred_at: string | null;
          p_provider: string | null;
          p_recipient_domain: string | null;
          p_recipient_hash: string | null;
          p_type: string | null;
        };
        Returns: Json;
      };
      email_event_process: { Args: { p_event: string | null }; Returns: Json };
      email_events_purge: { Args: { p_limit: number | null }; Returns: number };
      email_for_username: { Args: { p_username: string | null }; Returns: string };
      email_suppression_check: {
        Args: { p_kind: string | null; p_recipient_hash: string | null };
        Returns: Json;
      };
      email_suppression_forget: { Args: { p_recipient_hash: string | null }; Returns: number };
      ensure_variant_stock_item: { Args: { p_variant: string | null }; Returns: string };
      expense_set_allocations: {
        Args: {
          p_allocations: Json | null;
          p_amount: number | null;
          p_expense: string | null;
          p_nature: string | null;
        };
        Returns: undefined;
      };
      expense_set_installments: {
        Args: { p_amount: number | null; p_expense: string | null; p_installments: Json | null };
        Returns: undefined;
      };
      fair_balance: { Args: { p_fair: string | null }; Returns: Json };
      fair_carry: {
        Args: { p_fair: string | null; p_idem: string | null; p_items: Json | null };
        Returns: undefined;
      };
      fair_event: {
        Args: {
          p_idem: string | null;
          p_kind: string | null;
          p_movement: string | null;
          p_note: string | null;
          p_pack: string | null;
          p_qty: number | null;
          p_sale: string | null;
        };
        Returns: undefined;
      };
      fair_lock: {
        Args: { p_fair: string | null; p_version: number | null };
        Returns: {
          access_notes: string | null;
          address: string | null;
          application_due: string | null;
          archived: boolean;
          balance_closed_at: string | null;
          cancel_reason: string | null;
          contact: string | null;
          created_at: string;
          created_by: string | null;
          edition: string | null;
          ends_on: string | null;
          final_notes: string | null;
          id: string;
          kind: string;
          name: string;
          notes: string | null;
          organizer: string | null;
          power: string | null;
          responsible_id: string | null;
          rules: string | null;
          series_id: string | null;
          setup_on: string | null;
          signup_url: string | null;
          stand_size: string | null;
          starts_on: string | null;
          status: string;
          teardown_on: string | null;
          updated_at: string;
          updated_by: string | null;
          venue_name: string | null;
          version: number;
        };
        SetofOptions: {
          from: "*";
          to: "fairs";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      fair_log: {
        Args: { p_action: string | null; p_detail: string | null; p_fair: string | null };
        Returns: undefined;
      };
      fair_reinforce: {
        Args: {
          p_fair: string | null;
          p_idem: string | null;
          p_pack: string | null;
          p_qty: number | null;
        };
        Returns: undefined;
      };
      fair_reserve: { Args: { p_fair: string | null; p_idem: string | null }; Returns: Json };
      fair_return: {
        Args: {
          p_fair: string | null;
          p_idem: string | null;
          p_items: Json | null;
          p_note: string | null;
        };
        Returns: undefined;
      };
      fair_set_reserved: {
        Args: { p_pack: string | null; p_qty: number | null };
        Returns: undefined;
      };
      finalize_media_upload: {
        Args: {
          p_checksum: string | null;
          p_extra_bytes?: number | null;
          p_height: number | null;
          p_session: string | null;
          p_size: number | null;
          p_title: string | null;
          p_width: number | null;
        };
        Returns: Json;
      };
      finalize_order_art: {
        Args: {
          p_checksum: string | null;
          p_extra_bytes?: number | null;
          p_height: number | null;
          p_session: string | null;
          p_size: number | null;
          p_width: number | null;
        };
        Returns: Json;
      };
      finalize_order_attachment: {
        Args: {
          p_checksum: string | null;
          p_extra_bytes?: number | null;
          p_height: number | null;
          p_note: string | null;
          p_session: string | null;
          p_size: number | null;
          p_title: string | null;
          p_width: number | null;
        };
        Returns: Json;
      };
      finalize_portal_attachment: {
        Args: {
          p_checksum: string | null;
          p_extra_bytes?: number | null;
          p_height: number | null;
          p_session: string | null;
          p_size: number | null;
          p_token: string | null;
          p_width: number | null;
        };
        Returns: Json;
      };
      find_customer_matches: {
        Args: { p_email: string | null; p_exclude?: string | null; p_phone: string | null };
        Returns: {
          email: string;
          id: string;
          matched_by: string;
          name: string;
          phone: string;
          status: string;
        }[];
      };
      find_expense_duplicates: {
        Args: { p_exclude: string | null; p_reference: string | null; p_supplier: string | null };
        Returns: {
          amount_cents: number;
          description: string;
          id: string;
          occurred_on: string;
          status: string;
        }[];
      };
      finish_delete_media_asset: { Args: { p_asset: string | null }; Returns: undefined };
      fulfill_order: {
        Args: {
          p_idem: string | null;
          p_items: Json | null;
          p_method: string | null;
          p_order: string | null;
          p_tracking: string | null;
        };
        Returns: string;
      };
      fx_latest_rate_micro: {
        Args: { p_base: string | null; p_quote: string | null };
        Returns: number;
      };
      fx_rate_age_hours: {
        Args: { p_base: string | null; p_quote: string | null };
        Returns: number;
      };
      fx_rate_insert: {
        Args: {
          p_actor: string | null;
          p_as_of: string | null;
          p_base: string | null;
          p_quote: string | null;
          p_rate_micro: number | null;
          p_source: string | null;
        };
        Returns: number;
      };
      fx_rate_record: {
        Args: {
          p_as_of: string | null;
          p_base: string | null;
          p_quote: string | null;
          p_rate_micro: number | null;
          p_source: string | null;
        };
        Returns: number;
      };
      fx_rate_record_service: {
        Args: {
          p_as_of: string | null;
          p_base: string | null;
          p_quote: string | null;
          p_rate_micro: number | null;
          p_source: string | null;
        };
        Returns: number;
      };
      fx_refresh_targets: { Args: Record<PropertyKey, never>; Returns: string[] };
      gateway_event_apply: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
          p_livemode: boolean | null;
        };
        Returns: Json;
      };
      gateway_event_charge_refunded: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      gateway_event_checkout: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
          p_amount: number | null;
          p_currency: string | null;
          p_kind: string | null;
          s: Omit<
            Database["public"]["Tables"]["payment_sessions"]["Row"],
            Database["public"]["Tables"]["payment_sessions"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      gateway_event_checkout_lock: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
        };
        Returns: {
          allowed_methods: string[];
          amount_cents: number;
          checkout_id: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          expires_at: string;
          external_id: string | null;
          id: string;
          idempotency_key: string;
          kind: string;
          order_id: string | null;
          provider: string;
          receivable_id: string | null;
          state: string;
          superseded_by: string | null;
          updated_at: string;
          url_hint: string | null;
          version: number;
        };
        SetofOptions: {
          from: "payment_gateway_events";
          to: "payment_sessions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      gateway_event_dispute: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
          p_amount: number | null;
          p_currency: string | null;
        };
        Returns: Json;
      };
      gateway_event_ingest: {
        Args: {
          p_event_id: string | null;
          p_livemode: boolean | null;
          p_payload: Json | null;
          p_provider: string | null;
          p_type: string | null;
        };
        Returns: Json;
      };
      gateway_event_lock_session: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
        };
        Returns: {
          allowed_methods: string[];
          amount_cents: number;
          checkout_id: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          expires_at: string;
          external_id: string | null;
          id: string;
          idempotency_key: string;
          kind: string;
          order_id: string | null;
          provider: string;
          receivable_id: string | null;
          state: string;
          superseded_by: string | null;
          updated_at: string;
          url_hint: string | null;
          version: number;
        };
        SetofOptions: {
          from: "payment_gateway_events";
          to: "payment_sessions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      gateway_event_outcome: {
        Args: {
          p_outcome: string | null;
          p_payment: string | null;
          p_reason: string | null;
          p_result?: string | null;
          p_session: string | null;
        };
        Returns: Json;
      };
      gateway_event_payload_sanitize: { Args: { p: Json | null }; Returns: Json };
      gateway_event_peek_session: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
        };
        Returns: string;
      };
      gateway_event_process: {
        Args: { p_event: string | null; p_expected_livemode: boolean | null };
        Returns: Json;
      };
      gateway_event_refund: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
          p_amount: number | null;
          p_currency: string | null;
        };
        Returns: Json;
      };
      gateway_event_wait_receipt: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["payment_gateway_events"]["Row"],
            Database["public"]["Tables"]["payment_gateway_events"]["ComputedFields"]
          > | null;
          p_what: string | null;
        };
        Returns: Json;
      };
      gateway_events_sweep: {
        Args: {
          p_expected_livemode: boolean | null;
          p_limit?: number | null;
          p_max_attempts?: number | null;
          p_older_than?: string | null;
        };
        Returns: Json;
      };
      gateway_expired_siblings: {
        Args: { p_session: string | null; p_since: string | null };
        Returns: Json;
      };
      generate_due_notifications: { Args: Record<PropertyKey, never>; Returns: undefined };
      has_action: { Args: { p_action: string | null }; Returns: boolean };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_approved: { Args: Record<PropertyKey, never>; Returns: boolean };
      jobs_claim: {
        Args: { p_lease?: string | null; p_limit: number | null; p_worker: string | null };
        Returns: {
          attempts: number;
          claim_token: string | null;
          completed_at: string | null;
          created_at: string;
          dedupe_key: string;
          id: string;
          kind: string;
          last_error: string | null;
          locked_by: string | null;
          locked_until: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          payload_redacted_at: string | null;
          run_at: string;
          state: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      jobs_complete: { Args: { p_id: string | null; p_token: string | null }; Returns: undefined };
      jobs_defer: {
        Args: { p_id: string | null; p_seconds: number | null; p_token: string | null };
        Returns: undefined;
      };
      jobs_enqueue: {
        Args: {
          p_dedupe_key: string | null;
          p_kind: string | null;
          p_max_attempts?: number | null;
          p_payload?: Json | null;
          p_run_at?: string | null;
        };
        Returns: string;
      };
      jobs_fail: {
        Args: {
          p_base_seconds?: number | null;
          p_error: string | null;
          p_id: string | null;
          p_max_seconds?: number | null;
          p_retryable?: boolean | null;
          p_token: string | null;
        };
        Returns: string;
      };
      jobs_purge: { Args: { p_limit: number | null }; Returns: number };
      jobs_redact: { Args: { p_id: string | null }; Returns: undefined };
      jobs_requeue: { Args: { p_id: string | null }; Returns: undefined };
      jobs_scrub_payload: {
        Args: { p_id: string | null; p_token: string | null };
        Returns: undefined;
      };
      legal_document_publish:
        | {
            Args: {
              p_hash: string | null;
              p_kind: string | null;
              p_label: string | null;
              p_locale: string | null;
              p_source_ref: string | null;
            };
            Returns: string;
          }
        | {
            Args: {
              p_hash: string | null;
              p_kind: string | null;
              p_label: string | null;
              p_locale: string | null;
              p_made_to_order_summary: string | null;
              p_source_ref: string | null;
              p_withdrawal_summary: string | null;
            };
            Returns: string;
          };
      make_art_code: { Args: { p_name: string | null }; Returns: string };
      make_slug: { Args: { p_text: string | null }; Returns: string };
      market_active_prices_gate: {
        Args: { p_market: string | null; p_open: boolean | null };
        Returns: undefined;
      };
      market_criteria_snapshot: { Args: { p_market: string | null }; Returns: Json };
      market_economics_raise: { Args: { p_eco: Json | null }; Returns: undefined };
      market_fee_cents: {
        Args: { p_fee_bps: number | null; p_fee_fixed: number | null; p_total: number | null };
        Returns: number;
      };
      market_fx_buffer_set: {
        Args: { p_bps: number | null; p_reason: string | null };
        Returns: undefined;
      };
      market_fx_convert_cents: {
        Args: {
          p_cents: number | null;
          p_extra_bps: number | null;
          p_rate_micro: number | null;
          p_up: boolean | null;
        };
        Returns: number;
      };
      market_margin_required_cents: {
        Args: { p_kind: string | null; p_price: number | null; p_value: number | null };
        Returns: number;
      };
      market_payment_method_set: {
        Args: {
          p_enabled: boolean | null;
          p_market: string | null;
          p_method: string | null;
          p_position: number | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      market_price_activate: {
        Args: { p_price: string | null; p_version: number | null };
        Returns: Json;
      };
      market_price_drift_report: {
        Args: {
          p_currency: string | null;
          p_ending_cents?: number | null;
          p_market: string | null;
          p_warning_bps?: number | null;
        };
        Returns: {
          band: string;
          fx_as_of: string;
          fx_rate_age_hours: number;
          margin_cents: number;
          margin_required_cents: number;
          min_price_cents: number;
          price_cents: number;
          price_id: string;
          product_name: string;
          quote_age_hours: number;
          quote_environment: string;
          quote_source: string;
          quote_stale: boolean;
          shortfall_cents: number;
          sku: string;
          status: string;
          suggested_price_cents: number;
          variant_id: string;
        }[];
      };
      market_price_meets: {
        Args: {
          p_cost: number | null;
          p_fee_bps: number | null;
          p_fee_fixed: number | null;
          p_kind: string | null;
          p_price: number | null;
          p_shipping_charged: number | null;
          p_value: number | null;
        };
        Returns: boolean;
      };
      market_price_ready: {
        Args: { p_market: string | null; p_production: boolean | null; p_variant: string | null };
        Returns: undefined;
      };
      market_price_retire: {
        Args: { p_price: string | null; p_version: number | null };
        Returns: undefined;
      };
      market_price_round_up: {
        Args: { p_cents: number | null; p_ending_cents: number | null };
        Returns: number;
      };
      market_price_set:
        | {
            Args: {
              p_market: string | null;
              p_price_cents: number | null;
              p_variant: string | null;
              p_version: number | null;
            };
            Returns: string;
          }
        | {
            Args: {
              p_currency: string | null;
              p_market: string | null;
              p_price_cents: number | null;
              p_variant: string | null;
              p_version: number | null;
            };
            Returns: string;
          };
      market_price_suggest: {
        Args: {
          p_currency: string | null;
          p_ending_cents?: number | null;
          p_market: string | null;
        };
        Returns: {
          current_price_cents: number;
          current_price_id: string;
          current_state: string;
          current_version: number;
          differs: boolean;
          eur_price_cents: number;
          fx_as_of: string;
          fx_rate_age_hours: number;
          min_price_cents: number;
          product_name: string;
          quote_age_hours: number;
          quote_environment: string;
          quote_source: string;
          quote_stale: boolean;
          shortfall_cents: number;
          sku: string;
          status: string;
          suggested_price_cents: number;
          variant_id: string;
        }[];
      };
      market_set_criterion: {
        Args: {
          p_code: string | null;
          p_evidence: string | null;
          p_market: string | null;
          p_status: string | null;
        };
        Returns: undefined;
      };
      market_set_state: {
        Args: {
          p_market: string | null;
          p_reason: string | null;
          p_to: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      market_shipping_choice_set: {
        Args: {
          p_enabled: boolean | null;
          p_market: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      market_shipping_live_set: {
        Args: {
          p_enabled: boolean | null;
          p_market: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      market_shipping_rate_set: {
        Args: {
          p_active: boolean | null;
          p_amount_cents: number | null;
          p_market: string | null;
          p_method: string | null;
          p_mode: string | null;
          p_version: number | null;
          p_zone: string | null;
        };
        Returns: string;
      };
      market_tax_rule_set: {
        Args: {
          p_code: string | null;
          p_duty_mode: string | null;
          p_kind: string | null;
          p_market: string | null;
          p_notes: string | null;
          p_rate_bps: number | null;
          p_tax_mode: string | null;
          p_version: number | null;
        };
        Returns: string;
      };
      market_transition_allowed: {
        Args: { p_from: string | null; p_to: string | null };
        Returns: boolean;
      };
      market_unit_economics:
        | {
            Args: {
              p_market: string | null;
              p_price_cents?: number | null;
              p_strict?: boolean | null;
              p_variant: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_currency: string | null;
              p_market: string | null;
              p_price_cents: number | null;
              p_strict: boolean | null;
              p_variant: string | null;
            };
            Returns: Json;
          };
      market_unit_economics_calc:
        | {
            Args: {
              p_market: string | null;
              p_price_cents: number | null;
              p_strict: boolean | null;
              p_variant: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_currency: string | null;
              p_market: string | null;
              p_price_cents: number | null;
              p_strict: boolean | null;
              p_variant: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_currency: string | null;
              p_market: string | null;
              p_methods: string[] | null;
              p_price_cents: number | null;
              p_strict: boolean | null;
              p_variant: string | null;
            };
            Returns: Json;
          };
      market_upsert: {
        Args: { p_id: string | null; p_patch: Json | null; p_version: number | null };
        Returns: string;
      };
      market_variant_has_active_price: {
        Args: { p_country?: string | null; p_variant: string | null };
        Returns: boolean;
      };
      media_share_files: {
        Args: { p_all: boolean | null; p_folder: string | null; p_share: string | null };
        Returns: {
          asset_id: string;
          created_at: string;
          display_key: string;
          height: number;
          mime: string;
          original_name: string;
          rel_path: string;
          size_bytes: number;
          storage_key: string;
          thumb_key: string;
          title: string;
          version_id: string;
          width: number;
        }[];
      };
      media_share_gate: {
        Args: { p_grant: string | null; p_token: string | null };
        Returns: string;
      };
      media_share_in_tree: {
        Args: { p_folder: string | null; p_root: string | null };
        Returns: boolean;
      };
      media_storage_reserved: { Args: Record<PropertyKey, never>; Returns: number };
      media_storage_used: { Args: Record<PropertyKey, never>; Returns: number };
      money_base_currency: { Args: Record<PropertyKey, never>; Returns: string };
      move_media_assets: {
        Args: { p_assets: string[] | null; p_folder: string | null };
        Returns: number;
      };
      my_actions: { Args: Record<PropertyKey, never>; Returns: string[] };
      newsletter_account_get: { Args: { p_token_hash: string | null }; Returns: Json };
      newsletter_account_set: {
        Args: {
          p_consent_version: string | null;
          p_on: boolean | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      newsletter_admin_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          locale: string;
          status: string;
          total: number;
        }[];
      };
      newsletter_admin_export: {
        Args: {
          p_limit: number | null;
          p_locale: string | null;
          p_offset: number | null;
          p_status: string | null;
        };
        Returns: {
          confirmed_at: string;
          consent_text_version: string;
          consented_at: string;
          created_at: string;
          email: string;
          locale: string;
          source: string;
          status: string;
          total: number;
        }[];
      };
      newsletter_admin_list: {
        Args: {
          p_limit: number | null;
          p_locale: string | null;
          p_offset: number | null;
          p_status: string | null;
        };
        Returns: {
          confirmed_at: string;
          consented_at: string;
          created_at: string;
          email: string;
          locale: string;
          source: string;
          status: string;
          total: number;
        }[];
      };
      newsletter_confirm: { Args: { p_token_hash: string | null }; Returns: Json };
      newsletter_erase: { Args: { p_email: string | null }; Returns: Json };
      newsletter_join: {
        Args: {
          p_consent: boolean | null;
          p_consent_version: string | null;
          p_email: string | null;
          p_locale: string | null;
          p_source: string | null;
          p_token?: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      newsletter_purge: { Args: { p_limit: number | null }; Returns: number };
      newsletter_unsubscribe: { Args: { p_id: string | null }; Returns: Json };
      note_customer_duplicate: {
        Args: { p_customer: string | null; p_reason: string | null };
        Returns: undefined;
      };
      notification_lead_days: {
        Args: { p_kind: string | null; p_user: string | null };
        Returns: number[];
      };
      notify_scan_calendar: { Args: Record<PropertyKey, never>; Returns: undefined };
      notify_scan_fairs: { Args: Record<PropertyKey, never>; Returns: undefined };
      notify_scan_orders: { Args: Record<PropertyKey, never>; Returns: undefined };
      notify_scan_payments: { Args: Record<PropertyKey, never>; Returns: undefined };
      notify_scan_pos: { Args: Record<PropertyKey, never>; Returns: undefined };
      notify_scan_supply: { Args: Record<PropertyKey, never>; Returns: undefined };
      notify_users: {
        Args: {
          p_body: string | null;
          p_dedupe_key: string | null;
          p_kind: string | null;
          p_link: string | null;
          p_ref_id: string | null;
          p_ref_type: string | null;
          p_title: string | null;
        };
        Returns: number;
      };
      ops_order_margin_rows: {
        Args: { p_since: string | null };
        Returns: {
          billed_cents: number;
          cost_currency: string;
          country_code: string;
          expected_cents: number;
          has_estimate: boolean;
          lost_dispute_cents: number;
          order_currency: string;
          order_id: string;
          refunded_cents: number;
          reprint_attempts: number;
          reprint_cost_cents: number;
          revenue_cents: number;
          unknown_cost: boolean;
        }[];
      };
      ops_panel_conversion: { Args: { p_days?: number | null }; Returns: Json };
      ops_panel_cost_divergence: {
        Args: { p_days?: number | null; p_min_bps?: number | null; p_min_cents?: number | null };
        Returns: Json;
      };
      ops_panel_margin: { Args: { p_days?: number | null }; Returns: Json };
      ops_panel_quality: { Args: { p_days?: number | null }; Returns: Json };
      ops_pod_attempts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          attempt_no: number;
          billed_cents: number;
          cost_currency: string;
          country_code: string;
          delivered_at: string;
          expected_cents: number;
          order_currency: string;
          order_id: string;
          order_number: string;
          pod_order_id: string;
          produced: boolean;
          reason: string;
          sent_at: string;
          state: string;
        }[];
      };
      order_assignees: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
        }[];
      };
      order_catalog: {
        Args: Record<PropertyKey, never>;
        Returns: {
          available: number;
          category_id: string;
          category_name: string;
          collection_id: string;
          collection_name: string;
          id: string;
          label: string;
          offer: string;
          options: Json;
          price_cents: number;
          product_id: string;
          product_name: string;
          sku: string;
          supply: string;
        }[];
      };
      order_catalog_facets: {
        Args: {
          p_category: string | null;
          p_collection: string | null;
          p_in_stock: boolean | null;
          p_search: string | null;
        };
        Returns: Json;
      };
      order_customer_stage: { Args: { p_order: string | null }; Returns: string };
      order_has_print_files: { Args: { p_order: string | null }; Returns: boolean };
      order_lock: {
        Args: { p_order: string | null; p_version: number | null };
        Returns: {
          blocked_at: string | null;
          blocked_reason: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          channel: string;
          checkout_id: string | null;
          completed_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          customer_id: string | null;
          delivery_address: Json | null;
          delivery_method: string;
          deposit_cents: number;
          due_date: string | null;
          fair_id: string | null;
          id: string;
          idempotency_key: string | null;
          notes: string | null;
          number: string | null;
          payment_terms: string | null;
          priority: string;
          public_code: string;
          responsible_id: string | null;
          shipment_blocked_at: string | null;
          shipment_blocked_reason: string | null;
          shipment_eta_max_days: number | null;
          shipment_eta_min_days: number | null;
          shipment_live_quote_id: number | null;
          shipment_method: string | null;
          shipment_options: Json | null;
          shipment_override_at: string | null;
          shipment_override_by: string | null;
          shipment_override_method: string | null;
          shipment_override_reason: string | null;
          shipment_price_cents: number | null;
          shipment_quotes_valid_until: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        SetofOptions: {
          from: "*";
          to: "orders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      order_lock_for_lines: {
        Args: { p_order: string | null; p_version: number | null };
        Returns: {
          blocked_at: string | null;
          blocked_reason: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          channel: string;
          checkout_id: string | null;
          completed_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          customer_id: string | null;
          delivery_address: Json | null;
          delivery_method: string;
          deposit_cents: number;
          due_date: string | null;
          fair_id: string | null;
          id: string;
          idempotency_key: string | null;
          notes: string | null;
          number: string | null;
          payment_terms: string | null;
          priority: string;
          public_code: string;
          responsible_id: string | null;
          shipment_blocked_at: string | null;
          shipment_blocked_reason: string | null;
          shipment_eta_max_days: number | null;
          shipment_eta_min_days: number | null;
          shipment_live_quote_id: number | null;
          shipment_method: string | null;
          shipment_options: Json | null;
          shipment_override_at: string | null;
          shipment_override_by: string | null;
          shipment_override_method: string | null;
          shipment_override_reason: string | null;
          shipment_price_cents: number | null;
          shipment_quotes_valid_until: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        SetofOptions: {
          from: "*";
          to: "orders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      order_log: {
        Args: {
          p_action: string | null;
          p_from: string | null;
          p_order: string | null;
          p_reason: string | null;
          p_to: string | null;
        };
        Returns: undefined;
      };
      order_portal_find: {
        Args: { p_token: string | null };
        Returns: {
          blocked_at: string | null;
          blocked_reason: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          channel: string;
          checkout_id: string | null;
          completed_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          customer_id: string | null;
          delivery_address: Json | null;
          delivery_method: string;
          deposit_cents: number;
          due_date: string | null;
          fair_id: string | null;
          id: string;
          idempotency_key: string | null;
          notes: string | null;
          number: string | null;
          payment_terms: string | null;
          priority: string;
          public_code: string;
          responsible_id: string | null;
          shipment_blocked_at: string | null;
          shipment_blocked_reason: string | null;
          shipment_eta_max_days: number | null;
          shipment_eta_min_days: number | null;
          shipment_live_quote_id: number | null;
          shipment_method: string | null;
          shipment_options: Json | null;
          shipment_override_at: string | null;
          shipment_override_by: string | null;
          shipment_override_method: string | null;
          shipment_override_reason: string | null;
          shipment_price_cents: number | null;
          shipment_quotes_valid_until: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        SetofOptions: {
          from: "*";
          to: "orders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      order_portal_open: {
        Args: { p_token: string | null };
        Returns: {
          blocked_at: string | null;
          blocked_reason: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          channel: string;
          checkout_id: string | null;
          completed_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          customer_id: string | null;
          delivery_address: Json | null;
          delivery_method: string;
          deposit_cents: number;
          due_date: string | null;
          fair_id: string | null;
          id: string;
          idempotency_key: string | null;
          notes: string | null;
          number: string | null;
          payment_terms: string | null;
          priority: string;
          public_code: string;
          responsible_id: string | null;
          shipment_blocked_at: string | null;
          shipment_blocked_reason: string | null;
          shipment_eta_max_days: number | null;
          shipment_eta_min_days: number | null;
          shipment_live_quote_id: number | null;
          shipment_method: string | null;
          shipment_options: Json | null;
          shipment_override_at: string | null;
          shipment_override_by: string | null;
          shipment_override_method: string | null;
          shipment_override_reason: string | null;
          shipment_price_cents: number | null;
          shipment_quotes_valid_until: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        SetofOptions: {
          from: "*";
          to: "orders";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      order_public_code_new: { Args: Record<PropertyKey, never>; Returns: string };
      order_public_code_norm: { Args: { p: string | null }; Returns: string };
      order_purchase: {
        Args: { p_expected: string | null; p_id: string | null };
        Returns: undefined;
      };
      order_below_floor: { Args: { p_order: string | null }; Returns: boolean | null };
      order_refresh_status: { Args: { p_order: string | null }; Returns: undefined };
      orders_below_floor: { Args: { p_orders: string[] | null }; Returns: string[] | null };
      order_set_items: {
        Args: { p_items: Json | null; p_order: string | null };
        Returns: undefined;
      };
      order_shipping_billing_record: {
        Args: {
          p_billed_items: number | null;
          p_billed_shipping: number | null;
          p_order: string | null;
        };
        Returns: Json;
      };
      order_status_unpaid: { Args: { p_status: string | null }; Returns: boolean };
      order_sync_receivable: {
        Args: { p_order: string | null; p_reason: string | null };
        Returns: undefined;
      };
      pay_expense: {
        Args: {
          p_amount: number | null;
          p_date: string | null;
          p_id: string | null;
          p_idem: string | null;
          p_installment?: string | null;
          p_kind: string | null;
          p_method: string | null;
          p_reason: string | null;
        };
        Returns: string;
      };
      payment_actor_has_action: {
        Args: { p_action: string | null; p_actor: string | null };
        Returns: boolean;
      };
      payment_dedupe_key: { Args: { p_key: string | null }; Returns: string };
      payment_dispute_exposure: { Args: { p_payment: string | null }; Returns: number };
      payment_exception_open: {
        Args: {
          p_dedupe: string | null;
          p_details: Json | null;
          p_event: string | null;
          p_kind: string | null;
          p_session: string | null;
        };
        Returns: string;
      };
      payment_exception_redact: { Args: { p_id: string | null }; Returns: undefined };
      payment_exception_resolve: {
        Args: { p_dedupe: string | null; p_resolution: string | null };
        Returns: boolean;
      };
      payment_exception_resolve_staff: {
        Args: { p_exception: string | null; p_resolution: string | null };
        Returns: Json;
      };
      payment_exceptions_open_list: {
        Args: { p_receivable?: string | null };
        Returns: {
          created_at: string;
          customer_name: string;
          exception_id: string;
          kind: string;
          order_number: string;
          reason: string;
          receivable_id: string;
          sale_number: string;
        }[];
      };
      payment_fx_pending: {
        Args: { p_limit?: number | null; p_window?: string | null };
        Returns: Json;
      };
      payment_fx_record_service: {
        Args: {
          p_balance_transaction: string | null;
          p_dispute: string | null;
          p_kind: string | null;
          p_occurred_at: string | null;
          p_payment: string | null;
          p_presentment_amount_cents: number | null;
          p_presentment_currency: string | null;
          p_provider: string | null;
          p_provider_rate_pres_to_settled: string | null;
          p_refund: string | null;
          p_settled_currency: string | null;
          p_settled_gross_cents: number | null;
          p_settled_net_cents: number | null;
          p_stripe_fee_cents: number | null;
        };
        Returns: number;
      };
      payment_method_fee_currency_set: {
        Args: {
          p_currency: string | null;
          p_fee_bps: number | null;
          p_fee_fixed_cents: number | null;
          p_method: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      payment_method_fee_resolve: {
        Args: { p_currency: string | null; p_method: string | null };
        Returns: {
          fee_bps: number;
          fee_fixed_cents: number;
        }[];
      };
      payment_method_fee_set: {
        Args: {
          p_code: string | null;
          p_fee_bps: number | null;
          p_fee_currency: string | null;
          p_fee_fixed_cents: number | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      payment_receivable_money_open: { Args: { p_receivable: string | null }; Returns: boolean };
      payment_reconcile_candidates: {
        Args: { p_limit?: number | null };
        Returns: {
          amount_cents: number;
          currency: string;
          external_id: string;
          provider: string;
          receivable_id: string;
          session_id: string;
        }[];
      };
      payment_reconcile_record: {
        Args: {
          p_amount_cents?: number | null;
          p_currency?: string | null;
          p_livemode_mismatch?: boolean | null;
          p_paid: boolean | null;
          p_payment_ref?: string | null;
          p_session: string | null;
        };
        Returns: Json;
      };
      payment_refund_confirm: {
        Args: { p_external_id?: string | null; p_refund: string | null; p_state: string | null };
        Returns: Json;
      };
      payment_refund_json: {
        Args: {
          f: Omit<
            Database["public"]["Tables"]["payment_refunds"]["Row"],
            Database["public"]["Tables"]["payment_refunds"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      payment_refund_ledger_post: {
        Args: {
          p_amount: number | null;
          p_by: string | null;
          p_context: string | null;
          p_event: string | null;
          p_external_ref: string | null;
          p_original: string | null;
          p_reason: string | null;
          p_refund: string | null;
        };
        Returns: Json;
      };
      payment_refund_lookup_failed: {
        Args: { p_error: string | null; p_refund: string | null };
        Returns: Json;
      };
      payment_refund_orphans_list: {
        Args: { p_limit: number | null; p_older_than_seconds: number | null };
        Returns: {
          amount_cents: number;
          created_at: string;
          currency: string;
          payment_external_ref: string;
          receivable_id: string;
          refund_id: string;
        }[];
      };
      payment_refund_request: {
        Args: {
          p_actor: string | null;
          p_amount_cents: number | null;
          p_idempotency_key: string | null;
          p_original_payment: string | null;
          p_reason: string | null;
          p_receivable: string | null;
        };
        Returns: Json;
      };
      payment_refund_settle: {
        Args: {
          p_event: string | null;
          p_external_id: string | null;
          p_refund: string | null;
          p_state: string | null;
        };
        Returns: Json;
      };
      payment_refundable_list: {
        Args: { p_receivable: string | null };
        Returns: {
          amount_cents: number;
          blocked: string;
          currency: string;
          method: string;
          open_cents: number;
          payment_id: string;
          refundable_cents: number;
          refunded_cents: number;
        }[];
      };
      payment_refunds_list: {
        Args: { p_receivable: string | null };
        Returns: {
          amount_cents: number;
          created_at: string;
          currency: string;
          original_payment_id: string;
          reason: string;
          refund_id: string;
          state: string;
        }[];
      };
      payment_session_attach: {
        Args: {
          p_external_id?: string | null;
          p_failed?: boolean | null;
          p_session: string | null;
          p_url_hint?: string | null;
        };
        Returns: Json;
      };
      payment_session_create: {
        Args: {
          p_actor?: string | null;
          p_allowed_methods?: string[] | null;
          p_amount_cents?: number | null;
          p_expires_minutes?: number | null;
          p_idempotency_key: string | null;
          p_order?: string | null;
          p_provider?: string | null;
          p_receivable?: string | null;
        };
        Returns: Json;
      };
      payment_session_expire_stale: {
        Args: { p_grace?: string | null; p_limit?: number | null };
        Returns: Json;
      };
      payment_session_json: {
        Args: {
          s: Omit<
            Database["public"]["Tables"]["payment_sessions"]["Row"],
            Database["public"]["Tables"]["payment_sessions"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      payment_session_lock: {
        Args: { p_session: string | null };
        Returns: {
          allowed_methods: string[];
          amount_cents: number;
          checkout_id: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          expires_at: string;
          external_id: string | null;
          id: string;
          idempotency_key: string;
          kind: string;
          order_id: string | null;
          provider: string;
          receivable_id: string | null;
          state: string;
          superseded_by: string | null;
          updated_at: string;
          url_hint: string | null;
          version: number;
        };
        SetofOptions: {
          from: "*";
          to: "payment_sessions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      payment_sessions_expire_due: {
        Args: { p_grace?: string | null; p_limit?: number | null };
        Returns: Json;
      };
      payments_method_detail_sanitize: { Args: { d: Json | null }; Returns: Json };
      payments_method_detail_valid: { Args: { d: Json | null }; Returns: boolean };
      payments_record: {
        Args: { p_idem: string | null; p_lines: Json | null; p_receivable: string | null };
        Returns: string;
      };
      payments_record_gateway: {
        Args: {
          p_amount_cents: number | null;
          p_currency: string | null;
          p_event?: string | null;
          p_external_ref: string | null;
          p_method?: string | null;
          p_method_detail?: Json | null;
          p_provider: string | null;
          p_session: string | null;
        };
        Returns: Json;
      };
      pickable_version: { Args: { p_version: string | null }; Returns: boolean };
      pod_alert_exists: {
        Args: { p_marker: string | null; p_order: string | null };
        Returns: boolean;
      };
      pod_alert_raise: {
        Args: {
          p_body: string | null;
          p_marker: string | null;
          p_note: string | null;
          p_pod: Omit<
            Database["public"]["Tables"]["pod_orders"]["Row"],
            Database["public"]["Tables"]["pod_orders"]["ComputedFields"]
          > | null;
        };
        Returns: boolean;
      };
      pod_art_approved: { Args: { p_item: string | null }; Returns: boolean };
      pod_art_file_ok: {
        Args: { p_attachment: string | null; p_item: string | null };
        Returns: boolean;
      };
      pod_cancel_json: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["pod_orders"]["Row"],
            Database["public"]["Tables"]["pod_orders"]["ComputedFields"]
          > | null;
          p_replay: boolean | null;
          p_status: string | null;
        };
        Returns: Json;
      };
      pod_cancel_record: {
        Args: {
          p_actor: string | null;
          p_outcome: string | null;
          p_pod_order: string | null;
          p_reason?: string | null;
          p_state?: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_cancel_refund_alert: {
        Args: {
          p_pod: Omit<
            Database["public"]["Tables"]["pod_orders"]["Row"],
            Database["public"]["Tables"]["pod_orders"]["ComputedFields"]
          > | null;
        };
        Returns: undefined;
      };
      pod_cancel_refund_target: {
        Args: {
          p_actor: string | null;
          p_override: boolean | null;
          p_pod_order: string | null;
          p_reason: string | null;
        };
        Returns: Json;
      };
      pod_cancel_request: {
        Args: {
          p_actor: string | null;
          p_confirmed: boolean | null;
          p_pod_order: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_complete_print_file: {
        Args: {
          p_height: number | null;
          p_id: string | null;
          p_version: number | null;
          p_width: number | null;
        };
        Returns: undefined;
      };
      pod_event_apply: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["pod_events"]["Row"],
            Database["public"]["Tables"]["pod_events"]["ComputedFields"]
          > | null;
          p_expected_livemode: boolean | null;
        };
        Returns: Json;
      };
      pod_event_claim_met: {
        Args: { p_claim: string | null; p_confirmed: string | null };
        Returns: boolean;
      };
      pod_event_claims: {
        Args: {
          ev: Omit<
            Database["public"]["Tables"]["pod_events"]["Row"],
            Database["public"]["Tables"]["pod_events"]["ComputedFields"]
          > | null;
        };
        Returns: string[];
      };
      pod_event_confirm: {
        Args: {
          p_event: string | null;
          p_external_id: string | null;
          p_provider_state: string | null;
        };
        Returns: Json;
      };
      pod_event_confirm_target: { Args: { p_event: string | null }; Returns: Json };
      pod_event_exception_open: {
        Args: {
          p_note: string | null;
          p_pod: Omit<
            Database["public"]["Tables"]["pod_orders"]["Row"],
            Database["public"]["Tables"]["pod_orders"]["ComputedFields"]
          > | null;
          p_text: string | null;
        };
        Returns: boolean;
      };
      pod_event_ingest: {
        Args: {
          p_event_id: string | null;
          p_livemode: boolean | null;
          p_payload: Json | null;
          p_provider: string | null;
          p_type: string | null;
        };
        Returns: Json;
      };
      pod_event_outcome: {
        Args: { p_outcome: string | null; p_pod: string | null; p_reason: string | null };
        Returns: Json;
      };
      pod_event_payload_sanitize: { Args: { p: Json | null }; Returns: Json };
      pod_event_process: {
        Args: { p_event: string | null; p_expected_livemode: boolean | null };
        Returns: Json;
      };
      pod_event_reprocess: {
        Args: {
          p_actor: string | null;
          p_attempts: number | null;
          p_event: string | null;
          p_expected_livemode: boolean | null;
          p_reason: string | null;
        };
        Returns: Json;
      };
      pod_events_alert_sweep: {
        Args: {
          p_failed_attempts?: number | null;
          p_limit?: number | null;
          p_stuck_hours?: number | null;
        };
        Returns: number;
      };
      pod_events_due: { Args: { p_limit?: number | null }; Returns: Json };
      pod_events_history: { Args: { p_order: string | null }; Returns: Json };
      pod_exception_actor_check: { Args: { p_actor: string | null }; Returns: undefined };
      pod_exception_cost_actor_check: { Args: { p_actor: string | null }; Returns: undefined };
      pod_exception_cost_record: {
        Args: {
          p_actor: string | null;
          p_amount_cents: number | null;
          p_bearer: string | null;
          p_cost_kind: string | null;
          p_currency: string | null;
          p_exception: string | null;
          p_note: string | null;
          p_reprint_pod_order: string | null;
          p_request_key: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_exception_note: {
        Args: {
          p_actor: string | null;
          p_exception: string | null;
          p_text: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_exception_open: {
        Args: {
          p_actor: string | null;
          p_kind: string | null;
          p_order_number: string | null;
          p_reason: string | null;
          p_tracking_url?: string | null;
        };
        Returns: Json;
      };
      pod_exception_resolve: {
        Args: {
          p_actor: string | null;
          p_exception: string | null;
          p_text: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_link_variant: {
        Args: {
          p_product_uid: string | null;
          p_provider: string | null;
          p_spec: Json | null;
          p_variant: string | null;
          p_version: number | null;
        };
        Returns: string;
      };
      pod_milestone_email: {
        Args: { p_pod: string | null; p_state: string | null };
        Returns: undefined;
      };
      pod_order_blockers: {
        Args: { p_manual?: boolean | null; p_order: string | null };
        Returns: string[];
      };
      pod_order_method_shipping: {
        Args: {
          p_country: string | null;
          p_currency: string | null;
          p_current: boolean | null;
          p_env: string | null;
          p_method: string | null;
          p_order: string | null;
          p_provider: string | null;
        };
        Returns: Json;
      };
      pod_order_paid: { Args: { p_order: string | null }; Returns: boolean };
      pod_priced_quotes: {
        Args: {
          p_country: string | null;
          p_current: boolean | null;
          p_env: string | null;
          p_provider: string | null;
          p_variant: string | null;
        };
        Returns: {
          currency: string;
          environment: string;
          eta_max_days: number;
          eta_min_days: number;
          id: number;
          product_cents: number;
          provider: string;
          quoted_at: string;
          region: string;
          shipment_method: string;
          shipping_cents: number;
          source: string;
          valid_until: string;
        }[];
      };
      pod_print_file_check: {
        Args: {
          p_height: number | null;
          p_mime: string | null;
          p_norm: Json | null;
          p_width: number | null;
        };
        Returns: string;
      };
      pod_print_file_detail: {
        Args: { p_height: number | null; p_norm: Json | null; p_width: number | null };
        Returns: Json;
      };
      pod_print_file_is_current: { Args: { p_id: string | null }; Returns: boolean };
      pod_print_file_key: {
        Args: { p_id: string | null; p_purpose: string | null };
        Returns: string;
      };
      pod_print_spec_hash: { Args: { p_spec: Json | null }; Returns: string };
      pod_print_spec_normalize: { Args: { p_spec: Json | null }; Returns: Json };
      pod_record_quote: {
        Args: {
          p_country: string | null;
          p_currency: string | null;
          p_eta_max_days: number | null;
          p_eta_min_days: number | null;
          p_product_cents: number | null;
          p_product_uid: string | null;
          p_provider: string | null;
          p_quote_ref: string | null;
          p_region: string | null;
          p_shipment_method: string | null;
          p_shipping_cents: number | null;
          p_source: string | null;
          p_valid_until: string | null;
          p_variant: string | null;
        };
        Returns: number;
      };
      pod_register_print_file: {
        Args: {
          p_attachment: string | null;
          p_link: string | null;
          p_media_version: string | null;
        };
        Returns: string;
      };
      pod_reject_print_file: {
        Args: { p_id: string | null; p_reason: string | null; p_version: number | null };
        Returns: undefined;
      };
      pod_reprint_blockers: {
        Args: { p_note: string | null; p_order: string | null };
        Returns: string[];
      };
      pod_reprint_estimate: { Args: { p_pod_order: string | null }; Returns: number };
      pod_reprint_limit_set: {
        Args: { p_max: number | null; p_version: number | null };
        Returns: number;
      };
      pod_reprint_prepare: {
        Args: {
          p_actor: string | null;
          p_confirmed: boolean | null;
          p_cost_bearer: string | null;
          p_note: string | null;
          p_pod_order: string | null;
          p_reason_code: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_reprint_preview: { Args: { p_order: string | null }; Returns: Json };
      pod_resend_prepare: {
        Args: {
          p_actor: string | null;
          p_confirmed: boolean | null;
          p_pod_order: string | null;
          p_reason: string | null;
          p_search_outcome: string | null;
          p_searched_at: string | null;
          p_searched_reference: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_send_blockers: {
        Args: { p_manual: boolean | null; p_order: string | null };
        Returns: string[];
      };
      pod_send_claim: {
        Args: {
          p_actor: string | null;
          p_manual?: boolean | null;
          p_order: string | null;
          p_reason?: string | null;
        };
        Returns: Json;
      };
      pod_send_gate: {
        Args: { p_manual?: boolean | null; p_order: string | null; p_reason?: string | null };
        Returns: string[];
      };
      pod_send_hard_blockers: { Args: { p_order: string | null }; Returns: string[] };
      pod_send_payload: { Args: { p_pod_order: string | null }; Returns: Json };
      pod_send_record: {
        Args: {
          p_error?: string | null;
          p_external_id?: string | null;
          p_outcome: string | null;
          p_pod_order: string | null;
          p_state?: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_send_split_flag: { Args: { p_pod_order: string | null }; Returns: Json };
      pod_send_stuck_list: { Args: { p_limit?: number | null }; Returns: Json };
      pod_set_destination: {
        Args: {
          p_country: string | null;
          p_evidence: string | null;
          p_fulfillment_country: string | null;
          p_link: string | null;
          p_status: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      pod_set_link_status: {
        Args: { p_link: string | null; p_status: string | null; p_version: number | null };
        Returns: undefined;
      };
      pod_shipment_email: { Args: { p_shipment: string | null }; Returns: undefined };
      pod_shipment_record: {
        Args: {
          p_actor: string | null;
          p_carrier: string | null;
          p_items?: Json | null;
          p_pod_order: string | null;
          p_source: string | null;
          p_tracking_code: string | null;
          p_tracking_url?: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_shipping_method_override: {
        Args: {
          p_method: string | null;
          p_order: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      pod_store_ack_image: {
        Args: {
          p_id: string | null;
          p_image_version: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_begin_action: {
        Args: {
          p_action: string | null;
          p_id: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_begin_create: {
        Args: {
          p_image_version: string | null;
          p_mapping: Json | null;
          p_placeholder: string | null;
          p_product: string | null;
          p_store_id: string | null;
          p_template_id: string | null;
        };
        Returns: Json;
      };
      pod_store_event_observe: {
        Args: { p_event: string | null; p_observation: Json | null };
        Returns: Json;
      };
      pod_store_event_process: {
        Args: { p_event: string | null; p_expected_livemode: boolean | null };
        Returns: Json;
      };
      pod_store_finish_action: {
        Args: {
          p_action: string | null;
          p_code: string | null;
          p_id: string | null;
          p_outcome: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_finish_delete: {
        Args: { p_id: string | null; p_version: number | null };
        Returns: Json;
      };
      pod_store_link_variants: {
        Args: { p_id: string | null; p_version: number | null };
        Returns: Json;
      };
      pod_store_links_set: {
        Args: { p_store: string | null; p_to: string | null };
        Returns: number;
      };
      pod_store_lock: {
        Args: { p_id: string | null; p_version: number | null };
        Returns: {
          correlation_tag: string;
          created_at: string;
          created_by: string | null;
          gelato_product_id: string | null;
          gelato_status: string | null;
          id: string;
          image_version_id: string;
          last_error: string | null;
          last_error_code: string | null;
          last_observed_at: string | null;
          last_webhook_at: string | null;
          links_synced: boolean;
          op: string | null;
          op_lease_expires_at: string | null;
          placeholder_name: string;
          product_id: string;
          provider: string;
          pushed_at: string | null;
          pushed_description_hash: string | null;
          pushed_title: string | null;
          remote_missing: boolean;
          state: string;
          store_id: string;
          template_id: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        SetofOptions: {
          from: "*";
          to: "pod_store_products";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      pod_store_log: {
        Args: {
          p_action: string | null;
          p_code: string | null;
          p_from: string | null;
          p_id: string | null;
          p_outcome: string | null;
          p_reason: string | null;
          p_status: string | null;
          p_to: string | null;
        };
        Returns: undefined;
      };
      pod_store_mark_create_failed: {
        Args: {
          p_code: string | null;
          p_id: string | null;
          p_reason: string | null;
          p_unknown: boolean | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_open_orders: { Args: { p_id: string | null }; Returns: number };
      pod_store_record_create: {
        Args: {
          p_description_hash: string | null;
          p_gelato_product_id: string | null;
          p_gelato_status: string | null;
          p_id: string | null;
          p_title: string | null;
          p_variants: Json | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_record_missing: {
        Args: {
          p_id: string | null;
          p_observed_at: string | null;
          p_observed_store_id: string | null;
          p_source: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_record_remote: {
        Args: {
          p_error_code: string | null;
          p_gelato_status: string | null;
          p_id: string | null;
          p_observed_at: string | null;
          p_source: string | null;
          p_variants: Json | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_record_update: {
        Args: {
          p_description_hash: string | null;
          p_id: string | null;
          p_title: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      pod_store_remote_apply: {
        Args: {
          p_advance: boolean | null;
          p_error_code: string | null;
          p_gelato_status: string | null;
          p_observed_at: string | null;
          p_row: Omit<
            Database["public"]["Tables"]["pod_store_products"]["Row"],
            Database["public"]["Tables"]["pod_store_products"]["ComputedFields"]
          > | null;
          p_source: string | null;
          p_variants: Json | null;
        };
        Returns: Json;
      };
      pod_store_remote_missing: {
        Args: {
          p_event_deleted: boolean | null;
          p_observed_at: string | null;
          p_observed_store: string | null;
          p_row: Omit<
            Database["public"]["Tables"]["pod_store_products"]["Row"],
            Database["public"]["Tables"]["pod_store_products"]["ComputedFields"]
          > | null;
          p_source: string | null;
        };
        Returns: Json;
      };
      pod_store_status_state: { Args: { p_status: string | null }; Returns: string };
      pod_store_transition_ok: {
        Args: { p_from: string | null; p_to: string | null };
        Returns: boolean;
      };
      pod_store_webhook_apply: { Args: { p_event: string | null }; Returns: Json };
      pod_submit_blocked_record: {
        Args: { p_blockers: string[] | null; p_order: string | null };
        Returns: boolean;
      };
      pod_submit_context: { Args: Record<PropertyKey, never>; Returns: Json };
      pod_submit_enqueue: { Args: { p_order: string | null }; Returns: string };
      pod_submit_sweep: { Args: { p_limit?: number | null }; Returns: number };
      pod_unsent_notify: {
        Args: { p_limit?: number | null; p_minutes?: number | null };
        Returns: number;
      };
      portal_add_link: {
        Args: { p_title: string | null; p_token: string | null; p_url: string | null };
        Returns: Json;
      };
      portal_gate: { Args: { p_token: string | null }; Returns: Json };
      portal_generate_password: { Args: Record<PropertyKey, never>; Returns: string };
      portal_grant_ok: { Args: { p_link: string | null }; Returns: boolean };
      portal_open_upload: {
        Args: {
          p_display_key: string | null;
          p_mime: string | null;
          p_name: string | null;
          p_size: number | null;
          p_storage_key: string | null;
          p_thumb_key: string | null;
          p_token: string | null;
        };
        Returns: Json;
      };
      portal_references_event: {
        Args: { p_number: string | null; p_order: string | null; p_text: string | null };
        Returns: undefined;
      };
      portal_references_open: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          > | null;
        };
        Returns: boolean;
      };
      portal_reject_upload: {
        Args: { p_session: string | null; p_token: string | null };
        Returns: undefined;
      };
      portal_remove_attachment: {
        Args: { p_id: string | null; p_token: string | null };
        Returns: Json;
      };
      portal_remove_link: { Args: { p_id: string | null; p_token: string | null }; Returns: Json };
      portal_upload_context: { Args: { p_token: string | null }; Returns: Json };
      portal_upload_session: {
        Args: { p_session: string | null; p_token: string | null };
        Returns: Json;
      };
      pos_add_cash_movement: {
        Args: {
          p_amount_cents: number | null;
          p_kind: string | null;
          p_reason: string | null;
          p_session: string | null;
        };
        Returns: string;
      };
      pos_catalog: {
        Args: { p_orders: boolean | null; p_session: string | null };
        Returns: {
          available: number;
          category_id: string;
          category_name: string;
          category_order: number;
          collection_id: string;
          collection_name: string;
          haystack: string;
          id: string;
          label: string;
          offer: string;
          pack_id: string;
          price_cents: number;
          product_id: string;
          product_name: string;
          sku: string;
          sold: number;
          supply: string;
        }[];
      };
      pos_catalog_guard: {
        Args: { p_orders: boolean | null; p_session: string | null };
        Returns: undefined;
      };
      pos_catalog_menu: {
        Args: { p_orders: boolean | null; p_session: string | null };
        Returns: {
          category_id: string;
          category_name: string;
          collection_id: string;
          collection_name: string;
          items: number;
          sample_product: string;
        }[];
      };
      pos_catalog_page: {
        Args: {
          p_category: string | null;
          p_collection: string | null;
          p_limit: number | null;
          p_offset: number | null;
          p_orders: boolean | null;
          p_search: string | null;
          p_session: string | null;
        };
        Returns: {
          available: number;
          category_id: string;
          collection_id: string;
          id: string;
          label: string;
          offer: string;
          pack_id: string;
          price_cents: number;
          product_id: string;
          product_name: string;
          sku: string;
          sold: number;
          supply: string;
          total: number;
        }[];
      };
      pos_close_session: {
        Args: { p_counted_cents: number | null; p_note: string | null; p_session: string | null };
        Returns: undefined;
      };
      pos_create_order: {
        Args: {
          p_customer: string | null;
          p_delivery: string | null;
          p_due: string | null;
          p_idem: string | null;
          p_items: Json | null;
          p_notes: string | null;
          p_payments: Json | null;
          p_responsible: string | null;
          p_session: string | null;
          p_terms: string | null;
        };
        Returns: string;
      };
      pos_create_sale: {
        Args: {
          p_customer: string | null;
          p_discount_cents: number | null;
          p_discount_percent: number | null;
          p_due: string | null;
          p_idem: string | null;
          p_items: Json | null;
          p_payments: Json | null;
          p_session: string | null;
          p_zero_reason: string | null;
        };
        Returns: string;
      };
      pos_fold: { Args: { p_text: string | null }; Returns: string };
      pos_lock: {
        Args: { p_session: string | null };
        Returns: {
          blind_count: boolean;
          channel: string;
          close_note: string | null;
          closed_at: string | null;
          closed_by: string | null;
          counted_cash_cents: number | null;
          device_label: string | null;
          difference_cents: number | null;
          expected_cash_cents: number | null;
          fair_id: string | null;
          id: string;
          number: number;
          opened_at: string;
          opened_by: string;
          opening_float_cents: number;
          reopened_count: number;
          status: string;
        };
        SetofOptions: {
          from: "*";
          to: "pos_sessions";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      pos_log: {
        Args: { p_action: string | null; p_detail: string | null; p_session: string | null };
        Returns: undefined;
      };
      pos_open_session: {
        Args: {
          p_blind: boolean | null;
          p_channel: string | null;
          p_device: string | null;
          p_fair: string | null;
          p_float_cents: number | null;
        };
        Returns: string;
      };
      pos_reopen_session: {
        Args: { p_reason: string | null; p_session: string | null };
        Returns: undefined;
      };
      pos_sale_by_key: {
        Args: { p_key: string | null };
        Returns: {
          id: string;
          number: string;
          total_cents: number;
        }[];
      };
      pos_session_sales: {
        Args: { p_session: string | null };
        Returns: {
          created_at: string;
          customer_name: string;
          id: string;
          number: string;
          payments: Json;
          receivable_id: string;
          received_cents: number;
          returned_cents: number;
          status: string;
          to_collect_cents: number;
          to_refund_cents: number;
          total_cents: number;
        }[];
      };
      pos_session_totals: {
        Args: { p_session: string | null };
        Returns: {
          by_method: Json;
          cash_cents: number;
          expected_cash_cents: number;
          sales_cents: number;
          sales_count: number;
          supplies_cents: number;
          withdrawals_cents: number;
        }[];
      };
      pos_sessions_list: {
        Args: { p_limit?: number | null };
        Returns: {
          blind_count: boolean;
          channel: string;
          closed_at: string;
          counted_cash_cents: number;
          difference_cents: number;
          expected_cash_cents: number;
          fair_id: string;
          fair_name: string;
          id: string;
          number: number;
          opened_at: string;
          opened_by: string;
          opener_name: string;
          opening_float_cents: number;
          reopened_count: number;
          sales_cents: number;
          sales_count: number;
          status: string;
        }[];
      };
      pos_sessions_page: {
        Args: { p_limit: number | null; p_offset: number | null };
        Returns: {
          blind_count: boolean;
          channel: string;
          closed_at: string;
          counted_cash_cents: number;
          difference_cents: number;
          expected_cash_cents: number;
          fair_id: string;
          fair_name: string;
          id: string;
          number: number;
          opened_at: string;
          opened_by: string;
          opener_name: string;
          opening_float_cents: number;
          reopened_count: number;
          sales_cents: number;
          sales_count: number;
          status: string;
          total: number;
        }[];
      };
      prepare_order_item: {
        Args: { p_item: string | null; p_quantity: number | null };
        Returns: undefined;
      };
      product_is_ready: { Args: { p_product: string | null }; Returns: boolean };
      product_slug_candidate: {
        Args: { p_locale: string | null; p_name: string | null; p_product: string | null };
        Returns: string;
      };
      product_slug_ensure: {
        Args: { p_locale: string | null; p_product: string | null };
        Returns: undefined;
      };
      profile_can: { Args: { p_action: string | null; p_user: string | null }; Returns: boolean };
      purchase_needs: {
        Args: Record<PropertyKey, never>;
        Returns: {
          available: number;
          flagged_at: string;
          incoming: number;
          item_id: string;
          kind: string;
          min_quantity: number;
          name: string;
          price_cents: number;
          shortage: number;
          suggested: number;
          supplier_id: string;
          supplier_item_id: string;
          supplier_item_name: string;
          supplier_name: string;
          tracked: boolean;
          unit: string;
          unit_factor: number;
          unit_label: string;
        }[];
      };
      purchase_to_expense: { Args: { p_purchase: string | null }; Returns: string };
      purge_expired_virtual_folders: { Args: Record<PropertyKey, never>; Returns: undefined };
      purge_order_files: { Args: { p_order: string | null }; Returns: undefined };
      rate_limit_hit: {
        Args: { p_key: string | null; p_limit: number | null; p_window: string | null };
        Returns: Json;
      };
      rate_limit_purge: { Args: { p_older_than: string | null }; Returns: number };
      receivable_create: {
        Args: {
          p_base: number | null;
          p_customer: string | null;
          p_deposit: number | null;
          p_due: string | null;
          p_order: string | null;
          p_sale: string | null;
        };
        Returns: string;
      };
      receivable_due: { Args: { p_receivable: string | null }; Returns: number };
      receivable_received: { Args: { p_receivable: string | null }; Returns: number };
      receivable_set_due: {
        Args: {
          p_reason: string | null;
          p_receivable: string | null;
          p_source_id: string | null;
          p_source_type: string | null;
          p_target: number | null;
        };
        Returns: undefined;
      };
      receive_purchase: {
        Args: {
          p_allow_over?: boolean | null;
          p_idem: string | null;
          p_lines: Json | null;
          p_note: string | null;
          p_purchase: string | null;
          p_received_on: string | null;
        };
        Returns: string;
      };
      refresh_order_item: {
        Args: { p_item: string | null; p_reason: string | null; p_version: number | null };
        Returns: Json;
      };
      refresh_sale_costs: {
        Args: { p_reason: string | null; p_sale: string | null };
        Returns: number;
      };
      refund_payment: {
        Args: {
          p_amount: number | null;
          p_date: string | null;
          p_idem: string | null;
          p_method: string | null;
          p_original: string | null;
          p_reason: string | null;
          p_receivable: string | null;
        };
        Returns: string;
      };
      register_payments: {
        Args: { p_idem: string | null; p_lines: Json | null; p_receivable: string | null };
        Returns: string;
      };
      register_sale_return: {
        Args: {
          p_idem: string | null;
          p_items: Json | null;
          p_reason: string | null;
          p_restock: boolean | null;
          p_sale: string | null;
        };
        Returns: string;
      };
      register_stock_movement: {
        Args: {
          p_idem?: string | null;
          p_item: string | null;
          p_kind: string | null;
          p_occurred?: string | null;
          p_quantity: number | null;
          p_reason: string | null;
        };
        Returns: string;
      };
      reject_order_upload: { Args: { p_session: string | null }; Returns: undefined };
      reject_upload_session: { Args: { p_session: string | null }; Returns: undefined };
      remove_fair_packing_item: { Args: { p_pack: string | null }; Returns: undefined };
      remove_from_virtual_folder: {
        Args: { p_assets: string[] | null; p_id: string | null };
        Returns: number;
      };
      remove_order_attachment: {
        Args: { p_id: string | null; p_reason: string | null };
        Returns: undefined;
      };
      remove_order_reference_link: { Args: { p_id: string | null }; Returns: undefined };
      rename_media_folder: {
        Args: { p_id: string | null; p_name: string | null };
        Returns: undefined;
      };
      report_cashflow: {
        Args: {
          p_bucket: string | null;
          p_currency: string | null;
          p_from: string | null;
          p_to: string | null;
        };
        Returns: {
          bucket: string;
          currency: string;
          net_cents: number;
          receipts_cents: number;
          refunds_cents: number;
          reversals_cents: number;
          supplier_net_cents: number;
        }[];
      };
      report_channels: {
        Args: {
          p_category: string | null;
          p_collection: string | null;
          p_currency: string | null;
          p_from: string | null;
          p_offer: string | null;
          p_product: string | null;
          p_to: string | null;
        };
        Returns: {
          channel: string;
          cost_cents: number;
          cost_missing: boolean;
          currency: string;
          name: string;
          net_cents: number;
          sales: number;
          units: number;
        }[];
      };
      report_check_range: {
        Args: { p_from: string | null; p_to: string | null };
        Returns: undefined;
      };
      report_currency: { Args: { p_currency: string | null }; Returns: string };
      report_fairs: {
        Args: {
          p_from: string | null;
          p_limit: number | null;
          p_offset: number | null;
          p_to: string | null;
        };
        Returns: {
          cost_cents: number;
          cost_missing: boolean;
          expenses_cents: number;
          label: string;
          net_cents: number;
          result_cents: number;
          sales: number;
          total_rows: number;
        }[];
      };
      report_filter_options: { Args: Record<PropertyKey, never>; Returns: Json };
      report_lines: {
        Args: {
          p_category: string | null;
          p_channel: string | null;
          p_collection: string | null;
          p_currency: string | null;
          p_from: string | null;
          p_offer: string | null;
          p_product: string | null;
          p_to: string | null;
        };
        Returns: {
          category_id: string;
          collection_id: string;
          cost_cents: number;
          cost_quality: string;
          description: string;
          offer: string;
          product_id: string;
          quantity: number;
          returned_credit_cents: number;
          revenue_cents: number;
          sale_id: string;
          sale_item_id: string;
          sku: string;
          units_net: number;
          variant_id: string;
        }[];
      };
      report_overview: {
        Args: {
          p_category: string | null;
          p_channel: string | null;
          p_collection: string | null;
          p_currency: string | null;
          p_from: string | null;
          p_offer: string | null;
          p_product: string | null;
          p_to: string | null;
        };
        Returns: Json;
      };
      report_sales_base: {
        Args: {
          p_category: string | null;
          p_channel: string | null;
          p_collection: string | null;
          p_currency: string | null;
          p_from: string | null;
          p_offer: string | null;
          p_product: string | null;
          p_to: string | null;
          p_with_shipping: boolean | null;
        };
        Returns: {
          actual_lines: number;
          channel: string;
          channel_ref: string;
          cost_cents: number;
          estimated_lines: number;
          lines: number;
          missing_lines: number;
          partial_lines: number;
          returned_credit_cents: number;
          revenue_cents: number;
          sale_date: string;
          sale_id: string;
          units: number;
        }[];
      };
      report_search_products: {
        Args: { p_search: string | null };
        Returns: {
          id: string;
          name: string;
        }[];
      };
      report_series: {
        Args: {
          p_bucket: string | null;
          p_category: string | null;
          p_channel: string | null;
          p_collection: string | null;
          p_currency: string | null;
          p_from: string | null;
          p_offer: string | null;
          p_product: string | null;
          p_to: string | null;
        };
        Returns: {
          bucket: string;
          cost_cents: number;
          currency: string;
          net_cents: number;
          sales: number;
          units: number;
        }[];
      };
      report_top_items: {
        Args: {
          p_category: string | null;
          p_channel: string | null;
          p_collection: string | null;
          p_currency: string | null;
          p_from: string | null;
          p_group: string | null;
          p_limit: number | null;
          p_offer: string | null;
          p_offset: number | null;
          p_order: string | null;
          p_product: string | null;
          p_to: string | null;
        };
        Returns: {
          cost_cents: number;
          cost_missing: boolean;
          currency: string;
          group_key: string;
          label: string;
          revenue_cents: number;
          total_rows: number;
          units: number;
        }[];
      };
      resolve_media_share: {
        Args: {
          p_folder?: string | null;
          p_grant?: string | null;
          p_record?: boolean | null;
          p_token: string | null;
        };
        Returns: Json;
      };
      resolve_notifications: {
        Args: { p_kind?: string | null; p_ref_id: string | null; p_ref_type: string | null };
        Returns: number;
      };
      resolve_order_art: { Args: { p_token: string | null }; Returns: Json };
      resolve_order_portal: {
        Args: { p_record?: boolean | null; p_token: string | null };
        Returns: Json;
      };
      resolve_order_quote: { Args: { p_token: string | null }; Returns: Json };
      resolve_order_references: { Args: { p_token: string | null }; Returns: Json };
      respond_order_quote: {
        Args: {
          p_kind: string | null;
          p_message: string | null;
          p_name: string | null;
          p_quote: string | null;
          p_token: string | null;
        };
        Returns: Json;
      };
      return_applied_cents: {
        Args: { p_receivable: string | null; p_return: string | null };
        Returns: number;
      };
      return_event: {
        Args: {
          p_action: string | null;
          p_actor: string | null;
          p_from: string | null;
          p_note: string | null;
          p_return: string | null;
          p_to: string | null;
        };
        Returns: undefined;
      };
      return_policy_set: {
        Args: { p_country: string | null; p_days: number | null; p_version: number | null };
        Returns: number;
      };
      return_refund_target: {
        Args: { p_actor: string | null; p_return: string | null };
        Returns: Json;
      };
      return_request_close: {
        Args: { p_id: string | null; p_note: string | null; p_version: number | null };
        Returns: number;
      };
      return_request_decide: {
        Args: {
          p_approve: boolean | null;
          p_bearer: string | null;
          p_id: string | null;
          p_note: string | null;
          p_refund_cents: number | null;
          p_version: number | null;
        };
        Returns: number;
      };
      return_request_open: {
        Args: { p_items: Json | null; p_order: string | null; p_reason: string | null };
        Returns: string;
      };
      return_request_receive: {
        Args: { p_id: string | null; p_note: string | null; p_version: number | null };
        Returns: number;
      };
      return_request_refund_link: {
        Args: { p_actor: string | null; p_refund: string | null; p_return: string | null };
        Returns: Json;
      };
      reverse_payment: {
        Args: { p_payment: string | null; p_reason: string | null };
        Returns: string;
      };
      reverse_purchase_receipt: {
        Args: { p_reason: string | null; p_receipt: string | null };
        Returns: undefined;
      };
      reverse_stock_movement: {
        Args: { p_movement: string | null; p_reason: string | null };
        Returns: string;
      };
      review_admin_approve: {
        Args: { p_id: string | null; p_version: number | null };
        Returns: Json;
      };
      review_admin_delete: {
        Args: { p_id: string | null; p_version: number | null };
        Returns: Json;
      };
      review_admin_list: {
        Args: { p_limit?: number | null; p_offset?: number | null; p_status: string | null };
        Returns: Json;
      };
      review_admin_moderate: {
        Args: {
          p_id: string | null;
          p_reason: string | null;
          p_to: string | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      review_admin_reject: {
        Args: { p_id: string | null; p_reason: string | null; p_version: number | null };
        Returns: Json;
      };
      review_delete_own: { Args: { p_token: string | null }; Returns: Json };
      review_first_name: { Args: { p_order: string | null }; Returns: string };
      review_order_fully_refunded: { Args: { p_order: string | null }; Returns: boolean };
      review_peek: { Args: { p_token: string | null }; Returns: Json };
      review_public_list: {
        Args: { p_page?: number | null; p_page_size?: number | null; p_product: string | null };
        Returns: Json;
      };
      review_request_block_reason: { Args: { p_item: string | null }; Returns: string };
      review_request_dispatch: { Args: { p_limit?: number | null }; Returns: number };
      review_request_email: { Args: { p_order: string | null }; Returns: string };
      review_request_live: {
        Args: { p_item: string | null; p_token: string | null };
        Returns: boolean;
      };
      review_request_schedule: { Args: { p_item: string | null }; Returns: boolean };
      review_request_send_failed: {
        Args: { p_item: string | null; p_outcome: string | null; p_token: string | null };
        Returns: boolean;
      };
      review_request_sweep: { Args: { p_limit?: number | null }; Returns: number };
      review_requests_void: {
        Args: { p_item?: string | null; p_order: string | null };
        Returns: undefined;
      };
      review_submit: {
        Args: {
          p_anonymous: boolean | null;
          p_body: string | null;
          p_rating: number | null;
          p_token: string | null;
        };
        Returns: Json;
      };
      review_token_hash: { Args: { p_token: string | null }; Returns: string };
      revoke_media_share: { Args: { p_id: string | null }; Returns: undefined };
      revoke_order_portal_link: { Args: { p_order: string | null }; Returns: undefined };
      sale_catalog: {
        Args: { p_fair: string | null };
        Returns: {
          available: number;
          category_id: string;
          category_name: string;
          collection_id: string;
          collection_name: string;
          id: string;
          label: string;
          options: Json;
          price_cents: number;
          product_id: string;
          product_name: string;
          sku: string;
        }[];
      };
      sale_catalog_facets: {
        Args: {
          p_category: string | null;
          p_collection: string | null;
          p_fair: string | null;
          p_in_stock: boolean | null;
          p_search: string | null;
        };
        Returns: Json;
      };
      sale_cost_snapshot: { Args: { p_sale: string | null }; Returns: undefined };
      save_calendar_entry: {
        Args: {
          p_assignee: string | null;
          p_description: string | null;
          p_end_time: string | null;
          p_ends_on: string | null;
          p_id: string | null;
          p_remind_days: number | null;
          p_start_time: string | null;
          p_starts_on: string | null;
          p_title: string | null;
          p_visibility: string | null;
        };
        Returns: string;
      };
      save_expense: {
        Args: {
          p_allocations: Json | null;
          p_amount: number | null;
          p_category: string | null;
          p_confirm: boolean | null;
          p_description: string | null;
          p_due: string | null;
          p_id: string | null;
          p_installments?: Json | null;
          p_nature: string | null;
          p_occurred: string | null;
          p_reference: string | null;
          p_supplier: string | null;
          p_supplier_id?: string | null;
        };
        Returns: string;
      };
      save_fair: {
        Args: {
          p_access: string | null;
          p_address: string | null;
          p_application: string | null;
          p_contact: string | null;
          p_edition: string | null;
          p_ends: string | null;
          p_final_notes: string | null;
          p_id: string | null;
          p_kind: string | null;
          p_name: string | null;
          p_notes: string | null;
          p_organizer: string | null;
          p_power: string | null;
          p_responsible: string | null;
          p_rules: string | null;
          p_series: string | null;
          p_setup: string | null;
          p_signup: string | null;
          p_stand: string | null;
          p_starts: string | null;
          p_teardown: string | null;
          p_venue: string | null;
          p_version: number | null;
        };
        Returns: string;
      };
      save_fair_budget_item: {
        Args: {
          p_amount: number | null;
          p_category: string | null;
          p_description: string | null;
          p_fair: string | null;
          p_id: string | null;
        };
        Returns: string;
      };
      save_fair_packing_item: {
        Args: { p_fair: string | null; p_planned: number | null; p_stock_item: string | null };
        Returns: string;
      };
      save_order_chat_template: {
        Args: { p_body: string | null; p_id: string | null; p_title: string | null };
        Returns: string;
      };
      save_purchase: {
        Args: {
          p_expected: string | null;
          p_id: string | null;
          p_lines: Json | null;
          p_notes: string | null;
          p_ref: string | null;
          p_shipping: number | null;
          p_supplier: string | null;
          p_version: number | null;
          p_via: string | null;
        };
        Returns: string;
      };
      save_role: {
        Args: {
          p_actions: string[] | null;
          p_description: string | null;
          p_id: string | null;
          p_name: string | null;
        };
        Returns: string;
      };
      save_supplier_item: {
        Args: {
          p_code: string | null;
          p_id: string | null;
          p_lead: number | null;
          p_min_qty: number | null;
          p_name: string | null;
          p_preferred: boolean | null;
          p_price: number | null;
          p_status: string | null;
          p_stock_item: string | null;
          p_supplier: string | null;
          p_unit_factor: number | null;
          p_unit_label: string | null;
          p_url: string | null;
        };
        Returns: string;
      };
      save_variant: {
        Args: {
          p_cost: number | null;
          p_expected_version: number | null;
          p_id: string | null;
          p_lead: number | null;
          p_option_ids: string[] | null;
          p_price: number | null;
          p_product: string | null;
          p_set_cost: boolean | null;
          p_sku: string | null;
          p_status: string | null;
          p_supply: string | null;
        };
        Returns: string;
      };
      search_order_catalog: {
        Args: {
          p_category: string | null;
          p_collection: string | null;
          p_in_stock: boolean | null;
          p_limit: number | null;
          p_offset: number | null;
          p_options: Json | null;
          p_search: string | null;
          p_sort: string | null;
        };
        Returns: {
          available: number;
          category_id: string;
          category_name: string;
          collection_id: string;
          collection_name: string;
          id: string;
          label: string;
          offer: string;
          options: Json;
          price_cents: number;
          product_id: string;
          product_name: string;
          sku: string;
          supply: string;
          total: number;
        }[];
      };
      search_order_variants: {
        Args: { p_search: string | null };
        Returns: {
          available: number;
          id: string;
          label: string;
          offer: string;
          price_cents: number;
          product_name: string;
          sku: string;
          supply: string;
        }[];
      };
      search_sale_variants: {
        Args: {
          p_category: string | null;
          p_collection: string | null;
          p_fair: string | null;
          p_in_stock: boolean | null;
          p_limit: number | null;
          p_offset: number | null;
          p_options: Json | null;
          p_search: string | null;
          p_sort: string | null;
        };
        Returns: {
          available: number;
          category_id: string;
          category_name: string;
          collection_id: string;
          collection_name: string;
          id: string;
          label: string;
          options: Json;
          price_cents: number;
          product_id: string;
          product_name: string;
          sku: string;
          total: number;
        }[];
      };
      send_order_quote: {
        Args: {
          p_order: string | null;
          p_payment_notes: string | null;
          p_valid_days: number | null;
        };
        Returns: number;
      };
      set_buy_flag: { Args: { p_flag: boolean | null; p_item: string | null }; Returns: undefined };
      set_calendar_entry_status: {
        Args: { p_id: string | null; p_status: string | null };
        Returns: undefined;
      };
      set_collection_cover: {
        Args: { p_alt: string | null; p_collection: string | null; p_version: string | null };
        Returns: undefined;
      };
      set_cost_entry_amount: {
        Args: { p_amount: number | null; p_entry: string | null };
        Returns: undefined;
      };
      set_fair_status: {
        Args: {
          p_fair: string | null;
          p_reason: string | null;
          p_status: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      set_fair_task_done: {
        Args: { p_done: boolean | null; p_task: string | null };
        Returns: undefined;
      };
      set_order_blocked: {
        Args: { p_order: string | null; p_reason: string | null };
        Returns: undefined;
      };
      set_order_chat_hours: { Args: { p_text: string | null }; Returns: undefined };
      set_order_fair: {
        Args: { p_fair: string | null; p_order: string | null };
        Returns: undefined;
      };
      set_order_portal_password: {
        Args: { p_order: string | null; p_password: string | null };
        Returns: string;
      };
      set_order_portal_prices: {
        Args: { p_order: string | null; p_show_prices: boolean | null };
        Returns: undefined;
      };
      set_order_task_status: {
        Args: { p_status: string | null; p_task: string | null };
        Returns: undefined;
      };
      set_product_attributes: {
        Args: { p_attribute_ids: string[] | null; p_product: string | null };
        Returns: undefined;
      };
      set_product_images: {
        Args: { p_items: Json | null; p_product: string | null };
        Returns: undefined;
      };
      set_purchase_expected: {
        Args: { p_expected: string | null; p_id: string | null };
        Returns: undefined;
      };
      set_stock_item_cost: {
        Args: { p_cost: number | null; p_item: string | null };
        Returns: undefined;
      };
      set_variant_image: {
        Args: { p_alt: string | null; p_variant: string | null; p_version: string | null };
        Returns: undefined;
      };
      set_variant_options: {
        Args: { p_option_ids: string[] | null; p_variant: string | null };
        Returns: undefined;
      };
      shop_analytics_count: {
        Args: {
          p_event: string | null;
          p_language: string | null;
          p_market: string | null;
          p_product: string | null;
        };
        Returns: undefined;
      };
      shop_analytics_purge: { Args: { p_limit: number | null }; Returns: number };
      shop_analytics_report: {
        Args: { p_from: string | null; p_to: string | null };
        Returns: Json;
      };
      shop_analytics_window: {
        Args: { p_from: string | null; p_to: string | null };
        Returns: undefined;
      };
      shop_awaiting_orders_list: {
        Args: {
          p_limit?: number | null;
          p_offset?: number | null;
          p_search?: string | null;
          p_status?: string | null;
        };
        Returns: {
          buyer_email: string;
          buyer_name: string;
          checkout_state: string;
          created_at: string;
          currency: string;
          expires_at: string;
          market_name: string;
          number: string;
          order_id: string;
          public_code: string;
          status: string;
          total_cents: number;
          total_count: number;
        }[];
      };
      shop_bag_country_count: { Args: { p_country: string | null }; Returns: undefined };
      shop_bag_country_report: {
        Args: { p_from: string | null; p_to: string | null };
        Returns: Json;
      };
      shop_cap_reached: { Args: Record<PropertyKey, never>; Returns: boolean };
      shop_cap_usage: {
        Args: Record<PropertyKey, never>;
        Returns: {
          next_daily_free_at: string;
          next_weekly_free_at: string;
          orders_24h: number;
          orders_7d: number;
        }[];
      };
      shop_cart_add: {
        Args: {
          p_market: string | null;
          p_quantity: number | null;
          p_token_hash: string | null;
          p_variant: string | null;
        };
        Returns: Json;
      };
      shop_cart_claim: {
        Args: {
          p_new_token_hash: string | null;
          p_session_hash: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      shop_cart_clear: { Args: { p_token_hash: string | null }; Returns: Json };
      shop_cart_create:
        | { Args: { p_market: string | null; p_token_hash: string | null }; Returns: Json }
        | {
            Args: {
              p_currency: string | null;
              p_market: string | null;
              p_token_hash: string | null;
            };
            Returns: Json;
          };
      shop_cart_gate: { Args: { p_market: string | null }; Returns: undefined };
      shop_cart_get: { Args: { p_token_hash: string | null }; Returns: Json };
      shop_cart_line_price: {
        Args: { p_currency: string | null; p_market: string | null; p_variant: string | null };
        Returns: Record<string, unknown>;
      };
      shop_cart_load: {
        Args: { p_token_hash: string | null };
        Returns: {
          account_id: string | null;
          country_code: string;
          created_at: string;
          currency: string;
          expires_at: string;
          id: string;
          last_seen_at: string;
          market_id: string;
          region: string | null;
          revision: number;
          token_hash: string;
        };
        SetofOptions: {
          from: "*";
          to: "shop_carts";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      shop_cart_remove: {
        Args: { p_token_hash: string | null; p_variant: string | null };
        Returns: Json;
      };
      shop_cart_set_currency: {
        Args: { p_currency: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      shop_cart_set_quantity: {
        Args: { p_quantity: number | null; p_token_hash: string | null; p_variant: string | null };
        Returns: Json;
      };
      shop_cart_touch: { Args: { p_cart: string | null }; Returns: undefined };
      shop_cart_view: { Args: { p_cart: string | null }; Returns: Json };
      shop_carts_purge_expired: { Args: { p_limit: number | null }; Returns: number };
      shop_catalog:
        | {
            Args: {
              p_limit: number | null;
              p_market: string | null;
              p_offset: number | null;
              p_search: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_currency: string | null;
              p_limit: number | null;
              p_market: string | null;
              p_offset: number | null;
              p_search: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_currency: string | null;
              p_limit: number | null;
              p_locale: string | null;
              p_market: string | null;
              p_offset: number | null;
              p_search: string | null;
            };
            Returns: Json;
          };
      shop_catalog_gate: { Args: { p_market: string | null }; Returns: string };
      shop_checkout_attach: {
        Args: {
          p_checkout: string | null;
          p_external_id?: string | null;
          p_failed?: boolean | null;
        };
        Returns: Json;
      };
      shop_checkout_begin: {
        Args: {
          p_customer: Json | null;
          p_expected_shipping_cents?: number | null;
          p_idem: string | null;
          p_ip_hash?: string | null;
          p_revision: number | null;
          p_ship_to: Json | null;
          p_shipment_method?: string | null;
          p_terms_accepted: boolean | null;
          p_terms_version: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      shop_checkout_begin_account: {
        Args: {
          p_customer: Json | null;
          p_expected_shipping_cents?: number | null;
          p_idem: string | null;
          p_ip_hash?: string | null;
          p_revision: number | null;
          p_session_hash: string | null;
          p_ship_to: Json | null;
          p_shipment_method?: string | null;
          p_terms_accepted: boolean | null;
          p_terms_version: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      shop_checkout_expire_checked: { Args: { p_checkout: string | null }; Returns: string };
      shop_checkout_expire_one: { Args: { p_checkout: string | null }; Returns: string };
      shop_checkout_order_payload: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["shop_checkouts"]["Row"],
            Database["public"]["Tables"]["shop_checkouts"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      shop_checkout_owned_get: {
        Args: { p_checkout?: string | null; p_code?: string | null; p_session_hash: string | null };
        Returns: Json;
      };
      shop_checkout_pii_scrub: { Args: { p_checkout: string | null }; Returns: boolean };
      shop_checkout_resume_load: {
        Args: { p_checkout: string | null; p_session_hash: string | null };
        Returns: Json;
      };
      shop_checkout_review_list: {
        Args: { p_limit?: number | null };
        Returns: {
          buyer_email: string;
          buyer_name: string;
          checkout_id: string;
          checkout_state: string;
          currency: string;
          exception_id: string;
          kind: string;
          opened_at: string;
          order_code: string;
          order_id: string;
          order_number: string;
          order_status: string;
          receivable_id: string;
          received_cents: number;
          total_cents: number;
        }[];
      };
      shop_checkout_review_open: { Args: { p_checkout: string | null }; Returns: boolean };
      shop_checkout_review_resolve: {
        Args: { p_checkout: string | null; p_reason: string | null };
        Returns: Json;
      };
      shop_checkout_session_renew: {
        Args: {
          p_checkout: string | null;
          p_expected_session: string | null;
          p_session_hash: string | null;
        };
        Returns: Json;
      };
      shop_checkout_settle: {
        Args: { p_checkout: string | null; p_facts: Json | null; p_session: string | null };
        Returns: Json;
      };
      shop_checkout_settle_answer: {
        Args: { p_checkout: string | null; p_replayed: boolean | null };
        Returns: Json;
      };
      shop_checkout_status: {
        Args: { p_checkout: string | null; p_session_hash: string | null };
        Returns: Json;
      };
      shop_checkout_view: { Args: { p_checkout: string | null }; Returns: Json };
      shop_checkouts_expire_candidates: {
        Args: { p_grace_minutes?: number | null; p_limit?: number | null };
        Returns: {
          checkout_id: string;
          expires_at: string;
          external_id: string;
          session_id: string;
          session_state: string;
        }[];
      };
      shop_checkouts_expire_due: { Args: { p_limit: number | null }; Returns: number };
      shop_checkouts_lines_valid: {
        Args: {
          p_lines: Json | null;
          p_max_lines: number | null;
          p_max_quantity: number | null;
          p_subtotal: number | null;
        };
        Returns: boolean;
      };
      shop_city_count: {
        Args: {
          p_actor: string | null;
          p_city: string | null;
          p_country: string | null;
          p_rule_version: number | null;
        };
        Returns: undefined;
      };
      shop_city_report: {
        Args: { p_country: string | null; p_from: string | null; p_to: string | null };
        Returns: Json;
      };
      shop_client_analytics_enabled: { Args: Record<PropertyKey, never>; Returns: boolean };
      shop_client_event_count: {
        Args: {
          p_country: string | null;
          p_event: string | null;
          p_id: string | null;
          p_language: string | null;
          p_origin: string | null;
          p_rule_version: number | null;
        };
        Returns: undefined;
      };
      shop_client_events_report: {
        Args: { p_from: string | null; p_to: string | null };
        Returns: Json;
      };
      shop_currencies_public: { Args: Record<PropertyKey, never>; Returns: Json };
      shop_current_terms: { Args: { p_locales: string[] | null }; Returns: Json };
      shop_email_enqueue: {
        Args: { p_dedupe: string | null; p_payload: Json | null };
        Returns: undefined;
      };
      shop_email_enqueue_at: {
        Args: { p_dedupe: string | null; p_payload: Json | null; p_run_at: string | null };
        Returns: undefined;
      };
      shop_email_order_confirmation: { Args: { p_checkout: string | null }; Returns: undefined };
      shop_funnel_record: {
        Args: {
          p_consent: boolean | null;
          p_country: string | null;
          p_event: string | null;
          p_locale: string | null;
          p_visitor_hash: string | null;
        };
        Returns: Json;
      };
      shop_invoice_gate_set: {
        Args: { p_required: boolean | null; p_version: number | null };
        Returns: undefined;
      };
      shop_invoice_register: {
        Args: {
          p_attachment: string | null;
          p_credits?: string | null;
          p_issued_at: string | null;
          p_issuer_ref: string | null;
          p_kind: string | null;
          p_number: string | null;
          p_order: string | null;
          p_order_version: number | null;
          p_series: string | null;
        };
        Returns: string;
      };
      shop_invoice_void: {
        Args: { p_invoice: string | null; p_reason: string | null };
        Returns: undefined;
      };
      shop_items_report: { Args: { p_from: string | null; p_to: string | null }; Returns: Json };
      shop_late_payment_email: {
        Args: {
          p_amount_cents?: number | null;
          p_currency?: string | null;
          p_decision: string | null;
          p_order: string | null;
        };
        Returns: undefined;
      };
      shop_live_cart_hash: { Args: { p_cart: string | null }; Returns: string };
      shop_live_lines_calc: {
        Args: {
          p_country: string | null;
          p_currency: string | null;
          p_lines: Json | null;
          p_market: string | null;
          p_region: string | null;
        };
        Returns: Json;
      };
      shop_live_option_ok: {
        Args: {
          p_costs: Json | null;
          p_currency: string | null;
          p_enforce_floor: boolean | null;
          p_lines: Json | null;
          p_market: string | null;
          p_shipping: number | null;
        };
        Returns: boolean;
      };
      shop_live_option_valid: {
        Args: { p_lines: Json | null; p_option: Json | null };
        Returns: boolean;
      };
      shop_live_postal_hash: {
        Args: { p_cart: string | null; p_postal: string | null };
        Returns: string;
      };
      shop_live_postal_norm: { Args: { p_postal: string | null }; Returns: string };
      shop_live_provider_lines: {
        Args: { p_cart: string | null; p_country: string | null };
        Returns: Json;
      };
      shop_live_quote_context: {
        Args: { p_country: string | null; p_token_hash: string | null };
        Returns: Json;
      };
      shop_live_quote_record: {
        Args: {
          p_cart_hash: string | null;
          p_country: string | null;
          p_currency: string | null;
          p_options: Json | null;
          p_postal: string | null;
          p_provider: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      shop_margin_floor_set: {
        Args: {
          p_cents: number | null;
          p_currency: string | null;
          p_reason: string | null;
          p_version: number | null;
        };
        Returns: undefined;
      };
      shop_market_cap_reached: { Args: { p_market: string | null }; Returns: boolean };
      shop_markets_public: { Args: Record<PropertyKey, never>; Returns: Json };
      shop_order_create: {
        Args: {
          p_address: Json | null;
          p_awaiting?: boolean | null;
          p_charges: Json | null;
          p_currency: string | null;
          p_customer: string | null;
          p_due: string | null;
          p_idem: string | null;
          p_items: Json | null;
          p_notes?: string | null;
        };
        Returns: string;
      };
      shop_order_invoice_ok: { Args: { p_order: string | null }; Returns: boolean };
      shop_order_paid: { Args: { p_order: string | null }; Returns: boolean };
      shop_orders_unpaid_scrub: {
        Args: { p_limit?: number | null; p_older_than?: string | null };
        Returns: number;
      };
      shop_owned_summary: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["shop_checkouts"]["Row"],
            Database["public"]["Tables"]["shop_checkouts"]["ComputedFields"]
          > | null;
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          > | null;
        };
        Returns: Json;
      };
      shop_payment_reminder_live: { Args: { p_checkout: string | null }; Returns: boolean };
      shop_product:
        | { Args: { p_market: string | null; p_product: string | null }; Returns: Json }
        | {
            Args: { p_currency: string | null; p_market: string | null; p_product: string | null };
            Returns: Json;
          }
        | {
            Args: {
              p_currency: string | null;
              p_locale: string | null;
              p_market: string | null;
              p_product: string | null;
            };
            Returns: Json;
          };
      shop_product_favorite_count: { Args: { p_product: string | null }; Returns: number };
      shop_product_ref: { Args: { p_locale: string | null; p_ref: string | null }; Returns: Json };
      shop_product_slugs: {
        Args: { p_market: string | null };
        Returns: {
          locale: string;
          product_id: string;
          sellable: boolean;
          slug: string;
        }[];
      };
      shop_quote:
        | {
            Args: {
              p_country: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_country: string | null;
              p_currency: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_country: string | null;
              p_currency: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
              p_shipment_method: string | null;
            };
            Returns: Json;
          };
      shop_quote_blocker_add: {
        Args: { p_blockers: string[] | null; p_key: string | null };
        Returns: string[];
      };
      shop_quote_calc:
        | {
            Args: {
              p_country: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_country: string | null;
              p_currency: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_country: string | null;
              p_currency: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
              p_shipment_method: string | null;
            };
            Returns: Json;
          };
      shop_quote_diagnostics:
        | {
            Args: {
              p_country: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_country: string | null;
              p_currency: string | null;
              p_lines: Json | null;
              p_market: string | null;
              p_region: string | null;
            };
            Returns: Json;
          };
      shop_quote_public_code: { Args: { p_key: string | null }; Returns: string };
      shop_render_count: {
        Args: {
          p_actor: string | null;
          p_collection_slug: string | null;
          p_country: string | null;
          p_kind: string | null;
          p_language: string | null;
          p_product: string | null;
          p_ref_host: string | null;
          p_rule_version: number | null;
          p_source: string | null;
          p_utm_medium: string | null;
          p_utm_source: string | null;
        };
        Returns: undefined;
      };
      shop_settings_set: {
        Args: { p_patch: Json | null; p_version: number | null };
        Returns: undefined;
      };
      shop_shipping_candidates: {
        Args: { p_currency: string | null; p_lines: Json | null; p_market: string | null };
        Returns: Json;
      };
      shop_shipping_methods_of: { Args: { p_options: Json | null }; Returns: string[] };
      shop_shipping_option_has: {
        Args: { p_cents: number | null; p_method: string | null; p_options: Json | null };
        Returns: boolean;
      };
      shop_shipping_quotes_purge: { Args: { p_limit: number | null }; Returns: number };
      shop_shipping_select: { Args: { p_candidates: Json | null }; Returns: Json };
      shop_showcase_product_ids: { Args: Record<PropertyKey, never>; Returns: string[] };
      shop_sources_report: { Args: { p_from: string | null; p_to: string | null }; Returns: Json };
      shop_store_pause_set: {
        Args: { p_paused: boolean | null; p_reason: string | null; p_version: number | null };
        Returns: undefined;
      };
      shop_tracking_code_live: { Args: { p_id: string | null }; Returns: boolean };
      shop_tracking_codes_purge: { Args: { p_limit: number | null }; Returns: number };
      shop_tracking_failures: {
        Args: { p_email: string | null; p_order: string | null };
        Returns: number;
      };
      shop_tracking_order: {
        Args: { p_email: string | null; p_order_ref: string | null };
        Returns: string;
      };
      shop_tracking_request: {
        Args: { p_email: string | null; p_order_ref: string | null };
        Returns: Json;
      };
      shop_tracking_verify: {
        Args: { p_code: string | null; p_email: string | null; p_order_ref: string | null };
        Returns: Json;
      };
      shop_tracking_view: { Args: { p_order: string | null }; Returns: Json };
      shop_traffic_report: { Args: { p_from: string | null; p_to: string | null }; Returns: Json };
      shop_unpaid_phase: {
        Args: {
          p_checkout_state: string | null;
          p_expires_at: string | null;
          p_order_status: string | null;
          p_review: boolean | null;
        };
        Returns: string;
      };
      shop_variant_previous_price: {
        Args: {
          p_at: string | null;
          p_currency: string | null;
          p_market: string | null;
          p_variant: string | null;
        };
        Returns: number;
      };
      shop_variant_public_price:
        | { Args: { p_market: string | null; p_variant: string | null }; Returns: number }
        | {
            Args: { p_currency: string | null; p_market: string | null; p_variant: string | null };
            Returns: number;
          };
      shop_waitlist_confirm: { Args: { p_token_hash: string | null }; Returns: Json };
      shop_waitlist_forget: { Args: { p_token_hash: string | null }; Returns: Json };
      shop_waitlist_join: {
        Args: {
          p_consent: boolean | null;
          p_consent_version: string | null;
          p_country: string | null;
          p_email: string | null;
          p_locale: string | null;
          p_token?: string | null;
          p_token_hash: string | null;
        };
        Returns: Json;
      };
      shop_waitlist_purge: { Args: { p_limit: number | null }; Returns: number };
      site_active_languages: { Args: Record<PropertyKey, never>; Returns: string[] };
      site_add_block: {
        Args: {
          p_appearance: Json | null;
          p_component: string | null;
          p_content: Json | null;
          p_page: string | null;
          p_position: number | null;
          p_shared: string | null;
        };
        Returns: string;
      };
      site_block_categories_list: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
        }[];
      };
      site_block_version_ids: {
        Args: { p_body: Json | null; p_image: string | null };
        Returns: string[];
      };
      site_cancel_schedule: { Args: { p_release: string | null }; Returns: undefined };
      site_candidate_path: {
        Args: { p_lang: string | null; p_parent: string | null; p_slug: Json | null };
        Returns: string;
      };
      site_category_blocks_set: {
        Args: {
          p_category: string | null;
          p_comparison: string | null;
          p_details: string | null;
          p_learn_more: string | null;
          p_size_guide: string | null;
        };
        Returns: undefined;
      };
      site_category_content_blocks_list: {
        Args: Record<PropertyKey, never>;
        Returns: {
          block_id: string;
          category_id: string;
          kind: string;
        }[];
      };
      site_check_page_place: {
        Args: {
          p_page: string | null;
          p_parent: string | null;
          p_slug: Json | null;
          p_system: string | null;
        };
        Returns: undefined;
      };
      site_collections_resolved: {
        Args: Record<PropertyKey, never>;
        Returns: {
          accent: string;
          collection_id: string;
          cover_custom: boolean;
          cover_height: number;
          cover_version_id: string;
          cover_width: number;
          description: Json;
          description_raw: Json;
          erp_description: string;
          featured: boolean;
          launch_date: string;
          listed: boolean;
          missing: string[];
          name: string;
          products_active: number;
          products_on_site: number;
          published: boolean;
          slug: string;
          sort_order: number;
          status: string;
          version: number;
        }[];
      };
      site_content_block_delete: { Args: { p_id: string | null }; Returns: undefined };
      site_content_block_save: {
        Args: {
          p_alt: Json | null;
          p_body: Json | null;
          p_id: string | null;
          p_image: string | null;
          p_kind: string | null;
          p_name: string | null;
          p_title: Json | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      site_content_blocks_list: {
        Args: Record<PropertyKey, never>;
        Returns: {
          body: Json;
          category_count: number;
          id: string;
          image_alt: Json;
          image_version_id: string;
          kind: string;
          name: string;
          title: Json;
          updated_at: string;
          version: number;
        }[];
      };
      site_convert_custom_request: { Args: { p_id: string | null }; Returns: string };
      site_create_layout: {
        Args: {
          p_component: string | null;
          p_content: Json | null;
          p_name: string | null;
          p_region: string | null;
        };
        Returns: string;
      };
      site_create_menu: { Args: { p_name: string | null }; Returns: string };
      site_create_page: {
        Args: { p_parent: string | null; p_slug: Json | null; p_title: Json | null };
        Returns: string;
      };
      site_custom_requests_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          status: string;
          total: number;
        }[];
      };
      site_custom_requests_page:
        | {
            Args: { p_limit: number | null; p_offset: number | null; p_status: string | null };
            Returns: {
              created_at: string;
              customer_id: string;
              customer_name: string;
              email: string;
              handled_at: string;
              handled_by_name: string;
              id: string;
              internal_note: string;
              language: string;
              message: string;
              name: string;
              number: number;
              phone: string;
              print_ref: string;
              status: string;
              total: number;
              version: number;
            }[];
          }
        | {
            Args: {
              p_limit: number | null;
              p_offset: number | null;
              p_search: string | null;
              p_status: string | null;
            };
            Returns: {
              created_at: string;
              customer_id: string;
              customer_name: string;
              email: string;
              handled_at: string;
              handled_by_name: string;
              id: string;
              internal_note: string;
              language: string;
              message: string;
              name: string;
              number: number;
              phone: string;
              print_ref: string;
              status: string;
              total: number;
              version: number;
            }[];
          };
      site_delete_layout: { Args: { p_layout: string | null }; Returns: undefined };
      site_delete_menu: { Args: { p_menu: string | null }; Returns: undefined };
      site_delete_page: { Args: { p_page: string | null }; Returns: undefined };
      site_delete_redirect: { Args: { p_id: string | null }; Returns: undefined };
      site_delete_shared_block: { Args: { p_block: string | null }; Returns: undefined };
      site_draft_snapshot: { Args: Record<PropertyKey, never>; Returns: Json };
      site_duplicate_block: {
        Args: { p_block: string | null; p_page: string | null };
        Returns: string;
      };
      site_duplicate_page: {
        Args: { p_page: string | null; p_slug: Json | null; p_title: Json | null };
        Returns: string;
      };
      site_fairs_list: {
        Args: Record<PropertyKey, never>;
        Returns: {
          edition: string;
          eligible: boolean;
          ends_on: string;
          fair_id: string;
          name: string;
          note: Json;
          place: string;
          published: boolean;
          starts_on: string;
          status: string;
          venue: string;
          version: number;
        }[];
      };
      site_fairs_resolved: {
        Args: Record<PropertyKey, never>;
        Returns: {
          edition: string;
          eligible: boolean;
          ends_on: string;
          fair_id: string;
          name: string;
          note: Json;
          place: string;
          published: boolean;
          starts_on: string;
          status: string;
          venue: string;
          version: number;
        }[];
      };
      site_is_comparison_body: { Args: { p: Json | null }; Returns: boolean };
      site_is_comparison_lang: { Args: { p: Json | null }; Returns: boolean };
      site_is_rich_doc: { Args: { p: Json | null }; Returns: boolean };
      site_is_rich_translatable: { Args: { p: Json | null }; Returns: boolean };
      site_is_slug_map: { Args: { p: Json | null }; Returns: boolean };
      site_is_translatable: { Args: { p: Json | null; p_max: number | null }; Returns: boolean };
      site_lang_slug: { Args: { p_lang: string | null; p_slug: Json | null }; Returns: string };
      site_latest_release: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          changed: string[];
          id: string;
          live_from: string;
          note: string | null;
          number: number;
          published_at: string;
          published_by: string | null;
          snapshot: NonNullable<Json>;
          source_release_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "site_releases";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      site_live_ids: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          kind: string;
        }[];
      };
      site_live_release: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          changed: string[];
          id: string;
          live_from: string;
          note: string | null;
          number: number;
          published_at: string;
          published_by: string | null;
          snapshot: NonNullable<Json>;
          source_release_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "site_releases";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      site_media_library: {
        Args: Record<PropertyKey, never>;
        Returns: {
          height: number;
          in_draft: boolean;
          in_latest: boolean;
          published_at: string;
          published_by_name: string;
          small_url: string;
          status: string;
          title: string;
          version_id: string;
          width: number;
        }[];
      };
      site_media_map: { Args: { p_versions: string[] | null }; Returns: Json };
      site_media_status: {
        Args: { p_release: string | null };
        Returns: {
          asset_status: string;
          display_key: string;
          height: number;
          published: boolean;
          thumb_key: string;
          title: string;
          version_id: string;
          width: number;
        }[];
      };
      site_missing: {
        Args: { p: Json | null; p_field: string | null; p_langs: string[] | null };
        Returns: string[];
      };
      site_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          draft_hash: string;
          note: string;
          pending_changes: string[];
          published_at: string;
          published_by_name: string;
          release_id: string;
          release_number: number;
          releases_count: number;
        }[];
      };
      site_page_depth: { Args: { p_page: string | null }; Returns: number };
      site_page_path: { Args: { p_lang: string | null; p_page: string | null }; Returns: string };
      site_page_snapshot: { Args: { p_page: string | null }; Returns: Json };
      site_path_reserved: { Args: { p_path: string | null }; Returns: boolean };
      site_path_taken: {
        Args: { p_page: string | null; p_parent: string | null; p_slug: Json | null };
        Returns: boolean;
      };
      site_pending_schedule: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          changed: string[];
          id: string;
          live_from: string;
          note: string | null;
          number: number;
          published_at: string;
          published_by: string | null;
          snapshot: NonNullable<Json>;
          source_release_id: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "site_releases";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      site_products_resolved: {
        Args: Record<PropertyKey, never>;
        Returns: {
          alt: Json;
          alt_raw: Json;
          art_code: string;
          category_id: string;
          category_name: string;
          collection_id: string;
          collection_name: string;
          collection_on_site: boolean;
          collection_sort: number;
          erp_alt: string;
          featured: boolean;
          image_custom: boolean;
          image_height: number;
          image_version_id: string;
          image_width: number;
          listed: boolean;
          missing: string[];
          name: string;
          offer: string;
          price_cents: number;
          product_id: string;
          published: boolean;
          show_price: boolean;
          sort_order: number;
          status: string;
          text: Json;
          text_raw: Json;
          title: Json;
          title_raw: Json;
          version: number;
        }[];
      };
      site_publish: {
        Args: { p_draft_hash: string | null; p_live_from?: string | null; p_note: string | null };
        Returns: number;
      };
      site_published_content: { Args: Record<PropertyKey, never>; Returns: Json };
      site_record_media: {
        Args: {
          p_height: number | null;
          p_large_key: string | null;
          p_large_url: string | null;
          p_small_key: string | null;
          p_small_url: string | null;
          p_version: string | null;
          p_width: number | null;
        };
        Returns: undefined;
      };
      site_redirect_reserved: { Args: { p_path: string | null }; Returns: boolean };
      site_releases_list: {
        Args: { p_limit: number | null; p_offset: number | null };
        Returns: {
          cancelled_at: string;
          changed: string[];
          id: string;
          is_live: boolean;
          live_from: string;
          note: string;
          number: number;
          published_at: string;
          published_by_name: string;
          source_number: number;
          total: number;
        }[];
      };
      site_remove_block: {
        Args: { p_block: string | null; p_page: string | null };
        Returns: undefined;
      };
      site_reorder_blocks: {
        Args: { p_ids: string[] | null; p_page: string | null };
        Returns: undefined;
      };
      site_reorder_listings: {
        Args: { p_ids: string[] | null; p_kind: string | null };
        Returns: undefined;
      };
      site_revert: { Args: { p_note: string | null; p_release: string | null }; Returns: number };
      site_revert_content: {
        Args: { p_note: string | null; p_release: string | null };
        Returns: number;
      };
      site_revoke_media: { Args: { p_version: string | null }; Returns: string[] };
      site_rich_has_content: { Args: { p: Json | null }; Returns: boolean };
      site_save_block: {
        Args: {
          p_anchor: string | null;
          p_appearance: Json | null;
          p_block: string | null;
          p_content: Json | null;
          p_name: string | null;
          p_schema: number | null;
          p_version: number | null;
        };
        Returns: number;
      };
      site_save_collection_listing: {
        Args: {
          p_accent: string | null;
          p_collection: string | null;
          p_cover: string | null;
          p_description: Json | null;
          p_featured: boolean | null;
          p_published: boolean | null;
          p_version: number | null;
        };
        Returns: number;
      };
      site_save_fair_listing: {
        Args: {
          p_fair: string | null;
          p_note: Json | null;
          p_place: string | null;
          p_published: boolean | null;
          p_version: number | null;
        };
        Returns: number;
      };
      site_save_layout: {
        Args: {
          p_content: Json | null;
          p_layout: string | null;
          p_name: string | null;
          p_schema: number | null;
          p_version: number | null;
        };
        Returns: number;
      };
      site_save_menu: {
        Args: {
          p_items: Json | null;
          p_menu: string | null;
          p_name: string | null;
          p_version: number | null;
        };
        Returns: number;
      };
      site_save_page: {
        Args: {
          p_footer: string | null;
          p_header: string | null;
          p_marked: boolean | null;
          p_page: string | null;
          p_parent: string | null;
          p_seo: Json | null;
          p_slug: Json | null;
          p_title: Json | null;
          p_version: number | null;
        };
        Returns: number;
      };
      site_save_product_listing: {
        Args: {
          p_alt: Json | null;
          p_description: Json | null;
          p_featured: boolean | null;
          p_image: string | null;
          p_product: string | null;
          p_published: boolean | null;
          p_show_price: boolean | null;
          p_text: Json | null;
          p_title: Json | null;
          p_version: number | null;
        };
        Returns: number;
      };
      site_save_redirect: {
        Args: {
          p_from: string | null;
          p_id: string | null;
          p_note: string | null;
          p_status: number | null;
          p_to: string | null;
          p_version: number | null;
        };
        Returns: string;
      };
      site_save_setting: {
        Args: { p_key: string | null; p_value: Json | null; p_version: number | null };
        Returns: number;
      };
      site_schedule: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          live_from: string;
          note: string;
          number: number;
        }[];
      };
      site_set_block_visible: {
        Args: { p_block: string | null; p_page: string | null; p_visible: boolean | null };
        Returns: undefined;
      };
      site_set_default_layout: { Args: { p_layout: string | null }; Returns: undefined };
      site_set_listing_published: {
        Args: { p_id: string | null; p_kind: string | null; p_published: boolean | null };
        Returns: undefined;
      };
      site_share_block: {
        Args: { p_block: string | null; p_name: string | null };
        Returns: undefined;
      };
      site_showcase_collections: {
        Args: Record<PropertyKey, never>;
        Returns: {
          item: Json;
        }[];
      };
      site_showcase_issues: {
        Args: Record<PropertyKey, never>;
        Returns: {
          code: string;
          detail: string[];
          id: string;
          kind: string;
          name: string;
        }[];
      };
      site_showcase_preview: { Args: Record<PropertyKey, never>; Returns: Json };
      site_showcase_product: { Args: { p_product: string | null }; Returns: Json };
      site_showcase_products: {
        Args: {
          p_category: string | null;
          p_collection: string | null;
          p_limit: number | null;
          p_no_collection: boolean | null;
          p_offer: string | null;
          p_offset: number | null;
          p_search: string | null;
          p_state: string | null;
        };
        Returns: {
          item: Json;
          total: number;
        }[];
      };
      site_snapshot_changes: {
        Args: { p_new: Json | null; p_old: Json | null };
        Returns: string[];
      };
      site_snapshot_media: { Args: { p: Json | null }; Returns: string[] };
      site_submit_custom_request: {
        Args: {
          p_consent: boolean | null;
          p_email: string | null;
          p_language: string | null;
          p_message: string | null;
          p_name: string | null;
          p_phone: string | null;
          p_print: string | null;
          p_website: string | null;
        };
        Returns: number;
      };
      site_unshare_block: {
        Args: { p_block: string | null; p_page: string | null };
        Returns: string;
      };
      site_update_custom_request: {
        Args: {
          p_id: string | null;
          p_note: string | null;
          p_status: string | null;
          p_version: number | null;
        };
        Returns: number;
      };
      stock_apply: {
        Args: {
          p_consume?: string | null;
          p_counted?: number | null;
          p_delta: number | null;
          p_idem: string | null;
          p_item: string | null;
          p_kind: string | null;
          p_occurred?: string | null;
          p_origin_id: string | null;
          p_origin_type: string | null;
          p_reason: string | null;
          p_reverses?: string | null;
        };
        Returns: string;
      };
      stock_evaluate_alert: { Args: { p_item: string | null }; Returns: undefined };
      stock_release: {
        Args: { p_origin_item: string | null; p_origin_type: string | null };
        Returns: undefined;
      };
      stock_reserve: {
        Args: {
          p_item: string | null;
          p_origin_id: string | null;
          p_origin_item: string | null;
          p_origin_type: string | null;
          p_quantity: number | null;
        };
        Returns: string;
      };
      support_admin_assign: {
        Args: { p_assignee: string | null; p_number: number | null };
        Returns: Json;
      };
      support_admin_assignees: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
        }[];
      };
      support_admin_attachment_get: { Args: { p_attachment: string | null }; Returns: Json };
      support_admin_close: {
        Args: { p_number: number | null; p_version: number | null };
        Returns: Json;
      };
      support_admin_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          data_requests: number;
          status: string;
          total: number;
          unassigned: number;
        }[];
      };
      support_admin_get: { Args: { p_number: number | null }; Returns: Json };
      support_admin_list: {
        Args: {
          p_assigned: string | null;
          p_category: string | null;
          p_limit: number | null;
          p_offset: number | null;
          p_order: string | null;
          p_query: string | null;
          p_status: string | null;
        };
        Returns: {
          assigned_to_me: boolean;
          assignee_name: string;
          category: string;
          created_at: string;
          last_customer_at: string;
          last_staff_at: string;
          number: number;
          order_number: string;
          request_kind: string;
          status: string;
          subject: string;
          total: number;
          updated_at: string;
        }[];
      };
      support_admin_note_add: {
        Args: { p_body: string | null; p_number: number | null };
        Returns: Json;
      };
      support_admin_reopen: {
        Args: { p_number: number | null; p_version: number | null };
        Returns: Json;
      };
      support_admin_reply: {
        Args: {
          p_attachments: Json | null;
          p_body: string | null;
          p_needs_info: boolean | null;
          p_number: number | null;
          p_version: number | null;
        };
        Returns: Json;
      };
      support_admin_set_status: {
        Args: { p_number: number | null; p_status: string | null; p_version: number | null };
        Returns: Json;
      };
      support_admin_unattached_paths: { Args: { p_paths: string[] | null }; Returns: string[] };
      support_attachments_add: {
        Args: { p_items: Json | null; p_message: string | null; p_ticket: string | null };
        Returns: undefined;
      };
      support_attachments_purge_done: { Args: { p_paths: string[] | null }; Returns: number };
      support_attachments_purge_failed: { Args: { p_paths: string[] | null }; Returns: number };
      support_attachments_purge_list: { Args: { p_limit: number | null }; Returns: Json };
      support_attachments_unreferenced: { Args: { p_paths: string[] | null }; Returns: Json };
      support_attachments_valid: { Args: { p_items: Json | null }; Returns: boolean };
      support_notify_received: { Args: { p_ticket: string | null }; Returns: undefined };
      support_notify_reply: { Args: { p_message: string | null }; Returns: undefined };
      support_profile_can_view: { Args: { p_user: string | null }; Returns: boolean };
      unarchive_fair: { Args: { p_fair: string | null }; Returns: undefined };
      update_media_share: {
        Args: {
          p_allow_download: boolean | null;
          p_expires_at: string | null;
          p_id: string | null;
          p_label: string | null;
          p_max_downloads: number | null;
          p_message: string | null;
          p_password: string | null;
          p_password_action: string | null;
        };
        Returns: undefined;
      };
      update_order: {
        Args: {
          p_channel: string | null;
          p_customer: string | null;
          p_delivery: string | null;
          p_deposit: number | null;
          p_due: string | null;
          p_items: Json | null;
          p_notes: string | null;
          p_order: string | null;
          p_priority: string | null;
          p_reason: string | null;
          p_responsible: string | null;
          p_terms: string | null;
          p_version: number | null;
        };
        Returns: number;
      };
      update_order_attachment: {
        Args: { p_id: string | null; p_note: string | null; p_title: string | null };
        Returns: undefined;
      };
      update_product: {
        Args: {
          p_attribute_ids: string[] | null;
          p_category: string | null;
          p_collection: string | null;
          p_description: string | null;
          p_id: string | null;
          p_name: string | null;
          p_notes: string | null;
          p_offer: string | null;
        };
        Returns: undefined;
      };
      update_virtual_folder: {
        Args: {
          p_days: number | null;
          p_id: string | null;
          p_mode: string | null;
          p_name: string | null;
          p_note: string | null;
        };
        Returns: undefined;
      };
      username_available: { Args: { p_username: string | null }; Returns: boolean };
      valid_lead_days: { Args: { p_days: number[] | null }; Returns: boolean };
      variant_code_label: { Args: { p_variant: string | null }; Returns: string };
      variant_label: { Args: { p_variant: string | null }; Returns: string };
      variant_option_list: { Args: { p_variant: string | null }; Returns: Json };
      variant_signature: {
        Args: {
          p_option_ids: string[] | null;
          p_product: string | null;
          p_status: string | null;
          p_variant: string | null;
        };
        Returns: string;
      };
      verify_portal_password: {
        Args: { p_password: string | null; p_token: string | null };
        Returns: Json;
      };
      verify_share_password: {
        Args: { p_password: string | null; p_token: string | null };
        Returns: Json;
      };
      void_expense: { Args: { p_id: string | null; p_reason: string | null }; Returns: undefined };
      void_sale: { Args: { p_reason: string | null; p_sale: string | null }; Returns: undefined };
    };
    Enums: {
      account_status: "pending" | "approved" | "rejected" | "suspended";
      notification_severity: "info" | "warning" | "urgent";
      notification_status: "active" | "resolved";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      account_status: ["pending", "approved", "rejected", "suspended"],
      notification_severity: ["info", "warning", "urgent"],
      notification_status: ["active", "resolved"],
    },
  },
} as const;
