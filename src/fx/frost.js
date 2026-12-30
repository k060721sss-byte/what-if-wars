import { nativeRandom } from '../core/rng.js';
import { EYE, OUT } from '../units/parts.js';
import { ICE, drawShard } from '../units/iceArt.js';
import { GhostCtx, glow } from './wraith.js';

// 얼음 효과 그리기: 언 유닛은 원래 유닛의 draw를 색만 푸르게 바꾸는 가짜 ctx로 그림 (유닛마다 새로 그릴 필요 없음)
export const FROST = '150,225,255';
const R = (a, b) => a + nativeRandom() * (b - a), TAU = Math.PI * 2;
const LO = [58, 128, 176], HI = [232, 250, 255], STEPS = 5;
const MAPS = Array.from({ length: STEPS + 1 }, () => new Map());

// 색 v를 얼음빛으로 k(0~1)만큼 섞음
function icy(v, k) {
  if (typeof v !== 'string') return v;
  const map = MAPS[Math.round(k * STEPS)], old = map.get(v);
  if (old) return old;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
  if (!m || v === OUT || v === EYE) return v;
  const c = [1, 2, 3].map((i) => parseInt(m[i], 16)), l = Math.pow((c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255, 0.7);
  const o = `rgb(${c.map((a, i) => Math.round(a + (LO[i] + (HI[i] - LO[i]) * l - a) * k))})`;
  if (map.size < 3000) map.set(v, o);
  return o;
}
class IceCtx extends GhostCtx {
  constructor() { super(null); this.ghost = false; this.k = 0; }
  get fillStyle() { return this.c.fillStyle; }
  set fillStyle(v) { this.c.fillStyle = icy(v, this.k); }
  get strokeStyle() { return this.c.strokeStyle; }
  set strokeStyle(v) { this.c.strokeStyle = icy(v, this.k); }
  fill(p, r) { if (r !== undefined) this.c.fill(p, r); else if (p !== undefined) this.c.fill(p); else this.c.fill(); }
}
const IC = new IceCtx();
// 푸르게 물들인 ctx로 fn을 부름. k 0~1. 언 티라노가 언 유닛을 물고 있으면 안에서 또 불리므로, 겹치면 원래 ctx를 쓰고 끝나면 되돌림
export function iced(ctx, k, fn) {
  const c0 = IC.c, k0 = IC.k;
  IC.c = ctx === IC ? c0 : ctx; IC.k = Math.round(Math.min(1, k) * STEPS) / STEPS;
  try { fn(IC); } finally { IC.c = c0; IC.k = k0; }
}

// 발밑에 돋은 얼음 결정 (느려진 정도 k만큼 자람). front면 몸 앞쪽 것만
const GROW = [[-0.95, -0.25, 0.7], [0.9, -0.2, 0.8], [-0.5, 0.3, 1], [0.55, 0.34, 0.85], [0.05, 0.42, 0.7]];
export function drawFrostFeet(ctx, u, x, y, k, front) {
  const r = u.radius * 1.15, s = Math.min(1, k * 1.2), h = (0.18 * (u.H || u.def.height) + 6) * s;
  for (const [dx, dy, q] of GROW) if (dy > 0 === front) {
    const len = h * q, a = -Math.PI / 2 + dx * 0.4;
    drawShard(ctx, x + dx * r + Math.cos(a) * len * 0.3, y + dy * r * 0.6 + Math.sin(a) * len * 0.3, len, len * 0.42, a, false, 2);
  }
}

// ---- 파티클 ----
function drawChip(ctx, p, x, y, t) {
  ctx.globalAlpha = t > 0.65 ? (1 - t) / 0.35 : 1;
  drawShard(ctx, x, y - p.size * 0.3, p.size * 2.2, p.size * 1.1, p.rot, false, 1.8);
}
function drawMist(ctx, p, x, y, t) { ctx.globalAlpha = 1; glow(ctx, x, y, p.size * (0.6 + t), Math.sin(Math.min(1, t * 1.2 + 0.15) * Math.PI) * 0.6, FROST); }
function drawSnow(ctx, p, x, y, t) { ctx.globalAlpha = (1 - t) * 0.95; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#7cc4e4'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x, y, p.size, 0, TAU); ctx.fill(); ctx.stroke(); }
function drawPatch(ctx, p, x, y, t) {   // 지나간 자리에 남는 살얼음
  ctx.globalAlpha = 0.5 * (1 - t) * Math.min(1, t * 12); ctx.fillStyle = '#c4ebf8'; ctx.beginPath(); ctx.ellipse(x, y, p.size, p.size * 0.36, 0, 0, TAU); ctx.fill();
}
function drawRing(ctx, p, x, y, t) {   // 서리 폭발: 바닥을 훑는 고리 + 밖으로 솟는 얼음 가시
  const e = 1 - (1 - t) ** 3, r = p.size * (0.2 + 0.8 * e), k = 1 - t;
  ctx.globalAlpha = 1; glow(ctx, x, y, r * 1.2, 0.7 * k, FROST, r * 0.5);
  ctx.globalAlpha = 0.85 * k; ctx.strokeStyle = '#8fdcf6'; ctx.lineWidth = 6 * k + 1; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.42, 0, 0, TAU); ctx.stroke();
  const grow = Math.sin(Math.min(1, t * 1.5) * Math.PI);
  if (p.spikes && grow > 0.05) for (let i = 0; i < p.spikes; i++) {
    const a = i / p.spikes * TAU + 0.2, c = Math.cos(a), s = Math.sin(a), l = p.size * (i % 2 ? 0.3 : 0.42) * grow, d = p.size * 0.78, q = Math.atan2(-1, c * 0.9);
    ctx.globalAlpha = Math.min(1, grow * 2); drawShard(ctx, x + c * d + Math.cos(q) * l * 0.35, y + s * d * 0.42 + Math.sin(q) * l * 0.35, l, l * 0.34, q, false, 2.2);
  }
}
export function chips(P, x, y, z, n, power, size = 4) {
  for (let i = 0; i < n; i++) {
    const a = R(0, TAU), s = R(40, 150) * power;
    P.spawn({ kind: 'custom', drawFn: drawChip, x: x + Math.cos(a) * 3, y: y + Math.sin(a) * 2 + 0.01, z: z * R(0.3, 1.1), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.4, vz: R(50, 170) * power,
      gravity: 700, bounce: 0.3, rot: R(0, TAU), rotVel: R(-10, 10), size: size * R(0.6, 1.2), maxLife: R(0.6, 1.2), layer: 'ground' });
  }
}
export function mist(P, x, y, z, n, size) {
  for (let i = 0; i < n; i++) P.spawn({ kind: 'custom', drawFn: drawMist, x: x + R(-0.5, 0.5) * size, y: y + 0.02, z: z + R(-0.4, 0.4) * size, vx: R(-30, 30), vy: R(-8, 8), vz: R(-4, 22), drag: 2, size: size * R(0.7, 1.2), maxLife: R(0.4, 0.8) });
}
export function snow(P, x, y, z, vx = 0, vy = 0) {
  P.spawn({ kind: 'custom', drawFn: drawSnow, x, y: y + 0.01, z, vx: vx + R(-14, 14), vy: vy + R(-5, 5), vz: R(-16, 12), gravity: 40, bounce: 0, drag: 1.4, size: R(0.9, 1.9), maxLife: R(0.5, 1) });
}
export function icePatch(P, x, y, r) { P.spawn({ kind: 'custom', drawFn: drawPatch, x, y, size: r, maxLife: 1.5, layer: 'ground' }); }
export function frostRing(P, x, y, r, spikes = 0) { P.spawn({ kind: 'custom', drawFn: drawRing, x, y: y + 0.5, size: r, spikes, maxLife: spikes ? 0.6 : 0.4, layer: 'ground' }); }
