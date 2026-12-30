import { PerspectiveCamera, Vector3 } from 'three'
import type { Truck } from './Truck'
import { TRUCK } from './Truck'
import { wrap } from './Track'

const TILT = 35 * Math.PI / 180, FOV = 40, LOW = 42, HIGH = 54
const VIEW = 2 * Math.tan(FOV / 2 * Math.PI / 180) // metres seen from top to bottom, per metre away
const NARROWEST = 31 // always show at least this many metres across, so portrait pulls back

/** Behind and above the truck, turning as the truck turns. */
export class Chase {
  readonly camera = new PerspectiveCamera(FOV, 1, 6, 320)
  readonly focus = new Vector3()
  /** How far away the edge of the picture is (m), for fitting shadows. */
  reach = 40
  /** Share of the picture's width and height to move the truck right and down by, for the title screen. */
  aside = 0; lower = 0
  private yaw = 0
  private away = LOW
  private lead = 0
  private jolt = 0
  private aspect = 1
  resize(width: number, height: number) { this.aspect = width / height; this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix() }
  shake(amount: number) { this.jolt = Math.min(1, Math.max(this.jolt, amount)) }
  update(c: Truck, dt: number, snap = false) {
    const pace = Math.min(1.15, Math.max(0, c.v) / TRUCK.top), ease = (rate: number) => snap ? 1 : 1 - Math.exp(-rate * dt)
    this.yaw = wrap(this.yaw + wrap(c.way + wrap(c.yaw - c.way) * 0.4 - this.yaw) * ease(4.2)) // mostly where it's going, so a skid doesn't swing the picture
    this.away += (Math.max(LOW + (HIGH - LOW) * pace, NARROWEST / (VIEW * this.aspect)) - this.away) * ease(1.6)
    this.lead += (5 + Math.max(0, c.v) * 0.2 - this.lead) * ease(2.2)
    const deep = this.away * VIEW, wide = deep * this.aspect, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw)
    this.reach = Math.hypot(deep * 1.25, wide) / 2 + 8
    const lead = this.lead - deep * this.lower, side = wide * this.aside
    this.focus.set(c.x + sin * lead + cos * side, 0, c.z + cos * lead - sin * side)
    this.jolt *= Math.exp(-5 * dt)
    const t = performance.now() / 1000, sx = Math.sin(t * 61) * this.jolt * 0.5, sz = Math.cos(t * 47) * this.jolt * 0.5
    const back = Math.sin(TILT) * this.away
    this.camera.position.set(this.focus.x - sin * back + sx, Math.cos(TILT) * this.away, this.focus.z - cos * back + sz)
    this.camera.lookAt(this.focus.x + sx, 0, this.focus.z + sz)
  }
}
