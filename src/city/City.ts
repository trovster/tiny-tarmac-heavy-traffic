import { BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import type { Material } from 'three'
import { grid } from '../game/Race'
import { glow } from '../game/Effects'
import { plot, racingLine } from '../game/Track'
import type { Track } from '../game/Track'
import type { Area } from '../game/Tracks'
import { Batch, flat, Grid, seeded, shade } from '../Shapes'
import type { Colour } from '../Shapes'
import { boxes, TRAFFIC } from '../models'

const YELLOW = 0xffbe3d, INK = 0x24262c, CORAL = 0xff8f7a, GREEN = 0x1f5a48
const TARMAC = 0x4b4c57, PAVING = 0xa39a90, KERBSTONE = 0xc4bbae, PAINT = 0xe4dfd2, GRASS = 0x87964f, HEDGE = 0x5f7440, WATER = 0x4f8a97
const COBBLE = 0x6b6964, RED = 0xd8352c, WHITE = 0xf3ead6
const ROOFS = [0x8a6d60, 0x7a6158, 0x6d6670, 0x5d6472, 0x8f7c68, 0x6b6064], WALLS = [0xe6d9c0, 0xd8c3a0, 0xcdbfb2, 0xb9886a, 0xdccfc4]
const FELT = [0x6b6d75, 0x7b766f, 0x8c8478, 0x5f6670], AWNINGS = [0x3f8f86, 0x4b6fa5, 0xc98a3c, 0x7a6aa8, 0x5b8f52]
const FLAGS = [CORAL, YELLOW, 0x7fd8f5, WHITE, 0x8fd19e]
/** Heights of the flat things on the ground (m): streets, then pavement, then the road, then the kerbs, then the water over the lot. */
const Y = { street: 0.005, pavement: 0.03, road: 0.045, mark: 0.055, kerb: 0.11, flood: 0.125 }
const CELL = 12, OUT = 6 // size of a building plot (m), and how many of them are drawn outside the track

type Pick = <T>(list: readonly T[]) => T
interface Kit { ground: Grid; solid: Grid; leaves: Grid; glass: Grid; rand: () => number; pick: Pick }
const mod = (a: number, b: number) => ((a % b) + b) % b
/** Every sixth column of plots is a street, and every fifth row. */
const down = (c: number) => mod(c, 6) === 2, over = (r: number) => mod(r, 5) === 2, street = (c: number, r: number) => down(c) || over(r)
const inside = (areas: readonly Area[], x: number, z: number) => areas.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1)

/** Everything that stands still: the closed road, and a city built round it. */
export class City {
  readonly root = new Group()
  private leafMaterial = flat()
  private glassMaterial = new MeshLambertMaterial({ vertexColors: true })
  private pools?: InstancedMesh
  private crowd!: Crowd
  readonly track: Track
  /** Where the boxes from the delivery games were left: on the pavement, on every track. */
  boxes?: { x: number; z: number; yaw: number }
  /** Burst pipes: where the water comes from, unless it's the sea. */
  readonly leaks: { x: number; z: number }[] = []
  private floods?: Floods
  private lamps: { x: number; z: number }[] = []

