import { STAND } from './saberArt.js';
import { clamp, lerp } from '../anim/Ease.js';

// 검치호의 자세와 동작표. 자세 숫자의 뜻은 saberArt.js
const at = (o) => ({ ...STAND, ...o });
const feet = (FNx, FFx, HNx, HFx) => ({ FNx, FFx, HNx, HFx });
export const POSE = {
  stand: at({}),
  alert: at({ hy: 0.05, neck: 14, reach: 0.02, head: -6, ear: 0.2, tail: 10 }),
  stalk: at({ hy: 0.19, pitch: -3, neck: -2, reach: 0.07, head: -1, ear: 0.6, tail: 4 }),                       // 배를 깔고 다가감
  run: at({ hy: -0.03, neck: 13, reach: 0.07, head: -5, jaw: 8, ear: 0.7, tail: 34 }),
  coil: at({ hy: 0.26, pitch: 5, arch: 0.24, len: 0.92, neck: 4, reach: -0.03, head: 4, ear: 1, tail: 16, ...feet(0.5, 0.62, -0.3, -0.16) }),   // 뒷다리에 힘을 모음
  leap: at({ hy: 0, pitch: 27, arch: -0.24, len: 1.13, neck: 28, reach: 0.07, head: 10, jaw: 58, ear: 1, tail: 24, claw: 1,
    FNx: 0.84, FNl: 0.86, FNa: 30, FFx: 0.98, FFl: 1.02, FFa: 34, HNx: -0.92, HNl: 0.05, HNa: -58, HFx: -0.8, HFl: 0.16, HFa: -56 }),
  reachIn: at({ hy: 0, pitch: 4, arch: 0.05, len: 1.02, neck: 26, head: 4, jaw: 66, ear: 1, tail: 20, claw: 1,
    FNx: 0.86, FNl: 0.42, FNa: 10, FFx: 0.98, FFl: 0.5, FFa: 10, HNx: -0.2, HNl: 0.3, HNa: 10, HFx: -0.08, HFl: 0.36, HFa: 10 }),   // 내려앉으며 네 발로 붙잡음
  // 등에 매달림: 몸을 바짝 붙이고 네 발로 끌어안음
  hug: at({ hy: 0.27, pitch: 2, arch: 0.05, neck: 10, head: -4, jaw: 14, ear: 1, tail: 12, claw: 1,
    FNx: 0.66, FNl: -0.1, FNa: -24, FFx: 0.74, FFl: 0.08, FFa: 0, HNx: -0.4, HNl: -0.12, HNa: -8, HFx: -0.3, HFl: 0.02 }),
  hang: at({ hy: 0.22, pitch: 14, arch: -0.2, len: 1.1, neck: 22, head: 0, jaw: 22, ear: 1, tail: 30, claw: 1,
    FNx: 0.74, FNl: 0.0, FNa: -20, FFx: 0.84, FFl: 0.14, FFa: 0, HNx: -0.76, HNl: -0.02, HNa: -50, HFx: -0.62, HFl: 0.12, HFa: -48 }),   // 몸부림에 뒷발이 떨어짐
  rear: at({ hy: 0.12, pitch: 25, arch: 0.02, neck: 58, reach: 0.04, head: 28, jaw: 92, ear: 1, tail: 4, claw: 1,
    FNx: 0.64, FNl: 0.02, FNa: -10, FFx: 0.74, FFl: 0.16, FFa: 0, HNx: -0.4, HNl: -0.12, HNa: -8, HFx: -0.3, HFl: 0.02 }),   // 입을 한껏 벌리고 고개를 젖힘
  stab: at({ hy: 0.27, pitch: -9, arch: 0.16, neck: -12, reach: 0.1, head: -52, jaw: 34, ear: 1, tail: 28, claw: 1,
    FNx: 0.6, FNl: -0.04, FNa: -20, FFx: 0.7, FFl: 0.12, FFa: 0, HNx: -0.42, HNl: -0.12, HNa: -8, HFx: -0.32, HFl: 0.02 }),   // 송곳니를 내리꽂음
  rip: at({ hy: 0.24, pitch: 3, arch: 0.1, neck: 8, reach: 0.0, head: -40, jaw: 30, ear: 1, tail: 20, claw: 1,
    FNx: 0.6, FNl: -0.04, FNa: -20, FFx: 0.7, FFl: 0.12, FFa: 0, HNx: -0.42, HNl: -0.12, HNa: -8, HFx: -0.32, HFl: 0.02 }),   // 박은 채 뒤로 당겨 찢음
  // 땅에서
  land: at({ hy: 0.24, pitch: -7, arch: 0.18, neck: 14, head: -8, jaw: 16, ear: 0.9, tail: 32, ...feet(0.6, 0.72, -0.36, -0.22) }),
  pawUp: at({ hy: 0.08, pitch: 13, arch: 0.06, neck: 20, head: -4, jaw: 24, ear: 1, claw: 1, FNx: 0.6, FNl: 0.62, FNa: 40, FFx: 0.5, HNx: -0.46, HFx: -0.3 }),
  pawHit: at({ hy: 0.13, pitch: -6, arch: 0.04, neck: 12, reach: 0.04, head: -8, jaw: 28, ear: 1, claw: 1, FNx: 0.98, FNl: 0.16, FNa: -18, FFx: 0.46, HNx: -0.56, HFx: -0.4 }),
  pawUp2: at({ hy: 0.08, pitch: 13, arch: 0.06, neck: 20, head: -4, jaw: 24, ear: 1, claw: 1, FFx: 0.7, FFl: 0.64, FFa: 40, FNx: 0.42, HNx: -0.46, HFx: -0.3 }),
  pawHit2: at({ hy: 0.13, pitch: -6, arch: 0.04, neck: 12, reach: 0.04, head: -8, jaw: 28, ear: 1, claw: 1, FFx: 1.04, FFl: 0.18, FFa: -18, FNx: 0.4, HNx: -0.56, HFx: -0.4 }),
  biteUp: at({ hy: 0.1, pitch: 13, arch: 0.04, neck: 50, reach: 0.02, head: 24, jaw: 86, ear: 1, ...feet(0.56, 0.68, -0.44, -0.3) }),
  biteIn: at({ hy: 0.18, pitch: -12, arch: 0.12, neck: -4, reach: 0.13, head: -44, jaw: 32, ear: 1, ...feet(0.58, 0.7, -0.5, -0.36) }),
  pinUp: at({ hy: 0.02, pitch: 7, arch: 0.18, neck: 50, reach: 0.0, head: 18, jaw: 90, ear: 1, claw: 1, FNx: 0.66, FNl: 0.14, FNa: -12, FFx: 0.78, FFl: 0.18, FFa: -12, HNx: -0.46, HFx: -0.3 }),
  pinIn: at({ hy: 0.17, pitch: -14, arch: 0.24, neck: -26, reach: 0.08, head: -46, jaw: 30, ear: 1, claw: 1, FNx: 0.6, FNl: 0.13, FNa: -12, FFx: 0.72, FFl: 0.17, FFa: -12, HNx: -0.46, HFx: -0.3 }),
  tuck: at({ hy: -0.02, arch: 0.5, len: 0.86, neck: 12, head: -20, jaw: 26, ear: 1, tail: 30, claw: 1,
    FNx: 0.34, FNl: 0.24, FNa: -20, FFx: 0.44, FFl: 0.3, FFa: -20, HNx: -0.12, HNl: 0.26, HNa: 20, HFx: 0.0, HFl: 0.32, HFa: 20 }),   // 떨어지며 몸을 말아 뒤집음
  hop: at({ hy: -0.02, pitch: 4, arch: 0.2, neck: 24, head: -6, jaw: 34, ear: 1, tail: 26, FNx: 0.5, FNl: 0.2, FNa: -14, FFx: 0.62, FFl: 0.28, FFa: -10, HNx: -0.3, HNl: 0.12, HNa: 10, HFx: -0.18, HFl: 0.2, HFa: 10 }),
  hit: at({ hy: 0.1, pitch: -5, neck: 6, head: -16, jaw: 22, ear: 1, tail: -10, ...feet(0.5, 0.62, -0.6, -0.46) }),
  dead: at({ hy: 0.5, pitch: -1, arch: -0.1, neck: -6, reach: 0.05, head: 14, jaw: 24, ear: 0.7, tail: -30,
    FNx: 0.9, FNl: -0.16, FNa: 24, FFx: 1.0, FFl: 0.02, FFa: 20, HNx: 0.02, HNl: -0.16, HNa: 34, HFx: 0.12, HFl: 0.02, HFa: 30 }),   // 옆으로 쓰러져 네 다리를 뻗음
};

