import { clamp, wrap } from './Track.ts'
import type { Track } from './Track.ts'

export interface Drive { steer: number; throttle: number; brake: number; boost: number; handbrake: number }
export const COAST: Drive = { steer: 0, throttle: 0, brake: 0, boost: 0, handbrake: 0 }

/** What every truck shares. */
export const TRUCK = {
  halfWidth: 1.45,
  top: 34, // m/s
  accel: 13.5, // m/s² from rest, falling to nothing at top speed
  braking: 26,
  reverse: 7,
  corner: 20, // the most the tyres turn the truck (m/s²)
  steer: 2.3, // the most the nose turns (rad/s)
  /** Water holds a truck back by this share of its speed every second. */
  ford: 0.6,
  /** Boost: more push and more speed. A full gauge lasts `lasts` seconds. A slipstream fills it, and so do kerbs: this much of it a second. */
  boost: { push: 13, top: 1.22, lasts: 2.2, tow: 0.17, kerb: 0.2 },
  /**
   * The wobble: the body is a weight on a spring. `lean` is how far it goes over in a corner (rad for each m/s²), `spring` how quickly
   * it comes back, and `damping` how soon it settles, which isn't very. Past `tip` (rad) two of the wheels are off the ground.
   */
  wobble: { lean: 0.0088, spring: 25, damping: 2.1, tip: 0.27, kerb: 0.07, most: 0.5 },
}
export type Model = 'red' | 'loretta' | 'ingrid' | 'nigel'
export interface Trailer { /** From the middle of the truck back to the hitch, from there to the axles, and to the back doors (m). */ hitch: number; axle: number; length: number }
export interface TruckDef {
  id: Model; name: string; note: string; colour: number; number: number
  top: number; accel: number; corner: number
  /** Above 1 leans less, and settles sooner. */
  steady: number
  weight: number
  /** Half its length, without the trailer (m). */
  half: number
  trailer?: Trailer
}
/** A little better at one thing each, as a share of the standard truck. */
export const TRUCKS: TruckDef[] = [
  { id: 'red', name: 'Big Red', note: 'Finally put down all those boxes', colour: 0xdf3b30, number: 1, top: 1, accel: 1, corner: 1, steady: 1, weight: 1, half: 3.75 },
  { id: 'loretta', name: 'Loretta', note: 'All bonnet, and hates a corner', colour: 0x3f7fd0, number: 18, top: 1.045, accel: 1, corner: 0.95, steady: 1.12, weight: 1.1, half: 3.8 },
  { id: 'ingrid', name: 'Ingrid', note: 'Nippy, tidy, and very, very tall', colour: 0x37b78c, number: 44, top: 0.97, accel: 1.1, corner: 1.06, steady: 0.88, weight: 0.85, half: 2.95 },
  { id: 'nigel', name: 'Nigel', note: 'Slow to leave, hard to argue with', colour: 0xffc23d, number: 40, top: 1.03, accel: 0.88, corner: 0.98, steady: 1.05, weight: 1.9, half: 2.75, trailer: { hitch: 1.3, axle: 5.6, length: 7.1 } },
]

/** What the garage has in stock. Each truck comes in one of these. */
export const PAINTS: [name: string, colour: number][] = [
  ['Delivery red', 0xdf3b30], ['Coral', 0xff8f7a], ['Marmalade', 0xf08a2c], ['Custard', 0xffc23d],
  ['Pistachio', 0x37b78c], ['Duck egg', 0x7ccbd6], ['Council blue', 0x3f7fd0], ['Plum', 0x8d5bd1],
]
/** The furthest a trailer folds round (rad). */
const FOLD = 1.05

/**
 * An arcade truck. It has a speed, a way it is going and a way it is pointing: the tyres pull the first of those round to the
 * second, but only so hard, so going in too fast runs wide. The handbrake lets the tail go. On top of that sits the body, which
 * leans out of corners, swings back too far, and lifts two wheels if it's thrown from one side to the other.
 */
