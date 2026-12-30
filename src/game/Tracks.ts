/** A track is a closed loop of corners: [x, z, radius of the middle of the road], in metres, east and south. */
export type Corner = [x: number, z: number, radius: number]
export type Light = 'morning' | 'noon' | 'sunset' | 'dusk' | 'rain' | 'night'
export type Area = [x0: number, z0: number, x1: number, z1: number]
/** Part of the lap, counted in corners: 2 is the middle of corner 2, and 2.5 is halfway from there to the middle of corner 3. */
export type Stretch = [from: number, to: number]
export interface TrackDef {
  id: string; name: string
  light: Light
  laps: number
  /** From the middle of the road to the kerb (m). */
  half: number
  /** Tyre grip, 1 = dry tarmac. Cobbles and water take some more away. */
  grip: number
  /** The start line, from the first corner along the first straight (m). */
  start: number
  corners: Corner[]
  /** What the blocks are made of, most common first. */
  blocks: ('shops' | 'terrace' | 'tower' | 'green' | 'depot' | 'stacks')[]
  water?: Area
  parks?: Area[]
  /** Where the road is cobbled, and where it is under water. */
  cobbles?: Stretch[]
  fords?: Stretch[]
}

export const TRACKS: TrackDef[] = [
  {
    id: 'ring-road', name: 'Ring Road', light: 'morning', laps: 3, half: 10, grip: 1, start: 150,
    corners: [[-160, 84, 34], [150, 84, 32], [150, -22, 34], [84, -92, 38], [-28, -92, 34], [-66, -36, 30], [-160, -36, 34]],
    blocks: ['shops', 'terrace', 'depot', 'green'], parks: [[-90, -8, 40, 34]], fords: [[3.4, 3.62]],
  },
  {
    id: 'loading-bay', name: 'Loading Bay', light: 'noon', laps: 3, half: 9.4, grip: 1, start: 140,
    corners: [[-170, 104, 30], [64, 104, 23], [64, 46, 23], [172, 46, 28], [172, -104, 30], [32, -104, 25], [32, -34, 24], [-60, -34, 24], [-60, -104, 25], [-170, -104, 30]],
    blocks: ['depot', 'stacks', 'depot', 'shops'], cobbles: [[5.35, 6.6]], fords: [[9.42, 9.58]],
  },
  {
    id: 'low-tide', name: 'Low Tide', light: 'sunset', laps: 3, half: 9.4, grip: 1, start: 150,
    corners: [[-240, 84, 30], [240, 84, 25], [240, 28, 25], [96, 28, 42], [24, -60, 40], [-120, -60, 42], [-240, -10, 30]],
    blocks: ['stacks', 'terrace', 'depot', 'shops'], water: [-420, 102, 420, 230], parks: [[-170, -14, -40, 48]], cobbles: [[4.1, 6.1]], fords: [[0.72, 0.86], [2.3, 2.52]],
  },
  {
    id: 'loose-fillings', name: 'Loose Fillings', light: 'dusk', laps: 3, half: 8.2, grip: 1, start: 135,
    corners: [[-160, 112, 25], [62, 112, 22], [92, 52, 23], [176, 30, 24], [176, -54, 24], [74, -40, 21], [42, -112, 23], [-52, -112, 23], [-62, -22, 22], [-156, -10, 25]],
    blocks: ['terrace', 'terrace', 'shops', 'green'], cobbles: [[0, 10]], fords: [[4.4, 4.62]],
  },
  {
    id: 'burst-main', name: 'Burst Main', light: 'rain', laps: 2, half: 9, grip: 0.94, start: 145,
    corners: [[-204, 122, 30], [32, 122, 22], [32, 62, 22], [204, 62, 25], [204, -22, 25], [112, -22, 23], [112, -124, 25], [-18, -124, 23], [-18, -32, 23], [-104, -32, 23], [-104, -124, 23], [-204, -124, 28]],
    blocks: ['tower', 'tower', 'shops', 'tower'], cobbles: [[7.3, 9.5]], fords: [[2.35, 2.6], [6.4, 6.62], [11.4, 11.6]],
  },
  {
    id: 'night-shift', name: 'Night Shift', light: 'night', laps: 3, half: 8.8, grip: 0.98, start: 150,
    corners: [[-204, 136, 28], [80, 136, 25], [114, 78, 27], [202, 70, 27], [218, -122, 29], [150, -122, 29], [140, 2, 27], [48, 12, 25], [22, -128, 25], [-92, -128, 25], [-78, -44, 21], [-134, 8, 21], [-218, -44, 25]],
    blocks: ['depot', 'terrace', 'tower', 'stacks'], parks: [[-150, 34, 0, 96]], cobbles: [[7.2, 10.5]], fords: [[3.4, 3.56], [12.3, 12.62]],
  },
]
