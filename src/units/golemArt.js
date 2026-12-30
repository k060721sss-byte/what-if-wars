import { newPath } from '../gfx/paths.js';
import { OUT, EYE } from './parts.js';
import { K } from '../anim/View.js';
import { hull } from '../anim/Hull.js';

// 골렘 그림: 몸 전체가 각진 돌덩이 조각들. 조각마다 진짜 입체(볼록 다면체)로 만들어 두고
//  보는 방향(View)으로 돌려 화면에 눌러 그림 → 어느 방향을 봐도 돌의 면과 명암이 맞음
//  몸 기준 좌표: x = 앞, y = 위(-)·아래(+), s = 오른쪽 옆. 길이 단위는 모두 H(키)
const TAU = Math.PI * 2;
export const KS = 0.3;                                       // 옆으로 벌어진 거리는 덜 눌러 내림 (옆모습에서 먼 어깨가 머리 위로 솟지 않게)
const LX = -0.42, LY = -0.78, LD = 0.46;             // 빛이 오는 쪽 (화면 기준: 왼쪽 위 앞)

// --- 돌덩이 모양 만들기 (불러올 때 한 번) ---
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// 점들의 볼록 껍질: 면마다 바깥 방향 n과 둘레 점 번호 i
function solid(P) {
  const F = [], seen = new Set(), N = P.length;
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) for (let c = b + 1; c < N; c++) {
    let n = cross(sub(P[b], P[a]), sub(P[c], P[a])); const l = Math.hypot(...n); if (l < 1e-6) continue;
    n = n.map((v) => v / l);
    let up = 0, dn = 0; const on = [];
    for (let i = 0; i < N; i++) { const d = dot(n, sub(P[i], P[a])); if (d > 1e-4) up++; else if (d < -1e-4) dn++; else on.push(i); }
    if (up && dn) continue;
    if (up) n = n.map((v) => -v);
    const key = on.join(); if (seen.has(key)) continue; seen.add(key);
    const m = [0, 1, 2].map((k) => on.reduce((s, i) => s + P[i][k], 0) / on.length), u0 = sub(P[on[0]], m), w = cross(n, u0);
    on.sort((i, j) => Math.atan2(dot(sub(P[i], m), w), dot(sub(P[i], m), u0)) - Math.atan2(dot(sub(P[j], m), w), dot(sub(P[j], m), u0)));
    F.push({ n, i: on });
  }
  return { P, F };
}
const noise = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
// 울퉁불퉁한 바위: 위·가운데·아래 고리 [높이, 반지름, 점 수]. box = 네모에 가까운 정도
function boulder(seed, rings, box = 0.35, jit = 0.09) {
  const P = [];
  rings.forEach(([y, r, m], k) => {
    for (let i = 0; i < m; i++) {
      const a = ((i + (k % 2) * 0.5 + noise(seed + i, k) * 0.12) / m) * TAU, c = Math.cos(a), s = Math.sin(a);
      const q = r * (1 - box + box / Math.max(Math.abs(c), Math.abs(s))) * (1 + noise(seed * 3 + i, k + 5) * jit);
      P.push([c * q, y + noise(seed + i * 2, k + 9) * jit * 0.5, s * q]);
    }
  });
  return solid(P);
}
const ROUND = [[-0.5, 0.26, 5], [-0.2, 0.47, 7], [0.2, 0.48, 7], [0.5, 0.27, 5]];
const FULL = {
  // 몸통은 바위 넷: 작은 배 / 큼직한 좌우 가슴 / 이끼 낀 등
  belly: boulder(3, [[-0.5, 0.2, 5], [-0.32, 0.39, 8], [0.02, 0.5, 9], [0.34, 0.38, 8], [0.5, 0.2, 5]], 0, 0.05),
  chest: boulder(17, [[-0.5, 0.24, 5], [-0.12, 0.49, 7], [0.24, 0.45, 7], [0.5, 0.24, 5]], 0.08, 0.07),
  hump: boulder(29, [[-0.5, 0.2, 5], [-0.24, 0.42, 7], [0.12, 0.5, 8], [0.5, 0.3, 6]], 0.05, 0.07),
  ball: boulder(11, ROUND, 0.2, 0.06), limb: boulder(23, ROUND, 0.35, 0.05), fore: boulder(31, [[-0.5, 0.25, 5], [0.05, 0.47, 7], [0.5, 0.36, 6]], 0.25, 0.05),
  head: boulder(41, [[-0.5, 0.3, 6], [-0.05, 0.5, 7], [0.5, 0.34, 6]], 0.35, 0.05), foot: boulder(53, [[-0.5, 0.28, 5], [0.05, 0.48, 7], [0.5, 0.46, 7]], 0.35, 0.05),
  slab: boulder(61, [[-0.5, 0.36, 6], [0.05, 0.5, 7], [0.5, 0.4, 6]], 0.45, 0.05),
};
// 작은 골렘용: 면이 적은 돌 (작게 보여서 티가 안 나고 그리기가 가벼움)
const LOW = [[-0.5, 0.3, 4], [0, 0.5, 6], [0.5, 0.32, 4]];
const S1 = {
  belly: boulder(3, [[-0.5, 0.26, 5], [0, 0.5, 7], [0.5, 0.26, 5]], 0, 0.05), chest: boulder(17, LOW, 0.1, 0.06), hump: boulder(29, LOW, 0.1, 0.06), ball: boulder(11, LOW, 0.3, 0.05), limb: boulder(23, LOW, 0.35, 0.05), fore: boulder(31, LOW, 0.3, 0.05),
  head: boulder(41, [[-0.5, 0.3, 5], [-0.05, 0.5, 6], [0.5, 0.34, 5]], 0.35, 0.05), foot: boulder(53, [[-0.5, 0.3, 4], [0.05, 0.48, 6], [0.5, 0.46, 6]], 0.35, 0.05), slab: boulder(61, [[-0.5, 0.36, 5], [0.05, 0.5, 6], [0.5, 0.4, 5]], 0.45, 0.05),
};

