// GENERATED FILE - do not edit by hand.
// Regenerate with `npm run db:types` after changing a migration.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "access_log": {
                  Row: {
                    "action": string,"client_id": string,"created_at": string,"id": number,"org_id": string,"user_id": string,"visit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"client_id": string,"created_at"?: string,"id"?: never,"org_id": string,"user_id": string,"visit_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"client_id"?: string,"created_at"?: string,"id"?: never,"org_id"?: string,"user_id"?: string,"visit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "access_log_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string,"id": string,"org_id": string,"team_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by": string,"id"?: string,"org_id": string,"team_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"org_id"?: string,"team_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_org_id_created_by_fkey"
      columns: ["org_id","created_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "announcements_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_org_id_team_id_fkey"
      columns: ["org_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"care_plans": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string,"goals": string,"id": string,"org_id": string,"review_date": string | null,"sections": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by": string,"goals": string,"id"?: string,"org_id": string,"review_date"?: string | null,"sections": NonNullable<Json>,"version": number
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string,"goals"?: string,"id"?: string,"org_id"?: string,"review_date"?: string | null,"sections"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "care_plans_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "care_plans_org_id_created_by_fkey"
      columns: ["org_id","created_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    }
                  ]
                },"client_attachments": {
                  Row: {
                    "archived_at": string | null,"archived_by": string | null,"client_id": string,"created_at": string,"file_name": string,"id": string,"mime_type": string,"org_id": string,"size_bytes": number,"title": string,"uploaded_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"client_id": string,"created_at"?: string,"file_name": string,"id": string,"mime_type": string,"org_id": string,"size_bytes": number,"title": string,"uploaded_by": string
                  }
                  Update: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"client_id"?: string,"created_at"?: string,"file_name"?: string,"id"?: string,"mime_type"?: string,"org_id"?: string,"size_bytes"?: number,"title"?: string,"uploaded_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_attachments_org_id_archived_by_fkey"
      columns: ["org_id","archived_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "client_attachments_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "client_attachments_org_id_uploaded_by_fkey"
      columns: ["org_id","uploaded_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    }
                  ]
                },"client_details": {
                  Row: {
                    "access_instructions": string | null,"client_id": string,"important_notes": string | null,"org_id": string,"phone": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_instructions"?: string | null,"client_id": string,"important_notes"?: string | null,"org_id": string,"phone"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "access_instructions"?: string | null,"client_id"?: string,"important_notes"?: string | null,"org_id"?: string,"phone"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_details_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"client_notes": {
                  Row: {
                    "archived_at": string | null,"archived_by": string | null,"author_id": string,"body": string,"client_id": string,"created_at": string,"id": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"author_id": string,"body": string,"client_id": string,"created_at"?: string,"id"?: string,"org_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"author_id"?: string,"body"?: string,"client_id"?: string,"created_at"?: string,"id"?: string,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_notes_org_id_archived_by_fkey"
      columns: ["org_id","archived_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "client_notes_org_id_author_id_fkey"
      columns: ["org_id","author_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "client_notes_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"client_visit_plans": {
                  Row: {
                    "client_id": string,"created_at": string,"default_instructions": string | null,"duration_min": number,"id": string,"is_active": boolean,"org_id": string,"required_qualification_id": string | null,"tasks": NonNullable<Json>,"valid_from": string,"valid_to": string | null,"weekdays": (number)[],"window_end": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"default_instructions"?: string | null,"duration_min": number,"id"?: string,"is_active"?: boolean,"org_id": string,"required_qualification_id"?: string | null,"tasks"?: NonNullable<Json>,"valid_from"?: string,"valid_to"?: string | null,"weekdays": (number)[],"window_end": string,"window_start": string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"default_instructions"?: string | null,"duration_min"?: number,"id"?: string,"is_active"?: boolean,"org_id"?: string,"required_qualification_id"?: string | null,"tasks"?: NonNullable<Json>,"valid_from"?: string,"valid_to"?: string | null,"weekdays"?: (number)[],"window_end"?: string,"window_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_visit_plans_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "client_visit_plans_org_id_required_qualification_id_fkey"
      columns: ["org_id","required_qualification_id"]
isOneToOne: false
      referencedRelation: "qualifications"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "city": string,"created_at": string,"full_name": string,"id": string,"is_active": boolean,"org_id": string,"postal_code": string,"street_address": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city": string,"created_at"?: string,"full_name": string,"id"?: string,"is_active"?: boolean,"org_id": string,"postal_code": string,"street_address": string,"team_id": string
                  }
                  Update: {
                    "city"?: string,"created_at"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"org_id"?: string,"postal_code"?: string,"street_address"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clients_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clients_org_id_team_id_fkey"
      columns: ["org_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"documentation": {
                  Row: {
                    "author_id": string,"body": string,"client_created_at": string | null,"client_id": string,"completed_tasks": NonNullable<Json>,"corrects_id": string | null,"created_at": string,"id": string,"org_id": string,"visit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"client_created_at"?: string | null,"client_id": string,"completed_tasks"?: NonNullable<Json>,"corrects_id"?: string | null,"created_at"?: string,"id"?: string,"org_id": string,"visit_id"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"client_created_at"?: string | null,"client_id"?: string,"completed_tasks"?: NonNullable<Json>,"corrects_id"?: string | null,"created_at"?: string,"id"?: string,"org_id"?: string,"visit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "documentation_corrects_id_fkey"
      columns: ["corrects_id"]
isOneToOne: false
      referencedRelation: "documentation"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documentation_org_id_author_id_fkey"
      columns: ["org_id","author_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "documentation_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "documentation_org_id_visit_id_fkey"
      columns: ["org_id","visit_id"]
isOneToOne: false
      referencedRelation: "visits"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"external_employees": {
                  Row: {
                    "connection_id": string,"display_name": string,"external_id": string,"id": string,"is_active": boolean,"last_seen_run_id": string | null,"link_method": string | null,"org_id": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "connection_id": string,"display_name": string,"external_id": string,"id"?: string,"is_active"?: boolean,"last_seen_run_id"?: string | null,"link_method"?: string | null,"org_id": string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "connection_id"?: string,"display_name"?: string,"external_id"?: string,"id"?: string,"is_active"?: boolean,"last_seen_run_id"?: string | null,"link_method"?: string | null,"org_id"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "external_employees_org_id_connection_id_fkey"
      columns: ["org_id","connection_id"]
isOneToOne: false
      referencedRelation: "integration_connections"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "external_employees_org_id_user_id_fkey"
      columns: ["org_id","user_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    }
                  ]
                },"external_shifts": {
                  Row: {
                    "applied_shift_id": string | null,"apply_status": string,"connection_id": string,"deleted": boolean,"deleted_reason": string | null,"ends_at": string | null,"external_employee_id": string | null,"external_id": string,"first_seen_at": string,"id": string,"last_seen_run_id": string | null,"org_id": string,"starts_at": string | null,"status": string | null,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_shift_id"?: string | null,"apply_status"?: string,"connection_id": string,"deleted"?: boolean,"deleted_reason"?: string | null,"ends_at"?: string | null,"external_employee_id"?: string | null,"external_id": string,"first_seen_at"?: string,"id"?: string,"last_seen_run_id"?: string | null,"org_id": string,"starts_at"?: string | null,"status"?: string | null,"updated_at"?: string,"version": number
                  }
                  Update: {
                    "applied_shift_id"?: string | null,"apply_status"?: string,"connection_id"?: string,"deleted"?: boolean,"deleted_reason"?: string | null,"ends_at"?: string | null,"external_employee_id"?: string | null,"external_id"?: string,"first_seen_at"?: string,"id"?: string,"last_seen_run_id"?: string | null,"org_id"?: string,"starts_at"?: string | null,"status"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "external_shifts_applied_shift_id_fkey"
      columns: ["applied_shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "external_shifts_org_id_connection_id_fkey"
      columns: ["org_id","connection_id"]
isOneToOne: false
      referencedRelation: "integration_connections"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"incidents": {
                  Row: {
                    "created_at": string,"id": string,"message": string | null,"org_id": string,"reported_by": string,"resolved_at": string | null,"resolved_by": string | null,"type": Database["public"]['Enums']["incident_type"],"visit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"message"?: string | null,"org_id": string,"reported_by": string,"resolved_at"?: string | null,"resolved_by"?: string | null,"type": Database["public"]['Enums']["incident_type"],"visit_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"message"?: string | null,"org_id"?: string,"reported_by"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"type"?: Database["public"]['Enums']["incident_type"],"visit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "incidents_org_id_reported_by_fkey"
      columns: ["org_id","reported_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "incidents_org_id_resolved_by_fkey"
      columns: ["org_id","resolved_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "incidents_org_id_visit_id_fkey"
      columns: ["org_id","visit_id"]
isOneToOne: false
      referencedRelation: "visits"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"integration_connections": {
                  Row: {
                    "connected_at": string,"connected_by": string | null,"consecutive_failures": number,"disconnected_at": string | null,"disconnected_by": string | null,"external_account_id": string,"external_account_name": string,"id": string,"last_error": string | null,"last_success_at": string | null,"org_id": string,"provider": string,"scopes": (string)[],"status": string,"token_secret_id": string | null,"webhook_secret_id": string | null,"webhook_subscription_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "connected_at"?: string,"connected_by"?: string | null,"consecutive_failures"?: number,"disconnected_at"?: string | null,"disconnected_by"?: string | null,"external_account_id": string,"external_account_name": string,"id"?: string,"last_error"?: string | null,"last_success_at"?: string | null,"org_id": string,"provider": string,"scopes"?: (string)[],"status"?: string,"token_secret_id"?: string | null,"webhook_secret_id"?: string | null,"webhook_subscription_id"?: string | null
                  }
                  Update: {
                    "connected_at"?: string,"connected_by"?: string | null,"consecutive_failures"?: number,"disconnected_at"?: string | null,"disconnected_by"?: string | null,"external_account_id"?: string,"external_account_name"?: string,"id"?: string,"last_error"?: string | null,"last_success_at"?: string | null,"org_id"?: string,"provider"?: string,"scopes"?: (string)[],"status"?: string,"token_secret_id"?: string | null,"webhook_secret_id"?: string | null,"webhook_subscription_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_connections_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_oauth_states": {
                  Row: {
                    "code_verifier": string,"created_at": string,"expires_at": string,"org_id": string,"provider": string,"redirect_uri": string,"state_hash": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_verifier": string,"created_at"?: string,"expires_at"?: string,"org_id": string,"provider": string,"redirect_uri": string,"state_hash": string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_verifier"?: string,"created_at"?: string,"expires_at"?: string,"org_id"?: string,"provider"?: string,"redirect_uri"?: string,"state_hash"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_oauth_states_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_sync_runs": {
                  Row: {
                    "attempts": number,"connection_id": string,"created": number,"cursor": string | null,"error": string | null,"finished_at": string | null,"heartbeat_at": string | null,"id": string,"kind": string,"org_id": string,"pages": number,"phase": string,"rate_limited": number,"received": number,"removed": number,"retries": number,"skipped": number,"started_at": string,"status": string,"unchanged": number,"updated": number,"window_from": string,"window_to": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"connection_id": string,"created"?: number,"cursor"?: string | null,"error"?: string | null,"finished_at"?: string | null,"heartbeat_at"?: string | null,"id"?: string,"kind": string,"org_id": string,"pages"?: number,"phase"?: string,"rate_limited"?: number,"received"?: number,"removed"?: number,"retries"?: number,"skipped"?: number,"started_at"?: string,"status"?: string,"unchanged"?: number,"updated"?: number,"window_from": string,"window_to": string
                  }
                  Update: {
                    "attempts"?: number,"connection_id"?: string,"created"?: number,"cursor"?: string | null,"error"?: string | null,"finished_at"?: string | null,"heartbeat_at"?: string | null,"id"?: string,"kind"?: string,"org_id"?: string,"pages"?: number,"phase"?: string,"rate_limited"?: number,"received"?: number,"removed"?: number,"retries"?: number,"skipped"?: number,"started_at"?: string,"status"?: string,"unchanged"?: number,"updated"?: number,"window_from"?: string,"window_to"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_sync_runs_org_id_connection_id_fkey"
      columns: ["org_id","connection_id"]
isOneToOne: false
      referencedRelation: "integration_connections"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"integration_webhook_events": {
                  Row: {
                    "connection_id": string,"duplicates": number,"event_id": string,"event_type": string,"external_id": string | null,"id": string,"org_id": string,"received_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connection_id": string,"duplicates"?: number,"event_id": string,"event_type": string,"external_id"?: string | null,"id"?: string,"org_id": string,"received_at"?: string,"status"?: string
                  }
                  Update: {
                    "connection_id"?: string,"duplicates"?: number,"event_id"?: string,"event_type"?: string,"external_id"?: string | null,"id"?: string,"org_id"?: string,"received_at"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_webhook_events_org_id_connection_id_fkey"
      columns: ["org_id","connection_id"]
isOneToOne: false
      referencedRelation: "integration_connections"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"list_publications": {
                  Row: {
                    "org_id": string,"published_at": string,"published_by": string,"team_id": string,"visit_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "org_id": string,"published_at"?: string,"published_by": string,"team_id": string,"visit_date": string
                  }
                  Update: {
                    "org_id"?: string,"published_at"?: string,"published_by"?: string,"team_id"?: string,"visit_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_publications_org_id_published_by_fkey"
      columns: ["org_id","published_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "list_publications_org_id_team_id_fkey"
      columns: ["org_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"medications": {
                  Row: {
                    "as_needed": boolean,"client_id": string,"created_at": string,"created_by": string,"dose": string,"end_reason": string | null,"ended_at": string | null,"ended_by": string | null,"id": string,"instructions": string | null,"name": string,"org_id": string,"purpose": string | null,"started_on": string,"strength": string | null,"times": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "as_needed"?: boolean,"client_id": string,"created_at"?: string,"created_by": string,"dose": string,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"instructions"?: string | null,"name": string,"org_id": string,"purpose"?: string | null,"started_on": string,"strength"?: string | null,"times"?: (string)[]
                  }
                  Update: {
                    "as_needed"?: boolean,"client_id"?: string,"created_at"?: string,"created_by"?: string,"dose"?: string,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"instructions"?: string | null,"name"?: string,"org_id"?: string,"purpose"?: string | null,"started_on"?: string,"strength"?: string | null,"times"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "medications_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "medications_org_id_created_by_fkey"
      columns: ["org_id","created_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "medications_org_id_ended_by_fkey"
      columns: ["org_id","ended_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    }
                  ]
                },"notification_log": {
                  Row: {
                    "channel": Database["public"]['Enums']["notification_channel"],"created_at": string,"error": string | null,"expo_push_token": string | null,"id": string,"kind": string,"receipt_checked_at": string | null,"ref_id": string | null,"status": Database["public"]['Enums']["notification_status"],"ticket_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["notification_channel"],"created_at"?: string,"error"?: string | null,"expo_push_token"?: string | null,"id"?: string,"kind": string,"receipt_checked_at"?: string | null,"ref_id"?: string | null,"status": Database["public"]['Enums']["notification_status"],"ticket_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["notification_channel"],"created_at"?: string,"error"?: string | null,"expo_push_token"?: string | null,"id"?: string,"kind"?: string,"receipt_checked_at"?: string | null,"ref_id"?: string | null,"status"?: Database["public"]['Enums']["notification_status"],"ticket_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"time_zone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"time_zone"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"time_zone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "created_at": string,"expo_push_token": string,"id": string,"last_seen_at": string,"platform": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expo_push_token": string,"id"?: string,"last_seen_at"?: string,"platform": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expo_push_token"?: string,"id"?: string,"last_seen_at"?: string,"platform"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"qualifications": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"org_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "qualifications_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"risk_assessments": {
                  Row: {
                    "assessed_by": string,"client_id": string,"created_at": string,"id": string,"items": NonNullable<Json>,"next_review": string | null,"org_id": string,"summary": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assessed_by": string,"client_id": string,"created_at"?: string,"id"?: string,"items": NonNullable<Json>,"next_review"?: string | null,"org_id": string,"summary"?: string | null,"version": number
                  }
                  Update: {
                    "assessed_by"?: string,"client_id"?: string,"created_at"?: string,"id"?: string,"items"?: NonNullable<Json>,"next_review"?: string | null,"org_id"?: string,"summary"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "risk_assessments_org_id_assessed_by_fkey"
      columns: ["org_id","assessed_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "risk_assessments_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"shifts": {
                  Row: {
                    "created_at": string,"ends_at": string,"id": string,"org_id": string,"shift_date": string | null,"source": string,"starts_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_at": string,"id"?: string,"org_id": string,"shift_date"?: never,"source"?: string,"starts_at": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"ends_at"?: string,"id"?: string,"org_id"?: string,"shift_date"?: never,"source"?: string,"starts_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shifts_org_id_user_id_fkey"
      columns: ["org_id","user_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    }
                  ]
                },"staff": {
                  Row: {
                    "created_at": string,"full_name": string,"is_active": boolean,"org_id": string,"role": Database["public"]['Enums']["staff_role"],"team_id": string | null,"title": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"is_active"?: boolean,"org_id": string,"role": Database["public"]['Enums']["staff_role"],"team_id"?: string | null,"title"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"is_active"?: boolean,"org_id"?: string,"role"?: Database["public"]['Enums']["staff_role"],"team_id"?: string | null,"title"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_org_id_team_id_fkey"
      columns: ["org_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["org_id","id"]
    }
                  ]
                },"staff_qualifications": {
                  Row: {
                    "created_at": string,"org_id": string,"qualification_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"org_id": string,"qualification_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"org_id"?: string,"qualification_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_qualifications_org_id_qualification_id_fkey"
      columns: ["org_id","qualification_id"]
isOneToOne: false
      referencedRelation: "qualifications"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "staff_qualifications_org_id_user_id_fkey"
      columns: ["org_id","user_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"org_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "teams_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"visits": {
                  Row: {
                    "assigned_to": string | null,"cancel_reason": string | null,"client_id": string,"created_at": string,"duration_min": number,"ended_at": string | null,"id": string,"instructions": string | null,"late_alerted_at": string | null,"org_id": string,"plan_id": string | null,"required_qualification_id": string | null,"sort_order": number,"started_at": string | null,"status": Database["public"]['Enums']["visit_status"],"tasks": NonNullable<Json>,"team_id": string,"updated_at": string,"version": number,"visit_date": string,"window_end": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"cancel_reason"?: string | null,"client_id": string,"created_at"?: string,"duration_min": number,"ended_at"?: string | null,"id"?: string,"instructions"?: string | null,"late_alerted_at"?: string | null,"org_id": string,"plan_id"?: string | null,"required_qualification_id"?: string | null,"sort_order"?: number,"started_at"?: string | null,"status"?: Database["public"]['Enums']["visit_status"],"tasks"?: NonNullable<Json>,"team_id": string,"updated_at"?: string,"version"?: number,"visit_date": string,"window_end": string,"window_start": string
                  }
                  Update: {
                    "assigned_to"?: string | null,"cancel_reason"?: string | null,"client_id"?: string,"created_at"?: string,"duration_min"?: number,"ended_at"?: string | null,"id"?: string,"instructions"?: string | null,"late_alerted_at"?: string | null,"org_id"?: string,"plan_id"?: string | null,"required_qualification_id"?: string | null,"sort_order"?: number,"started_at"?: string | null,"status"?: Database["public"]['Enums']["visit_status"],"tasks"?: NonNullable<Json>,"team_id"?: string,"updated_at"?: string,"version"?: number,"visit_date"?: string,"window_end"?: string,"window_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "visits_org_id_assigned_to_fkey"
      columns: ["org_id","assigned_to"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["org_id","user_id"]
    },{
      foreignKeyName: "visits_org_id_client_id_fkey"
      columns: ["org_id","client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "visits_org_id_plan_id_fkey"
      columns: ["org_id","plan_id"]
isOneToOne: false
      referencedRelation: "client_visit_plans"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "visits_org_id_required_qualification_id_fkey"
      columns: ["org_id","required_qualification_id"]
isOneToOne: false
      referencedRelation: "qualifications"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "visits_org_id_team_id_fkey"
      columns: ["org_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["org_id","id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_client_attachment":
{ Args: { "p_attachment_id": string,"p_client_id": string,"p_file_name": string,"p_title": string }; Returns: string
                           },
"add_client_note":
{ Args: { "p_body": string,"p_client_id": string }; Returns: string
                           },
"add_documentation":
{ Args: { "p_body": string,"p_client_created_at"?: string,"p_completed_tasks"?: Json,"p_corrects_id"?: string,"p_id": string,"p_visit_id": string }; Returns: string
                           },
"add_medication":
{ Args: { "p_as_needed"?: boolean,"p_client_id": string,"p_dose": string,"p_instructions"?: string,"p_name": string,"p_purpose"?: string,"p_started_on"?: string,"p_strength"?: string,"p_times"?: (string)[] }; Returns: string
                           },
"archive_client_attachment":
{ Args: { "p_attachment_id": string }; Returns: undefined
                           },
"archive_client_note":
{ Args: { "p_note_id": string }; Returns: undefined
                           },
"assign_visit":
{ Args: { "p_assignee": string,"p_expected_version": number,"p_target_index": number,"p_visit_id": string }; Returns: {
              "assigned_to": string | null,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"duration_min": number,
"ended_at": string | null,
"id": string,
"instructions": string | null,
"late_alerted_at": string | null,
"org_id": string,
"plan_id": string | null,
"required_qualification_id": string | null,
"sort_order": number,
"started_at": string | null,
"status": Database["public"]['Enums']["visit_status"],
"tasks": NonNullable<Json>,
"team_id": string,
"updated_at": string,
"version": number,
"visit_date": string,
"window_end": string,
"window_start": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: false
        isSetofReturn: true
      } },
"begin_roster_oauth":
{ Args: { "p_code_verifier": string,"p_redirect_uri": string,"p_state_hash": string }; Returns: undefined
                           },
"bulk_assign":
{ Args: { "p_items": Json,"p_team_id": string,"p_visit_date": string }; Returns: {
              "assigned_to": string | null,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"duration_min": number,
"ended_at": string | null,
"id": string,
"instructions": string | null,
"late_alerted_at": string | null,
"org_id": string,
"plan_id": string | null,
"required_qualification_id": string | null,
"sort_order": number,
"started_at": string | null,
"status": Database["public"]['Enums']["visit_status"],
"tasks": NonNullable<Json>,
"team_id": string,
"updated_at": string,
"version": number,
"visit_date": string,
"window_end": string,
"window_start": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: false
        isSetofReturn: true
      } },
"claim_roster_oauth_state":
{ Args: { "p_state_hash": string }; Returns: {
              "code_verifier": string,"org_id": string,"redirect_uri": string
            }[]
                           },
"create_visit":
{ Args: { "p_assignee"?: string,"p_client_id": string,"p_duration_min": number,"p_instructions"?: string,"p_required_qualification_id"?: string,"p_visit_date": string,"p_window_end": string,"p_window_start": string }; Returns: {
              "assigned_to": string | null,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"duration_min": number,
"ended_at": string | null,
"id": string,
"instructions": string | null,
"late_alerted_at": string | null,
"org_id": string,
"plan_id": string | null,
"required_qualification_id": string | null,
"sort_order": number,
"started_at": string | null,
"status": Database["public"]['Enums']["visit_status"],
"tasks": NonNullable<Json>,
"team_id": string,
"updated_at": string,
"version": number,
"visit_date": string,
"window_end": string,
"window_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: true
        isSetofReturn: false
      } },
"end_medication":
{ Args: { "p_medication_id": string,"p_reason": string }; Returns: undefined
                           },
"generate_visits":
{ Args: { "p_from": string,"p_team_id"?: string,"p_to": string }; Returns: number
                           },
"get_client":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_attachments":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_calendar":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_care_plan":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_documentation":
{ Args: { "p_client_id": string,"p_from": string,"p_to": string }; Returns: Json
                           },
"get_client_for_visit":
{ Args: { "p_visit_id": string }; Returns: Json
                           },
"get_client_incidents":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_journal":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_medications":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_notes":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_client_risks":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"get_my_day":
{ Args: { "p_date": string }; Returns: Json
                           },
"get_my_visit":
{ Args: { "p_visit_id": string }; Returns: Json
                           },
"get_team_visits":
{ Args: Record<PropertyKey, never>; Returns: {
              "assignee_id": string,"assignee_name": string,"client_name": string,"duration_min": number,"sort_order": number,"status": Database["public"]['Enums']["visit_status"],"visit_id": string,"window_end": string,"window_start": string
            }[]
                           },
"link_roster_employee":
{ Args: { "p_external_employee_id": string,"p_user_id": string }; Returns: undefined
                           },
"mark_late_visits":
{ Args: Record<PropertyKey, never>; Returns: {
              "org_id": string,"team_id": string,"visit_id": string,"window_end": string
            }[]
                           },
"open_client_attachment":
{ Args: { "p_attachment_id": string }; Returns: Json
                           },
"publish_list":
{ Args: { "p_team_id": string,"p_visit_date": string }; Returns: Json
                           },
"register_push_token":
{ Args: { "p_platform": string,"p_token": string }; Returns: undefined
                           },
"report_incident":
{ Args: { "p_message"?: string,"p_type": Database["public"]['Enums']["incident_type"],"p_visit_id": string }; Returns: string
                           },
"request_roster_sync":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"roster_apply_page":
{ Args: { "p_next_cursor": string,"p_run_id": string,"p_shifts": Json }; Returns: {
              "attempts": number,
"connection_id": string,
"created": number,
"cursor": string | null,
"error": string | null,
"finished_at": string | null,
"heartbeat_at": string | null,
"id": string,
"kind": string,
"org_id": string,
"pages": number,
"phase": string,
"rate_limited": number,
"received": number,
"removed": number,
"retries": number,
"skipped": number,
"started_at": string,
"status": string,
"unchanged": number,
"updated": number,
"window_from": string,
"window_to": string
            }
                          SetofOptions: {
        from: "*"
        to: "integration_sync_runs"
        isOneToOne: true
        isSetofReturn: false
      } },
"roster_apply_webhook_event":
{ Args: { "p_connection_id": string,"p_event_id": string,"p_event_type": string,"p_shift": Json }; Returns: string
                           },
"roster_claim_run":
{ Args: { "p_connection_id": string,"p_kind": string }; Returns: {
              "attempts": number,
"connection_id": string,
"created": number,
"cursor": string | null,
"error": string | null,
"finished_at": string | null,
"heartbeat_at": string | null,
"id": string,
"kind": string,
"org_id": string,
"pages": number,
"phase": string,
"rate_limited": number,
"received": number,
"removed": number,
"retries": number,
"skipped": number,
"started_at": string,
"status": string,
"unchanged": number,
"updated": number,
"window_from": string,
"window_to": string
            }
                          SetofOptions: {
        from: "*"
        to: "integration_sync_runs"
        isOneToOne: true
        isSetofReturn: false
      } },
"roster_disconnect":
{ Args: { "p_connection_id": string,"p_user_id": string }; Returns: undefined
                           },
"roster_due_connections":
{ Args: { "p_now"?: string }; Returns: {
              "connection_id": string,"reason": string
            }[]
                           },
"roster_fail_run":
{ Args: { "p_error": string,"p_rate_limited": number,"p_retries": number,"p_run_id": string }; Returns: Json
                           },
"roster_finish_run":
{ Args: { "p_rate_limited": number,"p_retries": number,"p_run_id": string }; Returns: {
              "attempts": number,
"connection_id": string,
"created": number,
"cursor": string | null,
"error": string | null,
"finished_at": string | null,
"heartbeat_at": string | null,
"id": string,
"kind": string,
"org_id": string,
"pages": number,
"phase": string,
"rate_limited": number,
"received": number,
"removed": number,
"retries": number,
"skipped": number,
"started_at": string,
"status": string,
"unchanged": number,
"updated": number,
"window_from": string,
"window_to": string
            }
                          SetofOptions: {
        from: "*"
        to: "integration_sync_runs"
        isOneToOne: true
        isSetofReturn: false
      } },
"roster_get_credentials":
{ Args: { "p_connection_id": string }; Returns: Json
                           },
"roster_mark_reauth_required":
{ Args: { "p_connection_id": string,"p_error": string }; Returns: undefined
                           },
"roster_pause_run":
{ Args: { "p_rate_limited": number,"p_retries": number,"p_run_id": string }; Returns: undefined
                           },
"roster_save_connection":
{ Args: { "p_account_id": string,"p_account_name": string,"p_org_id": string,"p_scopes": (string)[],"p_tokens": Json,"p_user_id": string,"p_webhook_secret": string,"p_webhook_subscription_id": string }; Returns: string
                           },
"roster_save_employees":
{ Args: { "p_employees": Json,"p_next_cursor": string,"p_run_id": string }; Returns: {
              "attempts": number,
"connection_id": string,
"created": number,
"cursor": string | null,
"error": string | null,
"finished_at": string | null,
"heartbeat_at": string | null,
"id": string,
"kind": string,
"org_id": string,
"pages": number,
"phase": string,
"rate_limited": number,
"received": number,
"removed": number,
"retries": number,
"skipped": number,
"started_at": string,
"status": string,
"unchanged": number,
"updated": number,
"window_from": string,
"window_to": string
            }
                          SetofOptions: {
        from: "*"
        to: "integration_sync_runs"
        isOneToOne: true
        isSetofReturn: false
      } },
"roster_store_tokens":
{ Args: { "p_connection_id": string,"p_tokens": Json }; Returns: undefined
                           },
"roster_webhook_secret":
{ Args: { "p_account_id": string }; Returns: {
              "connection_id": string,"secret": string
            }[]
                           },
"save_care_plan":
{ Args: { "p_client_id": string,"p_goals": string,"p_review_date"?: string,"p_sections": Json }; Returns: Json
                           },
"save_risk_assessment":
{ Args: { "p_client_id": string,"p_items": Json,"p_next_review"?: string,"p_summary"?: string }; Returns: Json
                           },
"transition_visit":
{ Args: { "p_expected_version": number,"p_reason"?: string,"p_to_status": Database["public"]['Enums']["visit_status"],"p_visit_id": string }; Returns: {
              "assigned_to": string | null,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"duration_min": number,
"ended_at": string | null,
"id": string,
"instructions": string | null,
"late_alerted_at": string | null,
"org_id": string,
"plan_id": string | null,
"required_qualification_id": string | null,
"sort_order": number,
"started_at": string | null,
"status": Database["public"]['Enums']["visit_status"],
"tasks": NonNullable<Json>,
"team_id": string,
"updated_at": string,
"version": number,
"visit_date": string,
"window_end": string,
"window_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: true
        isSetofReturn: false
      } },
"unregister_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"update_visit_details":
{ Args: { "p_duration_min": number,"p_expected_version": number,"p_required_qualification_id"?: string,"p_visit_id": string,"p_window_end": string,"p_window_start": string }; Returns: {
              "assigned_to": string | null,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"duration_min": number,
"ended_at": string | null,
"id": string,
"instructions": string | null,
"late_alerted_at": string | null,
"org_id": string,
"plan_id": string | null,
"required_qualification_id": string | null,
"sort_order": number,
"started_at": string | null,
"status": Database["public"]['Enums']["visit_status"],
"tasks": NonNullable<Json>,
"team_id": string,
"updated_at": string,
"version": number,
"visit_date": string,
"window_end": string,
"window_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_visit_instructions":
{ Args: { "p_apply_to_future": boolean,"p_expected_version": number,"p_instructions": string,"p_tasks": Json,"p_visit_id": string }; Returns: {
              "assigned_to": string | null,
"cancel_reason": string | null,
"client_id": string,
"created_at": string,
"duration_min": number,
"ended_at": string | null,
"id": string,
"instructions": string | null,
"late_alerted_at": string | null,
"org_id": string,
"plan_id": string | null,
"required_qualification_id": string | null,
"sort_order": number,
"started_at": string | null,
"status": Database["public"]['Enums']["visit_status"],
"tasks": NonNullable<Json>,
"team_id": string,
"updated_at": string,
"version": number,
"visit_date": string,
"window_end": string,
"window_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: true
        isSetofReturn: false
      } },
"upsert_client_details":
{ Args: { "p_access_instructions": string,"p_client_id": string,"p_important_notes": string,"p_phone": string }; Returns: undefined
                           }
          }
          Enums: {
            "incident_type": "no_answer"|"need_help"|"other","notification_channel": "expo"|"onesignal","notification_status": "sent"|"delivered"|"error"|"skipped","staff_role": "supervisor"|"employee","visit_status": "planned"|"in_progress"|"done"|"cancelled"|"missed"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "incident_type": ["no_answer", "need_help", "other"],"notification_channel": ["expo", "onesignal"],"notification_status": ["sent", "delivered", "error", "skipped"],"staff_role": ["supervisor", "employee"],"visit_status": ["planned", "in_progress", "done", "cancelled", "missed"]
          }
        }
} as const
