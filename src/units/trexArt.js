import { OUT, EYE } from './parts.js';
import { K } from '../anim/View.js';
import { clamp, lerp } from '../anim/Ease.js';

// 티라노 그림. 드래곤(Dragon.js)과 같은 구성: 꼬리·몸통·목·머리·다리를 모두 마디 사슬(굵기가 변하는 캡슐)로 잇고,
//  바깥은 한 실루엣으로 합친 뒤 마디마다 가는 윤곽선 + 홀수 마디를 어둡게 → 비늘판 느낌. 등 돌기와 크림색 휜 발톱도 같은 방식.
//  단위는 H(골반 높이). x = 앞, h = 위, s = 오른쪽 옆 → View로 눌러 어느 방향이든 그림
const TAU = Math.PI * 2;
const D = Math.PI / 180;
const DEPTH = 0.8;                     // 몸이 길어 앞뒤 깊이는 조금 덜 누름
const LW = 2.9, LW2 = 1.25;            // 바깥 외곽선(반만 보임), 마디 선

// 자세 숫자: pitch 몸 세움(도), hy 골반 높이 변화, tail 꼬리 뿌리 각도(도, + = 위), curl 마디마다 더 휨(도), sway 옆으로 휨(도),
//  neck 목 각도(도), reach 목 내밈, head 고개(도), jaw 입 벌림(도), Nx·Nl·Na / Fx·Fl·Fa 오른발·왼발 앞뒤·들림·발목(도), arm 팔 내밈(도)
export const STAND = { pitch: 5, hy: 0, tail: -9, curl: 5, sway: 0, neck: 56, reach: 0, head: -5, jaw: 5, Nx: -.08, Nl: 0, Na: 0, Fx: .28, Fl: 0, Fa: 0, arm: 0 };

const HIP = .95, LS = .2, L1 = .47, L2 = .46, FOOT = .3;
const TAIL_R = [.285, .245, .205, .162, .12, .08, .04], TL = .27;
const LEG_R = [.275, .16, .1, .085, .072];
// 머리 마디 (머리 좌표: u = 주둥이 쪽, w = 위)
const SKULL = [[-.02, .03, .215], [.22, .07, .205], [.42, .045, .165], [.65, .02, .135]];
const JAW = [[.0, -.11, .165], [.32, -.18, .11], [.6, -.155, .078]];

export function trexRig(P, v, H) {
  const c = v.c, n = v.n, lat = Math.min(1, Math.abs(n) * 1.25);
  const put = (x, h, s = 0, r = 0) => ({ x: (x * c - s * n) * H, y: (-h + (x * n * DEPTH + s * c) * K) * H, r: r * H });
  const hip = HIP + P.hy, cp = Math.cos(P.pitch * D), sp = Math.sin(P.pitch * D), tb = (x, h) => [x * cp - h * sp, hip + x * sp + h * cp];
  const J = (q, r, a = 0, s = 0) => { const o = put(q[0], q[1], s, r); o.p = q; o.R = r; o.a = a; o.s = s; return o; };
  const spine = [J(tb(-.08, 0), .35, P.pitch), J(tb(.22, -.02), .37, P.pitch), J(tb(.52, .03), .335, P.pitch)];
  // 꼬리: 엉덩이에서 뒤로
  let q = tb(-.16, .02), a = P.tail - P.pitch * .4, w = 0, s = 0; const tail = [J(q, .32, 180 - a)];
  for (const r of TAIL_R) { q = [q[0] - Math.cos(a * D) * Math.cos(w * D) * TL, q[1] + Math.sin(a * D) * TL]; s += Math.sin(w * D) * TL; tail.push(J(q, r, 180 - a, s)); a += P.curl; w += P.sway; }
  // 목: 가슴에서 S자로
  q = tb(.6, .1); const neck = [J(q, .29, P.neck * .6)];
  for (const [k, l, r] of [[.6, .19, .26], [1, .18, .235], [1.05, .17, .215]]) { const an = P.neck * k + P.pitch * .3, L = l + P.reach / 3; q = [q[0] + Math.cos(an * D) * L, q[1] + Math.sin(an * D) * L]; neck.push(J(q, r, an)); }
  // 머리·턱
  const ha = P.head * D, hc = Math.cos(ha), hs = Math.sin(ha), at = (u, h) => [q[0] + .05 + u * hc - h * hs, q[1] + .06 + u * hs + h * hc];
  const jc = Math.cos(P.jaw * D), js = Math.sin(P.jaw * D), jt = (u, h) => at(u * jc + h * js, -u * js + h * jc);
  const hd = (u, h, sd = 0) => { const p = at(u, h); return put(p[0], p[1], sd * lat); }, jw = (u, h, sd = 0) => { const p = jt(u, h); return put(p[0], p[1], sd * lat); };
  const skull = SKULL.map(([u, h, r]) => J(at(u, h), r, P.head)), jaw = JAW.map(([u, h, r]) => J(jt(u, h), r, P.head - P.jaw));
  // 다리: 엉덩이 → 무릎(앞으로) → 발목 → 발볼 → 발끝
  const leg = (sd) => {
    const [fx, fl, fa] = sd > 0 ? [P.Nx, P.Nl, P.Na] : [P.Fx, P.Fl, P.Fa], o = tb(-.04, -.06), S = sd * LS, an = (120 + fa) * D, ta = fa * .85 * D;
    const B = [fx, .075 + fl], A = [B[0] + Math.cos(an) * FOOT, B[1] + Math.sin(an) * FOOT], T = [B[0] + Math.cos(ta) * .17, Math.max(B[1] - .005 + Math.sin(ta) * .17, .065)];
    const dx = A[0] - o[0], dh = A[1] - o[1], d = clamp(Math.hypot(dx, dh), .1, L1 + L2 - .01), b = (L1 * L1 + d * d - L2 * L2) / (2 * d), g = Math.sqrt(Math.max(0, L1 * L1 - b * b)), ux = dx / d, uh = dh / d;
    const js2 = [o, [o[0] + ux * b - uh * g, o[1] + uh * b + ux * g], A, B, T].map((p, i) => J(p, LEG_R[i], 0, S * (i ? 1.12 : 1)));
    js2.ta = ta; return js2;
  };
  const arm = (sd) => {
    const near = sd * c >= 0, S = sd * .24, o = tb(near ? .6 : .68, near ? -.13 : -.2), a1 = (-112 + P.arm + P.pitch) * D, b1 = (-16 + P.arm * 1.2 + P.pitch) * D;
    const e = [o[0] + Math.cos(a1) * .16, o[1] + Math.sin(a1) * .16], h = [e[0] + Math.cos(b1) * .14, e[1] + Math.sin(b1) * .14];
    const r = [J(o, .08, 0, S), J(e, .06, 0, S * 1.1), J(h, .048, 0, S * 1.05)]; r.b = b1; return r;
  };
  return { put, spine, tail, neck, skull, jaw, hd, jw, leg, arm, lat };
}

