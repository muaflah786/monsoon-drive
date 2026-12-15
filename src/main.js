// Screens, controls and the game loop.
import { newGame, step, autopilot, score, gears, ZONES, zoneAt } from './rules.js';
import { createWorld } from './world.js';
import { createSound } from './sound.js';
import { startHands, wheel, head } from './hands.js';

const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion:reduce)').matches, fmt = n => Math.floor(n).toLocaleString('en-IN');
const Q = new URLSearchParams(location.search), TEST = Q.has('test'), beat = Math.min(1e7, Math.max(0, parseInt(Q.get('beat')) || 0));
const PAINTS = [['Laterite red', '#7d0f18'], ['Monsoon grey', '#4a5358'], ['Backwater blue', '#0f3355'], ['Coconut white', '#dcdcd4'], ['Paddy green', '#1d4a2c'], ['Taxi yellow', '#c98a08'], ['Tarmac black', '#0c0d0f'], ['Copper', '#8a4320']];
const store = {
  get(k, or) { try { return { ...or, ...JSON.parse(localStorage.getItem('monsoon.' + k)) }; } catch { return { ...or }; } },
  set(k, v) { try { localStorage.setItem('monsoon.' + k, JSON.stringify(v)); } catch { /* private browsing */ } }
};
const set = store.get('settings', { time: 'day', view: 0, quality: 'auto', film: true, music: 60, fx: 80, steer: 100, paint: 0, sound: true });
const rec = store.get('records', { top: [], runs: 0, dist: 0, misses: 0, chai: 0 });

let world; try { world = createWorld($('view'), calm); } catch (e) { $('boot').hidden = true; $('nogl').hidden = false; throw e; }
const sound = createSound();
let g = newGame(TEST ? 7 : undefined), mode = 'boot', under = 'menu', hands = null, orbit = .65, spin = true;
let count = 0, countAt = 0, intro = 1, sweep = false, zone = -1, combo = 0, last = performance.now(), acc = 0, lostAt = 0, endAt = 0, frames = 0, snap = null;
const keys = new Set(), touch = new Map();

// ---------- settings ----------
function apply() {
  world.setDay(set.time === 'day'); world.setView(set.view); world.setFilm(set.film); sound.volume(set.music / 100, set.fx / 100);
  $('s-time').value = set.time; $('s-view').value = set.view; $('s-quality').value = set.quality; $('s-film').value = set.film ? 'on' : 'off'; $('s-music').value = set.music; $('s-fx').value = set.fx; $('s-steer').value = set.steer;
}
const change = (k, v) => { set[k] = v; store.set('settings', set); apply(); if (k === 'quality') world.setQuality(v); };
world.VIEWS.forEach((v, i) => $('s-view').add(new Option(v.replace(' camera', ''), i)));
$('s-time').onchange = e => change('time', e.target.value); $('s-view').onchange = e => change('view', +e.target.value);
$('s-quality').onchange = e => change('quality', e.target.value); $('s-film').onchange = e => change('film', e.target.value === 'on');
for (const k of ['music', 'fx', 'steer']) $('s-' + k).oninput = e => change(k, +e.target.value);
const full = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
$('full').onclick = full; document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });

