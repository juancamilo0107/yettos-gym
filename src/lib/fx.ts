/**
 * Efecto de luz y relieve: al pasar el mouse (o el dedo) sobre un elemento con la clase
 * `fx`, una luz suave sigue al puntero y la tarjeta se inclina un poco, como en 3D.
 * Un solo escuchador para toda la app; las tarjetas grandes casi no se inclinan.
 */
export function initFx() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
  let current: HTMLElement | null = null
  let frame = 0
  let last: PointerEvent | null = null

  function reset(el: HTMLElement) {
    el.style.setProperty('--rx', '0deg')
    el.style.setProperty('--ry', '0deg')
    el.classList.remove('fx-on')
  }

  function apply() {
    frame = 0
    const e = last
    if (!e) return
    const target = (e.target as Element | null)?.closest?.('.fx') as HTMLElement | null
    if (current && current !== target) reset(current)
    current = target
    if (!target) return
    const r = target.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    target.style.setProperty('--mx', `${x}px`)
    target.style.setProperty('--my', `${y}px`)
    target.classList.add('fx-on')
    if (reduce.matches || target.classList.contains('fx-flat')) return
    // Inclinación máxima de 5° en tarjetas pequeñas; menos mientras más grande.
    const max = 5 * Math.min(1, 320 / Math.max(r.width, r.height))
    const px = x / r.width - 0.5
    const py = y / r.height - 0.5
    target.style.setProperty('--rx', `${(-py * max).toFixed(2)}deg`)
    target.style.setProperty('--ry', `${(px * max).toFixed(2)}deg`)
  }

  function move(e: PointerEvent) {
    last = e
    if (!frame) frame = requestAnimationFrame(apply)
  }

  function leave() {
    if (current) reset(current)
    current = null
  }

  window.addEventListener('pointermove', move, { passive: true })
  window.addEventListener('pointerdown', move, { passive: true })
  // En el celular la luz se apaga al soltar el dedo.
  window.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') setTimeout(leave, 350) }, { passive: true })
  window.addEventListener('pointercancel', leave, { passive: true })
  document.addEventListener('pointerleave', leave)
  window.addEventListener('scroll', () => { if (last?.pointerType !== 'mouse') leave() }, { passive: true })
}
