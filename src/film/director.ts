import type { Shot, Studio } from './render'
import { between, KEYS, type Chapter } from './script'

/** Where each caption of the opened assembly sits relative to its part, in fractions of the window. */
const CAPTION: [number, number][] = [
  [-0.2, -0.05], [-0.22, 0.02], [0.05, -0.19], [-0.22, 0.04], [0.06, -0.2], [-0.2, 0.09], [0.07, -0.21], [0.02, 0.17],
]

/**
 * Reads the scroll position, works out the composition and asks for a frame only when something changed.
 * One loop, no timers, no tweens: the target is a pure function of scroll and the picture settles on it.
 */
export function direct(root: HTMLElement): () => void {
  const canvas = root.querySelector('canvas')!
  const still = root.querySelector<HTMLImageElement>('.stage-still')!
  const leaders = document.querySelector<SVGPathElement>('.leaders path')!
  const html = document.documentElement
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const chapters = [...document.querySelectorAll<HTMLElement>('[data-chapter]')]
  const captions = [...document.querySelectorAll<HTMLElement>('[data-part]')]
  const solids = [...document.querySelectorAll<HTMLElement>('[data-solid]')]

  let studio: Studio | null = null
  let dead = false
  let frame = 0
  let last = 0
  let keys = KEYS.wide
  let marks: number[] = [] // scroll position of every key
  let boxes: { el: HTMLElement; name: Chapter; top: number; travel: number }[] = []
  let solid: [number, number][] = []
  let [vw, vh] = [0, 0]
  let shown = -1 // position in the film, in keys
  let light = 0 // lights come up once, on the first frame
  let pointer = 0
  let pointerNow = 0
  let ratio = 1
  let moving = 1
  let slow = 0
  let settled = false

  const picture = (name: string) => `./film/${name}${keys === KEYS.tall ? '-tall' : ''}.webp`
  const rest = () => Math.min(window.devicePixelRatio || 1, vw < 760 ? 2 : 1.5, Math.sqrt(2_600_000 / (vw * vh)))
  const size = (r: number) => {
    if (r !== ratio || canvas.width !== Math.round(vw * r)) {
      ratio = r
      studio?.resize(vw, vh, r)
    }
  }

  function measure() {
    vw = root.clientWidth
    vh = root.clientHeight
    const y = window.scrollY
    keys = vw / vh < 0.9 ? KEYS.tall : KEYS.wide
    boxes = chapters.map((el) => {
      const r = el.getBoundingClientRect()
      return { el, name: el.dataset.chapter as Chapter, top: r.top + y, travel: Math.max(0, r.height - vh) }
    })
    solid = solids.map((el) => {
      const r = el.getBoundingClientRect()
      return [r.top + y, r.bottom + y]
    })
    const end = document.documentElement.scrollHeight - vh
    let floor = 0
    marks = keys.map(({ at: [name, f] }) => {
      const b = boxes.find((x) => x.name === name)
      const pos = b ? b.top + (f < 0 ? f * vh : f * b.travel) : 0
      return (floor = Math.max(floor, Math.min(end, pos)))
    })
    if (studio) studio.resize(vw, vh, ratio)
    ask(true)
  }

  /** Position in the film for a scroll position. */
  function place(y: number): number {
    if (y <= marks[0]!) return 0
    for (let i = 1; i < marks.length; i++) if (y < marks[i]!) return i - 1 + (y - marks[i - 1]!) / Math.max(1, marks[i]! - marks[i - 1]!)
    return marks.length - 1
  }
  const shotAt = (p: number): Shot => {
    const i = Math.min(keys.length - 2, Math.floor(p))
    return between(keys[i]!.shot, keys[i + 1]!.shot, p - i)
  }

  /** Text and header follow the real scroll position, never the damped one. */
  function page(y: number) {
    let name: Chapter = 'arrival'
    for (const b of boxes) {
      if (y >= b.top - vh * 0.5) name = b.name
      const near = y > b.top - vh * 1.2 && y < b.top + b.travel + vh * 1.2
      if (!near) continue
      const p = b.travel ? Math.min(1, Math.max(0, (y - b.top) / b.travel)) : 0
      b.el.style.setProperty('--p', p.toFixed(4))
      b.el.style.setProperty('--in', Math.min(1, Math.max(0, 1 - (b.top - y) / vh)).toFixed(4))
      b.el.style.setProperty('--out', Math.min(1, Math.max(0, (y - b.top - b.travel) / vh)).toFixed(4))
      if (b.name === 'commit') b.el.dataset.step = String(p < 0.3 ? 0 : p < 0.66 ? 1 : 2)
    }
    const portal = boxes.find((b) => b.name === 'portal')
    const paper = solid.some(([a, b]) => y + 40 >= a && y + 40 < b) || (!!portal && y > portal.top - vh * 0.5 && y < portal.top + portal.travel + vh)
    html.dataset.tone = paper ? 'light' : 'dark'
    html.dataset.scrolled = String(y > 8)
    if (root.dataset.scene !== name) {
      root.dataset.scene = name
      if (!still.hidden) still.src = picture(name)
    }
  }
  const covered = (y: number) => solid.length > 0 && y >= solid[0]![0] && y + vh <= solid[solid.length - 1]![1]

  function captionsAt(s: Shot, rested: boolean) {
    const on = !!studio && keys === KEYS.wide && s.open > 0.55 && vw >= 980
    root.dataset.open = String(on)
    if (!on) return
    let d = ''
    const show = Math.min(1, (s.open - 0.55) / 0.4)
    // The captions belong to a panel that scrolls in and out; the parts do not.
    const drift = captions[0]!.parentElement!.getBoundingClientRect().top
    captions.forEach((el, i) => {
      const [px, py] = studio!.locate(i)
      const [x, y] = [px * vw, py * vh]
      const [lx, ly] = [Math.min(vw - 230, x + CAPTION[i]![0] * vh), y + CAPTION[i]![1] * vh]
      el.style.transform = rested ? `translate(${Math.round(lx)}px, ${Math.round(ly - drift)}px)` : `translate(${lx.toFixed(1)}px, ${(ly - drift).toFixed(1)}px)`
      el.style.opacity = show.toFixed(3)
      // Captions on the left end at their line; the others hang from it.
      const [tx, ty] = CAPTION[i]![0] < 0 ? [lx + 10, ly + 12] : [lx, ly + (CAPTION[i]![1] < 0 ? 50 : -8)]
      d += `M${x.toFixed(1)} ${y.toFixed(1)}L${(x + (tx - x) * show).toFixed(1)} ${(y + (ty - y) * show).toFixed(1)}`
    })
    leaders.setAttribute('d', d)
    leaders.style.opacity = show.toFixed(3)
  }

  function tick(now: number) {
    frame = 0
    if (dead) return
    const y = window.scrollY
    page(y)
    if (!studio || document.hidden || covered(y)) {
      last = 0
      return
    }
    const dt = last ? Math.min(0.3, (now - last) / 1000) : 0.016
    // Too slow for two dozen frames in a row: draw fewer pixels while moving. A frame at rest is always full size.
    if (last && !settled) {
      slow += now - last > 26 ? 1 : now - last < 18 ? -0.5 : 0
      if (slow > 8 && moving > 0.5) [moving, slow] = [Math.max(0.5, moving - 0.2), 0]
      slow = Math.max(-20, slow)
    }
    last = now
    let target = place(y)
    if (calm.matches) {
      // No travel between compositions: each chapter holds its own.
      const name = root.dataset.scene
      target = keys.findIndex((k) => k.still && k.at[0] === name)
      shown = target
      light = 1
      pointerNow = 0
    } else {
      shown = shown < 0 ? target : shown + (target - shown) * (1 - Math.exp(-dt * 11))
      if (Math.abs(target - shown) < 0.0012) shown = target
      light = Math.min(1, light + dt / 1.5)
      pointerNow += (pointer - pointerNow) * (1 - Math.exp(-dt * 5))
      if (Math.abs(pointer - pointerNow) < 0.002) pointerNow = pointer
    }
    const s = shotAt(shown)
    // The pointer moves the lamp, never the object.
    s.cardAt += pointerNow * 0.16
    if (light < 1) {
      const e = 1 - (1 - light) ** 3
      s.card *= e
      s.key *= Math.min(1, e * 1.4)
      s.wall *= e
      s.sweep = Math.max(s.sweep, 1.1 * Math.sin(Math.PI * light))
      s.sweepAt = shown === 0 ? 0.75 - 1.5 * light : s.sweepAt
    }
    const done = shown === target && light === 1 && pointerNow === pointer
    size(done ? rest() : rest() * moving)
    settled = done
    studio.draw(s)
    captionsAt(s, done)
    if (!root.classList.contains('is-lit')) root.classList.add('is-lit')
    if (done) last = 0
    else ask()
  }
  function ask(_force = false) {
    if (!frame && !dead) frame = requestAnimationFrame(tick)
  }

  const onScroll = () => ask()
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || calm.matches || covered(window.scrollY)) return
    pointer = (e.clientX / vw) * 2 - 1
    ask()
  }
  // The flat mark stays until a still picture has really loaded.
  still.onload = () => root.classList.add('has-still')
  const fallBack = () => {
    root.classList.remove('is-lit')
    root.dataset.open = 'false'
    still.hidden = false
    still.src = picture(root.dataset.scene ?? 'arrival')
  }
  const lost = (e: Event) => {
    e.preventDefault()
    studio = null
    fallBack()
  }
  const back = () => start()
  async function start() {
    try {
      const { openStudio } = await import('./render')
      if (dead) return
      studio = openStudio(canvas)
    } catch {
      studio = null // the page stands on its own; only the picture is missing
    }
    if (dead) return void studio?.dispose()
    if (!studio) return fallBack()
    still.hidden = true
    root.classList.remove('has-still')
    canvas.width = 0
    measure()
  }

  const watch = new ResizeObserver(() => measure())
  watch.observe(document.body)
  watch.observe(root)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('pointermove', onPointer, { passive: true })
  document.addEventListener('visibilitychange', onScroll)
  calm.addEventListener('change', onScroll)
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', back)
  measure()
  start()

  return () => {
    dead = true
    cancelAnimationFrame(frame)
    watch.disconnect()
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('pointermove', onPointer)
    document.removeEventListener('visibilitychange', onScroll)
    calm.removeEventListener('change', onScroll)
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', back)
    studio?.dispose()
  }
}
