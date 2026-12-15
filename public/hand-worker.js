// Finds hands or a face on a separate thread, so the game keeps drawing smoothly while it works.
import { FilesetResolver, GestureRecognizer, FaceLandmarker } from './vendor/vision_bundle.mjs';
let rec, face = false;
async function start(delegates, head) {
  const files = await FilesetResolver.forVisionTasks(new URL('./vendor/wasm', import.meta.url).href, true); let why; face = head;
  for (const delegate of delegates) {
    try {
      rec = head
        ? await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: new URL('./vendor/face_landmarker.task', import.meta.url).href, delegate },
          runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, minFaceDetectionConfidence: .4, minTrackingConfidence: .4 })
        : await GestureRecognizer.createFromOptions(files, {
          baseOptions: { modelAssetPath: new URL('./vendor/gesture_recognizer.task', import.meta.url).href, delegate },
          runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .4, minTrackingConfidence: .4 });
      return postMessage({ ready: delegate });
    } catch (e) { why = e; }
  }
  postMessage({ failed: String(why?.message || why) });
}
// head pose in mirrored picture coordinates: tilt (degrees, + = right ear down), turn (+ = looking right), position, mouth, brows
function pose(r) {
  const l = r.faceLandmarks[0]; if (!l) return [];
  const m = i => ({ x: 1 - l[i].x, y: l[i].y }), a = m(263), b = m(33), nose = m(1), cl = m(454), cr = m(234), w = Math.max(.01, cr.x - cl.x);
  const bs = Object.fromEntries((r.faceBlendshapes?.[0]?.categories || []).map(c => [c.categoryName, c.score]));
  return [{ tilt: Math.atan2(b.y - a.y, b.x - a.x) * 57.3, turn: ((nose.x - (cl.x + cr.x) / 2) / w) * 2, x: nose.x, y: nose.y, size: w,
    jaw: bs.jawOpen || 0, brow: bs.browInnerUp || 0, pts: [a, b, nose] }];
}
onmessage = ({ data }) => {
  if (data.start) return void start(data.start, data.head).catch(e => postMessage({ failed: String(e?.message || e) }));
  const t0 = performance.now();
  try {
    if (face) { const r = rec.detectForVideo(data.frame, data.at); postMessage({ cost: performance.now() - t0, hands: pose(r) }); return; }
    const r = rec.recognizeForVideo(data.frame, data.at);
    postMessage({ cost: performance.now() - t0, hands: r.landmarks.map((l, i) => { const g = r.gestures[i]?.[0]; return { x: 1 - l[9].x, y: l[9].y, gesture: g && g.score > .5 ? g.categoryName : '' }; }) });
  } catch (e) { postMessage({ failed: String(e?.message || e) }); } finally { data.frame.close(); }
};