// --- 자세 (모두 ×H) ---
//  hx·hy 엉덩이 앞뒤·아래, lean 윗몸 숙임(rad), tw 윗몸 비틀기, roll 옆으로 기우뚱, nod 고개, N*·F* 가까운·먼 손(앞 x, 높이 y, 옆 s), hk 1이면 손도 윗몸과 같이 돎, rock 든 바위 크기
export const IDLE = { hx: 0, hy: 0, lean: 0.08, tw: 0, roll: 0, nod: 0, Nx: 0.31, Ny: -0.3, Ns: 0.62, Fx: 0.31, Fy: -0.3, Fs: -0.62, hk: 0, rock: 0 };
export const SHOULDER = { y: -0.68, s: 0.47 };
const HIP = 0.3;
const FEET = { Nx: 0.03, Nl: 0, Ns: 0.23, Fx: 0, Fl: 0, Fs: -0.23 };   // 발 [앞, 들기, 옆]
const add = (o, v) => [o[0] + v[0], o[1] + v[1], o[2] + v[2]];

// 자세 → 돌 조각 목록. feet = 발 위치, big 머리·주먹 크기 배율 (작은 골렘은 머리가 큼), back = 뒤돌아선 정도(머리를 몸 뒤로 낮춤)
export function golemParts(P, feet = FEET, big = {}, back = 0) {
  const out = [], links = [], S = big.low ? S1 : FULL, kh = big.head || 1, kf = big.fist || 1;
  const cl = Math.cos(P.lean), sl = Math.sin(P.lean), ct = Math.cos(P.tw), st = Math.sin(P.tw), cr = Math.cos(P.roll), sr = Math.sin(P.roll), hipY = -HIP + P.hy;
  // 윗몸 좌표 → 몸 좌표: 비틀기 → 숙이기 → 옆으로 기우뚱 (엉덩이가 축)
  const R = (x, y, s) => { const x1 = x * ct - s * st, s1 = x * st + s * ct, x2 = x1 * cl - y * sl, y2 = x1 * sl + y * cl; return [x2, y2 * cr + s1 * sr, s1 * cr - y2 * sr]; };
  const T = (x, y, s) => add([P.hx, hipY, 0], R(x, y + HIP, s));
  const part = (id, sh, c, ax, ay, as, bias = 0, o) => out.push({ id, sh, c, ax, ay, as, bias, ...o });
  // 뼈를 따라 놓이는 돌 (a → b). w = 굵기, k0~k1 = 뼈에서 차지하는 구간
  const bone = (id, sh, a, b, w, k0, k1, bias) => {
    const d = sub(b, a), l = Math.hypot(d[0], d[1], d[2]) || 0.001, u = [d[0] / l, d[1] / l, d[2] / l];
    let sx = [-u[0] * u[2], -u[1] * u[2], 1 - u[2] * u[2]]; const m = Math.hypot(sx[0], sx[1], sx[2]) || 1; sx = [sx[0] / m, sx[1] / m, sx[2] / m];
    const fx = cross(u, sx), len = l * (k1 - k0), mid = (k0 + k1) / 2;
    part(id, sh, [a[0] + d[0] * mid, a[1] + d[1] * mid, a[2] + d[2] * mid], fx.map((v) => v * w), u.map((v) => v * len), sx.map((v) => v * w), bias);
  };
  for (const [k, sd] of [['N', 1], ['F', -1]]) {
    const fx = feet[k + 'x'], fl = feet[k + 'l'], fs = feet[k + 's'], hip = [P.hx * 0.7, hipY + 0.02, sd * 0.21], an = [fx, -0.09 - fl, fs];
    links.push([hip, an]);
    bone('leg' + k, S.limb, hip, an, 0.34, -0.35, 1.1, -0.02);
    part('foot' + k, S.foot, [fx + 0.035, -0.07 - fl, fs], [0.37, 0, 0], [0, 0.155, 0], [0, 0, 0.32], 0.02);
  }
  // 몸통: 가슴이 가장 크고 앞서며, 배는 작게 안쪽으로 들어감
  part('body', S.belly, T(-0.07, -0.38, 0), R(0.56, 0, 0), R(0, 0.42, 0), R(0, 0, 0.68), -0.04);
  part('hump', S.hump, T(-0.13, -0.68, 0), R(0.6, 0.05, 0), R(-0.04, 0.5, 0), R(0, 0, 0.8), 0);
  for (const sd of [1, -1]) part('chest' + sd, S.chest, T(0.09, -0.63, sd * 0.21), R(0.58, 0.07, 0), R(-0.07, 0.48, sd * 0.05), R(0, sd * -0.05, 0.48), 0.05);
  const hs = 0.31 * kh, hd = T(0.31, -0.77 - 0.05 * (kh - 1) + 0.15 * back, 0), cn = Math.cos(P.nod), sn = Math.sin(P.nod), hr = (x, y, s) => R(x * cn - y * sn, x * sn + y * cn, s);
  part('head', S.head, hd, hr(hs, 0, 0), hr(0, hs * 0.92, 0), hr(0, 0, hs * 1.08), 0.18, { k: kh });
  part('brow', S.slab, add(hd, hr(hs * 0.04, -hs * 0.38, 0)), hr(hs * 1.04, 0, 0), hr(0, hs * 0.36, 0), hr(0, 0, hs * 1.2), 0.22);
  const hands = [], ch = P.hk ? ct : 1, shd = P.hk ? st : 0;
  for (const [k, sd] of [['N', 1], ['F', -1]]) {
    const hx = P[k + 'x'], hs1 = P[k + 's'], h = [hx * ch - hs1 * shd, P[k + 'y'], hx * shd + hs1 * ch];
    const A = arm3(T(0.02, SHOULDER.y, sd * SHOULDER.s), h, 0.25, 0.28, sd * 0.7);
    hands.push(A.h); links.push([A.s, A.e, A.h]);
    bone('up' + k, S.limb, A.s, A.e, 0.25, 0.25, 1.05, 0);
    bone('fore' + k, S.fore, A.e, A.h, 0.32 * kf, -0.05, 0.92, 0.02);
    bone('fist' + k, S.ball, A.e, A.h, 0.31 * kf, 0.72, 1.72, 0.05);
    part('sh' + k, S.ball, add(A.s, R(0, -0.02, 0)), R(0.36, 0, 0), R(0, 0.33, 0), R(0, 0, 0.36), 0.06);
  }
  if (P.rock > 0) {
    const m = [0, 1, 2].map((i) => (hands[0][i] + hands[1][i]) / 2), r = P.rock;
    part('rock', S.ball, [m[0], m[1] - r * 0.36, m[2]], [r, 0, 0], [0, r * 0.92, 0], [0, 0, r], 0);
  }
  return { parts: out, links };
}
// 3차원 팔 관절: 팔꿈치는 뒤·바깥으로
function arm3(s, h, l1, l2, out) {
  const d3 = sub(h, s), d0 = Math.hypot(...d3) || 0.001, d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.004, d0)), u = d3.map((v) => v / d0);
  const a = (l1 * l1 + d * d - l2 * l2) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let p = [-0.8, 0.25, out]; const k = dot(p, u); p = p.map((v, i) => v - u[i] * k); const q = Math.hypot(...p) || 1;
  return { s, e: s.map((v, i) => v + u[i] * a + (p[i] / q) * hh), h: s.map((v, i) => v + u[i] * d) };
}

