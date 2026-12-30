import { BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { roundel } from './roundel'
import { Batch, flat, shade } from './Shapes'
import type { Colour, Place } from './Shapes'
import type { Model, Truck, TruckDef } from './game/Truck'

const DARK = 0x26272d, BLACK = 0x15161a, CHROME = 0xd3d8dd, STEEL = 0x8f959d, CREAM = 0xf3ead6, YELLOW = 0xffbe3d, AMBER = 0xff9d2e, SMOKE = 0x223240, LEATHER = 0x8a5533, FRAME = 0x33343c, WOOD = 0x9a7550
const BODY = 0xffffff // in the painted parts, white is whatever colour the truck is

type V = [x: number, y: number, z: number]
type Keys = number | [at: number, value: number][]
type Line = (at: number) => number
const pair = (f: (side: number) => void) => { f(-1); f(1) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n))
/** A smooth line through some points that never overshoots them. */
function line(keys: Keys): Line {
  if (typeof keys === 'number') return () => keys
  const n = keys.length, d = keys.slice(1).map(([x, y], i) => (y - keys[i][1]) / (x - keys[i][0]))
  const m = keys.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]))
  return at => {
    if (at <= keys[0][0]) return keys[0][1]
    if (at >= keys[n - 1][0]) return keys[n - 1][1]
    const i = keys.findIndex(([x]) => x > at) - 1, w = keys[i + 1][0] - keys[i][0], t = (at - keys[i][0]) / w, u = 1 - t
    return keys[i][1] * (1 + 2 * t) * u * u + m[i] * w * t * u * u + keys[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * w * t * t * u
  }
}

/** A cab, a bonnet or a sleeper: a box with round corners, whose sides are drawn from the ground up. Each line is a distance at a height (m). */
interface Shell {
  y: [bottom: number, top: number]
  /** Half the width, and where the back and front are. */
  wide: Keys; back: Keys; front: Keys
  /** How round the corners are, seen from above, and the edge of the roof. */
  corner: number; dome: number
  /** Heights of the windscreen and the back window. `sides` are the windows in the doors, from back to front. */
  screen?: [number, number]; rear?: [number, number]; sides?: { z: [number, number]; y: [number, number] }[]
  /** Windows need something behind them: how high the floor is. */
  floor?: number
}

/** Everything that goes into one part of a truck, sorted by what it is made of. */
class Kit {
  /** Painted, matt, shiny, and see-through. */
  paint = new Batch(); trim = new Batch(); shine = new Batch(); glass = new Batch()
  head = new Batch(); tail = new Batch()
  badges: { p: number[]; uv: number[] } = { p: [], uv: [] }
  signs: { p: number[]; uv: number[] } = { p: [], uv: [] }
  private wide!: Line; private front!: Line; private middle: V = [0, 0, 0]