  private constructor(track: Track) { this.track = track }
  /** Builds a city in slices of a few milliseconds at most, so that it can go up while something else is on the screen. */
  static *build(track: Track): Generator<void, City> {
    yield* plot(track)
    const c = new City(track), rand = seeded(track.def.id.length * 977 + 13), pick: Pick = list => list[Math.floor(rand() * list.length)]
    const kit: Kit = { ground: new Grid(50), solid: new Grid(50), leaves: new Grid(50), glass: new Grid(50), rand, pick }
    c.boxes = c.space()
    if (c.boxes) boxes(kit.solid.put(c.boxes, c.boxes.yaw + 0.04))
    yield* c.road(kit)
    yield* c.barriers(kit)
    yield* c.roadside(kit)
    yield* c.blocks(kit)
    c.crowd = new Crowd(c.stands(rand), rand); yield
    for (const [grid, material, cast] of [[kit.ground, flat(), false], [kit.solid, flat(), true], [kit.leaves, c.leafMaterial, true], [kit.glass, c.glassMaterial, false]] as const) for (const m of grid.meshes(material, cast)) { c.root.add(m); yield }
    if (track.fords.length) { c.floods = new Floods(track, rand); c.root.add(c.floods.root); yield }
    c.root.add(c.crowd.root); c.lettering()
    return c
  }
  /** leaves: tint for every tree. glow: how brightly the windows and street lamps are lit, 0 to 1. */
  mood(leaves: number, light: number) {
    this.leafMaterial.color.set(leaves).multiplyScalar(1 + light * 0.5)
    this.glassMaterial.color.set(light > 0.4 ? 0x6b5a48 : 0xffffff)
    this.glassMaterial.emissive.set(0xffb04a).multiplyScalar(light)
    if (light < 0.4 || this.pools) return
    const m = new Matrix4()
    this.pools = new InstancedMesh(new PlaneGeometry(19, 19).rotateX(-Math.PI / 2), glow(128, 128, 0xffa03c, (u, v) => 0.75 * light * Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2) ** 1.8), this.lamps.length)
    this.lamps.forEach((l, i) => this.pools!.setMatrixAt(i, m.makeTranslation(l.x, 0.13, l.z)))
    this.pools.frustumCulled = false; this.root.add(this.pools)
  }
  update(time: number) { this.crowd.update(time); this.floods?.update(time) }

  /** Points along the road, `d` to the right of its middle. */
  private side(from: number, to: number, d: number | ((i: number) => number)): [number, number][] {
    const { points } = this.track, n = points.length, out: [number, number][] = []
    for (let i = from; i <= to; i++) { const p = points[i % n], o = typeof d === 'number' ? d : d(i % n); out.push([p.x - Math.cos(p.yaw) * o, p.z + Math.sin(p.yaw) * o]) }
    return out
  }
  private *road({ ground, rand }: Kit) {
    const { track } = this, { points, half, edge, step } = track, n = points.length, line = racingLine(track), wide = 2 * half
    const LONG = 14, setts = (i: number) => track.cobbled(i * step)
    for (let i = 0, j; i < n; i = j) {
      yield
      const cobbled = setts(i), surface = cobbled ? COBBLE : TARMAC
      for (j = i + 1; j < Math.min(n, i + LONG) && setts(j) === cobbled; j++);
      const b = ground.at(points[i].x, points[i].z); b.offset = undefined
      b.band(PAVING, this.side(i, j, -edge - 3.4), this.side(i, j, edge + 3.4), Y.pavement)
      b.band(surface, this.side(i, j, -half - 0.1), this.side(i, j, half + 0.1), Y.road)
      for (let k = 0; k < 3; k++) { // repairs, laid along the road
        const w = 1 + rand() * 3, o = (rand() - 0.5) * (wide - w), l = Math.min(j - i, 2 + Math.floor(rand() * 7)), a = i + Math.floor(rand() * (j - i - l))
        b.band(shade(surface, 0.86 + rand() * 0.26), this.side(a, a + l, o - w / 2), this.side(a, a + l, o + w / 2), Y.road + 0.002 + k * 0.001)
      }
      if (cobbled) for (let k = i; k < j; k++) { // setts: rows across, broken up along the road
        b.band(0x55534f, this.across(k, 0, half), this.across(k, 0.1, half), Y.road + 0.006)
        for (let o = -half + (k % 2 ? 0.6 : 1.4); o < half; o += 1.6) b.band(rand() < 0.3 ? 0x7d7a73 : 0x5c5a56, this.side(k, k + 1, o - (rand() < 0.3 ? 0.5 : 0.04)), this.side(k, k + 1, o + 0.04), Y.road + 0.005)
      }
      if (setts((i + n - 1) % n) !== cobbled) b.band(0x8d877c, this.across(i, -0.25, half), this.across(i, 0.25, half), Y.road + 0.008) // a row of stones where one meets the other
      // Rubber on the racing line, which shows the way round.
      const rubber = (o: number, w: number) => b.band(shade(TARMAC, 0.7), this.side(i, j, k => line.offset[k] + o - w), this.side(i, j, k => line.offset[k] + o + w), Y.road + 0.009)
      rubber(-1.12, 0.36); rubber(1.12, 0.36)
      for (const s of [-1, 1]) b.band(PAINT, this.side(i, j, s * (half - 0.42)), this.side(i, j, s * (half - 0.26)), Y.mark)
      for (let k = i; k < j; k += 7) b.band(shade(PAINT, 0.8), this.side(k, k + 2, -0.08), this.side(k, k + 2, 0.08), Y.mark)
    }
    // Kerbs: red and white by turns.
    const stripe = Math.max(1, Math.round(1.6 / step))
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      if (i % 60 === 0) yield
      const b = ground.at(points[i].x, points[i].z); b.offset = undefined
      if (track.kerb(i * step, s)) b.band(Math.floor(i / stripe) % 2 ? RED : 0xffffff, this.side(i, i + 1, s * (half - 0.2)), this.side(i, i + 1, s * (half + 1.35)), Y.kerb)
      else b.band(KERBSTONE, this.side(i, i + 1, s * half), this.side(i, i + 1, s * (half + 0.26)), Y.mark + 0.01)
    }
    // The start: a chequered line, and a box for each truck.
    const f = track.at(0), b = ground.at(f.x, f.z); b.offset = undefined
    const box = (colour: number, s: number, d: number, l: number, w: number, y = Y.mark + 0.012) => { const p = track.beside(s, d); b.quad(colour, w, l, p.x, p.z, y, p.yaw) }
    const across = Math.floor((wide - 0.6) / 0.9)
    for (let row = 0; row < 3; row++) for (let k = 0; k < across; k++) box((row + k) % 2 ? INK : 0xffffff, 0.45 + row * 0.9, (k - (across - 1) / 2) * 0.9, 0.9, 0.9)
    for (let k = 0; k < 6; k++) { const g = grid(k); box(0xffffff, g.s + 4.1, g.d, 0.2, 3.5); for (const o of [-1.66, 1.66]) box(0xffffff, g.s + 3.2, g.d + o, 1.8, 0.18) }
  }
  /** A thin strip across the road at one point, for the setts. */
  private across(i: number, by: number, half: number): [number, number][] {
    const p = this.track.points[i % this.track.points.length], sx = Math.sin(p.yaw) * by, sz = Math.cos(p.yaw) * by
    return [...this.side(i, i, -half), ...this.side(i, i, half)].map(([x, z]) => [x + sx, z + sz])
  }

  private *barriers({ solid, rand }: Kit) {
    const { track } = this, { edge, step, points } = track, n = points.length, every = 2
    const bend = (i: number) => track.bends.some(b => track.lap(i * step - b.from + 8) < b.to - b.from + 22)
    for (const s of [-1, 1]) for (let i = 0; i < n; i += every) {
      if (i % 60 === 0) yield
      const a = this.side(i, i, s * (edge + 0.22))[0], c = this.side(i + every, i + every, s * (edge + 0.22))[0], l = Math.hypot(c[0] - a[0], c[1] - a[1]) + 0.06, yaw = Math.atan2(c[0] - a[0], c[1] - a[1])
      const b = solid.put({ x: (a[0] + c[0]) / 2, z: (a[1] + c[1]) / 2 }, yaw), k = Math.floor(i / every)
      if (bend(i)) b.taper(k % 2 ? RED : WHITE, 0.55, 0.85, l, 0.3, l).box(k % 2 ? shade(RED, 1.15) : 0xffffff, 0.32, 0.06, l, { y: 0.84 })
      else { const ad = [GREEN, CORAL, GREEN, 0x2f3138][Math.floor(k / 4) % 4]; b.box(ad, 0.16, 0.95, l).box(0xe9e2d2, 0.24, 0.1, l, { y: 0.93 }).box(0xb9b2a5, 0.5, 0.16, l) }
    }
    // A gauge at the way in and out of the water, to show how deep it isn't, and the pipe that did it.
    for (const { from, to } of track.fords) {
      for (const s of [from - 1, to + 1]) for (const side of [-1, 1]) { const p = track.beside(s, side * (edge + 0.75)), b = solid.at(p.x, p.z); for (let k = 0; k < 6; k++) b.box(k % 2 ? INK : 0xffffff, 0.34, 0.36, 0.34, { y: k * 0.36, ry: p.yaw }); b.box(RED, 0.4, 0.14, 0.4, { y: 2.16, ry: p.yaw }) }
      if (track.def.water) continue
      const p = track.beside((from + to) / 2, edge + 1.35), b = solid.at(p.x, p.z)
      b.cylinder(0x3f3b38, 0.8, 0.12, {}, 9, 0.7).cylinder(0x8d9196, 0.24, 0.5, { rz: 0.3 }, 10).cylinder(0x4f8a97, 0.18, 0.52, { rz: 0.3 }, 10)
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; b.box(shade(PAVING, 0.8 + rand() * 0.3), 0.5, 0.12, 0.6, { x: Math.cos(a) * 0.95, y: 0.1, z: Math.sin(a) * 0.95, ry: -a, rz: 0.5 }) }
      this.leaks.push(p)
    }
    // Tyres stacked behind the barrier on the way out of each corner.
    for (const b of track.bends) for (let s = b.to - 12; s < b.to + 4; s += 1.05) {
      const p = track.beside(s, -b.side * (edge + 1.05)), t = solid.at(p.x, p.z), c = rand() < 0.3 ? WHITE : 0x2b2c33
      if (track.distance(p.x, p.z) > edge + 0.5) t.cylinder(c, 0.5, 0.85, {}, 9).cylinder(0x17181c, 0.26, 0.03, { y: 0.85 }, 8)
    }
  }

  /** The first place with room for the boxes between two lampposts beside a straight, a bit further round on each track. */
  private space() {
    const { track } = this, { edge, def } = track, all = Math.floor((track.length - 22) / 11), from = Math.floor(all * (0.25 + def.id.length % 4 * 0.15))
    for (let i = 0; i < all; i++) for (const side of [1, -1]) {
      const s = 14 + ((from + i) % all + 0.5) * 11, spots = [-4.2, -2, 0, 2, 4.2].flatMap(o => [1.4, 4.6].map(d => track.beside(s + o, side * (edge + d))))
      if (s > 60 && s < track.length - 60 && [-6, 0, 6].every(o => !track.at(s + o).curve) && spots.every(({ x, z }) => track.distance(x, z) > edge + 1 && !street(Math.round(x / CELL), Math.round(z / CELL)) && !inside([...def.parks ?? [], ...def.water ? [def.water] : []], x, z))) return track.beside(s, side * (edge + 3.1))
    }
  }
  private blocked(x: number, z: number, room: number) { return !!this.boxes && Math.hypot(this.boxes.x - x, this.boxes.z - z) < room }
  /** Trees, lampposts, bunting and the start gantry. */
  private *roadside(kit: Kit) {
    const { track } = this, { edge, def } = track, { solid, rand } = kit, water = def.water ? [def.water] : []
    const free = (x: number, z: number) => track.distance(x, z) > edge + 1 && !inside(water, x, z)
    let k = 0
    for (let s = 14; s < track.length - 8; s += 11, k++) for (const side of [-1, 1]) {
      if (side < 0) yield
      const lamp = (k + (side > 0 ? 1 : 0)) % 2 === 0, p = track.beside(s, side * (edge + (lamp ? 1.5 : 2.3)))
      if (!free(p.x, p.z)) continue
      if (lamp) {
        const b = solid.put(p, p.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.PI) // the arm reaches over the road
        b.cylinder(0x3b4048, 0.22, 0.5, {}, 7).cylinder(0x4a515c, 0.11, 5.1, { y: 0.4 }, 6, 0.08).box(0x4a515c, 0.1, 0.1, 1.7, { y: 5.4, z: -0.75 }).taper(0x3b4048, 0.56, 0.22, 0.95, 0.36, 0.7, { y: 5.42, z: -1.6 })
        kit.glass.put(p, p.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.PI).box(0xf0ead6, 0.46, 0.08, 0.8, { y: 5.34, z: -1.6 })
        this.lamps.push(track.beside(s, side * (edge - 0.6)))
      } else if (rand() < 0.62 && !this.blocked(p.x, p.z, 7)) tree(kit, p.x, p.z, 1.15 + rand() * 0.45)
    }
    // Bunting over the straights.
    for (let s = 44; s < track.length - 20; s += 46) {
      if (track.at(s).curve || track.at(s + 6).curve || track.at(s - 6).curve) continue
      const yaw = track.at(s).yaw, span = edge + 0.8
      for (const o of [-span, span]) { const p = track.beside(s, o); solid.at(p.x, p.z).cylinder(0xe9e2d2, 0.09, 6.4, {}, 6).blob(YELLOW, 0.2, { y: 6.5 }) }
      const count = Math.round(span * 2 / 0.95)
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count, p = track.beside(s, -span + 2 * span * t), y = 6.3 - Math.sin(Math.PI * t) * 1.1
        solid.at(p.x, p.z).add(FLAG, FLAGS[i % FLAGS.length], { x: 0, y: y - 0.35, z: 0, ry: yaw, rx: 0.9, sx: 0.36, sy: 0.75, sz: 0.05 })
        solid.at(p.x, p.z).box(0xe9e2d2, 1, 0.04, 0.04, { y, ry: yaw })
      }
    }
    // The gantry, with its lights towards the grid.
    const g = track.at(0), b = solid.put(g, g.yaw), w = edge + 0.9
    for (const o of [-w, w]) b.box(0x3b4048, 0.6, 6, 0.6, { x: o }).box(CORAL, 0.8, 0.5, 0.8, { x: o })
    b.box(GREEN, w * 2 + 0.6, 1.3, 0.35, { y: 5 }).box(0x3b4048, w * 2 + 0.6, 0.12, 0.9, { y: 6.3 })
    const squares = Math.floor(w * 2 / 0.6)
    for (let i = 0; i < squares; i++) for (const row of [0, 1]) b.box((i + row) % 2 ? INK : 0xffffff, 0.6, 0.04, 0.45, { x: (i - (squares - 1) / 2) * 0.6, y: 6.42, z: (row - 0.5) * 0.45 })
  }

  /** Fills the map with building plots, side streets, parks and water, wherever the road isn't. */
  private *blocks(kit: Kit) {
    const { track } = this, { def, edge, points } = track, { ground, solid, glass, rand, pick } = kit
    const xs = points.map(p => p.x), zs = points.map(p => p.z), water = def.water ? [def.water] : [], parks = def.parks ?? []
    const c0 = Math.floor(Math.min(...xs) / CELL) - OUT, c1 = Math.ceil(Math.max(...xs) / CELL) + OUT, r0 = Math.floor(Math.min(...zs) / CELL) - OUT, r1 = Math.ceil(Math.max(...zs) / CELL) + OUT
    const key = (c: number, r: number) => `${c},${r}`, used = new Set<string>()
    /** From the middle of the road to the nearest edge of a plot (m). */
    const near = (c: number, r: number) => {
      let best = Infinity
      for (const p of points) { const dx = Math.max(Math.abs(p.x - c * CELL) - CELL / 2, 0), dz = Math.max(Math.abs(p.z - r * CELL) - CELL / 2, 0); best = Math.min(best, dx * dx + dz * dz) }
      return Math.sqrt(best)
    }
    const gaps = new Map<string, number>(), gap = (c: number, r: number) => { const k = key(c, r); let v = gaps.get(k); if (v === undefined) gaps.set(k, v = near(c, r)); return v }
    const wet = (c: number, r: number) => inside(water, c * CELL, r * CELL), green = (c: number, r: number) => inside(parks, c * CELL, r * CELL)
    const road = (c: number, r: number) => street(c, r) && !green(c, r)
    const clear = edge + 3, ends: End[] = []
    const free = (c: number, r: number) => c >= c0 && c <= c1 && r >= r0 && r <= r1 && !used.has(key(c, r)) && !road(c, r) && !wet(c, r) && !green(c, r) && gap(c, r) > clear
    if (this.boxes) for (const o of [-4, 0, 4]) for (const w of [-3, 0, 3]) { const { x, z, yaw } = this.boxes; used.add(key(Math.round((x + Math.sin(yaw) * o + Math.cos(yaw) * w) / CELL), Math.round((z + Math.cos(yaw) * o - Math.sin(yaw) * w) / CELL))) } // nothing else goes there
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      yield
      const x = c * CELL, z = r * CELL, g = ground.at(x, z)
      if (wet(c, r)) { g.quad(shade(WATER, 0.94 + rand() * 0.1), CELL, CELL, 0, 0, -0.6); for (let i = 0; i < 2; i++) g.quad(shade(WATER, 1.25), 2 + rand() * 3, 0.16, (rand() - 0.5) * 8, (rand() - 0.5) * 10, -0.59); continue }
      if (road(c, r)) {
        const both = down(c) && over(r)
        g.quad(shade(PAVING, 0.95), CELL, CELL, 0, 0, 0)
        if (down(c)) g.quad(shade(TARMAC, 1.02 + rand() * 0.06), 7.4, CELL, 0, 0, Y.street)
        if (over(r)) g.quad(shade(TARMAC, 1.02 + rand() * 0.06), CELL, 7.4, 0, 0, Y.street + 0.002)
        if (!both) for (const o of [-3, 3]) g.quad(shade(PAINT, 0.85), down(c) ? 0.16 : 2.6, down(c) ? 2.6 : 0.16, down(c) ? 0 : o, down(c) ? o : 0, Y.street + 0.006)
        if (!both && gap(c, r) > clear) for (const s of [-1, 1]) { // the next plot is on the track: shut the street, and let the traffic build up
          const [dx, dz] = down(c) ? [0, s] : [s, 0]
          if (gap(c + dx, r + dz) <= clear && !wet(c + dx, r + dz)) ends.push([x + dx * CELL / 2, z + dz * CELL / 2, Math.atan2(dx, dz), !road(c - dx, r - dz) ? 1 : 3])
        }
        continue
      }
      if (green(c, r) && gap(c, r) > edge - 4) {
        g.quad(shade(GRASS, 0.92 + rand() * 0.12), CELL, CELL, 0, 0, 0.02)
        if (gap(c, r) > clear - 1) for (let i = 0; i < 2; i++) tree(kit, x + (i ? 3 : -3) + (rand() - 0.5) * 4, z + (rand() - 0.5) * 9, 1.4 + rand())
        if (rand() < 0.5) for (let i = 0; i < 9; i++) g.disc(pick([0xe8d9a0, 0xd9a6b8, 0xf0ead6]), 0.16, (rand() - 0.5) * 11, (rand() - 0.5) * 11, 0.028, 5)
        continue
      }
      g.quad(shade(PAVING, 0.86 + rand() * 0.05), CELL, CELL, 0, 0, 0)
      for (let i = 0; i < 4; i++) g.quad(shade(PAVING, 0.8), CELL, 0.09, 0, i * 3 - 4.5, 0.012).quad(shade(PAVING, 0.8), 0.09, CELL, i * 3 - 4.5, 0, 0.012)
      if (!free(c, r)) { if (!used.has(key(c, r))) this.pavement(kit, x, z); continue }
      const kind = pick(def.blocks), limit = kind === 'tower' ? 1 : rand() < 0.35 ? 2 : 3
      let w = 1, d = 1
      while (w < limit && free(c + w, r)) w++
      if (w === 1) while (d < limit && free(c, r + d)) d++
      for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) used.add(key(c + i, r + j))
      const long = Math.max(w, d), cx = (c + (w - 1) / 2) * CELL, cz = (r + (d - 1) / 2) * CELL, turn = d > 1 || w === 1 && rand() < 0.5 ? Math.PI / 2 : 0
      let room = Infinity
      for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) room = Math.min(room, gap(c + i, r + j) - edge)
      if (kind === 'green') {
        for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) garden(kit, (c + i) * CELL, (r + j) * CELL)
      } else if (kind === 'tower') tower(solid.put({ x: cx, z: cz }, turn), glass.put({ x: cx, z: cz }, turn), kit, Math.min(9 + rand() * 17, 5 + room * 0.75))
      else if (kind === 'depot') depot(solid.put({ x: cx, z: cz }, turn), glass.put({ x: cx, z: cz }, turn), kit, long * CELL - 1.2, Math.min(5.4 + rand() * 2.2, 4 + room * 0.6))
      else if (kind === 'stacks') stacks(solid.put({ x: cx, z: cz }, turn), ground.put({ x: cx, z: cz }, turn), kit, long * CELL - 1.2, room)
      else (kind === 'terrace' ? terrace : shops)(solid.put({ x: cx, z: cz }, turn), glass.put({ x: cx, z: cz }, turn), kit, long * CELL - 1.6)
    }
    for (const e of ends) { closed(kit, track, e, ends); yield }
    if (def.water) river(kit, def.water, track, x => this.blocked(x, def.water![1], 16))
  }

  /** The bits left over between the barriers and the buildings: whatever was there before the race came. */
  private pavement(kit: Kit, x: number, z: number) {
    const { solid, rand, pick } = kit, { track } = this, taken: [number, number][] = []
    for (let i = 0; i < 7 && taken.length < 3; i++) {
      const px = x + (rand() - 0.5) * 8.4, pz = z + (rand() - 0.5) * 8.4, room = track.distance(px, pz) - track.edge
      if (room < 5 || taken.some(([a, b]) => Math.hypot(a - px, b - pz) < 4.6)) continue
      taken.push([px, pz])
      const b = solid.put({ x: px, z: pz }, track.points.reduce((a, b) => Math.hypot(b.x - px, b.z - pz) < Math.hypot(a.x - px, a.z - pz) ? b : a).yaw + (rand() < 0.5 ? Math.PI : 0)), what = rand(), stripe = pick(AWNINGS)
      if (what < 0.3) { b.box(shade(PAVING, 0.7), 2.3, 0.4, 2.3).box(0x5d4a3a, 1.9, 0.06, 1.9, { y: 0.38 }); tree(kit, px, pz, 1.2 + rand() * 0.4) }
      else if (what < 0.5) { // a parked car, facing along the road
        const t = TRAFFIC[0]
        t.build(b, pick(t.colours))
        for (const s of [-1, 1]) for (const w of [-0.3, 0.3]) b.cylinder(INK, 0.42, 0.3, { x: s - 0.15, y: 0.42, z: w * t.length, rz: -Math.PI / 2 }, 9)
      } else if (what < 0.72) for (const [u, v] of [[-1.3, -0.8], [1.3, 0.7]]) { // a café
        b.cylinder(0xe9e2d2, 0.55, 0.08, { x: u, y: 0.8, z: v }, 10).box(0x4a515c, 0.1, 2.3, 0.1, { x: u, z: v }).cone(stripe, 1.25, 0.5, { x: u, y: 2.2, z: v }, 8)
        for (const a of [0, 2.1, 4.2]) b.box(0x8a6b4c, 0.42, 0.5, 0.42, { x: u + Math.cos(a) * 0.95, z: v + Math.sin(a) * 0.95, ry: a })
      } else if (what < 0.88) { // a market stall
        b.box(0x9a774f, 3.2, 0.9, 1.4)
        for (let k = 0; k < 6; k++) b.box(k % 2 ? 0xf1e8d6 : stripe, 0.6, 0.08, 2.4, { x: (k - 2.5) * 0.6, y: 2.3, rx: 0.16 }).blob(pick([0xc77f45, 0x8fa24d, 0xd0a04a, RED]), 0.27, { x: (k - 2.5) * 0.5, y: 1, z: 0.62 })
        for (const s of [-1, 1]) for (const v of [-0.6, 0.6]) b.box(0x7b6048, 0.09, 2.3, 0.09, { x: s * 1.5, z: v })
      } else b.box(RED, 1.05, 2.5, 1.05).box(0xf3ead6, 1.1, 0.26, 1.1, { y: 2.1 }).box(shade(RED, 1.1), 1.2, 0.16, 1.2, { y: 2.5 }).box(0x9fc4cc, 1.09, 1.5, 0.7, { y: 0.45 }) // a phone box
    }
  }

  /** Where people stand: all along the start, and round the outside of the corners. */
  private stands(rand: () => number) {
    const { track } = this, { edge, def } = track, spots: { x: number; z: number; yaw: number }[] = []
    const row = (from: number, to: number, side: number, each: number) => { for (let s = from; s < to; s += each) for (const back of [0, 1.1]) {
      if (rand() < 0.25) continue
      const p = track.beside(s + rand() * 0.5, side * (edge + 1.25 + back + rand() * 0.3))
      if (!this.blocked(p.x, p.z, 6) && track.distance(p.x, p.z) > edge + 1 && !(def.water && inside([def.water], p.x, p.z))) spots.push({ x: p.x, z: p.z, yaw: p.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2) })
    } }
    row(-34, 26, -1, 1.15); row(-34, 26, 1, 1.15)
    for (const b of track.bends) { const mid = (b.from + b.to) / 2; row(mid - 14, b.to - 13, -b.side, 1.3); row(mid - 4, mid + 4, b.side, 1.5) }
    return spots
  }
  /** Lettering on the road, once the font has loaded. */
  private lettering() {
    const { track } = this, texts = ['HEAVY TRAFFIC', 'SLOW', 'NO PARKING', 'MIND THE LAMPPOST', 'KEEP LEFT', 'LOADING ONLY', 'UNSUITABLE FOR HGVS']
    void document.fonts.load('italic 900 100px Barlow').then(() => {
      let k = 0
      for (const { from } of track.fords) { // a warning, if there's a straight bit of road to put it on
        if ([-34, -22, -10].some(o => track.at(from + o).curve)) continue
        const p = track.beside(from - 22, 0)
        this.root.add(words('DEEP WATER', '#ffbe3d', track.half * 1.6, p.x, p.z, p.yaw + Math.PI, Y.mark + 0.009))
      }
      for (let s = 24; s < track.length - 50; s += 9) {
        if ([-12, 0, 12].some(o => track.at(s + o).curve) || track.fords.some(f => s > f.from - 42 && s < f.to + 14)) continue
        const p = track.beside(s, 0), t = texts[k++ % texts.length]
        this.root.add(words(t, '#e4dfd2', Math.min(track.half * 1.7, t.length * 1.6), p.x, p.z, p.yaw + Math.PI, Y.mark + 0.008)); s += 60
      }
    })
  }
  dispose() { dispose(this.root) }
}
/** One flag of the bunting, hanging point down. */
const FLAG = new ConeGeometry(1, 1, 3).rotateX(Math.PI)

