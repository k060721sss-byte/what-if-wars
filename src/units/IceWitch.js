import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { View, PoseMix } from '../anim/View.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation } from '../ai/Steering.js';
import { dodge } from '../ai/Dodge.js';
import { shelter } from '../ai/Guard.js';
import { backOff } from '../ai/BackOff.js';
import { initMorale, updateMorale, addFear, MORALE } from '../ai/Morale.js';
import { chill, iceHit, freezeDead } from '../core/Frost.js';
import { POSE, layPose } from './icePose.js';
import { takeoff, flyStep, fallStep, drawRibbon } from './iceFlight.js';
import { drawIceWitch, drawShard, drawHatProp } from './iceArt.js';
import { FROST, frostRing, icePatch, mist, snow } from '../fx/frost.js';
import { glow } from '../fx/wraith.js';
import { matchup } from '../core/Matchup.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 }, fdir = { x: 0, y: 0 }, dgo = { x: 0, y: 0, k: 1 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// 얼음마녀: 몸 둘레에 얼음 창을 띄워 두고 연달아 쏘는 원거리 딜러. 맞은 적은 점점 느려지고, 다 언 적은 얼음이 깨지며 터짐 (core/Frost.js)
//  본체는 약함. 적이 붙으면 서리를 터뜨려 밀어내며 날아올라 반대편으로 넘어감 (iceFlight.js). 못 나는 동안엔 미끄러져 물러나기만 함
export class IceWitch extends Unit {
  constructor(world, x, y) {
    super(world, 'icewitch', x, y);
    this.H = this.def.height * this.variance.scale;
    const s = this.def.spring;
    this.view = new View(this.facing);
    this.pose = new PoseMix(POSE.idle);
    this.sLean = new Spring(s.f, s.z); this.sHead = new Spring(s.f * 1.4, 0.45); this.sKick = new Spring(s.f * 2, 0.4);
    this.sHemX = new Spring(1.7, 0.45); this.sHemY = new Spring(1.7, 0.45);   // 옷자락·머리카락은 움직임을 늦게 따라옴
    this.rangeVar = rnd(0.93, 1.07);
    this.cooldown = rnd(0.1, 0.7);
    this.novaCD = rnd(0, 1); this.dashT = 0;
    this.shards = [1, 1, 1];   // 띄워 둔 얼음 창 (0 = 쏨, 1 = 다 자람)
    this.aimK = 0; this.aimA = 0;   // 창끝이 위에서 적 쪽으로 돌아간 정도와 그 각도
    this.act = ''; this.shot = 0;
    this.alt = this.altPrev = 0; this.tilt = this.tiltPrev = 0; this.fallV = 0;
    this.fly = null; this.spot = null; this.volleys = 0; this.flyCD = rnd(0, 0.6); this.ribbon = [];
    this.engaged = false; this.backing = false; this.closeT = 0; this.trail = 0;
    this.glowK = 0;
    initMorale(this);
    this.P = {};
    this.computePose(1 / 60);
  }
  get flying() { return this.alt > 0 && !this.heldBy && !(this.lifted > 0); }
  get airborne() { return super.airborne || this.alt > 14; }
  get low() { return this.flying && this.alt < 30; }   // 막 떠오르거나 내려앉는 중엔 휘두르는 무기에도 맞음
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y; this.altPrev = this.alt; this.tiltPrev = this.tilt;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    this.trailStep(dt);
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, maxS = d.speed * this.variance.speed, w = this.world;
    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.4; this.target = findTarget(this, w.units); }
    this.cooldown -= dt; this.novaCD -= dt; this.flyCD -= dt; this.dashT -= dt;
    if (!this.attacking || this.act !== 'lance') for (let i = 0; i < 3; i++) this.shards[i] = Math.min(1, this.shards[i] + dt / d.lance.grow);

    if (this.fly) { flyStep(this, dt); this.view.look(dt, this.vx, this.vy * 0.4, 10); this.computePose(dt); return; }
    if (this.flying) fallStep(this, dt);

    // --- 판단: 사거리까지만 다가가고, 적이 붙으면 서리 폭발 뒤 물러남 ---
    let dvx = 0, dvy = 0;
    const t = this.target;
    let flee = this.state !== 'hit' && updateMorale(this, dt, fdir);
    this.engaged = false;
    if (this.state !== 'hit') {
      const dx = t ? t.x - this.x : 0, dy = t ? t.y - this.y : 0, dist = t ? Math.hypot(dx, dy * 1.2) : Infinity, R = d.range * H * this.rangeVar;
      if (dist > R * 1.08) flee = false;   // 겁이 덜 가셨어도 적이 멀면 다시 다가감
      const sp1 = Math.hypot(this.vx, this.vy), near = this.backing = dist < (this.backing ? d.nearFar : d.nearR) * H + (t ? t.radius : 0);
      this.closeT = dist < d.tooClose * H + (t ? t.radius : 0) ? this.closeT + dt : 0;
      const sh = flee ? shelter(this, fdir) : null, hidden = sh && sh.safe, sp = this.dashT > 0 ? d.dash : d.nearSpeed;
      if (flee && !hidden) { dvx = (sh ? sh.x : fdir.x) * maxS * MORALE.fleeSpeed; dvy = (sh ? sh.y : fdir.y) * maxS * MORALE.fleeSpeed; }
      else if ((near || this.dashT > 0) && t && !hidden && (this.dashT > 0 || this.cooldown > 0 || this.closeT > 0)) { backOff(this, t, fdir); dvx = fdir.x * maxS * sp; dvy = fdir.y * maxS * sp; }   // 쏠 준비가 됐으면 멈춰 쏘고, 창이 자라는 동안 물러남
      else if (t && dist > R) { const l = Math.hypot(dx, dy) || 1; dvx = dx / l * maxS; dvy = dy / l * maxS; }
      else if (t) this.engaged = true;
      if (!this.attacking && t) {
        if ((this.novaCD <= 0 || this.flyCD <= 0) && this.crowded()) this.begin('nova');
        else if (this.flyCD <= 0 && this.volleys > 0 && this.engaged && !near && !flee && this.cooldown <= 0) { takeoff(this, true); this.computePose(dt); return; }   // 한 차례 쏜 뒤엔 날아올라 뿌림
        else if (dist < R * 1.1 && this.cooldown <= 0 && this.dashT <= 0 && !(flee && !hidden && dist < MORALE.kiteR * H && sp1 > 12 && this.closeT < d.closeMax)) this.begin('lance');
      }
      if (this.attacking) { const k = this.act === 'lance' ? d.castMove : 0; dvx *= k; dvy *= k; }
      if (t && !dvx && !dvy) this.facing = Math.sign(dx) || this.facing;
    }
    separation(this, w.grid, sep);
    dvx += sep.x * maxS * 1.6; dvy += sep.y * maxS * 1.6;
    const sp0 = Math.hypot(this.vx, this.vy);
    if (!this.attacking && this.state !== 'hit') { const s = sp0 > 6 ? 'move' : 'idle'; if (this.state !== s) this.setState(s); }
    if (this.state !== 'hit' && dodge(this, dt, dgo)) { dvx = dgo.x * dgo.sp; dvy = dgo.y * dgo.sp; }

    // --- 물리 (얼음 위를 미끄러지듯) ---
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = (Math.hypot(dvx, dvy) > sp0 ? d.accel : d.decel) * (this.dashT > 0 ? 2.5 : 1) * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += ex / el * step; this.vy += ey / el * step; }
    this.integrate(dt);
    if (!this.engaged && !this.attacking && Math.abs(this.vx) > 10) this.facing = Math.sign(this.vx);
    this.trail += Math.hypot(this.x - this.prevX, this.y - this.prevY);
    if (this.trail > 9) { this.trail = 0; icePatch(w.particles, this.x, this.y, 0.2 * H); }

    this.stepState();
    if (this.state === 'hit' && this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) { this.starT = 0.7; FX.stars(w.particles, this, H * 1.2); }

    // --- 보는 방향 ---
    const v = this.view;
    if (this.state === 'hit') v.to(dt, v.t, 13);
    else if (t && (this.engaged || this.attacking)) v.look(dt, t.x - this.x, t.y - this.y, 9);
    else if (sp0 > 10) v.look(dt, this.vx, this.vy, 9);
    else v.look(dt, 0, 0);
    this.computePose(dt);
  }

  stepState() {
    const d = this.def, st = this.state, ts = this.stateTime, T = d[this.act];
    if (st === 'windup' && ts >= T.windup) { this.setState('strike'); this.shot = 0; if (this.act === 'nova') { this.nova(); if (this.flyCD <= 0) takeoff(this); } }
    else if (st === 'strike') {
      if (this.act === 'lance') while (this.shot < 3 && ts >= this.shot * T.gap) this.fire(this.shot++);
      if (ts >= T.strike) this.setState('recover');
    } else if (st === 'recover' && ts >= T.recover) {
      if (this.act === 'nova') { this.novaCD = T.cooldown * this.variance.cooldown; this.dashT = T.dash; } else { this.cooldown = T.cooldown * this.variance.cooldown; this.volleys++; }
      this.setState('idle');
    } else if (st === 'hit' && !this.flying && ts >= Math.max(0.3, this.stunDur || 0)) { if (this.stunDur > 0) addFear(this, MORALE.stunWake); this.stunDur = 0; this.setState('idle'); }
  }
  begin(act) { this.act = act; this.setState('windup'); if (act === 'nova') SFX.iceCharge(this.x); }

  // 서리 폭발을 쓸 만큼 적이 붙었나 (땅에 있는 적만)
  crowded() {
    let n = false; const N = this.def.nova, H = this.H, from = this.flyCD <= 0 ? N.fly : N.from;   // 날 수 있으면 맞기 전에 미리
    this.world.frost.splash(this, this.x, this.y, N.r * H * 0.95, null, (o, dx, dy) => {
      if (o.def.bigUnit || Math.hypot(dx, dy) <= from * H + o.radius) n = true;   // 큰 적은 몸이 길어 멀리서도 물거나 받으므로 폭발이 닿을 만큼 오면 바로 씀
    });
    return n;
  }
  nova() {
    const w = this.world, d = this.def.nova, r = d.r * this.H;
    w.frost.splash(this, this.x, this.y, r, null, (o, dx, dy) => { iceHit(o, d.damage * matchup('icewitch', o.type), dx, dy, d.knock, false, dx, dy); if (!o.blocked) chill(o, d.chill); });
    frostRing(w.particles, this.x, this.y, r, 10); mist(w.particles, this.x, this.y, 10, 6, 26);
    this.glowK = 1.4; w.camera.shake(2.5); SFX.iceNova(this.x);
  }

  // i번째로 띄운 얼음 창의 자리 (유닛 기준 화면 가로, 높이)
  shardAt(i, o) {
    const H = this.H, a = -Math.PI / 2 - this.view.c * 0.75 + (i - 1) * 0.62, bob = Math.sin(this.time * 2.6 + i * 2) * 0.02 * H;
    o.x = this.P.head.x + Math.cos(a) * 0.42 * H - 0.05 * this.view.c * H;
    o.z = -(this.P.head.y + Math.sin(a) * 0.36 * H - 0.08 * H + bob);
    return o;
  }
  // 얼음 창 하나. 쏘려던 적이 그새 쓰러졌으면 다음 적에게
  fire(i) {
    let t = this.target;
    if (!t || !t.alive || t.remove) t = this.target = findTarget(this, this.world.units);
    if (t) this.fireAt(i, t);
  }
  fireAt(i, t) {
    const s = this.shardAt(i, SH); s.z += this.alt;
    this.world.frost.shoot(this, t, this.x + s.x, this.y, s.z);
    this.shards[i] = 0; this.sKick.impulse(3); this.glowK = 1.2;
    snow(this.world.particles, this.x + s.x, this.y, s.z);
    SFX.iceShot(this.x);
  }

  // 나는 동안엔 휘두르는 무기가 안 닿음 (드래곤의 입은 닿음: reached)
  takeHit(dmg, dirx, diry, force, light = false) {
    if (this.flying && this.alt > 14 && !light && !this.low && !this.reached) return;
    super.takeHit(dmg, dirx, diry, this.flying ? force * 0.3 : force, light);
  }
  onHit(dx, dy, k) {
    this.fly = null;
    this.sLean.impulse(-dx * this.facing * k * 0.03);
    if (this.state !== 'dying') { this.setState('hit'); if (k > 120 && this.hp > 0) FX.stars(this.world.particles, this, this.H * 1.2); }
  }
  onLightHit(dx) { this.sLean.impulse(-dx * this.facing * 2.5); }
  // 쓰러지면 제 몸이 얼음이 되어 부서지고 모자만 남음
  onDie() { this.fly = null; this.airborneDead = this.airborne; if (!this.airborne) freezeDead(this); }
  updateDying(dt) {   // 하늘에서 떨어져 죽었을 때: 땅에 닿으면 얼어 부서짐
    if (this.flying) fallStep(this, dt);
    if (!this.airborne) freezeDead(this);
    this.computePose(dt);
  }
  putDown() { this.fly = null; this.alt = this.altPrev = this.tilt = this.tiltPrev = 0; this.ribbon.length = 0; if (this.alive) this.setState('idle'); }   // 전투를 되돌릴 때
  // 날아간 자취와 몸 기울기
  trailStep(dt) {
    const R = this.ribbon, life = this.def.flight.trail;
    while (R.length && this.time - R[0][2] > life) R.shift();
    if (this.fly) R.push([this.x, this.y - this.alt - 0.42 * this.H, this.time]);
    const want = this.fly ? clamp(this.vx / 420, -0.5, 0.5) : this.flying ? -this.facing * 0.9 : 0;
    this.tilt += (want - this.tilt) * Math.min(1, dt * 7);
  }
  onShatter() {
    const H = this.H;
    this.world.particles.spawn({ kind: 'custom', drawFn: drawHatProp, x: this.x, y: this.y + 1, z: 0.85 * H, vx: this.view.f * -25, vy: 4, vz: 120, gravity: 800, bounce: 0.25, rot: 0, rotVel: -this.view.f * 2,
      maxLife: 1e9, size: H, dir: this.view.f, colors: this.def.colors, layer: 'ground' });
  }

  computePose(dt) {
    const H = this.H, st = this.state, d = this.def, maxS = d.speed * this.variance.speed, sp = Math.hypot(this.vx, this.vy), stun = st === 'hit' && this.stunDur > 0;
    let name = sp > maxS * 1.15 ? 'flee' : sp > 12 ? 'move' : 'idle';
    if (this.fly) name = this.glowK > 0.75 ? 'flycast' : 'fly';
    else if (stun) name = 'stun'; else if (st === 'hit') name = 'hit';
    else if (this.attacking) name = this.act === 'nova' ? (st === 'windup' ? 'gather' : 'nova') : st === 'windup' ? 'aim' : 'cast';
    const q = this.pose.to(dt, POSE[name], st === 'strike' ? 24 : 10);
    const casting = this.attacking && this.act === 'lance', t = this.target;
    this.aimK += ((casting ? 1 : 0) - this.aimK) * Math.min(1, dt * (casting ? 12 : 6));
    if (t && casting) this.aimA = Math.atan2((t.y - (t.alt || 0) - 0.5 * (t.H || 48)) - (this.y - this.alt - 0.9 * H), t.x - this.x);
    this.glowK += ((this.attacking && st === 'windup' ? 1.1 : 0.4) - this.glowK) * Math.min(1, dt * 4);
    const kick = this.sKick.update(dt, 0), lean = this.sLean.update(dt, q.lean + (stun ? Math.sin(this.time * 4.5) * 0.08 : 0)) - kick * 0.02, head = this.sHead.update(dt, lean + q.head);
    const hemX = this.sHemX.update(dt, clamp(-this.vx / maxS, -2, 2) * 0.13), hemY = this.sHemY.update(dt, clamp(-this.vy / maxS, -2, 2) * 0.035);
    layPose(this.P, this.view, H, q, { lean, head, hemX, hemY, lift: d.hover * H * (1 + 0.25 * Math.sin(this.time * 2.6)) });
  }

  drawAlt(a) { return this.heldBy || this.lifted > 0 ? 0 : lerp(this.altPrev, this.alt, a); }
  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H;
    const k = 1 / (1 + this.alt / (3 * H));   // 높이 뜰수록 작고 옅게
    ctx.globalAlpha = 0.16 * this.alpha * k; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy, 0.23 * H * k, 0.07 * H * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  }
  draw(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H, P = this.P, c = charColors(this, this.def.colors), W = this.flash > 0, g = this.glowK;
    const up = ctx.ghost ? 0 : this.drawAlt(a), tilt = lerp(this.tiltPrev, this.tilt, a);   // 악령은 fx/wraith.js가 높이를 옮겨 줌
    if (this.ribbon.length && !ctx.ghost) drawRibbon(ctx, this.ribbon, H, this.time, this.def.flight.trail);
    ctx.save(); ctx.globalAlpha = this.alpha; ctx.translate(this.x + ox, this.y + oy - up);
    if (Math.abs(tilt) > 0.01) { ctx.translate(0, -0.5 * H); ctx.rotate(tilt); ctx.translate(0, 0.5 * H); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (up < 5) glow(ctx, 0, -0.01 * H, 0.38 * H, 0.45, FROST, 0.1 * H);
    glow(ctx, P.top.x, P.top.y - 0.05 * H, (0.18 + 0.13 * g) * H, 0.75, FROST);
    const top = -Math.PI / 2, turn = wrap(this.aimA - top) * this.aimK;
    if (this.alive) for (let i = 0; i < 3; i++) {
      const k = this.shards[i]; if (k < 0.1) continue;
      const s = this.shardAt(i, SD);
      drawShard(ctx, s.x, -s.z, 0.24 * H * k, 0.08 * H * k, top + turn, W, 2.4);
    }
    drawIceWitch(ctx, H, this.view, P, (k) => (W ? '#fff' : c[k]), { white: W, time: this.time, mode: !this.alive ? 'dead' : this.state === 'hit' && this.stunDur > 0 ? 'dizzy' : '' });
    ctx.restore();
  }
  drawDebug(ctx) { ctx.fillStyle = '#333'; ctx.font = '10px system-ui'; ctx.fillText(`${Math.ceil(this.hp)} ${this.state} ${this.act}`, this.x - 16, this.y + 14); }
}
const SH = { x: 0, z: 0 }, SD = { x: 0, z: 0 };
