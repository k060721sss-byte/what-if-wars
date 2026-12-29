import { K } from '../anim/View.js';
import { quadProj } from '../anim/Quad.js';
import { hull, even } from '../anim/Hull.js';
import { clamp, lerp } from '../anim/Ease.js';

// 매머드 그림. 도형 조합(몸·머리·코·상아·다리) + 털 자락(끝이 갈라진 치마 모양)으로 이루어짐.
// 단위 H = 어깨 혹까지의 높이. 앞 = +x, 위 = -y, s = 옆. 각도는 도(°)
const OUT = '#1a1a1a', RAD = Math.PI / 180;
export const STAND = {
  pitch: 0,       // 몸 기울기 (+ 앞이 들림)
  rear: 0,        // 뒷다리로 일어선 각도
  hy: 0,          // 몸 높이 (+ 낮아짐)
  head: 0,        // 고개 (+ 들기)
  yaw: 0,         // 고개를 옆으로 돌림 (+ 보는 사람 쪽)
  tr: 2, c1: 1, c2: 10,   // 코: 뿌리 각도(0 = 아래, 90 = 앞), 윗부분·아랫부분이 마디마다 휘는 각도
  ts: 0,          // 코를 옆으로 휘두름
  tl: 1,          // 코 길이 배율
  mouth: 0,       // 입 벌림 0~1
  ear: 0,         // 귀 펄럭임 0~1
  tuck: 0,        // 털 자락이 걷혀 다리가 드러남 (H 단위)
  lean: 0,        // 털 자락이 쏠리는 정도 (화면 가로)
};
// 옆모습 조절점
const NECK = [0.46, -0.86], HIP = [-0.56, -0.42], TRUNK = [1.0, -0.74], SEG = 9;
export const LEGS = {
  FN: { x: 0.36, near: true, front: true }, FF: { x: 0.5, near: false, front: true },
  HN: { x: -0.66, near: true, front: false }, HF: { x: -0.52, near: false, front: false },
};

