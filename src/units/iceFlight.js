import { clamp, lerp } from '../anim/Ease.js';
import { isFoe } from '../ai/Steering.js';
import { frostRing, mist, snow } from '../fx/frost.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

// 얼음마녀의 비행 (IceWitch.js)
//  피하기: 적이 붙으면 솟구쳐 머리 위를 휘어 넘어가며 얼음 창을 뿌리고, 트인 쪽에 내려앉음
//  공격(sweep): 적이 멀 때도 가끔 날아올라 적 쪽으로 휘어 나갔다가 옆쪽에 내려앉으며 얼음 창을 뿌림
//  나는 동안엔 휘두르는 무기가 안 닿고 (총알·화살·혼불·독수리·드래곤만 맞힘), 내려앉으면 한동안 못 낢
const LIST = [], N = 16;
const smooth = (k) => k * k * (3 - 2 * k);

// 내려앉을 자리: 적에게서 멀고, 되도록 적을 넘어 반대편이며, 노리던 적이 사거리 안인 곳
//  sweep이면 적과 거리를 둔 채 옆으로
function landingSpot(u, sweep) {
  const d = u.def.flight, H = u.H, w = u.world, b = w.bounds, m = 0.45 * H, t = u.target;
  const foes = w.near(u.x, u.y, 14 * H, LIST).filter((o) => o.alive && isFoe(u, o) && !((o.alt || 0) > 14));
  const tx = t ? t.x - u.x : u.facing, ty = t ? t.y - u.y : 0, tl = Math.hypot(tx, ty) || 1, R = u.def.range * H * 0.95;
  let best = -Infinity, bx = u.x, by = u.y;
  for (const far of d.far) for (let i = 0; i < N; i++) {
    const c = Math.cos(i / N * Math.PI * 2), s = Math.sin(i / N * Math.PI * 2);
    const x = clamp(u.x + c * far * H, b.x0 + m, b.x1 - m), y = clamp(u.y + s * far * H, Math.min(b.y0 + 1.3 * H, b.y1 - m), b.y1 - m), go = Math.hypot(x - u.x, y - u.y) / H;
    let gap = sweep ? 5 : 4; for (const o of foes) gap = Math.min(gap, (Math.hypot(o.x - x, o.y - y) - o.radius) / H);
    const to = (c * tx + s * ty) / tl;
    let q = gap + (sweep ? -1.5 * Math.abs(to) : 2.6 * to) + 0.35 * Math.min(go, 5);
    if (go < 3) q -= 3;
    if (t && Math.hypot(t.x - x, t.y - y) > R) q -= 2;
    if (q > best) { best = q; bx = x; by = y; }
  }
  return { x: bx, y: by };
}

export function takeoff(u, sweep = false) {
  const d = u.def.flight, H = u.H, b = u.world.bounds, s = landingSpot(u, sweep), dx = s.x - u.x, dy = s.y - u.y, l = Math.hypot(dx, dy) || 1;
  // 곧게 가지 않고 넓은 쪽으로 휘어 돎
  const mx = u.x + dx / 2, my = u.y + dy / 2, side = -dy / l * ((b.x0 + b.x1) / 2 - mx) + dx / l * ((b.y0 + b.y1) / 2 - my) >= 0 ? 1 : -1, bend = d.bend * l * side;
  let cx = mx - dy / l * bend, cy = my + dx / l * bend;
  if (sweep && u.target) { cx = lerp(mx, u.target.x, d.sweep); cy = lerp(my, u.target.y, d.sweep); }   // 적 쪽으로 휘어 나감
  u.fly = { t: 0, T: clamp(l / d.speed, d.min, d.max), x0: u.x, y0: u.y, x1: s.x, y1: s.y, cx, cy, n: 0, hit: new Map() };
  u.spot = s; u.fallV = 0; u.fleeing = false; u.engaged = false; u.dashT = 0; u.closeT = 0; u.kx = u.ky = 0;
  if (sweep) frostRing(u.world.particles, u.x, u.y, 0.7 * H);
  u.volleys = 0; u.setState('fly'); SFX.iceFly(u.x);
}

