import { quadProj } from '../anim/Quad.js';
import { clamp, lerp } from '../anim/Ease.js';

// 검치호 그림. 도형 조합(등뼈를 따라가는 몸통·굵은 목·머리·긴 송곳니·세 마디 다리)으로 이루어짐.
// 단위 H = 어깨 높이. 앞 = +x, 위 = -y, s = 옆. 각도는 도(°)
const OUT = '#1a1a1a', RAD = Math.PI / 180, LW = 3.2;
export const STAND = {
  pitch: 0,      // 몸 기울기 (+ 앞이 들림)
  hy: 0,         // 몸 높이 (+ 낮아짐)
  arch: 0,       // 등 굽히기 (+ 웅크려 둥글게, - 쭉 펴서 젖힘)
  len: 1,        // 몸 길이 배율 (뛸 때 늘어남)
  neck: 24,      // 목이 뻗은 각도 (0 = 앞, 90 = 위)
  reach: 0,      // 목을 내밂 (H)
  head: -8,      // 머리 각도 (+ 들기)
  yaw: 0,        // 고개를 옆으로
  jaw: 0,        // 입 벌린 각도
  tail: 0,       // 꼬리 각도 (+ 들기)
  sway: 0,       // 꼬리를 옆으로
  ear: 0,        // 귀 눕힘 0~1
  claw: 0,       // 발톱 0~1
  FNx: 0.44, FNl: 0, FNa: 0, FFx: 0.54, FFl: 0, FFa: 0,   // 앞발(가까운·먼): 앞뒤 자리, 들림, 발끝 각도(+ 들림)
  HNx: -0.54, HNl: 0, HNa: 0, HFx: -0.42, HFl: 0, HFa: 0,
};
const HIP = [-0.5, -0.73], CHEST = [0.38, -0.745], PIV = [0, -0.62];

// ---- 도형 도구 ----
function smooth(ctx, q) {
  const n = q.length; ctx.beginPath();
  ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  ctx.closePath();
}
// 외곽선을 전부 먼저, 채우기를 나중에 → 겹친 부위가 한 덩어리로 보임
function merged(ctx, parts, lw = LW) {
  ctx.lineWidth = lw; ctx.strokeStyle = OUT;
  for (const p of parts) { smooth(ctx, p.t); ctx.stroke(); }
  for (const p of parts) { smooth(ctx, p.t); ctx.fillStyle = p.c; ctx.fill(); }
}
// 가운데 선 + 굵기 → 관 모양 (다리·송곳니·꼬리)
function tube(pts, w) {
  const n = pts.length, A = [], B = [];
  for (let i = 0; i < n; i++) {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
    A.push([pts[i][0] - dy / l * w[i], pts[i][1] + dx / l * w[i]]); B.push([pts[i][0] + dy / l * w[i], pts[i][1] - dx / l * w[i]]);
  }
  return [...A, ...B.reverse()];
}
const mid = (a, b, k = 0.5) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
const rot = (x, y, a) => { const c = Math.cos(-a * RAD), s = Math.sin(-a * RAD); return [x * c - y * s, x * s + y * c]; };
// 두 뼈 관절: a에서 b까지, 굽는 방향 bend(+1 = 앞으로 튀어나옴)
function knee(a, b, l1, l2, bend) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d0 = Math.hypot(dx, dy) || 0.001, d = clamp(d0, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005);
  const u = (l1 * l1 + d * d - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - u * u)) * bend, ux = dx / d0, uy = dy / d0;
  return { k: [a[0] + ux * u + uy * h, a[1] + uy * u - ux * h], e: [a[0] + ux * d, a[1] + uy * d] };
}

