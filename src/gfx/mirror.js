// 나눠 그리기에서 본체와 일꾼이 함께 쓰는 것
const KEYS = ['clock', 'phase', 'time', 'battle', 'groundA', 'teamMode', 'autoStart', 'midX'];
export function getFields(w) { const o = { bounds: { ...w.bounds }, cam: [w.camera.amp, w.camera.ox, w.camera.oy] }; for (const k of KEYS) o[k] = w[k]; return o; }
export function putFields(w, o) { w.bounds = o.bounds; [w.camera.amp, w.camera.ox, w.camera.oy] = o.cam; for (const k of KEYS) w[k] = o[k]; }
// 두 전투가 똑같은지 보는 지문 (어긋나면 난수 쓰는 횟수부터 달라짐)
export function check(w, r) {
  let s = w.units.length + w.particles.count * 1e-3;
  for (const u of w.units) s += u.x * 1.37 + u.y * 0.73 + u.hp;
  return s + (r[0] + r[4]) * 1e-6;
}
