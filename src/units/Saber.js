import { bleed, spurt, clink } from '../core/Bleed.js';
import { Unit } from './Unit.js';
import { STAND, SHAPE, drawSaber, fangAt } from './saberArt.js';
import { POSE, clipAt, stepFeet, duty, reach } from './saberPose.js';
import { View, PoseMix, K } from '../anim/View.js';
import { Spring } from '../anim/Spring.js';
import { clamp, lerp } from '../anim/Ease.js';
import { separation, isFoe, effR } from '../ai/Steering.js';
import { skyWait, swat } from '../ai/Sky.js';
import { dodge } from '../ai/Dodge.js';
import { charColors } from '../ai/Burn.js';
import { canRide, rideable, seats, seatOf, mount, dismount } from '../core/Ride.js';
import { canLift, pinDown, pinDead } from '../core/Lift.js';
import { matchup } from '../core/Matchup.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

// 검치호 (고대): 큰 적을 잡는 사냥꾼. 한 번에 1마리
//  - 큰 적(고릴라·코뿔소·티라노·매머드·골렘·땅에 있는 드래곤): 배를 깔고 다가가 등에 뛰어올라(spring) 매달림(cling),
//    입을 한껏 벌렸다가 송곳니를 박음(fang, 상대 최대 체력에 비례한 피해). 큰 적이 몸부림치면 손힘(grip)이 풀려 떨어짐 (core/Ride.js)
//  - 떨어지면 몸을 뒤집어 발로 착지하고(fall), 다시 뛸 힘이 찰 때까지 뒤·옆으로 돌며 앞발로 할큄
//  - 작은 적: 덮쳐서 누르고 송곳니(pounce), 앞발 좌우 연타(claw·claw2)와 물기(bite)
//  - 큰 적이 공격을 준비하면 가끔 펄쩍 피함(hop)
//  약점: 한 번에 하나만 상대함 → 솔져·들개·닭 떼에 약함. 매달려 있는 동안 다른 적에게 맞으면 더 아픔
//  자세와 동작표는 saberPose.js, 수치는 defs.saber
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 }, dgo = { x: 0, y: 0, sp: 0 }, SW = { x: 0, y: 0, run: false }, GO = { x: 0, y: 0 }, NEAR = [];
const BIG = 2.6;             // 이 질량부터 큰 적
const HUG = 0.2;             // ×H, 매달렸을 때 발밑이 등 표면보다 이만큼 아래
const G = 1500;              // 떨어지는 가속도

export class Saber extends Unit {
  constructor(world, x, y) {
    super(world, 'saber', x, y);
    this.H = this.def.height * this.variance.scale;
    this.phase = Math.random(); this.runK = 0; this.mv = 0; this.low = 0; this.gallop = false; this.gk = 0;
    this.sBob = new Spring(3.2, 0.45); this.sHead = new Spring(3.4, 0.4); this.sTail = new Spring(2, 0.35);
    this.cooldown = rnd(0.1, 0.35);
    this.springCD = rnd(0, 0.3); this.pounceCD = 0; this.hopCD = 0; this.evadeAt = 0; this.combo = 0; this.hurtAt = -9;
    this.orbit = Math.random() < 0.5 ? -1 : 1;
    this.atk = null; this.at = 0; this.rideOn = null; this.grip = 1; this.sky = null; this.jump = null;
    this.alt = this.altPrev = 0; this.tilt = this.tiltPrev = 0; this.steadyAt = 0;
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.pose = new PoseMix(POSE.stand); this.raw = { ...POSE.stand }; this.from = { ...this.raw }; this.P = { ...this.raw };
    this.view = new View(this.facing, 1.1);
    this.computePose(1 / 60);
  }
  get attacking() { return !!this.atk; }
  get running() { return this.runK > 0.55 || this.atk === 'spring' || this.atk === 'pounce'; }   // 달려드는 걸 본 사람은 겁을 먹음 (ai/Morale.js)
  get flying() { return !!this.jump; }

