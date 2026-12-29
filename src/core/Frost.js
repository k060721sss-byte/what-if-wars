import { isFoe } from '../ai/Steering.js';
import { scareAllies } from '../ai/Morale.js';
import { matchup } from './Matchup.js';
import { drawShard } from '../units/iceArt.js';
import { iceCtx, drawFrostFeet, chips, mist, snow, frostRing, FROST } from '../fx/frost.js';
import { glow } from '../fx/wraith.js';
import * as SFX from '../audio/Sfx.js';

// 냉기 (얼음마녀 units/IceWitch.js)
//  - u.chill 0~1: 쌓인 만큼 움직임·공격이 모두 느려짐 (최대 SLOW = 60%, def.slowMul·chillK로 추위에 강한 유닛은 덜). 완전히 멈추지는 않음. 잠시 뒤 저절로 풀림
//  - 다 쌓인 적이 얼음 창을 또 맞으면 얼음이 깨지며 둘레의 적까지 다침 (shatter)
//  - 얼음 창에 쓰러진 유닛은 얼음상이 됐다가 부서짐 (u.iced)
const SLOW = 0.6, HOLD = 2.4, THAW = 0.2;         // 최대로 느려지는 정도 / 풀리기 시작할 때까지(초) / 초당 풀리는 양
const BIG = 5, BIG_K = 0.65;                          // 이보다 무거운 유닛엔 냉기가 덜 쌓임
const STATUE = 0.42;                                 // 얼음상으로 서 있는 시간
const STATUES = { soldier: 1, grenadier: 1, viking: 1, tanker: 1, dog: 1, chicken: 1, ape: 1, rhino: 1, icewitch: 1 };   // 죽을 때 따로 할 일이 있는 유닛(골렘·석궁병 등)은 빼 둠
const NEAR = [];

export const slowK = (u) => (u.chill > 0 ? 1 - SLOW * u.chill * (u.def.slowMul ?? 1) : 1);
export function chill(o, v) {
  if (!o.alive) return;
  o.chill = Math.min(1, (o.chill || 0) + v * ((o.def.mass ?? 1) >= BIG ? BIG_K : 1) * (o.def.chillK ?? 1));
  o.chillAt = o.world.clock;
  if (o.burnT > 0) { o.burnT = 0; mist(o.world.particles, o.x, o.y, (o.H || 40) * 0.6 + (o.alt || 0), 3, 14); }   // 불이 꺼짐
  o.heat = 0; o.fireExp = 0;
}
// 매 프레임: 풀리기 + 떨어지는 눈가루
export function frostTick(u, dt) {
  const w = u.world;
  if (u.burnT > 0) u.chill = Math.max(0, u.chill - 2 * dt);   // 불이 붙으면 금방 녹음
  if (w.clock - u.chillAt > HOLD) u.chill = Math.max(0, u.chill - THAW * dt);
}
// 피해를 주고, 이걸로 쓰러지면 얼음상으로
export function iceHit(o, dmg, dx, dy, knock, light = true, ax = dx, ay = dy) {
  const can = STATUES[o.type] && !o.wraith && !o.airborne && !(o.alt > 14) && !o.rideOn && !(o.riders && o.riders.length) && !o.pinD;
  o.icing = can; o.takeHit(dmg, dx, dy, knock, light, ax, ay); o.icing = false;
  if (can && !o.alive) freezeDead(o);
}
export function freezeDead(o) {
  o.iced = STATUE; o.ghosted = true; o.flash = 0; o.target = null; o.vx = o.vy = o.kx = o.ky = 0; o.burnT = 0;
  if (o.fear !== undefined) scareAllies(o);
  mist(o.world.particles, o.x, o.y, (o.H || 40) * 0.5, 3, 16);
}
// 얼음상 한 프레임: 잠깐 서 있다가 부서짐
export function icedStep(u, dt) {
  u.prevX = u.x; u.prevY = u.y; u.stateTime += dt; u.iced -= dt;
  if (u.iced > 0) return;
  const P = u.world.particles, H = u.H || u.def.height, r = u.radius;
  chips(P, u.x, u.y, H * 0.7, Math.round(Math.min(16, 5 + H / 9)), 0.8 + H / 160, Math.max(3, H * 0.075));
  mist(P, u.x, u.y, H * 0.45, 3, r * 1.4 + 8);
  u.onShatter?.();
  SFX.iceBreak(u.x, H > 70); u.remove = true;
}