// ---------- garage ----------
function paint(i) {
  set.paint = i; store.set('settings', set); world.setPaint(PAINTS[i][1]); $('paintname').textContent = PAINTS[i][0];
  [...$('paints').children].forEach((b, n) => b.setAttribute('aria-checked', n === i));
}
PAINTS.forEach(([name, c], i) => { const b = document.createElement('button'); b.style.background = c; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', name); b.onclick = () => paint(i); $('paints').append(b); });

// ---------- screens ----------
const SCREENS = ['menu', 'steer', 'garage', 'records', 'settings', 'help', 'pause', 'over'], MENUS = SCREENS.slice(0, 6), DRIVING = ['count', 'play', 'pause'];
function screen(m) {
  mode = m; document.body.dataset.mode = m; for (const s of SCREENS) $(s).hidden = s !== m;
  $('hud').hidden = !DRIVING.includes(m); $('cam').hidden = !hands || ![...DRIVING, 'steer'].includes(m); keys.clear(); touch.clear();
  const first = SCREENS.includes(m) && $(m).querySelector(m === 'garage' ? '[aria-checked=true]' : 'button,select');
  if (first) first.focus({ preventScroll: true }); else document.activeElement?.blur();
}
function go(m) {
  if (m === 'settings') under = mode;
  if (m === 'garage') { g = newGame(1); g.dist = 3020; g.speed = 0; orbit = .65; spin = !calm; } else if (mode === 'garage') g = newGame(); // parked on the backwater bridge
  if (m === 'records') records();
  if (m === 'menu') $('best').textContent = beat ? `Beat ${fmt(beat)}` : rec.top[0] ? `Best ${fmt(rec.top[0].s)}` : 'No runs yet';
  $('msg').textContent = ''; screen(m);
}
function rows(table, list) { table.replaceChildren(); for (const r of list) { const row = table.insertRow(); for (const c of r) row.insertCell().textContent = c; } }
function records() {
  const day = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  rows($('table'), rec.top.length ? rec.top.map(r => [fmt(r.s), `${(r.d / 1000).toFixed(2)} km`, day(r.t)]) : [['No runs yet. Your five best will be listed here.']]);
  $('totals').textContent = rec.runs ? `${fmt(rec.runs)} ${rec.runs === 1 ? 'run' : 'runs'}, ${(rec.dist / 1000).toFixed(1)} km driven, ${fmt(rec.misses)} close passes, ${fmt(rec.chai)} chai.` : '';
}
let bigT, noteT;
function big(t, ms) { const e = $('big'); clearTimeout(bigT); e.textContent = t; e.classList.remove('pop'); if (t) { void e.offsetWidth; e.classList.add('pop'); } if (ms) bigT = setTimeout(() => { e.textContent = ''; }, ms); }
function note(t) { $('note').textContent = t; $('note').classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => $('note').classList.remove('on'), 1300); }
function begin() { sound.start(); g = newGame(); zone = -1; combo = 0; $('combo').textContent = ''; $('zone').classList.remove('show'); $('note').classList.remove('on'); countdown(true); }
function countdown(fresh) { hands?.recenter?.(); count = 3; countAt = performance.now(); sweep = fresh === true && !calm; intro = sweep ? 0 : 1; screen('count'); big('3'); sound.play('tick'); }
function pause(why) { if (mode !== 'play' && mode !== 'count') return; $('why').textContent = why || ''; big(''); intro = 1; screen('pause'); }
function end() {
  const s = score(g), was = rec.top[0]?.s || 0;
  rec.top = [...rec.top, { s, d: Math.round(g.dist), t: Date.now() }].sort((a, b) => b.s - a.s).slice(0, 5); rec.runs++; rec.dist += Math.round(g.dist); rec.misses += g.misses; rec.chai += g.chai; store.set('records', rec);
  screen('over'); $('verdict').textContent = beat && s > beat ? `You beat the challenge of ${fmt(beat)}` : !was ? 'First run on the board' : s > was ? 'New best score' : 'End of the road';
  rows($('stats'), [['Distance', `${(g.dist / 1000).toFixed(2)} km`], ['Close passes', g.misses], ['Best streak', g.bestCombo > 1 ? `×${g.bestCombo}` : 'None'], ['Chai', g.chai], ['Best score', fmt(rec.top[0].s)]]);
  $('final').dataset.score = s; const t0 = performance.now();
  (function up() { if (mode !== 'over') return; const k = calm ? 1 : Math.min(1, (performance.now() - t0) / 900); $('final').textContent = fmt(s * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(up); })();
}

// ---------- what happens in the game ----------
const ON = {
  miss: e => { note(`Close pass +${e.points}`); if (e.kind === 'lorry' || e.kind === 'bus') sound.play('horn'); },
  chai: e => world.sparks(e.x, 1.1, -1, 10, '#ffb45e', 4),
  nut: e => { note('Coconut: one crash covered'); world.sparks(e.x, 1.2, -1, 14, '#cfeec0', 5); },
  crash: () => { world.hit(1); if (g.lives) note(g.lives === 1 ? 'Last life' : `${g.lives} lives left`); world.sparks(g.x, .8, -2, 60, '#ff9a4a', 12); },
  shield: () => { world.hit(.6); note('The coconut saved you'); world.sparks(g.x, 1, -2, 40, '#cfeec0', 10); },
  scrape: e => world.sparks(g.x + e.side * .9, .4, .5, 2, '#ffd27a', 6),
  over: () => { endAt = last + 1200; }
};
const limit = v => Math.max(-1, Math.min(1, v)), pad = () => [...navigator.getGamepads?.() || []].find(p => p?.connected && p.mapping === 'standard');
function input() {
  const k = set.steer / 100, p = pad(), stick = p && Math.abs(p.axes[0]) > .12 ? p.axes[0] : 0, gas = p?.buttons[7].value > .2, stop = p?.buttons[6].value > .2;
  if (stick || gas || stop) return { steer: limit(stick * k), boost: gas, brake: stop };
  if (hands && hands.seen && !keys.size && !touch.size) return { steer: limit(hands.steer * k), boost: hands.boost, brake: hands.brake };
  const t = [...touch.values()], s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0);
  return { steer: limit((t.length === 1 ? (t[0] < innerWidth / 2 ? -1 : 1) : s) * k), boost: keys.has('b') || t.length > 1, brake: keys.has('d') };
}

// ---------- dashboard ----------
for (let i = 0; i <= 8; i++) {
  const a = (135 + i * 33.75) * Math.PI / 180, l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  for (const [n, r] of [[1, 66], [2, 72]]) { l.setAttribute('x' + n, 100 + Math.cos(a) * r); l.setAttribute('y' + n, 100 + Math.sin(a) * r); } $('ticks').append(l);
}
let rev = 0, shown = '';
function hud(dt) {
  const r = gears(g.speed); rev += (r.rev - rev) * Math.min(1, dt * 14);
  $('score').textContent = fmt(score(g)); $('speed').textContent = Math.round(g.speed * 3.6); $('gear').textContent = r.gear; $('rev').style.strokeDasharray = `${(rev * 100).toFixed(1)} 200`;
  $('boost').style.transform = `scaleX(${g.boost.toFixed(3)})`; $('boostbox').classList.toggle('on', g.boosting);
  if (shown !== g.lives + '' + g.shield) { shown = g.lives + '' + g.shield; [...$('lives').children].forEach((e, i) => e.classList.toggle('lost', i >= g.lives)); $('lives').classList.toggle('shield', g.shield); $('lives').setAttribute('aria-label', `${g.lives} lives left`); }
  if (combo !== g.combo) { combo = g.combo; $('combo').textContent = combo > 1 ? `Streak ×${combo}` : ''; }
  const z = zoneAt(g.dist); if (mode === 'play' && z !== zone) { zone = z; const e = $('zone'); e.children[0].textContent = ZONES[z][2]; e.children[1].textContent = ZONES[z][0]; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
}

function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now; frames++; padMenu();
  if (hands) {
    try { hands.update(now, dt); } catch (e) { console.error(e); hands.live = false; }
    if (!hands.live) { hands = null; $('cam').hidden = true; pause('Camera steering stopped. Use the keyboard, touch or a controller.'); }
  }
  if (mode === 'count') {
    const n = 3 - Math.floor((now - countAt) / 900); if (sweep) intro = Math.min(1, (now - countAt) / 2700);
    if (n < count) { count = n; if (n > 0) { big(String(n)); sound.play('tick'); } else { big('Go', 700); sound.play('go'); intro = 1; screen('play'); lostAt = now; } }
  }
  const still = mode === 'pause' || mode === 'settings' && under === 'pause', cruising = mode === 'boot' || MENUS.includes(mode) && mode !== 'garage' && !still;
  if (mode === 'play' || cruising) {
    for (acc += dt; acc >= 1 / 60; acc -= 1 / 60) {
      if (cruising) { step(g, autopilot(g), 1 / 60); g.speed = Math.min(g.speed, 24); g.lives = 3; g.over = false; g.events.length = 0; continue; }
      step(g, TEST && window.__run.bot ? autopilot(g) : input(), 1 / 60);
      for (const e of g.events) { sound.play(e.type); ON[e.type]?.(e); } g.events.length = 0;
    }
    if (mode === 'play' && hands) { if (hands.hands || keys.size) lostAt = now; else if (now - lostAt > 2500 && !g.over) pause(hands.head ? 'I can’t see your face. Look at the screen, then carry on.' : 'I can’t see your hands. Hold them up, then carry on.'); }
    if (mode === 'play' && g.over && now > endAt) end();
  }
  if (mode === 'garage' && spin) orbit += dt * .22;
  if (DRIVING.includes(mode)) hud(dt);
  sound.frame(g, document.hidden ? null : mode === 'play' && !g.over, zoneAt(g.dist) === 3, set.time === 'night');
  world.draw(g, still ? 0 : dt, mode === 'garage' ? 'garage' : cruising ? 'title' : 'drive', hands?.head ? hands.look : null, orbit, intro); if (snap) { const f = snap; snap = null; f(); }
  if (mode === 'boot' && frames === 4) { $('ready').textContent = matchMedia('(pointer:coarse)').matches ? 'Tap to start' : 'Press any key to start'; $('boot').classList.add('seen'); }
}

// ---------- controls ----------
const MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'b', KeyW: 'b', Space: 'b', ArrowDown: 'd', KeyS: 'd' };
function open() { if (mode !== 'boot' || frames < 4) return; sound.start(); $('boot').classList.add('off'); setTimeout(() => { $('boot').hidden = true; }, 650); go('menu'); }
$('boot').onclick = open;
function move(d) { const l = [...$(mode).querySelectorAll('button:not(:disabled),select,input')], i = l.indexOf(document.activeElement); l[(i + d + l.length) % l.length]?.focus(); }
function back() {
  if (mode === 'pause') countdown(); else if (mode === 'settings' && under === 'pause') screen('pause');
  else if (MENUS.includes(mode)) { if (mode === 'steer') noCam(); if (mode !== 'menu') go('menu'); } else pause();
}
function quick(code) {
  if (code === 'KeyM') { set.sound = sound.toggle(); store.set('settings', set); note(set.sound ? 'Sound on' : 'Sound off'); }
  if (code === 'KeyF') full();
  if (code === 'KeyC' && DRIVING.includes(mode)) { change('view', (set.view + 1) % world.VIEWS.length); note(world.VIEWS[set.view]); }
  if (code === 'KeyT') { change('time', set.time === 'day' ? 'night' : 'day'); note(set.time === 'day' ? 'Golden hour' : 'Rainy night'); }
}
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (mode === 'boot') { if (e.code !== 'Tab') { e.preventDefault(); open(); } return; }
  const picking = e.target.tagName === 'SELECT';
  if (MAP[e.code] && (mode === 'play' || mode === 'count')) { keys.add(MAP[e.code]); e.preventDefault(); }
  else if (/^Arrow(Up|Down)$/.test(e.code) && SCREENS.includes(mode) && !picking) { move(e.code === 'ArrowDown' ? 1 : -1); e.preventDefault(); }
  if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP' && DRIVING.includes(mode)) back(); if (!picking) quick(e.code);
});
addEventListener('keyup', e => keys.delete(MAP[e.code])); addEventListener('blur', () => { keys.clear(); touch.clear(); });
document.addEventListener('visibilitychange', () => document.hidden && pause());
const V = $('view'); let dragX = null;
V.onpointerdown = e => { if (mode === 'garage') { V.setPointerCapture(e.pointerId); dragX = e.clientX; spin = false; } else if (mode === 'play') { V.setPointerCapture(e.pointerId); touch.set(e.pointerId, e.clientX); } };
V.onpointermove = e => { if (mode === 'garage' && dragX !== null) { orbit -= (e.clientX - dragX) * .008; dragX = e.clientX; } if (touch.has(e.pointerId)) touch.set(e.pointerId, e.clientX); };
V.onpointerup = V.onpointercancel = e => { dragX = null; touch.delete(e.pointerId); }; V.oncontextmenu = e => e.preventDefault();
let held = new Set(); // controller in menus: A choose, B back, Start pause, d-pad up and down
function padMenu() {
  const p = pad(); if (!p) return; const on = new Set([0, 1, 9, 12, 13].filter(i => p.buttons[i]?.pressed)), hit = i => on.has(i) && !held.has(i);
  if (mode === 'boot') { if (hit(0) || hit(9)) open(); }
  else if (hit(9) && mode !== 'over') back();
  else if (SCREENS.includes(mode)) { if (hit(1) && mode !== 'over') back(); else if (hit(12)) move(-1); else if (hit(13)) move(1); else if (hit(0)) document.activeElement?.click(); }
  held = on;
}

