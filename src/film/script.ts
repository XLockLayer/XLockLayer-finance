import type { Shot } from './render'

/*
 * The storyboard. Every composition belongs to a scroll position: `at` is a chapter and how far through it the page
 * is (0 its top has reached the top of the window, 1 its end is about to leave, below 0 still arriving, in windows).
 * The picture is a pure function of the scroll position, so scrolling back plays the same film backwards.
 */
export type Chapter = 'arrival' | 'material' | 'record' | 'commit' | 'burn' | 'portal' | 'closing'
export interface Key {
  at: [Chapter, number]
  shot: Shot
  /** the composition shown for this chapter when motion is reduced, and as the fallback picture */
  still?: boolean
}

const KEY_Y = -0.417
const BASE: Shot = {
  yaw: 0, pitch: 0, roll: 0, dist: 6, at: [0, 0, 0], shift: [0, 0], fov: 0.42, open: 0, turn: 0, out: 0, gone: 0, black: 0,
  key: 1, card: 1, rim: 1, sweep: 0, sweepAt: 0, cardAt: 0.24, shade: 0, wall: 0.8, wallAt: [0.5, 0.6], lift: 0, floor: [-0.2, -0.1], side: [-0.2, -0.1],
}
type Part = Partial<Shot>
/** Each entry: position, composition on wide windows, what differs on tall ones, whether it is the still. */
const BOARD: [Chapter, number, Part, Part, boolean?][] = [
  ['arrival', 0, { yaw: -0.46, pitch: -0.1, dist: 6.9, shift: [0, 0.095], cardAt: 0.3, card: 1.15, key: 1.5, wall: 1.05, wallAt: [0.5, 0.68], floor: [0.24, 0.5] }, { dist: 9.6, shift: [0, 0.165], wallAt: [0.5, 0.68], floor: [0.46, 0.62] }, true],
  ['material', -0.45, { yaw: -0.6, pitch: 0.1, dist: 3.6, at: [0.1, -0.1, 0.1], shift: [0.16, 0.02], sweep: 0.5, sweepAt: -0.5, wall: 0.5, floor: [0, 0.3], side: [0.1, 0.45] }, { dist: 5, shift: [0, 0.14], floor: [0.5, 0.68], side: [-0.2, -0.1] }],
  ['material', 0.1, { yaw: -0.72, pitch: 0.34, dist: 2.05, at: [0.16, -0.36, 0.2], shift: [0.24, 0.02], roll: 0.1, sweep: 0.9, sweepAt: -0.24, card: 0.85, wall: 0.25, side: [0.24, 0.62] }, { dist: 2.9, shift: [0.05, 0.2], at: [0.08, -0.36, 0.2], floor: [0.52, 0.7], side: [-0.2, -0.1] }, true],
  ['material', 1, { yaw: -0.82, pitch: 0.3, dist: 2.3, at: [0.16, -0.34, 0.2], shift: [0.24, 0.02], roll: 0.07, sweep: 0.9, sweepAt: 0.2, card: 0.85, wall: 0.25, side: [0.24, 0.62] }, { dist: 3.1, shift: [0.05, 0.2], at: [0.08, -0.36, 0.2], floor: [0.52, 0.7], side: [-0.2, -0.1] }],
  ['record', -0.3, { yaw: -0.86, pitch: 0.24, dist: 7, open: 0.12, shift: [0.08, 0], wall: 0.6, wallAt: [0.55, 0.5] }, { dist: 12, yaw: -0.7, pitch: 0.4, shift: [0, 0.2], floor: [0.46, 0.6] }],
  ['record', 0.3, { yaw: -1.02, pitch: 0.3, dist: 10, at: [0, -0.05, 0.1], shift: [0.08, 0.01], open: 1, wall: 0.95, wallAt: [0.56, 0.5] }, { yaw: -0.66, pitch: 0.6, dist: 24, shift: [0, 0.23], floor: [0.46, 0.58] }, true],
  ['record', 0.88, { yaw: -0.96, pitch: 0.27, dist: 9.8, at: [0, -0.05, 0.1], shift: [0.08, 0.01], open: 1, wall: 0.95, wallAt: [0.56, 0.5] }, { yaw: -0.58, pitch: 0.56, dist: 23.5, shift: [0, 0.23], floor: [0.46, 0.58] }],
  ['commit', -0.15, { yaw: 0.5, pitch: 0.16, dist: 6.6, open: 0, out: 1, turn: 1, shift: [0.17, 0], wallAt: [0.66, 0.55] }, { dist: 11, shift: [0, 0.2], wallAt: [0.5, 0.7], floor: [0.5, 0.62] }],
  ['commit', 0.3, { yaw: 0.52, pitch: 0.16, dist: 6, out: 1, turn: 0.95, shift: [0.17, 0], wallAt: [0.66, 0.55] }, { dist: 10.6, shift: [0, 0.2], wallAt: [0.5, 0.7], floor: [0.5, 0.62] }],
  ['commit', 0.55, { yaw: 0.44, pitch: 0.12, dist: 5.7, out: 1, turn: 0, shift: [0.17, 0], wallAt: [0.66, 0.55], sweep: 0.4, sweepAt: 0.5 }, { dist: 10.4, shift: [0, 0.2], wallAt: [0.5, 0.7], floor: [0.5, 0.62] }],
  ['commit', 0.72, { yaw: 0.36, pitch: 0.08, dist: 5.5, out: 0, turn: 0, shift: [0.17, 0], wallAt: [0.66, 0.55], sweep: 1, sweepAt: 0.1, cardAt: 0.3 }, { dist: 10.2, shift: [0, 0.2], wallAt: [0.5, 0.7], floor: [0.5, 0.62] }, true],
  ['commit', 1, { yaw: 0.3, pitch: 0.06, dist: 5.4, out: 0, shift: [0.17, 0], wallAt: [0.66, 0.55], sweep: 0.5, sweepAt: -0.5 }, { dist: 10.1, shift: [0, 0.2], wallAt: [0.5, 0.7], floor: [0.5, 0.62] }],
  ['burn', 0, { yaw: 0.34, pitch: 0.1, dist: 4.9, at: [0, -0.12, 0], shift: [0.18, 0.02], black: 1, gone: 0.34, card: 0.7, key: 2.6, rim: 2.6, cardAt: 0.42, wall: 0.16, wallAt: [0.66, 0.5], side: [0.1, 0.55] }, { dist: 8.8, shift: [0, 0.17], at: [0, -0.05, 0], wallAt: [0.5, 0.7], floor: [0.4, 0.56], side: [-0.2, -0.1] }, true],
  ['burn', 1, { yaw: 0.2, pitch: 0.06, dist: 4.7, at: [0, -0.2, 0], shift: [0.15, 0], black: 1, gone: 1, card: 0.5, key: 2.6, rim: 2.8, cardAt: 0.42, wall: 0.1, wallAt: [0.62, 0.5], side: [0.1, 0.55] }, { dist: 8.2, shift: [0, 0.17], at: [0, -0.1, 0], floor: [0.4, 0.56], side: [-0.2, -0.1] }],
  ['portal', -0.62, { yaw: 0, dist: 3.6, at: [0, KEY_Y, 0], black: 1, gone: 1, card: 0.3, key: 1, rim: 1.6, shade: 0.3, lift: 0.22, wall: 0.1, wallAt: [0.5, 0.5] }, { dist: 5, shift: [0, 0.04] }],
  ['portal', -0.26, { yaw: 0, dist: 0.44, at: [0, KEY_Y, 0], black: 1, gone: 1, card: 0, key: 0, rim: 0, shade: 1, lift: 1, wall: 0 }, {}, true],
  ['closing', -1, { yaw: 0.66, pitch: -0.24, dist: 6.4, at: [0, 0, 0], shift: [0, 0.1], card: 0.6, key: 1.6, sweep: 0.8, sweepAt: 0.7, wall: 0.5, wallAt: [0.5, 0.75], floor: [0.24, 0.6] }, { dist: 9, shift: [0, 0.16] }],
  ['closing', 1, { yaw: 0.44, pitch: -0.2, dist: 6.3, at: [0, 0, 0], shift: [0, 0.1], card: 0.9, key: 1.6, cardAt: 0.34, sweep: 0.8, sweepAt: -0.3, wall: 0.8, wallAt: [0.5, 0.75], floor: [0.3, 0.62] }, { dist: 9.8, shift: [0, 0.13], floor: [0.4, 0.56] }, true],
]
const board = (tall: boolean): Key[] => BOARD.map(([c, f, wide, narrow, still]) => ({ at: [c, f], still, shot: { ...BASE, ...wide, ...(tall ? narrow : null) } }))
export const KEYS = { wide: board(false), tall: board(true) }

const ease = (t: number) => t * t * (3 - 2 * t)
/** The composition between two keys. Distance changes by ratio, so a long dolly keeps an even pace. */
export function between(a: Shot, b: Shot, t: number): Shot {
  const e = ease(Math.min(1, Math.max(0, t)))
  const out = {} as Record<string, unknown>
  for (const k of Object.keys(a) as (keyof Shot)[]) {
    const [x, y] = [a[k], b[k]]
    out[k] = Array.isArray(x) ? x.map((v, i) => v + ((y as number[])[i]! - v) * e) : k === 'dist' ? Math.exp(Math.log(x as number) + (Math.log(y as number) - Math.log(x as number)) * e) : (x as number) + ((y as number) - (x as number)) * e
  }
  return out as unknown as Shot
}
