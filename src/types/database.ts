export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      delivery_booking_requests: {
        Row: { id: string; customer_id: string; product_id: string; delivery_method: Database["public"]["Enums"]["delivery_method"]; rental_start: string; rental_end: string; area: string; delivery_fee: number | null; quoted_at: string | null; quoted_by: string | null; booking_id: string | null; line_notification_id: string | null; created_at: string }
        Insert: { id?: string; customer_id: string; product_id: string; delivery_method: Database["public"]["Enums"]["delivery_method"]; rental_start: string; rental_end: string; area?: string }
        Update: never
        Relationships: [
          { foreignKeyName: "delivery_booking_requests_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "customers"; referencedColumns: ["id"] },
          { foreignKeyName: "delivery_booking_requests_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] },
          { foreignKeyName: "delivery_booking_requests_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] },
          { foreignKeyName: "delivery_booking_requests_line_notification_id_fkey"; columns: ["line_notification_id"]; isOneToOne: false; referencedRelation: "notifications"; referencedColumns: ["id"] },
        ]
      }
      line_webhook_events: {
        Row: { webhook_event_id: string; event_type: string; line_user_id: string; status: string; error: string | null; created_at: string; updated_at: string }
        Insert: { webhook_event_id: string; event_type: string; line_user_id: string; status?: string; error?: string | null; created_at?: string; updated_at?: string }
        Update: { status?: string; error?: string | null; updated_at?: string }
        Relationships: []
      }
      line_chat_sessions: {
        Row: { line_user_id: string; mode: string; handoff_reason: string | null; paused_until: string | null; last_customer_message_at: string | null; last_ai_reply_at: string | null; created_at: string; updated_at: string }
        Insert: { line_user_id: string; mode?: string; handoff_reason?: string | null; paused_until?: string | null; last_customer_message_at?: string | null; last_ai_reply_at?: string | null; created_at?: string; updated_at?: string }
        Update: { mode?: string; handoff_reason?: string | null; paused_until?: string | null; last_customer_message_at?: string | null; last_ai_reply_at?: string | null; updated_at?: string }
        Relationships: []
      }
      line_chat_messages: {
        Row: { id: number; line_user_id: string; role: string; message_type: string; text: string; line_message_id: string | null; metadata: Json; created_at: string }
        Insert: { id?: never; line_user_id: string; role: string; message_type: string; text: string; line_message_id?: string | null; metadata?: Json; created_at?: string }
        Update: never
        Relationships: []
      }
      store_expenses: { Row: {id:string;expense_date:string;category:string;amount:number;note:string;created_by:string;created_at:string}; Insert: {id:string;expense_date:string;category:string;amount:number;note:string;created_by:string;created_at?:string}; Update: never; Relationships: [] };
      stripe_checkout_sessions: {
        Row: {
          id: string
          booking_id: string
          customer_id: string
          stripe_checkout_session_id: string
          stripe_payment_intent_id: string | null
          amount_minor: number
          currency: string
          status: string
          expires_at: string | null
          paid_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          booking_id: string
          customer_id: string
          stripe_checkout_session_id: string
          stripe_payment_intent_id?: string | null
          amount_minor: number
          currency?: string
          status?: string
          expires_at?: string | null
          paid_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          stripe_payment_intent_id?: string | null
          status?: string
          expires_at?: string | null
          paid_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stripe_checkout_sessions_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stripe_checkout_sessions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_webhook_events: {
        Row: { event_id: string; event_type: string; session_id: string; processed_at: string }
        Insert: { event_id: string; event_type: string; session_id: string; processed_at?: string }
        Update: never
        Relationships: []
      }
      availability_blocks: {
        Row: {
          block_type: Database["public"]["Enums"]["block_type"]
          booking_item_id: string | null
          created_at: string
          created_by: string | null
          during: unknown
          expires_at: string | null
          hold_id: string | null
          id: string
          note: string
          product_id: string
        }
        Insert: {
          block_type: Database["public"]["Enums"]["block_type"]
          booking_item_id?: string | null
          created_at?: string
          created_by?: string | null
          during: unknown
          expires_at?: string | null
          hold_id?: string | null
          id?: string
          note?: string
          product_id: string
        }
        Update: {
          block_type?: Database["public"]["Enums"]["block_type"]
          booking_item_id?: string | null
          created_at?: string
          created_by?: string | null
          during?: unknown
          expires_at?: string | null
          hold_id?: string | null
          id?: string
          note?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_blocks_booking_item_id_fkey"
            columns: ["booking_item_id"]
            isOneToOne: true
            referencedRelation: "booking_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_blocks_hold_id_fkey"
            columns: ["hold_id"]
            isOneToOne: true
            referencedRelation: "booking_holds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_blocks_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_events: {
        Row: {
          actor_id: string | null
          actor_type: string
          booking_id: string
          created_at: string
          detail: Json
          event_type: string
          id: number
        }
        Insert: {
          actor_id?: string | null
          actor_type: string
          booking_id: string
          created_at?: string
          detail?: Json
          event_type: string
          id?: never
        }
        Update: {
          actor_id?: string | null
          actor_type?: string
          booking_id?: string
          created_at?: string
          detail?: Json
          event_type?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "booking_events_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_holds: {
        Row: {
          created_at: string
          customer_id: string
          delivery_method: Database["public"]["Enums"]["delivery_method"]
          end_date: string
          expires_at: string
          id: string
          product_id: string
          start_date: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          delivery_method: Database["public"]["Enums"]["delivery_method"]
          end_date: string
          expires_at: string
          id?: string
          product_id: string
          start_date: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          delivery_method?: Database["public"]["Enums"]["delivery_method"]
          end_date?: string
          expires_at?: string
          id?: string
          product_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_holds_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_holds_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_items: {
        Row: {
          available_again_date: string | null
          back_date: string | null
          booking_id: string
          buffer_days: number
          created_at: string
          expected_back_date: string | null
          extra_day_percent: number
          id: string
          outbound_days: number
          product_id: string
          received_back_date: string | null
          rental_days: number | null
          rental_end: string
          rental_price: number
          rental_start: string
          return_transit_days: number
          security_value: number | null
          ship_by_date: string | null
          status: Database["public"]["Enums"]["booking_item_status"]
          updated_at: string
        }
        Insert: {
          available_again_date?: string | null
          back_date?: string | null
          booking_id: string
          buffer_days: number
          created_at?: string
          expected_back_date?: string | null
          extra_day_percent: number
          id?: string
          outbound_days: number
          product_id: string
          received_back_date?: string | null
          rental_days?: number | null
          rental_end: string
          rental_price: number
          rental_start: string
          return_transit_days: number
          security_value?: number | null
          ship_by_date?: string | null
          status?: Database["public"]["Enums"]["booking_item_status"]
          updated_at?: string
        }
        Update: {
          available_again_date?: string | null
          back_date?: string | null
          booking_id?: string
          buffer_days?: number
          created_at?: string
          expected_back_date?: string | null
          extra_day_percent?: number
          id?: string
          outbound_days?: number
          product_id?: string
          received_back_date?: string | null
          rental_days?: number | null
          rental_end?: string
          rental_price?: number
          rental_start?: string
          return_transit_days?: number
          security_value?: number | null
          ship_by_date?: string | null
          status?: Database["public"]["Enums"]["booking_item_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_items_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_number_counters: {
        Row: {
          last_number: number
          period: string
        }
        Insert: {
          last_number?: number
          period: string
        }
        Update: {
          last_number?: number
          period?: string
        }
        Relationships: []
      }
      bookings: {
        Row: {
          booking_number: string
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          customer_reward_id: string | null
          damage_fee: number
          delivery_fee: number
          delivery_method: Database["public"]["Enums"]["delivery_method"]
          deposit_amount: number
          deposit_calculated: number
          deposit_hold_reason: string | null
          deposit_override_by: string | null
          deposit_override_reason: string | null
          deposit_rate: number
          deposit_status: Database["public"]["Enums"]["deposit_status"]
          discount: number
          id: string
          late_fee: number
          late_fee_decided_at: string | null
          late_fee_decided_by: string | null
          notes: string
          payment_deadline: string | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          rental_fee: number
          reward_coverage: number
          security_value_total: number
          source: string
          status: Database["public"]["Enums"]["booking_status"]
          total_due: number | null
          updated_at: string
          verification_method_at_booking: Database["public"]["Enums"]["booking_verification_method"]
        }
        Insert: {
          booking_number: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          customer_reward_id?: string | null
          damage_fee?: number
          delivery_fee?: number
          delivery_method: Database["public"]["Enums"]["delivery_method"]
          deposit_amount?: number
          deposit_calculated?: number
          deposit_hold_reason?: string | null
          deposit_override_by?: string | null
          deposit_override_reason?: string | null
          deposit_rate?: number
          deposit_status?: Database["public"]["Enums"]["deposit_status"]
          discount?: number
          id?: string
          late_fee?: number
          late_fee_decided_at?: string | null
          late_fee_decided_by?: string | null
          notes?: string
          payment_deadline?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          rental_fee?: number
          reward_coverage?: number
          security_value_total?: number
          source?: string
          status?: Database["public"]["Enums"]["booking_status"]
          total_due?: number | null
          updated_at?: string
          verification_method_at_booking: Database["public"]["Enums"]["booking_verification_method"]
        }
        Update: {
          booking_number?: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          customer_reward_id?: string | null
          damage_fee?: number
          delivery_fee?: number
          delivery_method?: Database["public"]["Enums"]["delivery_method"]
          deposit_amount?: number
          deposit_calculated?: number
          deposit_hold_reason?: string | null
          deposit_override_by?: string | null
          deposit_override_reason?: string | null
          deposit_rate?: number
          deposit_status?: Database["public"]["Enums"]["deposit_status"]
          discount?: number
          id?: string
          late_fee?: number
          late_fee_decided_at?: string | null
          late_fee_decided_by?: string | null
          notes?: string
          payment_deadline?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          rental_fee?: number
          reward_coverage?: number
          security_value_total?: number
          source?: string
          status?: Database["public"]["Enums"]["booking_status"]
          total_due?: number | null
          updated_at?: string
          verification_method_at_booking?: Database["public"]["Enums"]["booking_verification_method"]
        }
        Relationships: [
          {
            foreignKeyName: "bookings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_customer_reward_fk"
            columns: ["customer_reward_id"]
            isOneToOne: false
            referencedRelation: "customer_rewards"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          code: string
          name_en: string
          name_th: string
          sort_order: number
        }
        Insert: {
          code: string
          name_en: string
          name_th: string
          sort_order?: number
        }
        Update: {
          code?: string
          name_en?: string
          name_th?: string
          sort_order?: number
        }
        Relationships: []
      }
      content_pages: {
        Row: {
          body: string
          slug: string
          title: string
          updated_at: string
        }
        Insert: {
          body?: string
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      customer_memberships: {
        Row: {
          customer_id: string
          lifetime_eligible_spend: number
          member_since: string
          membership_tier_id: string
          points_balance: number
          tier_updated_at: string
          updated_at: string
        }
        Insert: {
          customer_id: string
          lifetime_eligible_spend?: number
          member_since?: string
          membership_tier_id: string
          points_balance?: number
          tier_updated_at?: string
          updated_at?: string
        }
        Update: {
          customer_id?: string
          lifetime_eligible_spend?: number
          member_since?: string
          membership_tier_id?: string
          points_balance?: number
          tier_updated_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_memberships_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: true
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_memberships_membership_tier_id_fkey"
            columns: ["membership_tier_id"]
            isOneToOne: false
            referencedRelation: "membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_rewards: {
        Row: {
          applied_at: string | null
          booking_id: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          customer_id: string
          expires_at: string | null
          id: string
          max_value: number
          points_spent: number
          redeem_transaction_id: string | null
          reward_id: string
          status: Database["public"]["Enums"]["customer_reward_status"]
          updated_at: string
          used_at: string | null
          value_applied: number | null
        }
        Insert: {
          applied_at?: string | null
          booking_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          customer_id: string
          expires_at?: string | null
          id?: string
          max_value: number
          points_spent: number
          redeem_transaction_id?: string | null
          reward_id: string
          status?: Database["public"]["Enums"]["customer_reward_status"]
          updated_at?: string
          used_at?: string | null
          value_applied?: number | null
        }
        Update: {
          applied_at?: string | null
          booking_id?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          customer_id?: string
          expires_at?: string | null
          id?: string
          max_value?: number
          points_spent?: number
          redeem_transaction_id?: string | null
          reward_id?: string
          status?: Database["public"]["Enums"]["customer_reward_status"]
          updated_at?: string
          used_at?: string | null
          value_applied?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_rewards_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_rewards_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_rewards_redeem_tx_fk"
            columns: ["redeem_transaction_id"]
            isOneToOne: false
            referencedRelation: "loyalty_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_rewards_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "rewards"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_verifications: {
        Row: {
          consent_at: string
          consent_version: string
          created_at: string
          customer_id: string
          document_deleted_at: string | null
          document_deleted_reason: string | null
          document_source: "stored_upload" | "line_review" | "line_review_upload"
          document_storage_path: string | null
          document_type: string
          id: string
          rejected_at: string | null
          rejection_reason: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          status: Database["public"]["Enums"]["verification_record_status"]
          submitted_at: string
          updated_at: string
          verification_type: Database["public"]["Enums"]["verification_type"]
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          consent_at: string
          consent_version: string
          created_at?: string
          customer_id: string
          document_deleted_at?: string | null
          document_deleted_reason?: string | null
          document_source?: "stored_upload" | "line_review" | "line_review_upload"
          document_storage_path?: string | null
          document_type?: string
          id?: string
          rejected_at?: string | null
          rejection_reason?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          status?: Database["public"]["Enums"]["verification_record_status"]
          submitted_at?: string
          updated_at?: string
          verification_type?: Database["public"]["Enums"]["verification_type"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          consent_at?: string
          consent_version?: string
          created_at?: string
          customer_id?: string
          document_deleted_at?: string | null
          document_deleted_reason?: string | null
          document_source?: "stored_upload" | "line_review" | "line_review_upload"
          document_storage_path?: string | null
          document_type?: string
          id?: string
          rejected_at?: string | null
          rejection_reason?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          status?: Database["public"]["Enums"]["verification_record_status"]
          submitted_at?: string
          updated_at?: string
          verification_type?: Database["public"]["Enums"]["verification_type"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_verifications_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      content_posts: {
        Row: {
          id: string
          post_date: string
          pillar: string
          format: string
          product_code: string
          idea: string
          hook: string
          goal: string
          post_status: string
          performance_note: string
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          post_date: string
          pillar: string
          format: string
          product_code?: string
          idea: string
          hook?: string
          goal: string
          post_status?: string
          performance_note?: string
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          post_date?: string
          pillar?: string
          format?: string
          product_code?: string
          idea?: string
          hook?: string
          goal?: string
          post_status?: string
          performance_note?: string
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          created_at: string
          id: string
          identity_verification_status: Database["public"]["Enums"]["identity_verification_status"]
          instagram: string
          line_display_name: string | null
          line_picture_url: string | null
          line_user_id: string | null
          name: string
          notes: string
          phone: string
          updated_at: string
          verified_at: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          identity_verification_status?: Database["public"]["Enums"]["identity_verification_status"]
          instagram?: string
          line_display_name?: string | null
          line_picture_url?: string | null
          line_user_id?: string | null
          name?: string
          notes?: string
          phone?: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          identity_verification_status?: Database["public"]["Enums"]["identity_verification_status"]
          instagram?: string
          line_display_name?: string | null
          line_picture_url?: string | null
          line_user_id?: string | null
          name?: string
          notes?: string
          phone?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      deposit_transactions: {
        Row: {
          amount: number
          booking_id: string
          charge_type: Database["public"]["Enums"]["deposit_charge_type"] | null
          created_at: string
          created_by: string | null
          entry_type: Database["public"]["Enums"]["deposit_entry_type"]
          id: string
          idempotency_key: string | null
          payment_id: string | null
          reason: string
        }
        Insert: {
          amount: number
          booking_id: string
          charge_type?:
            | Database["public"]["Enums"]["deposit_charge_type"]
            | null
          created_at?: string
          created_by?: string | null
          entry_type: Database["public"]["Enums"]["deposit_entry_type"]
          id?: string
          idempotency_key?: string | null
          payment_id?: string | null
          reason?: string
        }
        Update: {
          amount?: number
          booking_id?: string
          charge_type?:
            | Database["public"]["Enums"]["deposit_charge_type"]
            | null
          created_at?: string
          created_by?: string | null
          entry_type?: Database["public"]["Enums"]["deposit_entry_type"]
          id?: string
          idempotency_key?: string | null
          payment_id?: string | null
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "deposit_transactions_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deposit_transactions_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          created_at: string
          customer_id: string
          product_id: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          product_id: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      identity_access_log: {
        Row: {
          action: Database["public"]["Enums"]["identity_access_action"]
          created_at: string
          customer_id: string
          id: number
          staff_id: string | null
          verification_id: string | null
        }
        Insert: {
          action: Database["public"]["Enums"]["identity_access_action"]
          created_at?: string
          customer_id: string
          id?: never
          staff_id?: string | null
          verification_id?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["identity_access_action"]
          created_at?: string
          customer_id?: string
          id?: never
          staff_id?: string | null
          verification_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "identity_access_log_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "identity_access_log_verification_id_fkey"
            columns: ["verification_id"]
            isOneToOne: false
            referencedRelation: "customer_verification_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "identity_access_log_verification_id_fkey"
            columns: ["verification_id"]
            isOneToOne: false
            referencedRelation: "customer_verifications"
            referencedColumns: ["id"]
          },
        ]
      }
      laundry_jobs: {
        Row: {
          booking_item_id: string | null
          cost: number
          created_at: string
          id: string
          product_id: string
          ready_at: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["laundry_status"]
          updated_at: string
        }
        Insert: {
          booking_item_id?: string | null
          cost?: number
          created_at?: string
          id?: string
          product_id: string
          ready_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["laundry_status"]
          updated_at?: string
        }
        Update: {
          booking_item_id?: string | null
          cost?: number
          created_at?: string
          id?: string
          product_id?: string
          ready_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["laundry_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "laundry_jobs_booking_item_id_fkey"
            columns: ["booking_item_id"]
            isOneToOne: false
            referencedRelation: "booking_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "laundry_jobs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_transactions: {
        Row: {
          baht_per_point: number | null
          booking_id: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          customer_reward_id: string | null
          eligible_spend: number
          expires_at: string | null
          id: string
          idempotency_key: string | null
          points: number
          points_multiplier: number | null
          reason: string
          reverses_transaction_id: string | null
          type: Database["public"]["Enums"]["loyalty_transaction_type"]
        }
        Insert: {
          baht_per_point?: number | null
          booking_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          customer_reward_id?: string | null
          eligible_spend?: number
          expires_at?: string | null
          id?: string
          idempotency_key?: string | null
          points: number
          points_multiplier?: number | null
          reason?: string
          reverses_transaction_id?: string | null
          type: Database["public"]["Enums"]["loyalty_transaction_type"]
        }
        Update: {
          baht_per_point?: number | null
          booking_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          customer_reward_id?: string | null
          eligible_spend?: number
          expires_at?: string | null
          id?: string
          idempotency_key?: string | null
          points?: number
          points_multiplier?: number | null
          reason?: string
          reverses_transaction_id?: string | null
          type?: Database["public"]["Enums"]["loyalty_transaction_type"]
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_transactions_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_customer_reward_id_fkey"
            columns: ["customer_reward_id"]
            isOneToOne: false
            referencedRelation: "customer_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_transactions_reverses_transaction_id_fkey"
            columns: ["reverses_transaction_id"]
            isOneToOne: false
            referencedRelation: "loyalty_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_tier_history: {
        Row: {
          changed_by: string | null
          created_at: string
          customer_id: string
          id: number
          lifetime_spend_at_change: number
          new_tier_id: string
          note: string
          old_tier_id: string | null
          reason: Database["public"]["Enums"]["tier_change_reason"]
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          customer_id: string
          id?: never
          lifetime_spend_at_change: number
          new_tier_id: string
          note?: string
          old_tier_id?: string | null
          reason: Database["public"]["Enums"]["tier_change_reason"]
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          customer_id?: string
          id?: never
          lifetime_spend_at_change?: number
          new_tier_id?: string
          note?: string
          old_tier_id?: string | null
          reason?: Database["public"]["Enums"]["tier_change_reason"]
        }
        Relationships: [
          {
            foreignKeyName: "membership_tier_history_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_tier_history_new_tier_id_fkey"
            columns: ["new_tier_id"]
            isOneToOne: false
            referencedRelation: "membership_tiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_tier_history_old_tier_id_fkey"
            columns: ["old_tier_id"]
            isOneToOne: false
            referencedRelation: "membership_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_tiers: {
        Row: {
          active: boolean
          benefits: Json
          code: string
          created_at: string
          id: string
          minimum_lifetime_spend: number
          name: string
          points_multiplier: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          benefits?: Json
          code: string
          created_at?: string
          id?: string
          minimum_lifetime_spend: number
          name: string
          points_multiplier?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          benefits?: Json
          code?: string
          created_at?: string
          id?: string
          minimum_lifetime_spend?: number
          name?: string
          points_multiplier?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      notification_templates: {
        Row: {
          enabled: boolean
          notification_type: string
          template: string
          updated_at: string
        }
        Insert: {
          enabled?: boolean
          notification_type: string
          template?: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          notification_type?: string
          template?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          booking_id: string | null
          created_at: string
          customer_id: string
          error: string | null
          id: string
          message: string | null
          notification_type: string
          payload: Json
          sent_at: string | null
          status: Database["public"]["Enums"]["notification_status"]
        }
        Insert: {
          booking_id?: string | null
          created_at?: string
          customer_id: string
          error?: string | null
          id?: string
          message?: string | null
          notification_type: string
          payload?: Json
          sent_at?: string | null
          status?: Database["public"]["Enums"]["notification_status"]
        }
        Update: {
          booking_id?: string | null
          created_at?: string
          customer_id?: string
          error?: string | null
          id?: string
          message?: string | null
          notification_type?: string
          payload?: Json
          sent_at?: string | null
          status?: Database["public"]["Enums"]["notification_status"]
        }
        Relationships: [
          {
            foreignKeyName: "notifications_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          booking_id: string
          created_at: string
          id: string
          idempotency_key: string | null
          note: string
          payment_type: Database["public"]["Enums"]["payment_type"]
          reference: string | null
          rejection_reason: string | null
          slip_image_path: string | null
          status: Database["public"]["Enums"]["payment_record_status"]
          uploaded_at: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          amount: number
          booking_id: string
          created_at?: string
          id?: string
          idempotency_key?: string | null
          note?: string
          payment_type?: Database["public"]["Enums"]["payment_type"]
          reference?: string | null
          rejection_reason?: string | null
          slip_image_path?: string | null
          status?: Database["public"]["Enums"]["payment_record_status"]
          uploaded_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount?: number
          booking_id?: string
          created_at?: string
          id?: string
          idempotency_key?: string | null
          note?: string
          payment_type?: Database["public"]["Enums"]["payment_type"]
          reference?: string | null
          rejection_reason?: string | null
          slip_image_path?: string | null
          status?: Database["public"]["Enums"]["payment_record_status"]
          uploaded_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      product_costs: {
        Row: {
          cost_price: number | null
          notes: string
          product_id: string
          security_value: number | null
          updated_at: string
        }
        Insert: {
          cost_price?: number | null
          notes?: string
          product_id: string
          security_value?: number | null
          updated_at?: string
        }
        Update: {
          cost_price?: number | null
          notes?: string
          product_id?: string
          security_value?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_costs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          created_at: string
          id: string
          image_url: string
          product_id: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          image_url: string
          product_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          image_url?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_status_history: {
        Row: {
          booking_id: string | null
          changed_by: string | null
          created_at: string
          id: number
          new_status: string
          old_status: string | null
          product_id: string
        }
        Insert: {
          booking_id?: string | null
          changed_by?: string | null
          created_at?: string
          id?: never
          new_status: string
          old_status?: string | null
          product_id: string
        }
        Update: {
          booking_id?: string | null
          changed_by?: string | null
          created_at?: string
          id?: never
          new_status?: string
          old_status?: string | null
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_status_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          brand: string
          brand_country: string
          buffer_days: number | null
          category: string
          colour: string
          condition: string
          created_at: string
          description: string
          id: string
          main_image_url: string | null
          measurements: string
          product_code: string
          product_name: string
          rental_1_day: number
          rental_3_day: number
          rental_5_day: number
          size: string
          status: Database["public"]["Enums"]["product_status"]
          updated_at: string
        }
        Insert: {
          brand?: string
          brand_country: string
          buffer_days?: number | null
          category: string
          colour?: string
          condition?: string
          created_at?: string
          description?: string
          id?: string
          main_image_url?: string | null
          measurements?: string
          product_code: string
          product_name: string
          rental_1_day: number
          rental_3_day: number
          rental_5_day: number
          size?: string
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
        }
        Update: {
          brand?: string
          brand_country?: string
          buffer_days?: number | null
          category?: string
          colour?: string
          condition?: string
          created_at?: string
          description?: string
          id?: string
          main_image_url?: string | null
          measurements?: string
          product_code?: string
          product_name?: string
          rental_1_day?: number
          rental_3_day?: number
          rental_5_day?: number
          size?: string
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_fkey"
            columns: ["category"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["code"]
          },
        ]
      }
      return_inspections: {
        Row: {
          booking_item_id: string
          condition: Database["public"]["Enums"]["inspection_condition"]
          created_at: string
          damage_fee: number
          id: string
          image_path: string | null
          inspected_by: string | null
          next_step: Database["public"]["Enums"]["inspection_next_step"]
          notes: string
          repair_cost: number
          return_id: string | null
        }
        Insert: {
          booking_item_id: string
          condition: Database["public"]["Enums"]["inspection_condition"]
          created_at?: string
          damage_fee?: number
          id?: string
          image_path?: string | null
          inspected_by?: string | null
          next_step: Database["public"]["Enums"]["inspection_next_step"]
          notes?: string
          repair_cost?: number
          return_id?: string | null
        }
        Update: {
          booking_item_id?: string
          condition?: Database["public"]["Enums"]["inspection_condition"]
          created_at?: string
          damage_fee?: number
          id?: string
          image_path?: string | null
          inspected_by?: string | null
          next_step?: Database["public"]["Enums"]["inspection_next_step"]
          notes?: string
          repair_cost?: number
          return_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "return_inspections_booking_item_id_fkey"
            columns: ["booking_item_id"]
            isOneToOne: true
            referencedRelation: "booking_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "return_inspections_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "returns"
            referencedColumns: ["id"]
          },
        ]
      }
      returns: {
        Row: {
          booking_id: string
          created_at: string
          id: string
          notes: string
          received_by: string | null
          received_on: string
        }
        Insert: {
          booking_id: string
          created_at?: string
          id?: string
          notes?: string
          received_by?: string | null
          received_on: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          id?: string
          notes?: string
          received_by?: string | null
          received_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "returns_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      rewards: {
        Row: {
          active: boolean
          code: string
          created_at: string
          delivery_method: Database["public"]["Enums"]["delivery_method"] | null
          description: string
          id: string
          max_value: number
          name: string
          points_cost: number
          reward_type: string
          sort_order: number
          updated_at: string
          valid_days: number | null
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          delivery_method?:
            | Database["public"]["Enums"]["delivery_method"]
            | null
          description?: string
          id?: string
          max_value: number
          name: string
          points_cost: number
          reward_type: string
          sort_order?: number
          updated_at?: string
          valid_days?: number | null
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          delivery_method?:
            | Database["public"]["Enums"]["delivery_method"]
            | null
          description?: string
          id?: string
          max_value?: number
          name?: string
          points_cost?: number
          reward_type?: string
          sort_order?: number
          updated_at?: string
          valid_days?: number | null
        }
        Relationships: []
      }
      settings: {
        Row: {
          allowed_verification_document_types: string[]
          baht_per_point: number
          checkout_hold_minutes: number
          default_buffer_days: number
          extra_day_percent: number
          id: boolean
          identity_document_retention_days: number | null
          late_fee_per_day: number
          messenger_outbound_days: number
          messenger_return_transit_days: number
          parcel_outbound_days: number
          parcel_return_transit_days: number
          payment_instructions: string
          payment_window_minutes: number
          pickup_location: string
          points_expiry_months: number | null
          require_first_time_verification: boolean
          security_deposit_alternative_enabled: boolean
          security_deposit_percent: number
          security_value_default_source: string
          store_contact: string
          tier_nudge_amount: number
          updated_at: string
          verification_consent_text: string
          verification_consent_version: string
        }
        Insert: {
          allowed_verification_document_types?: string[]
          baht_per_point?: number
          checkout_hold_minutes?: number
          default_buffer_days?: number
          extra_day_percent?: number
          id?: boolean
          identity_document_retention_days?: number | null
          late_fee_per_day?: number
          messenger_outbound_days?: number
          messenger_return_transit_days?: number
          parcel_outbound_days?: number
          parcel_return_transit_days?: number
          payment_instructions?: string
          payment_window_minutes?: number
          pickup_location?: string
          points_expiry_months?: number | null
          require_first_time_verification?: boolean
          security_deposit_alternative_enabled?: boolean
          security_deposit_percent?: number
          security_value_default_source?: string
          store_contact?: string
          tier_nudge_amount?: number
          updated_at?: string
          verification_consent_text?: string
          verification_consent_version?: string
        }
        Update: {
          allowed_verification_document_types?: string[]
          baht_per_point?: number
          checkout_hold_minutes?: number
          default_buffer_days?: number
          extra_day_percent?: number
          id?: boolean
          identity_document_retention_days?: number | null
          late_fee_per_day?: number
          messenger_outbound_days?: number
          messenger_return_transit_days?: number
          parcel_outbound_days?: number
          parcel_return_transit_days?: number
          payment_instructions?: string
          payment_window_minutes?: number
          pickup_location?: string
          points_expiry_months?: number | null
          require_first_time_verification?: boolean
          security_deposit_alternative_enabled?: boolean
          security_deposit_percent?: number
          security_value_default_source?: string
          store_contact?: string
          tier_nudge_amount?: number
          updated_at?: string
          verification_consent_text?: string
          verification_consent_version?: string
        }
        Relationships: []
      }
      staff_profiles: {
        Row: {
          can_adjust_membership_tier: boolean
          can_view_identity_documents: boolean
          created_at: string
          display_name: string
          role: Database["public"]["Enums"]["staff_role"]
          user_id: string
        }
        Insert: {
          can_adjust_membership_tier?: boolean
          can_view_identity_documents?: boolean
          created_at?: string
          display_name: string
          role?: Database["public"]["Enums"]["staff_role"]
          user_id: string
        }
        Update: {
          can_adjust_membership_tier?: boolean
          can_view_identity_documents?: boolean
          created_at?: string
          display_name?: string
          role?: Database["public"]["Enums"]["staff_role"]
          user_id?: string
        }
        Relationships: []
      }
      waitlists: {
        Row: {
          created_at: string
          customer_id: string
          delivery_method: Database["public"]["Enums"]["delivery_method"]
          end_date: string
          id: string
          product_id: string
          start_date: string
          status: Database["public"]["Enums"]["waitlist_status"]
        }
        Insert: {
          created_at?: string
          customer_id: string
          delivery_method?: Database["public"]["Enums"]["delivery_method"]
          end_date: string
          id?: string
          product_id: string
          start_date: string
          status?: Database["public"]["Enums"]["waitlist_status"]
        }
        Update: {
          created_at?: string
          customer_id?: string
          delivery_method?: Database["public"]["Enums"]["delivery_method"]
          end_date?: string
          id?: string
          product_id?: string
          start_date?: string
          status?: Database["public"]["Enums"]["waitlist_status"]
        }
        Relationships: [
          {
            foreignKeyName: "waitlists_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlists_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      customer_verification_overview: {
        Row: {
          consent_at: string | null
          consent_version: string | null
          customer_id: string | null
          document_deleted_at: string | null
          document_type: string | null
          has_document: boolean | null
          id: string | null
          rejected_at: string | null
          rejection_reason: string | null
          revoke_reason: string | null
          revoked_at: string | null
          status:
            | Database["public"]["Enums"]["verification_record_status"]
            | null
          submitted_at: string | null
          verification_type:
            | Database["public"]["Enums"]["verification_type"]
            | null
          verified_at: string | null
        }
        Insert: {
          consent_at?: string | null
          consent_version?: string | null
          customer_id?: string | null
          document_deleted_at?: string | null
          document_type?: string | null
          has_document?: never
          id?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          status?:
            | Database["public"]["Enums"]["verification_record_status"]
            | null
          submitted_at?: string | null
          verification_type?:
            | Database["public"]["Enums"]["verification_type"]
            | null
          verified_at?: string | null
        }
        Update: {
          consent_at?: string | null
          consent_version?: string | null
          customer_id?: string | null
          document_deleted_at?: string | null
          document_type?: string | null
          has_document?: never
          id?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          status?:
            | Database["public"]["Enums"]["verification_record_status"]
            | null
          submitted_at?: string | null
          verification_type?:
            | Database["public"]["Enums"]["verification_type"]
            | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_verifications_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      quote_delivery_booking_request: { Args: { p_request_id: string; p_staff_id: string; p_fee: number }; Returns: undefined }
      quote_delivery_request_and_notify: { Args: { p_request_id: string; p_staff_id: string; p_fee: number }; Returns: string }
      create_booking_from_delivery_request: {
        Args: { p_request_id: string; p_customer_id: string; p_product_id: string; p_method: Database["public"]["Enums"]["delivery_method"]; p_start: string; p_end: string; p_expected_fee: number }
        Returns: Json
      }
      adjust_membership_tier: {
        Args: {
          p_customer_id: string
          p_reason: string
          p_staff_id: string
          p_tier_code: string
        }
        Returns: undefined
      }
      adjust_points: {
        Args: {
          p_customer_id: string
          p_idempotency_key?: string
          p_is_bonus?: boolean
          p_points: number
          p_reason: string
          p_staff_id: string
        }
        Returns: string
      }
      apply_deposit_to_charge: {
        Args: {
          p_amount: number
          p_booking_id: string
          p_charge_type: Database["public"]["Enums"]["deposit_charge_type"]
          p_forfeit?: boolean
          p_idempotency_key: string
          p_reason: string
          p_staff_id: string
        }
        Returns: Json
      }
      approve_identity_verification: {
        Args: { p_staff_id: string; p_verification_id: string }
        Returns: undefined
      }
      record_line_identity_review: {
        Args: { p_customer_id: string; p_staff_id: string }
        Returns: undefined
      }
      record_line_identity_attachment: {
        Args: { p_customer_id: string; p_document_id: string; p_staff_id: string }
        Returns: undefined
      }
      get_verified_identity_attachment: {
        Args: { p_customer_id: string; p_staff_id: string }
        Returns: string | null
      }
      record_staff_booking_payment: {
        Args: { p_booking_id: string; p_staff_id: string; p_amount: number; p_expected_paid: number; p_slip_id?: string }
        Returns: string
      }
      approve_payment: {
        Args: { p_payment_id: string; p_staff_id: string }
        Returns: undefined
      }
      assert_staff_permission: {
        Args: { p_permission: string; p_staff_id: string }
        Returns: undefined
      }
      award_booking_loyalty: { Args: { p_booking_id: string }; Returns: number }
      block_range: {
        Args: {
          p_back_date: string
          p_buffer_days: number
          p_outbound_days: number
          p_rental_start: string
        }
        Returns: unknown
      }
      booking_eligible_spend: {
        Args: { p_booking_id: string }
        Returns: number
      }
      booking_money_summary: {
        Args: { p_booking_id: string }
        Returns: {
          booking_status: Database["public"]["Enums"]["booking_status"]
          deposit_applied: number
          deposit_balance: number
          deposit_collected: number
          deposit_hold_reason: string
          deposit_on_hold: boolean
          deposit_refunded: number
          other_refunded: number
          owed_to_customer: number
          received: number
          refundable_other: number
        }[]
      }
      calculate_rental_price: {
        Args: {
          p_extra_day_percent?: number
          p_product_id: string
          p_rental_days: number
        }
        Returns: number
      }
      calculate_security_deposit: {
        Args: { p_percent: number; p_security_value_total: number }
        Returns: number
      }
      can_view_identity_documents: { Args: never; Returns: boolean }
      cancel_booking: {
        Args: { p_booking_id: string; p_reason?: string; p_staff_id: string }
        Returns: undefined
      }
      cancel_booking_internal: {
        Args: {
          p_actor_id: string | null
          p_actor_type: string
          p_booking_id: string
          p_reason: string
        }
        Returns: undefined
      }
      cancel_customer_reward: {
        Args: {
          p_customer_reward_id: string
          p_reason: string
          p_refund_points?: boolean
          p_staff_id: string
        }
        Returns: undefined
      }
      check_product_availability: {
        Args: {
          p_end: string
          p_method?: Database["public"]["Enums"]["delivery_method"]
          p_product_id: string
          p_start: string
        }
        Returns: boolean
      }
      confirm_booking: {
        Args: { p_booking_id: string; p_staff_id: string }
        Returns: undefined
      }
      confirm_booking_internal: {
        Args: { p_actor_id: string | null; p_actor_type: string; p_booking_id: string }
        Returns: undefined
      }
      create_customer_link_token: {
        Args: { p_customer_id: string; p_staff_id: string; p_ttl_minutes?: number }
        Returns: Json
      }
      preview_customer_link_token: { Args: { p_token: string }; Returns: Json }
      redeem_customer_link_token: {
        Args: {
          p_display_name: string
          p_line_user_id: string
          p_phone_last4?: string
          p_picture_url?: string
          p_token: string
        }
        Returns: Json
      }
      unlink_customer_line: {
        Args: { p_customer_id: string; p_reason: string; p_staff_id: string }
        Returns: undefined
      }
      create_booking: {
        Args: {
          p_created_by?: string
          p_customer_id: string
          p_customer_reward_id?: string
          p_delivery_fee?: number
          p_discount?: number
          p_items: Json
          p_method: Database["public"]["Enums"]["delivery_method"]
          p_notes?: string
          p_source?: string
          p_verification_choice?: string
        }
        Returns: Json
      }
      create_hold: {
        Args: {
          p_customer_id: string
          p_end: string
          p_method: Database["public"]["Enums"]["delivery_method"]
          p_product_id: string
          p_start: string
        }
        Returns: Json
      }
      finalize_stripe_checkout: {
        Args: {
          p_event_id: string
          p_event_type: string
          p_checkout_session_id: string
          p_payment_intent_id: string
          p_booking_id: string
          p_customer_id: string
          p_amount_minor: number
          p_currency: string
        }
        Returns: Json
      }
      mark_stripe_checkout_failed: {
        Args: { p_event_id: string; p_event_type: string; p_checkout_session_id: string }
        Returns: boolean
      }
      create_manual_block: {
        Args: {
          p_end: string
          p_note?: string
          p_product_id: string
          p_staff_id: string
          p_start: string
          p_type?: Database["public"]["Enums"]["block_type"]
        }
        Returns: string
      }
      default_transit_days: {
        Args: { p_method: Database["public"]["Enums"]["delivery_method"] }
        Returns: Record<string, unknown>
      }
      delete_manual_block: {
        Args: { p_block_id: string; p_staff_id: string }
        Returns: undefined
      }
      deposit_balance: { Args: { p_booking_id: string }; Returns: number }
      deposit_ready_for_settlement: {
        Args: { p_booking_id: string }
        Returns: boolean
      }
      expire_unpaid_bookings: {
        Args: { p_product_ids?: string[] }
        Returns: number
      }
      extend_payment_deadline: {
        Args: {
          p_booking_id: string
          p_new_deadline: string
          p_staff_id: string
        }
        Returns: undefined
      }
      get_available_products: {
        Args: {
          p_brand?: string
          p_category?: string
          p_colour?: string
          p_end: string
          p_max_price?: number
          p_method?: Database["public"]["Enums"]["delivery_method"]
          p_min_price?: number
          p_size?: string
          p_start: string
        }
        Returns: {
          brand: string
          category: string
          colour: string
          id: string
          main_image_url: string
          product_code: string
          product_name: string
          rental_days: number
          rental_price: number
          size: string
        }[]
      }
      get_deposit_preview: { Args: { p_product_id: string }; Returns: number }
      get_identity_document_for_review: {
        Args: { p_staff_id: string; p_verification_id: string }
        Returns: string
      }
      get_member_summary: { Args: { p_customer_id: string }; Returns: Json }
      get_product_calendar: {
        Args: { p_from: string; p_product_id: string; p_to: string }
        Returns: {
          day: string
          state: string
        }[]
      }
      hold_deposit: {
        Args: { p_booking_id: string; p_reason: string; p_staff_id: string }
        Returns: Database["public"]["Enums"]["deposit_status"]
      }
      identity_documents_due_for_deletion: {
        Args: never
        Returns: {
          document_storage_path: string
          verification_id: string
        }[]
      }
      is_admin: { Args: never; Returns: boolean }
      is_staff: { Args: never; Returns: boolean }
      log_booking_event: {
        Args: {
          p_actor_id?: string
          p_actor_type?: string
          p_booking_id: string
          p_detail?: Json
          p_event_type: string
        }
        Returns: undefined
      }
      mark_identity_document_deleted: {
        Args: {
          p_reason: string
          p_staff_id: string
          p_verification_id: string
        }
        Returns: undefined
      }
      mark_overdue_items: { Args: never; Returns: number }
      maybe_complete_booking: {
        Args: { p_booking_id: string }
        Returns: boolean
      }
      membership_tier_for_spend: { Args: { p_spend: number }; Returns: string }
      override_deposit: {
        Args: {
          p_booking_id: string
          p_new_amount: number
          p_reason: string
          p_staff_id: string
        }
        Returns: undefined
      }
      pause_payment_clock: {
        Args: { p_booking_id: string }
        Returns: undefined
      }
      points_for_spend: {
        Args: {
          p_baht_per_point: number
          p_multiplier: number
          p_spend: number
        }
        Returns: number
      }
      post_loyalty_transaction: {
        Args: {
          p_booking_id?: string
          p_created_by?: string
          p_customer_id: string
          p_customer_reward_id?: string
          p_eligible_spend?: number
          p_idempotency_key?: string
          p_points: number
          p_reason: string
          p_reverses_transaction_id?: string
          p_type: Database["public"]["Enums"]["loyalty_transaction_type"]
        }
        Returns: string
      }
      product_buffer_days: { Args: { p_product_id: string }; Returns: number }
      product_security_value: {
        Args: { p_product_id: string }
        Returns: number
      }
      product_unavailable_reason: {
        Args: {
          p_end: string
          p_ignore_holds_of?: string
          p_method?: Database["public"]["Enums"]["delivery_method"]
          p_product_id: string
          p_start: string
        }
        Returns: string
      }
      purge_expired_holds: {
        Args: { p_product_ids?: string[] }
        Returns: number
      }
      queue_customer_notification: {
        Args: { p_customer_id: string; p_payload?: Json; p_type: string }
        Returns: undefined
      }
      queue_notification: {
        Args: { p_booking_id: string; p_payload?: Json; p_type: string }
        Returns: undefined
      }
      receive_return: {
        Args: {
          p_booking_id: string
          p_item_ids?: string[]
          p_notes?: string
          p_received_on?: string
          p_staff_id: string
        }
        Returns: string
      }
      reconcile_membership_cache: {
        Args: { p_customer_id: string }
        Returns: undefined
      }
      record_inspection: {
        Args: {
          p_condition: Database["public"]["Enums"]["inspection_condition"]
          p_damage_fee?: number
          p_image_path?: string
          p_item_id: string
          p_next_step: Database["public"]["Enums"]["inspection_next_step"]
          p_notes?: string
          p_repair_cost?: number
          p_return_id?: string
          p_staff_id: string
        }
        Returns: string
      }
      record_late_fee_decision: {
        Args: {
          p_booking_id: string
          p_late_fee: number
          p_note?: string
          p_staff_id: string
        }
        Returns: undefined
      }
      record_refund: {
        Args: {
          p_amount: number
          p_booking_id: string
          p_idempotency_key: string
          p_note?: string
          p_reference: string
          p_staff_id: string
        }
        Returns: Json
      }
      redeem_reward: {
        Args: {
          p_customer_id: string
          p_idempotency_key: string
          p_reward_id: string
        }
        Returns: string
      }
      refresh_deposit_status: {
        Args: { p_booking_id: string }
        Returns: Database["public"]["Enums"]["deposit_status"]
      }
      refresh_item_block: {
        Args: { p_allow_cap?: boolean; p_back_date?: string; p_item_id: string }
        Returns: unknown
      }
      refresh_refund_status: {
        Args: { p_booking_id: string }
        Returns: undefined
      }
      refund_deposit: {
        Args: {
          p_amount: number
          p_booking_id: string
          p_idempotency_key: string
          p_note?: string
          p_reference: string
          p_staff_id: string
        }
        Returns: Json
      }
      reject_identity_verification: {
        Args: {
          p_reason: string
          p_staff_id: string
          p_verification_id: string
        }
        Returns: undefined
      }
      reject_payment: {
        Args: {
          p_cancel?: boolean
          p_payment_id: string
          p_reason?: string
          p_staff_id: string
        }
        Returns: undefined
      }
      release_deposit_hold: {
        Args: { p_booking_id: string; p_reason: string; p_staff_id: string }
        Returns: Database["public"]["Enums"]["deposit_status"]
      }
      require_idempotency_key: { Args: { p_key: string }; Returns: undefined }
      restart_payment_clock: { Args: { p_booking_id: string }; Returns: string }
      reverse_booking_loyalty: {
        Args: { p_booking_id: string; p_reason: string; p_staff_id: string }
        Returns: string
      }
      revoke_identity_verification: {
        Args: { p_customer_id: string; p_reason: string; p_staff_id: string }
        Returns: string
      }
      round_up_to_9: { Args: { amount: number }; Returns: number }
      run_daily_membership_jobs: { Args: never; Returns: Json }
      run_expiry_jobs: { Args: never; Returns: Json }
      submit_identity_verification: {
        Args: {
          p_consent_version: string
          p_customer_id: string
          p_document_type?: string
          p_storage_path: string
          p_verification_id: string
        }
        Returns: string
      }
      submit_payment_slip: {
        Args: {
          p_amount: number
          p_booking_id: string
          p_customer_id: string
          p_slip_path: string
        }
        Returns: string
      }
      switch_booking_to_deposit: {
        Args: { p_booking_id: string; p_customer_id: string }
        Returns: Json
      }
      update_item_status: {
        Args: {
          p_item_id: string
          p_staff_id: string
          p_status: Database["public"]["Enums"]["booking_item_status"]
        }
        Returns: undefined
      }
      update_item_transit_days: {
        Args: {
          p_item_id: string
          p_outbound_days: number
          p_return_transit_days: number
          p_staff_id: string
        }
        Returns: unknown
      }
      update_laundry_job: {
        Args: {
          p_cost?: number
          p_job_id: string
          p_staff_id: string
          p_status: Database["public"]["Enums"]["laundry_status"]
        }
        Returns: undefined
      }
      upgrade_tier_if_qualified: {
        Args: { p_booking_id?: string; p_customer_id: string }
        Returns: boolean
      }
      upsert_line_customer: {
        Args: {
          p_display_name: string
          p_line_user_id: string
          p_picture_url?: string
        }
        Returns: string
      }
      vela_today: { Args: never; Returns: string }
    }
    Enums: {
      block_type: "hold" | "pending" | "booking" | "manual" | "repair"
      booking_item_status:
        | "reserved"
        | "confirmed"
        | "preparing"
        | "ready"
        | "rented"
        | "overdue"
        | "returned"
        | "inspection"
        | "laundry"
        | "completed"
        | "cancelled"
      booking_status:
        | "pending_payment"
        | "confirmed"
        | "active"
        | "completed"
        | "cancelled"
      booking_verification_method:
        | "verified"
        | "national_id_pending"
        | "security_deposit"
        | "not_required"
      customer_reward_status:
        | "available"
        | "applied"
        | "used"
        | "expired"
        | "cancelled"
      delivery_method: "pickup" | "messenger" | "parcel"
      deposit_charge_type: "damage" | "lost" | "late_fee" | "other"
      deposit_entry_type:
        | "collected"
        | "refunded"
        | "applied_to_charge"
        | "forfeited"
      deposit_status:
        | "not_required"
        | "required"
        | "pending"
        | "paid"
        | "held"
        | "partially_refunded"
        | "refunded"
        | "forfeited"
      identity_access_action:
        | "view_document"
        | "attach_document"
        | "approve"
        | "reject"
        | "revoke"
        | "delete_document"
      identity_verification_status:
        | "not_started"
        | "pending"
        | "verified"
        | "rejected"
        | "revoked"
      inspection_condition: "normal" | "minor_damage" | "major_damage" | "lost"
      inspection_next_step: "laundry" | "repair" | "available" | "lost"
      laundry_status: "waiting" | "in_laundry" | "ready"
      loyalty_transaction_type:
        | "earn"
        | "redeem"
        | "bonus"
        | "expire"
        | "reversal"
        | "adjustment"
      notification_status: "queued" | "sent" | "failed" | "skipped"
      payment_record_status: "waiting_verification" | "approved" | "rejected"
      payment_status:
        | "unpaid"
        | "waiting_verification"
        | "partially_paid"
        | "paid"
        | "refunded"
      payment_type: "customer_payment" | "deposit_refund" | "refund"
      product_status: "active" | "repair" | "lost" | "retired"
      staff_role: "staff" | "admin"
      tier_change_reason: "initial" | "auto_upgrade" | "manual_adjustment"
      verification_record_status:
        | "pending"
        | "verified"
        | "rejected"
        | "revoked"
      verification_type: "national_id" | "security_deposit"
      waitlist_status: "waiting" | "notified" | "booked" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      block_type: ["hold", "pending", "booking", "manual", "repair"],
      booking_item_status: [
        "reserved",
        "confirmed",
        "preparing",
        "ready",
        "rented",
        "overdue",
        "returned",
        "inspection",
        "laundry",
        "completed",
        "cancelled",
      ],
      booking_status: [
        "pending_payment",
        "confirmed",
        "active",
        "completed",
        "cancelled",
      ],
      booking_verification_method: [
        "verified",
        "national_id_pending",
        "security_deposit",
        "not_required",
      ],
      customer_reward_status: [
        "available",
        "applied",
        "used",
        "expired",
        "cancelled",
      ],
      delivery_method: ["pickup", "messenger", "parcel"],
      deposit_charge_type: ["damage", "lost", "late_fee", "other"],
      deposit_entry_type: [
        "collected",
        "refunded",
        "applied_to_charge",
        "forfeited",
      ],
      deposit_status: [
        "not_required",
        "required",
        "pending",
        "paid",
        "held",
        "partially_refunded",
        "refunded",
        "forfeited",
      ],
      identity_access_action: [
        "view_document",
        "attach_document",
        "approve",
        "reject",
        "revoke",
        "delete_document",
      ],
      identity_verification_status: [
        "not_started",
        "pending",
        "verified",
        "rejected",
        "revoked",
      ],
      inspection_condition: ["normal", "minor_damage", "major_damage", "lost"],
      inspection_next_step: ["laundry", "repair", "available", "lost"],
      laundry_status: ["waiting", "in_laundry", "ready"],
      loyalty_transaction_type: [
        "earn",
        "redeem",
        "bonus",
        "expire",
        "reversal",
        "adjustment",
      ],
      notification_status: ["queued", "sent", "failed", "skipped"],
      payment_record_status: ["waiting_verification", "approved", "rejected"],
      payment_status: [
        "unpaid",
        "waiting_verification",
        "partially_paid",
        "paid",
        "refunded",
      ],
      payment_type: ["customer_payment", "deposit_refund", "refund"],
      product_status: ["active", "repair", "lost", "retired"],
      staff_role: ["staff", "admin"],
      tier_change_reason: ["initial", "auto_upgrade", "manual_adjustment"],
      verification_record_status: [
        "pending",
        "verified",
        "rejected",
        "revoked",
      ],
      verification_type: ["national_id", "security_deposit"],
      waitlist_status: ["waiting", "notified", "booked", "cancelled"],
    },
  },
} as const
