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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      distribution_logs: {
        Row: {
          created_at: string
          data: Json | null
          id: string
          level: string
          message: string
          session_id: string
          step: number
        }
        Insert: {
          created_at?: string
          data?: Json | null
          id?: string
          level?: string
          message: string
          session_id: string
          step?: number
        }
        Update: {
          created_at?: string
          data?: Json | null
          id?: string
          level?: string
          message?: string
          session_id?: string
          step?: number
        }
        Relationships: []
      }
      flywheel_configs: {
        Row: {
          auto_run_amount_sol: number
          auto_run_enabled: boolean
          auto_run_started_at: string | null
          buyback_burn_enabled: boolean
          buyback_burn_percentage: number
          buyback_threshold_sol: number
          created_at: string
          decay_multiplier: number
          decay_period_days: number
          decay_reflections_enabled: boolean
          dev_split_wallet_address: string | null
          dump_drop_threshold: number
          dump_recovery_percentage: number
          dump_shield_enabled: boolean
          id: string
          last_auto_run_at: string | null
          loyalty_enabled: boolean
          loyalty_min_hold_days: number
          loyalty_percentage: number
          reentry_cooldown_hours: number
          reentry_penalty_enabled: boolean
          reentry_penalty_percentage: number
          reflections_enabled: boolean
          reflections_percentage: number
          reward_allocation_percentage: number
          reward_token_logo: string | null
          reward_token_mint: string | null
          reward_token_name: string | null
          reward_token_symbol: string | null
          token_id: string
          trend_accelerator_enabled: boolean
          trend_boost_percentage: number
          trend_resistance_buffer: number
          updated_at: string
          user_id: string
          volatility_absorber_enabled: boolean
          volatility_buyback_percentage: number
          volatility_deviation_threshold: number
        }
        Insert: {
          auto_run_amount_sol?: number
          auto_run_enabled?: boolean
          auto_run_started_at?: string | null
          buyback_burn_enabled?: boolean
          buyback_burn_percentage?: number
          buyback_threshold_sol?: number
          created_at?: string
          decay_multiplier?: number
          decay_period_days?: number
          decay_reflections_enabled?: boolean
          dev_split_wallet_address?: string | null
          dump_drop_threshold?: number
          dump_recovery_percentage?: number
          dump_shield_enabled?: boolean
          id?: string
          last_auto_run_at?: string | null
          loyalty_enabled?: boolean
          loyalty_min_hold_days?: number
          loyalty_percentage?: number
          reentry_cooldown_hours?: number
          reentry_penalty_enabled?: boolean
          reentry_penalty_percentage?: number
          reflections_enabled?: boolean
          reflections_percentage?: number
          reward_allocation_percentage?: number
          reward_token_logo?: string | null
          reward_token_mint?: string | null
          reward_token_name?: string | null
          reward_token_symbol?: string | null
          token_id: string
          trend_accelerator_enabled?: boolean
          trend_boost_percentage?: number
          trend_resistance_buffer?: number
          updated_at?: string
          user_id: string
          volatility_absorber_enabled?: boolean
          volatility_buyback_percentage?: number
          volatility_deviation_threshold?: number
        }
        Update: {
          auto_run_amount_sol?: number
          auto_run_enabled?: boolean
          auto_run_started_at?: string | null
          buyback_burn_enabled?: boolean
          buyback_burn_percentage?: number
          buyback_threshold_sol?: number
          created_at?: string
          decay_multiplier?: number
          decay_period_days?: number
          decay_reflections_enabled?: boolean
          dev_split_wallet_address?: string | null
          dump_drop_threshold?: number
          dump_recovery_percentage?: number
          dump_shield_enabled?: boolean
          id?: string
          last_auto_run_at?: string | null
          loyalty_enabled?: boolean
          loyalty_min_hold_days?: number
          loyalty_percentage?: number
          reentry_cooldown_hours?: number
          reentry_penalty_enabled?: boolean
          reentry_penalty_percentage?: number
          reflections_enabled?: boolean
          reflections_percentage?: number
          reward_allocation_percentage?: number
          reward_token_logo?: string | null
          reward_token_mint?: string | null
          reward_token_name?: string | null
          reward_token_symbol?: string | null
          token_id?: string
          trend_accelerator_enabled?: boolean
          trend_boost_percentage?: number
          trend_resistance_buffer?: number
          updated_at?: string
          user_id?: string
          volatility_absorber_enabled?: boolean
          volatility_buyback_percentage?: number
          volatility_deviation_threshold?: number
        }
        Relationships: [
          {
            foreignKeyName: "flywheel_configs_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: true
            referencedRelation: "tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      flywheel_transactions: {
        Row: {
          action: string
          amount_sol: number | null
          amount_tokens: number | null
          created_at: string
          details: Json | null
          flywheel_type: string
          id: string
          recipient_address: string | null
          status: string
          token_id: string
          tx_signature: string | null
          user_id: string
        }
        Insert: {
          action: string
          amount_sol?: number | null
          amount_tokens?: number | null
          created_at?: string
          details?: Json | null
          flywheel_type: string
          id?: string
          recipient_address?: string | null
          status?: string
          token_id: string
          tx_signature?: string | null
          user_id: string
        }
        Update: {
          action?: string
          amount_sol?: number | null
          amount_tokens?: number | null
          created_at?: string
          details?: Json | null
          flywheel_type?: string
          id?: string
          recipient_address?: string | null
          status?: string
          token_id?: string
          tx_signature?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flywheel_transactions_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      holder_scan_holders: {
        Row: {
          balance: number
          buy_count: number
          created_at: string
          days_held: number
          days_since_last_sell: number
          error: string | null
          first_buy_at: string | null
          holding_since: string | null
          id: string
          last_activity_at: string | null
          last_buy_at: string | null
          last_full_exit_at: string | null
          last_sell_at: string | null
          percentage: number
          processed: boolean
          scan_id: string
          sell_count: number
          total_bought: number
          total_sold: number
          updated_at: string
          wallet_address: string
        }
        Insert: {
          balance?: number
          buy_count?: number
          created_at?: string
          days_held?: number
          days_since_last_sell?: number
          error?: string | null
          first_buy_at?: string | null
          holding_since?: string | null
          id?: string
          last_activity_at?: string | null
          last_buy_at?: string | null
          last_full_exit_at?: string | null
          last_sell_at?: string | null
          percentage?: number
          processed?: boolean
          scan_id: string
          sell_count?: number
          total_bought?: number
          total_sold?: number
          updated_at?: string
          wallet_address: string
        }
        Update: {
          balance?: number
          buy_count?: number
          created_at?: string
          days_held?: number
          days_since_last_sell?: number
          error?: string | null
          first_buy_at?: string | null
          holding_since?: string | null
          id?: string
          last_activity_at?: string | null
          last_buy_at?: string | null
          last_full_exit_at?: string | null
          last_sell_at?: string | null
          percentage?: number
          processed?: boolean
          scan_id?: string
          sell_count?: number
          total_bought?: number
          total_sold?: number
          updated_at?: string
          wallet_address?: string
        }
        Relationships: [
          {
            foreignKeyName: "holder_scan_holders_scan_id_fkey"
            columns: ["scan_id"]
            isOneToOne: false
            referencedRelation: "holder_scans"
            referencedColumns: ["id"]
          },
        ]
      }
      holder_scans: {
        Row: {
          created_at: string
          error_holders: number
          error_message: string | null
          id: string
          min_percentage_threshold: number
          mint: string
          processed_holders: number
          significant_holders: number
          status: string
          token_id: string | null
          total_holders: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          error_holders?: number
          error_message?: string | null
          id?: string
          min_percentage_threshold?: number
          mint: string
          processed_holders?: number
          significant_holders?: number
          status?: string
          token_id?: string | null
          total_holders?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_holders?: number
          error_message?: string | null
          id?: string
          min_percentage_threshold?: number
          mint?: string
          processed_holders?: number
          significant_holders?: number
          status?: string
          token_id?: string | null
          total_holders?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "holder_scans_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email_2fa_enabled: boolean | null
          id: string
          updated_at: string
          user_id: string
          username: string
        }
        Insert: {
          created_at?: string
          email_2fa_enabled?: boolean | null
          id?: string
          updated_at?: string
          user_id: string
          username: string
        }
        Update: {
          created_at?: string
          email_2fa_enabled?: boolean | null
          id?: string
          updated_at?: string
          user_id?: string
          username?: string
        }
        Relationships: []
      }
      token_holders: {
        Row: {
          balance: number
          buy_count: number
          created_at: string
          days_held: number
          first_buy_at: string | null
          holding_since: string | null
          id: string
          is_contract: boolean
          is_dev_wallet: boolean
          last_activity_at: string | null
          last_buy_at: string | null
          last_full_exit_at: string | null
          last_sell_at: string | null
          percentage: number
          sell_count: number
          token_id: string
          total_bought: number
          total_sold: number
          updated_at: string
          wallet_address: string
        }
        Insert: {
          balance?: number
          buy_count?: number
          created_at?: string
          days_held?: number
          first_buy_at?: string | null
          holding_since?: string | null
          id?: string
          is_contract?: boolean
          is_dev_wallet?: boolean
          last_activity_at?: string | null
          last_buy_at?: string | null
          last_full_exit_at?: string | null
          last_sell_at?: string | null
          percentage?: number
          sell_count?: number
          token_id: string
          total_bought?: number
          total_sold?: number
          updated_at?: string
          wallet_address: string
        }
        Update: {
          balance?: number
          buy_count?: number
          created_at?: string
          days_held?: number
          first_buy_at?: string | null
          holding_since?: string | null
          id?: string
          is_contract?: boolean
          is_dev_wallet?: boolean
          last_activity_at?: string | null
          last_buy_at?: string | null
          last_full_exit_at?: string | null
          last_sell_at?: string | null
          percentage?: number
          sell_count?: number
          token_id?: string
          total_bought?: number
          total_sold?: number
          updated_at?: string
          wallet_address?: string
        }
        Relationships: [
          {
            foreignKeyName: "token_holders_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      tokens: {
        Row: {
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          mint_address: string
          name: string | null
          symbol: string | null
          updated_at: string
          user_id: string
          wallet_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          mint_address: string
          name?: string | null
          symbol?: string | null
          updated_at?: string
          user_id: string
          wallet_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          mint_address?: string
          name?: string | null
          symbol?: string | null
          updated_at?: string
          user_id?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tokens_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["id"]
          },
        ]
      }
      two_factor_codes: {
        Row: {
          code: string
          created_at: string
          email: string
          expires_at: string
          id: string
          used: boolean
          user_id: string
        }
        Insert: {
          code: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          used?: boolean
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          used?: boolean
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wallets: {
        Row: {
          created_at: string
          encrypted_private_key: string
          id: string
          network: string
          user_id: string
          wallet_address: string
        }
        Insert: {
          created_at?: string
          encrypted_private_key: string
          id?: string
          network?: string
          user_id: string
          wallet_address: string
        }
        Update: {
          created_at?: string
          encrypted_private_key?: string
          id?: string
          network?: string
          user_id?: string
          wallet_address?: string
        }
        Relationships: []
      }
    }
    Views: {
      token_holder_stats: {
        Row: {
          active_holders: number | null
          avg_days_held: number | null
          avg_holding_percentage: number | null
          diamond_hands: number | null
          holders_30_days_plus: number | null
          holders_7_days_plus: number | null
          token_id: string | null
          total_holders: number | null
          total_supply_tracked: number | null
        }
        Relationships: [
          {
            foreignKeyName: "token_holders_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "tokens"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      cleanup_expired_2fa_codes: { Args: never; Returns: undefined }
      cleanup_old_distribution_logs: { Args: never; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
