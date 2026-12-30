import { nativeRandom } from '../core/rng.js';
import { OUT } from '../units/parts.js';
// 돌조각 (골렘·바위): 각진 조각이 튀어 바닥에 잠시 남음. 그림 전용이라 nativeRandom만 씀
const R = (a, b) => a + nativeRandom() * (b - a);
export function rubble(P, x, y, z, n, power, colors) {
  for (let i = 0; i < n; i++) {
    const a = R(0, 6.283), s = R(30, 120) * power, moss = nativeRandom() < 0.22;
    P.spawn({ kind: 'custom', drawFn: drawChip, x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 3, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.45, vz: R(60, 190) * power,
      gravity: 760, bounce: 0.3, rot: R(0, 6), rotVel: R(-9, 9), size: R(2.6, 5.6) * (0.7 + 0.3 * power), maxLife: R(0.9, 1.7), color: moss ? colors.moss : colors.stone[i % 3], layer: 'ground' });
  }
}
function drawChip(ctx, p, x, y, t) {
  const c = Math.cos(p.rot), s = Math.sin(p.rot), r = p.size;
  ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
  ctx.beginPath();
  for (const [a, b] of CHIP) { const u = a * r, v = b * r; ctx.lineTo(x + u * c - v * s, y - r * 0.4 + (u * s + v * c) * 0.85); }
  ctx.closePath(); ctx.fillStyle = p.color; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = OUT; ctx.stroke();
}
const CHIP = [[-1, -0.2], [-0.3, -0.85], [0.75, -0.6], [1, 0.3], [0.1, 0.85], [-0.8, 0.55]];
// 도발당한 적 머리 위 표시: 짧은 빗금 셋이 톡 튀었다 사라짐
export function angerMark(P, u) {
  P.spawn({ kind: 'custom', drawFn: drawAnger, x: u.x, y: u.y + 0.01, z: (u.H || u.def.height) * 1.12, follow: u, size: 6, maxLife: 0.75, layer: 'top' });
}
function drawAnger(ctx, p, x, y, t) {
  const u = p.follow; if (!u || !u.alive) return;
  x = u.drawX ?? u.x; y = (u.drawY ?? u.y) - p.z - (u.alt || 0);
  const k = t < 0.15 ? t / 0.15 : t > 0.7 ? (1 - t) / 0.3 : 1;
  ctx.globalAlpha = k; ctx.lineCap = 'round';
  for (const [w, c] of [[5, OUT], [2.4, '#ff8a3c']]) {
    ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath();
    for (const a of [-2.2, -1.571, -0.94]) { ctx.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3); ctx.lineTo(x + Math.cos(a) * (4 + 6 * k), y + Math.sin(a) * (4 + 6 * k)); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