// 두 관절을 잇는 캡슐 (굵기가 변함)
function cap(ctx, p, q, k = 1) {
  const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1e-6, r0 = p.r * k, r1 = q.r * k, a = Math.atan2(dy, dx), b = Math.acos(clamp((r0 - r1) / L, -1, 1));
  ctx.moveTo(p.x + Math.cos(a + b) * r0, p.y + Math.sin(a + b) * r0);
  ctx.arc(p.x, p.y, r0, a + b, a + TAU - b); ctx.arc(q.x, q.y, r1, a - b, a + b); ctx.closePath();
}
const mix = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

// P: 자세, v: 보는 방향, C: 색, W: 흰 깜빡임, mode: '' | 'dead' | 'dizzy', spin: 어지러운 눈 회전
export function drawTrex(ctx, P, v, H, C, W = false, mode = '', spin = 0) {
  const R = trexRig(P, v, H), { spine, tail, neck, skull, jaw, hd, jw, put, lat } = R, n = v.n, near = v.c >= 0 ? 1 : -1, front = n > .25, back = n < -.25;
  const col = (k) => (W ? '#fff' : C[k]), farC = col(lat > .6 ? 'body' : 'far');
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const chains = (list) => { ctx.beginPath(); for (const j of list) for (let i = 0; i < j.length - 1; i++) cap(ctx, j[i], j[i + 1]); };
  const merged = (list, c, lw = LW) => { chains(list); ctx.strokeStyle = OUT; ctx.lineWidth = lw; ctx.stroke(); ctx.fillStyle = c; ctx.fill('nonzero'); };
  // 마디판: 홀수 마디는 어둡게. up = 끝 쪽 마디가 위로 (끝이 보는 사람 쪽일 때)
  const plates = (j, c, up = false, dark = 'plate') => {
    for (let q = j.length - 2; q >= 0; q--) {
      const i = up ? j.length - 2 - q : q;
      ctx.beginPath(); cap(ctx, j[i], j[i + 1], .97); ctx.fillStyle = c; ctx.fill();
      if (i % 2 && !W) { ctx.fillStyle = dark === 'plate' ? C.plate : 'rgba(0,0,0,.1)'; ctx.fill(); }
      ctx.lineWidth = LW2; ctx.strokeStyle = OUT; ctx.stroke();
    }
  };
  const poly = (q, c, lw = LW2) => { ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y); for (let i = 1; i < q.length; i++) ctx.lineTo(q[i].x, q[i].y); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke(); } };
  // 등 돌기: 마디마다 등 쪽으로 난 세모 (드래곤보다 낮고 뒤로 누움). 깃털이면 넓은 깃 두 장이 뒤로 누움
  const ridge = (js, dir) => {
    const m = Math.max(.6, Math.abs(v.c));
    for (const j of js) for (const [o, k] of C.feather ? [[-.07, .85], [.05, 1]] : [[0, 1]]) {
      const a = (j.a + 90 * dir) * D, ux = Math.cos(a), uh = Math.sin(a), bx = -Math.abs(uh), bh = ux * Math.sign(uh);      // u = 등 쪽, b = 꼬리 쪽
      const f = (up, bk) => put(j.p[0] + ux * up + bx * bk, j.p[1] + uh * up + bh * bk, j.s);
      const sz = C.feather ? .05 + j.R * .42 : Math.max(.05, j.R * .3), r0 = j.R * .93;
      if (!C.feather) { poly([f(r0, -sz * .8 * m), f(r0 + sz * 1.3, sz * .55), f(r0, sz * .8 * m)], col('spike')); continue; }
      const A = f(r0, o - sz * .55 * m), B = f(r0 + sz * 1.15 * k, o + sz * 1.5 * k), E = f(r0 - .02, o + sz * .75 * m), q1 = f(r0 + sz * 1.05 * k, o + sz * .3), q2 = f(r0 + sz * .3, o + sz * 1.2 * k);
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.quadraticCurveTo(q1.x, q1.y, B.x, B.y); ctx.quadraticCurveTo(q2.x, q2.y, E.x, E.y); ctx.closePath(); ctx.fillStyle = col('spike'); ctx.fill(); ctx.lineWidth = LW2; ctx.strokeStyle = OUT; ctx.stroke();
    }
  };
  // 휜 발톱 (드래곤과 같은 모양)
  const claw = (b, t, w, dim) => {
    const dx = t.x - b.x, dy = t.y - b.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w * H, ny = dx / l * w * H;
    ctx.beginPath(); ctx.moveTo(b.x - nx, b.y - ny); ctx.quadraticCurveTo(b.x + dx * .65 - nx * 1.1, b.y + dy * .4 - ny * 1.1, t.x, t.y); ctx.quadraticCurveTo(b.x + dx * .4 + nx * .7, b.y + dy * .45 + ny * .7, b.x + nx, b.y + ny); ctx.closePath();
    ctx.fillStyle = col('claw'); ctx.fill(); if (dim && !W) { ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fill(); } ctx.lineWidth = LW2; ctx.strokeStyle = OUT; ctx.stroke();
  };
  const foot = (j, sd) => {
    const T = j[4], B = j[3], ta = j.ta, ct = Math.cos(ta), st = Math.sin(ta);
    for (const [z, k] of [[-near, .8], [0, 1.1], [near, 1]]) {
      const s = j[4].s + z * .062, x = T.p[0] + ct * (z ? .02 : .045), h = Math.max(T.p[1] + st * .03, .05);
      claw(put(x, h, s), put(x + ct * .125 * k + st * .03, Math.max(h + st * .125 * k - .045 * ct, .0), s + z * .03), .036 * k, z === -near);
    }
  };
  const leg = (sd) => { const j = R.leg(sd), c = sd === near ? col('body') : farC; merged([j], c, sd === near ? LW : LW * .85); foot(j, sd); plates(j, c, false, 'soft'); };
  const arm = (sd) => {
    const j = R.arm(sd), c = sd === near ? col('body') : farC, h = j[2];
    for (const g of [-48, -4]) { const b = j.b + g * D; claw(put(h.p[0] + Math.cos(b) * .02, h.p[1] + Math.sin(b) * .02, h.s), put(h.p[0] + Math.cos(b) * .13, h.p[1] + Math.sin(b) * .13 - .012, h.s), .026); }
    merged([j], c, LW * .75); plates(j, c, false, 'soft');
  };
  const drawTail = () => { merged([tail], col('body')); plates(tail, col('body'), back); ridge(tail.slice(1, -1).reverse(), -1); };

  // --- 머리: 턱 → 입안 → 위턱 → 이빨·눈 ---
  const sides = n > .5 ? [-near, near] : [near], open = P.jaw > 8;
  const tooth = (f, u, h, sd, len, w = .034) => poly([f(u - w, h, sd), f(u + .006, h + len, sd), f(u + w, h, sd)], W ? '#fff' : '#fbf6e8', 1);
  const drawHead = () => {
    const wAt = (u) => lerp(.17, .085, clamp(u / .62, 0, 1));
    if (open) {
      const m = [hd(.0, -.02), hd(.6, -.06), jw(.5, -.1), jw(.0, -.1)], b = mix(mix(m[1], m[2], .5), m[0], .3);
      ctx.beginPath(); ctx.moveTo(m[0].x, m[0].y); ctx.lineTo(m[1].x, m[1].y); ctx.quadraticCurveTo(b.x, b.y, m[2].x, m[2].y); ctx.lineTo(m[3].x, m[3].y); ctx.closePath(); ctx.fillStyle = W ? '#fff' : '#7d2430'; ctx.fill(); ctx.lineWidth = LW2; ctx.strokeStyle = OUT; ctx.stroke();
    }
    merged([jaw], col('jaw'));
    if (open && n > -.5) {
      if (!W) { ctx.beginPath(); cap(ctx, { ...jw(.12, -.02), r: .05 * H }, { ...jw(.42, -.055), r: .035 * H }); ctx.fillStyle = '#d9707a'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = OUT; ctx.stroke(); merged([jaw], col('jaw'), .01); }
      for (const sd of sides) for (const u of [.28, .38, .48, .58]) tooth(jw, u, lerp(-.07, -.085, (u - .28) / .3), wAt(u) * sd * .8, .085, .03);
    }
    // 위턱
    merged([skull], col('body'), front || back ? LW : LW2 * 2);      // 옆모습에선 목과 한 실루엣이라 이음 선만 가늘게
    if (!W) { ctx.beginPath(); cap(ctx, skull[2], skull[3], .985); ctx.fillStyle = 'rgba(0,0,0,.1)'; ctx.fill(); }      // 주둥이 판
    if (n > -.55) {
      if (n > .3) for (const z of [-.05, .045]) poly([hd(.74, -.075, z - .03), hd(.75, -.16, z), hd(.74, -.075, z + .03)], W ? '#fff' : '#fbf6e8', 1);      // 앞니
      for (const sd of sides) {
        if (sd * v.c + .16 * n > .02) for (const [u, l] of [[.18, .08], [.29, .1], [.4, .105], [.51, .1], [.62, .08]]) tooth(hd, u, lerp(-.13, -.095, (u - .18) / .44), wAt(u) * sd * .9, -l);
        const e = hd(.69, .065, .055 * sd); ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(e.x, e.y, .024 * H, .014 * H, -.5 * near, 0, TAU); ctx.fill();
      }
    }
    if (n > -.85) { ctx.save(); chains([skull]); ctx.clip('nonzero'); for (const sd of sides) eye(sd); ctx.restore(); }      // 저쪽 눈은 머리 밖으로 안 나감
  };
  const eye = (sd) => {
    const e = hd(.19, .115, .16 * sd), t = hd(.4, .1, .13 * sd), an = Math.atan2(t.y - e.y, t.x - e.x), r = .056 * H;
    ctx.strokeStyle = OUT;
    if (mode === 'dead') { ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(e.x - r, e.y); ctx.quadraticCurveTo(e.x, e.y + r * .7, e.x + r, e.y); ctx.stroke(); return; }
    if (mode === 'dizzy') { ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(e.x, e.y, r * .8, spin * 9, spin * 9 + 4.4); ctx.stroke(); return; }
    ctx.beginPath(); ctx.ellipse(e.x, e.y, r, r * .78, an, 0, TAU); ctx.fillStyle = col('eye'); ctx.fill(); ctx.lineWidth = LW2; ctx.stroke();
    const p = mix(e, t, .07); ctx.fillStyle = EYE; ctx.beginPath(); ctx.ellipse(p.x, p.y, r * .24, r * .62, an, 0, TAU); ctx.fill();
    const a = hd(.06, .215, .14 * sd), b = hd(.35, .115, .12 * sd); ctx.lineWidth = .042 * H; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();   // 굵은 눈썹뼈
  };

  // --- 순서: 먼 것부터 ---
  const nk = neck.slice(1, -1);
  if (front) {
    drawTail(); leg(-near);
    merged([spine], col('body')); plates(spine, col('body'), true); ridge(spine.slice(0, 2), 1);
    leg(near); arm(-near); ridge(nk, 1);
    merged([neck], col('body')); plates(neck, col('body'), true); arm(near); drawHead();
  } else if (back) {
    drawHead(); arm(-near); arm(near); merged([neck], col('body')); plates(neck, col('body')); ridge(nk.slice().reverse(), 1);
    leg(-near); merged([spine], col('body')); plates(spine, col('body')); ridge(spine.slice().reverse(), 1);
    leg(near); drawTail();
  } else {
    arm(-near); leg(-near);
    merged([skull], col('body'), LW + 1.2); merged([tail, spine, neck, skull], col('body'));
    plates(tail, col('body')); plates(neck, col('body')); plates(spine, col('body'));
    ridge(tail.slice(1, -1).reverse(), -1); ridge(spine, 1); ridge(nk, 1);
    drawHead(); leg(near); arm(near);
  }
  ctx.restore();
}