// ---- 자세 → 옆 평면 좌표 (H 단위) ----
export function rig(P) {
  const R = (x, y) => { const q = rot(x * P.len - PIV[0], y - PIV[1], P.pitch); return [q[0] + PIV[0], q[1] + PIV[1] + P.hy]; };
  const h = R(HIP[0], HIP[1]), c = R(CHEST[0], CHEST[1]), m = R(-0.04, -0.755 - P.arch * 0.42);
  // 등뼈: t = 0 엉덩이 ~ 1 가슴. n = 등 쪽 수직 방향
  const S = (t) => { const u = 1 - t, x = u * u * h[0] + 2 * u * t * m[0] + t * t * c[0], y = u * u * h[1] + 2 * u * t * m[1] + t * t * c[1]; const dx = 2 * u * (m[0] - h[0]) + 2 * t * (c[0] - m[0]), dy = 2 * u * (m[1] - h[1]) + 2 * t * (c[1] - m[1]), l = Math.hypot(dx, dy) || 1; return { p: [x, y], d: [dx / l, dy / l] }; };
  const off = (t, a, b) => { const q = S(t); return [q.p[0] + q.d[0] * a + q.d[1] * b, q.p[1] + q.d[1] * a - q.d[0] * b]; };   // 등뼈 위 t에서 앞으로 a, 등 쪽으로 b
  const nb = off(1, 0.03, 0.06), nd = P.neck + P.pitch * 0.6, L = 0.33 + P.reach, hb = [nb[0] + Math.cos(nd * RAD) * L, nb[1] - Math.sin(nd * RAD) * L];
  const ha = P.head + P.pitch * 0.6;
  const hd = (x, y) => { const q = rot(x, y, ha); return [hb[0] + q[0], hb[1] + q[1]]; };
  const jw = (x, y) => { const q = rot(x - 0.05, y - 0.05, -P.jaw); return hd(0.05 + q[0], 0.05 + q[1]); };
  return { S, off, nb, hb, hd, jw, ha };
}
// 송곳니 끝의 자리 (몸 기준 앞 x, 높이 h, H 단위)
export function fangAt(P) { const p = rig(P).hd(0.3, 0.26); return { x: p[0], h: -p[1] }; }

const LEG = {
  FN: { sd: 1, front: true }, FF: { sd: -1, front: true }, HN: { sd: 1, front: false }, HF: { sd: -1, front: false },
};
// 다리 관절들 (옆 평면, H 단위): 뿌리 → 관절 → (발목) → 발
function legJoints(P, R, id) {
  const L = LEG[id], fx = P[id + 'x'], fy = -P[id + 'l'], fa = P[id + 'a'];
  if (L.front) {
    const r = R.off(1, -0.02, -0.06), w = [fx - 0.02 + rot(-0.05, -0.1, fa)[0], fy + rot(-0.05, -0.1, fa)[1]], q = knee(r, w, 0.345, 0.315, -1);
    const dx = q.e[0] - w[0], dy = q.e[1] - w[1];
    return { r, k: q.k, w: q.e, f: [fx + dx, fy + dy], a: fa };
  }
  const r = R.off(0, 0.0, -0.02), k0 = rot(-0.1, -0.22, fa * 0.8), h = [fx + k0[0], fy + k0[1]], q = knee(r, h, 0.34, 0.32, 1);
  const dx = q.e[0] - h[0], dy = q.e[1] - h[1];
  return { r, k: q.k, w: q.e, f: [fx + dx, fy + dy], a: fa };
}

// 체형·무늬: bulk 앞몸 굵기, leg 다리 굵기, fang 송곳니 길이, ruff 목 갈기, mark 'spot' | 'stripe' | '' , tail 꼬리 길이
export const SHAPE = { bulk: 1.05, leg: 1, fang: 1, ruff: 0, mark: 'spot', tail: 1 };
const SPOTS = [[0.0, 48, 1], [0.14, 14, 0.9], [0.2, 66, 1.05], [0.34, 28, 1.1], [0.42, 74, 1], [0.53, 12, 0.9], [0.6, 48, 1.15], [0.7, 88, 0.85], [0.8, 20, 1], [0.92, 56, 0.9]];
const ARCS = [[0.2, 1.5], [2.3, 1.2], [4.1, 1.7]];   // 끊긴 고리의 세 토막 (시작, 길이 rad)
const STRIPES = [[0.0, 78], [0.16, 86], [0.32, 78], [0.48, 88], [0.64, 74], [0.82, 60]];

