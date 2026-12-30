import { TRUCK } from './Truck.ts'
import type { Truck, Drive } from './Truck.ts'
import { clamp, wrap } from './Track.ts'
import type { RacingLine } from './Track.ts'

const WIDE = TRUCK.halfWidth * 2
/** How the rivals drive: how far ahead they aim (m, and s), how sharply they steer, and how much of the grip and brakes they plan on. */
const STYLE = { reach: 6.5, look: 0.22, gain: 3, grip: 0.9, brakes: 0.62 }

/** Whether two trucks overlap along the road, trailers included. `gap` is how far ahead `o` is. */
const beside = (gap: number, a: Truck, o: Truck) => gap > 0 ? gap < a.def.half + o.back + 0.5 : -gap < o.def.half + a.back + 0.5

/** Drives one truck round the racing line: brakes for corners, pulls out to pass, and boosts down the straights. */
export class Driver {
  readonly truck: Truck
  private line: RacingLine
  /** The fastest it should go at each point, so that there's always room to brake. */
  private limits: Float32Array
  /** 0 keeps out of the way, 1 doesn't move over for anyone. */
  nerve = 0.5
  /** Multiplies its speed in the corners. */
  pace = 1
  private aside = 0

  constructor(truck: Truck, line: RacingLine) {
    this.truck = truck; this.line = line
    const n = line.curve.length, { step } = line.track
    this.limits = line.curve.map((k, i) => Math.min(90, Math.sqrt(truck.gripAt(i * step) * STYLE.grip / Math.max(k, 1e-4))))
    for (let i = 2 * n - 1; i >= 0; i--) this.limits[i % n] = Math.min(this.limits[i % n], Math.sqrt(this.limits[(i + 1) % n] ** 2 + 2 * TRUCK.braking * STYLE.brakes * step))
  }
  /** The slowest it will have to be going within `ahead` metres. */
  private slowest(ahead: number) { let v = 90; for (let d = 0; d < ahead; d += 4) v = Math.min(v, this.limits[this.line.track.index(this.truck.s + d)]); return v }

  drive(dt: number, others: readonly Truck[]): Drive {
    const { truck, line } = this, { track } = line, aim = truck.s + STYLE.reach + Math.max(0, truck.v) * STYLE.look, room = track.half - TRUCK.halfWidth
    const want = line.offset[track.index(aim)]
    let limit = this.limits[track.index(truck.s)] * this.pace, shift = 0
    // Pull out to pass a slower truck ahead, or sit behind it if there's no room.
    for (const o of others) {
      if (o === truck) continue
      const gap = track.gap(truck.s, o.s), clear = gap - o.back - truck.def.half // from its nose to the other's back doors
      if (gap <= 0 || clear > 8 + Math.max(0, truck.v - o.v) * 1.6 || o.v > truck.v + 2) continue
      if (Math.abs(o.d - (want + shift)) < WIDE + 0.35) {
        const side = o.d > 1 ? -1 : o.d < -1 ? 1 : truck.d >= o.d ? 1 : -1
        shift = clamp(o.d + side * (WIDE + 0.7), -room, room) - want
      }
      if (clear < 1.8 && Math.abs(o.d - truck.d) < WIDE - 0.3) limit = Math.min(limit, Math.max(4, o.v * (0.96 + this.nerve * 0.05)))
    }
    this.aside += clamp(shift - this.aside, -8 * dt, 8 * dt)
    let target = clamp(want + this.aside, -track.half, track.half)
    // Leave room for a truck alongside: a polite driver a lot, and a rude one a coat of paint.
    const space = WIDE + 0.7 - this.nerve * 0.5
    for (const o of others) if (o !== truck && beside(track.gap(truck.s, o.s), truck, o)) target = o.d > truck.d ? Math.min(target, o.d - space) : Math.max(target, o.d + space)
    target = clamp(target, -track.half, track.half)

    const p = track.beside(aim, target), slip = wrap(truck.yaw - truck.way)
    const turn = wrap(Math.atan2(p.x - truck.x, p.z - truck.z) - truck.yaw + slip * 0.5) // steer for where the truck is going, as well as where it points
    const over = truck.v - limit, clear = this.slowest(20 + truck.v) > truck.v + 4
    const boost = clear && over < -2 && Math.abs(turn) < 0.12 && truck.v > 14 && (truck.boosting ? truck.charge > 0 : truck.charge > 0.75 - this.nerve * 0.45) ? 1 : 0
    return { steer: clamp(-turn * STYLE.gain, -1, 1), throttle: over < 0 ? clamp(0.35 - over * 0.5, 0, 1) : 0, brake: over > 1.2 ? clamp(over * 0.22, 0.15, 1) : 0, boost, handbrake: 0 }
  }
}
