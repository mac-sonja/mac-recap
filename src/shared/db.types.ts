
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "asset": {
                  Row: {
                    "case_id": string,"content_type": string,"created_at": string,"created_by": string,"deleted_at": string | null,"id": string,"is_favourite": boolean,"kind": string,"original_file_name": string,"s3_key": string,"size_bytes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "case_id": string,"content_type": string,"created_at"?: string,"created_by": string,"deleted_at"?: string | null,"id"?: string,"is_favourite"?: boolean,"kind": string,"original_file_name": string,"s3_key": string,"size_bytes": number
                  }
                  Update: {
                    "case_id"?: string,"content_type"?: string,"created_at"?: string,"created_by"?: string,"deleted_at"?: string | null,"id"?: string,"is_favourite"?: boolean,"kind"?: string,"original_file_name"?: string,"s3_key"?: string,"size_bytes"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "asset_case_id_fkey"
      columns: ["case_id"]
isOneToOne: false
      referencedRelation: "case_study"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "asset_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"case_event": {
                  Row: {
                    "actor_id": string,"at": string,"case_id": string,"data": NonNullable<Json>,"id": string,"revision_id": string | null,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"at"?: string,"case_id": string,"data"?: NonNullable<Json>,"id"?: string,"revision_id"?: string | null,"type": string
                  }
                  Update: {
                    "actor_id"?: string,"at"?: string,"case_id"?: string,"data"?: NonNullable<Json>,"id"?: string,"revision_id"?: string | null,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "case_event_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "case_event_case_id_fkey"
      columns: ["case_id"]
isOneToOne: false
      referencedRelation: "case_study"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "case_event_revision_id_fkey"
      columns: ["revision_id"]
isOneToOne: false
      referencedRelation: "revision"
      referencedColumns: ["id"]
    }
                  ]
                },"case_number_counter": {
                  Row: {
                    "client_id": string,"last_number": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"last_number": number,"year": number
                  }
                  Update: {
                    "client_id"?: string,"last_number"?: number,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "case_number_counter_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "client"
      referencedColumns: ["id"]
    }
                  ]
                },"case_study": {
                  Row: {
                    "approved_revision_id": string | null,"business_lines": (string)[],"client_id": string,"code": string,"created_at": string,"created_by": string,"deleted_at": string | null,"head_revision_id": string | null,"head_version": number,"id": string,"locale": string,"name": string,"number": number,"project_order_ref": string | null,"status": string,"updated_at": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_revision_id"?: string | null,"business_lines"?: (string)[],"client_id": string,"code": string,"created_at"?: string,"created_by": string,"deleted_at"?: string | null,"head_revision_id"?: string | null,"head_version"?: number,"id"?: string,"locale"?: string,"name": string,"number": number,"project_order_ref"?: string | null,"status"?: string,"updated_at"?: string,"year": number
                  }
                  Update: {
                    "approved_revision_id"?: string | null,"business_lines"?: (string)[],"client_id"?: string,"code"?: string,"created_at"?: string,"created_by"?: string,"deleted_at"?: string | null,"head_revision_id"?: string | null,"head_version"?: number,"id"?: string,"locale"?: string,"name"?: string,"number"?: number,"project_order_ref"?: string | null,"status"?: string,"updated_at"?: string,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "case_study_approved_revision_id_fkey"
      columns: ["approved_revision_id"]
isOneToOne: false
      referencedRelation: "revision"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "case_study_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "client"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "case_study_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "case_study_head_revision_id_fkey"
      columns: ["head_revision_id"]
isOneToOne: false
      referencedRelation: "revision"
      referencedColumns: ["id"]
    }
                  ]
                },"client": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string,"deleted_at": string | null,"deleted_by": string | null,"description": string | null,"id": string,"industry": string | null,"logo_id": string | null,"name": string,"name_key": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"created_by": string,"deleted_at"?: string | null,"deleted_by"?: string | null,"description"?: string | null,"id"?: string,"industry"?: string | null,"logo_id"?: string | null,"name": string,"name_key": string,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"description"?: string | null,"id"?: string,"industry"?: string | null,"logo_id"?: string | null,"name"?: string,"name_key"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_deleted_by_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_industry_fkey"
      columns: ["industry"]
isOneToOne: false
      referencedRelation: "client_sector"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "client_logo_id_fkey"
      columns: ["logo_id"]
