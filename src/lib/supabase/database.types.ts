export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals: {
        Row: {
          amount: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          entity_id: string
          entity_type: string
          id: string
          requested_by: string | null
          required_permission: string
          site_id: string | null
          status: Database["public"]["Enums"]["request_status"]
          summary: string | null
          title: string
        }
        Insert: {
          amount?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          entity_id: string
          entity_type: string
          id?: string
          requested_by?: string | null
          required_permission: string
          site_id?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          summary?: string | null
          title: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          requested_by?: string | null
          required_permission?: string
          site_id?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          summary?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "approvals_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "approvals_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_usage: {
        Row: {
          asked_at: string
          cache_read: number
          cache_write: number
          cost_usd: number
          id: number
          input_tokens: number
          model: string
          output_tokens: number
          profile_id: string | null
          surface: string | null
        }
        Insert: {
          asked_at?: string
          cache_read?: number
          cache_write?: number
          cost_usd?: number
          id?: number
          input_tokens?: number
          model: string
          output_tokens?: number
          profile_id?: string | null
          surface?: string | null
        }
        Update: {
          asked_at?: string
          cache_read?: number
          cache_write?: number
          cost_usd?: number
          id?: number
          input_tokens?: number
          model?: string
          output_tokens?: number
          profile_id?: string | null
          surface?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assistant_usage_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_usage_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "assistant_usage_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_days: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          break_minutes: number
          computed_at: string
          day_type: Database["public"]["Enums"]["day_type"]
          first_in: string | null
          holiday_hours: number
          hours_are_final: boolean
          id: string
          is_late: boolean
          is_manual: boolean
          last_out: string | null
          locked: boolean
          minutes_late: number
          note: string | null
          ot_hours: number
          profile_id: string
          regular_hours: number
          shift_id: string | null
          site_id: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          updated_at: string
          weekend_hours: number
          work_date: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          break_minutes?: number
          computed_at?: string
          day_type?: Database["public"]["Enums"]["day_type"]
          first_in?: string | null
          holiday_hours?: number
          hours_are_final?: boolean
          id?: string
          is_late?: boolean
          is_manual?: boolean
          last_out?: string | null
          locked?: boolean
          minutes_late?: number
          note?: string | null
          ot_hours?: number
          profile_id: string
          regular_hours?: number
          shift_id?: string | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
          weekend_hours?: number
          work_date: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          break_minutes?: number
          computed_at?: string
          day_type?: Database["public"]["Enums"]["day_type"]
          first_in?: string | null
          holiday_hours?: number
          hours_are_final?: boolean
          id?: string
          is_late?: boolean
          is_manual?: boolean
          last_out?: string | null
          locked?: boolean
          minutes_late?: number
          note?: string | null
          ot_hours?: number
          profile_id?: string
          regular_hours?: number
          shift_id?: string | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          updated_at?: string
          weekend_hours?: number
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_days_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_days_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "attendance_days_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_days_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_days_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "attendance_days_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_days_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_days_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          after: Json | null
          before: Json | null
          entity_id: string | null
          entity_type: string
          id: number
          note: string | null
          occurred_at: string
          site_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: number
          note?: string | null
          occurred_at?: string
          site_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: number
          note?: string | null
          occurred_at?: string
          site_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_days: {
        Row: {
          created_at: string
          created_by: string | null
          day: string
          day_type: Database["public"]["Enums"]["day_type"]
          id: string
          rate_multiplier: number | null
          reason: string | null
          site_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          day: string
          day_type: Database["public"]["Enums"]["day_type"]
          id?: string
          rate_multiplier?: number | null
          reason?: string | null
          site_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day?: string
          day_type?: Database["public"]["Enums"]["day_type"]
          id?: string
          rate_multiplier?: number | null
          reason?: string | null
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_days_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_days_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "calendar_days_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_days_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      change_requests: {
        Row: {
          created_row: boolean
          previous_values: Json | null
          undone_at: string | null
          undone_by: string | null
          apply_error: string | null
          assigned_to: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          entity_id: string | null
          entity_table: string
          id: string
          kind: Database["public"]["Enums"]["change_kind"]
          payload: Json
          requested_by: string
          site_id: string | null
          status: Database["public"]["Enums"]["request_status"]
          summary: string | null
          title: string
        }
        Insert: {
          created_row?: boolean
          previous_values?: Json | null
          undone_at?: string | null
          undone_by?: string | null
          apply_error?: string | null
          assigned_to?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          entity_id?: string | null
          entity_table: string
          id?: string
          kind: Database["public"]["Enums"]["change_kind"]
          payload: Json
          requested_by: string
          site_id?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          summary?: string | null
          title: string
        }
        Update: {
          created_row?: boolean
          previous_values?: Json | null
          undone_at?: string | null
          undone_by?: string | null
          apply_error?: string | null
          assigned_to?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          entity_id?: string | null
          entity_table?: string
          id?: string
          kind?: Database["public"]["Enums"]["change_kind"]
          payload?: Json
          requested_by?: string
          site_id?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          summary?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "change_requests_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "change_requests_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "change_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "change_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      department_kpis: {
        Row: {
          actual: number
          department_id: string
          id: string
          label: string
          metric: string
          month: string
          target: number
          unit: string | null
          updated_at: string
        }
        Insert: {
          actual?: number
          department_id: string
          id?: string
          label: string
          metric: string
          month: string
          target?: number
          unit?: string | null
          updated_at?: string
        }
        Update: {
          actual?: number
          department_id?: string
          id?: string
          label?: string
          metric?: string
          month?: string
          target?: number
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_kpis_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          code: string
          contract_amount: number
          created_at: string
          default_worker_type: Database["public"]["Enums"]["worker_type"]
          id: string
          is_active: boolean
          name: string
          site_id: string
          updated_at: string
        }
        Insert: {
          code: string
          contract_amount?: number
          created_at?: string
          default_worker_type?: Database["public"]["Enums"]["worker_type"]
          id?: string
          is_active?: boolean
          name: string
          site_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          contract_amount?: number
          created_at?: string
          default_worker_type?: Database["public"]["Enums"]["worker_type"]
          id?: string
          is_active?: boolean
          name?: string
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      device_commands: {
        Row: {
          attempts: number
          body: string
          body_hash: string | null
          completed_at: string | null
          created_at: string
          device_id: string
          id: number
          kind: string
          last_error: string | null
          profile_id: string | null
          result_raw: string | null
          return_code: number | null
          sent_at: string | null
          status: Database["public"]["Enums"]["device_command_status"]
          updated_at: string
        }
        Insert: {
          attempts?: number
          body: string
          body_hash?: string | null
          completed_at?: string | null
          created_at?: string
          device_id: string
          id?: number
          kind: string
          last_error?: string | null
          profile_id?: string | null
          result_raw?: string | null
          return_code?: number | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["device_command_status"]
          updated_at?: string
        }
        Update: {
          attempts?: number
          body?: string
          body_hash?: string | null
          completed_at?: string | null
          created_at?: string
          device_id?: string
          id?: number
          kind?: string
          last_error?: string | null
          profile_id?: string | null
          result_raw?: string | null
          return_code?: number | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["device_command_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_commands_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_commands_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_commands_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "device_commands_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      device_enrollments: {
        Row: {
          device_id: string
          device_user_id: string
          enrolled_at: string
          id: string
          profile_id: string
        }
        Insert: {
          device_id: string
          device_user_id: string
          enrolled_at?: string
          id?: string
          profile_id: string
        }
        Update: {
          device_id?: string
          device_user_id?: string
          enrolled_at?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_enrollments_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_enrollments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_enrollments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "device_enrollments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      device_inventory: {
        Row: {
          bio_type: number
          command_body: string
          device_id: string
          finger_index: number
          pin: string
          record_type: string
          reported_at: string
        }
        Insert: {
          bio_type?: number
          command_body: string
          device_id: string
          finger_index?: number
          pin: string
          record_type: string
          reported_at?: string
        }
        Update: {
          bio_type?: number
          command_body?: string
          device_id?: string
          finger_index?: number
          pin?: string
          record_type?: string
          reported_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_inventory_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      device_uploads: {
        Row: {
          body_excerpt: string | null
          created_at: string
          device_id: string | null
          endpoint: string
          id: number
          line_count: number | null
          serial_number: string | null
          status_code: number | null
          table_name: string | null
        }
        Insert: {
          body_excerpt?: string | null
          created_at?: string
          device_id?: string | null
          endpoint: string
          id?: number
          line_count?: number | null
          serial_number?: string | null
          status_code?: number | null
          table_name?: string | null
        }
        Update: {
          body_excerpt?: string | null
          created_at?: string
          device_id?: string | null
          endpoint?: string
          id?: number
          line_count?: number | null
          serial_number?: string | null
          status_code?: number | null
          table_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "device_uploads_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          auto_sync: boolean
          comm_key: string | null
          consecutive_failures: number
          created_at: string
          direction: Database["public"]["Enums"]["device_direction"]
          id: string
          ip_address: unknown
          is_active: boolean
          last_error: string | null
          last_seen_at: string | null
          last_sync_at: string | null
          last_sync_count: number
          mode: Database["public"]["Enums"]["device_mode"]
          model: string
          name: string
          port: number
          purpose: Database["public"]["Enums"]["device_purpose"]
          serial_number: string | null
          sync_role: string
          site_id: string
          status: Database["public"]["Enums"]["device_status"]
          sync_interval_seconds: number
          timezone: string
          updated_at: string
        }
        Insert: {
          auto_sync?: boolean
          comm_key?: string | null
          consecutive_failures?: number
          created_at?: string
          direction?: Database["public"]["Enums"]["device_direction"]
          id?: string
          ip_address?: unknown
          is_active?: boolean
          last_error?: string | null
          last_seen_at?: string | null
          last_sync_at?: string | null
          last_sync_count?: number
          mode?: Database["public"]["Enums"]["device_mode"]
          model?: string
          name: string
          port?: number
          purpose?: Database["public"]["Enums"]["device_purpose"]
          serial_number?: string | null
          sync_role?: string
          site_id: string
          status?: Database["public"]["Enums"]["device_status"]
          sync_interval_seconds?: number
          timezone?: string
          updated_at?: string
        }
        Update: {
          auto_sync?: boolean
          comm_key?: string | null
          consecutive_failures?: number
          created_at?: string
          direction?: Database["public"]["Enums"]["device_direction"]
          id?: string
          ip_address?: unknown
          is_active?: boolean
          last_error?: string | null
          last_seen_at?: string | null
          last_sync_at?: string | null
          last_sync_count?: number
          mode?: Database["public"]["Enums"]["device_mode"]
          model?: string
          name?: string
          port?: number
          purpose?: Database["public"]["Enums"]["device_purpose"]
          serial_number?: string | null
          sync_role?: string
          site_id?: string
          status?: Database["public"]["Enums"]["device_status"]
          sync_interval_seconds?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          id: string
          label: string
          month: string
          site_id: string
        }
        Insert: {
          amount?: number
          category: string
          created_at?: string
          created_by?: string | null
          id?: string
          label: string
          month: string
          site_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          month?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      gate_entries: {
        Row: {
          created_at: string
          direction: Database["public"]["Enums"]["gate_direction"]
          edited_by: string | null
          happened_at: string
          id: string
          kind: Database["public"]["Enums"]["gate_kind"]
          party: string | null
          purpose: string | null
          quantity: string | null
          recorded_by: string
          reference: string | null
          remarks: string | null
          site_id: string | null
          subject: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          direction: Database["public"]["Enums"]["gate_direction"]
          edited_by?: string | null
          happened_at?: string
          id?: string
          kind: Database["public"]["Enums"]["gate_kind"]
          party?: string | null
          purpose?: string | null
          quantity?: string | null
          recorded_by: string
          reference?: string | null
          remarks?: string | null
          site_id?: string | null
          subject: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          direction?: Database["public"]["Enums"]["gate_direction"]
          edited_by?: string | null
          happened_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["gate_kind"]
          party?: string | null
          purpose?: string | null
          quantity?: string | null
          recorded_by?: string
          reference?: string | null
          remarks?: string | null
          site_id?: string | null
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gate_entries_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gate_entries_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "gate_entries_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gate_entries_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gate_entries_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "gate_entries_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gate_entries_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      late_penalty_rules: {
        Row: {
          basis: Database["public"]["Enums"]["penalty_basis"]
          created_at: string
          from_minutes: number
          id: string
          is_active: boolean
          label: string
          penalty_percent: number
          shift_id: string | null
          site_id: string
          to_minutes: number | null
          updated_at: string
        }
        Insert: {
          basis?: Database["public"]["Enums"]["penalty_basis"]
          created_at?: string
          from_minutes: number
          id?: string
          is_active?: boolean
          label: string
          penalty_percent: number
          shift_id?: string | null
          site_id: string
          to_minutes?: number | null
          updated_at?: string
        }
        Update: {
          basis?: Database["public"]["Enums"]["penalty_basis"]
          created_at?: string
          from_minutes?: number
          id?: string
          is_active?: boolean
          label?: string
          penalty_percent?: number
          shift_id?: string | null
          site_id?: string
          to_minutes?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "late_penalty_rules_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "late_penalty_rules_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          created_at: string
          days: number
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          from_date: string
          id: string
          leave_type_id: string
          profile_id: string
          reason: string | null
          status: Database["public"]["Enums"]["request_status"]
          to_date: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          days: number
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          from_date: string
          id?: string
          leave_type_id: string
          profile_id: string
          reason?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          to_date: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          days?: number
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          from_date?: string
          id?: string
          leave_type_id?: string
          profile_id?: string
          reason?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          to_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "leave_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "leave_requests_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_types: {
        Row: {
          annual_quota: number
          code: string
          created_at: string
          id: string
          is_active: boolean
          is_paid: boolean
          name: string
          site_id: string | null
        }
        Insert: {
          annual_quota?: number
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_paid?: boolean
          name: string
          site_id?: string | null
        }
        Update: {
          annual_quota?: number
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_paid?: boolean
          name?: string
          site_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_types_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_claims: {
        Row: {
          price_pkr: number | null
          claimed_at: string
          device_id: string | null
          device_user_id: string | null
          id: string
          meal_window_id: string | null
          note: string | null
          profile_id: string
          recorded_by: string | null
          served_on: string
          site_id: string | null
          source: Database["public"]["Enums"]["punch_source"]
        }
        Insert: {
          price_pkr?: number | null
          claimed_at?: string
          device_id?: string | null
          device_user_id?: string | null
          id?: string
          meal_window_id?: string | null
          note?: string | null
          profile_id: string
          recorded_by?: string | null
          served_on: string
          site_id?: string | null
          source?: Database["public"]["Enums"]["punch_source"]
        }
        Update: {
          price_pkr?: number | null
          claimed_at?: string
          device_id?: string | null
          device_user_id?: string | null
          id?: string
          meal_window_id?: string | null
          note?: string | null
          profile_id?: string
          recorded_by?: string | null
          served_on?: string
          site_id?: string | null
          source?: Database["public"]["Enums"]["punch_source"]
        }
        Relationships: [
          {
            foreignKeyName: "meal_claims_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_meal_window_id_fkey"
            columns: ["meal_window_id"]
            isOneToOne: false
            referencedRelation: "meal_windows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "meal_claims_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "meal_claims_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_scan_log: {
        Row: {
          created_at: string
          device_id: string | null
          device_user_id: string | null
          id: number
          meal_window_id: string | null
          outcome: Database["public"]["Enums"]["meal_scan_outcome"]
          profile_id: string | null
          scanned_at: string
          served_on: string | null
          site_id: string | null
        }
        Insert: {
          created_at?: string
          device_id?: string | null
          device_user_id?: string | null
          id?: number
          meal_window_id?: string | null
          outcome: Database["public"]["Enums"]["meal_scan_outcome"]
          profile_id?: string | null
          scanned_at?: string
          served_on?: string | null
          site_id?: string | null
        }
        Update: {
          created_at?: string
          device_id?: string | null
          device_user_id?: string | null
          id?: number
          meal_window_id?: string | null
          outcome?: Database["public"]["Enums"]["meal_scan_outcome"]
          profile_id?: string | null
          scanned_at?: string
          served_on?: string | null
          site_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meal_scan_log_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_scan_log_meal_window_id_fkey"
            columns: ["meal_window_id"]
            isOneToOne: false
            referencedRelation: "meal_windows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_scan_log_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_scan_log_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "meal_scan_log_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_scan_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_windows: {
        Row: {
          code: string
          created_at: string
          ends_at: string
          id: string
          is_active: boolean
          name: string
          site_id: string
          sort_order: number
          starts_at: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          ends_at: string
          id?: string
          is_active?: boolean
          name: string
          site_id: string
          sort_order?: number
          starts_at: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          ends_at?: string
          id?: string
          is_active?: boolean
          name?: string
          site_id?: string
          sort_order?: number
          starts_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_windows_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      pay_components: {
        Row: {
          amount: number
          applies_to: Database["public"]["Enums"]["pay_class"] | null
          calc: Database["public"]["Enums"]["component_calc"]
          code: string
          created_at: string
          created_by: string | null
          effective_from: string
          id: string
          is_active: boolean
          is_statutory: boolean
          kind: Database["public"]["Enums"]["component_kind"]
          label: string
          percent: number
          site_id: string | null
          slabs: Json | null
          sort_order: number
        }
        Insert: {
          amount?: number
          applies_to?: Database["public"]["Enums"]["pay_class"] | null
          calc?: Database["public"]["Enums"]["component_calc"]
          code: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          is_active?: boolean
          is_statutory?: boolean
          kind: Database["public"]["Enums"]["component_kind"]
          label: string
          percent?: number
          site_id?: string | null
          slabs?: Json | null
          sort_order?: number
        }
        Update: {
          amount?: number
          applies_to?: Database["public"]["Enums"]["pay_class"] | null
          calc?: Database["public"]["Enums"]["component_calc"]
          code?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          is_active?: boolean
          is_statutory?: boolean
          kind?: Database["public"]["Enums"]["component_kind"]
          label?: string
          percent?: number
          site_id?: string | null
          slabs?: Json | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "pay_components_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pay_components_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "pay_components_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pay_components_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      pay_rules: {
        Row: {
          created_at: string
          created_by: string | null
          effective_from: string
          holiday_hourly_rate: number
          id: string
          late_grace_minutes: number
          night_hourly_rate: number
          ot_daily_cap_hours: number
          ot_hourly_rate: number
          ot_threshold_minutes: number
          round_to_minutes: number
          site_id: string
          standard_days_per_month: number
          standard_hours_per_day: number
          weekend_hourly_rate: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_from: string
          holiday_hourly_rate?: number
          id?: string
          late_grace_minutes?: number
          night_hourly_rate?: number
          ot_daily_cap_hours?: number
          ot_hourly_rate?: number
          ot_threshold_minutes?: number
          round_to_minutes?: number
          site_id: string
          standard_days_per_month?: number
          standard_hours_per_day?: number
          weekend_hourly_rate?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          holiday_hourly_rate?: number
          id?: string
          late_grace_minutes?: number
          night_hourly_rate?: number
          ot_daily_cap_hours?: number
          ot_hourly_rate?: number
          ot_threshold_minutes?: number
          round_to_minutes?: number
          site_id?: string
          standard_days_per_month?: number
          standard_hours_per_day?: number
          weekend_hourly_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "pay_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pay_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "pay_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pay_rules_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_contract_items: {
        Row: {
          amount: number
          computed_at: string
          department_id: string
          headcount: number
          id: string
          note: string | null
          period_id: string
        }
        Insert: {
          amount?: number
          computed_at?: string
          department_id: string
          headcount?: number
          id?: string
          note?: string | null
          period_id: string
        }
        Update: {
          amount?: number
          computed_at?: string
          department_id?: string
          headcount?: number
          id?: string
          note?: string | null
          period_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_contract_items_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_contract_items_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "payroll_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_items: {
        Row: {
          monthly_salary: number | null
          working_days: number | null
          allowances: number
          base_pay: number
          base_rate: number
          breakdown: Json
          computed_at: string
          days_absent: number
          days_leave: number
          days_present: number
          deductions: number
          flagged_days: Json
          flagged_hours: number
          gross: number
          holiday_hours: number
          holiday_pay: number
          id: string
          net: number
          note: string | null
          ot_hours: number
          ot_pay: number
          paid_amount: number | null
          paid_at: string | null
          paid_by: string | null
          paid_difference: number | null
          paid_note: string | null
          pay_class: Database["public"]["Enums"]["pay_class"]
          period_id: string
          profile_id: string
          regular_hours: number
          review_generated_at: string | null
          review_note: string | null
          status: Database["public"]["Enums"]["payroll_status"]
          tax: number
          weekend_hours: number
          weekend_pay: number
        }
        Insert: {
          monthly_salary?: number | null
          working_days?: number | null
          allowances?: number
          base_pay?: number
          base_rate?: number
          breakdown?: Json
          computed_at?: string
          days_absent?: number
          days_leave?: number
          days_present?: number
          deductions?: number
          flagged_days?: Json
          flagged_hours?: number
          gross?: number
          holiday_hours?: number
          holiday_pay?: number
          id?: string
          net?: number
          note?: string | null
          ot_hours?: number
          ot_pay?: number
          paid_amount?: number | null
          paid_at?: string | null
          paid_by?: string | null
          paid_difference?: number | null
          paid_note?: string | null
          pay_class: Database["public"]["Enums"]["pay_class"]
          period_id: string
          profile_id: string
          regular_hours?: number
          review_generated_at?: string | null
          review_note?: string | null
          status?: Database["public"]["Enums"]["payroll_status"]
          tax?: number
          weekend_hours?: number
          weekend_pay?: number
        }
        Update: {
          monthly_salary?: number | null
          working_days?: number | null
          allowances?: number
          base_pay?: number
          base_rate?: number
          breakdown?: Json
          computed_at?: string
          days_absent?: number
          days_leave?: number
          days_present?: number
          deductions?: number
          flagged_days?: Json
          flagged_hours?: number
          gross?: number
          holiday_hours?: number
          holiday_pay?: number
          id?: string
          net?: number
          note?: string | null
          ot_hours?: number
          ot_pay?: number
          paid_amount?: number | null
          paid_at?: string | null
          paid_by?: string | null
          paid_difference?: number | null
          paid_note?: string | null
          pay_class?: Database["public"]["Enums"]["pay_class"]
          period_id?: string
          profile_id?: string
          regular_hours?: number
          review_generated_at?: string | null
          review_note?: string | null
          status?: Database["public"]["Enums"]["payroll_status"]
          tax?: number
          weekend_hours?: number
          weekend_pay?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_items_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_items_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "payroll_items_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_items_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "payroll_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_items_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_items_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "payroll_items_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_periods: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          budget: number
          calculated_at: string | null
          created_at: string
          created_by: string | null
          headcount: number
          id: string
          label: string
          locked: boolean
          paid_at: string | null
          period_end: string
          period_start: string
          site_id: string
          status: Database["public"]["Enums"]["payroll_status"]
          total_deductions: number
          total_gross: number
          total_net: number
          total_tax: number
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          budget?: number
          calculated_at?: string | null
          created_at?: string
          created_by?: string | null
          headcount?: number
          id?: string
          label: string
          locked?: boolean
          paid_at?: string | null
          period_end: string
          period_start: string
          site_id: string
          status?: Database["public"]["Enums"]["payroll_status"]
          total_deductions?: number
          total_gross?: number
          total_net?: number
          total_tax?: number
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          budget?: number
          calculated_at?: string | null
          created_at?: string
          created_by?: string | null
          headcount?: number
          id?: string
          label?: string
          locked?: boolean
          paid_at?: string | null
          period_end?: string
          period_start?: string
          site_id?: string
          status?: Database["public"]["Enums"]["payroll_status"]
          total_deductions?: number
          total_gross?: number
          total_net?: number
          total_tax?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_periods_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_periods_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "payroll_periods_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_periods_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_periods_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "payroll_periods_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_periods_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      payslips: {
        Row: {
          id: string
          issued_at: string
          issued_by: string | null
          payroll_item_id: string
          period_id: string
          profile_id: string
          reference: string
          snapshot: Json
        }
        Insert: {
          id?: string
          issued_at?: string
          issued_by?: string | null
          payroll_item_id: string
          period_id: string
          profile_id: string
          reference: string
          snapshot: Json
        }
        Update: {
          id?: string
          issued_at?: string
          issued_by?: string | null
          payroll_item_id?: string
          period_id?: string
          profile_id?: string
          reference?: string
          snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "payslips_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "payslips_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_payroll_item_id_fkey"
            columns: ["payroll_item_id"]
            isOneToOne: true
            referencedRelation: "payroll_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "payroll_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "payslips_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          action: string
          description: string | null
          id: string
          key: string
          label: string
          module: string
        }
        Insert: {
          action: string
          description?: string | null
          id?: string
          key: string
          label: string
          module: string
        }
        Update: {
          action?: string
          description?: string | null
          id?: string
          key?: string
          label?: string
          module?: string
        }
        Relationships: []
      }
      person_biometrics: {
        Row: {
          bio_type: number
          created_at: string
          dialect: string
          finger_index: number
          id: string
          is_duress: boolean
          payload: string
          profile_id: string
          source_device_id: string | null
          template_size: number | null
          updated_at: string
        }
        Insert: {
          bio_type?: number
          created_at?: string
          dialect: string
          finger_index?: number
          id?: string
          is_duress?: boolean
          payload: string
          profile_id: string
          source_device_id?: string | null
          template_size?: number | null
          updated_at?: string
        }
        Update: {
          bio_type?: number
          created_at?: string
          dialect?: string
          finger_index?: number
          id?: string
          is_duress?: boolean
          payload?: string
          profile_id?: string
          source_device_id?: string | null
          template_size?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_biometrics_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_biometrics_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "person_biometrics_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_biometrics_source_device_id_fkey"
            columns: ["source_device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_pay_components: {
        Row: {
          amount: number
          code: string
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          kind: Database["public"]["Enums"]["component_kind"]
          label: string
          note: string | null
          profile_id: string
        }
        Insert: {
          amount?: number
          code: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          kind: Database["public"]["Enums"]["component_kind"]
          label: string
          note?: string | null
          profile_id: string
        }
        Update: {
          amount?: number
          code?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["component_kind"]
          label?: string
          note?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_pay_components_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_pay_components_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "profile_pay_components_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_pay_components_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_pay_components_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "profile_pay_components_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          shift_changed_at: string | null
          shift_follows_attendance: boolean
          cnic: string | null
          created_at: string
          department_id: string | null
          designation: string | null
          device_card: string | null
          device_pin: string | null
          former_device_pin: string | null
          device_privilege: number
          duty_hours: number
          email: string | null
          employee_code: string
          flexible_hours: boolean
          paid_off_days: boolean
          full_name: string
          holiday_hourly_rate: number | null
          hourly_rate: number
          id: string
          joined_on: string
          language: string
          left_on: string | null
          manager_id: string | null
          monthly_salary: number
          ot_hourly_rate: number | null
          overtime_eligible: boolean
          pay_class: Database["public"]["Enums"]["pay_class"]
          payroll_exempt: boolean
          phone: string | null
          photo_url: string | null
          pin_hash: string | null
          requires_attendance: boolean
          roles_changed_at: string
          shift_id: string | null
          site_id: string | null
          status: Database["public"]["Enums"]["employment_status"]
          sunday_policy: Database["public"]["Enums"]["sunday_policy"]
          updated_at: string
          weekend_hourly_rate: number | null
          worker_type: Database["public"]["Enums"]["worker_type"]
        }
        Insert: {
          shift_changed_at?: string | null
          shift_follows_attendance?: boolean
          cnic?: string | null
          created_at?: string
          department_id?: string | null
          designation?: string | null
          device_card?: string | null
          device_pin?: string | null
          former_device_pin?: string | null
          device_privilege?: number
          duty_hours?: number
          email?: string | null
          employee_code: string
          flexible_hours?: boolean
          paid_off_days?: boolean
          full_name: string
          holiday_hourly_rate?: number | null
          hourly_rate?: number
          id: string
          joined_on?: string
          language?: string
          left_on?: string | null
          manager_id?: string | null
          monthly_salary?: number
          ot_hourly_rate?: number | null
          overtime_eligible?: boolean
          pay_class?: Database["public"]["Enums"]["pay_class"]
          payroll_exempt?: boolean
          phone?: string | null
          photo_url?: string | null
          pin_hash?: string | null
          requires_attendance?: boolean
          roles_changed_at?: string
          shift_id?: string | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["employment_status"]
          sunday_policy?: Database["public"]["Enums"]["sunday_policy"]
          updated_at?: string
          weekend_hourly_rate?: number | null
          worker_type?: Database["public"]["Enums"]["worker_type"]
        }
        Update: {
          shift_changed_at?: string | null
          shift_follows_attendance?: boolean
          cnic?: string | null
          created_at?: string
          department_id?: string | null
          designation?: string | null
          device_card?: string | null
          device_pin?: string | null
          former_device_pin?: string | null
          device_privilege?: number
          duty_hours?: number
          email?: string | null
          employee_code?: string
          flexible_hours?: boolean
          paid_off_days?: boolean
          full_name?: string
          holiday_hourly_rate?: number | null
          hourly_rate?: number
          id?: string
          joined_on?: string
          language?: string
          left_on?: string | null
          manager_id?: string | null
          monthly_salary?: number
          ot_hourly_rate?: number | null
          overtime_eligible?: boolean
          pay_class?: Database["public"]["Enums"]["pay_class"]
          payroll_exempt?: boolean
          phone?: string | null
          photo_url?: string | null
          pin_hash?: string | null
          requires_attendance?: boolean
          roles_changed_at?: string
          shift_id?: string | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["employment_status"]
          sunday_policy?: Database["public"]["Enums"]["sunday_policy"]
          updated_at?: string
          weekend_hourly_rate?: number | null
          worker_type?: Database["public"]["Enums"]["worker_type"]
        }
        Relationships: [
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      punches: {
        Row: {
          created_at: string
          device_id: string | null
          device_user_id: string | null
          direction: Database["public"]["Enums"]["punch_direction"]
          id: number
          profile_id: string | null
          punched_at: string
          raw: Json | null
          recorded_by: string | null
          source: Database["public"]["Enums"]["punch_source"]
          verify_mode: string | null
          work_date: string
        }
        Insert: {
          created_at?: string
          device_id?: string | null
          device_user_id?: string | null
          direction?: Database["public"]["Enums"]["punch_direction"]
          id?: number
          profile_id?: string | null
          punched_at: string
          raw?: Json | null
          recorded_by?: string | null
          source?: Database["public"]["Enums"]["punch_source"]
          verify_mode?: string | null
          work_date: string
        }
        Update: {
          created_at?: string
          device_id?: string | null
          device_user_id?: string | null
          direction?: Database["public"]["Enums"]["punch_direction"]
          id?: number
          profile_id?: string | null
          punched_at?: string
          raw?: Json | null
          recorded_by?: string | null
          source?: Database["public"]["Enums"]["punch_source"]
          verify_mode?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "punches_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punches_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punches_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "punches_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punches_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punches_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "punches_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_id: string
          role_id: string
        }
        Insert: {
          permission_id: string
          role_id: string
        }
        Update: {
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_superuser: boolean
          is_system: boolean
          key: string
          name: string
          rank: number
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_superuser?: boolean
          is_system?: boolean
          key: string
          name: string
          rank?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_superuser?: boolean
          is_system?: boolean
          key?: string
          name?: string
          rank?: number
        }
        Relationships: []
      }
      shifts: {
        Row: {
          overtime_until: string | null
          break_minutes: number
          code: string
          created_at: string
          ends_at: string
          grace_minutes: number
          id: string
          is_active: boolean
          name: string
          site_id: string
          sort_order: number
          starts_at: string
          updated_at: string
        }
        Insert: {
          overtime_until?: string | null
          break_minutes?: number
          code: string
          created_at?: string
          ends_at: string
          grace_minutes?: number
          id?: string
          is_active?: boolean
          name: string
          site_id: string
          sort_order?: number
          starts_at: string
          updated_at?: string
        }
        Update: {
          overtime_until?: string | null
          break_minutes?: number
          code?: string
          created_at?: string
          ends_at?: string
          grace_minutes?: number
          id?: string
          is_active?: boolean
          name?: string
          site_id?: string
          sort_order?: number
          starts_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      sites: {
        Row: {
          address: string | null
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          timezone: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_permission_overrides: {
        Row: {
          effect: Database["public"]["Enums"]["permission_effect"]
          expires_at: string | null
          granted_at: string
          granted_by: string | null
          id: string
          permission_id: string
          reason: string | null
          site_id: string | null
          user_id: string
        }
        Insert: {
          effect: Database["public"]["Enums"]["permission_effect"]
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          id?: string
          permission_id: string
          reason?: string | null
          site_id?: string | null
          user_id: string
        }
        Update: {
          effect?: Database["public"]["Enums"]["permission_effect"]
          expires_at?: string | null
          granted_at?: string
          granted_by?: string | null
          id?: string
          permission_id?: string
          reason?: string | null
          site_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permission_overrides_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_permission_overrides_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "user_permission_overrides_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_permission_overrides_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_permission_overrides_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_permission_overrides_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_permission_overrides_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "user_permission_overrides_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          granted_at: string
          granted_by: string | null
          id: string
          role_id: string
          site_id: string | null
          user_id: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          id?: string
          role_id: string
          site_id?: string | null
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          id?: string
          role_id?: string
          site_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "user_roles_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      work_week: {
        Row: {
          is_working: boolean
          site_id: string
          weekday: number
        }
        Insert: {
          is_working?: boolean
          site_id: string
          weekday: number
        }
        Update: {
          is_working?: boolean
          site_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "work_week_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_day_overrides: {
        Row: {
          created_at: string
          created_by: string | null
          day: string
          day_type: Database["public"]["Enums"]["day_type"]
          department_id: string | null
          id: string
          profile_id: string | null
          reason: string | null
          scope: string
          scope_id: string | null
          site_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          day: string
          day_type: Database["public"]["Enums"]["day_type"]
          department_id?: string | null
          id?: string
          profile_id?: string | null
          reason?: string | null
          scope: string
          site_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day?: string
          day_type?: Database["public"]["Enums"]["day_type"]
          department_id?: string | null
          id?: string
          profile_id?: string | null
          reason?: string | null
          scope?: string
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_day_overrides_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_day_overrides_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_day_overrides_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_loans: {
        Row: {
          created_at: string
          created_by: string | null
          first_month: string
          id: string
          installment: number
          installments: number
          note: string | null
          principal: number
          profile_id: string
          status: string
          taken_on: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          first_month: string
          id?: string
          installment: number
          installments: number
          note?: string | null
          principal: number
          profile_id: string
          status?: string
          taken_on?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          first_month?: string
          id?: string
          installment?: number
          installments?: number
          note?: string | null
          principal?: number
          profile_id?: string
          status?: string
          taken_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_loans_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_recoveries: {
        Row: {
          amount: number
          created_at: string
          id: string
          loan_id: string
          month: string
          note: string | null
          period_id: string | null
          source: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          loan_id: string
          month: string
          note?: string | null
          period_id?: string | null
          source?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          loan_id?: string
          month?: string
          note?: string | null
          period_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_recoveries_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "employee_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_recoveries_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "payroll_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      salary_adjustments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          given_on: string | null
          id: string
          kind: Database["public"]["Enums"]["salary_adjustment_kind"]
          label: string | null
          month: string
          note: string | null
          profile_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          given_on?: string | null
          id?: string
          kind: Database["public"]["Enums"]["salary_adjustment_kind"]
          label?: string | null
          month: string
          note?: string | null
          profile_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          given_on?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["salary_adjustment_kind"]
          label?: string | null
          month?: string
          note?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "salary_adjustments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      employee_directory: {
        Row: {
          department_id: string | null
          designation: string | null
          employee_code: string | null
          full_name: string | null
          id: string | null
          joined_on: string | null
          manager_id: string | null
          pay_class: Database["public"]["Enums"]["pay_class"] | null
          photo_url: string | null
          requires_attendance: boolean | null
          site_id: string | null
          status: Database["public"]["Enums"]["employment_status"] | null
        }
        Insert: {
          department_id?: string | null
          designation?: string | null
          employee_code?: string | null
          full_name?: string | null
          id?: string | null
          joined_on?: string | null
          manager_id?: string | null
          pay_class?: Database["public"]["Enums"]["pay_class"] | null
          photo_url?: string | null
          requires_attendance?: boolean | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["employment_status"] | null
        }
        Update: {
          department_id?: string | null
          designation?: string | null
          employee_code?: string | null
          full_name?: string | null
          id?: string | null
          joined_on?: string | null
          manager_id?: string | null
          pay_class?: Database["public"]["Enums"]["pay_class"] | null
          photo_url?: string | null
          requires_attendance?: boolean | null
          site_id?: string | null
          status?: Database["public"]["Enums"]["employment_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      live_attendance: {
        Row: {
          day_id: string | null
          day_status: string | null
          department_id: string | null
          employee_code: string | null
          first_in: string | null
          flexible_hours: boolean | null
          full_name: string | null
          is_late: boolean | null
          last_out: string | null
          live_status: string | null
          minutes_late: number | null
          profile_id: string | null
          regular_hours: number | null
          requires_attendance: boolean | null
          shift_ends_at: string | null
          shift_id: string | null
          shift_name: string | null
          shift_starts_at: string | null
          site_id: string | null
          work_date: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      person_biometric_summary: {
        Row: {
          last_enrolled_at: string | null
          profile_id: string | null
          template_count: number | null
        }
        Relationships: [
          {
            foreignKeyName: "person_biometrics_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "employee_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_biometrics_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "live_attendance"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "person_biometrics_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      effective_day_type: {
        Args: { p_day: string; p_profile: string }
        Returns: Database["public"]["Enums"]["day_type"]
      }
      off_dates: {
        Args: { p_from: string; p_profiles: string[]; p_to: string }
        Returns: { day: string; profile_id: string }[]
      }
      refresh_day_types: {
        Args: { p_day: string; p_site: string }
        Returns: number
      }
      claim_device_commands: {
        Args: { p_device: string; p_limit?: number }
        Returns: {
          command_body: string
          command_id: number
        }[]
      }
      fan_out_removal_from_device: {
        Args: { p_except: string; p_pin: string }
        Returns: undefined
      }
      my_permissions: { Args: never; Returns: string[] }
      my_roles: {
        Args: never
        Returns: {
          is_superuser: boolean
          key: string
          name: string
          rank: number
        }[]
      }
      permissions_of: { Args: { p_user: string }; Returns: string[] }
      queue_device_command: {
        Args: {
          p_body: string
          p_device: string
          p_kind: string
          p_profile?: string
        }
        Returns: number
      }
      queue_device_commands: { Args: { p_commands: Json }; Returns: number }
      propagate_roster_edits: { Args: { p_slots: Json; p_source: string }; Returns: number }
      merge_terminal_rosters: {
        Args: never
        Returns: {
          admins_restored: number
          target_device: string
          templates_queued: number
          users_queued: number
        }[]
      }
      reconcile_rosters: {
        Args: { p_order: string[] }
        Returns: {
          admins_restored: number
          target_device: string
          templates_queued: number
          users_queued: number
        }[]
      }
      resync_device: { Args: { p_device: string }; Returns: number }
      session_bootstrap: { Args: never; Returns: Json }
    }
    Enums: {
      attendance_status:
        | "present"
        | "absent"
        | "leave"
        | "holiday"
        | "off"
        | "partial"
        | "pending"
      change_kind:
        | "attendance_correction"
        | "calendar_day"
        | "work_week"
        | "pay_change"
        | "contract_amount"
        | "calendar_override"
      component_calc: "fixed" | "percent" | "slab" | "formula"
      component_kind: "earning" | "deduction" | "tax"
      day_type:
        | "workday"
        | "off"
        | "holiday"
        | "weekend_working"
        | "special_working"
      device_command_status: "pending" | "sent" | "done" | "failed"
      device_direction: "auto" | "in" | "out"
      device_mode: "push" | "pull"
      device_purpose: "attendance" | "canteen"
      device_status: "online" | "offline" | "unknown" | "disabled"
      employment_status: "active" | "suspended" | "terminated"
      gate_direction: "in" | "out"
      gate_kind: "visitor" | "vehicle" | "material" | "staff"
      meal_scan_outcome:
        | "served"
        | "duplicate"
        | "unknown_person"
        | "outside_window"
      pay_class: "monthly" | "hourly"
      payroll_status:
        | "draft"
        | "calculating"
        | "review"
        | "approved"
        | "paid"
        | "cancelled"
      penalty_basis: "day" | "month" | "minute"
      permission_effect: "grant" | "deny"
      punch_direction: "in" | "out" | "unknown"
      punch_source: "device" | "manual" | "import" | "auto"
      request_status: "pending" | "approved" | "rejected" | "cancelled"
      salary_adjustment_kind:
        | "advance"
        | "advance_2"
        | "suit"
        | "allowance"
        | "deduction"
      sunday_policy: "off" | "optional" | "compulsory" | "adjust_in_leave"
      worker_type: "employee" | "contractor"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      attendance_status: [
        "present",
        "absent",
        "leave",
        "holiday",
        "off",
        "partial",
        "pending",
      ],
      change_kind: [
        "attendance_correction",
        "calendar_day",
        "work_week",
        "pay_change",
        "contract_amount",
        "calendar_override",
      ],
      component_calc: ["fixed", "percent", "slab", "formula"],
      component_kind: ["earning", "deduction", "tax"],
      day_type: [
        "workday",
        "off",
        "holiday",
        "weekend_working",
        "special_working",
      ],
      device_command_status: ["pending", "sent", "done", "failed"],
      device_direction: ["auto", "in", "out"],
      device_mode: ["push", "pull"],
      device_purpose: ["attendance", "canteen"],
      device_status: ["online", "offline", "unknown", "disabled"],
      employment_status: ["active", "suspended", "terminated"],
      gate_direction: ["in", "out"],
      gate_kind: ["visitor", "vehicle", "material", "staff"],
      meal_scan_outcome: [
        "served",
        "duplicate",
        "unknown_person",
        "outside_window",
      ],
      pay_class: ["monthly", "hourly"],
      payroll_status: [
        "draft",
        "calculating",
        "review",
        "approved",
        "paid",
        "cancelled",
      ],
      penalty_basis: ["day", "month", "minute"],
      permission_effect: ["grant", "deny"],
      punch_direction: ["in", "out", "unknown"],
      punch_source: ["device", "manual", "import", "auto"],
      request_status: ["pending", "approved", "rejected", "cancelled"],
      salary_adjustment_kind: ["advance", "advance_2", "suit", "allowance", "deduction"],
      sunday_policy: ["off", "optional", "compulsory", "adjust_in_leave"],
      worker_type: ["employee", "contractor"],
    },
  },
} as const

