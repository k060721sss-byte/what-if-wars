import { nativeRandom } from './rng.js';
import * as FX from '../fx/effects.js';

// 출혈 (검치호 송곳니, 티라노 이빨)
//  - 물릴 때마다 상처가 겹침 (최대 MAX). TIME초 동안 피를 흘리고, 다시 물리면 시간이 처음부터
//  - 피해는 상대 최대 체력에 비례 → 체력 많은 큰 유닛일수록 아픔. 방어력(armor)과 상관없음
//  - 재질: 돌(def.stone)·악령은 피가 없어 안 걸림. def.bleedK = 덜 흘리는 유닛 (드래곤 비늘)
const TIME = 5, MAX = 5, PCT = 0.0045, FLAT = 0.8;   // 지속(초) / 상처 수 한도 / 상처 하나가 1초에 깎는 비율·고정 피해
const V = (a, b) => a + nativeRandom() * (b - a);     // 핏방울 전용 난수 (전투 결과에 영향 X)

export const canBleed = (o) => o.alive && !o.wraith && !o.def.stone;
export function bleed(o, n = 1) {
  if (!canBleed(o)) return;
  o.wounds = Math.min(MAX, (o.bleedT > 0 ? o.wounds : 0) + n); o.bleedT = TIME;
}
// 매 프레임 (World.update)
export function bleedTick(u, dt) {
  u.bleedT -= dt;
  if (!u.alive || u.wraith) { u.bleedT = 0; return; }
  u.hp -= u.wounds * (FLAT + PCT * u.maxHp) * (u.def.bleedK ?? 1) * dt;
  if ((u.bleedShow = (u.bleedShow || 0) - dt) <= 0) { u.bleedShow = 0.3; u.showHp(); }
  if (u.hp <= 0) { if (u.airborne || u.rideOn) u.hp = 1; else { u.die(-u.facing, 0.3); return; } }   // 물려 있거나 매달린 동안엔 땅에 닿은 뒤 쓰러짐
  const P = u.world.particles, H = u.H || u.def.height;
  if (P.count < 1100 && nativeRandom() < dt * (2 + 2.2 * u.wounds)) drop(P, u.x + V(-0.3, 0.3) * H, u.y + V(-2, 2), (u.alt || 0) + V(0.3, 0.75) * H, u.vx * 0.3, H);
}
function drop(P, x, y, z, vx, H) {
  P.spawn({ kind: 'custom', drawFn: drawDrop, x, y, z, vx: vx + V(-14, 14), vy: V(-6, 6), vz: V(0, 40), gravity: 620, bounce: 0, landK: 0, size: V(1.5, 2.3) * (0.8 + H / 220), maxLife: V(1.6, 2.6), layer: 'ground' });
}
// 물리는 순간 튀는 핏방울
export function spurt(P, x, y, z, n = 6, H = 60) {
  for (let i = 0; i < n; i++) P.spawn({ kind: 'custom', drawFn: drawDrop, x, y, z, vx: V(-110, 110), vy: V(-30, 30), vz: V(40, 170), gravity: 620, bounce: 0, landK: 0, size: V(1.5, 2.8) * (0.8 + H / 220), maxLife: V(1.2, 2.2), layer: 'top' });
}
function drawDrop(ctx, p, x, y, t) {
  ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 0.9; ctx.fillStyle = '#b3262e'; ctx.beginPath();
  if (p.z <= 0.5) ctx.ellipse(x, y, p.size * 1.7, p.size * 0.7, 0, 0, Math.PI * 2); else ctx.ellipse(x, y, p.size * 0.85, p.size * 1.25, 0, 0, Math.PI * 2);
  ctx.fill();
}
// 이빨이 돌에 부딪힘: 돌조각이 튀고 이빨이 튕김
export function clink(P, x, y, z) {
  for (let i = 0; i < 6; i++) P.spawn({ kind: 'pebble', x, y, z, vx: V(-110, 110), vy: V(-20, 20), vz: V(40, 150), gravity: 520, bounce: 0.3, size: V(1.6, 3), maxLife: V(0.5, 0.9), color: '#a9a59b', rot: V(0, 6) });
  FX.dust(P, x, y, 2, 0.5);
}