export class Truck {
  readonly track: Track
  readonly def: TruckDef
  x = 0; z = 0
  /** Where the nose points, and which way the truck is going. They differ in a slide. */
  yaw = 0; way = 0
  v = 0
  /** On the track: how far round (m) and how far right of the middle (m). */
  s = 0; d = 0
  /** Angle from the road's direction. */
  angle = 0
  curve = 0
  steer = 0; throttle = 0
  braking = false; boosting = false
  /** 0 to 1. */
  charge = 0
  /** How hard the tyres are sliding, 0 to 1. */
  slide = 0
  /** Which kerb two of the wheels are on: 1 right, -1 left, 0 neither. */
  kerb = 0
  /** Two wheels up on the pavement, where there's no kerb. */
  paved = false
  cobbled = false; wet = false
  /** How far the body leans (rad), positive to the driver's right, and how fast that is changing. */
  sway = 0; private swing = 0
  /** How far off the ground two of the wheels are, 0 to 1. */
  tipping = 0
  /** How deep in the slipstream of the truck in front, 0 to 1. The race works it out. */
  tow = 0
  /** Which way the trailer points, if there is one. */
  tail = 0
  /** Hardest knock since the game last read it (m/s). */
  hit = 0
  /** Share of the standard power: how rivals are made slower. */
  power = 1

  constructor(track: Track, def: TruckDef) { this.track = track; this.def = def }

  reset(s: number, d: number) {
    const p = this.track.beside(s, d)
    Object.assign(this, { x: p.x, z: p.z, yaw: p.yaw, way: p.yaw, tail: p.yaw, v: 0, steer: 0, throttle: 0, slide: 0, hit: 0, sway: 0, swing: 0, tipping: 0, tow: 0, braking: false, boosting: false, s: this.track.lap(s) })
    this.settle()
    if (this.def.trailer) { // on a bend, the trailer starts off round it as well
      const { hitch, axle } = this.def.trailer, h = this.hitch(hitch), back = this.track.beside(s - hitch - axle, d)
      this.tail = Math.atan2(h.x - back.x, h.z - back.z)
    }
  }
  get top() { return TRUCK.top * this.def.top * this.power }
  /** How hard the tyres can turn it at a point on the track, on dry legs and all its wheels. */
  gripAt(s: number) { return TRUCK.corner * this.def.corner * this.track.grip(s) }
  get grip() { return this.gripAt(this.s) * (1 - 0.35 * this.tipping) }
  /** From the middle of the truck to the very back of it, trailer and all (m). */
  get back() { const { half, trailer: t } = this.def; return t ? t.hitch + t.length : half }
  /** How much of the truck reaches out sideways across the road (m). */
  private get reach() { return Math.abs(Math.cos(this.angle)) * TRUCK.halfWidth + Math.abs(Math.sin(this.angle)) * this.def.half }
  private hitch(back: number) { return { x: this.x - Math.sin(this.yaw) * back, z: this.z - Math.cos(this.yaw) * back } }

