// All sound is generated live: engine, rain, music and effects. There are no audio files.
import { gears } from './rules.js';
const hz = n => 440 * 2 ** ((n - 69) / 12);
// Four chords and a tune in the Mohanam scale
const CHORDS = [[47, 59, 62, 66], [43, 55, 59, 62], [50, 57, 62, 66], [45, 57, 61, 64]];
const TUNE = [74, 0, 76, 78, 0, 81, 0, 78, 76, 0, 74, 0, 71, 0, 69, 0, 71, 0, 74, 76, 0, 74, 0, 71, 69, 0, 0, 66, 0, 69, 0, 0];

export function createSound() {
  let vm = .6, vf = .8, master, tune, ac, out, eng, rain, music, noise, on = true, beat = 0, next = 0;
  const now = () => ac.currentTime;
  function tone(type, f, t0, len, vol, to = out, slide) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + len);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .008); g.gain.exponentialRampToValueAtTime(.0005, t0 + len);
    o.connect(g).connect(to); o.start(t0); o.stop(t0 + len + .05);
  }
  function hiss(t0, len, vol, freq, q = 1, type = 'bandpass', to = out) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true;
    f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0005, t0 + len);
    s.connect(f).connect(g).connect(to); s.start(t0, Math.random()); s.stop(t0 + len + .05);
  }
  function start() {
    if (ac) return void ac.resume();
    ac = new AudioContext(); master = ac.createGain(); master.gain.value = on ? .8 : 0; out = ac.createGain(); out.gain.value = vf; tune = ac.createGain(); tune.gain.value = vm;
    const limit = ac.createDynamicsCompressor(); out.connect(master); tune.connect(master); master.connect(limit).connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const f = ac.createBiquadFilter(), g = ac.createGain(), a = ac.createOscillator(), b = ac.createOscillator();
    f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0; a.type = 'sawtooth'; b.type = 'square';
    a.connect(f); b.connect(f); f.connect(g).connect(out); a.start(); b.start(); eng = { a, b, f, g };

    const s = ac.createBufferSource(), rf = ac.createBiquadFilter(); rain = ac.createGain(); s.buffer = noise; s.loop = true;
    rf.type = 'bandpass'; rf.frequency.value = 2400; rf.Q.value = .35; rain.gain.value = 0; s.connect(rf).connect(rain).connect(out); s.start();

    music = ac.createGain(); music.gain.value = 0; const echo = ac.createDelay(1), back = ac.createGain(); echo.delayTime.value = .46875; back.gain.value = .3;
    music.connect(tune); music.connect(echo).connect(back).connect(echo); back.connect(tune);
    next = now() + .1; setInterval(schedule, 60);
  }
  function schedule() {
    if (ac.state !== 'running') return; if (next < now() - .5) next = now() + .05;
    while (next < now() + .2) {
      const st = beat % 64, c = CHORDS[Math.floor(st / 16)], bar = st % 16, t = next;
      if (bar === 0) for (const n of c.slice(1)) { tone('triangle', hz(n), t, 2.4, .05, music); tone('sine', hz(n + 12), t, 2.2, .018, music); }
      if ([0, 3, 6, 10, 12].includes(bar)) tone('sawtooth', hz(c[0] - 12), t, .24, .075, music);
      if (bar % 4 === 0) tone('sine', 130, t, .22, .3, music, 42);
      if ([2, 5, 7, 10, 13, 15].includes(bar)) { const hi = bar % 5 === 0; tone('sine', hi ? 310 : 225, t, .13, .07, music, hi ? 285 : 170); } // hand drum
      if (bar % 2) hiss(t, .035, .045, 8500, 1, 'highpass', music);
      if (bar === 4 || bar === 12) hiss(t, .13, .09, 1900, .7, 'bandpass', music);
      const n = TUNE[st % 32]; if (n && Math.floor(beat / 64) % 2) { tone('triangle', hz(n), t, .42, .06, music); tone('sine', hz(n + 12), t, .3, .02, music); }
      beat++; next += .15625;
    }
  }
  const FX = {
    chai: t => { tone('sine', 1175, t, .16, .16); tone('sine', 1760, t + .07, .28, .14); },
    nut: t => [587, 740, 880, 1175].forEach((f, i) => tone('triangle', f, t + i * .07, .3, .14)),
    miss: t => { hiss(t, .4, .3, 900, .8); tone('triangle', 880, t, .12, .1); tone('triangle', 1320, t + .08, .2, .1); },
    horn: t => { tone('square', 392, t, .3, .05, out, 360); tone('square', 494, t, .3, .05, out, 452); },
    crash: t => { hiss(t, .7, .75, 420, .5, 'lowpass'); tone('sine', 110, t, .5, .5, out, 34); hiss(t, .3, .3, 3200); },
    shield: t => { hiss(t, .3, .35, 1300); tone('sine', 420, t, .35, .25, out, 170); },
    boost: t => hiss(t, .9, .24, 1500, .6), scrape: t => hiss(t, .06, .14, 2600, 2),
    tick: t => tone('sine', 660, t, .12, .16), go: t => tone('sine', 1320, t, .4, .18),
    over: t => [440, 370, 294, 220].forEach((f, i) => tone('triangle', f, t + i * .17, .5, .13))
  };
  return {
    start, get on() { return on; },
    toggle() { on = !on; if (ac) master.gain.setTargetAtTime(on ? .8 : 0, now(), .05); return on; },
    volume(m, f) { vm = m; vf = f; if (ac) { tune.gain.setTargetAtTime(m, now(), .05); out.gain.setTargetAtTime(f, now(), .05); } },
    // driving: true, false (paused or menu), or null when the tab is hidden
    frame(g, driving, inTunnel, wet) {
      if (!ac) return; const t = now(), r = 38 + gears(g.speed).rev * 74 + g.speed * .3 + (g.boosting ? 18 : 0);
      eng.a.frequency.setTargetAtTime(r, t, .05); eng.b.frequency.setTargetAtTime(r * .5, t, .05);
      eng.f.frequency.setTargetAtTime(220 + g.speed * 9 + (g.boosting ? 700 : 0), t, .08);
      eng.g.gain.setTargetAtTime(driving ? (inTunnel ? .075 : .05) : 0, t, .1);
      rain.gain.setTargetAtTime(driving === null ? 0 : inTunnel ? .004 : wet ? .035 : .004 + g.speed * .0001, t, .25);
      music.gain.setTargetAtTime(driving === null ? 0 : driving ? .62 : .42, t, .4);
    },
    play(e) { if (ac?.state === 'running') FX[e]?.(now()); }
  };
}