// --- 그리기 ---
const X = [], Y = [], HP = Array.from({ length: 40 }, () => [0, 0]), LIT = [], DARK = [], MOSS = [];
const poly = (g, I) => { for (let k = 0; k < I.length; k++) { const i = I[k]; if (k) g.lineTo(X[i], Y[i]); else g.moveTo(X[i], Y[i]); } g.closePath(); };
const fill = (g, list, color) => { if (!list.length) return; g.fillStyle = color; g.beginPath(); for (const I of list) poly(g, I); g.fill(); };
// 돌 하나. keep이면 윤곽을 p.path에 남김 (얼굴·금을 돌 안에만 그리려고)
function drawRock(g, v, H, p, col, ow, L, keep) {
  const c = v.c, n = v.n, { P, F } = p.sh, { ax, ay, as } = p, N = P.length, hp = [];
  for (let i = 0; i < N; i++) {
    const q = P[i], x = p.c[0] + q[0] * ax[0] + q[1] * ay[0] + q[2] * as[0], y = p.c[1] + q[0] * ax[1] + q[1] * ay[1] + q[2] * as[1], s = p.c[2] + q[0] * ax[2] + q[1] * ay[2] + q[2] * as[2];
    X[i] = (x * c - s * n) * H; Y[i] = (y + x * n * K + s * c * KS) * H; const h = HP[i]; h[0] = X[i]; h[1] = Y[i]; hp.push(h);
  }
  const h = hull(hp), o = keep ? (p.path = newPath()) : g;
  if (!keep) g.beginPath();
  for (let i = 0; i < h.length; i++) if (i) o.lineTo(h[i][0], h[i][1]); else o.moveTo(h[i][0], h[i][1]);
  o.closePath(); g.lineWidth = ow; g.strokeStyle = OUT; g.fillStyle = col[1];
  if (keep) { g.stroke(o); g.fill(o); } else { g.stroke(); g.fill(); }
  // 면마다 밝기를 세 단계로 나눠 같은 단계끼리 한 번에 칠함
  const vy = K * n * n + KS * c * c, la = dot(ax, ax) || 1, lb = dot(ay, ay) || 1, lc = dot(as, as) || 1;
  LIT.length = DARK.length = MOSS.length = 0;
  for (let j = 0; j < F.length; j++) {
    const f = F[j], a = f.n[0] / la, b = f.n[1] / lb, d = f.n[2] / lc;
    const qx = a * ax[0] + b * ay[0] + d * as[0], qy = a * ax[1] + b * ay[1] + d * as[1], qs = a * ax[2] + b * ay[2] + d * as[2], l = Math.sqrt(qx * qx + qy * qy + qs * qs) || 1;
    const nx = (qx * c - qs * n) / l, ny = qy / l, nd = (qx * n + qs * c) / l;
    if (nd - ny * vy <= 0.01) continue;
    const lum = nx * LX + ny * LY + nd * LD;
    if (p.moss && ny < -0.62) MOSS.push(f.i); else if (lum > 0.62) LIT.push(f.i); else if (lum < 0.12) DARK.push(f.i);
  }
  fill(g, DARK, col[2]); fill(g, LIT, col[0]); fill(g, MOSS, L.moss);
}
// 돌 겉면의 무늬: 돌 기준 점들 [앞, 위아래, 옆] → 화면 선
function at(v, H, p, a, b, s) {
  const x = p.c[0] + a * p.ax[0] + b * p.ay[0] + s * p.as[0], y = p.c[1] + a * p.ax[1] + b * p.ay[1] + s * p.as[1], z = p.c[2] + a * p.ax[2] + b * p.ay[2] + s * p.as[2];
  return [(x * v.c - z * v.n) * H, (y + x * v.n * K + z * v.c * KS) * H];
}
function facing(v, p, a, b, s) { const x = a * p.ax[0] + s * p.as[0], z = a * p.ax[2] + s * p.as[2], l = Math.hypot(x, z) || 1; return (x * v.n + z * v.c) / l; }

