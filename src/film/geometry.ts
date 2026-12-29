import mark from '../brand/mark-geometry.json'

/*
 * Turns the flat outline of the mark into machined parts.
 * Outlines are used exactly as drawn. Each part gets a thickness, a 45 degree polished chamfer front and back,
 * and flanks. Units: the mark is 2 high, centred on the origin, y up, z towards the viewer.
 */
export const UNIT = 1 / 374
const CX = 264
const CY = 374
export const PIECES = ['bar', 'shackle-l', 'shackle-r', 'tl', 'tr', 'bl', 'br', 'key'] as const
/** Half thickness and forward offset of each part, in mark units. */
const DEPTH: Record<string, [number, number]> = { bar: [50, 0], 'shackle-l': [58, 0], 'shackle-r': [58, 0], tl: [82, 0], tr: [82, 0], bl: [82, 0], br: [82, 0], key: [82, 12] }
const CHAMFER = 5.5

type P = [number, number]

function arc(out: P[], x0: number, y0: number, r: number, large: number, sweep: number, x1: number, y1: number) {
  const dx = (x1 - x0) / 2
  const dy = (y1 - y0) / 2
  const d = Math.hypot(dx, dy)
  const R = Math.max(r, d)
  const h = Math.sqrt(Math.max(0, R * R - d * d)) * (large === sweep ? -1 : 1)
  const cx = (x0 + x1) / 2 - (h * dy) / d
  const cy = (y0 + y1) / 2 + (h * dx) / d
  const a0 = Math.atan2(y0 - cy, x0 - cx)
  let da = Math.atan2(y1 - cy, x1 - cx) - a0
  if (sweep && da < 0) da += 2 * Math.PI
  if (!sweep && da > 0) da -= 2 * Math.PI
  const n = Math.max(3, Math.ceil(Math.abs(da) / 0.16))
  for (let i = 1; i <= n; i++) out.push([cx + R * Math.cos(a0 + (da * i) / n), cy + R * Math.sin(a0 + (da * i) / n)])
}

function outline(d: string): P[] {
  const out: P[] = []
  const at = () => out[out.length - 1]!
  for (const [, c, args] of d.matchAll(/([MHVLAQZ])([^MHVLAQZ]*)/g)) {
    const v = (args!.match(/-?\d*\.?\d+/g) ?? []).map(Number) as number[]
    if (c === 'M' || c === 'L') out.push([v[0]!, v[1]!])
    else if (c === 'H') out.push([v[0]!, at()[1]])
    else if (c === 'V') out.push([at()[0], v[0]!])
    else if (c === 'A') arc(out, at()[0], at()[1], v[0]!, v[3]!, v[4]!, v[5]!, v[6]!)
    else if (c === 'Q') {
      const [x0, y0] = at()
      for (let i = 1; i <= 5; i++) {
        const t = i / 5
        const u = 1 - t
        out.push([u * u * x0 + 2 * u * t * v[0]! + t * t * v[2]!, u * u * y0 + 2 * u * t * v[1]! + t * t * v[3]!])
      }
    }
  }
  return out.filter((p, i) => Math.hypot(p[0] - out[(i + 1) % out.length]![0], p[1] - out[(i + 1) % out.length]![1]) > 0.05)
}

/** Ear clipping; the outlines are small and simple. Expects counter-clockwise order. */
function triangulate(p: P[]): number[] {
  const idx = p.map((_, i) => i)
  const tris: number[] = []
  const cross = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  let guard = 0
  while (idx.length > 3 && guard++ < 9000) {
    for (let i = 0; i < idx.length; i++) {
      const [ia, ib, ic] = [idx[(i + idx.length - 1) % idx.length]!, idx[i]!, idx[(i + 1) % idx.length]!]
      const [a, b, c] = [p[ia]!, p[ib]!, p[ic]!]
      if (cross(a, b, c) <= 1e-9) continue
      if (idx.some((k) => k !== ia && k !== ib && k !== ic && cross(a, b, p[k]!) >= 0 && cross(b, c, p[k]!) >= 0 && cross(c, a, p[k]!) >= 0)) continue
      tris.push(ia, ib, ic)
      idx.splice(i, 1)
      break
    }
  }
  tris.push(idx[0]!, idx[1]!, idx[2]!)
  return tris
}