  shell(l: Shell, to = this.paint, colour: Colour = BODY) {
    const wide = this.wide = line(l.wide), back = line(l.back), front = this.front = line(l.front), [y0, y1] = l.y, wall = y1 - l.dome, windows = l.sides ?? []
    this.middle = [0, (y0 + y1) / 2, (back(y0) + front(y0)) / 2]
    const marks = [...new Set([y0, wall, ...l.screen ?? [], ...l.rear ?? [], ...windows.flatMap(w => w.y)])], ys = [...marks, ...steps(y0, wall, 16).filter(y => marks.every(m => Math.abs(m - y) > 0.03))].sort((a, b) => a - b)
    const cuts = [...new Set(windows.flatMap(w => w.z))].sort((a, b) => b - a), ARC = 6, FRONT = 3
    // Each ring goes from the middle of the front, round the driver's left, to the middle of the back.
    const ring = (y: number, inset: number, at = y): V[] => {
      const w = wide(y) - inset, b = back(y) + inset, f = front(y) - inset, r = Math.max(0.02, l.corner - inset * 0.6), side = (z: number) => Math.min(f - r, Math.max(b + r, z))
      return [...steps(0, w - r, FRONT).slice(0, -1).map((x): V => [x, at, f]), ...steps(0, Math.PI / 2, ARC).map((a): V => [w - r + Math.sin(a) * r, at, f - r + Math.cos(a) * r]),
        ...cuts.map((z): V => [w, at, side(z)]), ...steps(Math.PI / 2, Math.PI, ARC).map((a): V => [w - r + Math.sin(a) * r, at, b + r + Math.cos(a) * r]), ...steps(w - r, 0, FRONT).slice(1).map((x): V => [x, at, b])]
    }
    const dome = steps(0, Math.PI / 2, 5).slice(1).map(t => ring(wall, l.dome * (1 - Math.cos(t)), wall + l.dome * Math.sin(t))), flat = (r: V[]): V[] => r.map(([, y]) => [0, y, this.middle[2]])
    const rings = [flat(ring(y0, 0)), ...ys.map(y => ring(y, 0)), ...dome, flat(dome[dome.length - 1])], last = rings[1].length - 1, firstCut = FRONT + ARC
    const within = (r: [number, number] | undefined, v: number) => !!r && v > r[0] && v < r[1]
    this.skin(rings, (k, j) => {
      const y = k > 0 && k < ys.length ? (ys[k - 1] + ys[k]) / 2 : NaN, z = (rings[k][j][2] + rings[k][j + 1][2]) / 2
      const glazed = within(l.screen, y) && j < FRONT + ARC - 2 || within(l.rear, y) && j >= last - FRONT || j >= firstCut && j <= firstCut + cuts.length && windows.some(w => within(w.y, y) && within(w.z, z))
      return glazed ? [this.glass, SMOKE] : [to, colour]
    })
    if (l.floor !== undefined) { // the inside, seen through the windows
      const { floor } = l, inner = [...steps(floor, wall, 6).map(y => ring(y, 0.05)), ring(wall, 0.08, wall + l.dome * 0.5)]
      this.skin([flat(inner[0]), ...inner, flat(inner[inner.length - 1])].map(r => r.slice().reverse()), k => [this.trim, k ? FRAME : BLACK])
    }
    // Black rubber round the glass.
    for (const { z: [a, b], y: [lo, hi] } of windows) this.onSide([[a, lo], [a, hi], [Math.min(b, front(hi) - l.corner), hi], [Math.min(b, front(lo) - l.corner), lo], [a, lo]], 0.045)
    if (l.screen) for (const y of l.screen) { const w = wide(y) - l.corner; this.onFront([[-w, y], [w, y]], 0.045) }
    return this
  }
  /** Joins rings of points into a surface, on both sides of the truck. */
  private skin(rings: V[][], pick: (k: number, j: number) => [Batch, Colour]) {
    const lots = new Map<Batch, Map<Colour, number[]>>()
    const lot = ([b, c]: [Batch, Colour]) => { let m = lots.get(b); if (!m) lots.set(b, m = new Map()); let p = m.get(c); if (!p) m.set(c, p = []); return p }
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < rings[k].length - 1; j++) {
      const a = rings[k][j], b = rings[k][j + 1], c = rings[k + 1][j + 1], d = rings[k + 1][j], p = lot(pick(k, j))
      for (const [q, r, s] of [[a, b, c], [a, c, d]]) { p.push(...q, ...r, ...s); p.push(-q[0], q[1], q[2], -s[0], s[1], s[2], -r[0], r[1], r[2]) }
    }
    for (const [b, m] of lots) for (const [c, p] of m) b.add(solid(p), c)
  }
  /** Follows the last shell. A strip of paint, rubber or a gap between panels, through [z, y] on both sides. */
  onSide(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, lift = 0.01) { for (const s of [-1, 1]) this.strip(path, wide, (z, y) => [s * (this.wide(y) + lift), y, z], b, colour); return this }
  /** The same across the front, through [x, y]. */
  onFront(path: [number, number][], wide: number, b = this.trim, colour: Colour = BLACK, lift = 0.01) { this.strip(path, wide, (x, y) => [x, y, this.front(y) + lift], b, colour); return this }
  private strip(path: [number, number][], wide: number, at: (u: number, v: number) => V, b: Batch, colour: Colour) {
    const fine = path.flatMap(([u, v], i) => { if (!i) return [[u, v]]; const [a, c] = path[i - 1], n = Math.max(1, Math.ceil(Math.hypot(u - a, v - c) / 0.12)); return steps(0, 1, n).slice(1).map(t => [mix(a, u, t), mix(c, v, t)]) })
    const rows = fine.map(([u, v], i) => { const [a, c] = fine[Math.max(0, i - 1)], [e, f] = fine[Math.min(fine.length - 1, i + 1)], l = Math.hypot(e - a, f - c) || 1; return steps(-wide / 2, wide / 2, 1).map(o => at(u - (f - c) / l * o, v + (e - a) / l * o)) })
    b.add(sheet(rows, this.middle), colour)
  }
  /** Gaps round the doors, and handles. */
  doors(back: number, front: number, foot: number, top: number, handle: Colour = CHROME) {
    const r = 0.07
    this.onSide([[back, top], [back, foot + r], [back + r, foot], [front - r, foot], [front, foot + r], [front, top]], 0.022)
    pair(s => this.soft(this.shine, handle, 0.045, 0.05, 0.22, { x: s * (this.wide(top - 0.14) + 0.02), y: top - 0.14, z: back + 0.18 }))
    return this
  }
  /** A white circle for the number, lying on a flat roof (read from behind) or on both doors. */
  onRoof(z: number, y: number, r: number) { return this.patch((u, v) => [-u * r, y, z + v * r]) }
  onDoor(z: number, y: number, r: number, x?: number) { pair(s => this.patch((u, v) => [s * ((x ?? this.wide(y + v * r)) + 0.016), y + v * r, z - s * u * r])); return this }
  private patch(at: (u: number, v: number) => V, { p, uv } = this.badges) { const n = 4; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { p.push(...at(a / n * 2 - 1, b / n * 2 - 1)); uv.push(a / n, b / n) } return this }
  /** Lettering along both sides. */
  sign(z: number, y: number, w: number, h: number, x: number) { pair(s => this.patch((u, v) => [s * x, y + v * h / 2, z - s * u * w / 2], this.signs)); return this }

  /** A box with soft edges. Its `y` is the middle, unlike Batch's boxes. */
  soft(b: Batch, colour: Colour, w: number, h: number, d: number, place: Place = {}, r = Math.min(w, h, d) * 0.32) { b.add(new RoundedBoxGeometry(w, h, d, 2, r), colour, place); return this }
  ring(b: Batch, colour: Colour, r: number, thick: number, place: Place = {}) { b.add(new TorusGeometry(r, thick, 8, 22), colour, place); return this }
  ball(b: Batch, colour: Colour, r: number, place: Place = {}) { b.add(new SphereGeometry(r, 18, 12), colour, place); return this }
  rod(a: V, b: V, r: number, to = this.shine, colour: Colour = CHROME, sides = 10) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], flat = Math.hypot(x, z)
    to.add(new CylinderGeometry(r, r, Math.hypot(flat, y), sides).translate(0, Math.hypot(flat, y) / 2, 0), colour, { x: a[0], y: a[1], z: a[2], ry: Math.atan2(x, z), rx: Math.atan2(flat, y) }); return this
  }
  /** A round lamp in a chrome ring, facing forwards or (`way` -1) backwards. */
  lamp(b: Batch, x: number, y: number, z: number, r: number, way = 1) {
    pair(s => { b.add(new SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1), 0xffffff, { x: s * x, y, z, rx: way * Math.PI / 2 }); this.ring(this.shine, CHROME, r, r * 0.14, { x: s * x, y, z }) }); return this
  }
  /** A mudguard over a wheel, from the angle `a` round to `b`: 0 is straight ahead, and a quarter turn is the top. */
  arch(z: number, y: number, r: number, [a, b]: [number, number], [x0, x1]: [number, number], thick: number, to = this.paint, colour: Colour = BODY) {
    const e = Math.min(thick, (x1 - x0) / 2) * 0.5, edge: [number, number][] = [[x0, r], [x0, r + thick - e], [x0 + e, r + thick], [x1 - e * 2, r + thick], [x1 - e * 0.6, r + thick - e * 0.5], [x1, r + thick - e * 1.4], [x1, r]]
    const at = (s: number, t: number) => edge.map(([x, d]): V => [s * x, y + Math.sin(t) * d, z + Math.cos(t) * d])
    for (const s of [-1, 1]) {
      const rows = steps(a, b, 14).map(t => at(s, t)), p: number[] = []
      const tri = (q: V, u: V, v: V, c: V) => { const n = cross(q, u, v); p.push(...q, ...(n[0] * (q[0] - c[0]) + n[1] * (q[1] - c[1]) + n[2] * (q[2] - c[2]) > 0 ? [...u, ...v] : [...v, ...u])) }
      const heart = (t: number): V => [s * (x0 + x1) / 2, y + Math.sin(t) * (r + thick * 0.4), z + Math.cos(t) * (r + thick * 0.4)]
      rows.slice(1).forEach((row, k) => row.forEach((q, j) => { const i = (j + 1) % row.length, o = rows[k], c = heart(mix(a, b, (k + 0.5) / 14)); tri(o[j], o[i], row[i], c); tri(o[j], row[i], q, c) }))
      for (const [t, way] of [[a, -1], [b, 1]]) { const row = at(s, t), c = heart(t - way * 0.1); for (let i = 1; i < row.length - 1; i++) tri(row[0], row[i], row[i + 1], c) }
      to.add(solid(p), colour)
    }
    return this
  }
  /** Two seats, a dashboard, a steering wheel, and somebody in a yellow helmet: on the right-hand side, or the left in America. */
  crew(z: number, y: number, dash: number, side = -1, seat: Colour = LEATHER) {
    const x = side * 0.62
    pair(s => this.soft(this.trim, seat, 0.62, 0.16, 0.6, { x: s * 0.62, y: y + 0.08, z: z + 0.1 }).soft(this.trim, seat, 0.62, 0.8, 0.18, { x: s * 0.62, y: y + 0.42, z: z - 0.24, rx: -0.12 }))
    this.soft(this.trim, DARK, 2.1, 0.24, 0.3, { y: y + 0.42, z: dash })
    this.soft(this.trim, 0x3f7f6e, 0.5, 0.56, 0.32, { x, y: y + 0.42, z, rx: -0.08 }).ball(this.shine, YELLOW, 0.24, { x, y: y + 0.86, z })
    this.trim.add(new SphereGeometry(0.247, 14, 6, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.38, Math.PI * 0.22), BLACK, { x, y: y + 0.86, z })
    this.ring(this.trim, BLACK, 0.24, 0.03, { x, y: y + 0.52, z: dash - 0.24, rx: 1 })
    pair(s => this.rod([x + s * 0.26, y + 0.55, z + 0.06], [x + s * 0.2, y + 0.53, dash - 0.24], 0.065, this.trim, 0x3f7f6e))
    return this
  }
  /** Big mirrors on two arms. `x` is the side of the cab. */
  mirrors(x: number, y: number, z: number, colour: Colour | null = null) {
    pair(s => {
      for (const o of [0.24, -0.2]) this.rod([s * x, y + o, z - 0.08], [s * (x + 0.24), y + o * 0.8, z], 0.018, this.trim, BLACK)
      this.soft(colour === null ? this.paint : this.shine, colour ?? BODY, 0.24, 0.6, 0.13, { x: s * (x + 0.27), y, z }, 0.05).soft(this.shine, 0x9db4be, 0.19, 0.38, 0.02, { x: s * (x + 0.27), y: y + 0.07, z: z - 0.06 }, 0.008).soft(this.shine, 0x9db4be, 0.19, 0.12, 0.02, { x: s * (x + 0.27), y: y - 0.2, z: z - 0.06 }, 0.008)
    }); return this
  }
  wipers(y: number, reach: number, z: (y: number) => number) { for (const x of [-0.75, 0.1]) this.rod([x, y, z(y) + 0.03], [x + 0.5, y + reach, z(y + reach) + 0.035], 0.013, this.trim, BLACK).rod([x + 0.28, y + reach * 0.5, z(y + reach * 0.5) + 0.03], [x + 0.62, y + reach, z(y + reach) + 0.035], 0.018, this.trim, BLACK); return this }
  plate(y: number, z: number, colour: Colour = 0xffffff) { return this.soft(this.trim, colour, 0.72, 0.17, 0.03, { y, z }, 0.01) }
  /** An exhaust stack, with a drilled heat shield, and its end cut off at an angle. */
  stack(x: number, z: number, from: number, to: number, r = 0.085) {
    this.shine.cylinder(CHROME, r, to - from, { x, y: from, z }, 14).cylinder(CHROME, r * 1.5, (to - from) * 0.42, { x, y: from + (to - from) * 0.18, z }, 16).cylinder(CHROME, r, 0.26, { x, y: to - 0.03, z, rx: -0.55 }, 14)
    this.trim.cylinder(BLACK, r * 0.82, 0.02, { x, y: to + 0.19, z: z - 0.13, rx: -0.55 }, 12)
    for (let i = 0; i < 6; i++) pair(s => this.trim.box(BLACK, 0.03, 0.05, r * 3.1, { x: x + s * r * 0.7, y: from + (to - from) * (0.22 + i * 0.062), z }))
    return this
  }
  /** Two rails with cross members, and an axle at each of `axles`. */
  frame(back: number, front: number, axles: number[], y = 0.66) {
    pair(s => this.soft(this.trim, FRAME, 0.13, 0.28, front - back, { x: s * 0.44, y: y + 0.14, z: (back + front) / 2 }, 0.02))
    for (let z = back + 0.15; z < front; z += 0.95) this.trim.box(DARK, 0.86, 0.14, 0.14, { y: y + 0.05, z })
    for (const z of axles) { this.rod([-1, 0.52, z], [1, 0.52, z], 0.085, this.trim, DARK).ball(this.trim, 0x3b3d45, 0.21, { y: 0.52, z }); pair(s => { for (let i = 0; i < 3; i++) this.trim.box(0x4a4c55, 0.1, 0.045, 1.1 - i * 0.24, { x: s * 0.62, y: 0.6 + i * 0.045, z }) }) }
    return this
  }
  flaps(z: number, x: number, w = 0.56) { pair(s => this.trim.box(BLACK, w, 0.52, 0.03, { x: s * x, y: 0.14, z }).box(CREAM, w * 0.6, 0.07, 0.036, { x: s * x, y: 0.26, z })); return this }
  /** The plate that a trailer sits on, with its slot at the back. */
  fifthWheel(z: number, y = 1.0) {
    this.soft(this.trim, 0x4a4c55, 1.0, 0.1, 0.62, { y, z: z + 0.16, rx: 0.06 }, 0.03); pair(s => this.soft(this.trim, 0x4a4c55, 0.36, 0.1, 0.5, { x: s * 0.31, y: y - 0.03, z: z - 0.3, rx: 0.2 }, 0.03))
    this.trim.cylinder(0x6d6f78, 0.2, 0.03, { y: y + 0.045, z }, 16).cylinder(BLACK, 0.07, 0.035, { y: y + 0.05, z }, 12); return this
  }
  /** Somewhere to stand behind the cab, in chequer plate. */
  catwalk(back: number, front: number, y = 0.98) {
    this.soft(this.trim, STEEL, 1.9, 0.06, front - back, { y, z: (back + front) / 2 }, 0.015)
    for (let x = -0.8; x <= 0.81; x += 0.2) for (let z = back + 0.12; z < front - 0.05; z += 0.16) this.trim.box(shade(STEEL, 1.25), 0.1, 0.012, 0.025, { x, y: y + 0.03, z, ry: Math.round(x * 5 + z * 6) % 2 ? 0.8 : -0.8 })
    return this
  }
  /** The curly red, yellow and blue pipes for a trailer's brakes and lights. */
  coils(z: number, y: number) { [0xd8352c, YELLOW, 0x3f7fd0].forEach((c, i) => { for (let k = 0; k < 7; k++) this.ring(this.trim, c, 0.085, 0.017, { x: (i - 1) * 0.3, y: y - k * 0.05, z, rx: Math.PI / 2 }) }); return this }
  tailLights(x: number, y: number, z: number) { pair(s => this.soft(this.trim, BLACK, 0.52, 0.18, 0.06, { x: s * x, y, z }, 0.02).soft(this.tail, 0xffffff, 0.24, 0.12, 0.03, { x: s * (x - 0.1), y, z: z - 0.03 }, 0.01).soft(this.trim, AMBER, 0.13, 0.12, 0.03, { x: s * (x + 0.13), y, z: z - 0.03 }, 0.01)); return this }
}
const solid = (p: number[]) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); return g }
const cross = (a: V, b: V, c: V): V => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] }
/** Rows of points as a surface that faces away from a point inside. */
function sheet(rows: V[][], from: V) {
  const p: number[] = []
  const tri = (a: V, b: V, c: V) => { const n = cross(a, b, c); p.push(...a, ...(n[0] * (a[0] - from[0]) + n[1] * (a[1] - from[1]) + n[2] * (a[2] - from[2]) > 0 ? [...b, ...c] : [...c, ...b])) }
  for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < rows[k].length - 1; j++) { tri(rows[k][j], rows[k][j + 1], rows[k + 1][j + 1]); tri(rows[k][j], rows[k + 1][j + 1], rows[k + 1][j]) }
  return solid(p)
}

