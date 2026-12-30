import { OUT, EYE } from './parts.js';
import { hull } from '../anim/Hull.js';
import { K } from '../anim/View.js';
import { clamp, lerp } from '../anim/Ease.js';

// 티라노 그림 (시안 v4의 3번). 동작·판단은 units/Trex.js
//  몸: 등뼈를 따라 굵기가 다른 단면을 이어 한 덩어리로 → 마디 선과 번갈아 어두운 판(드래곤과 같은 구성)을 겉면에 감음
//  머리·다리·팔·등 돌기는 관절에 붙인 입체 도형을 화면에 눌러 그림 → 어느 방향이든 돌아감
//  단위는 H(기준 길이). x = 앞, h = 위, s = 오른쪽 옆
const TAU = Math.PI * 2, D = Math.PI / 180;
const LW = 1.55, LW2 = 1.25;           // 바깥 외곽선(보이는 굵기), 안쪽 선

// trunk: [앞뒤, 높이, 위아래 반지름, 옆 반지름] (골반 기준), tail: [위아래, 옆] × 마디(길이 tl), neck: [각도 배수, 길이, 위아래, 옆]
// leg: 허벅지·정강이·발등 길이 l, 굵기 r = [엉덩이, 허벅지 가운데, 무릎, 종아리, 발목, 발볼], 발가락 길이 toe
// 머리 조각: [주둥이 쪽, 위, 옆 폭]. 옆 폭만큼 양쪽으로 벌려 입체로 만듦
const S = {
  hip: .93, trunk: [[-.3, .0, .275, .2], [-.02, .0, .335, .26], [.26, -.03, .355, .29], [.52, .02, .325, .27]],
  tl: .285, tail: [[.21, .155], [.158, .118], [.115, .086], [.078, .06], [.046, .037], [.016, .014]],
  neck: [[.55, .2, .262, .215], [.95, .2, .222, .185], [1.05, .17, .195, .165]],
  ls: .19, leg: { l: [.47, .46, .31], r: [.25, .19, .122, .112, .066, .062], toe: .2 }, arm: { at: [.56, -.16], l: [.15, .13], r: .046 },
  head: 1.04, off: [-.02, .05], eyeR: .046, eye: [.225, .1, .135], brow: [[.08, .17, .14], [.37, .1, .12]], nos: [.69, .092, .068], band: .27,
  skull: [[[-.16, -.04, .14], [-.13, .14, .12], [-.02, .2, .13], [.26, .2, .13], [.5, .185, .085], [.7, .145, .07], [.79, .05, .055], [.775, -.065, .062], [.42, -.09, .11], [.02, -.13, .16]],
    [[.0, .17, .13], [.12, .238, .125], [.27, .245, .12], [.44, .18, .09], [.3, .12, .12]]],
  jaw: [[-.08, -.03, .13], [-.07, -.17, .12], [.1, -.265, .115], [.46, -.235, .085], [.66, -.175, .06], [.71, -.095, .052], [.34, -.1, .095]],
  lip: [[.03, -.07, .155], [.2, -.1, .135], [.4, -.075, .112], [.6, -.09, .085], [.775, -.045, .062]],
  up: [[.24, .055], [.35, .075], [.46, .085], [.57, .08], [.68, .065]], low: [[.32, .06], [.44, .065], [.56, .065]], tw: .027,
};
// 자세 숫자: pitch 몸 세움(도), hy 골반 높이, tail 꼬리 뿌리 각도(도, + = 위), curl 마디마다 더 휨, sway 마디마다 옆으로 휨, neck 목 각도, reach 목 내밈, yaw 목·머리 옆으로 돌림(도),
//  head 고개, jaw 입 벌림, Nx·Nl·Na / Fx·Fl·Fa 오른발·왼발 앞뒤·들림·발목(도), arm 팔 내밈(도)
export const STAND = { pitch: 2, hy: 0, tail: 0, curl: 3.5, sway: 0, neck: 50, reach: 0, yaw: 0, head: -6, jaw: 0, Nx: -.08, Nl: 0, Na: 0, Fx: .26, Fl: 0, Fa: 0, arm: 0 };