/** Everyone who came to watch. They bounce. */
class Crowd {
  readonly root = new Group()
  private bodies: InstancedMesh
  private heads: InstancedMesh
  private people: { x: number; z: number; yaw: number; size: number; beat: number; jump: number }[]
  constructor(spots: { x: number; z: number; yaw: number }[], rand: () => number) {
    const b = new Batch(), h = new Batch(), tint = new Color()
    b.cylinder(0xffffff, 0.32, 0.95, {}, 7, 0.24).box(0xffffff, 0.86, 0.2, 0.22, { y: 0.66, z: 0.12, rx: -0.3 })
    h.blob(0xffffff, 0.25, { y: 1.16 })
    this.bodies = new InstancedMesh(b.geometry(), flat(), spots.length); this.heads = new InstancedMesh(h.geometry(), flat(), spots.length)
    this.people = spots.map(s => ({ ...s, size: 0.9 + rand() * 0.3, beat: rand() * 6, jump: rand() < 0.5 ? 0.12 + rand() * 0.3 : 0 }))
    spots.forEach((_, i) => {
      this.bodies.setColorAt(i, tint.set([CORAL, 0x3f7fd0, YELLOW, 0x37b78c, WHITE, 0x8d5bd1, 0x5a6470, 0xf27fb2][Math.floor(rand() * 8)]))
      this.heads.setColorAt(i, tint.set([0xf0c9a4, 0xc98f62, 0x8a5a3c, 0x5b3b29, 0xe3b48c][Math.floor(rand() * 5)]))
    })
    this.bodies.castShadow = true
    for (const m of [this.bodies, this.heads]) m.frustumCulled = false
    this.root.add(this.bodies, this.heads); this.update(0)
  }
  private m = new Matrix4(); private q = new Quaternion(); private p = new Vector3(); private s = new Vector3()
  update(time: number) {
    const { m, q, p, s } = this
    this.people.forEach((o, i) => {
      m.compose(p.set(o.x, o.jump * Math.abs(Math.sin(time * 5 + o.beat)), o.z), q.setFromAxisAngle(UP, o.yaw), s.setScalar(o.size))
      this.bodies.setMatrixAt(i, m); this.heads.setMatrixAt(i, m)
    })
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true
  }
}
const UP = new Vector3(0, 1, 0)

