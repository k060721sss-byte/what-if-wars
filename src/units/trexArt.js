import { OUT, EYE } from './parts.js';
import { hull } from '../anim/Hull.js';
import { clamp, lerp } from '../anim/Ease.js';

// 티라노 그림 (H = 골반 높이). 몸 기준 좌표: x = 앞, h = 위, s = 오른쪽 옆. 전부 H 단위
//  등뼈를 따라 굵기가 다른 단면을 늘어놓고 이어서 꼬리~목을 한 덩어리로, 다리·팔·머리는 관절에 붙인 도형으로 그림 → 어느 방향이든 돌아감
const TAU = Math.PI * 2;
const D = Math.PI / 180;

// 자세 숫자: pitch 몸 세움(도), hy 골반 높이 변화, tail 꼬리 올림(도), curl 꼬리 끝으로 갈수록 더 휨(도), sway 꼬리 옆으로 휨(도),
//  neck 목 각도(도, 수평 기준), reach 목 내밈, head 고개(도), yaw 머리 옆으로 돌림(도), jaw 입 벌림(도),
//  Nx·Nl / Fx·Fl 오른발·왼발 앞뒤 위치와 들린 높이, Na·Fa 발목 젖힘(도), arm 팔 내밈(도)
export const STAND = { pitch: 0, hy: 0, tail: 2, curl: 3, sway: 0, neck: 50, reach: 0, head: -6, yaw: 0, jaw: 0, Nx: -.08, Nl: 0, Na: 0, Fx: .26, Fl: 0, Fa: 0, arm: 0 };

// 몸통 단면: [앞뒤, 높이, 위아래 반지름, 옆 반지름] (골반 기준)
const TRUNK = [[-.3, .0, .275, .2], [-.02, .0, .335, .26], [.26, -.03, .355, .29], [.52, .02, .325, .27]];
const TAILR = [[.21, .155], [.158, .118], [.115, .086], [.078, .06], [.046, .037], [.016, .014]];
const TL = .285;                       // 꼬리 마디 길이
const HIP = .93, LS = .19;             // 골반 높이, 다리 옆 간격
const L1 = .47, L2 = .46, FOOT = .31;  // 허벅지, 정강이, 발등

// 머리: [앞뒤, 높이, 옆 폭]
const SKULL = [[-.16, -.04, .14], [-.13, .14, .12], [-.02, .2, .13], [.26, .2, .13], [.5, .185, .085], [.7, .145, .07], [.79, .05, .055], [.775, -.065, .062], [.42, -.09, .11], [.02, -.13, .16]];
const BROW = [[.0, .17, .13], [.12, .238, .125], [.27, .245, .12], [.44, .18, .09], [.3, .12, .12]];
const JAW = [[-.08, -.03, .13], [-.07, -.17, .12], [.1, -.265, .115], [.46, -.235, .085], [.66, -.175, .06], [.71, -.095, .052], [.34, -.1, .095]];
const JP = [.02, -.08];                // 턱 관절

function trace(ctx, q) { ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath(); }
// 모서리를 살짝 굴린 다각형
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
const CIR = []; for (let i = 0; i < 24; i++) CIR.push([Math.cos(i / 24 * TAU), Math.sin(i / 24 * TAU)]);
const ball = (p, r, o) => { for (const [c, s] of CIR) o.push([p[0] + c * r, p[1] + s * r]); return o; };
const bone = (a, b, r0, r1) => hull(ball(b, r1, ball(a, r0, [])));