// 목 끝(머리가 붙는 곳)까지의 뼈. key를 주면 마디마다 단면을 담음
function neckTo(P, key) {
  const cp = Math.cos(P.pitch * D), sp = Math.sin(P.pitch * D), [tx, th] = S.trunk[3], cw = Math.cos(P.yaw * D), sw = Math.sin(P.yaw * D);
  let x = tx * cp - th * sp, h = S.hip + P.hy + tx * sp + th * cp, s = 0;
  for (const [k, l, rv, rs] of S.neck) { const an = (P.neck * k + P.pitch * .3) * D, L = l + P.reach / 3, c = Math.cos(an) * L; x += c * cw; h += Math.sin(an) * L; s += c * sw * .6; if (key) key.push({ x, h, s, rv, rs }); }
  return { x, h, s };
}
// 이빨 가운데 위치 (H 단위: 앞 x, 높이 h, 옆 s)
export function mouthAt(P) {
  const J = neckTo(P), ca = Math.cos(P.head * D), sa = Math.sin(P.head * D), u = .5 * S.head, y = -.1 * S.head, f = S.off[0] + u * ca - y * sa;
  return { x: J.x + f * Math.cos(P.yaw * D), h: J.h + S.off[1] + u * sa + y * ca, s: J.s + f * Math.sin(P.yaw * D) };
}

const CIR = []; for (let i = 0; i < 24; i++) CIR.push([Math.cos(i / 24 * TAU), Math.sin(i / 24 * TAU)]);
const ball = (p, r, o) => { for (const [c, s] of CIR) o.push([p[0] + c * r, p[1] + s * r]); return o; };
// 두 원(24각형)을 감싼 모양. 24각형끼리는 변의 방향이 같아서, 변마다 더 바깥쪽 원을 고르기만 하면 볼록 껍질과 같음
const EDGE = CIR.map((p, i) => { const q = CIR[(i + 1) % 24], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = Math.hypot(m[0], m[1]); return [m[0] / l, m[1] / l, l]; });
const bone = (a, b, r0, r1) => {
  const o = [], dx = b[0] - a[0], dy = b[1] - a[1], dr = r1 - r0, L = EDGE[23]; let was = dx * L[0] + dy * L[1] + dr * L[2] > 0;
  for (let i = 0; i < 24; i++) {
    const e = EDGE[i], p = CIR[i], now = dx * e[0] + dy * e[1] + dr * e[2] > 0;
    o.push(was ? [b[0] + p[0] * r1, b[1] + p[1] * r1] : [a[0] + p[0] * r0, a[1] + p[1] * r0]);
    if (now !== was) o.push(now ? [b[0] + p[0] * r1, b[1] + p[1] * r1] : [a[0] + p[0] * r0, a[1] + p[1] * r0]);
    was = now;
  }
  return o;
};
function trace(ctx, q) { ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath(); }
// 모서리를 굴린 다각형
function round(ctx, q, r) {
  const n = q.length;
  for (let i = 0; i < n; i++) {
    const p = q[(i + n - 1) % n], a = q[i], b = q[(i + 1) % n], l0 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const k0 = Math.min(.5, r / l0), k1 = Math.min(.5, r / l1), x = a[0] + (p[0] - a[0]) * k0, y = a[1] + (p[1] - a[1]) * k0;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    ctx.quadraticCurveTo(a[0], a[1], a[0] + (b[0] - a[0]) * k1, a[1] + (b[1] - a[1]) * k1);
  }
  ctx.closePath();
}

