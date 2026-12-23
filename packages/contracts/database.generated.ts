// Generated from local public schema; no row data.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      apple_health_connections: {
        Row: {
          backfill_start_at: string
          connected: boolean
          connected_at: string
          device_id: string
          generation: number
          id: string
          user_id: string
        }
        Insert: {
          backfill_start_at?: string
          connected?: boolean
          connected_at?: string
          device_id: string
          generation?: number
          id?: string
          user_id: string
        }
        Update: {
          backfill_start_at?: string
          connected?: boolean
          connected_at?: string
          device_id?: string
          generation?: number
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "apple_health_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      apple_health_samples: {
        Row: {
          category: string | null
          connection_id: string
          ended_at: string
          id: string
          imported_at: string
          mapping_version: string
          metric: string
          source_bundle_id: string
          source_id: string
          source_name: string
          source_version: string
          started_at: string
          unit: string | null
          user_id: string
          value: number | null
        }
        Insert: {
          category?: string | null
          connection_id: string
          ended_at: string
          id?: string
          imported_at?: string
          mapping_version?: string
          metric: string
          source_bundle_id: string
          source_id: string
          source_name: string
          source_version: string
          started_at: string
          unit?: string | null
          user_id: string
          value?: number | null
        }
        Update: {
          category?: string | null
          connection_id?: string
          ended_at?: string
          id?: string
          imported_at?: string
          mapping_version?: string
          metric?: string
          source_bundle_id?: string
          source_id?: string
          source_name?: string
          source_version?: string
          started_at?: string
          unit?: string | null
          user_id?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "apple_health_samples_user_id_connection_id_metric_fkey"
            columns: ["user_id", "connection_id", "metric"]
            isOneToOne: false
            referencedRelation: "apple_health_streams"
            referencedColumns: ["user_id", "connection_id", "metric"]
          },
        ]
      }
      apple_health_streams: {
        Row: {
          checkpoint: string | null
          connection_id: string
          data_revision: number
          is_partial: boolean
          last_acknowledged_at: string | null
          metric: string
          sequence: number
          user_id: string
        }
        Insert: {
          checkpoint?: string | null
          connection_id: string
          data_revision?: number
          is_partial?: boolean
          last_acknowledged_at?: string | null
          metric: string
          sequence?: number
          user_id: string
        }
        Update: {
          checkpoint?: string | null
          connection_id?: string
          data_revision?: number
          is_partial?: boolean
          last_acknowledged_at?: string | null
          metric?: string
          sequence?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "apple_health_streams_user_id_connection_id_fkey"
            columns: ["user_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "apple_health_connections"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      authorized_emails: {
        Row: {
          active: boolean
          created_at: string
          email: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          email: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      exercise_catalog: {
        Row: {
          connection_id: string
          id: string
          label: string
          load_semantics: string
          mapping_version: string
          metadata_checked_at: string | null
          provider_template_id: string
          provider_type: string | null
          user_id: string
        }
        Insert: {
          connection_id: string
          id?: string
          label: string
          load_semantics?: string
          mapping_version: string
          metadata_checked_at?: string | null
          provider_template_id: string
          provider_type?: string | null
          user_id: string
        }
        Update: {
          connection_id?: string
          id?: string
          label?: string
          load_semantics?: string
          mapping_version?: string
          metadata_checked_at?: string | null
          provider_template_id?: string
          provider_type?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercise_catalog_user_id_connection_id_fkey"
            columns: ["user_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "provider_connections"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          preferred_unit_system: string
          timezone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          preferred_unit_system?: string
          timezone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          preferred_unit_system?: string
          timezone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      provider_connections: {
        Row: {
          backfill_complete: boolean
          backfill_next_page: number
          backfill_scan_complete: boolean
          backfill_start_at: string
          connected_at: string
          connection_status: string
          generation: number
          granted_scopes: string[]
          id: string
          is_partial: boolean
          last_attempt_at: string | null
          last_error_code: string | null
          last_successful_reconciliation_at: string | null
          last_successful_sync_at: string | null
          provider: string
          provider_subject_id: string | null
          user_id: string
        }
        Insert: {
          backfill_complete?: boolean
          backfill_next_page?: number
          backfill_scan_complete?: boolean
          backfill_start_at: string
          connected_at?: string
          connection_status?: string
          generation?: number
          granted_scopes?: string[]
          id?: string
          is_partial?: boolean
          last_attempt_at?: string | null
          last_error_code?: string | null
          last_successful_reconciliation_at?: string | null
          last_successful_sync_at?: string | null
          provider: string
          provider_subject_id?: string | null
          user_id: string
        }
        Update: {
          backfill_complete?: boolean
          backfill_next_page?: number
          backfill_scan_complete?: boolean
          backfill_start_at?: string
          connected_at?: string
          connection_status?: string
          generation?: number
          granted_scopes?: string[]
          id?: string
          is_partial?: boolean
          last_attempt_at?: string | null
          last_error_code?: string | null
          last_successful_reconciliation_at?: string | null
          last_successful_sync_at?: string | null
          provider?: string
          provider_subject_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      workout_exercises: {
        Row: {
          catalog_id: string
          connection_id: string
          id: string
          name: string
          notes: string | null
          source_position: number
          user_id: string
          workout_id: string
        }
        Insert: {
          catalog_id: string
          connection_id: string
          id?: string
          name: string
          notes?: string | null
          source_position: number
          user_id: string
          workout_id: string
        }
        Update: {
          catalog_id?: string
          connection_id?: string
          id?: string
          name?: string
          notes?: string | null
          source_position?: number
          user_id?: string
          workout_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workout_exercises_user_id_connection_id_catalog_id_fkey"
            columns: ["user_id", "connection_id", "catalog_id"]
            isOneToOne: false
            referencedRelation: "exercise_catalog"
            referencedColumns: ["user_id", "connection_id", "id"]
          },
          {
            foreignKeyName: "workout_exercises_user_id_connection_id_workout_id_fkey"
            columns: ["user_id", "connection_id", "workout_id"]
            isOneToOne: false
            referencedRelation: "workouts"
            referencedColumns: ["user_id", "connection_id", "id"]
          },
        ]
      }
      workout_sets: {
        Row: {
          distance_meters: number | null
          duration_seconds: number | null
          exercise_id: string
          external_load_kg: number | null
          id: string
          load_semantics: string
          mapping_version: string
          recorded_effort: number | null
          repetitions: number | null
          source_load_kg: number | null
          source_position: number
          source_type: string
          user_id: string
        }
        Insert: {
          distance_meters?: number | null
          duration_seconds?: number | null
          exercise_id: string
          external_load_kg?: number | null
          id?: string
          load_semantics: string
          mapping_version: string
          recorded_effort?: number | null
          repetitions?: number | null
          source_load_kg?: number | null
          source_position: number
          source_type: string
          user_id: string
        }
        Update: {
          distance_meters?: number | null
          duration_seconds?: number | null
          exercise_id?: string
          external_load_kg?: number | null
          id?: string
          load_semantics?: string
          mapping_version?: string
          recorded_effort?: number | null
          repetitions?: number | null
          source_load_kg?: number | null
          source_position?: number
          source_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workout_sets_user_id_exercise_id_fkey"
            columns: ["user_id", "exercise_id"]
            isOneToOne: false
            referencedRelation: "workout_exercises"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      workouts: {
        Row: {
          connection_id: string
          duration_seconds: number | null
          ended_at: string | null
          id: string
          imported_at: string
          mapping_version: string
          name: string
          notes: string | null
          provider_workout_id: string
          source_hash: string | null
          source_offset_minutes: number | null
          source_timezone: string | null
          source_updated_at: string | null
          started_at: string
          user_id: string
        }
        Insert: {
          connection_id: string
          duration_seconds?: number | null
          ended_at?: string | null
          id?: string
          imported_at?: string
          mapping_version: string
          name: string
          notes?: string | null
          provider_workout_id: string
          source_hash?: string | null
          source_offset_minutes?: number | null
          source_timezone?: string | null
          source_updated_at?: string | null
          started_at: string
          user_id: string
        }
        Update: {
          connection_id?: string
          duration_seconds?: number | null
          ended_at?: string | null
          id?: string
          imported_at?: string
          mapping_version?: string
          name?: string
          notes?: string | null
          provider_workout_id?: string
          source_hash?: string | null
          source_offset_minutes?: number | null
          source_timezone?: string | null
          source_updated_at?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workouts_user_id_connection_id_fkey"
            columns: ["user_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "provider_connections"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_profile: {
        Args: never
        Returns: {
          created_at: string
          display_name: string | null
          preferred_unit_system: string
          timezone: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      apple_health_commit: {
        Args: { p_batch: Json; p_digest: string; p_user: string }
        Returns: Json
      }
      apple_health_disconnect: { Args: { p_user: string }; Returns: boolean }
      apple_health_pair: {
        Args: { p_device: string; p_digest: string; p_user: string }
        Returns: Json
      }
      hevy_apply_template_lookups: {
        Args: {
          p_connection: string
          p_generation: number
          p_lease: string
          p_lookups: Json
          p_user: string
        }
        Returns: boolean
      }
      hevy_begin_oauth: {
        Args: { p_digest: string; p_user: string }
        Returns: {
          connection_id: string
          generation: number
        }[]
      }
      hevy_claim_sync: { Args: { p_user: string }; Returns: Json }
      hevy_commit_page: {
        Args: {
          p_complete: boolean
          p_connection: string
          p_generation: number
          p_lease: string
          p_page: number
          p_user: string
          p_workouts: Json
        }
        Returns: boolean
      }
      hevy_consume_oauth: {
        Args: { p_digest: string }
        Returns: {
          connection_id: string
          generation: number
          user_id: string
        }[]
      }
      hevy_fail_oauth: {
        Args: { p_connection: string; p_generation: number; p_user: string }
        Returns: undefined
      }
      hevy_fail_sync: {
        Args: {
          p_code: string
          p_connection: string
          p_generation: number
          p_lease: string
          p_purge: boolean
          p_reconnect: boolean
          p_retry: number
          p_user: string
        }
        Returns: undefined
      }
      hevy_finish_oauth:
        | {
            Args: {
              p_ciphertext: string
              p_connection: string
              p_expires: string
              p_generation: number
              p_subject: string
              p_user: string
            }
            Returns: boolean
          }
        | {
            Args: {
              p_ciphertext: string
              p_connection: string
              p_expires: string
              p_generation: number
              p_scopes: string[]
              p_subject: string
              p_user: string
            }
            Returns: boolean
          }
      hevy_invalidate_connection: {
        Args: { p_connection: string; p_user: string }
        Returns: boolean
      }
      hevy_mark_refresh: {
        Args: {
          p_connection: string
          p_generation: number
          p_lease: string
          p_user: string
        }
        Returns: boolean
      }
      hevy_pending_templates: {
        Args: {
          p_connection: string
          p_generation: number
          p_lease: string
          p_user: string
        }
        Returns: Json
      }
      hevy_save_refresh: {
        Args: {
          p_ciphertext: string
          p_connection: string
          p_expires: string
          p_generation: number
          p_lease: string
          p_user: string
        }
        Returns: boolean
      }
      is_invited: { Args: never; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const

