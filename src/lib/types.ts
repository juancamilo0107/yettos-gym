export type Role = 'owner' | 'admin' | 'reception' | 'trainer'

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  reception: 'Recepción',
  trainer: 'Entrenador',
}

export interface Profile {
  id: string
  username: string
  full_name: string
  role: Role
  active: boolean
  must_change_password: boolean
  created_at: string
}

export interface ScheduleEntry {
  days: string
  hours: string
}

export interface GymSettings {
  id: number
  name: string
  slogan: string
  address: string
  phone: string
  whatsapp: string
  city: string
  schedule: ScheduleEntry[]
  reminder_days: number[]
  active_members_goal: number | null
  monthly_income_goal: string | null
  whatsapp_template: string
  updated_at: string
}

export interface PaymentMethod {
  id: string
  name: string
  details: string
  is_cash: boolean
  active: boolean
  sort_order: number
}

export interface Plan {
  id: string
  name: string
  duration_unit: 'months' | 'days'
  duration_qty: number
  price: string
  includes_coaching: boolean
  is_day_pass: boolean
  active: boolean
  sort_order: number
}

export type DocType = 'CC' | 'TI' | 'RC' | 'CE' | 'PA' | 'PPT'

export const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: 'CC', label: 'Cédula de ciudadanía' },
  { value: 'TI', label: 'Tarjeta de identidad' },
  { value: 'RC', label: 'Registro civil' },
  { value: 'CE', label: 'Cédula de extranjería' },
  { value: 'PA', label: 'Pasaporte' },
  { value: 'PPT', label: 'Permiso por protección temporal' },
]

export type FieldType = 'text' | 'number' | 'date' | 'boolean'

export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: 'Texto',
  number: 'Número',
  date: 'Fecha',
  boolean: 'Sí / No',
}

export interface CustomField {
  id: string
  label: string
  field_type: FieldType
  active: boolean
  sort_order: number
}

export interface Member {
  id: string
  first_names: string
  last_names: string
  doc_type: DocType
  doc_number: string
  phone: string
  birth_date: string
  notes: string
  guardian_name: string
  guardian_doc: string
  guardian_phone: string
  extra: Record<string, string | number | boolean | null>
  created_at: string
  updated_at: string
}

export type MemberStatus = 'active' | 'expired' | 'day_pass' | 'none'

export interface MemberSummary {
  id: string
  first_names: string
  last_names: string
  doc_type: DocType
  doc_number: string
  phone: string
  birth_date: string
  guardian_name: string
  current_plan: string | null
  due_date: string | null
  last_plan: string | null
  day_pass_today: boolean
  status: MemberStatus
}

export interface SaleOverview {
  id: string
  receipt_no: number
  member_id: string | null
  sold_by: string
  sale_date: string
  created_at: string
  subtotal: string
  discount: string
  total: string
  notes: string
  status: 'active' | 'voided'
  void_reason: string | null
  voided_by: string | null
  voided_at: string | null
  paid: string
  balance: string
}

export interface SaleItem {
  id: string
  sale_id: string
  description: string
  unit_price: string
  quantity: number
  line_total: string
  duration_unit: 'months' | 'days' | null
  duration_qty: number | null
  is_day_pass: boolean
}

export interface Payment {
  id: string
  sale_id: string
  method_name: string
  is_cash: boolean
  amount: string
  paid_at: string
  paid_date: string
  received_by: string
  status: 'active' | 'voided'
  void_reason: string | null
}

export interface Membership {
  id: string
  sale_id: string
  plan_name: string
  is_day_pass: boolean
  start_date: string
  due_date: string
  status: 'active' | 'voided'
}