// ---------- camera steering ----------
const problem = e => ({
  NotAllowedError: 'Camera access is blocked. Allow it from the icon in the address bar, then try again.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.', NotFoundError: 'No camera found. Use the keyboard, touch or a controller.'
})[e.name] || 'Camera steering could not start. Use the keyboard, touch or a controller.';
const noCam = () => { if (hands) { hands.stop(); hands = null; $('cam').hidden = true; } };
async function camStart(useHead) {
  sound.start(); const all = ['useHead', 'useHands', 'useKeys'].map($); all.forEach(b => { b.disabled = true; }); $('msg').textContent = 'Starting your camera. The first time can take a few seconds.';
  try {
    if (hands && hands.head !== useHead) noCam();
    const h = hands || await startHands($('video'), $('cam'), TEST && Q.get('delegate') ? [Q.get('delegate')] : undefined, useHead);
    if (mode !== 'steer') h.stop(); else { // you may have gone back while it was loading
      hands = h; $('cam').hidden = false; $('msg').textContent = useHead ? 'Look straight at the screen.' : 'Hold both fists up like a steering wheel.';
      const t0 = performance.now(); while (hands && !hands.hands && mode === 'steer' && performance.now() - t0 < 15000) await new Promise(r => setTimeout(r, 100));
      if (mode === 'steer') { if (hands?.hands) begin(); else $('msg').textContent = useHead ? 'I can’t see your face. Try more light.' : 'I can’t see your hands. Try more light, or sit a little further back.'; }
    }
  } catch (e) { console.error(e); $('msg').textContent = problem(e); }
  all.forEach(b => { b.disabled = false; });
}

