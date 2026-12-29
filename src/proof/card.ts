import { BASE_UNITS, type Certificate, type Kind } from './certificate'
import layout from './card-layout.json'

/*
 * Draws the 1200 x 630 social picture without a graphics library, in a few milliseconds.
 *
 * The artwork is drawn once, ahead of time (public/certificate/*.bin). Rows that never change are kept compressed and
 * copied as they are; rows that carry text are kept plain, the letters are laid over them from a sheet of pre-drawn
 * glyphs, and they are stored uncompressed. A PNG allows both in one stream.
 */
interface Segment {
  packed: boolean
  from: number
  to: number
  at: number
  size: number
  /** checksums of the packed rows, worked out ahead of time */
  adler?: number
}
type Glyph = [at: number, w: number, h: number, dx: number, dy: number, advance: number]
interface Face {
  size: number
  glyphs: Record<string, Glyph>
}
const { width: W, height: H } = layout
const FACES = layout.faces as unknown as Record<string, Face>
const SEGMENTS = layout.segments as unknown as Record<Kind, Segment[]>

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})
function chunk(type: string, ...parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(size + 12)
  const view = new DataView(out.buffer)
  view.setUint32(0, size)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  let at = 8
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  let c = 0xffffffff
  for (let i = 4; i < at; i++) c = CRC[(c ^ out[i]!) & 255]! ^ (c >>> 8)
  view.setUint32(at, (c ^ 0xffffffff) >>> 0)
  return out
}

const MOD = 65521
function adler(data: Uint8Array): number {
  let a = 1
  let b = 0
  for (let i = 0; i < data.length; ) {
    const end = Math.min(i + 5552, data.length)
    for (; i < end; i++) b += a += data[i]!
    a %= MOD
    b %= MOD
  }
  return ((b << 16) | a) >>> 0
}
/** The checksum of two runs of bytes from the checksum of each. */
function join(x: number, y: number, ySize: number): number {
  const a1 = x & 0xffff
  const b1 = x >>> 16
  const a2 = y & 0xffff
  const b2 = y >>> 16
  const a = (a1 + a2 - 1 + MOD) % MOD
  const b = (b1 + b2 + ((ySize % MOD) * ((a1 - 1 + MOD) % MOD))) % MOD
  return ((b << 16) | a) >>> 0
}

export interface Placed {
  face: string
  text: string
  /** left edge, or right edge when `end` is set */
  x: number
  /** baseline */
  y: number
  tone: number
  end?: boolean
}

export const knows = (face: string, text: string) => [...text].every((c) => c in FACES[face]!.glyphs)
export const widthOf = (face: string, text: string) => [...text].reduce((n, c) => n + (FACES[face]!.glyphs[c]?.[5] ?? 0), 0)

/** Cuts text into lines of at most `max`, after commas or anywhere. Nothing is dropped: the caller decides what is too much. */
function wrap(face: string, text: string, max: number, commas: boolean): string[] {
  const lines: string[] = ['']
  for (const c of commas ? text.split(/(?<=,)/) : text) {
    const last = lines.at(-1)!
    if (last && widthOf(face, last + c) > max) lines.push(c)
    else lines[lines.length - 1] = last + c
  }
  return lines
}

/** The largest amount face that fits on one line; the smallest one may take several. */
export function setAmount(amount: string): { face: string; lines: string[] } {
  const { faces, width, maxLines } = layout.amount
  const face = faces.find((f) => widthOf(f, amount) <= width) ?? faces.at(-1)!
  const tidy = wrap(face, amount, width, true)
  const lines = tidy.length <= maxLines && tidy.every((l) => widthOf(face, l) <= width) ? tidy : wrap(face, amount, width, false)
  if (lines.length <= maxLines) return { face, lines }
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = kept[maxLines - 1]!.slice(0, -2) + '…'
  return { face, lines: kept }
}