export interface Mesh {
  /** position 3, normal 3, material 1 (0 face, 1 chamfer, 2 flank, 3 pin), part 1 */
  data: Float32Array
  count: number
  /** centre and half size of every part at rest, and the solid core used to occlude light */
  boxes: { c: [number, number, number]; h: [number, number, number]; core: [number, number, number, number] }[]
  /** distance to the outline inside the parts, for the engraved line */
  field: { data: Float32Array; w: number; h: number }
}

export function buildMesh(): Mesh {
  const v: number[] = []
  const boxes: Mesh['boxes'] = []
  const loops: P[][] = []
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, m: number, part: number) => v.push(x, y, z, nx, ny, nz, m, part)

  mark.pieces.forEach((piece, part) => {
    const mirrored = 'm' in piece && !!piece.m
    let loop = outline(piece.d).map(([x, y]): P => [((mirrored ? 528 - x : x) - CX) * UNIT, (CY - y) * UNIT])
    const area = loop.reduce((s, p, i) => { const q = loop[(i + 1) % loop.length]!; return s + p[0] * q[1] - q[0] * p[1] }, 0)
    if (area < 0) loop = loop.reverse()
    loops.push(loop)
    const n = loop.length
    const edge = loop.map((p, i): P => {
      const q = loop[(i + 1) % n]!
      const l = Math.hypot(q[0] - p[0], q[1] - p[1])
      return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]
    })
    const [half, forward] = DEPTH[piece.id]!
    const [H, F, B] = [half * UNIT, forward * UNIT, CHAMFER * UNIT]
    const inset = loop.map((p, i): P => {
      const a = edge[(i + n - 1) % n]!
      const b = edge[i]!
      const k = B / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1])
      return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k]
    })
    /** Normal of edge i at its start or end, smoothed across gentle turns only. */
    const normal = (i: number, end: boolean): P => {
      const me = edge[i]!
      const other = edge[end ? (i + 1) % n : (i + n - 1) % n]!
      if (me[0] * other[0] + me[1] * other[1] < 0.9) return me
      const l = Math.hypot(me[0] + other[0], me[1] + other[1])
      return [(me[0] + other[0]) / l, (me[1] + other[1]) / l]
    }
    const rings: { a: P[]; za: number; b: P[]; zb: number; tilt: number; m: number }[] = [
      { a: inset, za: F + H, b: loop, zb: F + H - B, tilt: Math.SQRT1_2, m: 1 },
      { a: loop, za: F + H - B, b: loop, zb: F - H + B, tilt: 0, m: 2 },
      { a: loop, za: F - H + B, b: inset, zb: F - H, tilt: -Math.SQRT1_2, m: 1 },
    ]
    for (const r of rings)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const k = r.tilt ? Math.SQRT1_2 : 1
        const [n0, n1] = [normal(i, false), normal(i, true)]
        const quad = [
          [r.a[i]!, r.za, n0], [r.b[i]!, r.zb, n0], [r.b[j]!, r.zb, n1],
          [r.a[i]!, r.za, n0], [r.b[j]!, r.zb, n1], [r.a[j]!, r.za, n1],
        ] as [P, number, P][]
        for (const [p, z, nn] of quad) push(p[0], p[1], z, nn[0] * k, nn[1] * k, r.tilt, r.m, part)
      }
    const tri = triangulate(inset)
    for (const i of tri) push(inset[i]![0], inset[i]![1], F + H, 0, 0, 1, 0, part)
    for (let t = 0; t < tri.length; t += 3) for (const i of [tri[t]!, tri[t + 2]!, tri[t + 1]!]) push(inset[i]![0], inset[i]![1], F - H, 0, 0, -1, 0, part)
    const xs = loop.map((p) => p[0])
    const ys = loop.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    // Corners that are cut away for a neighbour are left out of the core.
    const [w, t] = [x1 - x0, y1 - y0]
    const left = part === 1 || part === 3 || part === 5
    const core: [number, number, number, number] = part === 0 || part === 7 ? [x0, x1, y0, y1] : part < 3 ? [x0, x1, y0, y1 - 58 * UNIT] : [left ? x0 : x0 + 13 * UNIT, left ? x1 - 13 * UNIT : x1, part < 5 ? y0 + 16 * UNIT : y0, part < 5 ? y1 : y1 - 18 * UNIT]
    boxes.push({ c: [x0 + w / 2, y0 + t / 2, F], h: [w / 2, t / 2, H], core })
  })

  // Locating pins. They sit flush inside the parts and only show while the assembly is open.
  // Each is a unit cylinder along +x, placed by the renderer.
  const N = 20
  for (let i = 0; i < N; i++) {
    const [a, b] = [(i / N) * 2 * Math.PI, ((i + 1) / N) * 2 * Math.PI]
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
    const q: [number, number, number, number, number, number][] = [
      [0, ca, sa, 0, ca, sa], [0.93, ca, sa, 0, ca, sa], [0.93, cb, sb, 0, cb, sb], [0, ca, sa, 0, ca, sa], [0.93, cb, sb, 0, cb, sb], [0, cb, sb, 0, cb, sb],
      [0.93, ca, sa, 0.7, ca * 0.7, sa * 0.7], [1, ca * 0.7, sa * 0.7, 0.7, ca * 0.7, sa * 0.7], [1, cb * 0.7, sb * 0.7, 0.7, cb * 0.7, sb * 0.7],
      [0.93, ca, sa, 0.7, ca * 0.7, sa * 0.7], [1, cb * 0.7, sb * 0.7, 0.7, cb * 0.7, sb * 0.7], [0.93, cb, sb, 0.7, cb * 0.7, sb * 0.7],
      [1, 0, 0, 1, 0, 0], [1, cb * 0.7, sb * 0.7, 1, 0, 0], [1, ca * 0.7, sa * 0.7, 1, 0, 0],
    ]
    for (const [x, y, z, nx, ny, nz] of q) push(x, y, z, nx, ny, nz, 3, 8)
  }

  const [w, h] = [352, 499]
  const field = new Float32Array(w * h)
  // Start, direction and inverse squared length of every edge, flat, so the loop below stays quick.
  const edges = loops.map((l) => Float64Array.from(l.flatMap((p, i) => {
    const q = l[(i + 1) % l.length]!
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]]
    return [p[0], p[1], ex, ey, 1 / (ex * ex + ey * ey)]
  })))
  for (let y = 0; y < h; y++)
    // The mark is symmetrical, so one half is worked out and the other mirrored.
    for (let x = 0; x < w / 2; x++) {
      const px = (((x + 0.5) / w) * 528 - CX) * UNIT
      const py = (CY - ((y + 0.5) / h) * 748) * UNIT
      let best = 40 * UNIT
      let sign = -1
      for (let part = 0; part < loops.length && sign < 0; part++) {
        const box = boxes[part]!
        if (Math.abs(px - box.c[0]) > box.h[0] + 0.02 || Math.abs(py - box.c[1]) > box.h[1] + 0.02) continue
        const e = edges[part]!
        let near = 81
        let inside = -1
        for (let i = 0; i < e.length; i += 5) {
          const [dx, dy, ex, ey] = [px - e[i]!, py - e[i + 1]!, e[i + 2]!, e[i + 3]!]
          let t = (dx * ex + dy * ey) * e[i + 4]!
          t = t < 0 ? 0 : t > 1 ? 1 : t
          const [rx, ry] = [dx - ex * t, dy - ey * t]
          const d = rx * rx + ry * ry
          if (d < near) near = d
          if (dy < 0 !== ey - dy > 0 && dx < (ex * dy) / ey) inside = -inside
        }
        near = Math.sqrt(near)
        if (inside > 0 || near < best) [best, sign] = [near, inside]
      }
      field[y * w + x] = field[y * w + w - 1 - x] = (sign * best) / UNIT
    }
  return { data: new Float32Array(v), count: v.length / 8, boxes, field: { data: field, w, h } }
}