export function trexRig(P, v, H) {
  const put = (x, h, s) => { const q = v.p(x * H, -h * H, s * H); return [q.x, q.y]; };
  const hip = HIP + P.hy, cp = Math.cos(P.pitch * D), sp = Math.sin(P.pitch * D);
  const tb = (x, h) => [x * cp - h * sp, hip + x * sp + h * cp];      // 몸통 좌표 → 앞·높이
  // 등뼈 마디: 꼬리 끝 → 목 끝. {x, h, s, rv, rs}
  const key = [];
  const t0 = tb(TRUNK[0][0], TRUNK[0][1]);
  let x = t0[0], h = t0[1], s = 0, a = P.pitch * .55 - P.tail, w = 0;
  for (const [rv, rs] of TAILR) {
    x -= Math.cos(a * D) * Math.cos(w * D) * TL; h -= Math.sin(a * D) * TL; s += Math.sin(w * D) * TL;
    key.unshift({ x, h, s, rv, rs }); a -= P.curl; w += P.sway;
  }
  for (const [tx, th, rv, rs] of TRUNK) { const q = tb(tx, th); key.push({ x: q[0], h: q[1], s: 0, rv, rs }); }
  const c = tb(TRUNK[3][0], TRUNK[3][1]); x = c[0]; h = c[1]; s = 0;
  const nk = [[.55, .2, .262, .215], [.95, .2, .222, .185], [1.05, .17, .195, .165]];
  nk.forEach(([k, l, rv, rs], i) => {
    const an = (P.neck * k + P.pitch * .3) * D, yw = P.yaw * .3 * (i + 1) * D; l += P.reach / 3;
    x += Math.cos(an) * Math.cos(yw) * l; h += Math.sin(an) * l; s += Math.sin(yw) * l; key.push({ x, h, s, rv, rs });
  });
  // 마디 사이를 부드럽게 이음
  const N = [], n = key.length, cr = (p, q, r, t, k) => .5 * (2 * q + (r - p) * k + (2 * p - 5 * q + 4 * r - t) * k * k + (3 * q - p - 3 * r + t) * k * k * k);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < 3; j++) {
    const p = key[Math.max(0, i - 1)], q = key[i], r = key[i + 1], t = key[Math.min(n - 1, i + 2)], o = {};
    for (const f of ['x', 'h', 's', 'rv', 'rs']) o[f] = cr(p[f], q[f], r[f], t[f], j / 3);
    N.push(o);
  }
  N.push({ ...key[n - 1] });
  for (let i = 0; i < N.length; i++) {      // 단면의 위·옆 방향
    const p = N[Math.max(0, i - 1)], q = N[Math.min(N.length - 1, i + 1)], dx = q.x - p.x, dh = q.h - p.h, ds = q.s - p.s, l = Math.hypot(dx, dh, ds), b = Math.hypot(dx, ds) || 1e-6;
    const st = dh / l, ct = b / l, cy = dx / b, sy = ds / b;
    Object.assign(N[i], { ux: -st * cy, uh: ct, us: -st * sy, sx: -sy, ss: cy });
  }
  // 몸 겉면의 점: 등뼈 위치 i(소수 가능), 둘레 각 f(0 = 등, 90 = 오른쪽 옆구리, 180 = 배). d > 0 이면 보이는 면
  const skin = (i, f, k = 1) => {
    const i0 = Math.min(N.length - 2, Math.floor(i)), t = i - i0, A = N[i0], B = N[i0 + 1], m = (f2) => lerp(A[f2], B[f2], t), cf = Math.cos(f * D), sf = Math.sin(f * D);
    const nx = m('ux') * cf + m('sx') * sf, nh = m('uh') * cf, ns = m('us') * cf + m('ss') * sf, rv = m('rv') * k, rs = m('rs') * k;
    const q = put(m('x') + m('ux') * cf * rv + m('sx') * sf * rs, m('h') + m('uh') * cf * rv, m('s') + m('us') * cf * rv + m('ss') * sf * rs);
    q.d = nx * v.n + ns * v.c + nh * .55;
    return q;
  };
  const J = key[n - 1], ca = Math.cos(P.head * D), sa = Math.sin(P.head * D), cw = Math.cos(P.yaw * D), sw = Math.sin(P.yaw * D);
  const hd = (hx, hy, hs = 0) => { const X = hx * ca - hy * sa, Y = hx * sa + hy * ca; return put(J.x - .02 + X * cw - hs * sw, J.h + .05 + Y, J.s + hs * cw + X * sw); };
  const cj = Math.cos(P.jaw * D), sj = Math.sin(P.jaw * D);
  const jw = (jx, jy, js = 0) => { const X = jx - JP[0], Y = jy - JP[1]; return hd(JP[0] + X * cj + Y * sj, JP[1] - X * sj + Y * cj, js); };
  // 다리: 발 → 발등(발목이 들림) → 무릎은 앞으로
  const leg = (sd) => {
    const [fx, fl, fa] = sd > 0 ? [P.Nx, P.Nl, P.Na] : [P.Fx, P.Fl, P.Fa], q = tb(-.02, -.02), an = (118 + fa) * D, S = sd * LS;
    const F = [fx, .05 + fl], A = [F[0] + Math.cos(an) * FOOT, F[1] + Math.sin(an) * FOOT];
    const dx = A[0] - q[0], dh = A[1] - q[1], d = clamp(Math.hypot(dx, dh), .1, L1 + L2 - .01), b = (L1 * L1 + d * d - L2 * L2) / (2 * d), g = Math.sqrt(Math.max(0, L1 * L1 - b * b)), ux = dx / d, uh = dh / d;
    return { hip: q, knee: [q[0] + ux * b - uh * g, q[1] + uh * b + ux * g], ank: A, ball: F, S, ta: fa * .85 };
  };
  return { put, tb, N, skin, hd, jw, leg };
}

