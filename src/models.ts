import { shade } from './Shapes'
import type { Batch } from './Shapes'

const DARK = 0x26272d, STEEL = 0x9aa0a8, CREAM = 0xf3ead6, GLASS = 0x2c3f4d, YELLOW = 0xffbe3d, RED = 0xdf3b30
const pair = (f: (side: number) => void) => { f(-1); f(1) }

/** The traffic that isn't going anywhere, from the delivery games. */
const windows = (b: Batch, w: number, l: number, y: number, h: number) => pair(s => { for (let z = -l / 2 + 0.6; z < l / 2 - 0.3; z += 1.15) b.box(GLASS, 0.06, h, 0.85, { x: s * w / 2, y, z }) })
export const TRAFFIC: { length: number; colours: number[]; build(b: Batch, c: number): void }[] = [
  { length: 4.2, colours: [0x5b8a9a, 0xb58a52, 0x7d9a62, 0x9a7fa6, 0xd8d2c4], build(b, c) {
    b.taper(c, 2.1, 0.75, 3.9, 1.98, 3.7, { y: 0.35 }).taper(GLASS, 1.86, 0.55, 2.3, 1.45, 1.45, { y: 1.1, z: -0.25 }).taper(c, 1.5, 0.14, 1.5, 1.25, 1.2, { y: 1.64, z: -0.25 })
    b.box(STEEL, 2, 0.2, 0.16, { y: 0.4, z: 1.97 }).box(STEEL, 2, 0.2, 0.16, { y: 0.4, z: -1.97 }).box(0x8a6b4c, 0.95, 0.4, 0.62, { x: 0.05, y: 1.8, z: -0.3, ry: 0.15 })
  } },
  { length: 9, colours: [0x3f8f86, 0x4b6fa5], build(b, c) {
    b.box(c, 2.6, 1.3, 8.6, { y: 0.5 }).box(CREAM, 2.6, 1.7, 8.5, { y: 1.8 }).taper(shade(CREAM, 0.96), 2.6, 0.22, 8.5, 2.2, 8, { y: 3.5 }); windows(b, 2.62, 8, 2.05, 0.95)
    b.box(GLASS, 2.3, 1.1, 0.08, { y: 1.8, z: 4.27 }).box(DARK, 1.7, 0.36, 0.1, { y: 3.05, z: 4.25 }).box(YELLOW, 1.2, 0.2, 0.12, { y: 3.13, z: 4.25 })
    for (const z of [-2.6, 0.4]) b.box(shade(CREAM, 0.8), 1.3, 0.14, 1.3, { y: 3.72, z })
    pair(s => b.box(c, 0.5, 0.02, 7.9, { x: s * 0.78, y: 3.72 }))
  } },
  { length: 5.6, colours: [0xf2b8c6, 0x9fd8d0], build(b, c) {
    b.taper(c, 2.3, 1, 5.3, 2.3, 5.3, { y: 0.45 }).box(CREAM, 2.3, 1.25, 3.7, { y: 1.45, z: -0.75 }).taper(GLASS, 2.2, 0.85, 1.3, 1.9, 0.8, { y: 1.45, z: 1.55 }).taper(c, 2.34, 0.2, 4.6, 2, 4.2, { y: 2.7, z: -0.35 })
    b.cone(0xd39a55, 0.55, 1.7, { y: 3.3, z: -0.1, rx: Math.PI / 2 }, 9).blob(0xfdf6e6, 0.68, { y: 3.4, z: -0.45 }).blob(0xf7cdd6, 0.5, { y: 3.55, z: -1 }).blob(0xfdf6e6, 0.3, { y: 3.62, z: -1.45 })
  } },
  { length: 7.4, colours: [0x5b7d4f, 0xc98a3c], build(b, c) {
    b.box(c, 2.5, 2.3, 1.7, { y: 0.55, z: 2.55 }).box(GLASS, 2.2, 0.85, 0.08, { y: 1.75, z: 3.4 }).taper(shade(CREAM, 0.88), 2.6, 2.6, 4.1, 2.2, 3.9, { y: 0.7, z: -0.4 })
    for (let i = 0; i < 4; i++) b.box(shade(CREAM, 0.7), 2.5, 2.62, 0.12, { y: 0.7, z: -2 + i * 1.1 })
    b.taper(c, 2.6, 1.9, 1.3, 2.3, 0.6, { y: 0.7, z: -2.95 }).box(YELLOW, 1.1, 0.12, 0.25, { y: 2.98, z: 2.2 })
  } },
]

/** Everybody's parcels from the delivery games. They were in the way, so somebody left them on the pavement. */
export function boxes(b: Batch) {
  const box = (x: number, y: number, z: number, size: number, ry: number, rz = 0) => {
    const h = size * 0.55, t = size * 0.17, at = { x, y, z, ry, rz }
    b.box(0xb98a57, size, h, size, at).box(YELLOW, t, h + 0.03, size + 0.03, at).box(YELLOW, size + 0.03, h + 0.025, t, at)
  }
  for (const z of [-1.5, 1.5]) for (let i = 0; i < 5; i++) b.box(shade(0x9a7550, 0.85 + (i % 2) * 0.2), 2.6, 0.12, 0.42, { y: 0.14, z: z + (i - 2) * 0.54 }).box(0x7b5a3c, 0.2, 0.14, 2.6, { x: (i - 2) * 0.55, z })
  box(0, 0.26, -1.45, 2.15, 0.02); box(0, 0.26, 1.45, 2.15, -0.06); box(0.08, 1.45, -1.2, 1.72, 0.2); box(-0.05, 1.45, 1.1, 1.66, -0.16); box(0.02, 2.4, -0.1, 1.36, 0.42); box(-0.3, 0, 3.9, 1.3, 0.7)
  b.box(RED, 0.08, 1.5, 0.08, { x: 0.9, z: -3.4 }).box(CREAM, 1.3, 0.8, 0.08, { x: 0.9, y: 1.1, z: -3.4 }).box(RED, 1.0, 0.16, 0.1, { x: 0.9, y: 1.5, z: -3.4 }).box(RED, 0.7, 0.1, 0.1, { x: 0.9, y: 1.28, z: -3.4 }) // sorry we missed you
}