// ---------- buttons ----------
document.querySelectorAll('.board button').forEach(b => { b.onpointermove = () => { if (document.activeElement !== b) b.focus({ preventScroll: true }); }; }); // one highlight, whether you use mouse, keys or controller
document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { if (mode === 'steer') noCam(); go(b.dataset.go); }; });
$('drive').onclick = () => go('steer'); $('useHead').onclick = () => camStart(true); $('useHands').onclick = () => camStart(false); $('useKeys').onclick = () => { noCam(); begin(); };
$('again').onclick = $('restart').onclick = begin; $('resume').onclick = () => countdown(); $('pausebtn').onclick = () => pause(); $('settingsback').onclick = back;
$('quit').onclick = $('menubtn').onclick = () => { noCam(); g = newGame(); go('menu'); };
$('share').onclick = async () => {
  const b = $('share'), s = $('final').dataset.score;
  try { await navigator.clipboard.writeText(`I scored ${fmt(+s)} in Monsoon Drive. Can you beat it? ${location.origin}${location.pathname}?beat=${s}`); b.textContent = 'Copied'; } catch { b.textContent = 'Could not copy'; }
  setTimeout(() => { b.textContent = 'Copy challenge link'; }, 1800);
};
$('picture').onclick = () => { snap = () => { // must run right after drawing, while the 3D picture is still available
  const v = $('view'), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1280; c.height = 720; const k = Math.max(1280 / v.width, 720 / v.height), font = (w, s) => { x.font = `${w} ${s}px Bahnschrift,"DIN Alternate",sans-serif`; };
  x.drawImage(v, (1280 - v.width * k) / 2, (720 - v.height * k) / 2, v.width * k, v.height * k);
  x.fillStyle = '#0a4d35'; x.beginPath(); x.roundRect(48, 470, 560, 202, 18); x.fill(); x.strokeStyle = '#f6f8f2'; x.lineWidth = 4; x.beginPath(); x.roundRect(56, 478, 544, 186, 12); x.stroke();
  x.fillStyle = '#f6f8f2'; font(600, 32); x.fillText('Monsoon Drive', 84, 528); font(700, 88); x.fillText(fmt(score(g)), 80, 610); font(400, 24); x.fillText(`${(g.dist / 1000).toFixed(2)} km, ${g.misses} close ${g.misses === 1 ? 'pass' : 'passes'}`, 84, 646);
  c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `MonsoonDrive-${score(g)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); });
}; };

if (TEST) window.__run = { get g() { return g; }, get mode() { return mode; }, get frames() { return frames; }, get hands() { return hands; }, get input() { return input(); }, set, world, wheel, head, newGame, go, bot: false };
if (Q.has('night')) set.time = 'night';
apply(); if (set.quality !== 'auto') world.setQuality(set.quality); world.setDay(set.time === 'day', true); paint(PAINTS[set.paint] ? set.paint : 0); if (!set.sound) sound.toggle();
requestAnimationFrame(frame);