  // ---- 매 프레임 ----
  update(dt) {
    this.prevX = this.x; this.prevY = this.y; this.altPrev = this.alt; this.tiltPrev = this.tilt;
    if (this.freeze > 0 && !this.flying) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    this.cooldown -= dt; this.springCD -= dt; this.pounceCD -= dt; this.hopCD -= dt; this.retarget -= dt;
    if (this.rideOn) { this.cling(dt); return; }
    if (!this.atk && (this.retarget <= 0 || (this.target && !this.target.alive))) this.think();
    const d = this.def, t = this.target && this.target.alive && !this.target.remove ? this.target : null; let acc = d.accel;
    GO.x = 0; GO.y = 0;
    if (this.atk) {
      this.at += dt; acc = d.decel * 1.6; this.advance(dt, t);
      if (this.rideOn) return;
      if (this.flying) { this.fly(dt); this.turn(dt); this.computePose(dt); return; }
    } else if (this.state === 'hit') {
      acc = d.decel; if (this.stateTime >= Math.max(0.18, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }
    } else if (dodge(this, dt, dgo)) { GO.x = dgo.x * dgo.sp * 1.5; GO.y = dgo.y * dgo.sp * 1.5; }   // 코뿔소 돌진은 옆으로 비킴
    else if (t) {
      if (this.evade()) { this.turn(dt); this.computePose(dt); return; }
      if (this.cooldown <= 0 && this.choose(t)) { this.turn(dt); this.computePose(dt); return; }
      this.move(t);
    }
    if (!this.atk && this.state !== 'hit') {
      separation(this, this.world.grid, sep); GO.x += sep.x * d.speed; GO.y += sep.y * d.speed;
      const s = Math.hypot(this.vx, this.vy) > 6 ? 'move' : 'idle'; if (this.state !== s) this.setState(s);
    }
    const ex = GO.x - this.vx, ey = GO.y - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = GO.x; this.vy = GO.y; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    this.walk(dt); this.turn(dt); this.computePose(dt);
  }

  // ---- 판단 ----
  think() {
    this.retarget = 0.3;
    const H = this.H; let best = null, bs = Infinity;
    for (const o of this.world.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      let s = Math.hypot(o.x - this.x, (o.y - this.y) * 1.4);
      if (o.airborne) s += 1e4; else if ((o.alt || 0) > 14) s += 6 * H;
      else if (rideable(o)) s -= (this.canSpring(o) ? 8 : 1) * H;      // 큰 사냥감 먼저. 자리가 찼으면 다른 적도 봄
      if (o === this.target) s -= 0.8 * H;
      if (o.shieldOn) s += 1.6 * H;
      if (o.def.stone) s += 10 * H;                                    // 돌은 이빨이 안 박히니 다른 적부터
      if (s < bs) { bs = s; best = o; }
    }
    this.target = best;
  }
  face(dx, dead = 0.18) {
    const f = Math.sign(dx) || this.facing;
    if (f === this.facing || Math.abs(dx) < dead * this.H || this.time - (this.faceAt ?? -9) < 0.18) return;
    this.facing = f; this.faceAt = this.time;
  }
  // 앞발·이빨이 닿는 곳
  inReach(o, more = 0) {
    const H = this.H, r = o.def.stretchX > 1 ? effR(this, o) * 0.8 : o.radius, ax = (o.x - this.x) * this.facing;
    return ax > -0.2 * H - r * 0.5 && ax < (1.02 + more) * H + r && Math.abs(o.y - this.y) * 1.5 < (0.5 + more) * H + r && !((o.alt || 0) > 14 && !o.rideOn);
  }
  // 큰 적의 정면에 있는지
  ahead(t) { return rideable(t) && this.springCD > 0.25 && (this.x - t.x) * t.facing > 0.3 * t.radius && Math.abs(this.y - t.y) * 1.3 < 0.8 * t.H; }
  choose(t) {
    const d = this.def, H = this.H, dx = t.x - this.x, l = Math.hypot(dx, (t.y - this.y) * 1.2) - t.radius;
    if (t.airborne) return false;
    if (this.springCD <= 0 && l < d.spring.max * H && this.canSpring(t)) { this.start('spring'); return true; }
    if (this.pounceCD <= 0 && l > d.pounce.min * H && l < d.pounce.max * H && (t.def.mass ?? 1) <= d.pounce.mass && !t.shieldOn && !((t.alt || 0) > 14)) { this.start('pounce'); return true; }
    if (this.ahead(t)) return false;   // 큰 적의 입·뿔 앞에서는 맞붙지 않고 옆으로 빠짐
    let o = this.inReach(t) ? t : null;
    if (!o && !(rideable(t) && l < 4 * H)) {   // 길을 막은 적
      let bl = 0.95 * H;
      for (const q of this.world.near(this.x, this.y, 1.6 * H, NEAR)) {
        if (!q.alive || q.airborne || !isFoe(this, q) || !this.inReach(q)) continue;
        const u = Math.hypot(q.x - this.x, (q.y - this.y) * 1.5) - q.radius; if (u < bl) { bl = u; o = q; }
      }
    }
    if (!o) return false;
    this.target = o; this.combo = this.time - (this.comboAt ?? -9) < 1.1 ? this.combo + 1 : 0;
    this.start(['claw', 'claw2', 'bite'][this.combo % 3]); return true;
  }
  move(t) {
    const d = this.def, H = this.H, vs = this.variance.speed, b = this.world.bounds, dx = t.x - this.x, dy = t.y - this.y, l = Math.hypot(dx, dy);
    this.low = 0;
    if (skyWait(this, t, SW)) { const k = d.speed * vs * (SW.run ? 2 : 1); GO.x = SW.x * k; GO.y = SW.y * k; this.face(dx); return; }
    const big = rideable(t), tr = effR(this, t);
    let gx, gy, sp = d.runSpeed, dead = 0.12 * H;
    if (big && this.springCD > 0.25 && l < 7 * H || (t.alt || 0) > 14) {
      // 다시 뛸 힘이 찰 때까지: 뒤쪽·옆으로 돌며 틈을 봄. 할퀼 수 있으면 파고듦
      const back = -(t.facing || 1), in1 = this.cooldown <= 0.1 && !((t.alt || 0) > 14), R = in1 ? tr + 0.75 * H : tr + 1.75 * H, a = this.orbit * (0.75 + 0.45 * Math.sin(this.time * 1.7));
      gx = t.x + back * Math.cos(a) * R; gy = t.y + Math.sin(a) * R * 0.75;
      if (gx < b.x0 + 0.4 * H || gx > b.x1 - 0.4 * H) gx = t.x - back * Math.cos(a) * R;
      if (gy < b.y0 + 0.3 * H || gy > b.y1 - 0.3 * H) this.orbit *= -1;
      sp = in1 ? d.prowlSpeed * 1.35 : d.prowlSpeed;
      if (this.ahead(t)) {   // 정면이면 몸 옆을 돌아 뒤로 달아남
        const sy = Math.sign(this.y - t.y) || this.orbit, up = t.y + sy * (0.8 * t.H + 0.7 * H); this.orbit = sy;
        gx = t.x + t.facing * (tr + 0.5 * H); gy = up < b.y0 || up > b.y1 ? t.y - sy * (0.8 * t.H + 0.7 * H) : up; sp = d.runSpeed * 0.9;
      }
    } else {
      // 목표 옆으로. 방패 든 적은 등 뒤로
      const rch = big ? tr + 0.9 * H : tr + this.radius + 0.42 * H; let f = Math.abs(dx) > 0.3 * H ? Math.sign(dx) : this.facing;
      if (t.shieldOn && !big) f = t.facing;
      if (Math.abs(clamp(t.x - f * rch, b.x0, b.x1) - t.x) < 0.5 * rch) f = -f;
      gx = t.x - f * rch; gy = t.y;
      if (t.shieldOn && !big && (this.x - t.x) * f > -0.2 * H) { gy += (Math.sign(this.y - t.y) || 1) * 1.1 * H; }   // 방패를 옆으로 돌아감
      // 큰 적이 나를 보지 않고 있으면 배를 깔고 숨어서 다가감
      if (big && t.target !== this && this.time - this.hurtAt > 1.6 && l < d.stalk.from * H + t.radius) { this.low = 1; sp = d.stalk.speed; }
    }
    gx = clamp(gx, b.x0, b.x1); gy = clamp(gy, b.y0, b.y1);
    const ax = gx - this.x, ay = gy - this.y, g = Math.hypot(ax, ay);
    if (g > dead) { const k = sp * vs * clamp(g / (0.6 * H), 0.3, 1); GO.x = ax / g * k; GO.y = ay / g * k * 0.92; }
    this.face(l > 2.6 * H + tr && Math.abs(GO.x) > 25 ? GO.x : dx);
  }
  // 큰 적이 공격을 준비하는 걸 보면 가끔 펄쩍 물러남
  evade() {
    if (this.hopCD > 0 || this.time < this.evadeAt) return false;
    const H = this.H;
    for (const o of this.world.near(this.x, this.y, 2.6 * 84, NEAR)) {
      if (!o.alive || (o.def.mass ?? 1) < BIG || !isFoe(this, o) || o.riders && o.riders.length && o.target !== this) continue;
      const wind = o.state === 'windup', dx = this.x - o.x, dy = this.y - o.y, l = Math.hypot(dx, dy * 1.3);
      if (!wind || o.stateTime < 0.12 || l > o.radius + 1.7 * o.H || dx * o.facing < -0.2 * o.H) continue;
      this.evadeAt = this.time + 0.9;
      if (Math.random() > this.def.hop.chance) return false;
      const sd = Math.sign(dy) || this.orbit, u = Math.sign(dx) || 1; this.hopTo = { x: u * 0.75, y: sd * 0.75 };
      this.start('hop'); return true;
    }
    return false;
  }

  start(a) {
    const d = this.def, t = this.target, cd = this.variance.cooldown;
    this.atk = a; this.at = 0; Object.assign(this.from, this.raw); this.jump = null; this.low = 0;
    this.setState(a === 'cling' || a === 'slip' ? 'cling' : a === 'fall' || a === 'hop' ? 'recover' : 'windup');
    if (a === 'spring') { this.springCD = d.spring.cooldown * cd; SFX.saberGrowl(this.x); }
    if (a === 'pounce') this.pounceCD = d.pounce.cooldown * cd;
    if (a === 'hop') this.hopCD = d.hop.cooldown;
    if (t && a !== 'fall' && a !== 'hop' && !this.rideOn) this.face(t.x - this.x, 0.05);
  }
  finish() {
    Object.assign(this.pose.v, this.raw);
    if (this.atk === 'claw' || this.atk === 'claw2' || this.atk === 'bite') this.comboAt = this.time;
    this.cooldown = (this.atk === 'bite' || this.atk === 'pounce' ? this.def.rest : this.def.cooldown) * this.variance.cooldown;
    this.atk = null; this.sky = null; this.jump = null; this.retarget = 0; this.setState('idle');
  }

  // ---- 땅에서의 공격 ----
  advance(dt, t) {
    const a = this.atk, s = this.at, d = this.def, A = d[a === 'claw2' ? 'claw' : a], H = this.H, f = this.facing, now = (k) => s >= k && s - dt < k;
    if (a === 'claw' || a === 'claw2' || a === 'bite') {
      if (s < A.hit && t && !this.sky) {   // 한 발 파고듦
        this.face(t.x - this.x); const g = (t.x - this.x) * this.facing - effR(this, t) - 0.62 * H;
        GO.x = this.facing * clamp(g * 7, -60, d.lunge); GO.y = clamp((t.y - this.y) * 5, -110, 110);
      }
      if (now(A.hit)) { this.setState('recover'); this.strike(A, a === 'bite'); }
    } else if (a === 'spring') {
      if (s < A.leapAt) { if (t) this.face(t.x - this.x, 0.05); GO.x = -f * 22; }
      if (now(A.leapAt)) this.leapOn(t, A.land - A.leapAt);
    } else if (a === 'pounce') {
      if (s < A.leapAt) { if (t) this.face(t.x - this.x, 0.05); GO.x = -f * 20; }
      if (now(A.leapAt)) this.leapAtPrey(t, A.hit - A.leapAt);
      if (s >= A.hit && s < A.stab && this.prey && this.prey.alive) {   // 누르고 있는 동안 못 일어남
        const o = this.prey; o.stunDur = Math.max(o.stunDur || 0, o.stateTime + 0.12); if (o.pinD) pinDown(o, f, 0.1); GO.x = 0;
      }
      if (now(A.stab)) this.pinStab();
    } else if (a === 'hop') {
      if (now(0.05)) this.launch(this.x + this.hopTo.x * A.dist * H, this.y + this.hopTo.y * A.dist * 0.8 * H, 0, A.time, 0.28 * H, 0);
    }
    const end = a === 'fall' ? 0.78 : A.end;
    if (this.atk === a && s >= end && !this.flying) this.finish();
  }
  // 앞발·이빨 한 번
  strike(A, bite) {
    const H = this.H, f = this.facing, w = this.world, t = this.target;
    if (this.sky) { const x = this.sky.x; if (swat(this, A.damage * 1.4, 1.5 * H)) SFX.saberClaw(x, true); return; }
    let hit = 0;
    const one = (o, k) => {
      if (!o || !o.alive || !this.inReach(o, 0.15)) return;
      const dx = o.x - this.x, dy = o.y - this.y; hit++;
      o.takeHit(A.damage * k * matchup('saber', o.type) * rnd(0.92, 1.08), f, dy * 0.01, A.knock, false, dx, dy);
      if (bite) this.wound(o, A.bleed);
      if (o.alive && !o.blocked && (o.def.mass ?? 1) < BIG) o.stun?.(A.stun);
      FX.impact(w.particles, o.x - f * o.radius * 0.6, o.y + 0.002, 0.45 * Math.min(o.H || 40, 1.4 * H) + (o.alt || 0), bite ? 1 : 0.75);
    };
    one(t, 1);
    if (!bite) { for (const o of w.near(this.x + f * 0.7 * H, this.y, 1.2 * H, NEAR).slice()) if (o !== t && hit < A.targets && isFoe(this, o)) one(o, 0.6); }
    if (bite) SFX.saberBite(this.x, hit > 0); else SFX.saberClaw(this.x, hit > 0);
    if (hit) { this.freeze = 2; this.sBob.impulse(0.25); }
    FX.puff?.(w.particles, this.x + f * 0.5 * H, this.y, f, 0.5);
  }
  // 덮쳐서 넘어뜨림
  leapAtPrey(t, T) {
    this.prey = null; if (!t || !t.alive) { this.finish(); return; }
    const f = this.facing, H = this.H, px = t.x + t.vx * T, py = t.y + t.vy * T, g = clamp((px - this.x) * f - 0.62 * H - t.radius * 0.3, 0, this.def.pounce.max * H);
    this.aimAt = t; this.launch(this.x + f * g, clamp(py + 2, this.y - 1.6 * H, this.y + 1.6 * H), 0, T, 0.55 * H, 0);
    SFX.saberLeap(this.x); FX.skid(this.world.particles, this.x, this.y, f, 0.9);
  }
  pounceLand() {
    const A = this.def.pounce, H = this.H, w = this.world, o = this.aimAt, f = this.facing; this.aimAt = null; this.setState('recover');
    FX.dust(w.particles, this.x + f * 0.5 * H, this.y, 5, 0.9);
    if (!o || !o.alive || o.airborne || !this.inReach(o, 0.35)) { this.at = Math.max(this.at, 0.92); return; }   // 피함
    o.takeHit(A.damage * matchup('saber', o.type), f, 0, 60, false, o.x - this.x, o.y - this.y);
    w.camera.shake(2.5); SFX.bash(o.x); FX.impact(w.particles, o.x, o.y + 0.002, 0.4 * (o.H || 40), 0.9);
    if (o.alive && !o.blocked) { o.stun?.(A.stun); this.prey = o; o.kx *= 0.3; if (canLift(o)) pinDown(o, f, 0.2); this.x = lerp(this.x, clamp(o.x - f * 0.62 * H, this.x - 0.4 * H, this.x + 0.4 * H), 0.7); }
  }
  pinStab() {
    const A = this.def.pounce, o = this.prey, f = this.facing, H = this.H, w = this.world; this.prey = null; SFX.saberBite(this.x, !!o);
    if (!o || !o.alive || !this.inReach(o, 0.4)) return;
    o.takeHit(A.fang * matchup('saber', o.type) * rnd(0.95, 1.05), f, 0, 40, false, o.x - this.x, o.y - this.y);
    this.wound(o, A.bleed);
    if (!o.alive) pinDead(o); else if (o.pinD) pinDown(o, f, 0.35);
    FX.impact(w.particles, o.x, o.y + 0.002, 0.25 * (o.H || 40), 1.15); w.camera.shake(2); this.freeze = 3;
  }

  // ---- 뛰기 ---- (x, y)의 높이 z로 T초 동안. apex = 포물선 높이, who = 움직이는 목표(등)
  launch(x, y, z, T, apex, spin, who = null) {
    const b = this.world.bounds;
    this.jump = { x0: this.x, y0: this.y, z0: this.alt, x: clamp(x, b.x0, b.x1), y: clamp(y, b.y0, b.y1), z, T, t: 0, apex, spin, r0: this.tilt, who };
    this.vx = this.vy = this.kx = this.ky = 0; this.freeze = 0;
  }
  fly(dt) {
    const J = this.jump; J.t += dt; const k = clamp(J.t / J.T, 0, 1); let { x, y, z } = J, a = 0;
    if (J.who) {
      if (!canRide(this, J.who)) { J.who = null; J.z = 0; J.apex *= 0.6; }   // 자리가 찼거나 날아오름 → 그 앞 땅에 내림
      else { const S = this.seat(J.who, J.slot), g = 1 - Math.exp(-16 * dt); x = J.x += (S.x - J.x) * g; y = J.y += (S.y - J.y) * g; z = J.z += (S.z - J.z) * g; a = S.tilt; }   // 움직이는 등을 따라감
    }
    const nx = lerp(J.x0, x, k), ny = lerp(J.y0, y, k); this.vx = (nx - this.x) / dt; this.vy = (ny - this.y) / dt;
    this.x = nx; this.y = ny; this.alt = Math.max(0, lerp(J.z0, z, k) + J.apex * 4 * k * (1 - k));
    this.tilt = lerp(J.r0, a, k) + J.spin * (0.5 - 0.5 * Math.cos(Math.PI * k));
    if (k < 1) return;
    this.vx *= 0.15; this.vy *= 0.15; this.jump = null;
    if (J.who) { this.climbOn(J.who, J.slot); return; }
    this.alt = 0; this.tilt = 0; this.sBob.impulse(0.5);
    if (this.atk === 'pounce') this.pounceLand();
    else { FX.dust(this.world.particles, this.x, this.y, this.atk === 'hop' ? 3 : 6, 0.8); if (this.atk === 'spring') { this.atk = 'fall'; this.at = 0.5; Object.assign(this.from, this.raw); } }
  }

  // ---- 등에 매달리기 ----
  // 비어 있는 자리. 이미 매달린 적과 그 자리로 뛰어오르는 중인 검치호를 뺌. 없으면 -1
  freeSlot(h) {
    for (let s = 0; s < seats(h); s++) {
      if (h.riders && h.riders.some((o) => o.slot === s)) continue;
      if (!this.world.ofType('saber').some((o) => o !== this && o.alive && o.jump && o.jump.who === h && o.jump.slot === s)) return s;
    }
    return -1;
  }
  // 지금 뛰어오를 만한지: 같은 등에 뛰려고 웅크린 다른 검치호까지 셈
  canSpring(h) {
    if (!canRide(this, h)) return false;
    let n = h.riders ? h.riders.length : 0; for (const o of this.world.ofType('saber')) if (o !== this && o.alive && o.atk === 'spring' && o.target === h) n++;
    return n < seats(h);
  }
  seat(h, slot) { const S = seatOf(h, slot); return { x: S.x, y: S.y, z: Math.max(16, S.z - HUG * this.H), tilt: -S.a * Math.PI / 180 * (h.view ? h.view.c : h.facing) }; }
  leapOn(t, T) {
    const slot = t && canRide(this, t) ? this.freeSlot(t) : -1; if (slot < 0) { this.finish(); return; }
    const S = this.seat(t, slot), l = Math.hypot(S.x - this.x, S.y - this.y);
    this.launch(S.x, S.y, S.z, T, Math.max(0.35 * this.H, 0.1 * l), 0, t); this.jump.slot = slot;
    this.setState('strike'); SFX.saberLeap(this.x); FX.skid(this.world.particles, this.x, this.y, this.facing, 1.2); this.world.camera.shake(1);
  }
  climbOn(h, slot) {
    mount(this, h, slot); this.start('cling');
    const S = this.seat(h, this.slot); this.gap = { x: this.x - S.x, y: this.y - S.y, z: this.alt - S.z };   // 내려앉은 자리에서 제자리로 스르륵
    this.sit(); this.sBob.impulse(0.4);
    h.rock = (h.rock || 0) + 0.05 * this.facing; h.sBob?.impulse?.(h.type === 'mammoth' ? 0.2 : -0.12); h.showHp();
    this.world.camera.shake(2.5); SFX.bash(this.x); FX.dust(this.world.particles, h.x, h.y, 4, 0.9);
  }
  // 큰 유닛이 움직인 뒤 World가 부름: 자리에 붙음
  sit() {
    const h = this.rideOn; if (!h) return;
    const S = this.seat(h, this.slot); const g = this.gap; this.x = S.x + g.x; this.y = S.y + this.slot * 0.2 + g.y; this.alt = Math.max(1, S.z + g.z); g.x *= 0.82; g.y *= 0.82; g.z *= 0.82; this.tilt += (S.tilt - this.tilt) * 0.35;
    this.vx = h.vx; this.vy = h.vy; this.kx = this.ky = 0;
  }
  cling(dt) {
    const h = this.rideOn, F = this.def.fang; this.at += dt;
    if (!h.alive || h.remove) { this.getOff(false); this.computePose(dt); return; }
    if ((h.alt || 0) > 14 || h.airborne || this.burnT > 0 && this.at > 0.3) { this.getOff(true); this.computePose(dt); return; }   // 드래곤이 날아오름, 몸에 불붙음
    this.facing = h.view ? h.view.f : h.facing; this.view.to(dt, h.view ? h.view.a : h.facing > 0 ? 0 : Math.PI, 15); this.target = h;
    const a = this.atk, s = this.at, now = (k) => s >= k && s - dt < k;
    if (a === 'cling' && s >= 0.24 || a === 'slip' && s >= 0.52) this.start('fang');
    else if (a === 'fang') {
      if (now(0.05)) SFX.saberGrowl(this.x);
      if (now(F.hit)) this.fangHit(h);
      if (now(0.62) && h.alive) { h.rock = (h.rock || 0) - 0.05 * this.facing; SFX.saberClaw(this.x, true); }
      if (this.atk === 'fang' && s >= F.end) { this.start('cling'); this.at = 0.08; }
    }
    this.computePose(dt);
  }
  // 송곳니: 상대 최대 체력에 비례. 두꺼운 가죽(armor)도 뚫음
  fangHit(h) {
    const F = this.def.fang, w = this.world, P = w.particles, q = fangAt(this.P), v = this.view, x = this.x + v.gx(q.x * this.H), z = this.alt + q.h * this.H;
    const dmg = (F.damage + F.pct * h.maxHp) * matchup('saber', h.type) * rnd(0.94, 1.06) / (h.def.armor ?? 1);
    h.takeHit(dmg, h.facing, 0, 20, false, -h.facing, 0); this.wound(h, F.bleed, x, z);
    h.rock = (h.rock || 0) + 0.07 * this.facing; h.sBob?.impulse?.(h.type === 'mammoth' ? 0.25 : -0.2); h.sHead?.impulse?.(-8);
    FX.impact(P, x, this.y + 0.01, z, 1.35); w.camera.shake(3.2); this.freeze = 3; SFX.saberBite(x, true);
  }
  // 상처를 냄. 돌이면 이빨이 튕김
  wound(o, n, x = o.x, z = 0.4 * (o.H || 40)) {
    const P = this.world.particles; if (o.def.stone) { clink(P, x, o.y + 0.02, z); return; }
    if (o.alive && o.blocked) return;
    bleed(o, n); if (!o.wraith) spurt(P, x, o.y + 0.02, z, 4 + 2 * n, o.H);
  }
  onShake(v) {   // 몸부림: 송곳니를 박고 있으면 잘 버팀
    if (this.atk === 'fang' && this.at > this.def.fang.hit - 0.04 && this.at < 0.72) v *= 0.45;
    this.loosen(v);
  }
  loosen(v) {
    if (!this.rideOn) return;
    this.grip -= v; if (this.grip <= 0) { this.getOff(true); return; }
    if (!(this.atk === 'fang' && this.at > this.def.fang.hit - 0.08)) this.start('slip');
  }
  // 등에서 내려옴. thrown = 내던져짐 (몸을 뒤집어 발로 착지)
  getOff(thrown) {
    const h = this.rideOn, H = this.H, b = this.world.bounds; if (!h) return; dismount(this);
    let d = thrown ? (h.shakeT > 0 ? h.shakeD : Math.random() < 0.5 ? -1 : 1) : -this.facing; const far = effR(this, h) + (thrown ? rnd(1.7, 2.4) : 1.2) * H;
    if (h.x + d * far < b.x0 || h.x + d * far > b.x1) d = -d;
    const x = h.x + d * far, y = h.y + rnd(-0.8, 0.8) * H + 4, T = thrown ? 0.5 : 0.42;
    this.start('fall'); this.launch(x, y, 0, T, (thrown ? 0.7 : 0.35) * H, thrown ? d * Math.PI * 2 : 0);
    if (!thrown) this.jump.r0 = this.tilt;
    this.springCD = (thrown ? this.def.spring.cooldown : 0.35) * this.variance.cooldown; this.orbit = Math.random() < 0.5 ? -1 : 1;
    if (thrown) { SFX.axeSwing(this.x); this.hp = Math.max(1, this.hp - this.def.fallDamage); }
  }

  // ---- 맞았을 때 ----
  takeHit(dmg, dirx, diry, force, light = false, ax, ay) {
    if (this.rideOn && this.world.acting === this.rideOn) return;   // 등에 붙어 있어 큰 적 자신의 공격은 안 닿음
    if (this.jump && !light && this.alt > 20) return;   // 뛰어오른 몸엔 땅의 무기가 안 닿음
    const m = this.rideOn; if (m) dmg *= this.def.exposed;
    this.hurtAt = this.time;
    super.takeHit(dmg, dirx, diry, m ? 0 : force, light, ax, ay);
    if (this.alive && this.rideOn && !light && dmg > 18) this.loosen(0.34);
  }
  onHit(dx, dy, k) {
    this.sBob.impulse(Math.min(0.5, k * 0.004)); this.sHead.impulse(-dx * this.facing * Math.min(26, k * 0.15));
    if (!this.atk && k > 110 && this.time > this.steadyAt && this.state !== 'hit') { this.setState('hit'); this.steadyAt = this.time + 1; }
  }
  onLightHit(dx) { this.sHead.impulse(-dx * this.facing * 4); }
  stun(sec) {
    if (this.rideOn) { this.loosen(0.2); return; }
    if (this.flying || this.time < this.steadyAt) return;
    if (this.atk) { Object.assign(this.pose.v, this.raw); this.atk = null; }
    super.stun(Math.min(sec, this.def.stunMax)); this.steadyAt = this.time + 1.1;
  }
  // 내리꽂는 독수리를 앞발로 쳐 냄 (ai/Sky.js braceDive)
  onDive(e, eta) {
    if (this.atk || this.state === 'hit') return false;
    this.target = e; this.start('claw'); this.at = clamp(this.def.claw.hit - eta + 0.06, 0, 0.15); this.sky = e; return true;
  }
  putDown() { if (this.rideOn) dismount(this); this.atk = null; this.jump = null; this.prey = null; this.alt = this.altPrev = 0; this.tilt = this.tiltPrev = 0; if (this.alive) this.setState('idle'); }   // 팀 전환: 땅에 내려놓음
  die(dx, k) { if (this.rideOn) dismount(this); super.die(dx, k); }   // 악령은 onDie가 안 불림
  onDie() {
    if (this.atk) Object.assign(this.pose.v, this.raw);
    this.atk = null; this.jump = null; this.prey = null; this.flash = 3; this.target = null; this.dropV = 0;
  }
  updateDying(dt) {
    const t = this.stateTime, H = this.H, w = this.world;
    if (this.alt > 0) { this.dropV += G * dt; this.alt = Math.max(0, this.alt - this.dropV * dt); if (!this.alt) { this.sBob.impulse(0.6); FX.dust(w.particles, this.x, this.y, 6, 1); } }
    this.tilt *= Math.exp(-7 * dt);
    this.vx *= Math.exp(-5 * dt); this.vy *= Math.exp(-5 * dt); this.integrate(dt);
    this.deathK = clamp((t - 0.06) / 0.4, 0, 1) ** 2;
    if (this.deathK >= 1 && !this.alt && !this.landed) { this.landed = true; SFX.bodyFall(this.x); FX.dust(w.particles, this.x, this.y, 7, 0.9); }
    if (!this.ghosted && t > 0.75) { this.ghosted = true; FX.ghost(w.particles, this.x, this.y, 0.5 * H, this.def.colors.body, this.variance.scale); }
    if (t > 2.8) this.alpha = Math.max(0, 1 - (t - 2.8) / 0.8);
    if (t > 3.6) this.remove = true;
    this.view.side(dt, this.facing, 8); this.computePose(dt);
  }

  // ---- 움직임 ----
  turn(dt) {
    const v = this.view, H = this.H, f = this.facing, t = this.target && this.target.alive ? this.target : null, sp = Math.hypot(this.vx, this.vy), J = this.jump;
    if (J && J.who && J.t > 0.42 * J.T) { const h = J.who; this.facing = h.view ? h.view.f : h.facing; v.to(dt, h.view ? h.view.a : h.facing > 0 ? 0 : Math.PI, 13); return; }   // 공중에서 몸을 틀어 등과 같은 쪽을 봄
    if (J && this.atk !== 'hop' && this.atk !== 'fall') { v.look(dt, f * Math.max(Math.abs(J.x - J.x0), 0.6 * H), J.y - J.y0, 12); return; }
    if (this.state === 'hit' || this.atk === 'fall' || this.atk === 'hop' || this.atk && this.state === 'recover') { v.to(dt, v.t, 9); return; }
    const l = t ? Math.hypot(t.x - this.x, t.y - this.y) : 0;
    if (t && (this.atk || sp < 14 || l < 2.2 * H + t.radius)) v.look(dt, f * Math.max((t.x - this.x) * f, 0.7 * H), t.y - this.y, 10);
    else if (sp > 14) v.look(dt, f * Math.max(this.vx * f, 0.25 * sp), this.vy, 10);
    else v.to(dt, v.t, 9);
  }
  walk(dt) {
    const d = this.def, H = this.H, sp = Math.hypot(this.vx + this.kx, this.vy + this.ky), go = !this.atk || this.state === 'windup' && this.atk !== 'spring' && this.atk !== 'pounce', low = this.low;
    this.runK = lerp(this.runK, this.atk ? 0 : clamp((sp - d.speed * 1.3) / (d.runSpeed * 0.85 - d.speed * 1.3), 0, 1) * (1 - 0.75 * low), 1 - Math.exp(-7 * dt));
    this.mv = lerp(this.mv, go ? clamp(sp / 34, 0, 1) : 0, 1 - Math.exp(-(go ? 11 : 18) * dt));
    this.gallop = this.gallop ? this.runK > 0.3 : this.runK > 0.42;
    this.gk = lerp(this.gk, this.gallop ? 1 : 0, 1 - Math.exp(-9 * dt));   // 걷는 순서에서 뛰는 순서로 천천히
    if (sp < 4 || !go) return;
    const p0 = this.phase; this.phase = (p0 + sp / H * duty(this.runK) / (2 * reach(this.runK) * Math.max(0.4, this.mv)) * dt) % 1;
    if (this.runK > 0.5 && this.phase < p0) { FX.dust(this.world.particles, this.x - this.facing * 0.4 * H, this.y, 2, 0.6); SFX.saberStep(this.x); }
  }
  computePose(dt) {
    const st = this.state, a = this.atk, s = this.at, P = this.P, mv = this.mv;
    if (a) clipAt(this.raw, this.from, a, s);
    else {
      let q = POSE.stand, rate = 9;
      if (st === 'dying') { q = POSE.dead; rate = 8; } else if (st === 'hit') { q = POSE.hit; rate = 14; }
      else if (this.low) { q = POSE.stalk; rate = 9; } else if (this.runK > 0.35) q = POSE.run; else if (this.target) q = POSE.alert;
      Object.assign(this.raw, this.pose.to(dt, q, rate));
    }
    for (const i in this.raw) P[i] = this.raw[i];
    if (st !== 'dying' && mv > 0.01) stepFeet(P, this.phase, this.runK, mv, this.gk);
    const live = 1 - this.deathK, calm = live * (1 - mv) * (a ? 0 : 1), bob = this.sBob.update(dt, 0), hd = this.sHead.update(dt, 0);
    P.hy += clamp(bob, -0.06, 0.12) * live + Math.sin(this.time * 2.3) * 0.008 * calm;
    P.neck += clamp(hd, -26, 26) * 0.4 * live + Math.sin(this.time * 2.3 - 0.6) * 1.4 * calm; P.head += clamp(hd, -26, 26) * 0.4 * live;
    P.sway += this.sTail.update(dt, Math.sin(this.time * (a === 'spring' ? 16 : 3.1) + this.id) * (a === 'spring' ? 34 : 20)) * live;   // 뛰기 직전 꼬리를 파르르
    if (this.low) P.yaw += Math.sin(this.phase * Math.PI * 2) * 4;
    if (a === 'spring' && s > 0.1 && s < 0.3) P.sway += Math.sin(s * 60) * 14;
    if (a === 'fang') {
      if (s > 0.2 && s < 0.36) { P.head += Math.sin(s * 70) * 2; P.jaw += Math.sin(s * 60) * 2; }
      if (s > 0.44 && s < 0.74) P.yaw += Math.sin((s - 0.44) * 42) * 20;   // 박은 채 좌우로 비틂
    }
    if (a === 'slip') { P.HNx += Math.sin(s * 34) * 0.08; P.HFx += Math.cos(s * 34) * 0.08; }
    if (a === 'fall' && this.flying) { P.FNx += Math.sin(s * 30) * 0.05; P.HNx += Math.cos(s * 30) * 0.05; }
    if (st === 'idle' && !this.target) { P.yaw += clamp(Math.sin(this.time * 0.7 + this.id) * 2, -1, 1) * 24; P.head += Math.max(0, Math.sin(this.time * 0.9)) * 6; }
  }
  idleTick(dt) { this.time += dt; this.computePose(dt); }

  // ---- 그리기 ----
  drawAlt(a) { return lerp(this.altPrev, this.alt, a); }
  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    if (this.rideOn) return;
    const { ox, oy } = this.interp(a), H = this.H, v = this.view, m = Math.abs(v.n), k = 1 / (1 + this.alt / (3 * H));
    ctx.globalAlpha = 0.16 * this.alpha * k; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy, (0.86 - 0.25 * m) * H * (0.7 + 0.3 * k), (0.15 + 0.13 * m) * H * k, v.c * v.n * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  draw(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H, r = lerp(this.tiltPrev, this.tilt, a);
    ctx.save(); ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy - (ctx.ghost ? 0 : this.drawAlt(a)));   // 악령은 fx/wraith.js가 높이를 옮겨 줌
    if (r) { ctx.translate(0, -0.45 * H); ctx.rotate(r); ctx.translate(0, 0.45 * H); }
    drawSaber(ctx, this.P, this.view, H, charColors(this, this.def.colors), this.def.shape || SHAPE, { white: this.flash > 0, dead: this.state === 'dying', mad: !!this.atk || this.low > 0 });
    ctx.restore();
  }
  drawDebug(ctx) {
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state} ${this.atk || ''} ${this.grip.toFixed(1)}`, this.x - 20, this.y + 14);
  }
}
