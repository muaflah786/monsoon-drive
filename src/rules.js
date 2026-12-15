// The game itself: driving, traffic, scoring. No graphics here, so it can be tested on its own.
export const LANES = [-5.1, -1.7, 1.7, 5.1], EDGE = 6.1, LOOP = 4800, VIEW = 290;
export const KINDS = { // half width, half length, how often it appears
  auto: { w: .72, l: 1.35, share: 4 }, car: { w: .9, l: 2.05, share: 4 }, lorry: { w: 1.22, l: 3.7, share: 2 }, bus: { w: 1.28, l: 4.7, share: 1.4 } };
const BAG = Object.entries(KINDS).flatMap(([k, v]) => Array(Math.round(v.share * 5)).fill(k)), ME = { w: .88, l: 2.0 };
// the road goes round: coast, town, backwater bridge, tunnel, coast
export const ZONES = [['Coast road', 0, 'തീരദേശ റോഡ്'], ['Town', 1400, 'പട്ടണം'], ['Backwaters', 2600, 'കായൽ'], ['Tunnel', 3700, 'തുരങ്കം'], ['Coast road', 4300, 'തീരദേശ റോഡ്']];
export const zoneAt = s => { const m = ((s % LOOP) + LOOP) % LOOP; let z = 0; ZONES.forEach(([, a], i) => { if (m >= a) z = i; }); return z % 4; };
export function random(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function newGame(seed = Math.random() * 1e9) {
  return { rnd: random(seed), dist: 0, x: 1.7, vx: 0, speed: 18, boost: .5, boosting: false, lives: 3, shield: false, safe: 0, bonus: 0, combo: 0, comboLeft: 0, bestCombo: 0, misses: 0, chai: 0,
    cars: [], items: [], nextCar: 120, nextItem: 160, nextNut: 900, id: 0, time: 0, over: false, events: [] };
}
// five gears: which one, and how hard the engine is working in it (0 to 1). Used by the dial and the engine sound.
const TOP = [0, 11, 21, 32, 46, 78];
export function gears(v) { let n = 1; while (n < 5 && v > TOP[n]) n++; const low = TOP[n - 1] * .55; return { gear: n, rev: Math.min(1, .28 + .7 * Math.max(0, v - low) / (TOP[n] - low)) }; }
export const score = g => Math.floor(g.dist + g.bonus);
const gap = (a, b) => Math.abs(a.s - b.s) - KINDS[a.kind].l - KINDS[b.kind].l;

function spawn(g, hard) {
  const kind = BAG[Math.floor(g.rnd() * BAG.length)], s = g.dist + VIEW, near = g.cars.filter(c => Math.abs(c.s - s) < 30);
  const used = new Set(near.flatMap(c => [c.lane, c.to])), free = [0, 1, 2, 3].filter(l => !used.has(l));
  if (free.length < 2) return;                                   // never fill the last open lane
  const lane = free[Math.floor(g.rnd() * free.length)];
  g.cars.push({ id: ++g.id, kind, lane, to: lane, x: LANES[lane], s, v: 13 + lane * 2.4 + g.rnd() * 1.5 + hard * 4, base: 0, tint: Math.floor(g.rnd() * 6), passed: false, blink: 0, push: 0 }); g.cars.at(-1).base = g.cars.at(-1).v;
}
export function step(g, input, dt) {
  if (g.over) return; g.time += dt; const hard = clamp(g.dist / 7000, 0, 1), ev = (type, d) => g.events.push({ type, ...d });
  // speed
  const want = !!input.boost && g.boost > (g.boosting ? 0 : .06); if (want && !g.boosting) ev('boost'); g.boosting = want;
  if (want) g.boost = Math.max(0, g.boost - dt * .3);
  const top = (31 + hard * 25 + (want ? 19 : 0)) * (input.brake ? .5 : 1); g.speed += clamp(top - g.speed, -(input.brake ? 34 : 15) * dt, (want ? 24 : 9) * dt);
  // steering
  g.vx += (clamp(input.steer || 0, -1, 1) * (8.5 + g.speed * .13) - g.vx) * Math.min(1, dt * 9); g.x += g.vx * dt;
  if (Math.abs(g.x) > EDGE) { g.x = Math.sign(g.x) * EDGE; if (g.vx * g.x > 0) { g.vx = 0; if (g.speed > 20) { g.speed -= 14 * dt; ev('scrape', { side: Math.sign(g.x) }); } } }
  const move = g.speed * dt; g.dist += move; if (want) g.bonus += move; g.safe = Math.max(0, g.safe - dt);
  if (g.comboLeft > 0 && (g.comboLeft -= dt) <= 0) g.combo = 0;
  // traffic
  while (g.dist + VIEW > g.nextCar) { if (g.nextCar > 100) spawn(g, hard); g.nextCar = Math.max(g.nextCar, g.dist + VIEW - 60) + 34 - hard * 14 + g.rnd() * (30 - hard * 14); }
  for (const c of g.cars) {
    let v = c.base + (c.push > 0 ? 13 : 0); c.push = Math.max(0, c.push - dt);
    for (const o of g.cars) if (o !== c && o.s > c.s && (o.lane === c.lane || o.to === c.to || o.lane === c.to || o.to === c.lane) && gap(o, c) < 7) v = Math.min(v, o.v - .5);
    c.v += clamp(v - c.v, -14 * dt, 9 * dt); c.s += c.v * dt;
    if (c.to !== c.lane) { c.blink += dt; if (c.blink > 1.1) { const t = LANES[c.to]; c.x += clamp(t - c.x, -3.2 * dt, 3.2 * dt); if (Math.abs(t - c.x) < .02) { c.x = t; c.lane = c.to; c.blink = 0; } } }
    else if (hard > .12 && c.kind !== 'bus' && c.s - g.dist > 70 && g.rnd() < dt * .05 * (1 + hard)) { const t = c.lane + (g.rnd() < .5 ? -1 : 1); if (LANES[t] !== undefined && !g.cars.some(o => o !== c && (o.lane === t || o.to === t) && gap(o, c) < 14)) c.to = t; }
  }
  // if slow traffic closes every lane, wave the front vehicle on so there is always a way through
  for (const c of g.cars) { const a = c.s - g.dist; if (a < 25 || a > 250) continue; const row = g.cars.filter(o => o.s >= c.s - 1 && o.s - c.s < 24), seen = new Set(row.flatMap(o => [o.lane, o.to])); if (seen.size === 4) row.reduce((p, q) => q.s > p.s ? q : p).push = 1.2; }
  for (const c of g.cars) {
    const k = KINDS[c.kind], dx = Math.abs(c.x - g.x) - k.w - ME.w, dz = Math.abs(c.s - g.dist) - k.l - ME.l;
    if (dx < -.12 && dz < -.15 && g.safe <= 0) {
      g.safe = 2.2; c.push = 1.5; c.v = Math.max(c.v, g.speed * .8); g.speed *= .35; g.combo = 0; g.boosting = false;
      if (g.shield) { g.shield = false; ev('shield'); } else { g.lives--; ev('crash', { kind: c.kind }); if (g.lives <= 0) { g.over = true; ev('over'); return; } }
    }
    if (!c.passed && c.s + k.l < g.dist - ME.l) { c.passed = true; if (dx > 0 && dx < 1.15 && g.safe <= 0) { g.misses++; g.combo = Math.min(10, g.combo + 1); g.bestCombo = Math.max(g.bestCombo, g.combo); g.comboLeft = 4.5; const p = 50 * g.combo; g.bonus += p; g.boost = Math.min(1, g.boost + .06); ev('miss', { points: p, side: Math.sign(c.x - g.x), kind: c.kind }); } }
  }
  g.cars = g.cars.filter(c => c.s > g.dist - 30 && c.s < g.dist + VIEW + 60);
  // chai for boost, coconuts for protection
  const open = s => { const l = [0, 1, 2, 3].filter(l => !g.cars.some(c => (c.lane === l || c.to === l) && Math.abs(c.s - s) < 18)); return l[Math.floor(g.rnd() * l.length)] ?? 1; };
  if (g.dist + VIEW > g.nextItem) { const s = g.dist + VIEW, x = LANES[open(s)]; for (let i = 0; i < 3; i++) g.items.push({ id: ++g.id, type: 'chai', x, s: s + i * 9 }); g.nextItem = s + 130 + g.rnd() * 110; }
  if (g.dist + VIEW > g.nextNut) { const s = g.dist + VIEW + 40; g.items.push({ id: ++g.id, type: 'nut', x: LANES[open(s)], s }); g.nextNut = s + 1000 + g.rnd() * 500; }
  g.items = g.items.filter(i => { if (Math.abs(i.s - g.dist) < 2.6 && Math.abs(i.x - g.x) < 1.75) { if (i.type === 'chai') { g.chai++; g.boost = Math.min(1, g.boost + .12); g.bonus += 25; } else { g.shield = true; g.bonus += 100; } ev(i.type, { x: i.x }); return false; } return i.s > g.dist - 10; });
}
// A simple driver for the title screen. It looks for the clearest lane.
export function autopilot(g) {
  const room = LANES.map((x, l) => { let m = 200; for (const c of g.cars) { const d = c.s - g.dist + KINDS[c.kind].l; if (d > -7 && d < 200 && (c.lane === l || c.to === l)) m = Math.min(m, Math.max(0, d - KINDS[c.kind].l * 2 - 3) * 1.0); } return m - Math.abs(x - g.x) * 3; });
  let best = room.indexOf(Math.max(...room)); const now = LANES.reduce((b, x, i) => Math.abs(x - g.x) < Math.abs(LANES[b] - g.x) ? i : b, 0);
  if (best !== now) { const n = now + Math.sign(best - now), clear = !g.cars.some(c => (c.lane === n || c.to === n) && Math.abs(c.s - g.dist) < KINDS[c.kind].l + 3.2); best = clear ? n : now; }
  return { steer: clamp((LANES[best] - g.x) * .8, -1, 1), boost: false, brake: room[now] < 24 && best === now };
}
