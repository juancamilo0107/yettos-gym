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
  owner_whatsapp: string
  freeze_max_days_year: number
  shift_hours: ShiftHours
  holidays: string[]
  updated_at: string
}

export type DayKind = 'weekday' | 'saturday' | 'sunday' | 'holiday'
export type ShiftHours = Record<DayKind, [string, string][]>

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
  /** Tiquetera: número de entradas para usar dentro de la duración. */
  entries: number | null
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
  doc_type: DocType | null
  doc_number: string | null
  phone: string | null
  birth_date: string | null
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
  doc_type: DocType | null
  doc_number: string | null
  phone: string | null
  birth_date: string | null
  guardian_name: string
  current_plan: string | null
  due_date: string | null
  last_plan: string | null
  day_pass_today: boolean
  status: MemberStatus
  frozen_until: string | null
  entries_total: number | null
  entries_used: number | null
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
  promotion_name: string | null
  promotion_discount: string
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
  entries: number | null
}

export type PromotionKind = 'percent' | 'fixed' | 'plan_price'

export interface Promotion {
  id: string
  name: string
  kind: PromotionKind
  value: string
  plan_id: string | null
  extra_plan_ids: string[]
  start_date: string
  end_date: string
  active: boolean
  max_uses: number | null
}

export interface PromotionUsage {
  id: string
  max_uses: number | null
  used: number
}

export type AuthKind = 'discount' | 'void_sale' | 'void_payment' | 'freeze' | 'negative_stock'

export interface AuthorizationRequest {
  id: string
  kind: AuthKind
  payload: Record<string, unknown>
  summary: string
  reason: string
  method: 'pin' | 'remote'
  status: 'pending' | 'approved' | 'rejected' | 'used' | 'cancelled'
  requested_by: string
  requested_at: string
  decided_by: string | null
  decided_at: string | null
  decision_note: string
  used_at: string | null
}

export interface Freeze {
  id: string
  member_id: string
  start_date: string
  days: number
  end_date: string
  reason_type: 'viaje' | 'incapacidad'
  notes: string
  created_by: string
  created_at: string
}

/** Descuento de una promoción sobre un plan (igual que lo calcula el servidor). */
/** La promoción aplica a este plan (o a todos si no tiene plan). */
export function promoCovers(p: Promotion, planId: string) {
  return !p.plan_id || p.plan_id === planId || (p.extra_plan_ids ?? []).includes(planId)
}

export function promoDiscount(p: Promotion | null | undefined, planId: string, price: number, qty: number) {
  if (!p || !promoCovers(p, planId)) return 0
  // Planes extra de la promoción: ya tienen el precio de la promoción, solo cuentan el cupo.
  if (p.kind === 'plan_price' && p.plan_id !== planId) return 0
  const line = price * qty
  const v = Number(p.value)
  const d = p.kind === 'percent' ? Math.round((line * v) / 100) : p.kind === 'plan_price' ? Math.max(line - v * qty, 0) : v
  return Math.min(d, line)
}

export interface Product {
  id: string
  name: string
  is_service: boolean
  cost_price: string
  sale_price: string
  stock: number
  min_stock: number
  active: boolean
  sort_order: number
}

export type InventoryKind = 'purchase' | 'sale' | 'waste' | 'adjustment' | 'sale_void'

export interface InventoryMovement {
  id: string
  product_id: string
  kind: InventoryKind
  quantity: number
  stock_after: number
  unit_cost: string | null
  reason: string
  sale_id: string | null
  created_by: string
  created_at: string
}

export interface ShiftOverview {
  id: string
  trainer_id: string
  clock_in: string
  clock_out: string | null
  status: 'active' | 'voided'
  reviewed: boolean
  source: 'pin' | 'manual'
  correction_reason: string | null
  void_reason: string | null
  payroll_id: string | null
  shift_date: string
  hours: string
  needs_review: boolean
  auto_closed: boolean
}
