import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { isFoe } from '../ai/Steering.js';
import { matchup } from './Matchup.js';
import { drawBoulder } from '../units/golemArt.js';
import { rubble } from '../fx/rubble.js';
import { AIR } from './Grenades.js';

const G = 900;                                    // 중력 (px/s²)
const ROLL = { time: 1.1, speed: 190, slow: 1.6, hop: 95 };   // 착지 뒤 구르기: 초, px/s, 감속, 튀는 세기
export const flight = (dist) => 0.5 + dist / 850;

// 골렘이 던진 바위: 포물선 → 쾅 (둘레 피해) → 던진 쪽으로 데굴데굴 구르며 부딪힌 적을 침 → 부서짐
export class Boulders {
  constructor(world) { this.world = world; this.list = []; this.near = []; }
  clear() { this.list.length = 0; }

  throw(from, x, y, z, tx, ty) {
    const T = flight(Math.hypot(tx - x, ty - y)), t = from.def.throw, r = t.size * from.H * 0.5;
    this.list.push(new Boulder(this, {
      team: from.team, type: from.type, def: from.def, wraith: false, t, r, blast: t.r * from.H,
      x, y, z, px: x, py: y, pz: z, vx: (tx - x) / T, vy: (ty - y) / T, vz: G * T / 2 - (z - r) / T,
      a: 0, spin: (tx < x ? -1 : 1) * 7, rollT: 0, hit: new Set(), dead: false,
    }));
  }
  update(dt) {
    for (const b of this.list) b.update(dt);
    if (this.list.some((b) => b.dead)) this.list = this.list.filter((b) => !b.dead);
  }
  drawShadows(ctx) {
    ctx.fillStyle = '#000';
    for (const b of this.list) {
      const k = 1 / (1 + b.z / 160);
      ctx.globalAlpha = 0.2 * k; ctx.beginPath(); ctx.ellipse(b.x, b.y, b.r * (0.7 + 0.4 * k), b.r * 0.4 * k, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

class Boulder {
  constructor(set, o) { this.set = set; Object.assign(this, o); }
  update(dt) {
    const w = this.set.world, bd = w.bounds;
    this.px = this.x; this.py = this.y; this.pz = this.z;
    this.vz -= G * dt; this.z += this.vz * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.a += this.spin * dt;
    if (this.rollT <= 0) { if (this.z <= this.r && this.vz < 0) this.land(); return; }
    // 구르기
    this.rollT -= dt;
    if (this.z < this.r) { this.z = this.r; if (this.vz < -60) { this.vz *= -0.35; FX.dust(w.particles, this.x, this.y, 2, 0.6); } else this.vz = 0; }
    const f = Math.exp(-ROLL.slow * dt); this.vx *= f; this.vy *= f;
    this.spin = this.vx / this.r;
    this.strike(this.r * 0.9, this.t.roll, 0.6, 0.25);
    if (this.rollT <= 0 || this.x < bd.x0 || this.x > bd.x1 || this.y < bd.y0 || this.y > bd.y1) this.crumble();
  }
  land() {
    const w = this.set.world, l = Math.hypot(this.vx, this.vy) || 1;
    this.z = this.r;
    const n = this.strike(this.blast, this.t.damage, 1, this.t.stun);
    this.vx *= ROLL.speed / l; this.vy *= ROLL.speed / l; this.vz = ROLL.hop; this.rollT = ROLL.time;
    FX.slamRing(w.particles, this.x, this.y, this.blast); FX.dust(w.particles, this.x, this.y, 9, 1.4);
    rubble(w.particles, this.x, this.y, 4, 5, 0.8, this.def.colors);
    if (n) FX.impact(w.particles, this.x, this.y + 0.002, this.r, 2.4);
    SFX.boulderLand(this.x); w.camera.shake(4.5);
  }
  // 반경 R 안의 적을 침 (바위 하나가 같은 적을 두 번 치지 않음)
  strike(R, dmg, power, stun) {
    let n = 0;
    for (const o of this.set.world.near(this.x, this.y, R + 90, this.set.near)) {
      if (!o.alive || this.hit.has(o) || !isFoe(this, o) || (o.alt || 0) > AIR) continue;
      const dx = o.x - this.x, dy = o.y - this.y;
      if (Math.hypot(dx / (o.def.stretchX || 1), dy * 1.5) > R + o.radius) continue;
      this.hit.add(o); n++;
      o.takeHit(dmg * matchup('boulder', o.type), dx * 0.4 + this.vx * 0.05, dy * 0.4 + this.vy * 0.05, this.t.knock * power, false, this.vx, this.vy);
      if (o.alive && !o.blocked) o.stun?.(stun);
      o.freeze = Math.max(o.freeze, 2);
      if (this.rollT > 0 && (o.def.mass ?? 1) >= 3) this.rollT = Math.min(this.rollT, 0.02);   // 덩치 큰 적에 부딪히면 그 자리에서 부서짐
    }
    return n;
  }
  crumble() {
    this.dead = true;
    const P = this.set.world.particles;
    rubble(P, this.x, this.y, this.z, 7, 1.1, this.def.colors); FX.dust(P, this.x, this.y, 5, 0.9);
    SFX.golemStep(this.x);
  }
  draw(ctx, a) {
    const k = (p, q) => p + (q - p) * a;
    drawBoulder(ctx, k(this.px, this.x), k(this.py, this.y) - k(this.pz, this.z), this.r * 2, this.a, this.def.colors);
  }
}