/** What stays with the wheels, and what sways on top of it. A trailer is the same again, measured from the hitch. */
interface Parts { base: Kit; body: Kit; under?: Kit; box?: Kit }
/** Wheels at [z, how far out, whether there are two side by side], then the trailer's, then where the exhausts end. */
interface Plan { wheels: [z: number, x: number, twin: boolean][]; trailer?: [z: number, x: number, twin: boolean][]; pipes: V[]; build(p: Parts): void }
const R = 0.52 // radius of a wheel (m)

const PLANS: Record<Model, Plan> = {
  /** The truck from the delivery games. The boxes have gone, but not all of the tape. */
  red: {
    wheels: [[-2.25, 1.1, true], [2.3, 1.16, false]], pipes: [[-1.24, 3.75, 1.38]],
    build({ base: a, body: k }) {
      a.frame(-3.65, 3.3, [-2.25, 2.3]).flaps(-2.98, 1.12)
      a.soft(a.trim, DARK, 2.8, 0.4, 0.36, { y: 0.62, z: 3.66 }, 0.1).soft(a.shine, CHROME, 2.5, 0.09, 0.05, { y: 0.7, z: 3.85 }, 0.02).plate(0.56, 3.86)
      pair(s => {
        a.soft(a.shine, STEEL, 0.5, 0.5, 1.3, { x: s * 1.08, y: 0.68, z: 0.4 }, 0.12); for (const z of [0, 0.8]) a.soft(a.trim, DARK, 0.53, 0.53, 0.07, { x: s * 1.08, y: 0.68, z }, 0.02)
        a.soft(a.trim, DARK, 0.4, 0.07, 0.5, { x: s * 1.22, y: 0.44, z: 1.42 }, 0.02).soft(a.trim, STEEL, 0.36, 0.03, 0.44, { x: s * 1.22, y: 0.485, z: 1.42 }, 0.01)
        a.lamp(a.head, 0.98, 0.62, 3.85, 0.09)
        for (let i = 0; i < 5; i++) a.trim.box(DARK, 0.06, 0.05, 1.6, { x: s * 1.36, y: 0.5 + i * 0.001, z: -0.85 })
        a.rod([s * 1.36, 0.4, -1.4], [s * 1.36, 0.95, -1.4], 0.03, a.trim, DARK).rod([s * 1.36, 0.4, -0.3], [s * 1.36, 0.95, -0.3], 0.03, a.trim, DARK)
      })
      a.tailLights(1.1, 0.78, -3.72).plate(0.78, -3.72, YELLOW)
      k.arch(-2.25, 0.52, 0.62, [0.25, Math.PI - 0.25], [0.76, 1.46], 0.05, k.trim, BLACK)
      // The cab: fat, with round shoulders and a big windscreen.
      const front: Keys = [[0.95, 3.72], [1.5, 3.78], [1.95, 3.76], [2.12, 3.68], [2.95, 3.14], [3.3, 3.0]]
      k.shell({ y: [0.95, 3.3], wide: [[0.95, 1.42], [1.5, 1.48], [2, 1.47], [2.95, 1.27], [3.3, 1.2]], back: [[0.95, 1.62], [2.1, 1.62], [3.3, 1.72]], front, corner: 0.3, dome: 0.22, screen: [2.14, 2.92], rear: [2.2, 2.8], sides: [{ z: [1.98, 9], y: [2.14, 2.86] }], floor: 1.5 })
      k.crew(2.24, 1.62, 3.14).wipers(2.16, 0.42, line(front)).doors(1.86, 3.24, 1.12, 2.1)
      k.onSide([[1.76, 1.98], [3.44, 1.98]], 0.16, k.shine, CREAM).onFront([[-1.18, 1.98], [1.18, 1.98]], 0.16, k.shine, CREAM).onDoor(2.56, 1.52, 0.33).onRoof(2.42, 3.312, 0.46)
      k.arch(2.3, 0.52, 0.64, [0.05, Math.PI - 0.05], [1.3, 1.56], 0.09, k.paint, shade(BODY, 0.82))
      k.soft(k.trim, BLACK, 1.36, 0.56, 0.08, { y: 1.42, z: 3.78 }, 0.03).soft(k.shine, CHROME, 1.46, 0.05, 0.11, { y: 1.71, z: 3.78 }, 0.02).soft(k.shine, CHROME, 1.46, 0.05, 0.11, { y: 1.13, z: 3.78 }, 0.02)
      for (let i = 0; i < 4; i++) k.soft(k.shine, CHROME, 1.3, 0.035, 0.05, { y: 1.24 + i * 0.12, z: 3.82 }, 0.012)
      k.shine.cylinder(CREAM, 0.15, 0.05, { y: 1.42, z: 3.82, rx: Math.PI / 2 }, 20); k.trim.cylinder(0xb5281f, 0.1, 0.06, { y: 1.42, z: 3.82, rx: Math.PI / 2 }, 20)
      k.lamp(k.head, 1.03, 1.46, 3.79, 0.19); pair(s => k.soft(k.trim, AMBER, 0.24, 0.1, 0.05, { x: s * 1.06, y: 1.17, z: 3.77 }, 0.02))
      k.mirrors(1.36, 2.42, 3.2, DARK)
      k.soft(k.trim, DARK, 1.7, 0.09, 0.32, { y: 3.34, z: 1.98 }, 0.03) // the beacons, on their bar
      pair(s => { k.trim.cylinder(DARK, 0.17, 0.06, { x: s * 0.6, y: 3.38, z: 1.98 }, 16); k.shine.add(new SphereGeometry(0.15, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.4, 1), AMBER, { x: s * 0.6, y: 3.42, z: 1.98 }) })
      k.stack(-1.24, 1.5, 1.2, 3.6)
      // The bed: planks, rails, and a headboard.
      k.soft(k.trim, 0x7d2a24, 2.9, 0.2, 5.2, { y: 1.22, z: -1.14 }, 0.03)
      for (let i = 0; i < 10; i++) { const x = -1.26 + i * 0.28; k.trim.box(shade(WOOD, 0.88 + (i * 7 % 5) * 0.06), 0.262, 0.06, 5.08, { x, y: 1.31, z: -1.14 }); for (const z of [-3.5, -1.14, 1.2]) for (const o of [-0.07, 0.07]) k.trim.box(0x5d4530, 0.025, 0.066, 0.025, { x: x + o, y: 1.31, z }) }
      pair(s => {
        k.soft(k.paint, BODY, 0.1, 0.44, 5.24, { x: s * 1.45, y: 1.53, z: -1.14 }, 0.035).soft(k.paint, shade(BODY, 0.78), 0.17, 0.09, 5.26, { x: s * 1.45, y: 1.79, z: -1.14 }, 0.035)
        for (let i = 0; i < 6; i++) k.soft(k.paint, shade(BODY, 0.78), 0.07, 0.46, 0.13, { x: s * 1.51, y: 1.5, z: -3.62 + i * 0.99 }, 0.02)
        for (let i = 0; i < 5; i++) k.soft(k.shine, CHROME, 0.05, 0.1, 0.16, { x: s * 1.53, y: 1.3, z: -3.12 + i * 0.99 }, 0.015)
      })
      k.soft(k.paint, BODY, 2.9, 0.48, 0.1, { y: 1.52, z: -3.74 }, 0.035).soft(k.paint, shade(BODY, 0.78), 2.96, 0.09, 0.16, { y: 1.79, z: -3.74 }, 0.035).soft(k.trim, CREAM, 1.7, 0.27, 0.03, { y: 1.52, z: -3.79 }, 0.01)
      pair(s => k.soft(k.shine, CHROME, 0.1, 0.2, 0.06, { x: s * 1.18, y: 1.62, z: -3.8 }, 0.02))
      k.soft(k.paint, shade(BODY, 0.86), 2.9, 1.0, 0.12, { y: 1.86, z: 1.42 }, 0.035)
      for (let i = -3; i <= 3; i++) k.rod([i * 0.4, 2.3, 1.42], [i * 0.4, 2.86, 1.42], 0.03, k.paint, BODY)
      k.rod([-1.35, 2.86, 1.42], [1.35, 2.86, 1.42], 0.045, k.paint, BODY); pair(s => k.rod([s * 1.35, 2.3, 1.42], [s * 1.35, 2.86, 1.42], 0.045, k.paint, BODY))
      // All that is left of the boxes: a sack truck, a strap, and one that somebody drove over.
      k.trim.box(0xb98a57, 1.1, 0.05, 1.0, { x: 0.35, y: 1.38, z: -2.6, ry: 0.3 }).box(YELLOW, 0.17, 0.056, 1.02, { x: 0.35, y: 1.38, z: -2.6, ry: 0.3 }).box(0xa67a4a, 0.4, 0.04, 0.9, { x: 1.0, y: 1.38, z: -2.8, ry: 0.36 })
      pair(s => k.rod([-0.75 + s * 0.2, 1.46, -0.95], [-0.75 + s * 0.2, 1.46, 0.75], 0.03, k.trim, 0x3f7fd0)); for (const z of [-0.6, -0.1, 0.4]) k.rod([-0.95, 1.46, z], [-0.55, 1.46, z], 0.022, k.trim, 0x3f7fd0)
      k.soft(k.trim, STEEL, 0.5, 0.04, 0.3, { x: -0.75, y: 1.42, z: -1.1 }, 0.01); pair(s => k.trim.cylinder(BLACK, 0.13, 0.08, { x: -0.75 + s * 0.28 - 0.04, y: 1.5, z: -0.9, rz: -Math.PI / 2 }, 12))
      k.trim.box(YELLOW, 2.75, 0.015, 0.09, { y: 1.372, z: 0.9 }).box(YELLOW, 0.09, 0.02, 0.7, { x: 0.8, y: 1.372, z: 0.6, ry: 0.5 })
    },
  },
  /** An American, with a nose you could land a plane on. No trailer: she left it somewhere. */
  loretta: {
    wheels: [[-3.02, 1.08, true], [-1.92, 1.08, true], [2.62, 1.16, false]], pipes: [[-1.14, 3.95, -1.2], [1.14, 3.95, -1.2]],
    build({ base: a, body: k }) {
      a.frame(-3.75, 3.4, [-3.02, -1.92, 2.62]).flaps(-3.68, 1.08, 0.6).fifthWheel(-2.5).catwalk(-1.75, -1.2).tailLights(0.72, 0.82, -3.78).plate(0.5, -3.74, 0xffffff)
      a.soft(a.shine, CHROME, 2.76, 0.46, 0.2, { y: 0.62, z: 3.72 }, 0.08).plate(0.6, 3.83).lamp(a.head, 1.02, 0.62, 3.82, 0.09); pair(s => a.soft(a.trim, BLACK, 0.12, 0.12, 0.05, { x: s * 0.6, y: 0.62, z: 3.82 }, 0.02))
      for (const z of [-3.02, -1.92]) a.arch(z, 0.52, 0.6, [0.55, Math.PI - 0.55], [0.8, 1.42], 0.04, a.shine, CHROME)
      pair(s => {
        for (const [z, l] of [[0.35, 1.25], [-0.85, 0.95]]) { // polished tanks
          a.shine.add(new CylinderGeometry(0.35, 0.35, l, 26), CHROME, { x: s * 1.02, y: 0.66, z, rx: Math.PI / 2 }); a.ring(a.shine, CHROME, 0.33, 0.035, { x: s * 1.02, y: 0.66, z: z + l / 2 }).ring(a.shine, CHROME, 0.33, 0.035, { x: s * 1.02, y: 0.66, z: z - l / 2 })
          for (const o of [-0.3, 0.3]) a.trim.add(new CylinderGeometry(0.36, 0.36, 0.06, 26), DARK, { x: s * 1.02, y: 0.66, z: z + o * l, rx: Math.PI / 2 })
          a.soft(a.trim, STEEL, 0.26, 0.04, l * 0.7, { x: s * 1.3, y: 0.86, z }, 0.01).soft(a.trim, STEEL, 0.2, 0.04, l * 0.7, { x: s * 1.38, y: 0.44, z }, 0.01)
        }
      })
      // The bonnet, and a grille like a cathedral.
      k.shell({ y: [0.92, 2.14], wide: [[0.92, 0.84], [1.7, 0.84], [2.14, 0.76]], back: 0.7, front: [[0.92, 3.52], [1.8, 3.46], [2.14, 3.36]], corner: 0.14, dome: 0.18 })
      k.onSide([[0.95, 1.72], [3.24, 1.68]], 0.07, k.shine, CREAM).onSide([[0.95, 1.62], [3.24, 1.58]], 0.025, k.shine, CREAM); for (let i = 0; i < 6; i++) k.onSide([[1.42 + i * 0.13, 1.18], [1.5 + i * 0.13, 1.48]], 0.045)
      k.soft(k.shine, CHROME, 1.42, 1.24, 0.1, { y: 1.44, z: 3.54, rx: -0.04 }, 0.05).soft(k.trim, BLACK, 1.24, 1.06, 0.06, { y: 1.44, z: 3.58, rx: -0.04 }, 0.02); for (let i = -6; i <= 6; i++) k.soft(k.shine, CHROME, 0.03, 1.04, 0.05, { x: i * 0.09, y: 1.44, z: 3.6, rx: -0.04 }, 0.01)
      k.trim.box(shade(BODY, 0.2), 0.012, 0.012, 2.3, { y: 2.135, z: 2.1 }); k.rod([0, 2.12, 3.3], [0, 2.26, 3.36], 0.025).ball(k.shine, CHROME, 0.06, { y: 2.29, z: 3.34, sz: 2 })
      k.arch(2.62, 0.52, 0.64, [-0.12, Math.PI - 0.3], [0.76, 1.46], 0.1); pair(s => k.soft(k.paint, BODY, 0.62, 0.08, 0.72, { x: s * 1.13, y: 0.66, z: 1.72, rx: 0.12 }, 0.03))
      pair(s => { k.soft(k.shine, CHROME, 0.5, 0.36, 0.42, { x: s * 1.1, y: 1.38, z: 3.16 }, 0.08).soft(k.trim, BLACK, 0.42, 0.26, 0.04, { x: s * 1.1, y: 1.38, z: 3.37 }, 0.02).soft(k.head, 0xffffff, 0.17, 0.18, 0.04, { x: s * 1.0, y: 1.38, z: 3.39 }, 0.015).soft(k.head, 0xffffff, 0.17, 0.18, 0.04, { x: s * 1.2, y: 1.38, z: 3.39 }, 0.015).soft(k.trim, AMBER, 0.1, 0.12, 0.2, { x: s * 1.36, y: 1.38, z: 3.2 }, 0.03) })
      pair(s => { k.shine.cylinder(CHROME, 0.21, 0.72, { x: s * 1.1, y: 1.36, z: 1.16 }, 20).cylinder(CHROME, 0.13, 0.12, { x: s * 1.1, y: 2.08, z: 1.16 }, 16).cylinder(CHROME, 0.2, 0.08, { x: s * 1.1, y: 2.16, z: 1.16 }, 18); for (const y of [1.5, 1.9]) k.trim.cylinder(DARK, 0.217, 0.05, { x: s * 1.1, y, z: 1.16 }, 20) })
      // The bedroom at the back, then the cab in front of it.
      k.shell({ y: [0.95, 3.2], wide: [[0.95, 1.28], [2.9, 1.28], [3.2, 1.24]], back: -1.12, front: 0.02, corner: 0.12, dome: 0.2, sides: [{ z: [-0.78, -0.34], y: [2.2, 2.6] }], floor: 1.7 })
      k.onSide([[-1, 1.8], [0, 1.8]], 0.12, k.shine, CREAM).onSide([[-1, 1.68], [0, 1.68]], 0.03, k.shine, CREAM).onSide([[-1, 1.02], [0, 1.02]], 0.12, k.shine, CHROME).onRoof(-0.56, 3.212, 0.47)
      const front: Keys = [[0.95, 1.02], [1.95, 1.02], [2.08, 1.0], [2.72, 0.74], [2.94, 0.66]]
      k.shell({ y: [0.95, 2.94], wide: [[0.95, 1.2], [2.0, 1.22], [2.94, 1.1]], back: -0.02, front, corner: 0.16, dome: 0.16, screen: [2.12, 2.66], sides: [{ z: [0.14, 9], y: [2.08, 2.62] }], floor: 1.5 })
      k.crew(0.28, 1.5, 0.82, 1, 0x7a3a34).doors(0.06, 0.88, 1.08, 2.04).wipers(2.12, 0.32, line(front)).onDoor(0.47, 1.5, 0.27)
      k.onSide([[0, 1.02], [0.86, 1.02]], 0.12, k.shine, CHROME).onSide([[0, 1.86], [0.86, 1.86]], 0.07, k.shine, CREAM); k.onFront([[0, 2.12], [0, 2.66]], 0.05, k.shine, CHROME)
      k.soft(k.shine, CHROME, 2.2, 0.05, 0.36, { y: 2.76, z: 0.9, rx: 0.32 }, 0.02); for (let i = -2; i <= 2; i++) k.soft(k.trim, AMBER, 0.15, 0.09, 0.13, { x: i * 0.44, y: 2.97, z: 0.5 }, 0.035)
      pair(s => { k.shine.add(new CylinderGeometry(0.11, 0.035, 0.6, 16), CHROME, { x: s * 0.22, y: 3.1, z: 0.32, rx: Math.PI / 2 }); k.trim.add(new CylinderGeometry(0.09, 0.09, 0.02, 14), BLACK, { x: s * 0.22, y: 3.1, z: 0.62, rx: Math.PI / 2 }); k.rod([s * 0.22, 2.94, 0.2], [s * 0.22, 3.08, 0.2], 0.025) })
      k.mirrors(1.18, 2.3, 0.86, CHROME).stack(-1.14, -1.34, 0.9, 3.8, 0.095).stack(1.14, -1.34, 0.9, 3.8, 0.095).coils(-1.3, 1.9)
    },
  },
  /** A European: flat at the front, tall as a house, and everything where it should be. */
  ingrid: {
    wheels: [[-1.75, 1.08, true], [1.78, 1.14, false]], pipes: [[1.02, 3.6, 0.36]],
    build({ base: a, body: k }) {
      a.frame(-2.85, 2.3, [-1.75, 1.78]).flaps(-2.48, 1.08).fifthWheel(-1.6).catwalk(-0.75, 0.4).tailLights(1.04, 0.72, -2.9).plate(0.72, -2.9, YELLOW)
      a.arch(-1.75, 0.52, 0.62, [0.15, Math.PI - 0.15], [0.78, 1.44], 0.05, a.trim, DARK)
      pair(s => { // skirts over the tanks
        a.soft(a.trim, DARK, 0.56, 0.6, 1.5, { x: s * 1.0, y: 0.66, z: 0.0 }, 0.08).soft(a.paint, BODY, 0.08, 0.62, 1.6, { x: s * 1.32, y: 0.68, z: 0.02 }, 0.035).soft(a.shine, CREAM, 0.03, 0.09, 1.5, { x: s * 1.355, y: 0.82, z: 0.02 }, 0.01).soft(a.trim, BLACK, 0.06, 0.1, 1.6, { x: s * 1.32, y: 0.34, z: 0.02 }, 0.02)
        a.trim.cylinder(BLACK, 0.09, 0.04, { x: s * 1.34, y: 0.62, z: 0.45, rz: s * -Math.PI / 2 }, 14); for (const y of [0.42, 0.72]) a.soft(a.trim, STEEL, 0.34, 0.05, 0.36, { x: s * 1.2, y, z: 1.0 }, 0.015)
      })
      const front: Keys = [[1.1, 2.9], [1.8, 2.96], [2.05, 2.94], [3.1, 2.74], [3.95, 2.2]]
      k.shell({ y: [0.36, 1.12], wide: [[0.36, 1.3], [1.12, 1.38]], back: 2.36, front: [[0.36, 2.88], [0.8, 3.0], [1.12, 2.96]], corner: 0.26, dome: 0.06 })
      k.soft(k.trim, BLACK, 1.7, 0.24, 0.06, { y: 0.62, z: 2.985 }, 0.03).soft(k.trim, BLACK, 2.3, 0.08, 0.12, { y: 0.36, z: 2.86 }, 0.03).plate(0.6, 3.02); for (const y of [0.55, 0.65]) k.soft(k.trim, 0x3b3d45, 1.6, 0.02, 0.05, { y, z: 3.0 }, 0.008)
      pair(s => { k.soft(k.trim, BLACK, 0.62, 0.26, 0.1, { x: s * 0.96, y: 0.94, z: 2.93, ry: s * 0.22, rz: s * 0.14 }, 0.05).soft(k.head, 0xffffff, 0.26, 0.13, 0.05, { x: s * 0.86, y: 0.93, z: 3.0, ry: s * 0.2, rz: s * 0.14 }, 0.02).soft(k.head, 0xffffff, 0.16, 0.13, 0.05, { x: s * 1.11, y: 0.965, z: 2.955, ry: s * 0.24, rz: s * 0.14 }, 0.02).soft(k.trim, AMBER, 0.06, 0.12, 0.2, { x: s * 1.36, y: 0.95, z: 2.7 }, 0.02) }); k.lamp(k.head, 1.0, 0.6, 2.95, 0.075)
      k.shell({ y: [1.1, 3.95], wide: [[1.1, 1.36], [1.7, 1.4], [3.2, 1.36], [3.95, 1.18]], back: [[1.1, 0.72], [3.2, 0.72], [3.95, 0.86]], front, corner: 0.28, dome: 0.26, screen: [2.02, 3.06], sides: [{ z: [1.3, 9], y: [2.06, 2.9] }], floor: 1.6 })
      k.crew(1.52, 1.66, 2.5, -1, 0x4a5563).doors(1.12, 2.5, 1.22, 2.0, DARK).wipers(2.05, 0.5, line(front)).onDoor(1.78, 1.6, 0.31).onRoof(1.55, 3.962, 0.5)
      k.arch(1.78, 0.52, 0.64, [0.1, Math.PI - 0.05], [0.9, 1.44], 0.08)
      k.onSide([[0.95, 3.12], [2.3, 3.3]], 0.16, k.shine, CREAM).onSide([[0.95, 2.95], [1.22, 2.98]], 0.05, k.shine, CREAM)
      k.soft(k.trim, BLACK, 2.0, 0.6, 0.07, { y: 1.52, z: 2.95, rx: -0.05 }, 0.03); for (let i = 0; i < 4; i++) k.soft(k.paint, BODY, 1.9 - i * 0.08, 0.075, 0.09, { y: 1.74 - i * 0.145, z: 2.97 - i * 0.008 }, 0.03)
      k.shine.cylinder(CHROME, 0.13, 0.05, { y: 1.9, z: 2.94, rx: Math.PI / 2 }, 20)
      k.soft(k.trim, SMOKE, 2.34, 0.2, 0.34, { y: 3.2, z: 2.86, rx: 0.3 }, 0.06); pair(s => k.soft(k.head, 0xffffff, 0.2, 0.07, 0.04, { x: s * 0.95, y: 3.2, z: 3.03, rx: 0.3 }, 0.015))
      k.rod([-0.95, 3.98, 2.0], [0.95, 3.98, 2.0], 0.035); for (const x of [0.28, 0.76]) k.lamp(k.head, x, 4.06, 2.08, 0.13); for (const x of [-0.76, -0.28, 0.28, 0.76]) k.trim.add(new SphereGeometry(0.13, 14, 8), DARK, { x, y: 4.06, z: 2.0, sz: 0.55 })
      k.mirrors(1.36, 2.55, 2.66)
      pair(s => k.soft(k.paint, BODY, 0.07, 2.1, 0.8, { x: s * 1.33, y: 2.2, z: 0.66, ry: s * 0.06 }, 0.03).soft(k.trim, BLACK, 0.05, 2.1, 0.05, { x: s * 1.3, y: 2.2, z: 0.26 }, 0.02)) // side deflectors
      k.stack(1.02, 0.48, 1.1, 3.45, 0.075).coils(0.55, 1.9)
      k.soft(k.trim, DARK, 0.7, 0.8, 0.26, { x: -0.55, y: 1.45, z: 0.52 }, 0.05)
    },
  },
  /** The whole thing: an old square lorry, and a trailer with nothing in it. */
  nigel: {
    wheels: [[-1.45, 1.08, true], [1.68, 1.14, false]], trailer: [[-5.05, 1.08, true], [-6.15, 1.08, true]], pipes: [[-1.08, 3.72, 0.22]],
    build({ base: a, body: k, under, box }) {
      a.frame(-2.6, 2.3, [-1.45, 1.68]).flaps(-2.2, 1.08).fifthWheel(-1.3).catwalk(-0.5, 0.3).tailLights(1.0, 0.72, -2.66)
      a.arch(-1.45, 0.52, 0.61, [0.15, Math.PI - 0.15], [0.78, 1.42], 0.05, a.trim, DARK)
      pair(s => { a.soft(a.shine, STEEL, 0.5, 0.54, 1.15, { x: s * 1.06, y: 0.68, z: 0.1 }, 0.13); for (const z of [-0.25, 0.45]) a.soft(a.trim, DARK, 0.53, 0.57, 0.06, { x: s * 1.06, y: 0.68, z }, 0.02); for (const y of [0.42, 0.74]) a.soft(a.trim, STEEL, 0.36, 0.05, 0.3, { x: s * 1.2, y, z: 0.9 }, 0.015) })
      a.soft(a.shine, CREAM, 2.8, 0.42, 0.3, { y: 0.66, z: 2.68 }, 0.09).plate(0.56, 2.85); a.lamp(a.head, 1.06, 0.7, 2.84, 0.14).lamp(a.head, 0.72, 0.7, 2.84, 0.14)
      const front: Keys = [[0.95, 2.72], [1.95, 2.76], [2.8, 2.6], [3.12, 2.5]]
      k.shell({ y: [0.95, 3.12], wide: [[0.95, 1.38], [2, 1.4], [3.12, 1.3]], back: 0.6, front, corner: 0.17, dome: 0.15, screen: [2.02, 2.8], sides: [{ z: [1.14, 9], y: [2.04, 2.74] }], floor: 1.5 })
      k.crew(1.4, 1.54, 2.3, -1, 0x5a4a3f).doors(1.02, 2.4, 1.08, 2.0).wipers(2.04, 0.42, line(front)).onDoor(1.7, 1.48, 0.31)
      k.onSide([[0.78, 1.92], [2.56, 1.92]], 0.1, k.shine, CREAM).onFront([[-1.22, 1.92], [1.22, 1.92]], 0.1, k.shine, CREAM).onFront([[0, 2.02], [0, 2.8]], 0.05).onSide([[0.78, 1.0], [2.56, 1.0]], 0.07, k.shine, CREAM)
      k.arch(1.68, 0.52, 0.64, [0.1, Math.PI - 0.05], [1.26, 1.48], 0.07, k.trim, BLACK)
      k.soft(k.trim, BLACK, 1.9, 0.66, 0.06, { y: 1.44, z: 2.74 }, 0.025).soft(k.shine, CHROME, 2.0, 0.05, 0.1, { y: 1.78, z: 2.75 }, 0.02).soft(k.shine, CHROME, 2.0, 0.05, 0.1, { y: 1.1, z: 2.74 }, 0.02); for (let i = 0; i < 9; i++) k.soft(k.shine, CHROME, 0.035, 0.62, 0.05, { x: (i - 4) * 0.21, y: 1.44, z: 2.78 }, 0.01)
      k.soft(k.paint, BODY, 0.5, 0.24, 0.07, { y: 1.44, z: 2.8 }, 0.03); pair(s => k.soft(k.trim, AMBER, 0.2, 0.12, 0.06, { x: s * 1.14, y: 1.2, z: 2.73 }, 0.02))
      k.mirrors(1.36, 2.42, 2.5, DARK).stack(-1.08, 0.34, 1.0, 3.6, 0.08).coils(0.4, 1.85)
      k.shell({ y: [3.08, 3.98], wide: [[3.08, 1.12], [3.98, 1.1]], back: 0.72, front: [[3.08, 2.2], [3.5, 1.72], [3.98, 1.36]], corner: 0.1, dome: 0.08 }); k.onFront([[-0.9, 3.42], [0.9, 3.42]], 0.12, k.shine, CREAM) // throws the wind over the trailer
      for (let i = -2; i <= 2; i++) k.soft(k.trim, AMBER, 0.14, 0.08, 0.12, { x: i * 0.46, y: 3.15, z: 2.32 }, 0.03)
      if (!under || !box) return
      // The trailer: rails, legs, guards and lights.
      const back = -7.1, nose = 1.0, mid = (back + nose) / 2, long = nose - back
      under.frame(back + 0.1, -0.6, [-5.05, -6.15], 0.84).flaps(-6.82, 1.08, 0.6).tailLights(1.02, 0.74, back + 0.02).plate(0.74, back + 0.02, YELLOW)
      under.soft(under.trim, STEEL, 2.6, 0.13, 0.1, { y: 0.5, z: back + 0.12 }, 0.03); for (let i = 0; i < 8; i++) under.trim.box(i % 2 ? 0xd8352c : 0xffffff, 0.322, 0.1, 0.02, { x: (i - 3.5) * 0.322, y: 0.45, z: back + 0.06 })
      for (const z of [-5.05, -6.15]) under.arch(z, 0.52, 0.6, [0.45, Math.PI - 0.45], [0.78, 1.42], 0.04, under.trim, DARK)
      pair(s => {
        under.soft(under.trim, STEEL, 0.14, 0.75, 0.14, { x: s * 0.86, y: 0.72, z: -1.5 }, 0.02).soft(under.trim, DARK, 0.34, 0.06, 0.34, { x: s * 0.86, y: 0.32, z: -1.5 }, 0.02)
        for (const y of [0.52, 0.8]) under.soft(under.trim, 0xc9ced4, 0.05, 0.13, 2.2, { x: s * 1.38, y, z: -3.1 }, 0.015); for (const z of [-2.2, -3.1, -4.0]) under.soft(under.trim, DARK, 0.06, 0.75, 0.07, { x: s * 1.32, y: 0.8, z }, 0.015)
        for (const z of [-0.2, -2.6, -4.4]) under.soft(under.trim, AMBER, 0.03, 0.06, 0.12, { x: s * 1.43, y: 1.18, z }, 0.01)
      })
      under.trim.add(new TorusGeometry(0.36, 0.15, 10, 22), 0x1d1e23, { x: 0, y: 0.62, z: -2.5, rx: Math.PI / 2 }) // the spare
      // Curtains, straps, a painted roof and the back doors.
      box.soft(box.trim, 0xe9e2d2, 2.8, 2.5, long - 0.12, { y: 2.62, z: mid }, 0.05).soft(box.shine, STEEL, 2.92, 0.2, long, { y: 1.3, z: mid }, 0.04)
      for (const z of [nose - 0.06, back + 0.06]) pair(s => box.soft(box.paint, BODY, 0.14, 2.7, 0.14, { x: s * 1.39, y: 2.62, z }, 0.035)); box.soft(box.paint, BODY, 2.72, 2.6, 0.1, { y: 2.62, z: nose - 0.03 }, 0.035)
      pair(s => {
        box.soft(box.paint, BODY, 0.09, 0.2, long, { x: s * 1.42, y: 3.9, z: mid }, 0.03).soft(box.paint, BODY, 0.02, 0.5, long - 0.24, { x: s * 1.405, y: 1.75, z: mid }, 0.008).soft(box.trim, CREAM, 0.022, 0.06, long - 0.24, { x: s * 1.408, y: 2.06, z: mid }, 0.008)
        for (let i = 0; i < 13; i++) { const z = back + 0.36 + i * 0.615; box.soft(box.trim, 0x6d6f78, 0.018, 0.36, 0.045, { x: s * 1.425, y: 1.56, z }, 0.006).soft(box.shine, CHROME, 0.03, 0.09, 0.08, { x: s * 1.43, y: 1.5, z }, 0.01).soft(box.trim, 0xd9d1bf, 0.02, 1.7, 0.03, { x: s * 1.402, y: 2.96, z: z + 0.3 }, 0.008) }
      })
      box.soft(box.paint, BODY, 2.78, 0.1, long - 0.06, { y: 3.95, z: mid }, 0.035); for (let i = 0; i < 12; i++) if (Math.abs(i - 5.5) > 2) box.soft(box.paint, shade(BODY, 0.86), 2.6, 0.03, 0.09, { y: 4.005, z: back + 0.55 + i * 0.64 }, 0.012)
      box.soft(box.shine, CREAM, 0.5, 0.012, 2.0, { x: 0.55, y: 4.002, z: nose - 1.35 }, 0.004).soft(box.shine, CREAM, 0.5, 0.012, 2.0, { x: 0.55, y: 4.002, z: back + 1.35 }, 0.004)
      pair(s => { box.soft(box.trim, 0xdad3c4, 1.3, 2.36, 0.06, { x: s * 0.67, y: 2.62, z: back + 0.03 }, 0.02); for (const x of [0.36, 0.98]) { box.rod([s * x, 1.42, back - 0.03], [s * x, 3.82, back - 0.03], 0.024).soft(box.shine, CHROME, 0.24, 0.05, 0.04, { x: s * (x - 0.1), y: 2.1, z: back - 0.05 }, 0.012) } for (const y of [1.7, 2.6, 3.5]) box.soft(box.shine, STEEL, 0.2, 0.09, 0.04, { x: s * 1.26, y, z: back - 0.01 }, 0.012) })
      box.soft(box.paint, BODY, 2.7, 0.16, 0.1, { y: 3.9, z: back + 0.02 }, 0.03); for (const x of [-1.2, 1.2]) box.soft(box.tail, 0xffffff, 0.16, 0.08, 0.03, { x, y: 3.9, z: back - 0.04 }, 0.01)
      box.soft(box.shine, 0xe4e8ea, 1.9, 1.0, 0.42, { y: 3.2, z: nose + 0.18 }, 0.07).soft(box.trim, BLACK, 1.5, 0.5, 0.04, { y: 3.25, z: nose + 0.4 }, 0.02) // a fridge, for keeping nothing cold
      box.onRoof(mid, 4.012, 1.02).sign(mid, 3.0, 5.6, 1.1, 1.424)
    },
  },
}

