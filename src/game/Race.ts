import { TRUCK, Truck, TRUCKS, COAST } from './Truck.ts'
import type { TruckDef, Drive } from './Truck.ts'
import { Driver } from './Driver.ts'
import { racingLine } from './Track.ts'
import type { Track } from './Track.ts'

export type Manners = 'polite' | 'pushy' | 'rude'
/** `power` is a rival's engine, and `pace` its speed in the corners, both as a share of what the player's truck can do. */
export const MANNERS: { id: Manners; name: string; power: number; pace: number; nerve: number; waits: number }[] = [
  { id: 'polite', name: 'Polite', power: 0.78, pace: 0.78, nerve: 0, waits: 0.2 },
  { id: 'pushy', name: 'Pushy', power: 0.86, pace: 0.86, nerve: 0.5, waits: 0.06 },
  { id: 'rude', name: 'Rude', power: 0.93, pace: 0.925, nerve: 1, waits: 0 },
]
/** The regulars, from the front of the grid to the back. */
export const RIVALS = [
  { name: 'Sheila', truck: 1, colour: 0x8d5bd1, number: 21 }, { name: 'Dougie', truck: 0, colour: 0x7ccbd6, number: 8 }, { name: 'Ken', truck: 3, colour: 0xf2ead8, number: 42 },
  { name: 'Parveen', truck: 2, colour: 0xf27fb2, number: 13 }, { name: 'Smudge', truck: 1, colour: 0x9fd13f, number: 99 },
]
/** What a rival has instead when the player has picked the same. */
const SPARE = { colour: 0x5d6b7d, number: 2 }
/** How far back a slipstream reaches (m, nose to tail), and how far off to the side it can still be felt. */
const TOW = { reach: 17, side: 2, speed: 12 }
const COUNTDOWN = 3.1

export class Racer {
  readonly name: string
  readonly colour: number
  readonly number: number
  readonly truck: Truck
  readonly driver: Driver
  /** Distance raced past the start line (m): negative on the grid. */
  distance = 0
  laps: number[] = []
  /** When it finished (s), or 0. */
  finish = 0
  /** For getting unstuck: the furthest it has been, and for how long it has got no further. */
  best = -Infinity; stalled = 0
  constructor(name: string, colour: number, number: number, truck: Truck, driver: Driver) { this.name = name; this.colour = colour; this.number = number; this.truck = truck; this.driver = driver }
}
export interface Options { manners: number; truck?: TruckDef; colour?: number; number?: number; /** The computer drives the player's truck as well: the title screen and the tests. */ auto?: boolean; laps?: number }

export class Race {
  readonly track: Track
  readonly racers: Racer[]
  readonly manners: number
  readonly laps: number
  readonly auto: boolean
  countdown = COUNTDOWN
  time = 0
  /** The furthest the player's truck has leaned (rad), and how long it has had two wheels off the ground (s). */
  wobble = 0; tipped = 0

  constructor(track: Track, { manners, truck = TRUCKS[0], colour: paint = truck.colour, number: own = truck.number, auto = false, laps }: Options) {
    this.track = track; this.manners = manners; this.auto = auto; this.laps = laps ?? track.def.laps
    const line = racingLine(track), { power, pace, nerve } = MANNERS[manners]
    this.racers = [{ name: 'You', colour: paint, number: own, def: truck }, ...RIVALS.map(r => ({ name: r.name, colour: r.colour === paint ? SPARE.colour : r.colour, number: r.number === own ? SPARE.number : r.number, def: TRUCKS[r.truck] }))].map(({ name, colour, number, def }, i) => {
      const c = new Truck(track, def), driver = new Driver(c, line), racer = new Racer(name, colour, number, c, driver)
      if (i) { // the front of the grid is a little quicker than the back, which spreads them out
        const skill = 1.012 - 0.012 * (i - 1)
        c.power = power * skill; driver.pace = pace * skill; driver.nerve = nerve
      }
      const at = grid(i ? i - 1 : RIVALS.length)
      c.reset(at.s, at.d); racer.distance = at.s
      return racer
    })
  }
  get player() { return this.racers[0] }
  /** Which lap the player is on, from 1. */
  get lap() { return Math.min(this.laps, this.player.laps.length + 1) }
  get lapTime() { return this.time - this.player.laps.reduce((a, b) => a + b, 0) }
  get bestLap() { return this.player.laps.length ? Math.min(...this.player.laps) : 0 }
  /** Everyone in race order. */
  get order() { return [...this.racers].sort((a, b) => (a.finish || Infinity) - (b.finish || Infinity) || b.distance - a.distance) }
  get place() { return this.order.indexOf(this.player) + 1 }

