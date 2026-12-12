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
      contas_bancarias: {
        Row: {
          banco: string
          conta: string
          conta_contabil: string
          empresa_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          banco: string
          conta?: string
          conta_contabil: string
          empresa_id: string
          id?: string
        }
        Update: {
          banco?: string
          conta?: string
          conta_contabil?: string
          empresa_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contas_bancarias_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas: {
        Row: {
          cnpj: string | null
          conta_descontos_concedidos: string
          conta_descontos_obtidos: string
          conta_juros_pagos: string
          conta_juros_recebidos: string
          created_at: string
          created_by: string | null
          id: string
          layout_planilha: NonNullable<Json>
          nome: string
        }
        ComputedFields: never
        Insert: {
          cnpj?: string | null
          conta_descontos_concedidos?: string
          conta_descontos_obtidos?: string
          conta_juros_pagos?: string
          conta_juros_recebidos?: string
          created_at?: string
          created_by?: string | null
          id?: string
          layout_planilha?: NonNullable<Json>
          nome: string
        }
        Update: {
          cnpj?: string | null
          conta_descontos_concedidos?: string
          conta_descontos_obtidos?: string
          conta_juros_pagos?: string
          conta_juros_recebidos?: string
          created_at?: string
          created_by?: string | null
          id?: string
          layout_planilha?: NonNullable<Json>
          nome?: string
        }
        Relationships: []
      }
      entidades_contabeis: {
        Row: {
          conta_contabil: string
          empresa_id: string
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          conta_contabil: string
          empresa_id: string
          id?: string
          nome: string
        }
        Update: {
          conta_contabil?: string
          empresa_id?: string
          id?: string
          nome?: string
        }
        Relationships: [
          {
            foreignKeyName: "entidades_contabeis_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      extratos: {
        Row: {
          agencia: string | null
          arquivo_nome: string | null
          avisos: NonNullable<Json>
          banco: string
          competencia: string
          conciliacao: NonNullable<Json>
          conferencia_planilha: NonNullable<Json>
          conta: string | null
          created_at: string
          created_by: string | null
          empresa_id: string
          id: string
          periodo_fim: string | null
          periodo_inicio: string | null
          saldo_final: number | null
          saldo_inicial: number | null
          titular: string | null
        }
        ComputedFields: never
        Insert: {
          agencia?: string | null
          arquivo_nome?: string | null
          avisos?: NonNullable<Json>
          banco: string
          competencia: string
          conciliacao?: NonNullable<Json>
          conferencia_planilha?: NonNullable<Json>
          conta?: string | null
          created_at?: string
          created_by?: string | null
          empresa_id: string
          id?: string
          periodo_fim?: string | null
          periodo_inicio?: string | null
          saldo_final?: number | null
          saldo_inicial?: number | null
          titular?: string | null
        }
        Update: {
          agencia?: string | null
          arquivo_nome?: string | null
          avisos?: NonNullable<Json>
          banco?: string
          competencia?: string
          conciliacao?: NonNullable<Json>
          conferencia_planilha?: NonNullable<Json>
          conta?: string | null
          created_at?: string
          created_by?: string | null
          empresa_id?: string
          id?: string
          periodo_fim?: string | null
          periodo_inicio?: string | null
          saldo_final?: number | null
          saldo_inicial?: number | null
          titular?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "extratos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos: {
        Row: {
          aplicacao_automatica: boolean
          conferido: boolean
          credito: number | null
          data: string | null
          debito: number | null
          documento: string
          duvida: string | null
          extrato_id: string
          historico: string
          id: string
          ordem: number
          pagina: number | null
          saldo: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aplicacao_automatica?: boolean
          conferido?: boolean
          credito?: number | null
          data?: string | null
          debito?: number | null
          documento?: string
          duvida?: string | null
          extrato_id: string
          historico?: string
          id?: string
          ordem: number
          pagina?: number | null
          saldo?: number | null
          updated_at?: string
        }
        Update: {
          aplicacao_automatica?: boolean
          conferido?: boolean
          credito?: number | null
          data?: string | null
          debito?: number | null
          documento?: string
          duvida?: string | null
          extrato_id?: string
          historico?: string
          id?: string
          ordem?: number
          pagina?: number | null
          saldo?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_extrato_id_fkey"
            columns: ["extrato_id"]
            isOneToOne: false
            referencedRelation: "extratos"
            referencedColumns: ["id"]
          },
        ]
      }
      regras_contabeis: {
        Row: {
          classificacao: string
          conta_contrapartida: string
          empresa_id: string
          id: string
          natureza: string
          usar_entidade: boolean
        }
        ComputedFields: never
        Insert: {
          classificacao: string
          conta_contrapartida?: string
          empresa_id: string
          id?: string
          natureza: string
          usar_entidade?: boolean
        }
        Update: {
          classificacao?: string
          conta_contrapartida?: string
          empresa_id?: string
          id?: string
          natureza?: string
          usar_entidade?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "regras_contabeis_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      salvar_conferencia_planilha: {
        Args: { p_arquivo: string; p_estado: Json; p_extrato: string }
        Returns: undefined
      }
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
    Enums: {},
  },
} as const