// P 자세, v 보는 방향, H 키, L 색(defs의 colors), o: { ow 외곽선, feet, big, crack 금 0~2, build 조립 0~1, seed }
export function drawGolem(g, P, v, H, L, o = {}) {
  const back = Math.max(0, -(v.n * Math.cos(P.tw) + v.c * Math.sin(P.tw)));
  const R = golemParts(P, o.feet, o.big, back);
  if (o.build < 1) assemble(R, o.build, o.seed || 0);
  drawParts(g, R.parts, R.links, v, H, L, o);
}
export function drawParts(g, parts, links, v, H, L, o = {}) {
  const ow = o.ow || 3.6;
  const X2 = (q) => (q[0] * v.c - q[2] * v.n) * H, Y2 = (q) => (q[1] + q[0] * v.n * K + q[2] * v.c * KS) * H, D = (q) => q[0] * v.n + q[2] * v.c;
  g.lineCap = 'round'; g.lineJoin = 'round';
  const items = parts.map((p) => ({ d: D(p.c) + p.bias, p }));
  for (const l of links) items.push({ d: Math.min(...l.map(D)) - 0.14, l });
  items.sort((a, b) => a.d - b.d);
  for (const { p, l } of items) {
    if (l) {      // 돌과 돌 사이를 잇는 속
      g.beginPath(); l.forEach((q, i) => (i ? g.lineTo(X2(q), Y2(q)) : g.moveTo(X2(q), Y2(q))));
      g.strokeStyle = OUT; g.lineWidth = 0.15 * H + ow; g.stroke(); g.strokeStyle = L.core; g.lineWidth = 0.15 * H; g.stroke();
      continue;
    }
    const far = D(p.c) < -0.16 && Math.abs(v.n) < 0.75;
    p.moss = MOSSY[p.id];
    drawRock(g, v, H, p, far ? L.far : L.stone, ow, L, p.id === 'head' || (o.crack > 0 && CRACKED[p.id]));
    if (o.crack > 0 && CRACKED[p.id]) cracks(g, v, H, p, L, o.crack);
    if (p.id === 'head') face(g, v, H, p, L, o);
  }
}