/** Each truck's own wheels: how many holes, and the colour of the middle. */
const WHEELS: Record<Model, [holes: number, colour: number, hub: number]> = { red: [6, CREAM, 0xb5281f], loretta: [10, CHROME, CHROME], ingrid: [10, 0xc3c9d0, STEEL], nigel: [8, 0xf1ede2, STEEL] }
function wheel([holes, colour, hub]: typeof WHEELS[Model], twin: boolean) {
  const b = new Batch(), lay = { rz: Math.PI / 2 }, spin = (c: number, p: [r: number, x: number][], place: Place = lay) => b.add(new LatheGeometry(p.map(([r, x]) => new Vector2(r, x)), 30), c, place)
  const tyre = (o: number) => spin(0x1d1e23, [[0.32, -0.14], [0.42, -0.165], [0.49, -0.15], [R, -0.1], [R, -0.02], [R - 0.02, -0.015], [R - 0.02, 0.015], [R, 0.02], [R, 0.1], [0.49, 0.15], [0.42, 0.165], [0.32, 0.14]].map(([r, x]): [number, number] => [r, x]), { ...lay, x: o })
  if (twin) { tyre(-0.18); tyre(0.18) } else tyre(0)
  const out = twin ? 0.18 : 0
  pair(s => {
    const at = { x: s * out }, face = s * (out + (twin ? 0.03 : 0.09))
    spin(colour, s < 0 ? [[0.29, 0.06], [0.3, 0.13], [0.325, 0.15], [0.335, 0.14]] : [[0.335, -0.14], [0.325, -0.15], [0.3, -0.13], [0.29, -0.06]], { ...lay, ...at })
    b.cylinder(colour, 0.3, 0.03, { x: face - s * 0.03, rz: s * -Math.PI / 2 }, 28)
    for (let i = 0; i < holes; i++) { const a = i / holes * Math.PI * 2; b.cylinder(BLACK, holes > 8 ? 0.038 : 0.05, 0.006, { x: face + s * 0.001, y: Math.cos(a) * 0.225, z: Math.sin(a) * 0.225, rz: s * -Math.PI / 2 }, 10) }
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; b.cylinder(CHROME, 0.02, 0.035, { x: face, y: Math.cos(a) * 0.145, z: Math.sin(a) * 0.145, rz: s * -Math.PI / 2 }, 6) }
    b.cylinder(hub, 0.105, 0.1, { x: face, rz: s * -Math.PI / 2 }, 18, 0.085).cylinder(CHROME, 0.045, 0.12, { x: face, rz: s * -Math.PI / 2 }, 12)
  })
  return toCreasedNormals(b.geometry(), 0.7)
}

