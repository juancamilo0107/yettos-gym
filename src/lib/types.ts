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
