import { OUT, OW, eyes, limb, hand } from './parts.js';
import { K } from '../anim/View.js';

const TAU = Math.PI * 2;
export const ICE = { light: '#dbeaec', mid: '#a3c9d6' };

function fillOut(ctx, color, w = OW) { ctx.lineWidth = w; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = color; ctx.fill(); }   // 외곽선은 바깥 반만 보임

// 얼음 조각: 길쭉한 육각 결정. (x, y) = 가운데, a = 뾰족한 끝이 향하는 화면 각도
export function drawShard(ctx, x, y, len, w, a, white = false, line = OW) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  const f = len * 0.5, b = len * 0.5, h = w * 0.5;
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(f, 0); ctx.lineTo(len * 0.1, h); ctx.lineTo(-b * 0.8, h * 0.75); ctx.lineTo(-b, 0); ctx.lineTo(-b * 0.8, -h * 0.75); ctx.lineTo(len * 0.1, -h); ctx.closePath();
  fillOut(ctx, white ? '#fff' : ICE.mid, line);
  if (!white) {
    ctx.fillStyle = ICE.light; ctx.beginPath(); ctx.moveTo(f, 0); ctx.lineTo(len * 0.1, -h); ctx.lineTo(-b * 0.8, -h * 0.75); ctx.lineTo(-b, 0); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// 기존 사람 유닛과 같은 그림체: 뭉툭한 덩어리, 차분한 색, 점 눈. 장식은 유닛마다 하나만
// 옷: 허리가 들어가지 않은 통짜 겉옷. 폭은 옆모습에서 등 쪽이 조금 더 불룩함
function drawRobe(ctx, H, v, P, col, look) {
  const c = v.c, lean = P.lean, sw = (y) => (y > -0.35 ? (1 + y / 0.35) * 1.4 : 0), b = -0.02 * c;
  const X = (u, y) => (u + lean * -y * 0.95 * c + P.hemX * sw(y)) * H, Y = (y) => (y + lean * -y * 0.95 * v.n * K + P.hemY * sw(y)) * H - P.lift;
  const L = b - 0.2, R = b + 0.2, W = R - L;
  const path = () => {
    ctx.beginPath(); ctx.moveTo(X(-0.115, -0.6), Y(-0.6)); ctx.bezierCurveTo(X(-0.15, -0.5), Y(-0.5), X(b - 0.155, -0.25), Y(-0.25), X(L, -0.05), Y(-0.05));
    for (let i = 0; i < 3; i++) ctx.quadraticCurveTo(X(L + W * (i + 0.5) / 3, 0.035), Y(0.035), X(L + W * (i + 1) / 3, -0.045), Y(-0.045));
    ctx.bezierCurveTo(X(b + 0.155, -0.25), Y(-0.25), X(0.15, -0.5), Y(-0.5), X(0.115, -0.6), Y(-0.6)); ctx.quadraticCurveTo(X(0, -0.65), Y(-0.65), X(-0.115, -0.6), Y(-0.6)); ctx.closePath();
  };
  path(); fillOut(ctx, col('robe'));
  if (look.belt) {
    ctx.save(); path(); ctx.clip(); ctx.beginPath(); ctx.moveTo(X(-0.3, -0.33), Y(-0.33)); ctx.lineTo(X(0.3, -0.33), Y(-0.33));
    ctx.lineWidth = 0.05 * H; ctx.strokeStyle = col('belt'); ctx.stroke(); ctx.restore();
  }
  if (look.fur) {   // 털 깃: 한 덩어리
    const F = 0.17 * H; ctx.save(); ctx.translate(X(0, -0.57), Y(-0.57)); ctx.rotate(lean * c); ctx.beginPath(); ctx.moveTo(-F, 0.03 * H);
    ctx.quadraticCurveTo(-F, -0.1 * H, 0, -0.1 * H); ctx.quadraticCurveTo(F, -0.1 * H, F, 0.03 * H);
    for (const x of [0.33, -0.33, -1]) ctx.quadraticCurveTo((x + 0.33) * F, 0.11 * H, x * F, 0.035 * H);
    ctx.closePath(); fillOut(ctx, col('fur')); ctx.restore();
  }
}
// 팔: 솔져처럼 굵은 선 + 동그란 손
function drawArm(ctx, H, s, h, color, skin) {
  const dx = h.x - s.x, dy = h.y - s.y, l = Math.hypot(dx, dy) || 1, k = Math.max(0, 1 - 0.05 * H / l);
  limb(ctx, { h: s, k: { x: s.x + dx * 0.45, y: s.y + dy * 0.45 + 0.025 * H }, f: { x: s.x + dx * k, y: s.y + dy * k } }, 0.105 * H, color);
  hand(ctx, h, H, skin);
}
// 지팡이: 나무 막대 + 큼직한 얼음 덩이 하나
function drawStaff(ctx, H, bot, top, col, W) {
  ctx.beginPath(); ctx.moveTo(bot.x, bot.y); ctx.lineTo(top.x, top.y);
  ctx.lineWidth = 0.042 * H + OW; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = 0.042 * H; ctx.strokeStyle = col('staff'); ctx.stroke();
  const a = Math.atan2(top.y - bot.y, top.x - bot.x);
  drawShard(ctx, top.x + Math.cos(a) * 0.05 * H, top.y + Math.sin(a) * 0.05 * H, 0.25 * H, 0.14 * H, a, W);
}
// 머리 뒤로 늘어진 머리카락: 끝이 둥근 한 덩어리
function backHair(ctx, H, v, P, col) {
  const h = P.head, x = h.x - 0.055 * v.c * H, w = (0.15 - 0.03 * Math.abs(v.c)) * H, len = 0.33 * H, e = x - 0.03 * v.c * H + P.hemX * 0.6 * H;
  ctx.beginPath(); ctx.moveTo(x - w, h.y); ctx.lineTo(e - w, h.y + len * 0.7); ctx.quadraticCurveTo(e - w, h.y + len, e, h.y + len); ctx.quadraticCurveTo(e + w, h.y + len, e + w, h.y + len * 0.7); ctx.lineTo(x + w, h.y);
  ctx.quadraticCurveTo(x, h.y - 0.2 * H, x - w, h.y); ctx.closePath(); fillOut(ctx, col('hair'));
}
function drawHead(ctx, H, v, P, col, mode, time, W) {
  const h = P.head, r = 0.125 * H, n = v.n, c = v.c, f = v.f;
  ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, TAU); fillOut(ctx, col('skin'));
  ctx.save(); ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, TAU); ctx.clip(); ctx.translate(h.x, h.y); ctx.scale(f * r, r); ctx.beginPath();
  if (n < -0.55) ctx.rect(-1.2, -1.2, 2.4, 2.4);                       // 뒤통수
  else if (Math.abs(c) < 0.45) ctx.rect(-1.2, -1.2, 2.4, 0.85);        // 정면: 이마만 덮음
  else { const b = -0.3 + 0.6 * Math.max(0, -n) - 0.35 * Math.max(0, n); ctx.moveTo(-1.2, -1.2); ctx.lineTo(1.2, -1.2); ctx.lineTo(1.2, -0.4); ctx.lineTo(b + 0.25, -0.35); ctx.quadraticCurveTo(b, -0.3, b, 0.1); ctx.lineTo(b, 1.2); ctx.lineTo(-1.2, 1.2); }
  ctx.closePath(); ctx.fillStyle = col('hair'); ctx.fill(); ctx.restore();
  if (n > -0.35) for (const q of Math.abs(c) < 0.45 ? [-1, 1] : [-f]) {   // 귀 앞으로 내려온 옆머리
    const x = h.x + q * (Math.abs(c) < 0.45 ? 0.115 : 0.035 + 0.06 * Math.max(0, n)) * H, w = 0.04 * H;
    ctx.beginPath(); ctx.moveTo(x - w, h.y - 0.05 * H); ctx.lineTo(x - w, h.y + 0.13 * H); ctx.quadraticCurveTo(x - w * 0.6, h.y + 0.2 * H, x + w * 0.2, h.y + 0.19 * H); ctx.quadraticCurveTo(x + w, h.y + 0.15 * H, x + w, h.y - 0.05 * H); ctx.closePath(); fillOut(ctx, col('hair'), OW * 0.8);
  }
  if (!W && n > -0.55) eyes(ctx, v, { x: h.x + 0.015 * c * H, y: h.y + 0.02 * H }, H, mode, time);
}
// 뭉툭한 고깔모자
function drawHat(ctx, H, v, P, col) {
  const c = v.c, h = P.head, q = -c, sd = 0.05 * (1 - Math.abs(c)), s = P.hemX * 0.4;
  ctx.save(); ctx.translate(h.x - 0.01 * c * H, h.y - 0.075 * H); ctx.rotate((P.headA * 0.8 - 0.06) * c);
  const X = (x) => x * H, Y = (y) => y * H, tx = q * 0.13 + sd - s;
  ctx.beginPath(); ctx.moveTo(X(-0.135), 0); ctx.quadraticCurveTo(X(-0.11), Y(-0.17), X(q * 0.05 - 0.055), Y(-0.24)); ctx.quadraticCurveTo(X(tx - 0.03), Y(-0.32), X(tx), Y(-0.3));
  ctx.quadraticCurveTo(X(tx + 0.045), Y(-0.27), X(q * 0.03 + 0.07), Y(-0.19)); ctx.quadraticCurveTo(X(0.12), Y(-0.12), X(0.135), 0); ctx.closePath(); fillOut(ctx, col('hat'));
  ctx.save(); ctx.clip(); ctx.beginPath(); ctx.moveTo(X(-0.2), Y(-0.045)); ctx.lineTo(X(0.2), Y(-0.045)); ctx.lineWidth = 0.05 * H; ctx.strokeStyle = col('band'); ctx.stroke(); ctx.restore();
  ctx.beginPath(); ctx.ellipse(0, 0, 0.225 * H, (0.032 + 0.014 * Math.abs(v.n)) * H, 0, 0, TAU); fillOut(ctx, col('hat'));
  ctx.restore();
}
// 얼음 왕관: 굵은 가시 셋이 붙은 한 덩어리
function drawCrown(ctx, H, v, P, W) {
  const c = v.c, h = P.head; ctx.save(); ctx.translate(h.x, h.y - 0.055 * H); ctx.rotate((P.headA * 0.8 - 0.05) * c); ctx.lineJoin = 'round';
  ctx.beginPath(); for (const [x, y] of [[-0.135, 0.01], [-0.165, -0.14], [-0.075, -0.09], [0, -0.23], [0.075, -0.09], [0.165, -0.14], [0.135, 0.01]]) ctx.lineTo(x * H, y * H); ctx.quadraticCurveTo(0, 0.035 * H, -0.135 * H, 0.01 * H); ctx.closePath();
  fillOut(ctx, W ? '#fff' : ICE.mid); if (!W) { ctx.fillStyle = ICE.light; ctx.beginPath(); ctx.moveTo(0, -0.23 * H); ctx.lineTo(-0.075 * H, -0.09 * H); ctx.lineTo(0, 0.02 * H); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
// 털두건: 두건 한 덩어리 + 얼굴 둘레의 털 고리
function drawHood(ctx, H, v, P, col, mode, time, W) {
  const h = P.head, c = v.c, r = 0.165 * H, back = v.n < -0.35;
  ctx.beginPath(); ctx.arc(h.x - 0.025 * c * H, h.y - 0.01 * H, r, 0, TAU); fillOut(ctx, col('hat'));
  if (back) return;
  const q = v.p(0.05 * H, 0, 0), x = h.x + q.x, w = (0.105 + 0.035 * (1 - Math.abs(c))) * H, y = h.y + 0.015 * H;
  ctx.beginPath(); ctx.ellipse(x, y, w, 0.14 * H, 0, 0, TAU); fillOut(ctx, col('fur'));
  ctx.beginPath(); ctx.ellipse(x + 0.012 * c * H, y, w * 0.7, 0.095 * H, 0, 0, TAU); ctx.fillStyle = col('skin'); ctx.fill();
  if (!W) eyes(ctx, v, { x: x - 0.012 * c * H, y: y - 0.005 * H }, H * 0.92, mode, time);
}

// 전체. o: { white, mode('' | 'dead' | 'dizzy'), time, look }
export function drawIceWitch(ctx, H, v, P, col, o) {
  const { look, time } = o, W = o.white, back = v.n < -0.35, front = v.n > 0.5, even = Math.abs(v.c) < 0.45, rNear = v.c >= 0;
  const right = (far) => { if (look.staff) drawStaff(ctx, H, P.bot, P.top, col, W); drawArm(ctx, H, P.shR, P.R, col(far ? 'robeFar' : 'sleeve'), col('skin')); };
  const left = (far) => drawArm(ctx, H, P.shL, P.L, col(far ? 'robeFar' : 'sleeve'), col('skin'));
  if (!back && !look.hood) backHair(ctx, H, v, P, col);
  if (back) { if (even) { right(true); left(true); } else if (rNear) left(true); else right(true); }
  else if (!front) { if (rNear) left(true); else right(true); }
  drawRobe(ctx, H, v, P, col, look);
  if (look.hood) drawHood(ctx, H, v, P, col, o.mode, time, W);
  else {
    drawHead(ctx, H, v, P, col, o.mode, time, W);
    if (back) backHair(ctx, H, v, P, col);
    if (look.hat) drawHat(ctx, H, v, P, col); else drawCrown(ctx, H, v, P, W);
  }
  if (front) { left(false); right(false); }
  else if (!back || !even) { if (rNear) right(false); else left(false); }
}
// 바닥에 남는 머리 장식
export function drawHatProp(ctx, p, x, y) {
  const H = p.size, v = { c: p.dir, n: 0, f: p.dir };
  p.rot *= p.z > 0 ? 1 : 0.8;   // 멈추면 바로 앉음
  ctx.globalAlpha = 1; ctx.save(); ctx.translate(x, y - 0.02 * H); ctx.rotate(p.rot); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const P = { head: { x: 0.01 * v.c * H, y: 0.07 * H }, headA: 0.08, hemX: 0 };
  if (p.look.hat) drawHat(ctx, H, v, P, (k) => p.colors[k]); else drawCrown(ctx, H, v, P, false);
  ctx.restore();
}