// ---- 도형 도구 ----
function smooth(ctx, q) {
  const n = q.length; ctx.beginPath();
  ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  ctx.closePath();
}
// 외곽선을 전부 먼저, 채우기를 나중에 → 겹친 부위가 한 덩어리로 보임. part = { t: 조절점 } 또는 { path }
function merged(ctx, parts, lw) {
  ctx.lineWidth = lw; ctx.strokeStyle = OUT;
  for (const p of parts) { if (p.t) smooth(ctx, p.t); else p.path(ctx); ctx.stroke(); }
  for (const p of parts) { if (p.t) smooth(ctx, p.t); else p.path(ctx); ctx.fillStyle = p.c; ctx.fill(); }
}
// 털 자락: 타원 둘레(가운데 cx, 앞뒤 a, 옆 b)의 보이는 쪽 절반을 두르고 아랫단이 털 뭉치로 갈라짐
//  f(x, y, s) = 화면 점, top/bot(x) = 위·아래 높이 (top의 둘째 값 = 둘레 위치 0~1), tufts = 뭉치 수, len = 뭉치 길이
function fringe(f, v, { cx, a, b, top, bot, tufts, len, lean = 0, seed = 0, wrap = 0 }) {
  const e = Math.atan2(-b * v.n, a * v.c) - (v.c < 0 ? wrap : 0), arc = Math.PI + wrap, up = [], lo = [];   // wrap: 앞에서 볼 때 가까운 옆구리를 따라 뒤쪽으로 더 두름
  for (let i = 0; i <= tufts; i++) {
    const th = e + arc * i / tufts, x = cx + a * Math.cos(th), s = b * Math.sin(th);
    up.push(f(x, top(x, i / tufts), s)); lo.push(f(x, bot(x), s));
  }
  const L = len * f.H, [ox, oy] = f(cx, -0.95, 0);
  // edge면 윗변을 뺀 테두리 선만
  return (ctx, edge) => {
    ctx.beginPath();
    if (!edge) { ctx.moveTo(up[0][0], up[0][1]); for (let i = 1; i <= tufts; i++) ctx.lineTo(up[i][0], up[i][1]); ctx.lineTo(lo[tufts][0], lo[tufts][1]); }
    else { ctx.moveTo(up[tufts][0], up[tufts][1]); ctx.lineTo(lo[tufts][0], lo[tufts][1]); }
    for (let i = tufts; i > 0; i--) {
      const p = lo[i], q = lo[i - 1], h = L * (0.8 + 0.2 * Math.sin(i * 2.4 + seed)), w = Math.abs(p[0] - q[0]);
      let mx = (p[0] + q[0]) / 2 + lean * L - v.c * 0.3 * w, my = (p[1] + q[1]) / 2 + h;      // 끝이 뒤로 살짝 휘는 두툼한 털 뭉치
      const ey = q[1] - p[1], steep = wrap && Math.abs(ey) > w;
      if (steep) {   // 가파른 가장자리: 털 끝이 몸 뒤쪽 아래로 삐져나와 톱니가 살아 있게
        const l = Math.hypot(w, ey) || 1, sx = Math.sign((p[0] + q[0]) / 2 - ox) || 1;
        mx = (p[0] + q[0]) / 2 + sx * Math.abs(ey) / l * h * 0.95; my = Math.max(p[1], q[1]) + h * 0.2;
        const top = p[1] < q[1] ? p : q, low = top === p ? q : p, c1 = [lerp(top[0], mx, 0.75), lerp(top[1], my, 0.55)], c2 = [lerp(low[0], mx, 0.4), low[1] + (my - low[1]) * 0.3];
        if (top === p) { ctx.quadraticCurveTo(...c1, mx, my); ctx.quadraticCurveTo(...c2, ...q); } else { ctx.quadraticCurveTo(...c2, mx, my); ctx.quadraticCurveTo(...c1, ...q); }
        continue;
      }
      ctx.bezierCurveTo(p[0] + lean * 0.4 * L, p[1] + h * 0.5, lerp(p[0], mx, 0.7), my - h * 0.18, mx, my);
      ctx.bezierCurveTo(lerp(q[0], mx, 0.75), my - h * 0.22, q[0] + lean * 0.3 * L, q[1] + h * 0.42, q[0], q[1]);
    }
    if (edge) ctx.lineTo(up[0][0], up[0][1]); else ctx.closePath();
  };
}
// 겹쳐 놓은 도형들(parts) 안쪽에만 색을 덧칠하고 아랫단 선을 그음 (갈기·앞머리)
function overlay(ctx, parts, path, fill, lw) {
  ctx.save(); ctx.beginPath();
  for (const { t } of parts) {
    let A = 0; const n = t.length; for (let i = 0; i < n; i++) { const a = t[i], b = t[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
    const q = A < 0 ? t.slice().reverse() : t;   // 도는 방향을 맞춰야 겹친 곳이 비지 않음
    ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
    for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
    ctx.closePath();
  }
  ctx.clip(); path(ctx); ctx.fillStyle = fill; ctx.fill();
  path(ctx, true); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
}
// 가운데 선 + 굵기 → 끝이 둥근 관 (코·상아)
function tube(pts, w) {
  const n = pts.length, A = [], B = [];
  for (let i = 0; i < n; i++) {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, k = w(i / (n - 1));
    A.push([pts[i][0] - dy / l * k, pts[i][1] + dx / l * k]); B.push([pts[i][0] + dy / l * k, pts[i][1] - dx / l * k]);
  }
  return { A, t: [...A, ...B.reverse()] };
}

// ---- 자세 → 좌표 ----
// 몸통 점·머리 점을 옆 평면(px)으로 옮기는 함수들
export function rig(P, H) {
  const pc = Math.cos(-P.pitch * RAD), ps = Math.sin(-P.pitch * RAD), rc = Math.cos(-P.rear * RAD), rs = Math.sin(-P.rear * RAD), hc = Math.cos(-P.head * RAD), hs = Math.sin(-P.head * RAD);
  const tb = (x, y) => {
    let X = x, Y = y + 0.6; const a = X * pc - Y * ps, b = X * ps + Y * pc - 0.6;   // 배를 축으로 기울임
    X = a - HIP[0]; Y = b - HIP[1];                                                   // 엉덩이를 축으로 일어섬
    return [(HIP[0] + X * rc - Y * rs) * H, (HIP[1] + X * rs + Y * rc + P.hy) * H];
  };
  const th = (x, y) => { const X = x - NECK[0], Y = y - NECK[1]; return tb(NECK[0] + X * hc - Y * hs, NECK[1] + X * hs + Y * hc); };
  return { tb, th, tilt: P.pitch + P.rear + P.head };
}
// 코의 가운데 선 (옆 평면 px, 옆으로 벌어진 거리 s는 H 단위)
export function trunkLine(P, H, R = rig(P, H)) {
  let [x, y] = R.th(TRUNK[0], TRUNK[1]), a = P.tr + R.tilt * 0.55, s = 0; const L = 0.098 * H * P.tl, o = [[x, y, 0]];
  for (let i = 0; i < SEG; i++) {
    a += i < 4 ? P.c1 : P.c2; s += P.ts * 0.012 * (i + 1) / SEG * P.tl;
    x += Math.sin(a * RAD) * L; y += Math.cos(a * RAD) * L;
    if (y > -0.03 * H) y = -0.03 * H;   // 땅을 뚫지 않게
    o.push([x, y, s]);
  }
  return o;
}
// 코 뿌리에서 코끝까지를 잇는 선이 각도 ang(0 = 아래, 90 = 앞, 180 = 위), 길이 len(H 단위)이 되도록 tr·tl을 맞춤 (휘는 모양은 그대로)
const HELD = SEG - 1;   // 붙잡은 유닛을 감는 마디
export function aimTrunk(P, ang, len) {
  let x = 0, y = 0, a = 0;
  for (let i = 0; i < HELD; i++) { a += i < 4 ? P.c1 : P.c2; x += Math.sin(a * RAD); y += Math.cos(a * RAD); }
  P.tr = ang - Math.atan2(x, y) / RAD - (P.pitch + P.rear + P.head) * 0.55;
  P.tl = clamp(len / (Math.hypot(x, y) * 0.098), 0.55, 1.35);
}
// 화면에 그려지는 코 (고개 돌림 yaw 반영). 점 = [화면 x, 화면 y]
const HD = { headDepth: 0.42, headBack: 0.6, squash: 0.1, squashBack: 0.34 }, yawK = (P) => Math.sin(P.yaw * RAD) * 0.62;
const onScreen = (P, v, H, R) => { const f = quadProj(v, H, R.tb, (x, y) => [x, y], NECK, HD).head, yk = yawK(P); return ([x, y, s]) => { const d = x / H - NECK[0]; return f(x - Math.abs(yk) * 0.22 * d * H, y, s + d * yk); }; };
// 붙잡은 유닛이 매달릴 곳: 몸 기준 앞 x·옆 s (px)와 화면 세로 위치 py
export function trunkTip(P, v, H) {
  const R = rig(P, H), q = trunkLine(P, H, R)[HELD], d = q[0] / H - NECK[0], s = q[2] + d * yawK(P), [px, py] = onScreen(P, v, H, R)(q);
  // 화면 가로 위치가 맞도록 앞쪽 거리를 되돌려 구함
  return { x: (px + s * H * v.n) / (Math.abs(v.c) < 0.2 ? 0.2 * Math.sign(v.c || 1) : v.c), s: s * H, py };
}

// 몸통의 점 [앞뒤, 높이, 옆] → 화면 (박힌 화살 자리)
export const bodyXY = (P, v, H, [x, y, s]) => { const q = quadProj(v, H, rig(P, H).tb, (a, b) => [a, b], NECK, HD); return q.body(x, y, s * q.lat); };

// 체형: hump 어깨 혹, dome 정수리, skirt 털 길이(+ 길게), tusk·tuskW 상아 길이·굵기, leg 다리 굵기, beard 턱 털, bangs 앞머리
export const SHAPE = { hump: 1, dome: 1, skirt: 0, tusk: 1, tuskW: 1, leg: 1, beard: 1, bangs: 0 };
// ---- 그리기 ----
// P: 자세(STAND 꼴) + feet { FN: [x, 들림], … } (H 단위). c = 색, L = 체형. opt: { white 흰 깜빡임, dead, mad, held() 코에 감긴 유닛 그리기 }
export function drawMammoth(ctx, P, v, H, c, L, opt = {}) {
  const n = v.n, R = rig(P, H), { flat, body: B, head: D0, ring, lat } = quadProj(v, H, R.tb, R.th, NECK, HD);
  const col = (k) => (opt.white ? '#fff' : c[k]), lw = 3.6, front = n > 0.28, back = n < -0.28;
  // 고개 돌리기: 목에서 멀수록 옆으로 옮겨 감
  const yk = yawK(P), D = (x, y, s = 0) => D0(x - Math.abs(yk) * 0.22 * (x - NECK[0]), y, s + (x - NECK[0]) * yk);
  B.H = D.H = H;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  const farC = col(lat > 0.45 ? 'leg' : 'legFar');
  const low = (x, y) => (front && y < -0.6 ? clamp(-0.15 - x, 0, 0.7) * 0.2 * n : 0);   // 앞에서 볼 땐 엉덩이가 어깨보다 솟아 보이지 않게
  const torso = [
    { t: [[-0.8, -0.38], [-0.96, -0.5], [-1.01, -0.72], [-0.93, -0.91], [-0.72, -1.0], [-0.34, -1.03], [0.04, -1.08 - 0.09 * L.hump], [0.44, -1.13 - 0.05 * L.hump], [0.72, -0.72], [0.58, -0.36], [0, -0.32], [-0.58, -0.34]].map(([x, y]) => B(x, y + low(x, y))), c: col('fur') },
    { t: ring(B, [[0.26, -0.73, 0.42, 0.34], [-0.22, -0.69, 0.43, 0.32], [-0.72, -0.65, 0.4, 0.32], [-0.86, -0.68, 0.27, 0.27]].map(([x, y, a, b]) => [x, y + low(x, -0.9) * 0.8, a, b]), 20), c: col('fur') },
  ];
  const botY = (x) => lerp(-0.4, -0.36, clamp((x + 0.8) / 1.4, 0, 1)) + L.skirt - P.tuck;
  const skirt = (o) => fringe(B, v, { cx: -0.12, a: 0.77, b: 0.4, top: (x, u) => (u > 0.01 && u < 0.99 ? -0.66 : -0.5), bot: botY, tufts: 7, len: 0.15, lean: P.lean, ...o });
  const under = { path: skirt({ a: 0.71, b: 0.36, bot: (x) => botY(x) + 0.045, tufts: 6, len: 0.15, seed: 1.7 }), c: col('under') };
  const coat = { path: skirt({}), c: col('fur') };

  const leg = (id, color) => {
    const S = LEGS[id], sd = S.near ? 1 : -1, sN = 0.23 * lat * v.f * sd, F = P.feet[id];
    const [rx, ry] = R.tb(S.x, S.front && P.rear > 6 ? -0.46 : -0.5);
    let fx = F[0] * H, fy = -F[1] * H + (S.near ? 0.03 : -0.03) * H * (1 - lat);
    const up = S.front ? clamp(P.rear / 14, 0, 1) : 0;      // 일어서면 앞발은 몸을 따라 들리고 접힘
    if (up) { const [ux, uy] = R.tb(S.x + (S.near ? 0.3 : 0.38), S.near ? -0.2 : -0.34); fx = lerp(fx, ux, up); fy = lerp(fy, uy, up); }
    const r = flat(rx, ry, sN * H), f = flat(lerp(fx, S.x * H, 0.4 * lat), fy, sN * H);
    const kx = lerp(r[0], f[0], 0.55) + (S.front ? 0.05 : -0.03) * (Math.abs(F[1]) * 4 + up) * H * v.c, ky = lerp(r[1], f[1], 0.55);
    const w = [0.15, 0.125, 0.115, 0.145].map((q) => q * H * L.leg), t = v.f;
    const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };   // 다리 방향에 수직 (앞쪽 +)
    const n1 = dir(r, [kx, ky]), n2 = up ? dir([kx, ky], f) : [1, 0], Q = (x, y) => [f[0] + x * n2[0] - y * n2[1], f[1] + x * n2[1] + y * n2[0]];
    return { t: [[r[0] - n1[0] * w[0], r[1] - n1[1] * w[0]], [kx - (n1[0] + n2[0]) / 2 * w[1], ky - (n1[1] + n2[1]) / 2 * w[1]], Q(-w[2], -0.12 * H), Q(-w[3], -0.02 * H), Q(-w[3], 0.012 * H),
      Q(w[3] + 0.02 * H * t, 0.012 * H), Q(w[3] + 0.02 * H * t, -0.03 * H), Q(w[2], -0.12 * H), [kx + (n1[0] + n2[0]) / 2 * w[1], ky + (n1[1] + n2[1]) / 2 * w[1]], [r[0] + n1[0] * w[0], r[1] + n1[1] * w[0]]], c: color };
  };
  const legs = (ids, k) => merged(ctx, ids.map((i) => leg(i, k)), lw);
  const tail = () => {
    const bk = Math.max(0, -n), s = 0.1 * bk, w = Math.sin(P.wag || 0) * 0.05, a = B(-0.9, -0.82 + low(-0.85, -1), 0), m = B(-1.05 - 0.03 * bk, -0.66, s + w), e = B(-1.05, -0.48, s + w * 2);
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.075 * H; ctx.beginPath(); ctx.moveTo(...a); ctx.quadraticCurveTo(...m, ...e); ctx.stroke();
    ctx.strokeStyle = col('under'); ctx.lineWidth = 0.075 * H - 3.6; ctx.stroke();
    merged(ctx, [{ t: [[e[0] - 0.05 * H, e[1] - 0.03 * H], [e[0] + 0.05 * H, e[1] - 0.03 * H], [e[0] + 0.03 * H, e[1] + 0.12 * H], [e[0] - 0.05 * H, e[1] + 0.16 * H]], c: col('under') }], 2.6);
  };

  // 머리
  const dm = 0.1 * L.dome;
  const head = [
    { t: [[0.36, -1.02], [0.56, -1.18 - dm], [0.78, -1.3 - dm], [1.0, -1.18 - dm], [1.09, -0.96], [1.13, -0.72], [0.98, -0.56], [0.72, -0.52], [0.44, -0.62]].map(([x, y]) => D(x, y)), c: col('fur') },
    { t: ring(D, [[0.77, -1.02 - dm * 0.7, 0.29, lerp(0.26, 0.32, Math.min(1, lat * 2.5))], [0.92, -0.76, 0.25, 0.19]]), c: col('fur') },
  ];
  const line = trunkLine(P, H, R).map(onScreen(P, v, H, R));
  const tw = (k) => lerp(0.15, 0.052, Math.pow(k, 0.8)) * H;
  const trunk = { ...tube(line, tw), c: col('fur') };
  const beard = { path: fringe(D, v, { cx: 0.72, a: 0.24, b: 0.22, top: () => -0.7, bot: () => -0.55, tufts: 4, len: 0.15 * L.beard, lean: P.lean, seed: 3 }), c: col('fur') };
  const cap = fringe(D, v, { cx: 0.76, a: 0.36, b: 0.33, top: () => -1.7, bot: (x) => lerp(-0.98, -1.06, clamp((x - 0.45) / 0.6, 0, 1)) - dm * 0.7 + L.bangs, tufts: 5, len: 0.12, lean: P.lean * 0.6, seed: 0.6 });
  const ear = (sd) => {
    const k = P.ear, s0 = 0.27 * sd * lat, o = 0.12 * k * sd;
    return { t: [[0.6, -1.06, 0], [0.73, -1.0, 0], [0.7 - 0.06 * k, -0.86, o * 0.5], [0.6 - 0.14 * k, -0.66 + 0.02 * k, o], [0.52 - 0.16 * k, -0.68 - 0.02 * k, o], [0.45 - 0.12 * k, -0.92, o]].map(([x, y, q]) => D(x, y, s0 + q * lat)), c: col('ear') };
  };
  const tusk = (sd) => {
    const T = L.tusk, raw = [[0.92, -0.7, 0.16], [1.0, -0.5, 0.2], [1.16, -0.33, 0.27], [1.4, -0.27, 0.33], [1.62, -0.38, 0.33], [1.74, -0.6, 0.27], [1.72, -0.8, 0.19]];
    const pts = raw.map(([x, y, s]) => D(0.92 + (x - 0.92) * T, -0.7 + (y + 0.7) * T, sd * (s * lerp(0.36, 1, lat))));
    return { ...tube(pts, (k) => lerp(0.07, 0.016, k * k * 0.5 + k * 0.5) * H * L.tuskW), c: col('tusk') };
  };
  const drawTusk = (sd) => {
    const t = tusk(sd); merged(ctx, [t], 3.2);
    if (!opt.white) { ctx.strokeStyle = c.tuskD; ctx.lineWidth = 1.5; ctx.beginPath(); const A = t.A; ctx.moveTo(...lerp2(A[1], t.t[t.t.length - 2], 0.25)); for (let i = 2; i < 5; i++) ctx.lineTo(...lerp2(A[i], t.t[t.t.length - 1 - i], 0.25)); ctx.stroke(); }
  };
  const trunkRings = () => {   // 코의 주름
    ctx.strokeStyle = opt.white ? '#ddd' : c.line; ctx.lineWidth = 1.5; ctx.beginPath(); const m = trunk.t.length;
    for (let i = 2; i < SEG; i++) { const a = trunk.A[i], b = trunk.t[m - 1 - i], p = lerp2(b, a, 0.1), q = lerp2(b, a, 0.6); ctx.moveTo(...p); ctx.lineTo(...q); }
    ctx.stroke();
  };
  const mouth = () => {
    if (!(P.mouth > 0.05)) return;
    const o = 0.13 * P.mouth, p = [[0.8, -0.6], [1.02, -0.62], [1.03, -0.5 + o], [0.86, -0.46 + o], [0.74, -0.54]].map(([x, y]) => D(x, y));
    merged(ctx, [{ t: p, c: col('fur') }], lw);
    smooth(ctx, [[0.84, -0.62], [1.0, -0.63], [1.0, -0.53 + o], [0.87, -0.5 + o]].map(([x, y]) => D(x, y))); ctx.fillStyle = col('mouth'); ctx.fill();
  };
  // 상아 뿌리를 덮는 볼 털 (위쪽은 선 없이 얼굴과 이어짐)
  const cheek = (sd) => {
    const s0 = 0.21 * sd * lat, p = (x, y) => D(x, y, s0), a = p(0.8, -0.76), b = p(1.02, -0.76), l = P.lean * 0.08 * H;
    const path = () => { ctx.beginPath(); ctx.moveTo(...a); const q = p(0.82, -0.6), r = p(0.87, -0.68), t = p(0.92, -0.57), w = p(0.95, -0.66), z = p(1.0, -0.62);
      ctx.quadraticCurveTo(...p(0.79, -0.68), q[0] + l, q[1]); ctx.quadraticCurveTo(...p(0.86, -0.63), ...r); ctx.quadraticCurveTo(...p(0.88, -0.61), t[0] + l, t[1]); ctx.quadraticCurveTo(...p(0.95, -0.61), ...w); ctx.quadraticCurveTo(...p(0.97, -0.63), z[0] + l, z[1]); ctx.quadraticCurveTo(...p(1.02, -0.68), ...b); };
    path(); ctx.fillStyle = col('fur'); ctx.fill(); ctx.strokeStyle = opt.white ? '#ddd' : c.line; ctx.lineWidth = 1.6; ctx.stroke();
  };
  // 정수리 털 (돔 윗부분 + 앞머리)
  const crown = () => overlay(ctx, head, cap, col('cap'), lw * 0.7);
  // 어깨 갈기: 혹 뒤에서 앞가슴까지 비스듬히 덮는 긴 털
  const mane = () => overlay(ctx, torso, fringe(B, v, { cx: 0.24, a: 0.52, b: 0.5, top: () => -1.6, bot: (x) => lerp(-1.02, -0.72, clamp((x + 0.28) / 0.8, 0, 1)) + L.skirt * 0.6, tufts: 6, len: 0.15, lean: P.lean, seed: 2.2, wrap: 1.15 * clamp(n * 1.3, 0, 1) }), col('mane'), lw * 0.7);
  const drawHead = () => {
    const both = lat > 0.35;
    if (back) {
      drawTusk(-v.f); drawTusk(v.f); merged(ctx, [trunk], lw); trunkRings(); mouth();
      merged(ctx, [beard, ...head], lw); crown(); merged(ctx, [ear(v.f)], lw * 0.8);
      return;
    }
    if (both) merged(ctx, [ear(-v.f)], lw * 0.8);
    drawTusk(-v.f); mouth();
    merged(ctx, [beard, ...head, trunk], lw); trunkRings();
    drawTusk(v.f); if (front) drawTusk(-v.f); cheek(v.f); if (front) cheek(-v.f);
    crown(); merged(ctx, [ear(v.f)], lw * 0.8); face();
  };
  const face = () => {
    const tilt = -R.tilt * RAD * v.c, sz = H * 0.92;
    for (const sd of front && lat > 0.55 ? [-v.f, v.f] : [v.f]) {
      const [ex, ey] = D(0.94, -0.9, (sd === v.f ? 0.19 : 0.13) * sd * lat), fl = sd === v.f ? v.f : -v.f;
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(tilt); ctx.scale(fl, 1);
      if (opt.dead) { ctx.strokeStyle = OUT; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-0.05 * sz, 0); ctx.quadraticCurveTo(0, 0.035 * sz, 0.05 * sz, 0); ctx.stroke(); ctx.restore(); continue; }
      const m = opt.mad ? 0.012 * sz : 0;
      ctx.save(); ctx.beginPath(); ctx.moveTo(-0.07 * sz, -0.045 * sz); ctx.lineTo(0.07 * sz, -0.008 * sz + m); ctx.lineTo(0.08 * sz, 0.07 * sz); ctx.lineTo(-0.08 * sz, 0.07 * sz); ctx.closePath(); ctx.clip();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.05 * sz, 0.04 * sz, 0, 0, Math.PI * 2); ctx.fillStyle = opt.white ? '#fff' : '#f1ede4'; ctx.fill();
      ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(0.016 * sz, 0.006 * sz, 0.022 * sz, 0.028 * sz, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.05 * sz, 0.04 * sz, 0, 0, Math.PI * 2); ctx.lineWidth = 1.4; ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-0.07 * sz, -0.047 * sz - m); ctx.lineTo(0.07 * sz, -0.01 * sz + m); ctx.stroke();
      ctx.restore();
    }
  };
  // 일어섰을 때 앞다리: 몸 앞으로 나옴. 뿌리는 털 자락 밑
  const paw = () => { if (P.rear > 6) legs(['FN'], col('leg')); };
  // 옆구리 털결 몇 가닥
  const locks = () => {
    if (opt.white) return;
    ctx.strokeStyle = c.line; ctx.lineWidth = 1.7; ctx.beginPath();
    for (const [x, y, l] of [[-0.66, -0.64, 0.13], [-0.4, -0.72, 0.13], [-0.3, -0.5, 0.12]]) {
      if (front && x < -0.5) continue;      // 앞에서 보면 엉덩이 쪽은 몸 뒤로 돌아감
      const s = 0.38 * lat * v.f, a = B(x, y, s), b = B(x - 0.05, y + l, s), m = B(x + 0.015, y + l * 0.6, s);
      ctx.moveTo(...a); ctx.quadraticCurveTo(...m, ...b);
    }
    ctx.stroke();
  };

  if (back) {
    drawHead(); legs(['FF', 'FN'], farC); merged(ctx, [under], lw); legs(['HF', 'HN'], col('leg'));
    merged(ctx, [...torso, coat], lw); locks(); mane(); tail();
  } else {
    tail(); legs(['FF', 'HF'], farC); if (front) legs(['HN'], col('leg')); merged(ctx, [under], lw); legs(front || P.rear > 6 ? (front ? ['FN'] : ['HN']) : ['HN', 'FN'], col('leg'));
    paw(); merged(ctx, [...torso, coat], lw); locks(); mane(); drawHead();
  }
  if (opt.held) {   // 붙잡은 유닛, 그 위로 코끝이 한 바퀴 감김
    opt.held();
    const q = line[HELD], u = line[HELD - 1], dx = q[0] - u[0], dy = q[1] - u[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, r = 0.1 * H, f = v.f;
    const loop = [[-1.1, 0], [-0.5, 0.5], [0.35, 0.62], [1, 0.1], [0.75, -0.55]].map(([a, b]) => [q[0] + (ux * a - uy * b * f) * r, q[1] + (uy * a + ux * b * f) * r]);
    merged(ctx, [{ ...tube(loop, (k) => lerp(0.062, 0.042, k) * H), c: col('fur') }], 3);
  }
}
const lerp2 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