// --- 조립·무너짐 ---
const rot = (a, t, i, j) => { const c = Math.cos(t), s = Math.sin(t), x = a[i], y = a[j]; a[i] = x * c - y * s; a[j] = x * s + y * c; };
export function tumble(p, t, i = 0, j = 1) { for (const k of ['ax', 'ay', 'as']) rot(p[k], t, i, j); }
// 바닥에 놓였을 때 돌 가운데의 높이
export const restY = (p) => 0.46 * Math.hypot(p.ax[1], p.ay[1], p.as[1]);
// k 0 → 1: 둘레에 흩어진 돌이 굴러와 아래쪽부터 차곡차곡 쌓임
function assemble(R, k, seed) {
  R.parts.forEach((p, i) => {
    const low = Math.min(1, -p.c[1] / 0.95), q = Math.max(0, Math.min(1, (k - low * 0.5) / 0.42)), e = 1 - (1 - q) * (1 - q);
    if (q >= 1) return;
    const a = (i * 2.4 + noise(seed + i, 3) * 0.6), r = 0.5 + 0.22 * noise(seed + i, 7);
    p.ax = [...p.ax]; p.ay = [...p.ay]; p.as = [...p.as];
    tumble(p, (1 - e) * (2.2 + noise(i, seed)), i % 2 ? 0 : 2, 1);
    const from = [Math.cos(a) * r, -restY(p), Math.sin(a) * r];
    p.c = p.c.map((v, n) => from[n] + (v - from[n]) * e); p.c[1] -= Math.sin(Math.PI * e) * 0.16;
    if (e < 0.6) p.bias = 0;
  });
  if (k < 0.96) R.links.length = 0;
}