const node = (x, h, s, rv, rs) => ({ x, h, s, rv, rs, ux: 0, uh: 0, us: 0, sx: 0, ss: 0, tx: 0, th: 0, ts: 0, cx: 0, cy: 0, px: 0, py: 0, qx: 0, qy: 0, du: 0, dr: 0 });
function rig(P, v, H) {
  const put = (x, h, s = 0) => { const q = v.p(x * H, -h * H, s * H); return [q.x, q.y]; };
  const hip = S.hip + P.hy, cp = Math.cos(P.pitch * D), sp = Math.sin(P.pitch * D), tb = (x, h) => [x * cp - h * sp, hip + x * sp + h * cp];
  const key = [], T = S.trunk, t0 = tb(T[0][0], T[0][1]);
  let x = t0[0], h = t0[1], s = 0, a = P.tail, w = P.sway;
  for (const [rv, rs] of S.tail) {
    x -= Math.cos(a * D) * Math.cos(w * D) * S.tl; h = Math.max(h + Math.sin(a * D) * S.tl, rv * .9); s += Math.sin(w * D) * S.tl;      // 꼬리는 땅속으로 안 들어감
    key.unshift({ x, h, s, rv, rs }); a += P.curl; w += P.sway;
  }
  for (const [tx, th, rv, rs] of T) { const q = tb(tx, th); key.push({ x: q[0], h: q[1], s: 0, rv, rs }); }
  neckTo(P, key);
  // 마디 사이를 부드럽게 이음 (마디당 SUB칸)
  const N = [], n = key.length, cr = (p, q, r, t, k) => .5 * (2 * q + (r - p) * k + (2 * p - 5 * q + 4 * r - t) * k * k + (3 * q - p - 3 * r + t) * k * k * k);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < SUB; j++) {
    const p = key[Math.max(0, i - 1)], q = key[i], r = key[i + 1], t = key[Math.min(n - 1, i + 2)], k = j / SUB;
    N.push(node(cr(p.x, q.x, r.x, t.x, k), cr(p.h, q.h, r.h, t.h, k), cr(p.s, q.s, r.s, t.s, k), cr(p.rv, q.rv, r.rv, t.rv, k), cr(p.rs, q.rs, r.rs, t.rs, k)));
  }
  { const e = key[n - 1]; N.push(node(e.x, e.h, e.s, e.rv, e.rs)); }
  for (let i = 0; i < N.length; i++) {
    const p = N[Math.max(0, i - 1)], q = N[Math.min(N.length - 1, i + 1)], dx = q.x - p.x, dh = q.h - p.h, ds = q.s - p.s, l = Math.hypot(dx, dh, ds) || 1, b = Math.hypot(dx, ds) || 1e-6, st = dh / l, ct = b / l, cy = dx / b, sy = ds / b;
    const o = N[i]; o.ux = -st * cy; o.uh = ct; o.us = -st * sy; o.sx = -sy; o.ss = cy; o.tx = dx / l; o.th = dh / l; o.ts = ds / l;
  }
  // 겉면 점: 등뼈 위치 i, 둘레 f(0 = 등, 90 = 오른쪽 옆구리, 180 = 배), k = 반지름 배수. q.d > 0 이면 보이는 면
  //  자주 불려서 마디마다 화면에 눌러 둔 축(가운데 c, 위쪽 u, 옆쪽 r)을 미리 구해 두고 섞기만 함
  for (const o of N) {
    const c = put(o.x, o.h, o.s), u = put(o.x + o.ux * o.rv, o.h + o.uh * o.rv, o.s + o.us * o.rv), r = put(o.x + o.sx * o.rs, o.h, o.s + o.ss * o.rs);
    o.cx = c[0]; o.cy = c[1]; o.px = u[0] - c[0]; o.py = u[1] - c[1]; o.qx = r[0] - c[0]; o.qy = r[1] - c[1];
    o.du = o.ux * v.n + o.us * v.c + o.uh * K; o.dr = o.sx * v.n + o.ss * v.c;
  }
  const skin = (i, f, k = 1) => {
    i = clamp(i, 0, N.length - 1.001); const i0 = i | 0, t = i - i0, w = 1 - t, A = N[i0], B = N[i0 + 1], c = Math.cos(f * D) * k, e = Math.sin(f * D) * k;
    const q = [w * (A.cx + A.px * c + A.qx * e) + t * (B.cx + B.px * c + B.qx * e), w * (A.cy + A.py * c + A.qy * e) + t * (B.cy + B.py * c + B.qy * e)];
    q.d = (w * (A.du * c + A.dr * e) + t * (B.du * c + B.dr * e)) / k; return q;
  };
  const J = key[n - 1], hk = S.head, ca = Math.cos(P.head * D), sa = Math.sin(P.head * D);
  const cw = Math.cos(P.yaw * D), sw = Math.sin(P.yaw * D);
  const hd = (u, y, z = 0) => { u *= hk; y *= hk; z *= hk; const f = S.off[0] + u * ca - y * sa; return put(J.x + f * cw - z * sw, J.h + S.off[1] + u * sa + y * ca, J.s + f * sw + z * cw); };
  const cj = Math.cos(P.jaw * D), sj = Math.sin(P.jaw * D), jx = .0, jy = -.08;
  const jw = (u, y, z = 0) => hd(jx + (u - jx) * cj + (y - jy) * sj, jy - (u - jx) * sj + (y - jy) * cj, z);
  const [L1, L2, L3] = S.leg.l;
  const leg = (sd) => {
    const [fx, fl, fa] = sd > 0 ? [P.Nx, P.Nl, P.Na] : [P.Fx, P.Fl, P.Fa], o = tb(-.02, -.02), an = (118 + fa) * D, B = [fx, S.leg.r[5] * .8 + fl], A = [B[0] + Math.cos(an) * L3, B[1] + Math.sin(an) * L3];
    const dx = A[0] - o[0], dh = A[1] - o[1], d = clamp(Math.hypot(dx, dh), .1, L1 + L2 - .01), b = (L1 * L1 + d * d - L2 * L2) / (2 * d), g = Math.sqrt(Math.max(0, L1 * L1 - b * b)), ux = dx / d, uh = dh / d;
    return { hip: o, knee: [o[0] + ux * b - uh * g, o[1] + uh * b + ux * g], ank: A, ball: B, S: sd * S.ls, ta: fa * .85 * D };
  };
  return { put, tb, N, skin, hd, jw, leg };
}
const SUB = 3;

