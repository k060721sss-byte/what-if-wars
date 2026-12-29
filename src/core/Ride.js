import { isFoe } from '../ai/Steering.js';
import { clamp, lerp } from '../anim/Ease.js';
import * as FX from '../fx/effects.js';

// 큰 유닛의 등에 올라타기 (검치호 units/Saber.js)
//  - host.riders = 매달린 유닛 목록, rider.rideOn = 붙잡은 큰 유닛, rider.slot = 몇 번째 자리
//  - 매달린 유닛은 이 파일이 정한 자리에 붙어 다니고, 큰 유닛은 가끔 몸부림쳐(rock) 떨어뜨리려 함
//  - 몸부림은 그림만 기울임: World.drawUnit이 큰 유닛과 매달린 유닛을 함께 기울여 그림
//
// 자리: x 앞뒤, z 높이(×큰 유닛 H), a 매달린 몸의 기울기(도), gap 두 번째 자리까지의 거리, max 매달릴 수 있는 수,
//       shake 한 번 몸부림칠 때 풀리는 손힘(1 = 놓침), deg 자세의 기울기가 도 단위로 적힌 유닛(그만큼 등도 기욺)
const SEAT = {
  ape: { x: -0.1, z: 0.6, a: 28, max: 1, shake: 0.42 },
  rhino: { x: 0.0, z: 1.0, a: 6, max: 1, shake: 0.28 },
  trex: { x: 0.24, z: 1.0, a: 16, gap: 0.62, max: 2, shake: 0.33, deg: true },
  mammoth: { x: 0.02, z: 1.12, a: 8, gap: 0.55, max: 2, shake: 0.3, deg: true },
  dragon: { x: 0.1, z: 0.98, a: 8, gap: 0.8, max: 2, shake: 0.3 },
  golem: { x: -0.2, z: 0.62, a: 48, gap: -0.1, max: 2, shake: 0.4 },
};
const SHAKE_T = 0.5;      // 초, 한 번 몸부림치는 시간
const SHAKE_EVERY = 1.05; // 초, 몸부림 간격
const ROCK = 0.13;        // rad, 기울어지는 크기

export const riders = (h) => (h.riders ? h.riders.length : 0);
// u가 h의 등에 올라탈 수 있는지
export function canRide(u, h) {
  const S = SEAT[h.type];
  return !!S && h.alive && !h.remove && !h.wraith && isFoe(u, h) && !h.airborne && !((h.alt || 0) > 14) && riders(h) < S.max;
}
export const seats = (h) => SEAT[h.type]?.max || 0;
export const rideable = (h) => !!SEAT[h.type] && !h.wraith;

// 등의 자리: 월드 좌표(x, y)와 바닥에서의 높이(z), 기울기(도)
const OUT = { x: 0, y: 0, z: 0, a: 0 };
export function seatOf(h, slot = 0) {
  const S = SEAT[h.type], H = h.H, v = h.view; let x = S.x - slot * (S.gap || 0), z = S.z, a = S.a;
  if (S.deg && h.P) {   // 큰 유닛이 몸을 일으키거나 숙이면 등도 따라 기욺 (엉덩이가 축)
    const t = ((h.P.pitch || 0) + (h.P.rear || 0)) * Math.PI / 180, dx = x + (h.P.rear ? 0.56 : 0.1);
    x += dx * (Math.cos(t) - 1) - (z - 0.5) * Math.sin(t); z += dx * Math.sin(t) - (h.P.hy || 0); a += t * 180 / Math.PI;
  }
  const c = v ? v.c : h.facing, n = v ? v.n : 0;
  OUT.x = h.x + x * H * c; OUT.y = h.y + 0.6; OUT.z = z * H - x * H * n * 0.55 + 0.6; OUT.a = a;
  return OUT;
}

export function mount(u, h, slot = 0) {
  h.riders ||= [];
  u.slot = slot; while (h.riders.some((o) => o.slot === u.slot)) u.slot = (u.slot + 1) % Math.max(seats(h), h.riders.length + 1);
  h.riders.push(u); u.rideOn = h; u.grip = 1;
  if (h.shakeAt == null || h.shakeAt < h.world.clock) h.shakeAt = h.world.clock + 0.75;
}
export function dismount(u) {
  const h = u.rideOn; u.rideOn = null;
  if (h && h.riders) { const i = h.riders.indexOf(u); if (i >= 0) h.riders.splice(i, 1); }
}

// World.update에서 매 프레임, 매달린 적이 있는(또는 아직 흔들리는) 유닛마다
export function rideStep(h, dt) {
  shakeStep(h, dt);
  for (const u of h.riders.slice()) u.sit?.();
}
function shakeStep(h, dt) {
  const w = h.world, L = h.riders;
  for (let i = L.length - 1; i >= 0; i--) { const u = L[i]; if (!u.alive || u.remove || u.rideOn !== h) { L.splice(i, 1); if (u.rideOn === h) u.rideOn = null; } }
  h.rockPrev = h.rock || 0;
  if (!(h.shakeT > 0)) {
    h.rock = Math.abs(h.rock || 0) < 0.004 ? 0 : h.rock * Math.exp(-12 * dt);
    if (L.length && h.alive && w.clock >= h.shakeAt) {
      h.shakeT = SHAKE_T; h.shakeD = Math.random() < 0.5 ? -1 : 1;
      const S = SEAT[h.type];
      for (const u of L) u.onShake?.(S.shake * (0.85 + 0.3 * Math.random()));
      // 매달린 적밖에 없으면 더 자주 몸부림침
      const alone = !h.target || h.target.rideOn === h;
      h.shakeAt = w.clock + (alone ? 0.68 : SHAKE_EVERY) * (0.9 + 0.2 * Math.random());
      const push = alone ? 330 : 70; h.kx += h.shakeD * push; h.ky += (Math.random() - 0.5) * push;   // 혼자 남으면 이리저리 날뜀
      FX.dust(w.particles, h.x, h.y, 5, 1); w.camera.shake(1.6);
    }
    return;
  }
  h.shakeT -= dt;
  const k = clamp(1 - h.shakeT / SHAKE_T, 0, 1), big = clamp(1.25 - h.H / 260, 0.7, 1.1);
  h.rock = h.shakeD * ROCK * big * Math.sin(k * Math.PI * 4) * (1 - k * 0.6);
  if (h.shakeT <= 0) h.kx -= h.shakeD * 40;
}

// 몸부림치는 유닛을 발밑을 축으로 기울여 그림
export function rocked(ctx, u, a, fn) {
  const h = u.rideOn || u, r = lerp(h.rockPrev || 0, h.rock || 0, a);
  if (!r) { fn(); return; }
  const x = lerp(h.prevX, h.x, a), y = lerp(h.prevY, h.y, a);
  ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.translate(-x, -y - Math.abs(r) * 0.22 * h.H);
  fn(); ctx.restore();
}
