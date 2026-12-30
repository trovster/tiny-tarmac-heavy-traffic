import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { modules } from './harness.mjs'
const { server, result: [{ TRACKS }, { Track, VERGE }, { Truck, TRUCKS, TRUCK }, { Race, MANNERS, RIVALS, starsFor, ordinal }, Storage, { shares }] } = await modules(['game/Tracks', 'game/Track', 'game/Truck', 'game/Race', 'game/Storage', 'game/Effects'])
after(() => server.close())
const DT = 1 / 120, tracks = TRACKS.map(def => new Track(def)), GO = { steer: 0, throttle: 1, brake: 0, boost: 0, handbrake: 0 }
const store = new Map()
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
beforeEach(() => store.clear())

test('tracks join up, with room for the barrier inside every corner', () => {
  for (const t of tracks) {
    t.points.forEach((p, i) => {
      const q = t.points[(i + 1) % t.points.length], gap = Math.hypot(q.x - p.x, q.z - p.z)
      assert.ok(Math.abs(gap - t.step) < 0.02, `${t.def.name}: ${gap} m between points at ${(i * t.step).toFixed(0)} m`)
    })
    for (const b of t.bends) assert.ok(b.radius > t.edge + 1, `${t.def.name}: corner at ${b.from.toFixed(0)} m is too tight`)
    const line = t.at(0)
    assert.equal(line.curve, 0); assert.equal(t.at(-48).curve, 0, `${t.def.name}: the grid is on a corner`)
  }
})
test('every track has water, and the cobbles and the fords are where the corners say', () => {
  for (const t of tracks) {
    assert.ok(t.fords.length, t.def.name)
    for (const { from, to } of t.fords) {
      assert.ok(to - from > 14 && to - from < 90, `${t.def.name}: ${(to - from).toFixed(0)} m of water`)
      assert.ok(t.flooded((from + to) / 2) && !t.flooded(from - 6) && !t.flooded(to + 6)); assert.ok(!t.flooded(0) && !t.flooded(-20), `${t.def.name}: the grid is under water`)
    }
  }
  const cobbled = t => t.points.filter((_, i) => t.cobbled(i * t.step)).length / t.points.length, share = Object.fromEntries(tracks.map(t => [t.def.id, cobbled(t)]))
  assert.ok(share['loose-fillings'] === 1 && share['ring-road'] === 0 && share['night-shift'] > 0.1 && share['night-shift'] < 0.5, JSON.stringify(share))
})
test('no two parts of a track overlap', () => {
  for (const t of tracks) for (let i = 0; i < t.points.length; i += 3) for (let j = 0; j < i; j += 3) {
    if (Math.abs(t.gap(i * t.step, j * t.step)) < 60) continue
    const gap = Math.hypot(t.points[i].x - t.points[j].x, t.points[i].z - t.points[j].z)
    assert.ok(gap > 2 * t.edge + 4, `${t.def.name}: ${(i * t.step).toFixed(0)} m and ${(j * t.step).toFixed(0)} m are ${gap.toFixed(0)} m apart`)
  }
})
test('a place on the road is found again', () => {
  for (const t of tracks) for (let s = 0; s < t.length; s += 13) for (const d of [-t.half, 0, t.half]) {
    const p = t.beside(s, d), at = t.locate(p.x, p.z, s + 4)
    assert.ok(Math.abs(t.gap(at.s, s)) < 0.4 && Math.abs(at.d - d) < 0.1, `${t.def.name} ${s} ${d}: ${at.s} ${at.d}`)
  }
})
test('steering right goes right', () => {
  const c = new Truck(tracks[0], TRUCKS[0]); c.reset(-30, 0)
  for (let i = 0; i < 90; i++) c.step(DT, { ...GO, steer: 1 })
  assert.ok(c.d > 0.5)
})
test('no truck gets past the barriers, whatever it does', () => {
  let seed = 7
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  for (const t of tracks) for (const def of TRUCKS) {
    const c = new Truck(t, def); c.reset(0, 0); c.charge = 1
    let drive = GO
    for (let i = 0; i < 120 * 60; i++) {
      if (i % 40 === 0) drive = { steer: Math.round(rand() * 2 - 1), throttle: rand() > 0.1 ? 1 : 0, brake: rand() > 0.85 ? 1 : 0, boost: rand() > 0.6 ? 1 : 0, handbrake: rand() > 0.8 ? 1 : 0 }
      if (i % 900 === 0) c.charge = 1
      c.step(DT, drive)
      assert.ok(Number.isFinite(c.x + c.z + c.v + c.yaw) && t.distance(c.x, c.z) < t.half + VERGE, `${t.def.name} ${def.name}`)
      if (def.trailer) for (const p of c.circles()) assert.ok(t.distance(p.x, p.z) < t.edge - 0.4, `${t.def.name}: the trailer is through the barrier`)
      assert.ok(c.v < TRUCK.top * 1.3)
    }
  }
})
test('the handbrake swings the tail out, and it comes back', () => {
  const swing = handbrake => { const c = new Truck(tracks[0], TRUCKS[0]); c.reset(-60, 0); c.v = 26; for (let i = 0; i < 60; i++) c.step(DT, { ...GO, steer: 1, handbrake }); return c }
  const out = c => Math.abs(Math.atan2(Math.sin(c.yaw - c.way), Math.cos(c.yaw - c.way))), plain = swing(0), skid = swing(1)
  assert.ok(out(skid) > 0.36 && out(skid) > out(plain) * 2, `${out(skid)} against ${out(plain)}`)
  assert.ok(skid.slide > 0.4 && skid.v < plain.v && skid.v > 12)
  for (let i = 0; i < 45; i++) skid.step(DT, GO)
  assert.ok(out(skid) < 0.05)
})
test('no rival has your colour or your number', () => {
  for (const { colour, number } of RIVALS) {
    const [me, ...rest] = new Race(tracks[0], { manners: 0, colour, number }).racers
    assert.ok(me.colour === colour && me.number === number && rest.every(r => r.colour !== colour && r.number !== number))
  }
})
test('kerbs fill the boost, and the pavement only slows you down', () => {
  const t = tracks[0], b = t.bends[0], run = (s, d) => { const c = new Truck(t, TRUCKS[0]); c.reset(s, d); c.v = 25; c.step(DT, GO); return c }
  const kerb = run((b.from + b.to) / 2, b.side * t.half), pavement = run(-40, t.half), road = run(-40, 0)
  assert.ok(kerb.kerb === b.side && kerb.charge > 0)
  assert.ok(pavement.paved && !pavement.charge && !pavement.kerb)
  assert.ok(!road.paved && !road.charge)
})
test('a slipstream fills the boost, but only from close behind', () => {
  const run = (gap, d) => { const race = new Race(tracks[2], { manners: 0 }); race.racers.length = 2; race.countdown = 0; const [me, them] = race.racers.map(r => r.truck); them.reset(-60, 0); me.reset(-60 - gap, d); me.v = them.v = 25; race.step(DT, GO); return me }
  assert.ok(run(14, 0).tow > 0.3 && run(14, 0).charge > 0)
  for (const c of [run(45, 0), run(14, 4)]) assert.ok(!c.tow && !c.charge)
})
test('water slows a truck down, and cobbles have less grip', () => {
  const t = tracks[2], mid = (t.fords[0].from + t.fords[0].to) / 2, run = s => { const c = new Truck(t, TRUCKS[0]); c.reset(s, 0); c.v = 30; for (let i = 0; i < 60; i++) c.step(DT, GO); return c.v }
  assert.ok(run(mid - 8) < run(-60) - 5)
  assert.ok(t.grip(mid) < 1 && tracks[3].grip(0) < 1 && tracks[0].grip(0) === 1)
})
test('the wobble: a corner leans it, a swerve lifts two wheels, and it settles', () => {
  const swerve = def => { const c = new Truck(tracks[0], def); let most = 0, up = 0; c.reset(-100, 0); c.v = 28; for (let i = 0; i < 200; i++) { c.step(DT, { ...GO, steer: i < 66 ? 1 : -1 }); most = Math.max(most, Math.abs(c.sway)); up = Math.max(up, c.tipping) } return { c, most, up } }
  const right = new Truck(tracks[0], TRUCKS[0]); right.reset(-60, 0); right.v = 28; for (let i = 0; i < 60; i++) right.step(DT, { ...GO, steer: 1 })
  assert.ok(right.sway < -0.12 && !right.tipping, `leans out of a right-hander: ${right.sway}`)
  const [red, , ingrid] = TRUCKS.map(swerve)
  assert.ok(red.up > 0 && ingrid.most > red.most, `${red.most} ${ingrid.most}`)
  const calm = new Truck(tracks[2], TRUCKS[2]); calm.reset(-100, 0); calm.v = 10; calm.sway = 0.4; for (let i = 0; i < 480; i++) calm.step(DT, { ...GO, throttle: 0.2 })
  assert.ok(Math.abs(calm.sway) < 0.02)
})
test('the trailer follows, and a heavy truck shoves a light one', () => {
  const nigel = TRUCKS.find(t => t.trailer), c = new Truck(tracks[0], nigel); c.reset(-60, 0); c.v = 15
  for (let i = 0; i < 90; i++) c.step(DT, { ...GO, steer: 1, throttle: 0.3 })
  const fold = Math.atan2(Math.sin(c.yaw - c.tail), Math.cos(c.yaw - c.tail)); assert.ok(fold < -0.1 && fold > -1.1, String(fold))
  const race = new Race(tracks[2], { manners: 0, truck: nigel }); race.racers.length = 2; race.countdown = 0
  const [a, b] = race.racers.map(r => r.truck); b.reset(-60, 0); a.reset(-66, 0); a.v = 20; race.step(DT, GO)
  assert.ok(b.v > 10 && a.v > 5, `${a.v} ${b.v}`)
})
test('boost is faster, and runs out', () => {
  const t = tracks[2], run = charge => { const c = new Truck(t, TRUCKS[0]); c.reset(-60, 0); c.v = 30; c.charge = charge; for (let i = 0; i < 180; i++) c.step(DT, { ...GO, boost: 1 }); return c }
  assert.ok(run(1).v > run(0).v + 4)
  assert.ok(run(0.2).charge === 0)
})
test('driving backwards over the line is not a lap', () => {
  const race = new Race(tracks[0], { manners: 0 }); race.racers.length = 1; race.countdown = 0
  for (let i = 0; i < 120 * 20; i++) { const r = Math.floor(i / 300) % 2; race.step(DT, { steer: 0, throttle: r ? 0 : 0.6, brake: r ? 1 : 0, boost: 0, handbrake: 0 }) }
  assert.equal(race.player.laps.length, 0)
})
test('everyone finishes every race, and ruder is faster', () => {
  for (const t of tracks) {
    let last = Infinity
    for (const manners of MANNERS.keys()) {
      const race = new Race(t, { manners, auto: true })
      let stuck = 0
      const recover = race.recover.bind(race); race.recover = r => { stuck++; recover(r) }
      while (!race.racers.every(r => r.finish) && race.time < 300) race.step(DT)
      assert.ok(race.racers.every(r => r.finish && r.laps.length === t.def.laps), `${t.def.name} ${manners}`)
      assert.ok(stuck < 3, `${t.def.name} ${manners}: stuck ${stuck} times`)
      const best = Math.min(...race.racers.slice(1).map(r => r.finish))
      assert.ok(best < last, `${t.def.name}: ${manners} isn't faster`); last = best
    }
    for (const truck of TRUCKS) { // the same driver in the player's truck, on an empty road, beats the fastest rude rival
      const race = new Race(t, { manners: 2, truck, auto: true }); race.racers.length = 1
      while (!race.player.finish) race.step(DT)
      assert.ok(race.player.finish < last * 0.99, `${t.def.name} in ${truck.name}: ${race.player.finish} against ${last}`)
    }
  }
})
test('the same race runs the same way every time', () => {
  const run = () => { const race = new Race(tracks[1], { manners: 1, auto: true }); for (let i = 0; i < 4000; i++) race.step(DT); return race.racers.map(r => r.distance) }
  assert.deepEqual(run(), run())
})
test('a harder win counts for the easier stars', () => {
  assert.deepEqual(starsFor(1, 0), [true, false, false]); assert.deepEqual(starsFor(1, 2), [true, true, true]); assert.deepEqual(starsFor(2, 2), [false, false, false])
  assert.deepEqual([1, 2, 3, 4, 6].map(ordinal), ['1st', '2nd', '3rd', '4th', '6th'])
})
test('a podium opens the next track, bests are kept, and bad data starts fresh', () => {
  const ids = TRACKS.map(t => t.id), { saveRace, unlocked, loadBest } = Storage
  assert.ok(unlocked(ids, 0) && !unlocked(ids, 1))
  saveRace(ids[0], [false, false, false], 4, 90, 28); assert.ok(!unlocked(ids, 1))
  saveRace(ids[0], [true, false, false], 1, 80, 25); assert.ok(unlocked(ids, 1) && !unlocked(ids, 2))
  assert.ok(saveRace(ids[0], [false, false, false], 5, 99, 24).record)
  assert.deepEqual(loadBest(ids[0]), { stars: [true, false, false], place: 1, time: 80, lap: 24 })
  for (const bad of ['{', '{"stars":3}', '[]', '7']) { store.set('tt-heavy:track:' + ids[0], bad); assert.equal(loadBest(ids[0]), null) }
})

test('headlights: a truck on its own is at full brightness, and a pack adds up to about one', () => {
  const at = (x, z) => ({ x, z, yaw: 0 }), total = list => shares(list).reduce((a, b) => a + b, 0)
  assert.deepEqual(shares([at(0, 0), at(0, 60)]), [1, 1])
  assert.deepEqual(shares([at(0, 0), at(0, 0)]), [0.5, 0.5])
  assert.ok(total([at(-3, 0), at(0, 0), at(3, 0)]) < 1.4)
})