/** Water over the road: a sheet with ragged ends, and light sliding about on it. */
class Floods {
  readonly root = new Group()
  private glints: InstancedMesh
  private spots: { s: number; from: number; long: number; d: number; size: number; beat: number }[] = []
  private track: Track
  constructor(track: Track, rand: () => number) {
    this.track = track
    const pos: number[] = [], col: number[] = [], index: number[] = [], wide = track.edge + 0.1, ACROSS = 16, deep = new Color(0x3f7c8c), thin = new Color(0x8fb9bd), c = new Color()
    for (const { from, to } of track.fords) {
      const rows = Math.ceil((to - from + 6) / 1.2), start = pos.length / 3, wave = Array.from({ length: 6 }, () => rand() * 6)
      for (let i = 0; i <= rows; i++) for (let k = 0; k <= ACROSS; k++) {
        const u = k / ACROSS * 2 - 1, near = 1.3 * Math.sin(u * 5 + wave[0]) + 0.7 * Math.sin(u * 13 + wave[1]), far = 1.3 * Math.sin(u * 6 + wave[2]) + 0.7 * Math.sin(u * 11 + wave[3])
        const a = from - 1.5 + near, b = to + 1.5 + far, s = a + (b - a) * i / rows, p = track.beside(s, u * wide), edge = Math.min(1, Math.min(i, rows - i) / 3)
        pos.push(p.x, Y.flood, p.z); c.copy(thin).lerp(deep, edge * (0.8 + 0.2 * Math.sin(s * 0.6 + u * 4))); col.push(c.r, c.g, c.b, 0.25 + 0.57 * edge)
        if (i < rows && k < ACROSS) { const q = start + i * (ACROSS + 1) + k; index.push(q, q + ACROSS + 1, q + 1, q + 1, q + ACROSS + 1, q + ACROSS + 2) }
      }
      for (let i = 0; i < (to - from) * 1.6; i++) this.spots.push({ s: from + 1, from, long: to - from - 2, d: (rand() * 2 - 1) * (wide - 1), size: 0.7 + rand() * 1.8, beat: rand() * 40 })
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4)); g.setIndex(index); g.computeVertexNormals()
    if (g.attributes.normal.getY(0) < 0) { g.setIndex(index.map((_, i) => index[i - i % 3 + 2 - i % 3])); g.computeVertexNormals() }
    const sheet = new Mesh(g, new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false })); sheet.receiveShadow = true; sheet.renderOrder = 1
    this.glints = new InstancedMesh(new PlaneGeometry(1, 0.09).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xe8f6f6, transparent: true, opacity: 0.5, depthWrite: false }), this.spots.length)
    this.glints.frustumCulled = false; this.glints.renderOrder = 2; this.root.add(sheet, this.glints); this.update(0)
  }
  private m = new Matrix4(); private q = new Quaternion(); private p = new Vector3(); private v = new Vector3()
  update(time: number) {
    this.spots.forEach((o, i) => { // each one grows, drifts and goes, over and over
      const t = (time * 0.35 + o.beat) % 1, turn = Math.floor(time * 0.35 + o.beat), at = this.track.beside(o.from + 1 + (turn * 7.3 + o.beat * 11) % o.long, o.d + t * 1.2), size = o.size * Math.sin(Math.PI * t)
      this.glints.setMatrixAt(i, this.m.compose(this.p.set(at.x, Y.flood + 0.02, at.z), this.q.setFromAxisAngle(UP, at.yaw), this.v.set(size, 1, 1)))
    })
    this.glints.instanceMatrix.needsUpdate = true
  }
}