const CRACKED = { body: 1, hump: 1, chest1: 1, 'chest-1': 1 };
const MOSSY = { brow: 1, hump: 1, shN: 1, shF: 1 };
// 몸통에 난 금 (체력이 줄면 늘어남): [둘레 각도, 높이] 점들
const CRACKS = [
  [[0.75, -0.42], [0.95, -0.2], [0.7, -0.02], [0.92, 0.2]], [[2.5, -0.4], [2.25, -0.1], [2.55, 0.12]],
  [[-0.7, -0.35], [-0.95, -0.08], [-0.68, 0.1], [-0.85, 0.32]], [[0.95, -0.2], [1.4, -0.05], [1.6, 0.14]], [[-2.4, -0.3], [-2.1, 0], [-2.45, 0.25]],
];
function cracks(g, v, H, p, L, n) {
  g.save(); g.clip(p.path); g.beginPath();
  for (const c of CRACKS.slice(0, n > 1 ? 5 : 2)) {
    if (facing(v, p, Math.cos(c[1][0]), 0, Math.sin(c[1][0])) < 0.12) continue;
    c.forEach(([t, b], i) => { const r = Math.sqrt(0.25 - b * b) * 0.98, q = at(v, H, p, r * Math.cos(t), b, r * Math.sin(t)); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
  }
  g.strokeStyle = L.crack; g.lineWidth = 0.028 * H; g.stroke(); g.restore();
}
// 얼굴: 눈썹돌 아래 어두운 홈 + 빛나는 눈
function face(g, v, H, p, L, o) {
  const pt = (t, b) => at(v, H, p, 0.5 * Math.cos(t), b, 0.5 * Math.sin(t)), see = (t) => facing(v, p, Math.cos(t), 0, Math.sin(t));
  const top = [], bot = [];
  for (let i = -6; i <= 6; i++) { const t = i * 0.2; if (see(t) < 0) continue; top.push(pt(t, -0.3)); bot.unshift(pt(t, Math.abs(i) > 5 ? 0 : 0.14)); }
  g.save(); g.clip(p.path);
  if (top.length > 1) { g.beginPath(); [...top, ...bot].forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fillStyle = '#1d1c20'; g.fill(); }
  for (const sd of [-1, 1]) {
    const t = sd * 0.62, f = see(t); if (f < 0.1 || o.eyes === false) continue;
    const q = pt(t, -0.04), r = 0.038 * H * p.k * (o.glare || 1), w = r * (0.7 + 0.4 * Math.min(1, f));
    // 눈: 눈썹돌에 눌려 윗변이 안쪽으로 기울어진 매서운 눈
    const m = pt(t * 0.4, -0.04)[0] < q[0] ? 1 : -1;
    g.beginPath(); g.moveTo(q[0] - m * w * 1.15, q[1] - r * 0.15); g.lineTo(q[0] + m * w * 1.05, q[1] - r * 0.95);
    g.quadraticCurveTo(q[0] + m * w * 1.35, q[1] + r * 0.7, q[0], q[1] + r * 0.8); g.quadraticCurveTo(q[0] - m * w * 1.1, q[1] + r * 0.75, q[0] - m * w * 1.15, q[1] - r * 0.15); g.closePath();
    g.strokeStyle = L.glow; g.lineWidth = r * 1.1; g.stroke();
    g.fillStyle = L.eye; g.fill();
  }
  g.restore();
}
// 날아가는 바위: (x, y) 가운데, r 지름(px), a 구른 각도
const ROCK_VIEW = { c: 1, n: 0 };
export function drawBoulder(g, x, y, r, a, L, ow = 3.2) {   // L = defs.golem.colors
  const c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a * 0.6), s2 = Math.sin(a * 0.6);
  const ax = [c, s, 0], ay = [-s * c2, c * c2, s2], as = [s * s2, -c * s2, c2];
  g.save(); g.translate(x, y); g.lineJoin = 'round';
  drawRock(g, ROCK_VIEW, r, { sh: FULL.ball, c: [0, 0, 0], ax, ay, as }, L.stone, ow, L, false);
  g.restore();
}
