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
      catalogo_eventos: {
        Row: {
          accion: Database["public"]["Enums"]["catalogo_accion"]
          actor_id: string
          area_nombre: string | null
          created_at: string
          id: string
          item_id: string
          item_nombre: string
          lista: Database["public"]["Enums"]["catalogo_lista"]
          secuencia: number
          valor_anterior: string | null
          valor_nuevo: string | null
        }
        Insert: {
          accion: Database["public"]["Enums"]["catalogo_accion"]
          actor_id: string
          area_nombre?: string | null
          created_at?: string
          id?: string
          item_id: string
          item_nombre: string
          lista: Database["public"]["Enums"]["catalogo_lista"]
          secuencia?: never
          valor_anterior?: string | null
          valor_nuevo?: string | null
        }
        Update: {
          accion?: Database["public"]["Enums"]["catalogo_accion"]
          actor_id?: string
          area_nombre?: string | null
          created_at?: string
          id?: string
          item_id?: string
          item_nombre?: string
          lista?: Database["public"]["Enums"]["catalogo_lista"]
          secuencia?: never
          valor_anterior?: string | null
          valor_nuevo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "catalogo_eventos_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      catalogo_items: {
        Row: {
          activo: boolean
          area_id: string | null
          area_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          clave: string | null
          created_at: string
          id: string
          lista: Database["public"]["Enums"]["catalogo_lista"]
          nombre: string
          posicion: number
          sin_convenio: boolean
          sucursal_defecto_id: string | null
          sucursal_defecto_lista:
            | Database["public"]["Enums"]["catalogo_lista"]
            | null
          updated_at: string
          version: number
        }
        Insert: {
          activo?: boolean
          area_id?: string | null
          area_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          clave?: string | null
          created_at?: string
          id?: string
          lista: Database["public"]["Enums"]["catalogo_lista"]
          nombre: string
          posicion?: number
          sin_convenio?: boolean
          sucursal_defecto_id?: string | null
          sucursal_defecto_lista?:
            | Database["public"]["Enums"]["catalogo_lista"]
            | null
          updated_at?: string
          version?: number
        }
        Update: {
          activo?: boolean
          area_id?: string | null
          area_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          clave?: string | null
          created_at?: string
          id?: string
          lista?: Database["public"]["Enums"]["catalogo_lista"]
          nombre?: string
          posicion?: number
          sin_convenio?: boolean
          sucursal_defecto_id?: string | null
          sucursal_defecto_lista?:
            | Database["public"]["Enums"]["catalogo_lista"]
            | null
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "catalogo_items_area_fkey"
            columns: ["area_id", "area_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
          {
            foreignKeyName: "catalogo_items_sucursal_defecto_fkey"
            columns: ["sucursal_defecto_id", "sucursal_defecto_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
        ]
      }
      comunicado_adjuntos: {
        Row: {
          archivo_path: string
          comunicado_id: string
          id: string
          nombre: string
          subido_en: string
          subido_por: string
        }
        Insert: {
          archivo_path: string
          comunicado_id: string
          id?: string
          nombre: string
          subido_en?: string
          subido_por: string
        }
        Update: {
          archivo_path?: string
          comunicado_id?: string
          id?: string
          nombre?: string
          subido_en?: string
          subido_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "comunicado_adjuntos_comunicado_id_fkey"
            columns: ["comunicado_id"]
            isOneToOne: false
            referencedRelation: "comunicados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comunicado_adjuntos_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comunicado_destinatarios: {
        Row: {
          comunicado_id: string
          profile_id: string
        }
        Insert: {
          comunicado_id: string
          profile_id: string
        }
        Update: {
          comunicado_id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comunicado_destinatarios_comunicado_id_fkey"
            columns: ["comunicado_id"]
            isOneToOne: false
            referencedRelation: "comunicados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comunicado_destinatarios_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comunicado_lecturas: {
        Row: {
          comunicado_id: string
          leido_en: string
          profile_id: string
          version: number
        }
        Insert: {
          comunicado_id: string
          leido_en?: string
          profile_id: string
          version: number
        }
        Update: {
          comunicado_id?: string
          leido_en?: string
          profile_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "comunicado_lecturas_comunicado_id_fkey"
            columns: ["comunicado_id"]
            isOneToOne: false
            referencedRelation: "comunicados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comunicado_lecturas_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comunicados: {
        Row: {
          area_id: string | null
          area_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          audiencia: Database["public"]["Enums"]["comunicado_audiencia"]
          cuerpo: string
          editado_en: string | null
          editado_por: string | null
          id: string
          publicado_en: string
          publicado_por: string
          sucursal_id: string | null
          sucursal_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          titulo: string
          version: number
        }
        Insert: {
          area_id?: string | null
          area_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          audiencia: Database["public"]["Enums"]["comunicado_audiencia"]
          cuerpo: string
          editado_en?: string | null
          editado_por?: string | null
          id: string
          publicado_en?: string
          publicado_por: string
          sucursal_id?: string | null
          sucursal_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          titulo: string
          version?: number
        }
        Update: {
          area_id?: string | null
          area_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          audiencia?: Database["public"]["Enums"]["comunicado_audiencia"]
          cuerpo?: string
          editado_en?: string | null
          editado_por?: string | null
          id?: string
          publicado_en?: string
          publicado_por?: string
          sucursal_id?: string | null
          sucursal_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          titulo?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "comunicados_area_fkey"
            columns: ["area_id", "area_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
          {
            foreignKeyName: "comunicados_editado_por_fkey"
            columns: ["editado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comunicados_publicado_por_fkey"
            columns: ["publicado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comunicados_sucursal_fkey"
            columns: ["sucursal_id", "sucursal_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
        ]
      }
      comunicados_borrados: {
        Row: {
          audiencia: Database["public"]["Enums"]["comunicado_audiencia"]
          borrado_en: string
          borrado_por: string
          comunicado_id: string
          id: string
          publicado_en: string
          publicado_por: string
          titulo: string
        }
        Insert: {
          audiencia: Database["public"]["Enums"]["comunicado_audiencia"]
          borrado_en?: string
          borrado_por: string
          comunicado_id: string
          id?: string
          publicado_en: string
          publicado_por: string
          titulo: string
        }
        Update: {
          audiencia?: Database["public"]["Enums"]["comunicado_audiencia"]
          borrado_en?: string
          borrado_por?: string
          comunicado_id?: string
          id?: string
          publicado_en?: string
          publicado_por?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "comunicados_borrados_borrado_por_fkey"
            columns: ["borrado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comunicados_borrados_publicado_por_fkey"
            columns: ["publicado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cuenta_eventos: {
        Row: {
          actor_id: string
          created_at: string
          id: string
          motivo: string | null
          profile_id: string
          tipo: Database["public"]["Enums"]["cuenta_evento_tipo"]
        }
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          motivo?: string | null
          profile_id: string
          tipo: Database["public"]["Enums"]["cuenta_evento_tipo"]
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          motivo?: string | null
          profile_id?: string
          tipo?: Database["public"]["Enums"]["cuenta_evento_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "cuenta_eventos_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cuenta_eventos_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exportaciones: {
        Row: {
          actor_id: string
          campos: string[]
          cantidad: number
          created_at: string
          filtros: Json
          id: string
          incluye_hijos: boolean
          resultado: string
          secuencia: number
        }
        Insert: {
          actor_id: string
          campos: string[]
          cantidad: number
          created_at?: string
          filtros: Json
          id?: string
          incluye_hijos: boolean
          resultado: string
          secuencia?: never
        }
        Update: {
          actor_id?: string
          campos?: string[]
          cantidad?: number
          created_at?: string
          filtros?: Json
          id?: string
          incluye_hijos?: boolean
          resultado?: string
          secuencia?: never
        }
        Relationships: [
          {
            foreignKeyName: "exportaciones_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      firmas_empleado: {
        Row: {
          activa: boolean
          created_at: string
          empleado_id: string
          id: string
          imagen_path: string
          version: number
        }
        Insert: {
          activa: boolean
          created_at?: string
          empleado_id: string
          id?: string
          imagen_path: string
          version: number
        }
        Update: {
          activa?: boolean
          created_at?: string
          empleado_id?: string
          id?: string
          imagen_path?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "firmas_empleado_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      legajo_documentos: {
        Row: {
          created_at: string
          estado: Database["public"]["Enums"]["documento_estado"]
          file_name: string
          id: string
          legajo_id: string
          mime_type: string
          motivo_rechazo: string | null
          reemplazado_en: string | null
          reemplazado_por: string | null
          revisado_en: string | null
          revisado_por: string | null
          size_bytes: number
          storage_path: string
          tipo: Database["public"]["Enums"]["documento_tipo"]
          updated_at: string
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          estado?: Database["public"]["Enums"]["documento_estado"]
          file_name: string
          id?: string
          legajo_id: string
          mime_type: string
          motivo_rechazo?: string | null
          reemplazado_en?: string | null
          reemplazado_por?: string | null
          revisado_en?: string | null
          revisado_por?: string | null
          size_bytes: number
          storage_path: string
          tipo: Database["public"]["Enums"]["documento_tipo"]
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          estado?: Database["public"]["Enums"]["documento_estado"]
          file_name?: string
          id?: string
          legajo_id?: string
          mime_type?: string
          motivo_rechazo?: string | null
          reemplazado_en?: string | null
          reemplazado_por?: string | null
          revisado_en?: string | null
          revisado_por?: string | null
          size_bytes?: number
          storage_path?: string
          tipo?: Database["public"]["Enums"]["documento_tipo"]
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "legajo_documentos_legajo_id_fkey"
            columns: ["legajo_id"]
            isOneToOne: false
            referencedRelation: "legajos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legajo_documentos_reemplazado_por_fkey"
            columns: ["reemplazado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legajo_documentos_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legajo_documentos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      legajo_hijos: {
        Row: {
          created_at: string
          fecha_nacimiento: string
          id: string
          legajo_id: string
          nombre_completo: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          fecha_nacimiento: string
          id?: string
          legajo_id: string
          nombre_completo: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          fecha_nacimiento?: string
          id?: string
          legajo_id?: string
          nombre_completo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "legajo_hijos_legajo_id_fkey"
            columns: ["legajo_id"]
            isOneToOne: false
            referencedRelation: "legajos"
            referencedColumns: ["id"]
          },
        ]
      }
      legajos: {
        Row: {
          alergias: string | null
          apellido: string | null
          calle_altura: string | null
          created_at: string
          cuil: string | null
          dni: string | null
          email_personal: string | null
          emergencia_domicilio: string | null
          emergencia_nombre: string | null
          emergencia_parentesco: string | null
          emergencia_telefono: string | null
          estado_civil: Database["public"]["Enums"]["estado_civil"] | null
          fecha_nacimiento: string | null
          grupo_sanguineo: string | null
          id: string
          localidad: string | null
          medicacion_habitual: string | null
          nacionalidad: string | null
          nombre_conyuge: string | null
          nombres: string | null
          numero_afiliado: string | null
          obra_social: string | null
          partido: string | null
          partido_otro: string | null
          piso_depto: string | null
          profile_id: string
          telefono_celular: string | null
          tiene_hijos: boolean | null
          updated_at: string
        }
        Insert: {
          alergias?: string | null
          apellido?: string | null
          calle_altura?: string | null
          created_at?: string
          cuil?: string | null
          dni?: string | null
          email_personal?: string | null
          emergencia_domicilio?: string | null
          emergencia_nombre?: string | null
          emergencia_parentesco?: string | null
          emergencia_telefono?: string | null
          estado_civil?: Database["public"]["Enums"]["estado_civil"] | null
          fecha_nacimiento?: string | null
          grupo_sanguineo?: string | null
          id?: string
          localidad?: string | null
          medicacion_habitual?: string | null
          nacionalidad?: string | null
          nombre_conyuge?: string | null
          nombres?: string | null
          numero_afiliado?: string | null
          obra_social?: string | null
          partido?: string | null
          partido_otro?: string | null
          piso_depto?: string | null
          profile_id: string
          telefono_celular?: string | null
          tiene_hijos?: boolean | null
          updated_at?: string
        }
        Update: {
          alergias?: string | null
          apellido?: string | null
          calle_altura?: string | null
          created_at?: string
          cuil?: string | null
          dni?: string | null
          email_personal?: string | null
          emergencia_domicilio?: string | null
          emergencia_nombre?: string | null
          emergencia_parentesco?: string | null
          emergencia_telefono?: string | null
          estado_civil?: Database["public"]["Enums"]["estado_civil"] | null
          fecha_nacimiento?: string | null
          grupo_sanguineo?: string | null
          id?: string
          localidad?: string | null
          medicacion_habitual?: string | null
          nacionalidad?: string | null
          nombre_conyuge?: string | null
          nombres?: string | null
          numero_afiliado?: string | null
          obra_social?: string | null
          partido?: string | null
          partido_otro?: string | null
          piso_depto?: string | null
          profile_id?: string
          telefono_celular?: string | null
          tiene_hijos?: boolean | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "legajos_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      legajos_laborales: {
        Row: {
          area_id: string | null
          area_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          categoria_id: string | null
          categoria_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          convenio_id: string | null
          convenio_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          created_at: string
          estado_laboral: Database["public"]["Enums"]["estado_laboral"] | null
          fecha_ingreso: string | null
          legajo_id: string
          numero_legajo: string | null
          puesto_id: string | null
          puesto_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          sucursal_id: string | null
          sucursal_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          tarea_id: string | null
          tarea_lista: Database["public"]["Enums"]["catalogo_lista"] | null
          updated_at: string
        }
        Insert: {
          area_id?: string | null
          area_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          categoria_id?: string | null
          categoria_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          convenio_id?: string | null
          convenio_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          created_at?: string
          estado_laboral?: Database["public"]["Enums"]["estado_laboral"] | null
          fecha_ingreso?: string | null
          legajo_id: string
          numero_legajo?: string | null
          puesto_id?: string | null
          puesto_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          sucursal_id?: string | null
          sucursal_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          tarea_id?: string | null
          tarea_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          updated_at?: string
        }
        Update: {
          area_id?: string | null
          area_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          categoria_id?: string | null
          categoria_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          convenio_id?: string | null
          convenio_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          created_at?: string
          estado_laboral?: Database["public"]["Enums"]["estado_laboral"] | null
          fecha_ingreso?: string | null
          legajo_id?: string
          numero_legajo?: string | null
          puesto_id?: string | null
          puesto_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          sucursal_id?: string | null
          sucursal_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          tarea_id?: string | null
          tarea_lista?: Database["public"]["Enums"]["catalogo_lista"] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "legajos_laborales_area_fkey"
            columns: ["area_id", "area_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
          {
            foreignKeyName: "legajos_laborales_categoria_fkey"
            columns: ["categoria_id", "categoria_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
          {
            foreignKeyName: "legajos_laborales_convenio_fkey"
            columns: ["convenio_id", "convenio_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
          {
            foreignKeyName: "legajos_laborales_legajo_id_fkey"
            columns: ["legajo_id"]
            isOneToOne: true
            referencedRelation: "legajos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legajos_laborales_puesto_area_fkey"
            columns: ["puesto_id", "area_id"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "area_id"]
          },
          {
            foreignKeyName: "legajos_laborales_puesto_fkey"
            columns: ["puesto_id", "puesto_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
          {
            foreignKeyName: "legajos_laborales_sucursal_fkey"
            columns: ["sucursal_id", "sucursal_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
          {
            foreignKeyName: "legajos_laborales_tarea_fkey"
            columns: ["tarea_id", "tarea_lista"]
            isOneToOne: false
            referencedRelation: "catalogo_items"
            referencedColumns: ["id", "lista"]
          },
        ]
      }
      licencia_comprobantes: {
        Row: {
          archivo_path: string
          id: string
          licencia_id: string
          subido_en: string
          subido_por: string
        }
        Insert: {
          archivo_path: string
          id?: string
          licencia_id: string
          subido_en?: string
          subido_por: string
        }
        Update: {
          archivo_path?: string
          id?: string
          licencia_id?: string
          subido_en?: string
          subido_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "licencia_comprobantes_licencia_id_fkey"
            columns: ["licencia_id"]
            isOneToOne: false
            referencedRelation: "licencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencia_comprobantes_subido_por_fkey"
            columns: ["subido_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      licencia_historial: {
        Row: {
          actor_id: string
          comentario: string | null
          creado_en: string
          estado_anterior: Database["public"]["Enums"]["licencia_estado"] | null
          estado_nuevo: Database["public"]["Enums"]["licencia_estado"]
          id: string
          licencia_id: string
        }
        Insert: {
          actor_id: string
          comentario?: string | null
          creado_en?: string
          estado_anterior?:
            | Database["public"]["Enums"]["licencia_estado"]
            | null
          estado_nuevo: Database["public"]["Enums"]["licencia_estado"]
          id?: string
          licencia_id: string
        }
        Update: {
          actor_id?: string
          comentario?: string | null
          creado_en?: string
          estado_anterior?:
            | Database["public"]["Enums"]["licencia_estado"]
            | null
          estado_nuevo?: Database["public"]["Enums"]["licencia_estado"]
          id?: string
          licencia_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "licencia_historial_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencia_historial_licencia_id_fkey"
            columns: ["licencia_id"]
            isOneToOne: false
            referencedRelation: "licencias"
            referencedColumns: ["id"]
          },
        ]
      }
      licencias: {
        Row: {
          actualizada_en: string
          cargada_por_admin_id: string | null
          creada_en: string
          desde: string
          empleado_id: string
          estado: Database["public"]["Enums"]["licencia_estado"]
          hasta: string
          id: string
          nota: string | null
          tipo: Database["public"]["Enums"]["licencia_tipo"]
        }
        Insert: {
          actualizada_en?: string
          cargada_por_admin_id?: string | null
          creada_en?: string
          desde: string
          empleado_id: string
          estado?: Database["public"]["Enums"]["licencia_estado"]
          hasta: string
          id?: string
          nota?: string | null
          tipo: Database["public"]["Enums"]["licencia_tipo"]
        }
        Update: {
          actualizada_en?: string
          cargada_por_admin_id?: string | null
          creada_en?: string
          desde?: string
          empleado_id?: string
          estado?: Database["public"]["Enums"]["licencia_estado"]
          hasta?: string
          id?: string
          nota?: string | null
          tipo?: Database["public"]["Enums"]["licencia_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "licencias_cargada_por_admin_id_fkey"
            columns: ["cargada_por_admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencias_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notificaciones: {
        Row: {
          creada_en: string
          destinatario_id: string
          entidad_id: string | null
          id: string
          leida_en: string | null
          tipo: Database["public"]["Enums"]["notificacion_tipo"]
        }
        Insert: {
          creada_en?: string
          destinatario_id: string
          entidad_id?: string | null
          id?: string
          leida_en?: string | null
          tipo: Database["public"]["Enums"]["notificacion_tipo"]
        }
        Update: {
          creada_en?: string
          destinatario_id?: string
          entidad_id?: string | null
          id?: string
          leida_en?: string | null
          tipo?: Database["public"]["Enums"]["notificacion_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "notificaciones_destinatario_id_fkey"
            columns: ["destinatario_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          debe_cambiar_password: boolean
          estado_cuenta: Database["public"]["Enums"]["cuenta_estado"]
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          debe_cambiar_password?: boolean
          estado_cuenta?: Database["public"]["Enums"]["cuenta_estado"]
          id: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          debe_cambiar_password?: boolean
          estado_cuenta?: Database["public"]["Enums"]["cuenta_estado"]
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      recibo_exclusiones: {
        Row: {
          cuenta_id: string
          excluida_en: string
          excluida_por: string
        }
        Insert: {
          cuenta_id: string
          excluida_en?: string
          excluida_por: string
        }
        Update: {
          cuenta_id?: string
          excluida_en?: string
          excluida_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibo_exclusiones_cuenta_id_fkey"
            columns: ["cuenta_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_exclusiones_excluida_por_fkey"
            columns: ["excluida_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_exclusiones_historial: {
        Row: {
          accion: Database["public"]["Enums"]["recibo_inclusion_accion"]
          cambiado_en: string
          cambiado_por: string
          cuenta_id: string
          id: string
        }
        Insert: {
          accion: Database["public"]["Enums"]["recibo_inclusion_accion"]
          cambiado_en?: string
          cambiado_por: string
          cuenta_id: string
          id?: string
        }
        Update: {
          accion?: Database["public"]["Enums"]["recibo_inclusion_accion"]
          cambiado_en?: string
          cambiado_por?: string
          cuenta_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibo_exclusiones_historial_cambiado_por_fkey"
            columns: ["cambiado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_exclusiones_historial_cuenta_id_fkey"
            columns: ["cuenta_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_firmas: {
        Row: {
          empleado_id: string
          firma_id: string
          firmado_at: string
          id: string
          recibo_id: string
        }
        Insert: {
          empleado_id: string
          firma_id: string
          firmado_at?: string
          id?: string
          recibo_id: string
        }
        Update: {
          empleado_id?: string
          firma_id?: string
          firmado_at?: string
          id?: string
          recibo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibo_firmas_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_firmas_firma_fkey"
            columns: ["firma_id", "empleado_id"]
            isOneToOne: false
            referencedRelation: "firmas_empleado"
            referencedColumns: ["id", "empleado_id"]
          },
          {
            foreignKeyName: "recibo_firmas_recibo_fkey"
            columns: ["recibo_id", "empleado_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id", "empleado_id"]
          },
        ]
      }
      recibo_historial: {
        Row: {
          archivo_bytes: number
          archivo_path: string
          cargado_at: string
          cargado_por: string
          empleado_id: string
          estado_al_reemplazo: Database["public"]["Enums"]["recibo_estado"]
          firma_id: string | null
          firmado_at: string | null
          id: string
          periodo_id: string
          recibo_id: string
          reemplazado_at: string
          reemplazado_por: string
          tipo: Database["public"]["Enums"]["recibo_tipo"]
        }
        Insert: {
          archivo_bytes: number
          archivo_path: string
          cargado_at: string
          cargado_por: string
          empleado_id: string
          estado_al_reemplazo: Database["public"]["Enums"]["recibo_estado"]
          firma_id?: string | null
          firmado_at?: string | null
          id?: string
          periodo_id: string
          recibo_id: string
          reemplazado_at?: string
          reemplazado_por: string
          tipo?: Database["public"]["Enums"]["recibo_tipo"]
        }
        Update: {
          archivo_bytes?: number
          archivo_path?: string
          cargado_at?: string
          cargado_por?: string
          empleado_id?: string
          estado_al_reemplazo?: Database["public"]["Enums"]["recibo_estado"]
          firma_id?: string | null
          firmado_at?: string | null
          id?: string
          periodo_id?: string
          recibo_id?: string
          reemplazado_at?: string
          reemplazado_por?: string
          tipo?: Database["public"]["Enums"]["recibo_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "recibo_historial_cargado_por_fkey"
            columns: ["cargado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_historial_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_historial_firma_id_fkey"
            columns: ["firma_id"]
            isOneToOne: false
            referencedRelation: "firmas_empleado"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_historial_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "recibo_periodos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_historial_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_historial_reemplazado_por_fkey"
            columns: ["reemplazado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_overrides: {
        Row: {
          admin_id: string
          archivo_path: string
          created_at: string
          id: string
          motivo: Database["public"]["Enums"]["recibo_override_motivo"]
          recibo_id: string
        }
        Insert: {
          admin_id: string
          archivo_path: string
          created_at?: string
          id?: string
          motivo: Database["public"]["Enums"]["recibo_override_motivo"]
          recibo_id: string
        }
        Update: {
          admin_id?: string
          archivo_path?: string
          created_at?: string
          id?: string
          motivo?: Database["public"]["Enums"]["recibo_override_motivo"]
          recibo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibo_overrides_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_overrides_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_periodo_historial: {
        Row: {
          accion: Database["public"]["Enums"]["recibo_periodo_accion"]
          actor_id: string
          created_at: string
          id: string
          periodo_id: string
        }
        Insert: {
          accion: Database["public"]["Enums"]["recibo_periodo_accion"]
          actor_id: string
          created_at?: string
          id?: string
          periodo_id: string
        }
        Update: {
          accion?: Database["public"]["Enums"]["recibo_periodo_accion"]
          actor_id?: string
          created_at?: string
          id?: string
          periodo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibo_periodo_historial_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_periodo_historial_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "recibo_periodos"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_periodos: {
        Row: {
          anio: number
          cerrado_at: string | null
          cerrado_por: string | null
          created_at: string
          created_by: string
          estado: Database["public"]["Enums"]["recibo_periodo_estado"]
          id: string
          mes: number
          publicado_at: string | null
          publicado_por: string | null
        }
        Insert: {
          anio: number
          cerrado_at?: string | null
          cerrado_por?: string | null
          created_at?: string
          created_by: string
          estado?: Database["public"]["Enums"]["recibo_periodo_estado"]
          id?: string
          mes: number
          publicado_at?: string | null
          publicado_por?: string | null
        }
        Update: {
          anio?: number
          cerrado_at?: string | null
          cerrado_por?: string | null
          created_at?: string
          created_by?: string
          estado?: Database["public"]["Enums"]["recibo_periodo_estado"]
          id?: string
          mes?: number
          publicado_at?: string | null
          publicado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recibo_periodos_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_periodos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_periodos_publicado_por_fkey"
            columns: ["publicado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_quitados: {
        Row: {
          empleado_id: string
          estado_al_quitar: Database["public"]["Enums"]["recibo_quitado_estado"]
          id: string
          periodo_id: string
          quitado_en: string
          quitado_por: string
          tipo: Database["public"]["Enums"]["recibo_tipo"]
        }
        Insert: {
          empleado_id: string
          estado_al_quitar: Database["public"]["Enums"]["recibo_quitado_estado"]
          id?: string
          periodo_id: string
          quitado_en?: string
          quitado_por: string
          tipo: Database["public"]["Enums"]["recibo_tipo"]
        }
        Update: {
          empleado_id?: string
          estado_al_quitar?: Database["public"]["Enums"]["recibo_quitado_estado"]
          id?: string
          periodo_id?: string
          quitado_en?: string
          quitado_por?: string
          tipo?: Database["public"]["Enums"]["recibo_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "recibo_quitados_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_quitados_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "recibo_periodos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_quitados_quitado_por_fkey"
            columns: ["quitado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recibos: {
        Row: {
          archivo_bytes: number
          archivo_path: string
          cargado_at: string
          cargado_por: string
          empleado_id: string
          estado: Database["public"]["Enums"]["recibo_estado"]
          firma_id: string | null
          firmado_at: string | null
          id: string
          periodo_id: string
          tipo: Database["public"]["Enums"]["recibo_tipo"]
          updated_at: string
        }
        Insert: {
          archivo_bytes: number
          archivo_path: string
          cargado_at?: string
          cargado_por: string
          empleado_id: string
          estado?: Database["public"]["Enums"]["recibo_estado"]
          firma_id?: string | null
          firmado_at?: string | null
          id?: string
          periodo_id: string
          tipo?: Database["public"]["Enums"]["recibo_tipo"]
          updated_at?: string
        }
        Update: {
          archivo_bytes?: number
          archivo_path?: string
          cargado_at?: string
          cargado_por?: string
          empleado_id?: string
          estado?: Database["public"]["Enums"]["recibo_estado"]
          firma_id?: string | null
          firmado_at?: string | null
          id?: string
          periodo_id?: string
          tipo?: Database["public"]["Enums"]["recibo_tipo"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibos_cargado_por_fkey"
            columns: ["cargado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_firma_fkey"
            columns: ["firma_id", "empleado_id"]
            isOneToOne: false
            referencedRelation: "firmas_empleado"
            referencedColumns: ["id", "empleado_id"]
          },
          {
            foreignKeyName: "recibos_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "recibo_periodos"
            referencedColumns: ["id"]
          },
        ]
      }
      solicitudes_cambio: {
        Row: {
          created_at: string
          estado: Database["public"]["Enums"]["solicitud_estado"]
          id: string
          legajo_id: string
          motivo_rechazo: string | null
          revisado_en: string | null
          revisado_por: string | null
          solicitado_por: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          estado?: Database["public"]["Enums"]["solicitud_estado"]
          id?: string
          legajo_id: string
          motivo_rechazo?: string | null
          revisado_en?: string | null
          revisado_por?: string | null
          solicitado_por?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          estado?: Database["public"]["Enums"]["solicitud_estado"]
          id?: string
          legajo_id?: string
          motivo_rechazo?: string | null
          revisado_en?: string | null
          revisado_por?: string | null
          solicitado_por?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "solicitudes_cambio_legajo_id_fkey"
            columns: ["legajo_id"]
            isOneToOne: false
            referencedRelation: "legajos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_cambio_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_cambio_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      solicitudes_cambio_items: {
        Row: {
          campo: string
          created_at: string
          id: string
          solicitud_id: string
          valor_anterior: string | null
          valor_propuesto: string | null
        }
        Insert: {
          campo: string
          created_at?: string
          id?: string
          solicitud_id: string
          valor_anterior?: string | null
          valor_propuesto?: string | null
        }
        Update: {
          campo?: string
          created_at?: string
          id?: string
          solicitud_id?: string
          valor_anterior?: string | null
          valor_propuesto?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "solicitudes_cambio_items_solicitud_id_fkey"
            columns: ["solicitud_id"]
            isOneToOne: false
            referencedRelation: "solicitudes_cambio"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      aprobar_documento: {
        Args: { p_documento_id: string }
        Returns: undefined
      }
      aprobar_solicitud: {
        Args: { p_solicitud_id: string }
        Returns: undefined
      }
      campos_solicitud_permitidos: { Args: never; Returns: string[] }
      catalogo_item_por_texto: {
        Args: {
          p_area_id: string
          p_lista: Database["public"]["Enums"]["catalogo_lista"]
          p_texto: string
        }
        Returns: string
      }
      cerrar_sesiones_cuenta: {
        Args: { p_profile_id: string }
        Returns: undefined
      }
      comunicado_borrar: { Args: { p_id: string }; Returns: string[] }
      comunicado_editar: {
        Args: {
          p_adjuntos_nuevos?: Json
          p_adjuntos_quitar?: string[]
          p_area?: string
          p_audiencia: Database["public"]["Enums"]["comunicado_audiencia"]
          p_cuerpo: string
          p_id: string
          p_personas?: string[]
          p_sucursal?: string
          p_titulo: string
        }
        Returns: string[]
      }
      comunicado_marcar_leido: { Args: { p_id: string }; Returns: undefined }
      comunicado_publicar: {
        Args: {
          p_adjuntos?: Json
          p_area?: string
          p_audiencia: Database["public"]["Enums"]["comunicado_audiencia"]
          p_cuerpo: string
          p_id: string
          p_personas?: string[]
          p_sucursal?: string
          p_titulo: string
        }
        Returns: string
      }
      comunicados_audiencia: {
        Args: never
        Returns: {
          area_id: string
          comunicado_id: string
          sucursal_id: string
        }[]
      }
      comunicados_visibles: { Args: never; Returns: string[] }
      confirmar_cambio_password: { Args: never; Returns: undefined }
      crear_solicitud: {
        Args: { p_items: Json; p_legajo_id: string }
        Returns: string
      }
      cuenta_activa: { Args: never; Returns: boolean }
      current_app_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      desactivar_cuenta: {
        Args: { p_motivo: string; p_profile_id: string }
        Returns: undefined
      }
      estado_documento_propio: {
        Args: { p_storage_path: string }
        Returns: Database["public"]["Enums"]["documento_estado"]
      }
      firma_registrar: { Args: { p_imagen_path: string }; Returns: number }
      hay_solicitud_pendiente: {
        Args: { p_legajo_id: string }
        Returns: boolean
      }
      is_admin: { Args: never; Returns: boolean }
      is_valid_hijos_json: { Args: { valor: string }; Returns: boolean }
      is_valid_legajo_doc_path: { Args: { path: string }; Returns: boolean }
      is_valid_licencia_path: { Args: { path: string }; Returns: boolean }
      is_valid_solicitud_valor: {
        Args: { campo: string; valor: string }
        Returns: boolean
      }
      licencia_aprobar: { Args: { p_licencia: string }; Returns: undefined }
      licencia_bloquear: { Args: { p_empleado: string }; Returns: undefined }
      licencia_cambiar_estado: {
        Args: {
          p_anterior: Database["public"]["Enums"]["licencia_estado"]
          p_comentario: string
          p_licencia: string
          p_nuevo: Database["public"]["Enums"]["licencia_estado"]
        }
        Returns: undefined
      }
      licencia_cancelar: { Args: { p_licencia: string }; Returns: undefined }
      licencia_cargar_admin: {
        Args: {
          p_desde: string
          p_empleado: string
          p_hasta: string
          p_nota: string
          p_tipo: Database["public"]["Enums"]["licencia_tipo"]
        }
        Returns: string
      }
      licencia_crear: {
        Args: {
          p_admin: string
          p_desde: string
          p_empleado: string
          p_estado: Database["public"]["Enums"]["licencia_estado"]
          p_hasta: string
          p_nota: string
          p_tipo: Database["public"]["Enums"]["licencia_tipo"]
        }
        Returns: string
      }
      licencia_decidir: {
        Args: {
          p_comentario: string
          p_desde_estados: Database["public"]["Enums"]["licencia_estado"][]
          p_licencia: string
          p_notificacion: Database["public"]["Enums"]["notificacion_tipo"]
          p_nuevo: Database["public"]["Enums"]["licencia_estado"]
        }
        Returns: undefined
      }
      licencia_notificar_admins: {
        Args: { p_empleado: string; p_licencia: string }
        Returns: undefined
      }
      licencia_pedir: {
        Args: {
          p_desde: string
          p_hasta: string
          p_nota: string
          p_tipo: Database["public"]["Enums"]["licencia_tipo"]
        }
        Returns: string
      }
      licencia_pedir_comprobante: {
        Args: { p_licencia: string; p_motivo: string }
        Returns: undefined
      }
      licencia_rechazar: {
        Args: { p_licencia: string; p_motivo: string }
        Returns: undefined
      }
      licencia_registrar_comprobante: {
        Args: { p_archivo_path: string; p_licencia: string }
        Returns: string
      }
      marcar_password_temporal: {
        Args: { p_profile_id: string }
        Returns: undefined
      }
      mis_recibos_pendientes_count: { Args: never; Returns: number }
      mover_catalogo_item: {
        Args: { p_direccion: string; p_item_id: string; p_version: number }
        Returns: undefined
      }
      notificacion_crear: {
        Args: {
          p_destinatario: string
          p_entidad: string
          p_tipo: Database["public"]["Enums"]["notificacion_tipo"]
        }
        Returns: string
      }
      notificacion_marcar_leida: { Args: { p_id: string }; Returns: undefined }
      notificaciones_marcar_todas_leidas: { Args: never; Returns: number }
      pendientes_admin: {
        Args: never
        Returns: {
          documentos: number
          solicitudes: number
        }[]
      }
      purgar_cuenta: {
        Args: { p_email_confirmacion: string; p_profile_id: string }
        Returns: Json
      }
      reactivar_cuenta: { Args: { p_profile_id: string }; Returns: undefined }
      rechazar_documento: {
        Args: { p_documento_id: string; p_motivo: string }
        Returns: undefined
      }
      rechazar_solicitud: {
        Args: { p_motivo: string; p_solicitud_id: string }
        Returns: undefined
      }
      recibo_firmar: {
        Args: {
          p_archivo_bytes: number
          p_archivo_path: string
          p_firmado_at: string
          p_recibo_id: string
        }
        Returns: string
      }
      recibo_inclusion_cambiar: {
        Args: { p_cuenta_id: string; p_incluir: boolean }
        Returns: boolean
      }
      recibo_periodo_cerrar: {
        Args: { p_periodo_id: string }
        Returns: undefined
      }
      recibo_periodo_crear: {
        Args: { p_anio: number; p_mes: number }
        Returns: string
      }
      recibo_periodo_publicar: {
        Args: { p_periodo_id: string }
        Returns: undefined
      }
      recibo_periodo_reabrir: {
        Args: { p_periodo_id: string }
        Returns: undefined
      }
      recibo_quitar: { Args: { p_recibo_id: string }; Returns: string[] }
      recibo_registrar: {
        Args: {
          p_archivo_bytes: number
          p_archivo_path: string
          p_empleado_id: string
          p_override_motivo?: Database["public"]["Enums"]["recibo_override_motivo"]
          p_periodo_id: string
          p_reemplazar: boolean
          p_tipo: Database["public"]["Enums"]["recibo_tipo"]
        }
        Returns: string
      }
      reemplazar_documento: {
        Args: {
          p_conservar_historial: boolean
          p_file_name: string
          p_legajo_id: string
          p_mime_type: string
          p_size_bytes: number
          p_storage_path: string
          p_tipo: Database["public"]["Enums"]["documento_tipo"]
        }
        Returns: {
          documento_id: string
          storage_path_eliminado: string
        }[]
      }
      registrar_creacion_cuenta: {
        Args: { p_profile_id: string }
        Returns: undefined
      }
      registrar_exportacion: {
        Args: {
          p_campos: string[]
          p_cantidad: number
          p_filtros: Json
          p_incluye_hijos: boolean
          p_resultado: string
        }
        Returns: string
      }
      sembrar_convenio_no: { Args: never; Returns: string }
    }
    Enums: {
      app_role: "empleado" | "admin"
      catalogo_accion:
        | "alta"
        | "renombre"
        | "reorden"
        | "desactivacion"
        | "reactivacion"
        | "baja"
        | "sucursal_defecto"
      catalogo_lista:
        | "area"
        | "puesto"
        | "sucursal"
        | "convenio"
        | "tarea"
        | "categoria"
      comunicado_audiencia: "todas" | "area" | "sucursal" | "personas"
      cuenta_estado: "activa" | "inactiva"
      cuenta_evento_tipo:
        | "creacion"
        | "desactivacion"
        | "reactivacion"
        | "password_temporal"
        | "password_cambiada"
      documento_estado: "pendiente" | "aprobado" | "rechazado" | "reemplazado"
      documento_tipo:
        | "dni_frente"
        | "dni_dorso"
        | "licencia_conducir"
        | "alta_afip"
      estado_civil:
        | "soltero"
        | "casado"
        | "divorciado"
        | "viudo"
        | "union_convivencial"
      estado_laboral: "activo" | "en_prueba"
      licencia_estado:
        | "pendiente"
        | "comprobante_pedido"
        | "aprobada"
        | "rechazada"
        | "cancelada"
      licencia_tipo:
        | "vacaciones"
        | "salud"
        | "examen"
        | "matrimonio"
        | "maternidad_paternidad"
        | "fallecimiento_familiar"
      notificacion_tipo:
        | "licencia_pendiente"
        | "licencia_aprobada"
        | "licencia_rechazada"
        | "licencia_comprobante_pedido"
        | "comunicado_nuevo"
        | "comunicado_editado"
      recibo_estado: "pendiente" | "firmado"
      recibo_inclusion_accion: "incluir" | "excluir"
      recibo_override_motivo: "dni_no_encontrado" | "no_verificable" | "sin_dni"
      recibo_periodo_accion: "creado" | "publicado" | "cerrado" | "reabierto"
      recibo_periodo_estado: "borrador" | "publicado" | "cerrado"
      recibo_quitado_estado: "borrador" | "publicado_pendiente"
      recibo_tipo: "sueldo" | "vacaciones" | "aguinaldo" | "otro"
      solicitud_estado: "pendiente" | "aprobada" | "rechazada" | "cancelada"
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
      app_role: ["empleado", "admin"],
      catalogo_accion: [
        "alta",
        "renombre",
        "reorden",
        "desactivacion",
        "reactivacion",
        "baja",
        "sucursal_defecto",
      ],
      catalogo_lista: [
        "area",
        "puesto",
        "sucursal",
        "convenio",
        "tarea",
        "categoria",
      ],
      comunicado_audiencia: ["todas", "area", "sucursal", "personas"],
      cuenta_estado: ["activa", "inactiva"],
      cuenta_evento_tipo: [
        "creacion",
        "desactivacion",
        "reactivacion",
        "password_temporal",
        "password_cambiada",
      ],
      documento_estado: ["pendiente", "aprobado", "rechazado", "reemplazado"],
      documento_tipo: [
        "dni_frente",
        "dni_dorso",
        "licencia_conducir",
        "alta_afip",
      ],
      estado_civil: [
        "soltero",
        "casado",
        "divorciado",
        "viudo",
        "union_convivencial",
      ],
      estado_laboral: ["activo", "en_prueba"],
      licencia_estado: [
        "pendiente",
        "comprobante_pedido",
        "aprobada",
        "rechazada",
        "cancelada",
      ],
      licencia_tipo: [
        "vacaciones",
        "salud",
        "examen",
        "matrimonio",
        "maternidad_paternidad",
        "fallecimiento_familiar",
      ],
      notificacion_tipo: [
        "licencia_pendiente",
        "licencia_aprobada",
        "licencia_rechazada",
        "licencia_comprobante_pedido",
        "comunicado_nuevo",
        "comunicado_editado",
      ],
      recibo_estado: ["pendiente", "firmado"],
      recibo_inclusion_accion: ["incluir", "excluir"],
      recibo_override_motivo: [
        "dni_no_encontrado",
        "no_verificable",
        "sin_dni",
      ],
      recibo_periodo_accion: ["creado", "publicado", "cerrado", "reabierto"],
      recibo_periodo_estado: ["borrador", "publicado", "cerrado"],
      recibo_quitado_estado: ["borrador", "publicado_pendiente"],
      recibo_tipo: ["sueldo", "vacaciones", "aguinaldo", "otro"],
      solicitud_estado: ["pendiente", "aprobada", "rechazada", "cancelada"],
    },
  },
} as const