// 뿌릴 상대: 사거리 안에서 덜 맞은 적부터, 가까운 순
function pick(u) {
  const f = u.fly, R = u.def.range * u.H; let best = null, bd = Infinity;
  for (const o of u.world.near(u.x, u.y, R, LIST)) {
    if (!o.alive || !isFoe(u, o)) continue;
    const q = Math.hypot(o.x - u.x, o.y - u.y) + (f.hit.get(o) || 0) * 2 * u.H;
    if (q < bd) { bd = q; best = o; }
  }
  if (best) f.hit.set(best, (f.hit.get(best) || 0) + 1);
  return best;
}

export function flyStep(u, dt) {
  const f = u.fly, d = u.def.flight, H = u.H, w = u.world, b = w.bounds;
  f.t += dt;
  const k = Math.min(1, f.t / f.T), e = 0.55 * smooth(k) + 0.45 * k, q = 1 - e;
  const x = clamp(q * q * f.x0 + 2 * q * e * f.cx + e * e * f.x1, b.x0, b.x1), y = clamp(q * q * f.y0 + 2 * q * e * f.cy + e * e * f.y1, b.y0, b.y1);
  u.vx = (x - u.x) / dt; u.vy = (y - u.y) / dt; u.x = x; u.y = y; u.kx = u.ky = 0;
  const up = Math.min(1, f.t / d.rise), down = clamp((f.T - f.t) / d.drop, 0, 1);
  u.alt = d.alt * H * (1 - (1 - up) ** 3) * smooth(down) * (1 + 0.05 * Math.sin(u.time * 5));
  if (Math.abs(u.vx) > 15) u.facing = Math.sign(u.vx);
  if (down < 1 && u.state === 'fly') u.setState('land');
  if (f.n < d.shots && f.t >= d.from + f.n * (f.T - d.from - d.drop) / d.shots) { const t = pick(u); if (t) u.fireAt(f.n % 3, t); f.n++; }
  if ((f.puff = (f.puff || 0) - dt) <= 0) { f.puff = 0.05; if (w.particles.count < 900) snow(w.particles, u.x, u.y, u.alt + 0.2 * H, -u.vx * 0.1, -u.vy * 0.1); }
  if (k >= 1) {
    u.fly = null; u.alt = 0; u.vx *= 0.25; u.vy *= 0.25;
    u.flyCD = d.cooldown * u.variance.cooldown; u.novaCD = Math.max(u.novaCD, d.novaWait); u.cooldown = d.rest;
    u.setState('idle'); frostRing(w.particles, u.x, u.y, 0.6 * H); mist(w.particles, u.x, u.y, 6, 4, 18);
  }
}

// 날다가 물리거나 채여 떨어짐
export function fallStep(u, dt) {
  u.fallV += 700 * dt; u.alt = Math.max(0, u.alt - u.fallV * dt);
  if (u.alt > 0) return;
  u.fallV = 0; u.flyCD = u.def.flight.cooldown;
  SFX.bodyFall(u.x); FX.dust(u.world.particles, u.x, u.y, 5, 0.8);
  if (u.alive) { u.stateTime = 0; u.stunDur = Math.max(u.stunDur || 0, 0.5); }
}

// 날아간 자리에 남는 빛줄기. R = [x, 화면 y, 시각] 목록
const BANDS = [[0.21, 'rgba(120,205,245,.3)'], [0.1, 'rgba(190,238,255,.7)'], [0.035, '#fff']];
export function drawRibbon(ctx, R, H, now, life) {
  const n = R.length; if (n < 3) return;
  for (const [w, color] of BANDS) {
    ctx.beginPath();
    for (let s = 1; s >= -1; s -= 2) for (let j = 0; j < n; j++) {
      const i = s > 0 ? j : n - 1 - j, a = R[Math.max(0, i - 1)], b = R[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, r = s * w * H * Math.max(0, 1 - (now - R[i][2]) / life);
      ctx.lineTo(R[i][0] - dy / l * r, R[i][1] + dx / l * r);
    }
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  }
}
