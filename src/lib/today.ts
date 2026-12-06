import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// "Hoy" en Colombia según el servidor, nunca la fecha del navegador.
let cache: { value: string; at: number } | null = null

export async function fetchToday(): Promise<string> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.value
  const { data, error } = await supabase.rpc('today_bogota')
  if (error) throw error
  cache = { value: data as string, at: Date.now() }
  return cache.value
}

export function useToday() {
  const [today, setToday] = useState<string | null>(cache?.value ?? null)
  useEffect(() => {
    fetchToday().then(setToday).catch(() => setToday(null))
  }, [])
  return today
}

/** Edad cumplida en años a una fecha dada (ambas en formato AAAA-MM-DD). */
export function ageOn(birth: string | null, today: string): number | null {
  if (!birth) return null
  const [by, bm, bd] = birth.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  let age = ty - by
  if (tm < bm || (tm === bm && td < bd)) age--
  return age
}