type End = [x: number, z: number, yaw: number, queue: number]
/** The end of a side street: a barrier, a sign, and everybody who didn't know. `yaw` points at the track. */
function closed({ solid, rand, pick }: Kit, track: Track, end: End, ends: End[]) {
  const [x, z, yaw, queue] = end
  const b = solid.put({ x, z }, yaw)
  for (const o of [-2.6, 0, 2.6]) { for (let i = 0; i < 5; i++) b.box(i % 2 ? RED : 0xffffff, 0.48, 0.42, 0.12, { x: o + (i - 2) * 0.48, y: 0.75, z: -1.6 }); for (const s of [-1, 1]) b.box(0x3b4048, 0.1, 1.2, 0.7, { x: o + s, z: -1.6 }) }
  b.box(RED, 2.9, 0.95, 0.1, { y: 1.35, z: -1.75 }).box(0xffffff, 2.5, 0.22, 0.12, { y: 1.72, z: -1.77 })
  let back = -3.6
  for (let i = 0; i < queue && back > -CELL * 1.7; i++) {
    const t = TRAFFIC[rand() < 0.5 ? 0 : Math.floor(rand() * TRAFFIC.length)], at = back - t.length / 2, px = 1.85 + (rand() - 0.5) * 0.3
    const hits = [-1, 0, 1].some(e => {
      const u = x + Math.cos(yaw) * px + Math.sin(yaw) * (at + e * t.length / 2), v = z - Math.sin(yaw) * px + Math.cos(yaw) * (at + e * t.length / 2)
      return track.distance(u, v) < track.edge + 2 || ends.some(o => o !== end && Math.hypot(o[0] - Math.sin(o[2]) * 1.6 - u, o[1] - Math.cos(o[2]) * 1.6 - v) < 3.6)
    })
    if (hits) { back -= 2; continue } // the track runs across here at an angle, or the street is shut at both ends
    b.offset = { x: x + Math.cos(yaw) * px + Math.sin(yaw) * at, z: z - Math.sin(yaw) * px + Math.cos(yaw) * at, ry: yaw + (rand() - 0.5) * 0.06 }
    t.build(b, pick(t.colours))
    for (const s of [-1, 1]) { b.box(0xff4a3a, 0.34, 0.2, 0.08, { x: s * 0.75, y: 0.75, z: -t.length / 2 - 0.02 }); for (const w of [-0.3, 0.3]) b.cylinder(INK, 0.42, 0.3, { x: s * 1 - 0.15, y: 0.42, z: w * t.length, rz: -Math.PI / 2 }, 9) }
    back -= t.length + 0.8 + rand() * 0.7
  }
}
function garden(kit: Kit, x: number, z: number) {
  const { ground, solid, rand } = kit, g = ground.at(x, z)
  g.quad(shade(GRASS, 0.92 + rand() * 0.12), CELL - 1.4, CELL - 1.4, 0, 0, 0.02).quad(0xbfa983, 1.4, CELL, 0, 0, 0.026)
  for (const s of [-1, 1]) hedge(kit, x + s * (CELL / 2 - 0.9), z, 0.7, CELL - 1.8, 0.8)
  solid.at(x, z).box(0x7d5d43, 0.5, 0.45, 1.8, { x: 1.4, z: 1 })
  tree(kit, x - 3, z - 2.6); tree(kit, x + 3.2, z + 3)
}
/** An office block, with its windows lit at whatever hour. */
function tower(b: Batch, glass: Batch, { rand, pick }: Kit, height: number) {
  const w = 8.6 + rand() * 1.6, d = 8.6 + rand() * 1.6, wall = pick([0x8b96a3, 0xa7a9ad, 0x76838f, 0xb7b0a4, 0x6f7a8c]), floors = Math.max(2, Math.round(height / 3)), top = floors * 3
  b.box(wall, w, top, d).box(shade(wall, 0.72), w - 0.8, 0.06, d - 0.8, { y: top })
  for (const s of [-1, 1]) b.box(shade(wall, 1.12), w + 0.1, 0.6, 0.3, { y: top, z: s * (d / 2 - 0.12) }).box(shade(wall, 1.12), 0.3, 0.6, d, { x: s * (w / 2 - 0.12), y: top })
  for (let f = 0; f < floors; f++) for (const s of [-1, 1]) {
    glass.box(shade(0x5f8a9c, 0.8 + rand() * 0.5), w - 1, 1.5, 0.08, { y: f * 3 + 1, z: s * (d / 2 + 0.01) }).box(shade(0x5f8a9c, 0.8 + rand() * 0.5), 0.08, 1.5, d - 1, { x: s * (w / 2 + 0.01), y: f * 3 + 1 })
    for (let k = -1; k <= 1; k++) b.box(wall, 0.3, 1.6, 0.12, { x: k * w / 4, y: f * 3 + 0.95, z: s * (d / 2 + 0.03) }).box(wall, 0.12, 1.6, 0.3, { x: s * (w / 2 + 0.03), y: f * 3 + 0.95, z: k * d / 4 })
  }
  b.box(0xb9bcbe, 2.4, 1.1, 1.9, { x: -w * 0.2, y: top, z: d * 0.18 }).box(shade(wall, 0.85), 2.6, 1.7, 2.6, { x: w * 0.2, y: top, z: -d * 0.18 })
  if (rand() < 0.35) b.cylinder(0xd5d2ca, 2.1, 0.08, { x: -w * 0.18, y: top + 0.1, z: -d * 0.2 }, 16).box(YELLOW, 0.3, 0.03, 1.5, { x: -w * 0.18 - 0.5, y: top + 0.19, z: -d * 0.2 }).box(YELLOW, 0.3, 0.03, 1.5, { x: -w * 0.18 + 0.5, y: top + 0.19, z: -d * 0.2 }).box(YELLOW, 0.9, 0.03, 0.3, { x: -w * 0.18, y: top + 0.19, z: -d * 0.2 }) // a helipad, for somebody important
  else if (rand() < 0.4) b.cylinder(0x8d9196, 0.08, 4, { x: w * 0.2, y: top + 1.7, z: -d * 0.18 }, 6).blob(RED, 0.2, { x: w * 0.2, y: top + 5.7, z: -d * 0.18 })
}
/** A warehouse: ribbed walls, big numbered doors, and a roof with more on it than the inside. */
function depot(b: Batch, glass: Batch, { rand, pick }: Kit, long: number, height: number) {
  const deep = CELL - 1.4, wall = pick([0x8fa3ad, 0xb9b2a5, 0x7f8f86, 0xa7977f, 0x6f7f95]), trim = pick([CORAL, YELLOW, 0x3f7fd0, GREEN, RED]), roof = pick([0x8a8f96, 0x9aa0a3, 0x7b8088])
  b.box(wall, long, height, deep).box(trim, long + 0.1, 0.7, deep + 0.1, { y: height - 0.9 })
  for (const s of [-1, 1]) b.gable(s < 0 ? roof : shade(roof, 0.96), shade(wall, 0.9), long + 0.3, 0.9, deep / 2 + 0.1, { y: height, z: s * deep / 4 })
  for (let x = -long / 2 + 0.5; x < long / 2; x += 1) for (const s of [-1, 1]) b.box(shade(wall, 0.88), 0.14, height - 1, 0.08, { x, z: s * deep / 2 })
  for (let x = -long / 2 + 3; x < long / 2 - 1; x += 5.6) for (const s of [-1, 1]) {
    glass.box(0x7fa9b4, 1.3, 0.1, 2.2, { x, y: height + 0.42, z: s * deep / 4 + 1.1, rx: 0.32 }); glass.box(0x7fa9b4, 1.3, 0.1, 2.2, { x, y: height + 0.42, z: s * deep / 4 - 1.1, rx: -0.32 })
    if (rand() < 0.5) b.cylinder(0xb9bcbe, 0.4, 0.8, { x: x + 2.4, y: height + 0.7, z: s * deep / 4 }, 10).cylinder(0x8d9196, 0.55, 0.16, { x: x + 2.4, y: height + 1.5, z: s * deep / 4 }, 10)
    // A loading bay, with rubber round it, a step, and a light over it.
    b.box(INK, 3.1, 3.6, 0.3, { x, y: 0.4, z: s * deep / 2 }).box(0xe4dfd2, 2.5, 3.1, 0.36, { x, y: 0.5, z: s * deep / 2 }).box(0x55565f, 3.2, 0.5, 0.7, { x, z: s * (deep / 2 + 0.3) }); for (let k = 0; k < 4; k++) b.box(0xb9b2a5, 2.5, 0.05, 0.4, { x, y: 1.1 + k * 0.7, z: s * deep / 2 })
    for (const o of [-1.7, 1.7]) b.box(YELLOW, 0.22, 1, 0.22, { x: x + o, z: s * (deep / 2 + 0.55) })
    glass.box(0xf0ead6, 0.7, 0.16, 0.3, { x, y: 4.15, z: s * (deep / 2 + 0.2) })
  }
}
const TINS = [0xb5483d, 0x3f6f9a, 0x4f7f6a, 0xd08a3c, 0x8b8f96, 0xd9cdb5, 0x7a5a86]
/** Shipping containers, piled up. The ones by the road aren't piled high. */
function stacks(b: Batch, ground: Batch, { rand, pick }: Kit, long: number, room: number) {
  ground.quad(0x8d8a84, long + 1, CELL - 0.4, 0, 0, 0.02)
  for (let x = -long / 2 + 3.2; x < long / 2 - 2; x += 6.6) for (let k = 0; k < 4; k++) {
    const high = Math.min(1 + Math.floor(room / 5), Math.floor(rand() * 4.4)), z = (k - 1.5) * 2.75
    for (let y = 0; y < high; y++) {
      const c = pick(TINS), at = { x: x + (rand() - 0.5) * 0.3, y: y * 2.5, z }
      b.box(c, 6, 2.42, 2.4, at).box(shade(c, 0.78), 6.06, 0.16, 2.46, at).box(shade(c, 1.15), 5.8, 0.03, 2.2, { ...at, y: at.y + 2.42 })
      for (let i = 0; i < 9; i++) b.box(shade(c, 0.84), 0.14, 2.1, 2.46, { ...at, x: at.x - 2.6 + i * 0.65, y: at.y + 0.2 }); if (y === high - 1) for (let i = 0; i < 9; i++) b.box(shade(c, 0.92), 0.12, 0.05, 2.1, { ...at, x: at.x - 2.6 + i * 0.65, y: at.y + 2.43 })
    }
  }
}
/** A dockside crane, with somebody else's box on the end of it. */
function crane(b: Batch, { pick }: Kit) {
  const c = 0xe0a63c
  for (const x of [-3.4, 3.4]) { for (const z of [-3, 3]) b.box(c, 0.6, 12, 0.6, { x, z }).box(INK, 1, 0.7, 1.4, { x, z }); b.box(shade(c, 0.85), 0.5, 0.5, 6, { x, y: 5.5 }).box(shade(c, 0.85), 0.5, 0.5, 6, { x, y: 11.6 }) }
  for (const z of [-3, 3]) b.box(shade(c, 0.85), 7, 0.5, 0.5, { y: 11.6, z })
  for (const x of [-1.2, 1.2]) b.box(c, 0.5, 0.7, 24, { x, y: 12.2, z: 6 }); for (let z = -5; z < 18; z += 2) b.box(shade(c, 0.85), 2.4, 0.25, 0.25, { y: 12.4, z })
  b.box(0xd9d4c8, 2.6, 2.2, 3, { y: 12.8, z: -3.4 }).box(INK, 2, 0.5, 2, { y: 11.6, z: 12 }); for (const x of [-1, 1]) b.box(INK, 0.07, 6, 0.07, { x, y: 5.6, z: 12 })
  b.box(pick(TINS), 6, 2.4, 2.4, { y: 3.2, z: 12 })
}
/** The river wall, boats, and a railing for leaning on. */
function river(kit: Kit, [x0, z0, x1]: Area, track: Track, taken: (x: number) => boolean) {
  const { solid, rand, pick } = kit, wall = (Math.floor(z0 / CELL) + 1) * CELL - CELL / 2 // where the first row of water starts
  for (let x = Math.max(x0, -270); x < Math.min(x1, 270); x += 4) {
    const b = solid.at(x, wall)
    b.box(0x9d9384, 4, 0.95, 0.6, { y: -0.65, z: 0.2 })
    if (track.distance(x, wall) > track.edge + 0.8) b.box(0x3b4048, 4, 0.09, 0.09, { y: 1, z: 0 }).box(0x3b4048, 0.1, 1, 0.1, { z: 0 })
  }
  for (let x = -190; x < 220; x += 96) if (track.distance(x, wall) > track.edge + 5 && !taken(x)) crane(solid.put({ x, z: wall + 1 }, 0, 0), kit)
  for (let x = -230; x < 240; x += 34 + rand() * 26) {
    const b = solid.put({ x, z: wall + 12 + rand() * 12 }, Math.PI / 2 + (rand() - 0.5) * 0.1, -0.6), long = 9 + rand() * 7, hull = pick([0x2f5f74, 0x7a3f4a, 0x3f6b4f, 0xe9e2d2])
    b.prism(hull, [[1.6, -long / 2], [1.6, long * 0.28], [0, long / 2], [-1.6, long * 0.28], [-1.6, -long / 2]].map(([u, v]): [number, number] => [u, v]).reverse(), 1.1, {}, 1.04, 0x9a7550)
    b.box(WHITE, 2, 1.3, long * 0.4, { y: 1.1, z: -long * 0.14 }).box(shade(hull, 1.2), 2.3, 0.14, long * 0.44, { y: 2.4, z: -long * 0.14 })
  }
}

