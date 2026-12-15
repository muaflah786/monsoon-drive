// Car bodies, built by stretching a skin over cross-sections. The front faces -z.
// The "glow" number doubles as a surface code: 0 and up is light, -1 paint, -2 rubber and trim, -3 glass.
import * as THREE from 'three'; import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export const PAINT = -1, MATTE = -2, GLASS = -3;

function finish(g, color, glow) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1)); return g;
}
const box = (w, h, l, x, y, z, c, glow = MATTE) => finish(new THREE.BoxGeometry(w, h, l).translate(x, y, z), c, glow);
const both = f => [f(1), f(-1)];

// rings: one list of [x, y] per station, right side only, bottom to top. pick(station, segment) gives [colour, code].
function skin(zs, rings, pick, caps) {
  const half = rings[0].length, n = half * 2 - 1, pos = [], groups = new Map();
  rings.forEach((r, i) => { const full = [...r, ...r.slice(0, -1).reverse().map(([x, y]) => [-x, y])]; for (const [x, y] of full) pos.push(x, y, zs[i]); });
  const add = (key, ...ids) => { const k = key.join(); if (!groups.has(k)) groups.set(k, { key, ids: [] }); groups.get(k).ids.push(...ids); };
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1; add(pick(i, Math.min(j, n - 2 - j)), a, b, c, b, d, c);
  }
  if (caps) for (const i of [0, zs.length - 1]) for (let j = 1; j < n - 1; j++) { const o = i * n; i ? add(caps, o, o + j, o + j + 1) : add(caps, o, o + j + 1, o + j); }
  const all = [...groups.values()], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(all.flatMap(q => q.ids)); g.computeVertexNormals();
  return all.map(({ key, ids }) => { const s = new THREE.BufferGeometry(); s.setAttribute('position', g.attributes.position); s.setAttribute('normal', g.attributes.normal); s.setIndex(ids); return finish(s, ...key); });
}

function wheel(side, z, r) {
  const x = side * .84, turn = g => g.rotateZ(Math.PI / 2), p = [finish(turn(new THREE.CylinderGeometry(r + .065, r + .065, .03, 28)).translate(side * .925, r + .02, z), '#050607', MATTE),
    finish(turn(new THREE.CylinderGeometry(r, r, .24, 28)).translate(x, r, z), '#101113', MATTE), finish(turn(new THREE.CylinderGeometry(r * .7, r * .7, .245, 24)).translate(x, r, z), '#2b2e32', 0)];
  for (let i = 0; i < 5; i++) p.push(finish(new THREE.BoxGeometry(.03, r * .68, .075).translate(0, r * .34, 0).rotateX(i * Math.PI * .4).translate(side * .968, r, z), '#aeb4ba', 0));
  p.push(finish(turn(new THREE.CylinderGeometry(.055, .055, .03, 12)).translate(side * .975, r, z), '#aeb4ba', 0)); return p;
}

export function carBody({ paint = '#ffffff', hatch = false } = {}) {
  const up = hatch ? .09 : 0, P = [paint, PAINT];
  //        z      half width  bottom  shoulder  middle of the top
  const S = [[-2.22, .70, .34, .55, .59], [-2.13, .82, .25, .63, .69], [-1.85, .895, .2, .71, .79], [-1.35, .925, .19, .79, .88], [-.8, .92, .19, .85, .95], [0, .915, .19, .88, .97],
    [.7, .925, .19, .91, .99], [1.3, .945, .19, .94, 1.02], [1.8, .93, .21, .95, 1.035], [2.1, .87, .27, .93, 1.02], [2.2, .8, .33, .88, .97]];
  const body = skin(S.map(s => s[0]), S.map(([, w, b, s, t]) => [[w * .88, b], [w * .975, b + .07], [w, b + (s - b) * .42], [w * .985, s - .1], [w * .945, s - .015 + up], [w * .84, s + (t - s) * .5 + up], [w * .45, t - .008 + up], [0, t + up]]),
    (i, j) => j === 0 ? ['#15171a', MATTE] : P, P);
  //        z      half width at the base and roof, base height, roof height
  const R = hatch ? [[-1.0, .74, .62, .93, 1.0], [-.3, .78, .62, .95, 1.5], [.1, .79, .63, .96, 1.56], [.42, .79, .63, .96, 1.57], [.5, .79, .63, .96, 1.57], [1.25, .79, .62, .98, 1.55], [1.7, .77, .6, 1.0, 1.5], [2.08, .74, .62, 1.0, 1.06]]
    : [[-.98, .74, .64, .9, .93], [-.2, .77, .59, .93, 1.33], [.1, .78, .58, .94, 1.385], [.36, .78, .58, .95, 1.39], [.44, .78, .58, .95, 1.39], [.85, .78, .57, .96, 1.36], [1.4, .76, .58, .97, 1.2], [1.95, .7, .6, .98, 1.01]];
  const last = R.length - 2, glass = ['#39434b', GLASS];
  const cabin = skin(R.map(r => r[0]), R.map(([, wb, wt, b, t]) => [[wb, b - .05], [wt + .035, t - .075], [wt - .05, t - .012], [wt * .5, t + .012], [0, t + .018]]),
    (i, j) => j === 0 ? (i === 3 ? ['#08090a', MATTE] : i >= last ? P : glass) : j === 1 ? P : i === 0 || i >= last - (hatch ? 0 : 1) ? glass : P);
  const y = up, rear = hatch ? .06 : 0;
  return mergeGeometries([body, cabin, both(s => [-1.36, 1.33].map(z => wheel(s, z, .345))),
    // front: lamps, grille, intake
    both(s => box(.34, .085, .1, s * .6, .6 + y * .4, -2.17, '#fff2d8', 4)), box(.78, .12, .08, 0, .5, -2.21, '#0a0b0c'), box(1.2, .1, .08, 0, .33, -2.19, '#0a0b0c'),
    // rear: wide lamps, light bar, dark lower bumper, plate, exhausts
    both(s => box(.36, .1 + rear, .07, s * .6, .81 + y, 2.19, '#d8040c', 1.7)), box(.86, .028, .05, 0, .82 + y, 2.19, '#d8040c', 1.2), box(1.5, .17, .1, 0, .38, 2.16, '#111316'), box(.5, .115, .02, 0, .6, 2.215, '#e6e6e0', .1), both(s => box(.15, .06, .06, s * .52, .37, 2.205, '#b9bec4', 0)),
    // mirrors, sills, door lines, handles
    both(s => box(.22, .13, .13, s * .88, .97 + y * .6, -.58, paint, PAINT)), both(s => box(.03, .07, 1.9, s * .912, .24, 0, '#0c0d0f')), both(s => box(.012, .5, .012, s * .92, .62, .4, '#0a0b0c')), both(s => box(.03, .025, .16, s * .915, .8, .2, '#9aa0a6', 0))
  ].flat(Infinity), false);
}
// repaint an existing body without rebuilding it
export function repaint(g, color) {
  const c = new THREE.Color(color), k = g.attributes.glow, a = g.attributes.color; for (let i = 0; i < k.count; i++) if (k.getX(i) === PAINT) a.setXYZ(i, c.r, c.g, c.b); a.needsUpdate = true;
}