// P: 자세, v: 보는 방향, C: 색, W: 흰 깜빡임, mode: '' | 'dead' | 'dizzy', spin: 어지러운 눈 회전
export function drawTrex(ctx, P, v, H, C, W = false, mode = '', spin = 0, OL = 2.1) {
  const R = trexRig(P, v, H), { put, tb, N, skin, hd, jw } = R, n = v.n, near = v.c >= 0 ? 1 : -1, front = n > .3, back = n < -.3;
  const col = (k) => (W ? '#fff' : C[k]);
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // 외곽선 먼저, 채우기 나중 → 겹친 부위가 한 실루엣으로
  const merged = (list, c, lw = OL, skip = 0) => {
    ctx.beginPath(); list.forEach((q, i) => { if (i >= skip) trace(ctx, q); }); ctx.lineWidth = lw * 2; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.beginPath(); for (const q of list) trace(ctx, q); ctx.fillStyle = c; ctx.fill();
  };
  const poly = (q, c, lw = 0) => { ctx.beginPath(); trace(ctx, q); if (lw) { ctx.lineWidth = lw * 2; ctx.strokeStyle = OUT; ctx.stroke(); } ctx.fillStyle = c; ctx.fill(); };

  // --- 몸 (꼬리~목) ---
  const disc = N.map((o, i) => { const q = []; for (let k = 0; k < 14; k++) q.push(skin(Math.min(i, N.length - 1.001), k / 14 * 360)); return q; });
  const parts = []; for (let i = 0; i < disc.length - 1; i++) parts.push(hull(disc[i].concat(disc[i + 1])));
  const ends = [hull(ball(put(N[N.length - 1].x, N[N.length - 1].h, N[N.length - 1].s), N[N.length - 1].rv * H * .97, []))];
  // 무늬: 몸 겉면을 따라 감기므로 돌아서도 제자리
  const strip = (i0, i1, f0, f1, c) => {        // 등뼈 i0~i1, 둘레 f0(i)~f1(i) 사이를 칠함
    ctx.fillStyle = c; ctx.beginPath();
    for (const sd of [-1, 1]) for (let i = i0; i < i1; i++) {
      const q = [];
      for (const j of [i, i + 1]) for (let k = 0; k <= 5; k++) { const p = skin(Math.min(j, N.length - 1.001), sd * lerp(f0(j), f1(j), k / 5), 1.03); if (p.d > -.12) q.push(p); }
      if (q.length > 2) { const u = hull(q); if (u.length > 2) trace(ctx, u); }
    }
    ctx.fill();
  };
  const marks = (from = 0, to = N.length - 1) => {
    if (W) return;
    ctx.save(); ctx.beginPath(); for (let i = from; i < to; i++) trace(ctx, parts[i]); ctx.clip();
    const M = N.length - 1;
    strip(Math.max(from, 3), to, (i) => lerp(150, 112, clamp((i - 3) / 12, 0, 1)), () => 180, C.belly);
    if (C.back) strip(from, to, () => 0, () => 48, C.back);
    if (C.mane) {      // 목에서 등까지 덮는 짙은 깃 (아래 끝이 삐죽삐죽)
      const E = MANE_END; ctx.fillStyle = C.mane;
      for (const sd of [-1, 1]) {
        const a = [], b = []; let m = 0;
        for (let i = M - .01; i > E; i -= .7, m++) {
          const w = lerp(20, 86, clamp((i - E) / 7, 0, 1));
          const p = skin(i, -sd * 40, 1.04), q = skin(Math.max(0, i - (m % 2 ? 1.1 : 0)), sd * (m % 2 ? w * 1.22 : w * .82), 1.03);
          if (p.d > -.6) a.push(p); if (q.d > -.05) b.push(q);
        }
        a.push(skin(E, -sd * 30, 1.04)); if (b.length > 2) { ctx.beginPath(); trace(ctx, a.concat(b.reverse())); ctx.fill(); }
      }
    }
    if (C.stripe) for (const [c, wd, dn] of STRIPES) {
      if (c < from || c > to) continue;
      ctx.fillStyle = C.stripe;
      const a = [], b = [];
      for (let f = -dn; f <= dn; f += 8) { const k = wd * Math.sqrt(Math.max(0, 1 - Math.abs(f) / dn)), sh = Math.abs(f) * .008, p = skin(clamp(c - k - sh, 0, M - .001), f, 1.03), q = skin(clamp(c + k - sh, 0, M - .001), f, 1.03); if (p.d > -.05 && q.d > -.05) { a.push(p); b.push(q); } }
      if (a.length > 1) { ctx.beginPath(); trace(ctx, a.concat(b.reverse())); ctx.fill(); }
    }
    ctx.restore();
  };
  // 깃털 갈기 (C.mane): 목덜미에서 등까지 뒤로 누운 뾰족한 털
  const mane = () => {
    if (!C.mane) return;
    const M = N.length - 1, tuft = [];
    for (let i = M - .3; i > MANE_END; i -= 1.7) {
      const k = clamp((M + 2 - i) / 4, .6, 1) * clamp((i - MANE_END + 2) / 8, .35, 1), a = skin(Math.min(M - .01, i + .9), 0, .85), r = skin(Math.max(0, i - 1.5), 0, .85), t = skin(Math.max(0, i - 2.5), 0, 1.03 + .42 * k);
      tuft.push(hull([a, r, t]));
    }
    merged(tuft, col('mane'), OL * .8);
  };

  // --- 다리 ---
  const leg = (sd) => {
    const L = R.leg(sd), isN = sd === near, c = isN ? 'body' : 'far', S = L.S, o = S * 1.12, p = (q, s) => put(q[0], q[1], s);
    const Hp = p(L.hip, S), Kn = p(L.knee, o), An = p(L.ank, o), Ba = p(L.ball, o);
    // 발가락 셋 + 발톱
    const toes = [], claw = [];
    for (const [a, l] of [[-30, .17], [30, .17], [0, .21]]) {
      const ca = Math.cos(a * D), sa = Math.sin(a * D), t = Math.sin(L.ta * D), ct = Math.cos(L.ta * D), at = (k, h) => put(L.ball[0] + ca * (k * ct - h * t), Math.max(L.ball[1] - .012 + h * ct + k * t, .015), o + sa * k);
      toes.push(bone(at(0, 0), at(l, -.004), .062 * H, .042 * H));
      claw.push([at(l - .005, .035), at(l + .115, -.035), at(l - .005, -.04)]);
    }
    for (const q of claw) poly(q, col('claw'), OL * .62);
    const low = [bone(Kn, An, .125 * H, .064 * H), bone(An, Ba, .064 * H, .058 * H), ...toes];
    const th = bone(Hp, Kn, .25 * H, .122 * H);
    merged([...low, th], col(c), isN ? OL : OL * .9);
    if (W) return;
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.4)';
    if (C.stripe && isN) {       // 허벅지 줄무늬: 뒤쪽 가장자리에서 안으로
      ctx.save(); ctx.beginPath(); trace(ctx, th); ctx.clip(); ctx.fillStyle = C.stripe;
      const ax = Kn[0] - Hp[0], ay = Kn[1] - Hp[1], l = Math.hypot(ax, ay) || 1, ux = ax / l, uy = ay / l, px = -uy * -near, py = ux * -near;   // p = 뒤쪽
      for (const [k, w] of [[.02, .24], [.42, .2], [.8, .15]]) { const cx = Hp[0] + ax * k, cy = Hp[1] + ay * k, e = .3 * H, t = .038 * H; ctx.beginPath(); ctx.moveTo(cx - px * e + ux * -t, cy - py * e - uy * t); ctx.lineTo(cx - px * (e - w * H), cy - py * (e - w * H)); ctx.lineTo(cx - px * e + ux * t, cy - py * e + uy * t); ctx.fill(); }
      ctx.restore();
    }
  };
  // --- 팔: 아주 작고 손가락 둘 ---
  const arm = (sd) => {
    const S = sd * .235, q = tb(sd === near ? .56 : .64, sd === near ? -.16 : -.23), a = (-112 + P.arm + P.pitch) * D, b = (-18 + P.arm * 1.2 + P.pitch) * D;
    const e = [q[0] + Math.cos(a) * .15, q[1] + Math.sin(a) * .15], w = [e[0] + Math.cos(b) * .13, e[1] + Math.sin(b) * .13], A = put(q[0], q[1], S), E = put(e[0], e[1], S * 1.12), Wr = put(w[0], w[1], S * 1.05);
    for (const g of [-52, -8]) { const c = b + g * D, t = put(w[0] + Math.cos(c) * .1, w[1] + Math.sin(c) * .1, S * 1.05), m = [Wr[0] - t[0], Wr[1] - t[1]], l = Math.hypot(m[0], m[1]) || 1, k = .024 * H / l; poly([[Wr[0] - m[1] * k, Wr[1] + m[0] * k], t, [Wr[0] + m[1] * k, Wr[1] - m[0] * k]], col('claw'), OL * .5); }
    merged([bone(A, E, .062 * H, .048 * H), bone(E, Wr, .046 * H, .038 * H)], col(sd === near ? 'body' : 'far'), OL * .75);
  };

  // --- 머리 ---
  const both = (list, f) => { const o = []; for (const [x, y, w] of list) { o.push(f(x, y, w), f(x, y, -w)); } return hull(o); };
  const skull = both(SKULL, hd), jaw = both(JAW, jw), open = P.jaw > 3;
  const brows = [-1, 1].map((sd) => hull(BROW.flatMap(([x, y, w]) => [hd(x, y, w * sd), hd(x, y, w * .45 * sd)])));
  const see = (sd) => n > .45 || sd * v.c > (n < 0 ? .35 : -.02);      // 이쪽 옆얼굴이 보이는지
  const rnd = (list, c, lw) => { ctx.beginPath(); for (const q of list) round(ctx, q, .05 * H); if (lw) { ctx.lineWidth = lw * 2; ctx.strokeStyle = OUT; ctx.stroke(); } ctx.fillStyle = c; for (const q of list) { ctx.beginPath(); round(ctx, q, .05 * H); ctx.fill(); } };
  const tooth = (f, x, y, s, len, w = .026) => poly([f(x - w, y, s), f(x + w, y, s), f(x + .004, y + len, s)], W ? '#fff' : '#fffaf0', .75);
  const LIP = [[.03, -.07, .155], [.2, -.1, .135], [.4, -.075, .112], [.6, -.09, .085], [.775, -.045, .062]];
  const lipAt = (x) => { let i = 0; while (i < 3 && x > LIP[i + 1][0]) i++; const a = LIP[i], b = LIP[i + 1], k = (x - a[0]) / (b[0] - a[0]); return [lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; };
  const side = (sd) => sd * v.c + .16 * n > .02;      // 이쪽 입술·콧구멍이 보이는지 (주둥이는 앞으로 갈수록 좁아짐)
  const mouth = () => rnd([hull([hd(.04, -.07, .12), hd(.04, -.07, -.12), hd(.68, -.05, .045), hd(.68, -.05, -.045), jw(.04, -.12, .12), jw(.04, -.12, -.12), jw(.5, -.13, .06), jw(.5, -.13, -.06)])], W ? '#fff' : C.mouth || '#7d2430', OL);   // 벌린 입 안쪽
  const jawPart = () => {
    rnd([jaw], col('jaw'), OL);
    if (!open || W || n < -.5) return;
    const low = (sd) => { for (const x of [.3, .41, .52, .63]) tooth(jw, x, -.105, sd * lerp(.095, .058, (x - .3) / .35), .085, .024); };
    // 아래턱 윗면: 안쪽 + 혀
    ctx.save(); ctx.beginPath(); round(ctx, jaw, .05 * H); ctx.clip();
    poly([jw(-.1, -.03, .125), jw(.34, -.1, .088), jw(.6, -.1, .055), jw(.69, -.1, .035), jw(.69, -.1, -.035), jw(.6, -.1, -.055), jw(.34, -.1, -.088), jw(-.1, -.03, -.125)], C.mouth || '#7d2430', .7); ctx.restore();
    low(-near);
    poly(hull([jw(.1, -.1, .055), jw(.1, -.1, -.055), jw(.38, -.05, .05), jw(.38, -.05, -.05), jw(.54, -.07, .025), jw(.54, -.07, -.025)]), '#d9707a', .7);
    low(near);
  };
  const crown = () => {      // 정수리~콧등 짙은 색
    const c = C.back || C.mane; if (!c || W) return;
    ctx.save(); ctx.beginPath(); for (const q of [skull, ...brows]) round(ctx, q, .05 * H); ctx.clip();
    poly(both(C.mane ? [[-.2, .02, .16], [-.12, .3, .1], [.2, .27, .09], [.52, .19, 0], [.22, .19, .12], [0, .1, .15]] : [[-.2, .1, .15], [-.12, .3, .1], [.2, .3, .1], [.5, .22, .06], [.7, .15, .035], [.64, .12, .045], [.4, .14, .08], [.1, .13, .14]], hd), c); ctx.restore();
  };
  const face = () => {
    if (W) return;
    if (n > .2) {      // 앞에서 본 주둥이 끝: 입술 선 + 앞니
      const a = hd(.775, -.045, -.062), b = hd(.775, -.045, .062); ctx.strokeStyle = OUT; ctx.lineWidth = 1.9; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      for (const z of [-.03, .03]) { const p = (ds, y) => hd(.78, y, z + ds); poly([p(-.022, -.04), p(.022, -.04), p(0, -.1)], '#fffaf0', .75); }
    }
    for (const sd of [-near, near]) {
      if (!side(sd)) continue;
      // 입 선 + 삐져나온 윗니
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.9; ctx.beginPath();
      LIP.forEach(([x, y, w], i) => { const p = hd(x, y + .004, w * sd); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.stroke();
      for (const [x, l] of [[.24, .05], [.35, .07], [.46, .08], [.57, .075], [.68, .06]]) { const q = lipAt(x); tooth(hd, x, q[0] + .012, q[1] * sd, -l * (open ? 1.25 : 1)); }
    }
    if (n > -.3) for (const sd of [-near, near]) { if (!side(sd) && n < .45) continue; const e = hd(.7, .095, .06 * sd); ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(e[0], e[1], .024 * H, .015 * H, -.5 * near, 0, TAU); ctx.fill(); }
  };
  const eyes = () => {
    for (const sd of [-near, near]) {
      if (!see(sd)) continue;
      const e = hd(.225, .105, .135 * sd), r = .048 * H; ctx.strokeStyle = OUT;
      if (mode === 'dead') { const k = r * .8; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(e[0] - k, e[1] - k); ctx.lineTo(e[0] + k, e[1] + k); ctx.moveTo(e[0] + k, e[1] - k); ctx.lineTo(e[0] - k, e[1] + k); ctx.stroke(); }
      else if (mode === 'dizzy') { ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(e[0], e[1], r * .85, spin * 9, spin * 9 + 4.4); ctx.stroke(); }
      else {
        ctx.beginPath(); ctx.arc(e[0], e[1], r, 0, TAU); ctx.fillStyle = W ? '#fff' : C.iris; ctx.fill(); ctx.lineWidth = 1.7; ctx.stroke();
        const p = hd(.243, .1, .137 * sd); ctx.fillStyle = EYE; ctx.beginPath(); ctx.ellipse(p[0], p[1], r * .34, r * .72, 0, 0, TAU); ctx.fill();
      }
      // 눈을 누르는 눈썹뼈: 눈 윗부분을 덮고 아래 선만 굵게
      const b = [hd(.1, .155, .14 * sd), hd(.36, .1, .125 * sd), hd(.34, .17, .115 * sd), hd(.12, .215, .125 * sd)];
      poly(b, col(C.back ? 'back' : 'body')); ctx.lineWidth = 2.9; ctx.strokeStyle = OUT; ctx.beginPath(); ctx.moveTo(b[0][0], b[0][1]); ctx.lineTo(b[1][0], b[1][1]); ctx.stroke();
    }
  };
  const headAll = () => {
    if (open) mouth();
    jawPart();
    rnd([...brows, skull], col('body'), OL);
  };

  // --- 순서: 먼 것부터 ---
  const bodyAll = () => { merged([...ends, ...parts], col('body')); };
  if (back) {
    headAll(); crown(); eyes(); arm(-near); arm(near); leg(-near); mane(); bodyAll(); if (C.back || C.mane) merged(ends, W ? '#fff' : C.back || C.mane, .01); merged(parts.slice(0, -1), col('body'), .01); marks(); leg(near);
    merged(parts.slice(0, 19), col('body'), OL, 0); // 꼬리는 다리 앞으로
    merged(parts.slice(14, 26), col('body'), 0.01); marks();
  } else if (front) {
    mane(); leg(-near); bodyAll(); marks(); leg(near); arm(-near); arm(near); headAll(); crown(); face(); eyes();
  } else {
    arm(-near); leg(-near); mane(); bodyAll(); headAll();
    merged(parts.slice(-8, -1), col('body'), 0.01);      // 목과 머리 이음매 지우기
    marks();
    crown(); face(); eyes(); leg(near); arm(near);
  }
  ctx.restore();
}
const MANE_END = 10;      // 갈기가 끝나는 등뼈 위치
// 등 줄무늬: [등뼈 위치, 두께, 내려오는 각도]
const STRIPES = [[2.6, .55, 120], [5, .6, 110], [7.6, .62, 100], [10.2, .62, 92], [13, .6, 86], [16, .6, 80], [19, .6, 76], [22, .62, 78], [25, .62, 82]];