// P: 자세, v: 보는 방향(View), c: 색, L: 체형. opt: { white 흰 깜빡임, dead, mad }
export function drawSaber(ctx, P, v, H, c, L = SHAPE, opt = {}) {
  const n = v.n, R = rig(P), id2 = (x, y) => [x * H, y * H], { flat, body: B0, head: D0, ring, lat } = quadProj(v, H, id2, id2, R.nb, { headDepth: 0.5, headBack: 0.8, squash: 0.08, depth: 0.8 });
  const col = (k) => (opt.white ? '#fff' : c[k]), front = n > 0.28, back = n < -0.28;
  const yk = Math.sin(P.yaw * RAD) * 0.7;
  const B = (p, s = 0) => B0(p[0], p[1], s), D = (p, s = 0) => { const d = p[0] - R.nb[0]; return D0(p[0] - Math.abs(yk) * 0.2 * d, p[1], s + d * yk); };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const bk = L.bulk, O = R.off, far2 = clamp(lat * 2 - 1, 0, 1);   // far2: 정면·뒷모습에선 등의 짙은 띠가 양쪽으로 똑같이 내려옴

  // 몸통: 뒤는 가늘고 어깨·가슴은 두꺼움
  const TOP = [[0, 0.19], [0.28, 0.185], [0.55, 0.2 * bk], [0.82, 0.3 * bk], [1, 0.27 * bk]], BOT = [[1, -0.25 * bk], [0.8, -0.285 * bk], [0.55, -0.25], [0.28, -0.185], [0.05, -0.2]];
  const side = [O(0, -0.22, 0.05), ...TOP.map(([t, u]) => O(t, 0, u)), O(1, 0.17, 0.12), O(1, 0.2, -0.1), ...BOT.map(([t, u]) => O(t, 0, u)), O(0, -0.2, -0.12)].map((p) => B(p));
  const rg = (l) => ring(B0, l.map(([t, w, h, b = 0]) => { const p = O(t, 0, b); return [p[0], p[1], w, h]; }), 16);
  const torso = [{ t: side, c: col('body') }];
  if (lat > 0.12) torso.push({ t: rg([[0.02, 0.25, 0.2], [0.5, 0.21, 0.2]]), c: col('body') }, { t: rg([[0.45, 0.21, 0.21], [0.95, 0.29 * bk, 0.28 * bk]]), c: col('body') });

  const S0 = (id) => LEG[id].front;
  // ---- 다리 ----
  const LW2 = L.leg;
  const leg = (id, near) => {
    const S = LEG[id], j = legJoints(P, R, id), s = (S.front ? 0.17 * bk : 0.15) * lat * v.f * S.sd * H, dy = (S.sd > 0 ? 0.03 : -0.05) * H * (1 - lat), clr = near ? col('body') : col('far');
    const F = (p, k = 1) => { const q = flat(p[0] * H, p[1] * H, s * k); return [q[0], q[1] + dy]; };
    const r = F(j.r, 0.8), k = F(j.k), w = F(j.w), f = F(j.f), W = (q) => q.map((x) => x * H * LW2);
    let pts, ws;
    if (S.front) { pts = [mid(r, k, -0.25), r, mid(r, k, 0.55), k, mid(k, w, 0.55), w]; ws = W([0.11 * bk, 0.165 * bk, 0.145, 0.112, 0.094, 0.088]); }
    else { pts = [mid(r, k, -0.3), r, mid(r, k, 0.5), k, mid(k, w, 0.55), w, mid(w, f, 0.6)]; ws = W([0.12, 0.2, 0.185, 0.122, 0.078, 0.062, 0.066]); }
    // 발: 넓적한 고양이 발
    const e = Math.sign(v.c || 1), cs = Math.max(0.55, Math.abs(v.c)), pa = (x, y) => { const q = rot(x, y, j.a); return [f[0] + q[0] * H * e * cs * LW2 + (n > 0 ? 0 : 0), f[1] + q[1] * H * LW2]; };
    const paw = [pa(-0.1, -0.11), pa(0.03, -0.13), pa(0.13, -0.08), pa(0.155, -0.005), pa(0.1, 0.022), pa(-0.06, 0.022), pa(-0.12, -0.01)];
    return { parts: [{ t: tube(pts, ws), c: clr }, { t: paw, c: clr }], pa, w, f, k, r };
  };
  const drawLeg = (id, near) => {
    const g = leg(id, near); merged(ctx, g.parts);
    if (opt.white) return;
    if (L.mark === 'stripe' && near) {   // 다리 줄무늬
      ctx.strokeStyle = c.mark; ctx.lineWidth = 0.045 * H; ctx.beginPath();
      for (const q of [0.35, 0.7]) { const m = mid(g.k, g.w, q); ctx.moveTo(m[0] - 0.07 * H, m[1] - 0.01 * H); ctx.lineTo(m[0] + 0.045 * H, m[1] + 0.015 * H); }
      ctx.stroke();
    } else if (L.mark === 'spot' && near) {   // 허벅지·어깨는 고리 무늬, 아래는 가로 띠
      ctx.fillStyle = ctx.strokeStyle = c.mark;
      const m = mid(g.r, g.k, S0(id) ? 0.12 : 0.2), m2 = mid(g.r, g.k, 0.78); rosette(m, 0.6, 1); rosette(m2, 0.3, 0.72); drawRos();
      ctx.lineWidth = 0.036 * H; ctx.beginPath();
      for (const [q, w] of [[0.42, 0.075], [0.72, 0.065]]) { const n0 = mid(g.k, g.w, q), dx = g.w[0] - g.k[0], dy = g.w[1] - g.k[1], l = Math.hypot(dx, dy) || 1, u = w * H / l; ctx.moveTo(n0[0] - dy * u, n0[1] + dx * u); ctx.lineTo(n0[0] + dy * u * 0.15, n0[1] - dx * u * 0.15); }
      ctx.stroke();
    }
    // 발가락 선, 발톱
    if (P.claw > 0.05) {
      ctx.fillStyle = c.claw; ctx.strokeStyle = OUT; ctx.lineWidth = 1.3;
      for (const y of [-0.075, -0.035, 0.004]) { const a = g.pa(0.13, y - 0.02), b = g.pa(0.14, y + 0.022), t = g.pa(0.14 + 0.085 * P.claw, y + 0.035); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...t); ctx.lineTo(...b); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    } else {
      ctx.strokeStyle = near ? c.line : OUT; ctx.lineWidth = 1.5; ctx.beginPath();
      for (const x of [0.055, 0.105]) { ctx.moveTo(...g.pa(x, 0.012)); ctx.lineTo(...g.pa(x + 0.012, -0.035)); } ctx.stroke();
    }
  };

  // ---- 꼬리 (짧고 굵음) ----
  const tail = () => {
    const a0 = 226 - P.tail, l = 0.115 * L.tail, p = [O(0, -0.12, 0.09)]; let s = 0;
    for (let i = 0; i < 3; i++) { const a = (a0 - i * 24) * RAD; s += Math.sin(P.sway * RAD) * l; p.push([p[i][0] + Math.cos(a - P.pitch * RAD) * l, p[i][1] - Math.sin(a - P.pitch * RAD) * l]); }
    const q = p.map((x, i) => B(x, s * i / 3));
    merged(ctx, [{ t: tube(q, [0.082, 0.078, 0.07, 0.045].map((x) => x * H)), c: col('body') }]);
    if (!opt.white) { ctx.fillStyle = c.mark; smooth(ctx, tube([mid(q[2], q[3], 0.35), q[3]], [0.066 * H, 0.05 * H])); ctx.fill(); }
  };

  // ---- 몸통 무늬 ----
  // 표범식 고리 무늬: 끊긴 고리 + 안쪽은 바탕보다 조금 짙게
  const ros = [];   // 모아서 한 번에 그림 (하나씩 그리면 느림)
  const rosette = (p, a, z, k = 1) => { ros.push([p[0], p[1], 0.078 * z * H * k, 0.056 * z * H, a]); };
  const drawRos = () => {
    ctx.fillStyle = ctx.strokeStyle = c.mark;
    ctx.beginPath(); for (const [x, y, rx, ry, a] of ros) { ctx.moveTo(x + rx * Math.cos(a), y + rx * Math.sin(a)); ctx.ellipse(x, y, rx, ry, a, 0, 6.284); }
    ctx.globalAlpha *= 0.32; ctx.fill(); ctx.globalAlpha /= 0.32;
    ctx.lineWidth = 0.032 * H; ctx.lineCap = 'butt'; ctx.beginPath();
    for (const [x, y, rx, ry, a] of ros) for (const [u, w] of ARCS) { const e = rx * Math.cos(u), f = ry * Math.sin(u), C = Math.cos(a), S = Math.sin(a); ctx.moveTo(x + e * C - f * S, y + e * S + f * C); ctx.ellipse(x, y, rx, ry, a, u, u + w); }
    ctx.stroke(); ctx.lineCap = 'round'; ros.length = 0;
  };
  const clipTorso = () => {   // 겹친 도형 안쪽 전체
    ctx.beginPath();
    for (const { t } of torso) {
      let A = 0; const m = t.length; for (let i = 0; i < m; i++) { const a = t[i], b = t[(i + 1) % m]; A += a[0] * b[1] - b[0] * a[1]; }
      const q = A < 0 ? t.slice().reverse() : t;
      ctx.moveTo((q[m - 1][0] + q[0][0]) / 2, (q[m - 1][1] + q[0][1]) / 2);
      for (let i = 0; i < m; i++) { const a = q[i], b = q[(i + 1) % m]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      ctx.closePath();
    }
    ctx.clip();
  };
  const on = (t, deg, k = 1, sd = v.f) => {   // 몸통 겉면의 한 점: 등(0°)에서 옆구리(90°)로 돌아 내려온 자리
    const h = lerp(0.2, 0.29 * bk, t), w = lerp(0.24, 0.28 * bk, t); return B(O(t, 0, Math.cos(deg * RAD) * h * k), Math.sin(deg * RAD) * w * sd * lat);
  };
  const coat = () => {
    if (opt.white) return;
    ctx.save(); clipTorso();
    // 등: 짙은 띠
    smooth(ctx, [O(0, -0.4, 0.1), O(0, -0.1, 0.4), O(0.5, 0, 0.45), O(1, 0, 0.5), O(1, 0.3, 0.3), O(1, 0.05, 0.13), O(0.75, 0, 0.13), O(0.4, 0, 0.09), O(0.1, 0, 0.09), O(0, -0.2, 0.02)].map((p, i) => B(p, (i > 4 ? 0.12 : -0.13 * far2) * lat * v.f))); ctx.fillStyle = c.back; ctx.fill();
    if (!back) {   // 배
      smooth(ctx, [O(1, 0.3, -0.06), O(1, 0.08, -0.13), O(0.75, 0, -0.17), O(0.45, 0, -0.13), O(0.15, 0, -0.13), O(0, -0.1, -0.3), O(0.5, 0, -0.5), O(1, 0.2, -0.5)].map((p, i) => B(p, i > 0 && i < 5 ? 0.2 * lat * v.f : 0))); ctx.fillStyle = c.belly; ctx.fill();
    }
    ctx.fillStyle = c.mark; ctx.strokeStyle = c.mark;
    for (const sd of lat > 0.5 ? [v.f, -v.f] : [v.f]) {
      if (L.mark === 'spot') for (const [t, a, z] of SPOTS) {
        if (sd !== v.f && a > 40) continue;
        const p = on(t, a, 1, sd), q = on(t + 0.05, a, 1, sd), r = Math.atan2(q[1] - p[1], q[0] - p[0]);
rosette(p, r + 0.35 * v.f, z, Math.max(0.6, Math.abs(v.c)));
      } else if (L.mark === 'stripe') for (const [t, a] of STRIPES) {
        const e = sd === v.f ? a : 40, p = [on(t - 0.03, -6, 1.15, sd), on(t + 0.045, -6, 1.15, sd), on(t + 0.03, e * 0.6, 1, sd), on(t - 0.045, e, 1, sd), on(t - 0.03, e * 0.55, 1, sd)];
        ctx.beginPath(); ctx.moveTo(...p[0]); ctx.lineTo(...p[1]); ctx.quadraticCurveTo(...p[2], ...p[3]); ctx.quadraticCurveTo(...p[4], ...p[0]); ctx.fill();
      }
    }
    if (ros.length) drawRos();
    ctx.restore();
  };

  // ---- 머리 ----
  const hw = 0.17;   // 머리 반폭
  const neckOf = () => { const h = R.hd; return tube([B(R.off(0.93, 0, 0.0)), B(mid(R.off(1, 0, 0.02), R.hb, 0.35)), D(mid(R.nb, R.hb, 0.72)), D(h(0.03, -0.03))], [0.24 * bk, 0.24 * bk, 0.225, 0.19].map((x) => x * H)); };
  const neckT = neckOf(), ruffOn = !!L.ruff;
  const hb = n < -0.72;   // 살짝 뒤에서 볼 땐 얼굴 옆면이 보임
  const drawHead = () => {
    const h = R.hd;
    const skull = [[-0.2, 0.1], [-0.185, -0.12], [-0.08, -0.265], [0.07, -0.3], [0.19, -0.265], [0.25, -0.19], [0.33, -0.185], [0.4, -0.15], [0.405, -0.04], [0.385, 0.075], [0.27, 0.115], [0.12, 0.15], [0.0, 0.2], [-0.13, 0.25]].map(([x, y]) => D(h(x, y)));
    const hr = (l) => { const q = []; for (const [x, y, w, hh] of l) { const p = h(x, y); q.push([p[0], p[1], w, hh]); } return ring((x, y, s) => D([x, y], s), q, 14); };
    const headP = [{ t: skull, c: col('body') }]; if (lat > 0.12) headP.push({ t: hr([[0.0, -0.05, hw * 1.2, 0.19], [0.12, -0.09, hw * 1.05, 0.16]]), c: col('body') }, { t: hr([[0.1, -0.03, hw * 0.98, 0.13], [0.31, -0.035, 0.13, 0.105]]), c: col('body') });
    const ear = (sd) => {   // 어느 방향에서 봐도 납작해지지 않게 화면에서 폭을 지킴
      const e = P.ear, o = D(h(sd === v.f ? -0.065 : 0.0, -0.195), 0.145 * sd * lat), wx = v.f * Math.max(0.8, Math.abs(v.c)) * H, tl = R.ha * v.c * v.f;
      return [[-0.085, 0.03], [-0.1 - 0.05 * e, -0.075 + 0.06 * e], [-0.02 - 0.09 * e, -0.125 + 0.08 * e], [0.065 - 0.06 * e, -0.08 + 0.05 * e], [0.09, 0.015]].map(([x, y]) => { const q = rot(x, y, tl); return [o[0] + q[0] * wx, o[1] + q[1] * H]; });
    };
    const drawEar = (sd) => { const t = ear(sd); merged(ctx, [{ t, c: col(sd === v.f ? 'body' : 'far') }], LW * 0.85); if (!opt.white && !hb) { const m = t.reduce((a, b) => [a[0] + b[0] / 5, a[1] + b[1] / 5], [0, 0]); smooth(ctx, t.map((p) => mid(p, m, 0.42))); ctx.fillStyle = c.earIn; ctx.fill(); } };
    // 송곳니: 위턱에서 활처럼 휘어 내려옴
    const fang = (sd) => {
      const s = 0.085 * sd * lerp(0.45, 1, lat), z = L.fang, p = [[0.29, 0.0], [0.318, 0.12 * z + 0.02], [0.316, 0.22 * z + 0.02], [0.284, 0.33 * z + 0.02], [0.222, 0.425 * z + 0.02]].map(([x, y]) => D(h(x, y), s));
      return tube(p, [0.05, 0.048, 0.04, 0.026, 0.004].map((x) => x * H));
    };
    const drawFang = (sd) => { const t = fang(sd); merged(ctx, [{ t, c: opt.white ? '#fff' : sd === v.f ? c.tooth : c.toothD }], 2.4); };
    const jaw = () => {
      const j = R.jw, t = [[-0.06, 0.03], [0.1, 0.045], [0.24, 0.06], [0.33, 0.055], [0.365, 0.11], [0.335, 0.2], [0.19, 0.205], [0.02, 0.22], [-0.08, 0.14]].map(([x, y]) => D(j(x, y)));
      const J = [{ t, c: col('muzzle') }]; if (lat > 0.12) { const q = [[0.06, 0.11], [0.32, 0.11]].map(([x, y]) => j(x, y)); J.push({ t: ring((x, y, s) => D([x, y], s), [[q[0][0], q[0][1], 0.13, 0.05], [q[1][0], q[1][1], 0.075, 0.05]], 12), c: col('muzzle') }); }
      merged(ctx, J);
      if (P.jaw > 6) {   // 입 안과 아랫니
        const a = [h(0.03, 0.05), h(0.2, 0.05), h(0.37, 0.04), j(0.35, 0.065), j(0.2, 0.085), j(0.04, 0.08)].map((p) => D(p));
        smooth(ctx, a); ctx.fillStyle = col('mouth'); ctx.fill();
        if (!opt.white && P.jaw > 18) {
          smooth(ctx, [j(0.08, 0.075), j(0.18, 0.035), j(0.28, 0.05), j(0.3, 0.085), j(0.12, 0.1)].map((p) => D(p))); ctx.fillStyle = c.tongue; ctx.fill();
          ctx.fillStyle = c.tooth; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; const t0 = [j(0.3, 0.07), j(0.315, -0.005), j(0.345, 0.065)].map((p) => D(p, 0.05 * v.f * lat)); ctx.beginPath(); ctx.moveTo(...t0[0]); ctx.lineTo(...t0[1]); ctx.lineTo(...t0[2]); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
    };
    const ruff = () => {   // 목 갈기: 볼에서 가슴까지 뾰족뾰족
      if (!L.ruff) return; const q = [], N = 8, C = mid(R.nb, R.hb, 0.72);
      for (let i = 0; i <= N * 2; i++) { const a = (128 - i / (N * 2) * 250) * RAD, rr = i % 2 ? 0.375 : 0.29, p = [C[0] - 0.03 + Math.cos(a) * rr * 0.62, C[1] + 0.03 - Math.sin(a) * rr]; q.push(D(p, 0)); }
      ctx.beginPath(); q.forEach((p, i) => { if (!i) ctx.moveTo(...p); else { const o = q[i - 1], m = mid(o, p); ctx.quadraticCurveTo(m[0] + (p[1] - o[1]) * 0.12 * v.f, m[1] - (p[0] - o[0]) * 0.12 * v.f, ...p); } }); ctx.closePath(); ctx.lineWidth = LW; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = col('ruff'); ctx.fill();
    };
    if (hb) {
      if (P.jaw > 6) jaw(); drawFang(-v.f); drawFang(v.f); if (P.jaw <= 6) jaw();
      drawEar(-v.f); merged(ctx, headP); crown(h, D, headP); drawEar(v.f); ruff(); return;
    }
    ruff();
    drawEar(-v.f); jaw(); drawFang(-v.f); merged(ctx, headP); crown(h, D, headP); if (front) drawFang(-v.f); drawFang(v.f);
    // 주둥이
    if (!opt.white) {
      const m = [[0.17, -0.02], [0.26, -0.105], [0.48, -0.11], [0.5, 0.05], [0.4, 0.14], [0.24, 0.16], [0.1, 0.19], [0.1, 0.07]].map(([x, y]) => D(h(x, y), 0.05 * lat * v.f));
      ctx.save(); smooth(ctx, skull); if (lat > 0.12) for (const { t } of headP.slice(1)) { /* 앞모습은 겹친 도형 전체 */ smoothAdd(ctx, t); } ctx.clip(); smooth(ctx, m); ctx.fillStyle = c.muzzle; ctx.fill();
      if (lat > 0.45) { smooth(ctx, [[-0.12, 0.02], [-0.08, -0.07], [0, -0.1], [0.08, -0.07], [0.12, 0.02], [0.1, 0.14], [0, 0.18], [-0.1, 0.14]].map(([z, y]) => D(h(0.36, y), z * 1.25))); ctx.fill(); }
      ctx.restore();
      const np = [[0.335, -0.18], [0.415, -0.18], [0.425, -0.1], [0.365, -0.105]].map(([x, y]) => D(h(x, y), 0)); if (lat > 0.3) { const q = [D(h(0.39, -0.165), -0.06), D(h(0.39, -0.165), 0.06), D(h(0.41, -0.075), 0)]; np.push(...q); }
      smooth(ctx, np.length > 4 ? np.slice(4) : np); ctx.fillStyle = c.nose; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
    }
    if (!opt.white) { ctx.strokeStyle = c.line; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(...D(h(0.395, -0.09), 0)); ctx.lineTo(...D(h(0.39, -0.015), 0.01 * lat * v.f)); ctx.quadraticCurveTo(...D(h(0.29, 0.0), 0.1 * lat * v.f), ...D(h(0.14, 0.085), 0.15 * lat * v.f)); ctx.stroke();
      face(h, D, headP); }
    drawEar(v.f); eyes(h, D);
  };
  const smoothAdd = (cx, q) => { const m = q.length; let A = 0; for (let i = 0; i < m; i++) { const a = q[i], b = q[(i + 1) % m]; A += a[0] * b[1] - b[0] * a[1]; } if (A < 0) q = q.slice().reverse(); cx.moveTo((q[m - 1][0] + q[0][0]) / 2, (q[m - 1][1] + q[0][1]) / 2); for (let i = 0; i < m; i++) { const a = q[i], b = q[(i + 1) % m]; cx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } cx.closePath(); };
  const neckCoat = (h, D) => {
    if (opt.white) return;
    ctx.fillStyle = c.back; smooth(ctx, [B(R.off(0.8, 0, 0.5)), D(h(-0.2, -0.5)), D(h(0.1, -0.3)), D(h(-0.05, -0.12)), B(R.off(1, 0, 0.14)), B(R.off(0.75, 0, 0.13))]); ctx.fill();
    if (!back) { ctx.fillStyle = c.belly; smooth(ctx, [B(R.off(1, 0.1, -0.5)), D(h(0.3, 0.4)), D(h(0.1, 0.12)), D(h(-0.03, 0.1)), B(R.off(1, 0.12, -0.06)), B(R.off(0.9, 0, -0.2))]); ctx.fill(); }
  };
  const crown = (h, D, headP) => {   // 정수리의 짙은 털과 무늬
    if (opt.white) return;
    ctx.save(); ctx.beginPath(); for (const { t } of headP) smoothAdd(ctx, t); ctx.clip();
    smooth(ctx, [[-0.3, -0.05], [-0.1, -0.46], [0.24, -0.44], [0.36, -0.19], [0.24, -0.185], [0.08, -0.19], [-0.05, -0.1], [-0.14, 0.06]].map(([x, y]) => D(h(x, y), (y > -0.2 ? 0.06 : -0.08 * far2) * lat * v.f))); ctx.fillStyle = c.back; ctx.fill();
    ctx.restore();
  };
  const face = (h, D, headP) => {   // 고양잇과 얼굴 무늬: 눈물선, 볼 줄무늬, 이마 줄무늬, 수염 점
    ctx.save(); ctx.beginPath(); for (const { t } of headP) smoothAdd(ctx, t); ctx.clip();
    ctx.strokeStyle = c.mark; ctx.fillStyle = c.mark;
    const ln = (w, sd, ...q) => { const p = q.map(([x, y, z]) => D(h(x, y), z * sd * lat)); ctx.lineWidth = w * H; ctx.beginPath(); ctx.moveTo(...p[0]); ctx.quadraticCurveTo(...p[1], ...p[2]); ctx.stroke(); };
    for (const sd of front && lat > 0.55 ? [-v.f, v.f] : [v.f]) {
      ln(0.026, sd, [0.255, -0.1, 0.09], [0.255, -0.05, 0.1], [0.215, 0.0, 0.12]);
      ln(0.03, sd, [0.09, -0.08, 0.15], [0.02, -0.05, 0.17], [-0.03, 0.03, 0.18]);
      ln(0.03, sd, [0.09, -0.02, 0.15], [0.05, 0.02, 0.16], [0.02, 0.1, 0.16]);
      for (const [x, y] of [[0.3, -0.055], [0.34, -0.035], [0.27, -0.025]]) { const p = D(h(x, y), 0.09 * sd * lat); ctx.beginPath(); ctx.arc(p[0], p[1], 0.011 * H, 0, 7); ctx.fill(); }
    }
    for (const z of lat > 0.55 ? [-0.06, 0, 0.06] : [0.03]) ln(0.026, v.f, [0.17, -0.235, z], [0.1, -0.27, z], [0.02, -0.29, z * 1.3]);
    ctx.restore();
  };
  const eyes = (h, D) => {
    for (const sd of front && lat > 0.55 ? [-v.f, v.f] : [v.f]) {
      const p = D(h(0.16, -0.115), (sd === v.f ? 0.115 : 0.1) * sd * lat), q = D(h(0.26, -0.115), (sd === v.f ? 0.1 : 0.09) * sd * lat), fl = sd === v.f ? v.f : -v.f, tilt = sd === v.f ? Math.atan2(q[1] - p[1], (q[0] - p[0]) * v.f) * 0.7 : 0, z = H * 1.08;
      ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(fl, 1); ctx.rotate(tilt);
      if (opt.dead) { ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-0.045 * z, -0.005 * z); ctx.quadraticCurveTo(0, 0.03 * z, 0.045 * z, -0.005 * z); ctx.stroke(); ctx.restore(); continue; }
      ctx.save(); ctx.beginPath(); ctx.moveTo(-0.07 * z, -0.035 * z); ctx.lineTo(0.07 * z, 0.004 * z + (opt.mad ? 0.006 * z : 0)); ctx.lineTo(0.07 * z, 0.08 * z); ctx.lineTo(-0.07 * z, 0.08 * z); ctx.closePath(); ctx.clip();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.05 * z, 0.037 * z, 0.12, 0, 7); ctx.fillStyle = opt.white ? '#fff' : c.eye; ctx.fill(); ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0.012 * z, 0.004 * z, 0.014 * z, 0.028 * z, 0, 0, 7); ctx.fillStyle = OUT; ctx.fill(); ctx.restore();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-0.062 * z, -0.036 * z); ctx.lineTo(0.066 * z, 0.002 * z + (opt.mad ? 0.006 * z : 0)); ctx.stroke();
      ctx.restore();
    }
  };

  const trunk = () => {   // 몸통 + 목을 한 덩어리로
    merged(ctx, [...torso, { t: neckT, c: col('body') }]); coat();
    if (!opt.white) { ctx.save(); smooth(ctx, neckT); ctx.clip(); neckCoat(R.hd, D); ctx.restore(); }
  };
  const sideLegs = lat < 0.5;
  if (back) {
    if (hb) drawHead(); drawLeg('FF', !sideLegs); drawLeg('FN', !sideLegs); trunk(); drawLeg('HF', !sideLegs); drawLeg('HN', true); tail(); if (!hb) drawHead();
  } else {
    tail(); drawLeg('HF', false); if (front) { drawLeg('HN', true); } if (sideLegs) drawLeg('FF', false);
    trunk(); if (!front) drawLeg('HN', true); if (!sideLegs) drawLeg('FF', true); drawLeg('FN', true); drawHead();
  }
}