  /** Puts a truck back in the middle of the road, pointing the right way. */
  recover(racer = this.player) {
    const { truck } = racer, busy = (d: number) => this.racers.some(r => r !== racer && Math.abs(this.track.gap(truck.s, r.truck.s)) < truck.back + r.truck.back && Math.abs(r.truck.d - d) < 3.4)
    truck.reset(truck.s, [0, -3.6, 3.6].find(d => !busy(d)) ?? 0)
    racer.stalled = 0
  }

  step(dt: number, input: Drive = COAST) {
    if (this.countdown > 0) { this.countdown = Math.max(0, this.countdown - dt); return }
    this.time += dt
    const trucks = this.racers.map(r => r.truck), { power, waits } = MANNERS[this.manners]
    this.slipstream()
    this.racers.forEach((r, i) => {
      if (i && waits && !this.auto) { // a kind rival a long way ahead eases off
        const ahead = Math.max(0, Math.min(1, (r.distance - this.player.distance - 15) / 70))
        r.truck.power = power * (1.012 - 0.012 * (i - 1)) * (1 - waits * ahead)
      }
      const auto = i > 0 || this.auto || r.finish > 0, drive = auto ? r.driver.drive(dt, trucks) : input
      if (r.finish) { drive.throttle *= 0.5; drive.boost = 0 }
      const before = r.truck.s
      r.truck.step(dt, drive)
      this.count(r, before)
      if (!auto) return
      if (r.distance > r.best + 1) { r.best = r.distance; r.stalled = 0 } else if ((r.stalled += dt) > 2.5) this.recover(r)
    })
    this.bump()
    this.watch()
  }
  private count(r: Racer, before: number) {
    r.distance += this.track.gap(before, r.truck.s)
    if (r.finish || r.distance < (r.laps.length + 1) * this.track.length) return
    r.laps.push(this.time - r.laps.reduce((a, b) => a + b, 0))
    if (r.laps.length >= this.laps) r.finish = this.time
  }
  /** Keeps score of the player's worst wobble. */
  private watch() {
    const { truck, finish } = this.player
    if (finish) return
    this.wobble = Math.max(this.wobble, Math.abs(truck.sway)); if (truck.tipping) this.tipped += 1 / 120
  }
  /** Each truck feels the hole in the air behind the nearest one in front. */
  private slipstream() {
    for (const { truck: t } of this.racers) {
      t.tow = 0
      if (t.v < TOW.speed) continue
      for (const { truck: o } of this.racers) {
        const gap = this.track.gap(t.s, o.s) - t.def.half - o.back
        if (o !== t && gap > -1 && gap < TOW.reach && o.v > TOW.speed && Math.abs(o.d - t.d) < TOW.side) t.tow = Math.max(t.tow, 1 - Math.max(0, gap) / TOW.reach)
      }
    }
  }
  /** Each truck is a row of circles. The lighter one gets shoved further. */
  private bump() {
    const wide = TRUCK.halfWidth * 2
    for (let i = 1; i < this.racers.length; i++) for (let j = 0; j < i; j++) {
      const a = this.racers[i].truck, b = this.racers[j].truck, far = a.back + b.back
      if (Math.abs(a.x - b.x) > far || Math.abs(a.z - b.z) > far) continue
      let deep = 0, nx = 0, nz = 0, ta = false, tb = false
      const theirs = b.circles()
      for (const p of a.circles()) for (const q of theirs) {
        const dx = p.x - q.x, dz = p.z - q.z, gap = Math.hypot(dx, dz) || 1e-6
        if (wide - gap > deep) { deep = wide - gap; nx = dx / gap; nz = dz / gap; ta = p.trailer; tb = q.trailer }
      }
      if (!deep) continue
      const before = [a.s, b.s], [ax, az] = a.velocity, [bx, bz] = b.velocity, closing = Math.max(0, (bx - ax) * nx + (bz - az) * nz) * 1.24, share = b.def.weight / (a.def.weight + b.def.weight), rest = 1 - share
      a.knock(nx * deep * share, nz * deep * share, nx * closing * share, nz * closing * share, ta); b.knock(-nx * deep * rest, -nz * deep * rest, -nx * closing * rest, -nz * closing * rest, tb)
      this.count(this.racers[i], before[0]); this.count(this.racers[j], before[1])
    }
  }
}
/** Pairs, staggered, behind the line. Slot 0 is the front. */
export const grid = (slot: number) => ({ s: -6 - slot * 6.6, d: slot % 2 ? 3.4 : -3.4 })

/** Winning earns the star for that difficulty and every easier one. */
export const starsFor = (place: number, manners: number) => MANNERS.map((_, i) => place === 1 && i <= manners)
export const ordinal = (n: number) => n + (['', 'st', 'nd', 'rd'][n] ?? 'th')
