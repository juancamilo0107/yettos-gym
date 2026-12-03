import { useState } from 'react'

// Muestra public/logo.png si existe; si no, un espacio reservado con las iniciales.
export function Logo({ size = 40 }: { size?: number }) {
  const [failed, setFailed] = useState(false)
  if (!failed) {
    return (
      <img
        src={`${import.meta.env.BASE_URL}logo.png`}
        alt="Yettos Gym"
        width={size}
        height={size}
        className="shrink-0 rounded-lg object-contain"
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-lg border border-line bg-card-2 font-display font-bold text-accent"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      aria-label="Yettos Gym"
    >
      YG
    </div>
  )
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Logo size={compact ? 34 : 40} />
      <div className="leading-none">
        <div className="font-display text-xl font-bold tracking-wide text-silver uppercase">Yettos Gym</div>
        {!compact && <div className="mt-1 text-xs tracking-wider text-muted uppercase">Salud y Vida</div>}
      </div>
    </div>
  )
}