type Geometries = Record<'paint' | 'trim' | 'shine' | 'glass' | 'head' | 'tail' | 'badges' | 'signs', BufferGeometry>
interface Built { base: Geometries; body: Geometries; under?: Geometries; box?: Geometries; single: BufferGeometry; twin: BufferGeometry }
const built = new Map<Model, Built>() // each truck is only made once; its colour and number are added when it's drawn
const flush = (k: Kit): Geometries => {
  const smooth = (b: Batch) => toCreasedNormals(b.geometry(), 0.62), picture = ({ p, uv }: Kit['badges']) => { const g = solid(p); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); return g }
  return { paint: smooth(k.paint), trim: smooth(k.trim), shine: smooth(k.shine), glass: smooth(k.glass), head: k.head.geometry(), tail: k.tail.geometry(), badges: picture(k.badges), signs: picture(k.signs) }
}
function build(id: Model) {
  let c = built.get(id)
  if (!c) {
    const plan = PLANS[id], p: Parts = { base: new Kit(), body: new Kit(), ...plan.trailer && { under: new Kit(), box: new Kit() } }
    plan.build(p)
    built.set(id, c = { base: flush(p.base), body: flush(p.body), under: p.under && flush(p.under), box: p.box && flush(p.box), single: wheel(WHEELS[id], false), twin: wheel(WHEELS[id], true) })
  }
  return c
}
const flame = (() => { let g: BufferGeometry | undefined; return () => {
  if (!g) { const b = new Batch(); b.cone(0xffd27a, 0.13, 1.2, { rx: -0.75 }, 9).cone(0xff7a3d, 0.19, 0.75, { rx: -0.75 }, 9); g = b.geometry() }
  return g
} })()
/** What it says on the side of the trailer. */
const lettering = (() => { let m: CanvasTexture | undefined; return () => {
  if (m) return m
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, map = m = new CanvasTexture(canvas)
  canvas.width = 1024; canvas.height = 201; map.colorSpace = SRGBColorSpace; map.anisotropy = 8
  const draw = () => { ctx.clearRect(0, 0, 1024, 201); ctx.fillStyle = '#26272d'; ctx.font = 'italic 900 150px Barlow, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('NOTHING INSIDE', 505, 152, 990); map.needsUpdate = true }
  draw(); void document.fonts.load('italic 900 150px Barlow').then(draw)
  return map
} })()

const trim = flat(), shine = new MeshPhongMaterial({ vertexColors: true, specular: 0x9a9a9a, shininess: 70 }), glass = new MeshPhongMaterial({ vertexColors: true, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.6, depthWrite: false })
const lamps = new MeshBasicMaterial({ color: 0xfff2cf }), fire = new MeshBasicMaterial({ vertexColors: true }), lift = new Color(0xffffff)
/** Trucks are lifted and warmed at night, so that they still stand out. Goes for every truck made after it. */
export const vehicleMood = (glow: number) => { lift.setRGB(1 + glow * 2, 1 + glow * 1.5, 1 + glow * 0.8); for (const m of [trim, shine, glass]) m.color.copy(lift) }

/** The body turns about a point this far off the ground (m). */
const PIVOT = 0.75
/** A truck, and its trailer if it has one. The body sways on the chassis, and two wheels come up when it goes too far. */
export class TruckModel {
  readonly root = new Group()
  /** Everything that leans when two wheels are up, and the parts on springs. */
  private whole = new Group(); private body = new Group(); private behind?: Group; private box?: Group
  private wheels: { pivot: Group; steers: boolean }[] = []
  private own: [MeshPhongMaterial, MeshLambertMaterial, MeshLambertMaterial, MeshBasicMaterial]
  private flames: Mesh[]
  private spin = 0; private dip = 0; private last = 0; private sink = 0
  /** The trailer's own sway, and how fast it is changing: it follows the truck's, late. */
  private sway = 0; private swing = 0
  private def: TruckDef
  constructor(def: TruckDef, colour: number, number: number) {
    const c = build(def.id), plan = PLANS[def.id], coat = new MeshPhongMaterial({ vertexColors: true, color: new Color(colour).multiply(lift), specular: 0x6a6a6a, shininess: 55 })
    const badge = new MeshLambertMaterial({ map: roundel(number), alphaTest: 0.5, color: lift }), sign = new MeshLambertMaterial({ map: lettering(), alphaTest: 0.5, color: lift }), tail = new MeshBasicMaterial({ color: 0x7a1d1a })
    this.def = def; this.own = [coat, badge, sign, tail]
    const fill = (to: Group, g: Geometries, y = 0) => { for (const [part, material, cast] of [['paint', coat, true], ['trim', trim, true], ['shine', shine, true], ['badges', badge, false], ['signs', sign, false], ['head', lamps, false], ['tail', tail, false], ['glass', glass, false]] as const) {
      if (!g[part].attributes.position.count) continue
      const o = new Mesh(g[part], material); o.castShadow = cast; o.receiveShadow = cast || material === badge || material === sign; o.position.y = y; to.add(o)
    } }
    const wheels = (to: Group, list: Plan['wheels'], front = -1) => list.forEach(([z, x, twin], i) => pair(s => {
      const pivot = new Group(), m = new Mesh(twin ? c.twin : c.single, trim)
      m.castShadow = m.receiveShadow = true; pivot.add(m); pivot.position.set(s * x, R, z); to.add(pivot); this.wheels.push({ pivot, steers: i === front })
    }))
    const sprung = (to: Group, g: Geometries) => { const o = new Group(); o.position.y = PIVOT; fill(o, g, -PIVOT); to.add(o); return o }
    fill(this.whole, c.base); this.body = sprung(this.whole, c.body); wheels(this.whole, plan.wheels, plan.wheels.length - 1); this.root.add(this.whole)
    this.flames = plan.pipes.map(([x, y, z]) => { const m = new Mesh(flame(), fire); m.position.set(x, y - PIVOT, z); m.visible = false; this.body.add(m); return m })
    if (c.under && c.box && plan.trailer && def.trailer) {
      this.behind = new Group(); this.behind.position.z = -def.trailer.hitch
      fill(this.behind, c.under); this.box = sprung(this.behind, c.box); wheels(this.behind, plan.trailer); this.root.add(this.behind)
    }
  }
  /** Where the exhausts are, for smoke: metres to the left, up and forwards. */
  get pipes() { return PLANS[this.def.id].pipes }
  update(c: Truck, dt: number, time: number) {
    const ease = 1 - Math.exp(-9 * dt), push = dt ? Math.max(-26, Math.min(26, (c.v - this.last) / dt)) : 0
    this.last = c.v; this.sink += ((c.wet ? 0.17 : 0) - this.sink) * ease
    this.root.position.set(c.x, -this.sink, c.z); this.root.rotation.y = c.yaw
    this.dip += (-push * 0.0026 - this.dip) * ease
    const rough = c.v > 3 ? (c.kerb ? 0.035 : c.cobbled ? 0.018 : 0) : 0, rattle = rough * Math.sin(time * 90)
    // Two wheels come off the ground: the lot leans over on the other two.
    const up = Math.sign(c.sway) * c.tipping * 0.3, tilt = (o: Group) => { o.rotation.z += (up - o.rotation.z) * ease; o.position.y = Math.abs(Math.sin(o.rotation.z)) * 1.25 }
    tilt(this.whole)
    this.body.rotation.set(-this.dip, 0, c.sway - this.whole.rotation.z * 0.55); this.body.position.y = PIVOT + 0.04 + rattle + (c.kerb || c.paved ? 0.05 : 0)
    this.spin += c.v * dt / R
    for (const { pivot, steers } of this.wheels) { if (steers) pivot.rotation.y = -c.steer * 0.42; pivot.children[0].rotation.x = this.spin }
    if (this.behind && this.box) {
      this.swing += ((c.sway * 1.1 - this.sway) * 34 - this.swing * 3.2) * Math.min(dt, 0.04); this.sway += this.swing * Math.min(dt, 0.04)
      this.behind.rotation.y = Math.atan2(Math.sin(c.tail - c.yaw), Math.cos(c.tail - c.yaw)); tilt(this.behind)
      this.box.rotation.z = this.sway - this.behind.rotation.z * 0.55; this.box.position.y = PIVOT - rattle
    }
    this.own[3].color.set(c.v < -0.2 ? 0xffffff : c.braking ? 0xff4a3a : 0x7a1d1a)
    for (const f of this.flames) { f.visible = c.boosting; if (c.boosting) f.scale.setScalar(1 + 0.1 * Math.sin(time * 70)) }
  }
  /** Stands the truck still and straight, for the garage. */
  get length() { const { half, trailer } = this.def; return { front: half, back: trailer ? trailer.hitch + trailer.length : half } }
  dispose() { for (const m of this.own) m.dispose() } // the shapes are shared, and stay
}