isOneToOne: false
      referencedRelation: "client_logo"
      referencedColumns: ["id"]
    }
                  ]
                },"client_asset": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string,"deleted_at": string | null,"file_name": string,"height": number | null,"id": string,"mime_type": string,"path": string,"position": number,"size_bytes": number,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by": string,"deleted_at"?: string | null,"file_name": string,"height"?: number | null,"id"?: string,"mime_type": string,"path": string,"position": number,"size_bytes": number,"width"?: number | null
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string,"deleted_at"?: string | null,"file_name"?: string,"height"?: number | null,"id"?: string,"mime_type"?: string,"path"?: string,"position"?: number,"size_bytes"?: number,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_asset_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "client"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_asset_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"client_brief": {
                  Row: {
                    "client_id": string,"context": string,"results": NonNullable<Json>,"solution": string,"testimonial_author": string,"testimonial_quote": string,"updated_at": string,"updated_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"context"?: string,"results"?: NonNullable<Json>,"solution"?: string,"testimonial_author"?: string,"testimonial_quote"?: string,"updated_at"?: string,"updated_by": string
                  }
                  Update: {
                    "client_id"?: string,"context"?: string,"results"?: NonNullable<Json>,"solution"?: string,"testimonial_author"?: string,"testimonial_quote"?: string,"updated_at"?: string,"updated_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_brief_client_id_fkey"
      columns: ["client_id"]
isOneToOne: true
      referencedRelation: "client"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_brief_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"client_case_order": {
                  Row: {
                    "case_ids": (string)[],"client_id": string,"updated_at": string,"updated_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "case_ids": (string)[],"client_id": string,"updated_at"?: string,"updated_by": string
                  }
                  Update: {
                    "case_ids"?: (string)[],"client_id"?: string,"updated_at"?: string,"updated_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_case_order_client_id_fkey"
      columns: ["client_id"]
isOneToOne: true
      referencedRelation: "client"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_case_order_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"client_event": {
                  Row: {
                    "actor_id": string,"at": string,"client_intro_id": string,"data": NonNullable<Json>,"id": string,"revision_id": string | null,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"at"?: string,"client_intro_id": string,"data"?: NonNullable<Json>,"id"?: string,"revision_id"?: string | null,"type": string
                  }
                  Update: {
                    "actor_id"?: string,"at"?: string,"client_intro_id"?: string,"data"?: NonNullable<Json>,"id"?: string,"revision_id"?: string | null,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_event_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_event_client_intro_id_fkey"
      columns: ["client_intro_id"]
isOneToOne: false
      referencedRelation: "client_intro"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_event_revision_id_fkey"
      columns: ["revision_id"]
isOneToOne: false
      referencedRelation: "revision"
      referencedColumns: ["id"]
    }
                  ]
                },"client_intro": {
                  Row: {
                    "approved_revision_id": string | null,"client_id": string,"created_at": string,"created_by": string,"head_revision_id": string | null,"head_version": number,"id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_revision_id"?: string | null,"client_id": string,"created_at"?: string,"created_by": string,"head_revision_id"?: string | null,"head_version"?: number,"id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "approved_revision_id"?: string | null,"client_id"?: string,"created_at"?: string,"created_by"?: string,"head_revision_id"?: string | null,"head_version"?: number,"id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_intro_approved_revision_id_fkey"
      columns: ["approved_revision_id"]
isOneToOne: false
      referencedRelation: "revision"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_intro_client_id_fkey"
      columns: ["client_id"]
isOneToOne: true
      referencedRelation: "client"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_intro_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_intro_head_revision_id_fkey"
      columns: ["head_revision_id"]
isOneToOne: false
      referencedRelation: "revision"
      referencedColumns: ["id"]
    }
                  ]
                },"client_logo": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string,"fit_crop_h": number | null,"fit_crop_w": number | null,"fit_crop_x": number | null,"fit_crop_y": number | null,"fit_optical": number | null,"fit_ratio": number | null,"fit_version": number | null,"id": string,"mime_type": string,"path": string,"size_bytes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by": string,"fit_crop_h"?: number | null,"fit_crop_w"?: number | null,"fit_crop_x"?: number | null,"fit_crop_y"?: number | null,"fit_optical"?: number | null,"fit_ratio"?: number | null,"fit_version"?: number | null,"id"?: string,"mime_type": string,"path": string,"size_bytes": number
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string,"fit_crop_h"?: number | null,"fit_crop_w"?: number | null,"fit_crop_x"?: number | null,"fit_crop_y"?: number | null,"fit_optical"?: number | null,"fit_ratio"?: number | null,"fit_version"?: number | null,"id"?: string,"mime_type"?: string,"path"?: string,"size_bytes"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_logo_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "client"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_logo_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"client_rendition": {
                  Row: {
                    "asset_id": string,"content_type": string,"created_at": string,"height": number,"path": string,"size_bytes": number,"spec_hash": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id": string,"content_type": string,"created_at"?: string,"height": number,"path": string,"size_bytes": number,"spec_hash": string,"width": number
                  }
                  Update: {
                    "asset_id"?: string,"content_type"?: string,"created_at"?: string,"height"?: number,"path"?: string,"size_bytes"?: number,"spec_hash"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_rendition_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "client_asset"
      referencedColumns: ["id"]
    }
                  ]
                },"client_sector": {
                  Row: {
                    "created_at": string,"created_by": string | null,"key": string,"label": string,"label_key": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"key": string,"label": string,"label_key": string,"position": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"key"?: string,"label"?: string,"label_key"?: string,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_sector_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"collection": {
                  Row: {
                    "approved_at": string | null,"created_at": string,"created_by": string,"deleted_at": string | null,"id": string,"name": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"created_at"?: string,"created_by": string,"deleted_at"?: string | null,"id"?: string,"name": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"created_at"?: string,"created_by"?: string,"deleted_at"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_event": {
                  Row: {
                    "actor_id": string,"at": string,"collection_id": string,"data": NonNullable<Json>,"id": string,"type": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"at"?: string,"collection_id": string,"data"?: NonNullable<Json>,"id"?: string,"type": string,"version": number
                  }
                  Update: {
                    "actor_id"?: string,"at"?: string,"collection_id"?: string,"data"?: NonNullable<Json>,"id"?: string,"type"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_event_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "collection_event_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collection"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_hidden_page": {
                  Row: {
                    "collection_id": string,"format": string,"page_key": string,"part_id": string,"part_kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"format": string,"page_key": string,"part_id": string,"part_kind": string
                  }
                  Update: {
                    "collection_id"?: string,"format"?: string,"page_key"?: string,"part_id"?: string,"part_kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_hidden_page_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collection"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_item": {
                  Row: {
                    "case_id": string,"collection_id": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "case_id": string,"collection_id": string,"position": number
                  }
                  Update: {
                    "case_id"?: string,"collection_id"?: string,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_item_case_id_fkey"
      columns: ["case_id"]
isOneToOne: false
      referencedRelation: "case_study"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "collection_item_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collection"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_page_order": {
                  Row: {
                    "collection_id": string,"format": string,"page_keys": (string)[],"part_id": string,"part_kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"format": string,"page_keys": (string)[],"part_id": string,"part_kind": string
                  }
                  Update: {
                    "collection_id"?: string,"format"?: string,"page_keys"?: (string)[],"part_id"?: string,"part_kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_page_order_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collection"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_post": {
                  Row: {
                    "business_lines": (string)[],"case_ids": (string)[],"collection_id": string,"doc": Json | null,"error_code": string | null,"industries": (string)[],"model": string | null,"prompt_version": string | null,"request_id": string,"requested_at": string,"status": string,"updated_at": string,"written_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "business_lines"?: (string)[],"case_ids"?: (string)[],"collection_id": string,"doc"?: Json | null,"error_code"?: string | null,"industries"?: (string)[],"model"?: string | null,"prompt_version"?: string | null,"request_id": string,"requested_at"?: string,"status": string,"updated_at"?: string,"written_at"?: string | null
                  }
                  Update: {
                    "business_lines"?: (string)[],"case_ids"?: (string)[],"collection_id"?: string,"doc"?: Json | null,"error_code"?: string | null,"industries"?: (string)[],"model"?: string | null,"prompt_version"?: string | null,"request_id"?: string,"requested_at"?: string,"status"?: string,"updated_at"?: string,"written_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_post_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: true
      referencedRelation: "collection"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_tag": {
                  Row: {
                    "collection_id": string,"key": string,"kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"key": string,"kind": string
                  }
                  Update: {
                    "collection_id"?: string,"key"?: string,"kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_tag_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collection"
      referencedColumns: ["id"]
    }
                  ]
                },"collection_text_edit": {
                  Row: {
                    "collection_id": string,"element_id": string,"format": string,"original_hash": string,"page_key": string,"part_id": string,"part_kind": string,"text": string,"updated_at": string,"updated_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"element_id": string,"format": string,"original_hash": string,"page_key": string,"part_id": string,"part_kind": string,"text": string,"updated_at"?: string,"updated_by": string
                  }
                  Update: {
                    "collection_id"?: string,"element_id"?: string,"format"?: string,"original_hash"?: string,"page_key"?: string,"part_id"?: string,"part_kind"?: string,"text"?: string,"updated_at"?: string,"updated_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_text_edit_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collection"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "collection_text_edit_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"context_form": {
                  Row: {
                    "case_id": string,"context": string,"created_at": string,"results": NonNullable<Json>,"solution": string,"testimonial_author": string,"testimonial_quote": string,"title": string,"updated_at": string,"updated_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "case_id": string,"context"?: string,"created_at"?: string,"results"?: NonNullable<Json>,"solution"?: string,"testimonial_author"?: string,"testimonial_quote"?: string,"title"?: string,"updated_at"?: string,"updated_by": string
                  }
                  Update: {
                    "case_id"?: string,"context"?: string,"created_at"?: string,"results"?: NonNullable<Json>,"solution"?: string,"testimonial_author"?: string,"testimonial_quote"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "context_form_case_id_fkey"
      columns: ["case_id"]
isOneToOne: true
      referencedRelation: "case_study"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "context_form_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"export": {
                  Row: {
                    "content_hash": string,"content_type": string,"created_at": string,"created_by": string,"format": string,"id": string,"parts": NonNullable<Json>,"path": string,"size_bytes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "content_hash": string,"content_type": string,"created_at"?: string,"created_by": string,"format": string,"id"?: string,"parts": NonNullable<Json>,"path": string,"size_bytes": number
                  }
                  Update: {
                    "content_hash"?: string,"content_type"?: string,"created_at"?: string,"created_by"?: string,"format"?: string,"id"?: string,"parts"?: NonNullable<Json>,"path"?: string,"size_bytes"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "export_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"job": {
                  Row: {
                    "attempts": number,"created_at": string,"error": Json | null,"finished_at": string | null,"id": string,"input_hash": string,"kind": string,"locked_until": string | null,"max_attempts": number,"payload": NonNullable<Json>,"status": string,"subject_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"error"?: Json | null,"finished_at"?: string | null,"id"?: string,"input_hash": string,"kind": string,"locked_until"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"status"?: string,"subject_id": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"error"?: Json | null,"finished_at"?: string | null,"id"?: string,"input_hash"?: string,"kind"?: string,"locked_until"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"status"?: string,"subject_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profile": {
                  Row: {
                    "created_at": string,"designer_requested_at": string | null,"disabled_at": string | null,"display_name": string,"email": string,"id": string,"job_title": string | null,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"designer_requested_at"?: string | null,"disabled_at"?: string | null,"display_name": string,"email": string,"id"?: string,"job_title"?: string | null,"role": string
                  }
                  Update: {
                    "created_at"?: string,"designer_requested_at"?: string | null,"disabled_at"?: string | null,"display_name"?: string,"email"?: string,"id"?: string,"job_title"?: string | null,"role"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rendition": {
                  Row: {
                    "asset_id": string,"content_type": string,"created_at": string,"height": number,"path": string,"size_bytes": number,"spec_hash": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_id": string,"content_type": string,"created_at"?: string,"height": number,"path": string,"size_bytes": number,"spec_hash": string,"width": number
                  }
                  Update: {
                    "asset_id"?: string,"content_type"?: string,"created_at"?: string,"height"?: number,"path"?: string,"size_bytes"?: number,"spec_hash"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "rendition_asset_id_fkey"
      columns: ["asset_id"]
isOneToOne: false
      referencedRelation: "asset"
      referencedColumns: ["id"]
    }
                  ]
                },"revision": {
                  Row: {
                    "case_id": string | null,"client_intro_id": string | null,"created_at": string,"created_by": string,"doc": NonNullable<Json>,"fell_back": boolean,"generated_doc": NonNullable<Json>,"id": string,"manifest": NonNullable<Json>,"model": string | null,"prompt_version": string | null,"schema_version": number,"status": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "case_id"?: string | null,"client_intro_id"?: string | null,"created_at"?: string,"created_by": string,"doc": NonNullable<Json>,"fell_back"?: boolean,"generated_doc": NonNullable<Json>,"id"?: string,"manifest"?: NonNullable<Json>,"model"?: string | null,"prompt_version"?: string | null,"schema_version": number,"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "case_id"?: string | null,"client_intro_id"?: string | null,"created_at"?: string,"created_by"?: string,"doc"?: NonNullable<Json>,"fell_back"?: boolean,"generated_doc"?: NonNullable<Json>,"id"?: string,"manifest"?: NonNullable<Json>,"model"?: string | null,"prompt_version"?: string | null,"schema_version"?: number,"status"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "revision_case_id_fkey"
      columns: ["case_id"]
isOneToOne: false
      referencedRelation: "case_study"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_client_intro_id_fkey"
      columns: ["client_intro_id"]
isOneToOne: false
      referencedRelation: "client_intro"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                },"share_link": {
                  Row: {
                    "access_mode": string,"case_id": string | null,"collection_id": string | null,"created_at": string,"created_by": string,"expires_at": string | null,"format": string,"id": string,"revoked_at": string | null,"revoked_by": string | null,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access_mode"?: string,"case_id"?: string | null,"collection_id"?: string | null,"created_at"?: string,"created_by": string,"expires_at"?: string | null,"format": string,"id"?: string,"revoked_at"?: string | null,"revoked_by"?: string | null,"token": string
                  }
                  Update: {
                    "access_mode"?: string,"case_id"?: string | null,"collection_id"?: string | null,"created_at"?: string,"created_by"?: string,"expires_at"?: string | null,"format"?: string,"id"?: string,"revoked_at"?: string | null,"revoked_by"?: string | null,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "share_link_case_id_fkey"
      columns: ["case_id"]
isOneToOne: false
      referencedRelation: "case_study"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "share_link_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collection"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "share_link_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "share_link_revoked_by_fkey"
      columns: ["revoked_by"]
isOneToOne: false
      referencedRelation: "profile"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_client_sector":
{ Args: { "p_actor_id": string,"p_label": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"key": string,
"label": string,
"label_key": string,
"position": number
            }
                          SetofOptions: {
        from: "*"
        to: "client_sector"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_client_intro":
{ Args: { "p_actor_id": string,"p_client_intro_id": string,"p_expected_head_version": number,"p_expected_revision_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_collection":
{ Args: { "p_actor_id": string,"p_collection_id": string }; Returns: string
                           },
"approve_revision":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_expected_head_version": number,"p_expected_revision_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"case_study_code":
{ Args: { "p_client_code": string,"p_number": number,"p_year": number }; Returns: string
                           },
"client_brief_results_valid":
{ Args: { "p_results": Json }; Returns: boolean
                           },
"client_code_letters":
{ Args: { "p_name": string }; Returns: string
                           },
"client_info_text":
{ Args: { "p_text": string }; Returns: string
                           },
"client_name_key":
{ Args: { "p_name": string }; Returns: string
                           },
"collection_bump":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_data": Json,"p_type": string }; Returns: number
                           },
"collection_check_items":
{ Args: { "p_case_ids": (string)[],"p_kept": (string)[] }; Returns: undefined
                           },
"collection_check_part":
{ Args: { "p_collection_id": string,"p_format": string,"p_part_id": string,"p_part_kind": string }; Returns: undefined
                           },
"collection_check_tags":
{ Args: { "p_business_lines": (string)[],"p_industries": (string)[] }; Returns: undefined
                           },
"collection_lock":
{ Args: { "p_collection_id": string,"p_expected_version": number }; Returns: undefined
                           },
"create_asset":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_content_type": string,"p_id": string,"p_kind": string,"p_original_file_name": string,"p_s3_key": string,"p_size_bytes": number }; Returns: {
              "case_id": string,
"content_type": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"id": string,
"is_favourite": boolean,
"kind": string,
"original_file_name": string,
"s3_key": string,
"size_bytes": number
            }
                          SetofOptions: {
        from: "*"
        to: "asset"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_case_study":
{ Args: { "p_actor_id": string,"p_business_lines": (string)[],"p_client_id": string,"p_locale": string,"p_name": string,"p_year": number }; Returns: {
              "approved_revision_id": string | null,
"business_lines": (string)[],
"client_id": string,
"code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"locale": string,
"name": string,
"number": number,
"project_order_ref": string | null,
"status": string,
"updated_at": string,
"year": number
            }
                          SetofOptions: {
        from: "*"
        to: "case_study"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_client":
{ Args: { "p_actor_id": string,"p_description": string,"p_industry": string,"p_name": string }; Returns: {
              "code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"deleted_by": string | null,
"description": string | null,
"id": string,
"industry": string | null,
"logo_id": string | null,
"name": string,
"name_key": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "client"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_client_intro":
{ Args: { "p_actor_id": string,"p_client_id": string }; Returns: {
              "approved_revision_id": string | null,
"client_id": string,
"created_at": string,
"created_by": string,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"status": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "client_intro"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_collection":
{ Args: { "p_actor_id": string,"p_business_lines": (string)[],"p_case_ids": (string)[],"p_industries": (string)[],"p_name": string }; Returns: Json
                           },
"create_working_revision":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_doc": Json,"p_expected_head_version": number,"p_manifest": Json,"p_meta": Json }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_working_revision_for_client_intro":
{ Args: { "p_actor_id": string,"p_client_intro_id": string,"p_doc": Json,"p_expected_head_version": number,"p_manifest": Json,"p_meta": Json }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_case_study":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_status"?: string }; Returns: {
              "approved_revision_id": string | null,
"business_lines": (string)[],
"client_id": string,
"code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"locale": string,
"name": string,
"number": number,
"project_order_ref": string | null,
"status": string,
"updated_at": string,
"year": number
            }
                          SetofOptions: {
        from: "*"
        to: "case_study"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_client":
{ Args: { "p_actor_id": string,"p_client_id": string,"p_confirm_name": string }; Returns: number
                           },
"delete_client_asset":
{ Args: { "p_asset_id": string }; Returns: boolean
                           },
"delete_client_logo":
{ Args: { "p_logo_id": string }; Returns: boolean
                           },
"delete_collection":
{ Args: { "p_actor_id": string,"p_collection_id": string }; Returns: undefined
                           },
"delete_collection_text_edit":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_element_id": string,"p_expected_version": number,"p_format": string,"p_page_key": string,"p_part_id": string,"p_part_kind": string }; Returns: number
                           },
"discard_head":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_expected_head_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"discard_intro_head":
{ Args: { "p_actor_id": string,"p_client_intro_id": string,"p_expected_head_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"duplicate_case_study":
{ Args: { "p_actor_id": string,"p_assets": Json,"p_case_id": string,"p_new_case_id": string }; Returns: string
                           },
"duplicate_collection":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_name": string }; Returns: Json
                           },
"fail_collection_post":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_error_code": string,"p_request_id": string }; Returns: undefined
                           },
"fork_head":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_expected_head_version": number }; Returns: Json
                           },
"fork_intro_head":
{ Args: { "p_actor_id": string,"p_client_intro_id": string,"p_expected_head_version": number }; Returns: Json
                           },
"get_or_create_collection_share_link":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_format": string,"p_token": string }; Returns: Json
                           },
"get_or_create_share_link":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_format": string,"p_token": string }; Returns: Json
                           },
"has_material":
{ Args: { "p_case_id": string }; Returns: boolean
                           },
"insert_client_asset":
{ Args: { "p_actor_id": string,"p_client_id": string,"p_file_name": string,"p_height": number,"p_id": string,"p_mime_type": string,"p_path": string,"p_size_bytes": number,"p_width": number }; Returns: {
              "client_id": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"file_name": string,
"height": number | null,
"id": string,
"mime_type": string,
"path": string,
"position": number,
"size_bytes": number,
"width": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "client_asset"
        isOneToOne: true
        isSetofReturn: false
      } },
"jobs_claim":
{ Args: { "p_kinds": (string)[] }; Returns: {
              "attempts": number,
"created_at": string,
"error": Json | null,
"finished_at": string | null,
"id": string,
"input_hash": string,
"kind": string,
"locked_until": string | null,
"max_attempts": number,
"payload": NonNullable<Json>,
"status": string,
"subject_id": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "job"
        isOneToOne: false
        isSetofReturn: true
      } },
"jobs_claim_image_renditions":
{ Args: Record<PropertyKey, never>; Returns: {
              "attempts": number,
"created_at": string,
"error": Json | null,
"finished_at": string | null,
"id": string,
"input_hash": string,
"kind": string,
"locked_until": string | null,
"max_attempts": number,
"payload": NonNullable<Json>,
"status": string,
"subject_id": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "job"
        isOneToOne: false
        isSetofReturn: true
      } },
"jobs_enqueue":
{ Args: { "p_input_hash": string,"p_kind": string,"p_payload": Json,"p_subject_id": string }; Returns: {
              "attempts": number,
"created_at": string,
"error": Json | null,
"finished_at": string | null,
"id": string,
"input_hash": string,
"kind": string,
"locked_until": string | null,
"max_attempts": number,
"payload": NonNullable<Json>,
"status": string,
"subject_id": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "job"
        isOneToOne: false
        isSetofReturn: true
      } },
"jobs_fail":
{ Args: { "p_attempts": number,"p_error": Json,"p_id": string,"p_retry_after": number,"p_retryable": boolean }; Returns: {
              "attempts": number,
"created_at": string,
"error": Json | null,
"finished_at": string | null,
"id": string,
"input_hash": string,
"kind": string,
"locked_until": string | null,
"max_attempts": number,
"payload": NonNullable<Json>,
"status": string,
"subject_id": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "job"
        isOneToOne: false
        isSetofReturn: true
      } },
"jobs_finish":
{ Args: { "p_attempts": number,"p_id": string }; Returns: boolean
                           },
"jobs_release":
{ Args: { "p_attempts": number,"p_id": string }; Returns: boolean
                           },
"jobs_renew":
{ Args: { "p_attempts": number,"p_id": string }; Returns: boolean
                           },
"record_collection_exported":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_export_id": string,"p_format": string }; Returns: undefined
                           },
"rename_case_study":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_name": string }; Returns: {
              "approved_revision_id": string | null,
"business_lines": (string)[],
"client_id": string,
"code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"locale": string,
"name": string,
"number": number,
"project_order_ref": string | null,
"status": string,
"updated_at": string,
"year": number
            }
                          SetofOptions: {
        from: "*"
        to: "case_study"
        isOneToOne: true
        isSetofReturn: false
      } },
"rename_collection":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_expected_version": number,"p_name": string }; Returns: number
                           },
"request_collection_post":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_expected_version": number,"p_request_id": string }; Returns: number
                           },
"restore_asset":
{ Args: { "p_asset_id": string,"p_case_id": string }; Returns: boolean
                           },
"save_case_results":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_results": Json }; Returns: Json
                           },
"save_case_testimonial":
{ Args: { "p_actor_id": string,"p_author": string,"p_case_id": string,"p_quote": string }; Returns: Json
                           },
"save_client_brief_field":
{ Args: { "p_actor_id": string,"p_client_id": string,"p_field": string,"p_text": string }; Returns: string
                           },
"save_client_results":
{ Args: { "p_actor_id": string,"p_client_id": string,"p_results": Json }; Returns: boolean
                           },
"save_client_testimonial":
{ Args: { "p_actor_id": string,"p_author": string,"p_client_id": string,"p_quote": string }; Returns: boolean
                           },
"save_collection_post":
{ Args: { "p_actor_id": string,"p_business_lines": (string)[],"p_case_ids": (string)[],"p_collection_id": string,"p_doc": Json,"p_industries": (string)[],"p_model"?: string,"p_prompt_version"?: string,"p_request_id": string }; Returns: undefined
                           },
"save_context_field":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_field": string,"p_text": string }; Returns: string
                           },
"save_intro_revision_doc":
{ Args: { "p_actor_id": string,"p_doc": Json,"p_expected_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_revision_doc":
{ Args: { "p_actor_id": string,"p_doc": Json,"p_expected_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_client_case_order":
{ Args: { "p_actor_id": string,"p_case_ids": (string)[],"p_client_id": string }; Returns: (string)[]
                           },
"set_collection_items":
{ Args: { "p_actor_id": string,"p_case_ids": (string)[],"p_collection_id": string,"p_event_data": Json,"p_event_type": string,"p_expected_version": number }; Returns: number
                           },
"set_collection_page_hidden":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_expected_version": number,"p_format": string,"p_hidden": boolean,"p_page_key": string,"p_part_id": string,"p_part_kind": string }; Returns: number
                           },
"set_collection_page_order":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_expected_version": number,"p_format": string,"p_page_keys": (string)[],"p_part_id": string,"p_part_kind": string }; Returns: number
                           },
"set_collection_tags":
{ Args: { "p_actor_id": string,"p_business_lines": (string)[],"p_collection_id": string,"p_expected_version": number,"p_industries": (string)[] }; Returns: number
                           },
"set_collection_text_edit":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_element_id": string,"p_expected_version": number,"p_format": string,"p_original_hash": string,"p_page_key": string,"p_part_id": string,"p_part_kind": string,"p_text": string }; Returns: number
                           },
"transition_case_study":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_event": string,"p_from": string,"p_to": string }; Returns: {
              "approved_revision_id": string | null,
"business_lines": (string)[],
"client_id": string,
"code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"locale": string,
"name": string,
"number": number,
"project_order_ref": string | null,
"status": string,
"updated_at": string,
"year": number
            }
                          SetofOptions: {
        from: "*"
        to: "case_study"
        isOneToOne: true
        isSetofReturn: false
      } },
"transition_client_intro":
{ Args: { "p_actor_id": string,"p_client_intro_id": string,"p_event": string,"p_from": string,"p_to": string }; Returns: {
              "approved_revision_id": string | null,
"client_id": string,
"created_at": string,
"created_by": string,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"status": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "client_intro"
        isOneToOne: true
        isSetofReturn: false
      } },
"turn_off_collection_share_link":
{ Args: { "p_actor_id": string,"p_collection_id": string,"p_format": string }; Returns: string
                           },
"turn_off_share_link":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_format": string }; Returns: string
                           },
"update_approved_intro_revision":
{ Args: { "p_actor_id": string,"p_client_intro_id": string,"p_expected_head_version": number,"p_expected_revision_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_approved_revision":
{ Args: { "p_actor_id": string,"p_case_id": string,"p_expected_head_version": number,"p_expected_revision_version": number,"p_revision_id": string }; Returns: {
              "case_id": string | null,
"client_intro_id": string | null,
"created_at": string,
"created_by": string,
"doc": NonNullable<Json>,
"fell_back": boolean,
"generated_doc": NonNullable<Json>,
"id": string,
"manifest": NonNullable<Json>,
"model": string | null,
"prompt_version": string | null,
"schema_version": number,
"status": string,
"updated_at": string,
"version": number
            }
                          SetofOptions: {
        from: "*"
        to: "revision"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_case_fields":
{ Args: { "p_actor_id": string,"p_business_lines": (string)[],"p_case_id": string,"p_year": number }; Returns: {
              "approved_revision_id": string | null,
"business_lines": (string)[],
"client_id": string,
"code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"locale": string,
"name": string,
"number": number,
"project_order_ref": string | null,
"status": string,
"updated_at": string,
"year": number
            }
                          SetofOptions: {
        from: "*"
        to: "case_study"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_case_study_details":
{ Args: { "p_actor_id": string,"p_business_lines": (string)[],"p_case_id": string,"p_client_id": string,"p_locale": string,"p_name": string,"p_year": number }; Returns: {
              "approved_revision_id": string | null,
"business_lines": (string)[],
"client_id": string,
"code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"head_revision_id": string | null,
"head_version": number,
"id": string,
"locale": string,
"name": string,
"number": number,
"project_order_ref": string | null,
"status": string,
"updated_at": string,
"year": number
            }
                          SetofOptions: {
        from: "*"
        to: "case_study"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_client":
{ Args: { "p_actor_id": string,"p_client_id": string,"p_description": string,"p_industry": string,"p_logo_id": string,"p_name": string }; Returns: {
              "code": string,
"created_at": string,
"created_by": string,
"deleted_at": string | null,
"deleted_by": string | null,
"description": string | null,
"id": string,
"industry": string | null,
"logo_id": string | null,
"name": string,
"name_key": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "client"
        isOneToOne: true
        isSetofReturn: false
      } },
"upsert_client_rendition":
{ Args: { "p_asset_id": string,"p_content_type": string,"p_height": number,"p_path": string,"p_size_bytes": number,"p_spec_hash": string,"p_width": number }; Returns: {
              "asset_id": string,
"content_type": string,
"created_at": string,
"height": number,
"path": string,
"size_bytes": number,
"spec_hash": string,
"width": number
            }
                          SetofOptions: {
        from: "*"
        to: "client_rendition"
        isOneToOne: true
        isSetofReturn: false
      } },
"upsert_rendition":
{ Args: { "p_asset_id": string,"p_content_type": string,"p_height": number,"p_path": string,"p_size_bytes": number,"p_spec_hash": string,"p_width": number }; Returns: {
              "asset_id": string,
"content_type": string,
"created_at": string,
"height": number,
"path": string,
"size_bytes": number,
"spec_hash": string,
"width": number
            }
                          SetofOptions: {
        from: "*"
        to: "rendition"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            [_ in never]: never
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