// 속도감: io = 천천히 시작해 천천히 멈춤, in = 점점 빨라져 끝에서 꽂힘, out = 튀어나가 천천히 멈춤
const EASE = { io: (k) => 0.5 - 0.5 * Math.cos(Math.PI * k), in: (k) => k * k * k, out: (k) => 1 - (1 - k) ** 3 };
// 동작 = [[시각(초), 자세, 속도감], …]. 때리는 시각은 defs.saber와 맞춤
export const CLIP = {
  spring: [[0.2, 'coil', 'io'], [0.3, 'coil', 'io'], [0.42, 'leap', 'out'], [0.56, 'leap', 'io'], [0.76, 'reachIn', 'io']],
  cling: [[0.12, 'hug', 'out'], [0.24, 'hug', 'io']],
  fang: [[0.26, 'rear', 'io'], [0.36, 'rear', 'io'], [0.42, 'stab', 'in'], [0.56, 'stab', 'io'], [0.72, 'rip', 'io'], [0.86, 'hug', 'io']],
  slip: [[0.12, 'hang', 'out'], [0.34, 'hang', 'io'], [0.52, 'hug', 'io']],
  fall: [[0.2, 'tuck', 'out'], [0.38, 'tuck', 'io'], [0.5, 'land', 'io'], [0.62, 'land', 'io'], [0.78, 'alert', 'io']],
  pounce: [[0.15, 'coil', 'io'], [0.2, 'coil', 'io'], [0.3, 'leap', 'out'], [0.46, 'reachIn', 'io'], [0.54, 'pinUp', 'out'], [0.7, 'pinUp', 'io'], [0.77, 'pinIn', 'in'], [0.92, 'pinIn', 'io'], [1.08, 'alert', 'io']],
  claw: [[0.13, 'pawUp', 'io'], [0.2, 'pawHit', 'in'], [0.27, 'pawHit', 'io'], [0.42, 'alert', 'io']],
  claw2: [[0.12, 'pawUp2', 'io'], [0.19, 'pawHit2', 'in'], [0.26, 'pawHit2', 'io'], [0.42, 'alert', 'io']],
  bite: [[0.2, 'biteUp', 'io'], [0.25, 'biteUp', 'io'], [0.32, 'biteIn', 'in'], [0.44, 'biteIn', 'io'], [0.62, 'alert', 'io']],
  hop: [[0.1, 'hop', 'out'], [0.22, 'hop', 'io'], [0.34, 'land', 'io'], [0.44, 'alert', 'io']],
};
export const mix = (o, a, b, k) => { for (const i in o) o[i] = lerp(a[i], b[i], k); return o; };
// 동작 name이 시작된 지 s초일 때의 자세를 out에 채움. from = 시작할 때의 자세
export function clipAt(out, from, name, s) {
  let t0 = 0, a = from;
  for (const [t1, p, e] of CLIP[name]) {
    const b = POSE[p]; if (s < t1) return mix(out, a, b, EASE[e](clamp((s - t0) / (t1 - t0), 0, 1)));
    t0 = t1; a = b;
  }
  return mix(out, a, a, 1);
}

