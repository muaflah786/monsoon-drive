// Turns your hands into a steering wheel using the webcam. Loaded only if you choose hand steering.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Works out steering from hand positions (mirrored, 0..1). Kept separate so it can be tested.
export function wheel(hands, aspect = 4 / 3) {
  if (!hands.length) return null;
  const open = h => h.gesture === 'Open_Palm';
  if (hands.length > 1) {
    const [l, r] = [...hands].sort((a, b) => a.x - b.x);
    const angle = Math.atan2(r.y - l.y, Math.max(.08, (r.x - l.x) * aspect)) * 57.3, d = Math.sign(angle) * Math.max(0, Math.abs(angle) - 3.5);
    return { steer: clamp(d / 30, -1, 1), boost: open(l) && open(r), two: true };
  }
  const d = (hands[0].x - .5) * 2, e = Math.sign(d) * Math.max(0, Math.abs(d) - .08);   // one hand: just move it left or right
  return { steer: clamp(e / .5, -1, 1), boost: open(hands[0]), two: false };
}

// Works out steering from a head pose, against the pose you had when the run started.
export function head(f, zero = { tilt: 0, turn: 0 }) {
  if (!f) return null; const dz = (v, d) => Math.sign(v) * Math.max(0, Math.abs(v) - d);
  return { steer: clamp(dz(f.tilt - zero.tilt, 3) / 16 + dz(f.turn - zero.turn, .06) / .45, -1, 1), boost: f.jaw > .35, brake: f.brow > .55 };
}

async function openCamera() {
  const want = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, infrared = l => /\b(ir|infrared)\b/i.test(l);
  let stream = await navigator.mediaDevices.getUserMedia({ video: want });
  if (infrared(stream.getVideoTracks()[0].label)) {
    const other = (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'videoinput' && !infrared(d.label));
    if (other) { stream.getTracks().forEach(t => t.stop()); stream = await navigator.mediaDevices.getUserMedia({ video: { ...want, deviceId: { exact: other.deviceId } } }); }
  }
  return stream;
}

export async function startHands(video, pic, delegates = ['GPU', 'CPU'], useHead = false) {
  if (!navigator.mediaDevices) throw new Error('This browser gives no camera access.');
  const stream = await openCamera(); let worker;
  try {
    video.srcObject = stream; await video.play();
    // Started through a blob so the page's security policy also covers this thread (it blocks all outside requests).
    const src = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('./hand-worker.js', document.baseURI).href)};`], { type: 'text/javascript' }));
    worker = new Worker(src, { type: 'module' });
    await new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error('Hand tracking took too long to start.')), 60000);
      worker.onerror = e => { clearTimeout(late); no(new Error(e.message || 'Hand tracking could not load.')); };
      worker.onmessage = ({ data }) => { clearTimeout(late); data.ready ? ok() : no(new Error(data.failed)); };
      worker.postMessage({ start: delegates, head: useHead });
    });
    URL.revokeObjectURL(src);
    const c = pic.getContext('2d'), S = { steer: 0, target: 0, boost: false, brake: false, seen: 0, live: true, hands: 0, cost: 0, looks: 0, head: useHead, look: { x: 0, y: 0 }, zero: null, face: null };
    S.recenter = () => { if (S.face) S.zero = { ...S.face }; else S.zero = null; }; let last = -1, open = 0;
    stream.getVideoTracks()[0].onended = () => { S.live = false; };

    let busy = false;
    worker.onerror = () => { S.live = false; };
    worker.onmessage = ({ data }) => {
      busy = false; if (data.failed) { S.live = false; return; } if (!S.live) return;
      const now = performance.now(), hs = data.hands;
      if (useHead && hs[0] && !S.zero) S.zero = { ...hs[0] }; if (useHead) S.face = hs[0] || null;
      const w = useHead ? head(hs[0], S.zero || undefined) : wheel(hs, video.videoWidth / video.videoHeight);
      if (useHead && hs[0] && S.zero) { S.look.x = clamp((hs[0].x - S.zero.x) * 6, -1, 1); S.look.y = clamp((hs[0].y - S.zero.y) * 6, -1, 1); S.brake = w.brake; } S.hands = hs.length; S.cost = S.cost * .9 + data.cost * .1; S.looks++;
      if (w) { S.seen = now; S.target = w.steer; open = w.boost ? Math.min(4, open + 1) : Math.max(0, open - 1); S.boost = S.boost ? open > 1 : open > 2; if (useHead) S.boost = w.boost; }
      else if (now - S.seen > 350) { S.target = 0; S.boost = S.brake = false; open = 0; S.look.x *= .9; S.look.y *= .9; }
      preview(hs);
    };
    S.update = (now, dt) => {
      if (S.live && !busy && video.readyState >= 2 && video.currentTime !== last) {
        last = video.currentTime; busy = true;
        createImageBitmap(video).then(frame => S.live ? worker.postMessage({ frame, at: now }, [frame]) : frame.close(), () => { busy = false; });
      }
      S.steer += (S.target - S.steer) * Math.min(1, dt * 14);
    };
    function preview(hs) { // small mirrored picture with the wheel drawn on it
      const W = pic.width, H = pic.height, vw = video.videoWidth, vh = video.videoHeight, k = Math.max(W / vw, H / vh);
      c.save(); c.translate(W, 0); c.scale(-1, 1); c.drawImage(video, (W - vw * k) / 2, (H - vh * k) / 2, vw * k, vh * k); c.restore();
      c.fillStyle = '#071a2499'; c.fillRect(0, 0, W, H);
      if (useHead) { const f = hs[0]; c.strokeStyle = c.fillStyle = S.boost ? '#36d7ff' : '#ffb45e'; c.lineWidth = 4;
        if (f) { const p = f.pts.map(q => [(q.x - .5) * vw * k + W / 2, (q.y - .5) * vh * k + H / 2]); c.beginPath(); c.moveTo(...p[0]); c.lineTo(...p[1]); c.stroke(); for (const q of p) { c.beginPath(); c.arc(q[0], q[1], 6, 0, 7); c.fill(); } }
        c.fillRect(W / 2 - 1, H - 14, 2, 10); c.fillRect(W / 2 + S.steer * W * .4 - 6, H - 16, 12, 14); return; }
      const P = hs.map(h => [(h.x - .5) * vw * k + W / 2, (h.y - .5) * vh * k + H / 2]); c.strokeStyle = c.fillStyle = S.boost ? '#36d7ff' : '#ffb45e'; c.lineWidth = 5; c.beginPath();
      if (P.length > 1) { const [[ax, ay], [bx, by]] = P; c.arc((ax + bx) / 2, (ay + by) / 2, Math.max(22, Math.hypot(ax - bx, ay - by) / 2), 0, 7); c.moveTo(ax, ay); c.lineTo(bx, by); }
      c.stroke(); for (const p of P) { c.beginPath(); c.arc(p[0], p[1], 10, 0, 7); c.fill(); }
    }
    S.stop = () => { S.live = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; worker.terminate(); };
    return S;
  } catch (e) { worker?.terminate(); stream.getTracks().forEach(t => t.stop()); throw e; }
}
