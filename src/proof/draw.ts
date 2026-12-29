import geometry from '../brand/mark-geometry.json'
import { NETWORK } from '../config/network'
import type { Certificate } from './certificate'
import { qr } from './qr'

/*
 * The certificate at full size, 2400 x 1260, for the downloaded picture. The page sets the same composition in HTML;
 * the measures below are the ones in proof.css, where 24 units are 1% of the width.
 */
export const SIZE = { width: 2400, height: 1260, band: 800 }
export interface Ink {
  text: string
  soft: string
  etch: string
  edge: string
  tile: string | null
  code: string
}
export const WIDE = '"XLock Wide"'
export const TEXT = '"Mona Sans Variable"'
type Ctx = CanvasRenderingContext2D

/** The largest size that fits on one line; the smallest may take several, broken after commas where there are any. */
export function fit(ctx: Ctx, text: string, font: (px: number) => string, sizes: number[], width: number): { px: number; lines: string[] } {
  for (const px of sizes) {
    ctx.font = font(px)
    if (ctx.measureText(text).width <= width) return { px, lines: [text] }
  }
  const px = sizes.at(-1)!
  const lines = ['']
  for (const c of text.includes(',') ? text.split(/(?<=,)/) : text) {
    const last = lines.at(-1)!
    if (last && ctx.measureText(last + c).width > width) lines.push(c)
    else lines[lines.length - 1] = last + c
  }
  return { px, lines }
}

export function drawMark(ctx: Ctx, x: number, y: number, height: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(height / 748, height / 748)
  for (const p of geometry.pieces) {
    ctx.save()
    if ('m' in p) ctx.transform(...((p.m as string).match(/-?[\d.]+/g)!.map(Number) as [number, number, number, number, number, number]))
    ctx.fill(new Path2D(p.d))
    ctx.restore()
  }
  ctx.restore()
}

export function drawCertificate(ctx: Ctx, c: Certificate, art: CanvasImageSource, steel: CanvasImageSource, ink: Ink) {
  const { width: W, height: H, band } = SIZE
  ctx.drawImage(art, 0, 0, W, band)
  ctx.drawImage(steel, 0, band, W, H - band)
  ctx.textBaseline = 'alphabetic'
  const put = (text: string, x: number, y: number, font: string, fill: string, max?: number) => {
    ctx.font = font
    ctx.fillStyle = fill
    ctx.fillText(text, x, y, max)
  }
  const etch = (text: string, x: number, y: number, font: string, max?: number) => {
    put(text, x, y + 2, font, ink.edge, max)
    put(text, x, y, font, ink.etch, max)
  }

  ctx.fillStyle = ink.text
  drawMark(ctx, 112, 92, 84)
  put('XLock', 194, 152, `600 50px ${WIDE}`, ink.text)
  put(c.title, 112, 292, `500 46px ${TEXT}`, ink.text)

  const amount = fit(ctx, c.amount, (px) => `300 ${px}px ${WIDE}`, [250, 216, 184, 154, 128, 106, 88, 72, 58], 1290)
  const step = amount.px * 1.1
  amount.lines.forEach((line, i) => put(line, 104, 580 - (amount.lines.length - 1 - i) * step, `300 ${amount.px}px ${WIDE}`, ink.text))
  const unit = fit(ctx, c.unit, (px) => `500 ${px}px ${TEXT}`, [64, 52, 42], 1290)
  put(unit.lines[0]!, 112, 702, `500 ${unit.px}px ${TEXT}`, ink.text)
  put(c.line, 112, 762, `400 40px ${TEXT}`, ink.soft)

  etch('Lock', 112, 886, `600 32px ${TEXT}`)
  const id = fit(ctx, c.id, (px) => `300 ${px}px ${WIDE}`, [220, 160, 116, 84, 60, 42, 28], 520)
  id.lines.forEach((line, i) => etch(line, 106, 1074 + i * id.px * 1.1, `300 ${id.px}px ${WIDE}`))
  etch(`${NETWORK.name}, chain ${NETWORK.chainId}`, 112, 1188, `400 32px ${TEXT}`)

  const rows: [string, string][] = [
    ['Token', c.token],
    ['Owner', c.owner],
    ['Contract', c.contract],
    ['Unlock', c.unlock],
    ['Record', c.url.replace('https://', '')],
  ]
  rows.forEach(([name, value], i) => {
    const y = 886 + i * 75.5
    etch(name, 720, y, `600 32px ${TEXT}`)
    etch(value, 906, y, `400 32px ${TEXT}`, 960)
  })

  const code = qr(c.url)
  const side = 320
  const [x, y] = [W - 124 - side, 870]
  if (ink.tile) {
    ctx.fillStyle = ink.tile
    ctx.fillRect(x - 44, y - 44, side + 88, side + 88)
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(side / code.size, side / code.size)
  ctx.fillStyle = ink.code
  ctx.fill(new Path2D(code.path))
  ctx.restore()
}