/** What is written on the picture, and where. */
export function compose(c: Certificate): Placed[] {
  const on = layout.on[c.kind]
  const { amount, unit, line, serial, url } = layout
  const { face, lines } = setAmount(c.amount)
  const step = Math.round(FACES[face]!.size * 0.97) // figures have no descenders, so lines can sit close
  // A symbol in a script the glyph sheet does not hold is replaced by the token's address, not by boxes.
  const short = `${c.token.slice(0, 6)}…${c.token.slice(-4)}`
  const drawable = knows(unit.face, c.unit) && widthOf(unit.face, c.unit) <= amount.width
  const name = drawable ? c.unit : `${c.unit.startsWith(BASE_UNITS) ? BASE_UNITS : 'tokens of'} ${short}`
  const id = serial.faces.find((f) => widthOf(f, c.id) <= serial.width) ?? serial.faces.at(-1)!
  const address = c.url.replace('https://', '')
  // An id long enough to reach the address leaves room only for the site's name.
  const room = url.x - serial.x - widthOf(id, c.id) - 40 >= widthOf(url.face, address)
  const etched = (p: Omit<Placed, 'tone'>): Placed[] => [
    { ...p, y: p.y + 1, tone: on.edge },
    { ...p, tone: on.etch },
  ]
  return [
    ...lines.map((text, i): Placed => ({ face, text, x: amount.x, y: amount.y - (lines.length - 1 - i) * step, tone: on.text })),
    { face: unit.face, text: name, x: unit.x, y: unit.y, tone: on.text },
    { face: line.face, text: c.line, x: line.x, y: line.y, tone: on.soft },
    ...etched({ face: id, text: c.id, x: serial.x, y: serial.y }),
    ...etched({ face: url.face, text: room ? address : address.split('/')[0]!, x: url.x, y: url.y, end: true }),
  ]
}

function lay(rows: Uint8Array, from: number, to: number, sheet: Uint8Array, p: Placed) {
  const { glyphs } = FACES[p.face]!
  let pen = p.end ? p.x - widthOf(p.face, p.text) : p.x
  for (const c of p.text) {
    const g = glyphs[c]
    if (!g) continue
    const [at, w, h, dx, dy, advance] = g
    const left = Math.round(pen + dx)
    for (let y = 0; y < h; y++) {
      const row = p.y + dy + y
      if (row < from || row >= to) continue
      const base = (row - from) * (W + 1) + 1
      for (let x = 0; x < w; x++) {
        const px = left + x
        const cover = sheet[at + y * w + x]!
        if (!cover || px < 0 || px >= W) continue
        rows[base + px] = rows[base + px]! + ((p.tone - rows[base + px]!) * cover) / 255
      }
    }
    pen += advance
  }
}

const NOTHING = new Uint8Array(0)
export async function composeCard(c: Certificate, asset: (path: string) => Promise<Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
  const [art, sheet] = await Promise.all([asset(`/certificate/${c.kind}.bin`), asset('/certificate/glyphs.bin')])
  const text = compose(c)
  const out: Uint8Array[] = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)]
  const head = new Uint8Array(13)
  new DataView(head.buffer).setUint32(0, W)
  new DataView(head.buffer).setUint32(4, H)
  head[8] = 8 // bits per sample; colour type 0 is grey, which is all the brand uses
  out.push(chunk('IHDR', head))
  let sum = 1
  let first: Uint8Array = Uint8Array.of(0x78, 0x01)
  for (const s of SEGMENTS[c.kind]) {
    const source = art.subarray(s.at, s.at + s.size)
    const plain = (s.to - s.from) * (W + 1)
    if (s.packed) {
      out.push(chunk('IDAT', first, source))
      sum = join(sum, s.adler!, plain)
    } else {
      const rows = new Uint8Array(plain) // each row starts with 0, "not filtered"
      for (let y = 0; y < s.to - s.from; y++) rows.set(source.subarray(y * W, (y + 1) * W), y * (W + 1) + 1)
      for (const p of text) lay(rows, s.from, s.to, sheet, p)
      const blocks: Uint8Array[] = [first]
      for (let i = 0; i < plain; i += 65535) {
        const n = Math.min(65535, plain - i)
        blocks.push(Uint8Array.of(0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255), rows.subarray(i, i + n))
      }
      out.push(chunk('IDAT', ...blocks))
      sum = join(sum, adler(rows), plain)
    }
    first = NOTHING
  }
  const tail = new Uint8Array(9)
  tail.set([1, 0, 0, 255, 255])
  new DataView(tail.buffer).setUint32(5, sum)
  out.push(chunk('IDAT', tail), chunk('IEND'))
  const png = new Uint8Array(out.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of out) {
    png.set(p, at)
    at += p.length
  }
  return png
}