/** Worn painted lettering that lies on the ground. */
export function words(text: string, colour: string, width: number, x: number, z: number, ry: number, y = 0.02) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, font = 'italic 900 150px Barlow, sans-serif'
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(text).width) + 30; canvas.height = 150
  ctx.font = font; ctx.fillStyle = colour; ctx.textBaseline = 'middle'; ctx.fillText(text, 15, 80)
  ctx.globalCompositeOperation = 'destination-out'
  const rand = seeded(text.length * 97 + 5)
  for (let i = 0; i < canvas.width / 5; i++) ctx.fillRect(rand() * canvas.width, rand() * 150, 3 + rand() * 16, 2 + rand() * 4)
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4
  const m = new Mesh(new PlaneGeometry(width, width * canvas.height / canvas.width).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map, transparent: true, depthWrite: false, opacity: 0.85 }))
  m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true
  return m
}

function tree({ solid, leaves, rand }: Kit, x: number, z: number, r = 1.6 + rand() * 0.9) {
  solid.at(x, z).cylinder(0x6b5140, 0.18, r * 1.3, {}, 6)
  const b = leaves.at(x, z), light = 0.74 + rand() * 0.16
  b.blob(shade(0xffffff, light * 0.66), r, { y: r * 1.5, sy: 0.75, ry: rand() * 6 })
  for (let i = 0, a = rand() * 6; i < 5; i++, a += 1.26 + rand() * 0.3) { // clumps round the crown, lighter towards the top
    const q = r * (0.42 + rand() * 0.16), high = rand()
    b.blob(shade(0xffffff, light * (0.8 + high * 0.24)), q, { x: Math.cos(a) * r * 0.62, y: r * (1.75 + high * 0.35), z: Math.sin(a) * r * 0.62, sy: 0.85, ry: rand() * 6, rx: rand() })
  }
  b.blob(shade(0xffffff, light * 1.12), r * 0.5, { x: -r * 0.1, y: r * 2.2, z: -r * 0.1, sy: 0.8, ry: rand() * 6 })
}
function hedge({ solid, rand }: Kit, x: number, z: number, w: number, d: number, h = 1) { solid.at(x, z).box(shade(HEDGE, 0.86 + rand() * 0.28), w, h * (0.9 + rand() * 0.2), d) }