export class Frost {
  constructor(world) { this.world = world; this.list = []; }
  clear() { this.list.length = 0; }
  // 얼음 창: (x, y, z)에서 t를 향해. 살짝 휘어 따라감
  shoot(src, t, x, y, z) {
    const d = src.def.lance, tz = this.aimZ(t), l = Math.hypot(t.x - x, t.y - y, tz - z) || 1, v = d.speed;
    this.list.push({ src, team: src.team, target: t, x, y, z, px: x, py: y, pz: z, vx: (t.x - x) / l * v, vy: (t.y - y) / l * v, vz: (tz - z) / l * v, t: 0 });
  }
  aimZ(t) { return (t.H ?? 48) * 0.5 + (t.alt || 0); }
  update(dt) {
    const w = this.world, P = w.particles;
    for (const b of this.list) {
      b.t += dt; b.px = b.x; b.py = b.y; b.pz = b.z;
      const t = b.target, d = b.src.def.lance;
      if (t && t.alive && !t.remove) {
        const dx = t.x - b.x, dy = t.y - b.y, dz = this.aimZ(t) - b.z, l = Math.hypot(dx, dy, dz) || 1, st = d.speed * dt;
        if (l <= st + t.radius * 0.6) { this.hit(b, t); b.dead = true; continue; }
        b.vx = dx / l * d.speed; b.vy = dy / l * d.speed; b.vz = dz / l * d.speed;
      } else { b.target = null; if ((b.fade = (b.fade || 0) + dt) > 0.25) b.dead = true; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.t > 3) b.dead = true;
      if ((b.puff = (b.puff || 0) - dt) <= 0) { b.puff = 0.03; if (P.count < 900) snow(P, b.x, b.y, b.z, b.vx * 0.12, b.vy * 0.12); }
    }
    if (this.list.some((b) => b.dead)) this.list = this.list.filter((b) => !b.dead);
  }
  hit(b, t) {
    const w = this.world, P = w.particles, d = b.src.def.lance, full = t.chill >= 0.999, k = matchup('icewitch', t.type);
    iceHit(t, d.damage * k * (0.9 + 0.2 * Math.random()), b.vx, b.vy, d.knock, true, b.vx, b.vy);
    chips(P, t.x, t.y, b.z, 3, 0.6, 3);
    if (t.alive && t.blocked) { SFX.iceHit(t.x); return; }   // 방패에 막히면 냉기도 안 쌓임
    if (full) this.shatter(b.src, t, b.z); else { chill(t, d.chill); SFX.iceHit(t.x); }
  }
  // 다 언 적의 얼음이 깨짐: 본인은 크게, 둘레의 적은 덜 다치고 함께 얼기 시작함
  shatter(src, t, z) {
    const w = this.world, P = w.particles, d = src.def.shatter;
    t.chill = d.left; t.chillAt = w.clock;
    if (t.alive) iceHit(t, d.damage * matchup('icewitch', t.type), t.x - src.x, t.y - src.y, d.knock, true);
    chips(P, t.x, t.y, Math.max(z, 20), 9, 1.2, 5); mist(P, t.x, t.y, z, 4, 22); frostRing(P, t.x, t.y, d.r);
    SFX.iceBurst(t.x); w.camera.shake(1.5);
    this.splash(src, t.x, t.y, d.r, t, (o, dx, dy) => { iceHit(o, d.splash * matchup('icewitch', o.type), dx, dy, d.knock, true); if (!o.blocked) chill(o, d.chill); });
  }
  // (x, y) 둘레 r 안의 적마다 fn(적, dx, dy)
  splash(src, x, y, r, skip, fn) {
    for (const o of this.world.near(x, y, r + 60, NEAR)) {
      if (o === skip || o === src || !o.alive || o.heldBy || (o.alt || 0) > 40 || !isFoe(src, o)) continue;
      const dx = o.x - x, dy = (o.y - y) * 1.5;
      if (Math.hypot(dx, dy) <= r + o.radius) fn(o, dx || 1, dy);
    }
  }
  draw(ctx, a) {
    for (const b of this.list) {
      const x = b.px + (b.x - b.px) * a, y = b.py + (b.y - b.py) * a - (b.pz + (b.z - b.pz) * a), sx = b.vx, sy = b.vy - b.vz, l = Math.hypot(sx, sy) || 1, L = b.src.def.lance.len;
      ctx.globalAlpha = b.fade ? Math.max(0, 1 - b.fade / 0.25) : 1;
      for (let i = 1; i < 5; i++) glow(ctx, x - sx / l * i * L * 0.42, y - sy / l * i * L * 0.42, L * (0.42 - i * 0.05), 0.6 - i * 0.11, FROST);
      drawShard(ctx, x, y, L, L * 0.3, Math.atan2(sy, sx), false, 2.6);
    }
    ctx.globalAlpha = 1;
  }
}

// 언 유닛 그리기 (World.drawBody): 색을 푸르게 + 발밑 결정. fn(ctx)가 유닛을 그림
export function drawFrosted(ctx, u, fn) {
  if (u.iced > 0) {
    const x = u.x, y = u.y, s = u.iced < 0.12 ? Math.sin(u.iced * 160) * 1.2 : 0;   // 부서지기 직전 떨림
    ctx.save(); ctx.translate(s, 0);
    drawFrostFeet(ctx, u, x, y, 1, false); fn(iceCtx(ctx, 1)); drawFrostFeet(ctx, u, x, y, 1, true); ctx.restore(); return;
  }
  const k = u.chill, x = u.drawX ?? u.x, y = u.drawY ?? u.y, feet = k > 0.3 && !(u.lifted > 0) && !(u.alt > 6) && !u.rideOn;
  if (feet) drawFrostFeet(ctx, u, x, y, k, false);
  if (k > 0.1 && !u.wraith) fn(iceCtx(ctx, 0.2 + 0.5 * k)); else fn(ctx);
  if (feet) drawFrostFeet(ctx, u, x, y, k, true);
}