  step(dt: number, { steer, throttle, brake, boost, handbrake }: Drive) {
    const { wobble } = TRUCK
    this.steer = steer; this.throttle = throttle
    this.boosting = boost > 0 && this.charge > 0 && this.v > 2
    if (this.boosting) this.charge = Math.max(0, this.charge - dt / TRUCK.boost.lasts)
    this.braking = brake > 0 && this.v > 0.5

    // Pedals.
    const top = this.top * (this.boosting ? TRUCK.boost.top : 1) * (this.paved ? 0.72 : 1) * (1 + 0.03 * this.tow)
    if (brake > 0) this.v = this.v > 0.3 ? Math.max(0, this.v - TRUCK.braking * brake * dt) : Math.max(-TRUCK.reverse, this.v - TRUCK.accel * 0.5 * dt)
    else if ((throttle > 0 || this.boosting) && !handbrake) {
      const push = TRUCK.accel * this.def.accel * (0.55 + 0.45 * this.power) * throttle * Math.max(0, 1 - (Math.max(0, this.v) / top) ** 2) * 1.3 + (this.boosting ? TRUCK.boost.push * Math.max(0, 1 - this.v / top) * 2 : 0)
      this.v += (this.v < 0 ? TRUCK.braking : push) * dt
    } else this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 4 * dt)
    if (handbrake > 0) this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 11 * dt)
    if (this.v > top) this.v = Math.max(top, this.v - (this.paved ? 20 : 8) * dt)
    if (this.wet) this.v -= this.v * TRUCK.ford * dt

    // Steering turns the nose. The tyres then turn the truck, as hard as they can and no harder.
    const speed = Math.abs(this.v), loose = handbrake > 0 && speed > 6, grip = this.grip
    const slip = wrap(this.yaw - this.way), most = loose ? 0.9 : 0.4, turning = -steer * Math.sign(this.v || 1)
    let turn = turning * Math.min(TRUCK.steer * clamp(speed / 6, 0, 1), grip * (loose ? 2.2 : 1.32) / Math.max(speed, 1))
    if (turn * slip > 0) turn *= Math.max(0, 1 - Math.abs(slip) / most) // the further out the tail, the less it turns
    this.yaw = wrap(this.yaw + turn * dt)
    const pull = Math.min(grip * (loose ? 0.75 : 1) / Math.max(speed, 1), 9)
    const off = wrap(this.yaw - this.way), fix = clamp(off, -pull * dt, pull * dt)
    this.way = wrap(this.way + fix)
    if (speed < 3) this.way = this.yaw
    this.v -= this.v * Math.sin(off - fix) ** 2 * 1.5 * dt // tyres going sideways slow it down
    this.slide = speed < 5 ? 0 : clamp((Math.abs(slip) - 0.16) * 3.4, 0, 1)
    if (loose) this.slide = Math.max(this.slide, 0.45)
    if (this.braking && speed > 18 && brake > 0.7) this.slide = Math.max(this.slide, 0.35)

    // The wobble. Corners push the body outwards, a kerb lifts one side, and cobbles never let it rest.
    const { steady } = this.def, shake = this.cobbled ? (Math.sin(this.s * 1.3) + Math.sin(this.s * 2.9)) * Math.min(1, speed / 25) * 0.55 : 0
    const lean = clamp(this.v * fix / dt * wobble.lean / steady, -0.3, 0.3) - this.kerb * wobble.kerb
    this.swing += ((lean - this.sway) * wobble.spring - this.swing * wobble.damping * steady + shake) * dt
    this.sway = clamp(this.sway + this.swing * dt, -wobble.most, wobble.most)
    this.tipping = clamp((Math.abs(this.sway) - wobble.tip) / 0.14, 0, 1)
    this.v -= this.v * 0.3 * this.tipping * dt

    const { trailer } = this.def, was = trailer && this.hitch(trailer.hitch)
    this.x += Math.sin(this.way) * this.v * dt; this.z += Math.cos(this.way) * this.v * dt
    this.settle()
    this.barrier(dt)
    if (trailer) this.follow(trailer, was!, dt)

    // A slipstream or two wheels on a kerb fill the boost. Two wheels on the pavement only slow the truck down.
    const side = Math.sign(this.d) || 1, up = Math.abs(this.d) + this.reach - 0.25 > this.track.half
    this.kerb = up && this.track.kerb(this.s, side) ? side : 0
    this.paved = up && !this.kerb
    if (this.v > 8 && !this.boosting) this.charge = Math.min(1, this.charge + ((this.kerb ? TRUCK.boost.kerb : 0) + (this.tow ? TRUCK.boost.tow * (0.4 + 0.6 * this.tow) : 0)) * dt)
  }

  /** Works out where on the track the truck is. */
  settle() {
    const at = this.track.locate(this.x, this.z, this.s)
    this.s = at.s; this.d = at.d; this.curve = at.frame.curve; this.angle = wrap(this.yaw - at.frame.yaw)
    this.cobbled = this.track.cobbled(this.s); this.wet = this.track.flooded(this.s)
  }
  /** The trailer goes wherever its wheels are pulled, which is a little inside where the truck went. */
  private follow({ hitch, axle, length }: Trailer, was: { x: number; z: number }, dt: number) {
    const h = this.hitch(hitch), dx = h.x - was.x, dz = h.z - was.z
    this.tail += (dx * Math.cos(this.tail) - dz * Math.sin(this.tail)) / axle
    // Neither end of it goes through a barrier: it swings back, and drags.
    for (const part of [length, axle * 0.6]) {
      const x = h.x - Math.sin(this.tail) * part, z = h.z - Math.cos(this.tail) * part, at = this.track.locate(x, z, this.s - part), over = Math.abs(at.d) - (this.track.edge - TRUCK.halfWidth)
      if (over <= 0) continue
      const side = Math.sign(at.d), rx = -Math.cos(at.frame.yaw), rz = Math.sin(at.frame.yaw)
      this.tail = Math.atan2(h.x - (x - rx * side * over), h.z - (z - rz * side * over))
      this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 9 * dt)
    }
    this.tail = wrap(this.yaw - clamp(wrap(this.yaw - this.tail), -FOLD, FOLD))
  }
  /** Keeps the whole truck, not just its middle, inside the barriers. A graze costs little, and head-on costs nearly everything. */
  private barrier(dt: number) {
    const limit = this.track.edge - this.reach
    if (Math.abs(this.d) <= limit) return
    const side = Math.sign(this.d), road = wrap(this.yaw - this.angle), rx = -Math.cos(road), rz = Math.sin(road), over = Math.abs(this.d) - limit
    this.x -= rx * side * over; this.z -= rz * side * over; this.d = side * limit
    let vx = Math.sin(this.way) * this.v, vz = Math.cos(this.way) * this.v
    const into = (vx * rx + vz * rz) * side
    if (into > 0) {
      this.hit = Math.max(this.hit, into)
      this.swing += side * into * 0.05 // the body carries on
      vx -= rx * side * into * 1.25; vz -= rz * side * into * 1.25
      this.head(vx, vz)
      this.v *= 1 - Math.min(0.35, into * 0.018)
    }
    this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 13 * dt) // scraping along it
    // Swing the nose back towards the road.
    const along = Math.cos(this.angle) < 0 ? Math.PI : 0, turn = wrap(along - this.angle) * Math.min(1, 5 * dt)
    this.yaw = wrap(this.yaw + turn); this.angle = wrap(this.angle + turn)
  }
  /** Sets the speed and direction from a velocity, keeping reverse as reverse. */
  private head(vx: number, vz: number) {
    const back = vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw) < 0 ? -1 : 1
    this.v = Math.hypot(vx, vz) * back
    if (Math.abs(this.v) > 0.5) this.way = Math.atan2(vx * back, vz * back)
  }
  get velocity(): [number, number] { return [Math.sin(this.way) * this.v, Math.cos(this.way) * this.v] }
  /** Three circles along the truck, and three along its trailer: what the others bump into. Each is `TRUCK.halfWidth` in radius. */
  circles(): { x: number; z: number; trailer: boolean }[] {
    const { half, trailer: t } = this.def, end = half - TRUCK.halfWidth, out = [end, 0, -end].map(o => ({ ...this.hitch(-o), trailer: false }))
    if (t) { const h = this.hitch(t.hitch); for (const o of [0.2, 0.52, 1]) { const l = o * (t.length - TRUCK.halfWidth); out.push({ x: h.x - Math.sin(this.tail) * l, z: h.z - Math.cos(this.tail) * l, trailer: true }) } }
    return out
  }
  /** A bump from another truck: moved apart by (px, pz), and its velocity changed by (dx, dz). A trailer swings out of the way instead of moving the lot. */
  knock(px: number, pz: number, dx: number, dz: number, trailer = false) {
    const [vx, vz] = this.velocity, soft = trailer ? 0.45 : 1
    this.hit = Math.max(this.hit, Math.hypot(dx, dz))
    this.swing -= (dx * -Math.cos(this.yaw) + dz * Math.sin(this.yaw)) * 0.07
    if (trailer) this.tail -= (px * Math.cos(this.tail) - pz * Math.sin(this.tail)) / this.def.trailer!.length
    this.x += px * soft; this.z += pz * soft
    this.head(vx + dx * soft, vz + dz * soft)
    this.settle(); this.barrier(0)
  }
}