// P: 자세, v: 보는 방향, C: 색, W: 흰 깜빡임, mode: '' | 'dead' | 'dizzy', spin: 어지러운 눈 회전, held: 입에 문 것을 그리는 함수 (아래턱과 위턱 사이)
export function drawTrex(ctx, P, v, H, C, W = false, mode = '', spin = 0, held = null) {
  const R = rig(P, v, H), { put, tb, N, skin, hd, jw } = R, n = v.n, near = v.c >= 0 ? 1 : -1, front = n > .3, back = n < -.3, M = N.length - 1, hk = S.head;
  const col = (k) => (W ? '#fff' : C[k]), lat = Math.min(1, Math.abs(n) * 1.25);
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const fillAll = (list, rr) => { ctx.beginPath(); for (const q of list) rr ? round(ctx, q, rr) : trace(ctx, q); };
  const merged = (list, c, lw = LW, rr = 0) => {
    if (lw) { fillAll(list, rr); ctx.lineWidth = lw * 2; ctx.strokeStyle = OUT; ctx.stroke(); }
    fillAll(list, rr); ctx.fillStyle = c; ctx.fill('nonzero');      // 한 번에 칠해야 마디 사이에 실선이 안 비침
  };
  const poly = (q, c, lw = LW2) => { ctx.beginPath(); trace(ctx, q); ctx.fillStyle = c; ctx.fill(); if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke(); } };
  const line = (q, lw = LW2, c = OUT) => { ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.lineWidth = lw; ctx.strokeStyle = c; ctx.stroke(); };
  const clip = (list, f, rr = 0) => { ctx.save(); fillAll(list, rr); ctx.clip('nonzero'); f(); ctx.restore(); };
  // 휜 송곳니·발톱: 뿌리 a, b 와 끝 t
  const fang = (a, b, t, c, lw = 1.1) => {
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(a[0] + (t[0] - mx) * .62, a[1] + (t[1] - my) * .62, t[0], t[1]); ctx.quadraticCurveTo(b[0] + (t[0] - mx) * .38, b[1] + (t[1] - my) * .38, b[0], b[1]); ctx.closePath();
    ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
  };

  // --- 몸 ---
  const disc = N.map((o, i) => { const q = []; for (let k = 0; k < 14; k++) q.push(skin(i, k / 14 * 360)); return q; });
  const parts = []; for (let i = 0; i < M; i++) parts.push(hull(disc[i].concat(disc[i + 1])));
  const E = N[M], cap = hull(ball(put(E.x, E.h, E.s), E.rs * H, []));
  // 겉면을 따라 감긴 띠: 등뼈 i0~i1, 둘레 f0(i)~f1(i). 마디마다 보이는 구간의 두 끝만 이어 칠함
  const strip = (i0, i1, f0, f1, c) => {
    ctx.fillStyle = c;
    let a = [], b = [];
    const flush = () => { if (a.length > 1) { ctx.beginPath(); trace(ctx, a.concat(b.reverse())); ctx.fill('nonzero'); } a = []; b = []; };
    for (let i = i0; i <= i1; i++) {
      const o = N[i], m = Math.atan2(o.dr, o.du) / D, R = Math.hypot(o.du, o.dr), h = R > .2 ? Math.acos(-.2 / R) / D : 180;      // 보이는 둘레의 가운데와 반폭
      let g0 = f0(i), g1 = f1(i); const s = Math.round((m - (g0 + g1) / 2) / 360) * 360; g0 = Math.max(g0 + s, m - h); g1 = Math.min(g1 + s, m + h);
      if (g1 <= g0) { flush(); continue; }
      a.push(skin(i, g0, 1.03)); b.push(skin(i, g1, 1.03));
    }
    flush();
  };
  const ringLine = (i, f0, f1, lw = LW2) => { let q = []; for (let f = f0; f <= f1; f += 10) { const p = skin(i, f, 1); if (p.d > -.02) q.push(p); else if (q.length) { line(q, lw); q = []; } } if (q.length > 1) line(q, lw); };
  const B = []; { let L = 0; for (let i = 1; i < M - 2; i++) { L += Math.hypot(N[i].x - N[i - 1].x, N[i].h - N[i - 1].h, N[i].s - N[i - 1].s); if (L >= S.band) { B.push(i); L = 0; } } }      // 마디 경계 (같은 간격)
  const bellyAt = (i) => lerp(150, 118, clamp(i / (M * .55), 0, 1));
  const marks = (from = 0, to = M) => {
    if (W) return;
    clip(parts.slice(from, to), () => {
      for (let k = 0; k < B.length - 1; k += 2) { const a = Math.max(B[k], from), b = Math.min(B[k + 1], to); if (b > a) strip(a, b, (i) => -bellyAt(i), bellyAt, C.plate); }      // 홀수 마디 어둡게
      strip(from, to, bellyAt, (i) => 360 - bellyAt(i), C.belly);
      strip(from, to, (i) => bellyAt(i) - 26, bellyAt, 'rgba(0,0,0,.1)'); strip(from, to, (i) => -bellyAt(i), (i) => 26 - bellyAt(i), 'rgba(0,0,0,.1)');      // 옆구리 아래 그늘
      for (const i of B) if (i >= from && i <= to) ringLine(i, -bellyAt(i), bellyAt(i));
      for (const sd of [-1, 1]) { let q = []; for (let i = from; i <= to; i++) { const p = skin(i, sd * bellyAt(i), 1); if (p.d > 0) q.push(p); else { if (q.length > 1) line(q, 1); q = []; } } if (q.length > 1) line(q, 1); }
    });
  };
  // --- 등 돌기: 마디마다 하나 ---
  const crest = () => {
    for (const i of [...B.map((b, k) => (b + (B[k - 1] ?? 0)) / 2), (B[B.length - 1] + M) / 2]) {
      const len = .2 + .12 * clamp(Math.sin(clamp(i / M, 0, 1) * Math.PI), .3, 1), a = skin(i - .2 * SUB, 0, .93), b = skin(i + .2 * SUB, 0, .93); if (a.d + b.d < -1.1) continue;
      fang(b, a, skin(i - .28 * SUB, 0, 1 + len), col('spike'), LW2);
    }
  };

  // --- 다리 ---
  const leg = (sd) => {
    const L = R.leg(sd), isN = sd === near, c = isN || lat > .6 ? col('body') : col('far'), r = S.leg.r, o = L.S * 1.14, p = (q, s = o) => put(q[0], q[1], s), sg = (a, b, k, off) => { const dx = b[0] - a[0], dh = b[1] - a[1], l = Math.hypot(dx, dh) || 1; return [a[0] + dx * k + dh / l * off, a[1] + dh * k - dx / l * off]; };
    const Hp = p(L.hip, L.S), Tm = p(sg(L.hip, L.knee, .45, -.035)), Kn = p(L.knee), Cf = p(sg(L.knee, L.ank, .28, .035)), An = p(L.ank), Ba = p(L.ball);
    const toes = [], t = Math.sin(L.ta), ct = Math.cos(L.ta), tl = S.leg.toe, rt = r[5];
    for (const [a, l] of [[-34 * near, tl * .82], [0, tl], [34 * near, tl * .82]]) {
      const ca = Math.cos(a * D), sa = Math.sin(a * D), at = (k, h) => put(L.ball[0] + ca * (k * ct - h * t), Math.max(L.ball[1] - .01 + h * ct + k * t, .012), o + sa * k);
      toes.push(bone(at(0, 0), at(l, -rt * .12), rt * .95 * H, rt * .68 * H));
      const b = at(l + rt * .1, 0), e = at(l + rt * 2.2, -rt * .8), dx = e[0] - b[0], dy = Math.max(e[1] - b[1], rt * .9 * H * lat), q = Math.hypot(dx, dy) || 1, wx = -dy / q * rt * .68 * H * (v.c < 0 ? -1 : 1), wy = dx / q * rt * .68 * H * (v.c < 0 ? -1 : 1);
      fang([b[0] - wx, b[1] - wy], [b[0] + wx, b[1] + wy], [b[0] + dx, b[1] + dy], col('claw'), LW2);
    }
    const thigh = [bone(Hp, Tm, r[0] * H, r[1] * H), bone(Tm, Kn, r[1] * H, r[2] * H)], shin = [bone(Kn, Cf, r[2] * .92 * H, r[3] * H), bone(Cf, An, r[3] * H, r[4] * H), bone(An, Ba, r[4] * H, r[5] * H)];
    merged([...shin, ...toes, ...thigh], c, isN ? LW : LW * .9);
    if (W) return;
    clip([...shin, ...toes], () => { // 정강이 아래 어둡게 + 발등 비늘 선
      ctx.fillStyle = 'rgba(0,0,0,.13)'; fillAll([bone(An, Ba, r[4] * 1.3 * H, r[5] * 1.3 * H), ...toes]); ctx.fill('nonzero');
      const dx = Ba[0] - An[0], dy = Ba[1] - An[1], l = Math.hypot(dx, dy) || 1; for (const k of [.12, .42, .72]) { const x = An[0] + dx * k, y = An[1] + dy * k, w = r[4] * 1.2 * H; line([[x - dy / l * w, y + dx / l * w], [x - dy / l * w * -.1, y + dx / l * w * -.1 + 1], [x + dy / l * w, y - dx / l * w]].slice(v.c > 0 ? 1 : 0, v.c > 0 ? 3 : 2), 1); }
    });
    fillAll(thigh); ctx.fillStyle = c; ctx.fill('nonzero');
    clip(thigh, () => {
      ctx.fillStyle = C.plate; const back1 = (k, w, d) => { const q = sg(L.hip, L.knee, k, 0), A = p(q), ax = Kn[0] - Hp[0], ay = Kn[1] - Hp[1], l = Math.hypot(ax, ay) || 1, bx = ay / l * -near, by = ax / l * near, e = r[0] * 1.15 * H; const X = A[0] + bx * e, Y = A[1] + by * e; ctx.beginPath(); ctx.moveTo(X - ax / l * d * H, Y - ay / l * d * H); ctx.lineTo(X - bx * w * H, Y - by * w * H); ctx.lineTo(X + ax / l * d * H, Y + ay / l * d * H); ctx.fill(); };
      if (isN && Math.abs(n) < .8) for (const [k, w, d] of [[-.08, .3, .05], [.3, .27, .05], [.68, .2, .04]]) back1(k, w * r[0] / .24, d);
    });
    // 무릎 위 허벅지 경계선
    const kx = Kn[0] - Tm[0], ky = Kn[1] - Tm[1], g = Math.atan2(ky, kx); ctx.beginPath(); ctx.arc(Kn[0], Kn[1], r[2] * H, g - .9, g + .9); ctx.lineWidth = LW2; ctx.strokeStyle = OUT; ctx.stroke();
  };
  // --- 팔 ---
  const arm = (sd) => {
    const A = S.arm, nr = sd === near, z = sd * S.trunk[3][3] * .86, q = tb(A.at[0] + (nr ? 0 : .06), A.at[1] - (nr ? 0 : .06)), a = (-112 + P.arm + P.pitch * .75) * D, b = (-14 + P.arm + P.pitch * .5) * D, c = nr || lat > .6 ? col('body') : col('far');
    const e = [q[0] + Math.cos(a) * A.l[0], q[1] + Math.sin(a) * A.l[0]], w = [e[0] + Math.cos(b) * A.l[1], e[1] + Math.sin(b) * A.l[1]], p = (u) => put(u[0], u[1], z * 1.05), r = A.r;
    for (const g of [-50, -2]) { const f = b + g * D, x = Math.cos(f), y = Math.sin(f); fang(p([w[0] - y * r * .5, w[1] + x * r * .5]), p([w[0] + y * r * .5, w[1] - x * r * .5]), p([w[0] + x * r * 2.6, w[1] + y * r * 2.6 - r * .4]), col('claw'), 1.1); }
    merged([bone(p(q), p(e), r * 1.35 * H, r * H), bone(p(e), p(w), r * H, r * .8 * H)], c, LW * .85);
  };

  // --- 머리 ---
  const both = (list, f) => { const o = []; for (const [x, y, w] of list) o.push(f(x, y, w), f(x, y, -w)); return hull(o); };
  const rr = .035 * hk * H, skull = S.skull.map((q) => both(q, hd)), jaw = [both(S.jaw, jw)], open = P.jaw > 7;
  const see = (sd) => sd * v.c + .16 * n > .02, sides = [-near, near];
  const lipAt = (u) => { const L = S.lip; let i = 0; while (i < L.length - 2 && u > L[i + 1][0]) i++; const a = L[i], b = L[i + 1], k = clamp((u - a[0]) / (b[0] - a[0]), 0, 1); return [lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; };
  const jt = S.jaw[6], jf = S.jaw[5], jTop = (u) => { const k = clamp((u - jt[0]) / (jf[0] - jt[0]), 0, 1); return [lerp(jt[1], jf[1], k), lerp(jt[2], jf[2], k)]; };
  const lowTeeth = (sd) => { for (const [u, l] of S.low) { const [y, z] = jTop(u); fang(jw(u - S.tw, y - .02, z * sd), jw(u + S.tw, y - .02, z * sd), jw(u - S.tw * .3, y + l, z * sd), W ? '#fff' : C.tooth); } };
  const jawPart = () => {
    if (open) { const L = S.lip, e = L[L.length - 1]; merged([hull([hd(0, -.04, .1), hd(0, -.04, -.1), hd(e[0] * .8, e[1], e[2] * .7), hd(e[0] * .8, e[1], -e[2] * .7), jw(0, -.12, .1), jw(0, -.12, -.1), jw(jf[0] * .62, jf[1], .05), jw(jf[0] * .62, jf[1], -.05)])], W ? '#fff' : C.mouth, LW, rr); }
    merged(jaw, col('jaw'), LW, rr);
    if (W) return;
    clip(jaw, () => { if (open) { const [y0, z0] = jTop(.3), q = [jw(-.05, -.05, z0), jw(.3, y0, z0 * .92), jw(jf[0] - .02, jf[1], jf[2] * .85), jw(jf[0] - .02, jf[1], -jf[2] * .85), jw(.3, y0, -z0 * .92), jw(-.05, -.05, -z0)]; poly(q, C.mouth, 1); } }, rr);
    if (open && n > -.5) {
      lowTeeth(-near);
      merged([bone(jw(.12, -.06), jw(jf[0] * .72, jf[1] + .015), .055 * hk * H, .034 * hk * H)], C.tongue, .6);
      lowTeeth(near);
    }
  };
  const headTop = () => {
    merged(skull, col('body'), LW, rr);
    if (W) return;
    clip(skull, () => {
      // 콧등·정수리 어두운 판
      const top = S.skull.flat().filter((q) => q[1] > .1), dn = .075; top.push([S.nos[0] + .2, S.nos[1] + .13, .02]); ctx.fillStyle = C.plate; ctx.beginPath();
      trace(ctx, hull(top.flatMap(([x, y, w]) => [hd(x, y + .08, w), hd(x, y + .08, -w), hd(x, y - dn * .3, w * .8), hd(x, y - dn * .3, -w * .8)]))); ctx.fill();
      // 입술 위 밝은 그늘 + 볼 근육 선
      for (const sd of sides) if (sd * v.c > -.05) { const a = S.lip[0]; line([hd(a[0] + .03, a[1] + .17, a[2] * sd), hd(a[0] - .035, a[1] + .06, a[2] * sd), hd(a[0] - .01, a[1] - .05, a[2] * sd)], 1.1); }
    }, rr);
    for (const sd of sides) {
      if (!see(sd) || n < -.6) continue;
      const q = S.lip.map(([x, y, w]) => hd(x, y, w * sd)); line(q, 1.7);
      for (const [u, l] of S.up) { const [y, z] = lipAt(u); fang(hd(u + S.tw, y + .012, z * sd), hd(u - S.tw, y + .012, z * sd), hd(u - S.tw * .5, y - l * (open ? 1.2 : 1), z * sd), C.tooth); }
      // 콧등 주름
      const e = S.eye, m = S.nos; line([hd(lerp(e[0], m[0], .38), lerp(e[1], m[1], .38) - .005, lerp(e[2], m[2], .38) * sd), hd(lerp(e[0], m[0], .78), lerp(e[1], m[1], .78) + .005, lerp(e[2], m[2], .78) * sd)], 1.1);
    }
    if (n > .25) { const e = S.lip[S.lip.length - 1], z = e[2]; line([hd(e[0], e[1], -z), hd(e[0] + .012, e[1] + .015, 0), hd(e[0], e[1], z)], 1.7); for (const k of [-.45, .45]) fang(hd(e[0] + .01, e[1] + .01, z * k + S.tw), hd(e[0] + .01, e[1] + .01, z * k - S.tw), hd(e[0], e[1] - S.up[0][1] * 1.1, z * k), C.tooth); }
    if (n > -.5) for (const sd of sides) if (see(sd) || n > .45) { const e = hd(S.nos[0], S.nos[1], S.nos[2] * sd); ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(e[0], e[1], .022 * hk * H, .013 * hk * H, -.5 * near, 0, TAU); ctx.fill(); }
  };
  const eyes = () => {
    if (n < -.85) return;
    clip(skull, () => {
      for (const sd of sides) {
        if (!(n > .45 || sd * v.c > (n < 0 ? .3 : -.02))) continue;
        const e = hd(S.eye[0], S.eye[1], S.eye[2] * sd), r = S.eyeR * hk * H, b0 = hd(...S.brow[0].map((k, i) => (i === 2 ? k * sd : k))), b1 = hd(...S.brow[1].map((k, i) => (i === 2 ? k * sd : k))); ctx.strokeStyle = OUT;
        ctx.fillStyle = W ? '#fff' : 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(e[0], e[1], r * 1.55, r * 1.25, Math.atan2(b1[1] - b0[1], b1[0] - b0[0]) * .5, 0, TAU); ctx.fill();      // 움푹 들어간 눈두덩
        if (mode === 'dead') { ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(e[0] - r, e[1]); ctx.quadraticCurveTo(e[0], e[1] + r * .7, e[0] + r, e[1]); ctx.stroke(); continue; }
        if (mode === 'dizzy') { ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(e[0], e[1], r * .8, spin * 9, spin * 9 + 4.4); ctx.stroke(); continue; }
        ctx.beginPath(); ctx.arc(e[0], e[1], r, 0, TAU); ctx.fillStyle = col('eye'); ctx.fill(); ctx.lineWidth = LW2; ctx.stroke();
        const p = hd(S.eye[0] + .012, S.eye[1] - .003, S.eye[2] * sd); ctx.fillStyle = EYE; ctx.beginPath(); ctx.ellipse(p[0], p[1], r * .26, r * .75, 0, 0, TAU); ctx.fill();
        const dx = b1[0] - b0[0], dy = b1[1] - b0[1], l = Math.hypot(dx, dy) || 1, w = .05 * hk * H, up = [dy / l * (v.c < 0 ? -1 : 1) * near * near, -Math.abs(dx) / l]; // 눈을 덮는 눈썹뼈
        poly([b0, b1, [b1[0] + up[0] * w * .6, b1[1] + up[1] * w * .6], [b0[0] + up[0] * w, b0[1] + up[1] * w]], col('brow'), 0); line([b0, b1], 2.5);
      }
    }, rr);
  };

  // --- 순서: 먼 것부터 ---
  if (back) {
    jawPart(); held?.(); headTop(); eyes(); arm(-near); arm(near); leg(-near); leg(near);
    merged([cap, ...parts], col('body')); marks(); crest();
  } else if (front) {
    leg(-near); crest(); merged([cap, ...parts], col('body')); marks(); leg(near); arm(-near); arm(near); jawPart(); held?.(); headTop(); eyes();
  } else {
    arm(-near); leg(-near); crest(); merged([cap, ...parts], col('body')); marks(); jawPart(); held?.(); headTop();
    // 머리 뒤쪽 윤곽선을 목으로 덮어 이음매를 지움 (턱뼈 선은 남김)
    clip([[hd(-.7, -.06), hd(-.7, .7), hd(-.03, .7), hd(-.03, -.06)]], () => { merged(parts.slice(-2.5 * SUB | 0, -1), col('body'), 0); marks(M - (2.5 * SUB | 0), M - 1); });
    eyes(); leg(near); arm(near);
  }
  ctx.restore();
}