/** Lays something flat on one side of a pitched roof. `down` runs from 0 at the ridge to 1 at the gutter. */
const onRoof = (b: Batch, colour: Colour, w: number, l: number, x: number, down: number, side: number, y: number, h: number, d: number, thick = 0.05) => {
  const pitch = Math.atan2(h, d / 2)
  b.box(colour, w, thick, l, { x, y: y + h * (1 - down), z: side * down * d / 2, rx: side * pitch })
}
function terrace(b: Batch, glass: Batch, { rand, pick }: Kit, length: number) {
  const n = Math.max(1, Math.round(length / 5.2)), w = length / n, d = 8, wall = pick(WALLS), tile = pick(ROOFS)
  for (let i = 0; i < n; i++) {
    const x = -length / 2 + w * (i + 0.5), top = 4.3 + (i % 2) * 0.18 + rand() * 0.15, h = 2.3, roof = shade(tile, 0.86 + rand() * 0.3), deep = d + 0.7
    b.box(rand() < 0.3 ? pick(WALLS) : shade(wall, 0.95 + rand() * 0.1), w, top, d, { x })
    b.gable(roof, wall, w, h, deep, { x, y: top })
    for (const s of [-1, 1]) {
      for (const v of [0.24, 0.46, 0.68, 0.9]) onRoof(b, shade(roof, 0.8), w, 0.07, x, v, s, top, h, deep, 0.03)
      if (rand() < 0.45) { const v = 0.35 + rand() * 0.25, u = x + (rand() - 0.5) * w * 0.4; onRoof(b, 0xd9d4c8, 1.1, 1.4, u, v, s, top, h, deep, 0.09); onRoof(glass, 0x5f8a9c, 0.86, 1.16, u, v, s, top, h, deep, 0.13) }
      else if (rand() < 0.25) for (let k = 0; k < 3; k++) onRoof(b, 0x2f3c55, 0.95, 1.5, x - 1.05 + k * 1.05, 0.5, s, top, h, deep, 0.1) // solar panels
      b.box(pick([0x4f6f7a, 0x8a5f7a, 0x5d7d56, 0xc6a353]), 0.95, 2.1, 0.1, { x: x - w * 0.24, z: s * (d / 2 + 0.03) })
      for (const [u, v] of [[0.2, 0.9], [0.2, 2.7], [-0.24, 2.7]]) glass.box(0x54707f, 1.1, 1.1, 0.1, { x: x + w * u, y: v, z: s * (d / 2 + 0.02) })
      b.box(shade(HEDGE, 0.85 + rand() * 0.3), w * 0.5, 0.7, 0.45, { x: x + w * 0.2, z: s * (d / 2 + 0.45) })
      if (rand() < 0.5) b.box(pick([0x4d6b4f, 0x4a5a78, 0x5b5b5b]), 0.5, 0.95, 0.5, { x: x - w * 0.44, z: s * (d / 2 + 0.4) }) // wheelie bin
    }
    b.box(shade(roof, 0.7), w, 0.16, 0.3, { x, y: top + h - 0.06 })
    b.box(shade(wall, 0.72), 0.75, 1.5, 1.3, { x: x + w / 2 - 0.4, y: top + h - 0.75 }).box(shade(wall, 0.55), 0.9, 0.14, 1.45, { x: x + w / 2 - 0.4, y: top + h + 0.72 })
    for (const z of [-0.36, 0.05, 0.42]) b.cylinder(0xa86f50, 0.13, 0.42, { x: x + w / 2 - 0.4, y: top + h + 0.85, z }, 7)
    if (rand() < 0.4) b.cylinder(0xd5d2ca, 0.38, 0.08, { x: x - w * 0.3, y: top + h * 0.75, z: 1.2, rx: 1.1 }, 9) // satellite dish
  }
}
function shops(b: Batch, glass: Batch, { rand, pick }: Kit, length: number) {
  const n = Math.max(1, Math.round(length / 9)), w = length / n, d = 8.3
  for (let i = 0; i < n; i++) {
    const x = -length / 2 + w * (i + 0.5), top = 4.2 + rand() * 2.2, wall = pick(WALLS), felt = pick(FELT), stripe = pick(AWNINGS)
    b.box(wall, w - 0.1, top, d, { x })
    b.box(felt, w - 0.7, 0.05, d - 0.6, { x, y: top })
    for (const s of [-1, 1]) b.box(shade(wall, 0.88), w - 0.1, 0.5, 0.3, { x, y: top, z: s * (d / 2 - 0.15) }).box(shade(wall, 0.88), 0.3, 0.5, d, { x: x + s * (w / 2 - 0.2), y: top })
    for (let k = 0; k < 4; k++) { const pw = 1 + rand() * 3, pd = 0.8 + rand() * 2.5; b.box(shade(felt, 0.84 + rand() * 0.3), pw, 0.02, pd, { x: x + (rand() - 0.5) * (w - 1.2 - pw), y: top + 0.05 + k * 0.004, z: (rand() - 0.5) * (d - 1.2 - pd) }) }
    // One thing in each quarter of the roof.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const u = x + sx * w * 0.24, v = sz * d * 0.23, y = top + 0.05, what = rand()
      if (what < 0.2) { b.box(0xb9bcbe, 1.5, 0.9, 1.5, { x: u, y, z: v }).cylinder(0x4a4d55, 0.55, 0.06, { x: u, y: y + 0.9, z: v }, 12); for (const a of [0, 1.57]) b.box(0x8d9196, 1, 0.03, 0.14, { x: u, y: y + 0.97, z: v, ry: a + 0.4 }) } // air conditioning
      else if (what < 0.4) { b.box(0xd9d4c8, 2.1, 0.3, 1.5, { x: u, y, z: v }); glass.box(0x6b97a6, 1.8, 0.1, 1.2, { x: u, y: y + 0.28, z: v }) } // skylight
      else if (what < 0.52) { b.cylinder(0x8a6b4c, 0.95, 1.5, { x: u, y: y + 0.4, z: v }, 10).cone(0x5d6067, 1.1, 0.6, { x: u, y: y + 1.9, z: v }, 10) } // water tank
      else if (what < 0.66) { // washing line
        for (const s of [-1, 1]) b.box(0xb7b2a6, 0.08, 1.6, 0.08, { x: u + s * 1.5, y, z: v })
        b.box(0xe9e6de, 3, 0.03, 0.03, { x: u, y: y + 1.5, z: v })
        for (let k = 0; k < 4; k++) b.box(pick([0xf1ede2, 0x7fa3b8, 0xd9b45f, 0xa9c08d, 0xe3b7c0]), 0.5, 0.9, 0.05, { x: u - 1.05 + k * 0.7, y: y + 0.6, z: v, rx: 0.5 })
      } else if (what < 0.78) { b.box(0x7b6048, 1.7, 0.35, 1.1, { x: u, y, z: v }); for (let k = 0; k < 6; k++) b.blob(k % 2 ? 0x7d9050 : 0x93a35c, 0.26, { x: u - 0.6 + (k % 3) * 0.6, y: y + 0.45, z: v - 0.25 + Math.floor(k / 3) * 0.5 }) } // planter
      else if (what < 0.86) { b.cylinder(0x8d9196, 0.24, 0.8, { x: u, y, z: v }, 8).cylinder(0x6b6e75, 0.34, 0.12, { x: u, y: y + 0.8, z: v }, 8) } // flue
      else if (what < 0.93) { b.cylinder(0xf1e8d6, 1.05, 0.1, { x: u, y: y + 1.5, z: v }, 8).cylinder(stripe, 0.7, 0.1, { x: u, y: y + 1.56, z: v }, 8).box(0x5b4636, 0.08, 1.5, 0.08, { x: u, y, z: v }) } // parasol
    }
    for (const s of [-1, 1]) {
      const z = s * d / 2, strips = Math.round((w - 1.2) / 0.55), a = (w - 1.2) / strips
      for (let k = 0; k < strips; k++) b.box(k % 2 ? 0xf1e8d6 : stripe, a, 0.07, 1.25, { x: x - (w - 1.2) / 2 + a * (k + 0.5), y: 2.6, z: z + s * 0.55, rx: s * 0.36 })
      b.box(shade(stripe, 0.7), w - 1, 0.65, 0.14, { x, y: 3, z: z + s * 0.02 })
      glass.box(0x7fa9b4, w - 1.6, 1.7, 0.08, { x, y: 0.6, z: z + s * 0.02 })
      if (rand() < 0.6) for (let k = 0; k < 3; k++) b.box(0x9a774f, 0.62, 0.5, 0.5, { x: x - 1.6 + k * 0.75, z: z + s * 0.34 }).blob(pick([0xc77f45, 0x8fa24d, 0xd0a04a]), 0.24, { x: x - 1.6 + k * 0.75, y: 0.55, z: z + s * 0.34 })
    }
  }
}
export const dispose = (root: Group) => root.traverse(o => {
  const m = o as Mesh
  if (!m.isMesh) return
  m.geometry.dispose()
  for (const x of [m.material].flat() as Material[]) { (x as MeshBasicMaterial).map?.dispose(); x.dispose() }
})