// ---- 걸음 ---- phase 0~1, r = 달리기 정도 0~1
const WALK = { HN: 0, FN: 0.25, HF: 0.5, FF: 0.75 }, RUN = { HN: 0, HF: 0.09, FN: 0.46, FF: 0.57 };
const HOME = { FN: 0.46, FF: 0.5, HN: -0.52, HF: -0.48 };
export const duty = (r) => lerp(0.62, 0.34, r);
export const reach = (r) => lerp(0.24, 0.5, r);   // 디딘 발이 몸 기준으로 앞뒤로 가는 거리(H)
const S = (k) => 0.5 - 0.5 * Math.cos(Math.PI * k);
export function stepFeet(P, phase, r, mv, run) {
  const B = duty(r), A = reach(r) * mv;
  for (const id in HOME) {
    const ph = (phase - lerp(WALK[id], RUN[id], run) + 1) % 1, F = id[0] === 'F'; let x, l = 0, a = 0;
    if (ph < B) { const k = ph / B; x = lerp(A, -A, k); a = -50 * Math.max(0, (k - 0.72) / 0.28) ** 2 * (0.4 + 0.6 * r); }
    else {
      const k = (ph - B) / (1 - B), u = Math.sin(Math.PI * k); x = lerp(-A, A, S(k));
      l = u * lerp(0.1, F ? 0.24 : 0.2, r); a = lerp(-50 * (0.4 + 0.6 * r), 14 * r, S(k)) - u * 26;
    }
    P[id + 'x'] = lerp(P[id + 'x'], HOME[id] + x, mv); P[id + 'l'] = lerp(P[id + 'l'], l, mv); P[id + 'a'] = lerp(P[id + 'a'], a, mv);
  }
  // 달릴 때 등이 활처럼 굽었다 펴짐: 뒷발이 앞으로 모일 때 굽고(위상 0 근처), 앞발을 뻗을 때 펴짐
  const c = Math.cos((phase + 0.02) * Math.PI * 2), c2 = Math.cos(phase * Math.PI * 4), g = r * mv;
  P.arch += g * (0.1 + 0.3 * c); P.len += g * (0.02 - 0.1 * c); P.pitch += g * -6 * Math.sin((phase + 0.06) * Math.PI * 2) + (1 - r) * mv * 1.2 * c2;
  P.hy += g * (0.012 + 0.045 * c2) + (1 - r) * mv * 0.012 * c2; P.neck += g * 6 * Math.sin((phase + 0.02) * Math.PI * 2); P.head += (1 - r) * mv * 1.6 * -c2;
  P.tail += g * 12 * c; P.sway += (1 - r) * mv * 14 * Math.sin(phase * Math.PI * 2);
}
