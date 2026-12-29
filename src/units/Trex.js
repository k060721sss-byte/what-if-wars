import { Unit } from './Unit.js';
import { STAND, mouthAt, drawTrex } from './trexArt.js';
import { View, PoseMix, K } from '../anim/View.js';
import { Spring } from '../anim/Spring.js';
import { clamp, lerp } from '../anim/Ease.js';
import { separation, isFoe, effR } from '../ai/Steering.js';
import { skyWait } from '../ai/Sky.js';
import { addFear } from '../ai/Morale.js';
import { charColors } from '../ai/Burn.js';
import { canLift, hold, carryTo, gripH, fling, launch } from '../core/Lift.js';
import { matchup } from '../core/Matchup.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

// 티라노 (고대): 멈추지 않고 밀어붙임. 포효 → 돌진 → 파고들며 연속 물기 → 마무리, 틈이 나면 다시 돌진.
//  - 돌진: 고개를 낮추고 무리를 뚫고 지나감. 작은 적은 튕겨 날아가고, 큰 적과는 정면으로 부딪혀 그대로 물어뜯음
//  - 연속 물기: 앞으로 파고들며 좌우로 휘둘러 묾 (옆에 있던 적도 휩쓸림)
//  - 마무리 물기: 들 수 있는 적은 물고 흔들다가 다른 적 쪽으로 내던짐. 무거운 적은 물고 늘어져 뜯음. 닭은 한입
//  - 짓밟기: 발밑에 둘 이상 붙으면 밟음. 꼬리: 등 뒤·옆에 둘 이상 붙으면 쓸어 냄
//  - 포효: 싸움이 시작될 때, 그 뒤로는 가끔. 겁을 조금 줄 뿐 피해는 없음
//  약점: 한 번 한 번의 피해는 크지 않음 → 멀리서 여럿이 쏘거나 에워싸면 버거움. 물고 있을 때 세게 맞으면 놓침
//  자세 숫자의 뜻은 trexArt.js, 수치는 defs.trex
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));
const sep = { x: 0, y: 0 }, SW = { x: 0, y: 0, run: false }, NEAR = [];

const at = (o) => ({ ...STAND, ...o });
const POSE = {
  stand: at({}),
  walk: at({ pitch: 0, tail: 2, curl: 2, neck: 46, head: -4 }),
  run: at({ pitch: -4, hy: .02, tail: 7, curl: -2, neck: 36, reach: .1, head: -2, jaw: 14, arm: 12 }),
  rear: at({ pitch: 14, hy: -.02, tail: -5, curl: 5, neck: 68, head: 8, jaw: 44, arm: 16 }),            // 물기 전: 고개를 젖히고 입을 벌림
  shake: at({ pitch: 10, tail: -2, curl: 4, neck: 58, head: -4, jaw: 17, arm: 10 }),
  coil: at({ pitch: -12, hy: -.09, tail: 7, curl: 3, sway: 11, neck: 24, reach: -.06, yaw: 62, head: -34, jaw: 9, arm: 6, Nx: -.2, Fx: .34 }),      // 던지기 전: 몸을 낮추고 고개를 옆으로 감음
  toss: at({ pitch: 13, hy: .02, tail: -5, curl: 3, sway: -9, neck: 52, reach: .24, yaw: -16, head: 26, jaw: 46, arm: 34, Nx: -.26, Fx: .4 }),    // 앞으로 휘둘러 올리며 놓음
  snapW: at({ pitch: 6, hy: -.03, tail: 2, curl: 3, neck: 50, reach: -.12, head: -2, jaw: 44, arm: 20 }),
  rushW: at({ pitch: -16, hy: -.12, tail: 9, curl: 2, neck: 16, reach: -.1, head: -10, jaw: 20, arm: 16, Nx: -.24, Fx: .3 }),     // 돌진 전: 몸을 웅크림
  rush: at({ pitch: -13, hy: -.05, tail: 9, curl: -1, neck: 8, reach: .2, head: -6, jaw: 30, arm: 30 }),
  skid: at({ pitch: 13, hy: -.1, tail: -5, curl: 5, neck: 44, head: -8, jaw: 22, arm: 26, Nx: .3, Na: 8, Fx: .5, Fa: 8 }),
  stompW: at({ pitch: 20, hy: .06, tail: -6, curl: 4, neck: 48, head: -30, jaw: 20, arm: 22, Nx: .4, Nl: .52, Na: 16, Fx: -.04 }),
  stomp: at({ pitch: -13, hy: -.13, tail: 8, curl: 2, neck: 26, head: -30, jaw: 32, arm: 26, Nx: .36, Fx: -.12 }),
  tear: at({ pitch: -4, hy: -.09, tail: 3, curl: 3, neck: 30, reach: .06, head: -20, jaw: 15, arm: 26, Nx: .3, Fx: .46 }),
  roarW: at({ pitch: -8, hy: -.04, tail: 5, curl: 2, neck: 24, head: -16, jaw: 6 }),
  roar: at({ pitch: 14, hy: -.02, tail: -2, curl: 6, neck: 58, head: 16, jaw: 42, Nx: -.12, Fx: .28, arm: 30 }),
  tailW: at({ pitch: 4, tail: 5, curl: 4, sway: 17, neck: 40, yaw: -26, head: -8 }),
  tailS: at({ pitch: 0, hy: -.03, tail: -3, curl: 1, sway: -19, neck: 34, yaw: 28, head: -8, jaw: 14 }),
  hit: at({ pitch: -8, hy: -.06, neck: 22, head: -20, jaw: 12 }),
  dead: at({ pitch: 0, hy: -.58, curl: 0, neck: -8, head: -2, jaw: 9, Nx: .36, Na: 46, Fx: .5, Fa: 46, arm: 30 }),
};
// 무는 순간: 목표까지의 거리(가까움·멂)와 높이(낮음·높음)에 맞춰 섞음. 옆의 숫자 = 그 자세에서 입이 가는 앞쪽 거리
const BITE = {
  farHi: at({ pitch: -6, hy: -.04, tail: 4, curl: 2, neck: 20, reach: .18, head: -14, jaw: 30, arm: 20 }),       // 1.70
  nearHi: at({ pitch: -14, hy: -.06, tail: 6, curl: 2, neck: 30, reach: -.12, head: -58, jaw: 30, arm: 20 }),    // 1.09
  farLo: at({ pitch: -20, hy: -.1, tail: 8, curl: 1, neck: 2, reach: .14, head: -28, jaw: 30, arm: 20 }),        // 1.59
  nearLo: at({ pitch: -26, hy: -.12, tail: 10, curl: 1, neck: -4, reach: -.14, head: -56, jaw: 30, arm: 20 }),   // 1.05
  up: at({ pitch: 14, tail: -4, curl: 4, neck: 66, reach: .14, head: 24, jaw: 34, arm: 20 }),                    // 하늘의 독수리
};
const NEAR_X = 1.06, FAR_X = 1.66;
const mix = (o, a, b, k) => { for (const i in o) o[i] = lerp(a[i], b[i], k); return o; };

export class Trex extends Unit {
  constructor(world, x, y) {
    super(world, 'trex', x, y);
    this.H = this.def.height * this.variance.scale;
    this.phase = Math.random();
    this.runK = 0; this.mv = 0;
    this.sBob = new Spring(1.9, 0.5);
    this.sHead = new Spring(2.6, 0.35);
    this.sTail = new Spring(1.6, 0.3);
    this.cooldown = rnd(0.1, 0.4);
    this.roarCD = rnd(0, 0.4); this.tailCD = 0; this.rushCD = rnd(0, 0.4); this.pause = 0; this.stompCD = 0; this.combo = 0; this.side = 1; this.rush = null;
    this.atk = null; this.holding = null; this.climbV = 0; this.flashAt = 0; this.steadyAt = 0; this.bumped = new Set();
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.pose = new PoseMix(STAND); this.P = { ...STAND }; this.aim = { ...STAND }; this.aim2 = { ...STAND };
    this.view = new View(this.facing, 1.0);   // 몸이 길어 비스듬한 앞·뒷모습까지만
    this.computePose(1 / 60);
  }
  get attacking() { const s = this.state; return s === 'windup' || s === 'strike' || s === 'recover' || s === 'shake' || s === 'coil' || s === 'toss' || s === 'tear'; }
  get running() { return this.runK > 0.6 || this.atk === 'rush'; }   // 달려드는 걸 본 사람은 겁을 먹음 (ai/Morale.js)

  // 보는 방향: 물 땐 목표, 걸을 땐 가는 쪽. 몸이 커서 천천히 돎
  turn(dt) {
    const v = this.view, H = this.H, f = this.facing, t = this.target && this.target.alive ? this.target : null, sp = Math.hypot(this.vx, this.vy);
    if (this.atk === 'rush' && this.rush) v.look(dt, this.rush.x, this.rush.y, 7);
    else if (this.state === 'hit' || this.state === 'shake' || this.state === 'coil' || this.state === 'toss' || this.atk === 'tail') v.to(dt, v.t, 5);
    else if (t && (this.attacking || sp < 10 || Math.hypot(t.x - this.x, t.y - this.y) < 3 * H)) v.look(dt, f * Math.max((t.x - this.x) * f, 0.9 * H), t.y - this.y, 6);
    else if (sp > 10) v.look(dt, f * Math.max(this.vx * f, 0.25 * sp), this.vy, 5);
    else v.to(dt, v.t, 5);
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    this.freeze = 0;   // 맞는다고 멈칫하지 않음. 자기가 세게 때린 순간에만 잠깐 멈춤
    if (this.pause > 0) { this.pause--; this.carry(); return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed, st = this.state;
    this.cooldown -= dt; this.tailCD -= dt; this.roarCD -= dt; this.rushCD -= dt; this.stompCD -= dt; this.retarget -= dt;
    if (!this.attacking && (this.retarget <= 0 || (this.target && !this.target.alive))) this.think();
    const t = this.target && this.target.alive ? this.target : null;
    let dvx = 0, dvy = 0, acc = d.accel;

    if (this.attacking) {
      acc = d.decel;
      if ((this.atk === 'bite' || this.atk === 'snap') && (st === 'windup' || st === 'strike') && t) {   // 물면서도 계속 파고듦
        if (st === 'windup') this.face(t.x - this.x);
        const gx = (t.x - this.x) * this.facing - Math.max(1.15 * H, effR(this, t) + 0.3 * H), gy = t.y + 6 - this.y;   // 살짝 앞쪽에 서서 머리가 적에게 안 가려지게
        acc = 1500; dvx = this.facing * clamp(gx * 6, -40, d.lunge) * vs; dvy = clamp(gy * 4, -100, 100);
      } else if (this.atk === 'rush' && this.rush) {
        const r = this.rush;
        if (st === 'windup') { dvx = -r.x * 34; dvy = -r.y * 34; }
        else if (st === 'strike') { acc = 1300; dvx = r.x * d.rush.speed * vs; dvy = r.y * d.rush.speed * vs; }
      } else if (st === 'tear') { dvx = -this.facing * 60; if (this.tearing) dvy = clamp((this.tearing.y + 6 - this.y) * 8, -120, 120); }   // 물고 뒤로 잡아당김
    } else if (st !== 'hit' && t) {
      if (this.cooldown <= 0 && this.choose(t)) { this.turn(dt); this.computePose(dt); this.carry(); return; }
      if (skyWait(this, t, SW)) { const k = d.speed * vs * (SW.run ? 2 : 1); dvx = SW.x * k; dvy = SW.y * k; this.face(t.x - this.x); }
      else {
        // 목표의 옆(내가 온 쪽)에 서서 입이 닿는 거리로. 벽에 막히면 반대쪽으로
        const b = this.world.bounds, reach = Math.max(1.3 * H, effR(this, t) + this.radius * 0.6), dx = t.x - this.x;
        let f = Math.abs(dx) > 0.35 * H ? Math.sign(dx) : this.facing;
        if (t.x - f * reach < b.x0 || t.x - f * reach > b.x1) { if (Math.abs(clamp(t.x - f * reach, b.x0, b.x1) - t.x) < 0.8 * H) f = -f; }
        const gx = t.x - f * reach - this.x, gy = t.y - this.y, l = Math.hypot(gx, gy);
        if (l > 0.12 * H) {
          const far = l > d.runFrom * H || (this.runK > 0.5 && l > 0.8 * H), sp = (far ? d.runSpeed : d.speed * clamp(l / (0.4 * H), 0.5, 1.4)) * vs;
          dvx = gx / l * sp; dvy = gy / l * sp * (far ? 0.85 : 1); if (far) acc = d.runAccel;
        }
        this.face(l > 2 * H ? dvx : dx);
      }
    }
    if (!this.attacking) {
      separation(this, this.world.grid, sep);
      dvx += sep.x * d.speed; dvy += sep.y * d.speed;
    }
    if (this.state === 'hit') { dvx = 0; dvy = 0; }
    if (!this.attacking && this.state !== 'hit') { const s = Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle'; if (this.state !== s) this.setState(s); }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    this.stage(dt);
    this.walk(dt);
    if (this.runK > 0.55 && !this.attacking) this.trample(); else if (this.bumped.size) this.bumped.clear();
    this.turn(dt);
    this.computePose(dt);
    this.carry();
  }

  // ---- 판단 ----
  think() {
    this.retarget = 0.3;
    const H = this.H; let best = null, bs = Infinity;
    for (const o of this.world.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) * 1.4;
      let s = Math.hypot(dx, dy);
      if (o.airborne) s += 1e4; else if ((o.alt || 0) > 14) s += 6 * H;   // 하늘에 있는 적은 맨 나중
      if (o === this.target) s -= 0.5 * H;
      if (dx * this.facing < 0) s += 0.4 * H;                    // 뒤에 있는 적보다 앞에 있는 적
      if (o.shieldOn) s += 0.8 * H;                              // 방패는 잘 안 뜯김
      if (s < bs) { bs = s; best = o; }
    }
    this.target = best;
  }
  // 좌우로 돌아봄: 방금 돌았으면 잠깐 참음
  face(dx) {
    const f = Math.sign(dx) || this.facing;
    if (f === this.facing || Math.abs(dx) < 0.2 * this.H || this.time - (this.faceAt ?? -9) < 0.5) return;
    this.facing = f; this.faceAt = this.time;
  }
  // 입이 닿는 곳에 있는지
  inBite(o, more = 0) {
    const H = this.H, r = o.def.stretchX > 1 ? effR(this, o) * 0.7 : o.radius, ax = (o.x - this.x) * this.facing;
    return ax > 0.3 * H - r && ax < (1.72 + more) * H + r && Math.abs(o.y - this.y) * 1.6 < (0.62 + more) * H + r && !((o.alt || 0) > 14 && !(o.airborne && o.low));
  }
  // 지금 할 공격. 시작했으면 true
  choose(t) {
    const d = this.def, H = this.H, w = this.world;
    const l = Math.hypot(t.x - this.x, t.y - this.y);
    if (this.roarCD <= 0 && l < d.roar.from * H && !t.airborne) {   // 겁먹을 줄 아는 적이 여럿일 때만
      let n = 0; for (const o of w.near(this.x, this.y, d.roar.r * H, NEAR)) if (o.alive && isFoe(this, o) && o.fear !== undefined) n++;
      if (n >= 3) { this.start('roar'); return true; }
      this.roarCD = 1;
    }
    if (this.rushCD <= 0 && !t.airborne) { if (this.pickRush(t)) { this.start('rush'); return true; } this.rushCD = 0.3; }
    if (this.stompCD <= 0) {
      let n = 0; for (const o of w.near(this.x, this.y, 1.4 * H, NEAR)) if (this.underfoot(o) < 0.8) n += o.type === 'chicken' ? 0.4 : 1;
      if (n >= 2) { this.start('stomp'); return true; }
    }
    if (this.tailCD <= 0) {
      let n = 0; for (const o of w.near(this.x, this.y, 2.4 * H, NEAR)) if (this.inTail(o)) n += o.type === 'chicken' ? 0.4 : 1;
      if (n >= 2) { this.start('tail'); return true; }
    }
    if (this.inBite(t)) { this.start(this.nextBite(t)); return true; }
    // 노리던 적이 아니어도 코앞에 있으면 묾
    let best = null, bl = 1.6 * H;
    for (const o of w.near(this.x, this.y, 2.2 * H, NEAR)) {
      if (!o.alive || !isFoe(this, o) || !this.inBite(o)) continue;
      const q = Math.hypot(o.x - this.x, (o.y - this.y) * 1.6) + (o.shieldOn ? 0.6 * H : 0);
      if (q < bl) { bl = q; best = o; }
    }
    if (best) { this.target = best; this.start(this.nextBite(best)); return true; }
    return false;
  }
  // 연속 물기 몇 번 뒤에 마무리: 작은 적은 한 번, 큰 적은 두 번 뒤
  nextBite(o) {
    if (this.time - (this.snapAt ?? -9) > 1.5) this.combo = 0;
    return o.type === 'chicken' || o.airborne || this.combo >= (canLift(o) ? 1 : 2) ? 'bite' : 'snap';
  }
  // 돌진할 쪽: 한 줄로 가장 많이 들이받는 방향. 이미 물고 뜯는 중이면 셋 이상 걸릴 때만
  pickRush(t) {
    const H = this.H, w = this.world, L = w.near(this.x, this.y, 7 * H, NEAR).filter((o) => o.alive && !o.airborne && !((o.alt || 0) > 14) && !(o.lifted > 0) && isFoe(this, o));
    const need = this.inBite(t) ? 3 : 1; let best = null, bs = 0;
    for (const o of L) {
      const dx = o.x - this.x, dy = o.y - this.y, l = Math.hypot(dx, dy);
      if (l < 2 * H || l > 6.5 * H || Math.abs(dy) > 0.8 * Math.abs(dx)) continue;
      let n = 0; const ux = dx / l, uy = dy / l;
      for (const q of L) { const ex = q.x - this.x, ey = q.y - this.y, a = ex * ux + ey * uy; if (a > 0.6 * H && a < l + 1.4 * H && Math.abs(ey * ux - ex * uy) * 1.4 < 0.55 * H + q.radius) n += q.type === 'chicken' ? 0.3 : q.def.bigUnit ? 2 : 1; }
      const s = n - 0.15 * l / H + (dx * this.facing > 0 ? 0.6 : 0);
      if (n >= need && s > bs) { bs = s; best = { x: ux, y: uy, left: l + 1.3 * H }; }
    }
    this.rush = best; if (best) this.target = this.target || t;
    return !!best;
  }
  // 발밑에 있는 정도 (1 = 짓밟기가 닿는 끝), 아니면 9
  underfoot(o) {
    if (o === this || !o.alive || !isFoe(this, o) || (o.alt || 0) > 14 || (o.def.mass ?? 1) > 4) return 9;
    const H = this.H, v = this.view, dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n, lat = dy * v.c - dx * v.n;
    return Math.max(0, Math.hypot(ax - 0.3 * H, lat * 0.85) - o.radius) / (this.def.stomp.r * H);
  }
  start(a) {
    this.atk = a; this.setState('windup');
    if (a === 'roar') this.roarCD = this.def.roar.cooldown * this.variance.cooldown;
    if (a === 'snap') { this.side = -this.side; this.combo++; this.snapAt = this.time; } else if (a !== 'stomp' && a !== 'tail') this.combo = 0;
    if (a === 'stomp') this.stompCD = this.def.stomp.cooldown;
    if (a === 'rush') { this.rushCD = this.def.rush.cooldown * this.variance.cooldown; this.bumped.clear(); this.face(this.rush.x * 99); this.facing = Math.sign(this.rush.x) || this.facing; }
    if (a === 'tail') { this.tailCD = this.def.tail.cooldown; this.swing = this.view.n > 0.2 ? -1 : 1; }
  }

  // ---- 공격 단계 ----
  stage(dt) {
    const s = this.state, ts = this.stateTime, d = this.def, A = d[this.atk];
    if (s === 'hit') { if (ts >= Math.max(0.2, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); } return; }
    if (s === 'windup' && ts >= A.windup) {
      this.setState('strike');
      if (this.atk === 'roar') this.roarHit();
      else if (this.atk === 'tail') SFX.axeSwing(this.x - this.facing * this.H);
      else if (this.atk === 'rush') { SFX.trexRoar(this.x); FX.skid(this.world.particles, this.x, this.y, this.facing, 1.5); }
    } else if (s === 'strike' && this.atk === 'rush') {
      if (this.rushHit(dt)) { this.setState('recover'); if (this.combo) this.stateTime = A.recover - 0.08;   /* 큰 적과 부딪혔으면 바로 물어뜯음 */ FX.skid(this.world.particles, this.x + this.facing * 0.4 * this.H, this.y, -this.facing, 1.6); }
    } else if (s === 'strike' && ts >= A.strike) {
      this.setState('recover');
      if (this.atk === 'bite') this.biteHit(); else if (this.atk === 'snap') this.snapHit(); else if (this.atk === 'stomp') this.stompHit(); else if (this.atk === 'tail') this.tailHit();
    } else if (s === 'recover' && ts >= A.recover) this.finish();
    else if (s === 'shake') this.shake(dt);
    else if (s === 'tear') this.tear();
    else if (s === 'coil') {
      if (!this.gripped()) return;
      if (ts >= d.bite.coil) { this.setState('toss'); this.vx += this.facing * 130; this.sTail.impulse(-this.swing * 40); SFX.axeSwing(this.x); }   // 한 발 내디디며 휘두름
    } else if (s === 'toss') {
      if (this.holding && ts >= 0.085) this.toss();
      if (ts >= d.bite.toss) this.finish();
    }
  }
  finish() {
    if (this.atk === 'roar') this.rushCD = 0;   // 포효하고 바로 돌진
    this.cooldown = this.def.cooldown * this.variance.cooldown; this.atk = null; this.rush = null; this.tearing = null; this.retarget = 0; this.setState('idle');
  }

  // 이빨 위치 (월드 바닥 좌표와 높이)
  jaws() { const H = this.H, v = this.view, m = this.mouth; return { x: this.x + v.gx(m.x * H, m.s * H), y: this.y + v.gy(m.x * H, m.s * H), z: m.h * H }; }

  // 좌우로 휘둘러 묾: 노린 적과, 그 옆에 있다가 휩쓸린 적
  snapHit() {
    const S = this.def.snap, H = this.H, w = this.world, f = this.facing, j = this.jaws(), t = this.target; let n = 0;
    for (const o of w.near(j.x, j.y, 1.2 * H, NEAR)) {
      if (!o.alive || !isFoe(this, o) || !this.inBite(o, o === t ? 0.12 : 0)) continue;
      if (o !== t && Math.hypot(o.x - j.x, (o.y - j.y) * 1.5) > 0.42 * H + o.radius) continue;
      const dx = o.x - this.x, dy = o.y - this.y;
      o.reached = true; o.takeHit(S.damage * (o === t ? 1 : S.side) * matchup('trex', o.type) * rnd(0.9, 1.1), f, -this.side * this.view.f * 0.9, S.knock, false, dx, dy); o.reached = false;
      if (o.alive && !o.blocked && (o.def.mass ?? 1) <= 2.6) o.stun?.(S.stun);
      if (o === t || !n) FX.impact(w.particles, o.x, o.y + 0.002, Math.min(j.z, 0.6 * (o.H || o.def.height)), H / 52);
      o.freeze = Math.max(o.freeze, 2); n++;
    }
    SFX.trexBite(j.x, n > 0);
    if (n) { this.pause = 2; w.camera.shake(1.8); }
  }
  // 짓밟기: 발밑의 적을 밟고, 둘레의 적은 밀려남
  stompHit() {
    const S = this.def.stomp, H = this.H, w = this.world, v = this.view, x = this.x + v.gx(0.36 * H, 0.19 * H), y = this.y + v.gy(0.36 * H, 0.19 * H); let left = S.crush;
    const L = []; for (const o of w.near(this.x, this.y, 1.8 * H, NEAR)) { const u = this.underfoot(o); if (u < 1.15) L.push([u, o]); }
    L.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
    for (const [u, o] of L) {
      const hit = u < 0.8 && left > 0, dx = o.x - this.x, dy = o.y - this.y; if (hit) left--;
      o.takeHit((hit ? S.damage : S.wave) * rnd(0.9, 1.1), dx || this.facing, dy * 1.5, S.knock * (hit ? 0.5 : 1), false, dx, dy);
      if (!hit && o.alive && canLift(o)) { const l = Math.hypot(dx, dy * 1.5) || 1; launch(this, o, dx / l * rnd(0.8, 1.2) * H, dy / l * 0.8 * H, rnd(0.34, 0.46)); }   // 땅이 울려 튕겨 오름
      else if (o.alive && !o.blocked) o.stun?.(S.stun * (hit ? 1.6 : 1));
    }
    this.sBob.impulse(-0.4); this.pause = 3; w.camera.shake(5);
    FX.slamRing(w.particles, x, y, 0.55 * H); FX.dust(w.particles, x, y, 9, 1.2); SFX.trexStep(this.x, 1); SFX.rhinoRam(x, L.length > 0);
  }
  // 돌진 한 걸음. 끝났으면 true
  rushHit(dt) {
    const R = this.def.rush, H = this.H, w = this.world, r = this.rush, v = this.view, b = w.bounds; let n = 0;
    r.left -= Math.hypot(this.vx, this.vy) * dt;
    for (const o of w.near(this.x, this.y, 2.2 * H, NEAR)) {
      if (!o.alive || !isFoe(this, o) || (o.alt || 0) > 14 || o.lifted > 0 || this.bumped.has(o)) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n, lat = dy * v.c - dx * v.n, big = (o.def.mass ?? 1) > 2.6 || o.manned || o.shieldOn, rr = big ? effR(this, o) - this.radius : o.radius;
      if (ax < -0.3 * H || ax > 1.15 * H + rr || Math.abs(lat) > 0.46 * H + rr) continue;
      this.bumped.add(o); n++;
      const sd = Math.sign(lat) || 1, kx = v.c - v.n * sd * 0.6, ky = v.n + v.c * sd * 0.6;
      this.sHead.impulse(big ? -30 : 26);
      FX.impact(w.particles, o.x, o.y + 0.002, 0.4 * (o.H || o.def.height), H / (big ? 30 : 46));
      if (big) {   // 큰 적: 온몸으로 들이받고 멈춰 그대로 물어뜯음
        o.reached = true; o.takeHit(R.ram * matchup('trex', o.type) * rnd(0.92, 1.05), kx, ky, R.knock * 2, false, dx, o.y - this.y); o.reached = false;
        if (o.shieldOn && o.blocked) o.shieldHits += 1;
        if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(R.stun * (o.type === 'rhino' ? 0.5 : 1));
        o.freeze = Math.max(o.freeze, 4); this.pause = 4; w.camera.shake(7); SFX.rhinoRam(this.x, true);
        this.target = o; this.vx *= 0.3; this.vy *= 0.3; this.combo = 1; this.snapAt = this.time;
        return true;
      }
      o.takeHit(R.damage * rnd(0.9, 1.1), kx, ky, R.knock * 0.5, false, dx, o.y - this.y);
      if (o.alive && canLift(o)) launch(this, o, kx * rnd(1.4, 2.6) * H, ky * K * rnd(1.4, 2.4) * H, rnd(0.5, 0.76));
    }
    if (n) { this.vx *= 0.95; this.vy *= 0.95; this.pause = 1; w.camera.shake(3.5); SFX.bash(this.x); FX.dust(w.particles, this.x + v.gx(0.7 * H), this.y + v.gy(0.7 * H), 4, 1); }
    const nx = this.x + r.x * 0.9 * H, ny = this.y + r.y * 0.3 * H;
    return r.left <= 0 || this.stateTime > R.max || nx < b.x0 || nx > b.x1 || ny < b.y0 || ny > b.y1;
  }
  // 큰 적을 문 채 고개를 흔들며 뒤로 잡아당겨 뜯음
  tear() {
    const B = this.def.bite, o = this.tearing, ts = this.stateTime, f = this.facing;
    if (!o || !o.alive || o.remove || o.airborne || !this.inBite(o, 0.35)) { this.finish(); return; }
    const n = Math.floor(ts / (B.tear / 3));
    if (n > this.ticks) {
      this.ticks = n; const j = this.jaws();
      o.reached = true; o.takeHit(B.tearDamage * matchup('trex', o.type), -f, 0, 640, false, o.x - this.x, o.y - this.y); o.reached = false;
      FX.impact(this.world.particles, j.x, j.y + 0.002, j.z, this.H / 60); SFX.trexBite(this.x, true); this.world.camera.shake(2.4);
    }
    if (ts >= B.tear) this.finish();
  }

  biteHit() {
    const d = this.def, H = this.H, w = this.world, B = d.bite, f = this.facing;
    let o = this.target && this.target.alive && this.inBite(this.target, 0.12) ? this.target : null;
    if (!o) {   // 피했으면 입 앞에 있는 다른 적
      const j = this.jaws(); let bl = 0.6 * H;
      for (const q of w.near(j.x, j.y, H, NEAR)) { if (!q.alive || !isFoe(this, q) || !this.inBite(q)) continue; const l = Math.hypot(q.x - j.x, (q.y - j.y) * 1.6) - q.radius; if (l < bl) { bl = l; o = q; } }
    }
    const j = this.jaws();
    SFX.trexBite(j.x, !!o);
    if (!o) return;
    const dx = o.x - this.x, dy = o.y - this.y, P = w.particles;
    this.pause = 3; w.camera.shake(2.5);
    FX.impact(P, o.x, o.y + 0.002, Math.min(j.z, 0.6 * (o.H || o.def.height)) + (o.alt || 0), H / 40);
    if (o.type === 'chicken') {   // 한입: 옆에 붙은 몇 마리까지
      let n = 0;
      for (const q of w.near(o.x, o.y, 0.5 * H, NEAR)) if (q.alive && q.type === 'chicken' && isFoe(this, q) && n < B.chicks && Math.hypot(q.x - o.x, (q.y - o.y) * 1.6) < 0.42 * H) { q.takeHit(q.hp + 9, f, 0, 120, false, dx, dy); n++; }
      return;
    }
    if (canLift(o)) {   // 물어 올림
      hold(this, o); this.holding = o; this.ticks = 0;
      this.bleed(o, B.damage * B.gnaw);
      this.setState('shake'); this.sHead.impulse(18);
      return;
    }
    o.reached = true;
    o.takeHit(B.damage * matchup('trex', o.type) * rnd(0.92, 1.05), f, dy * 0.02, B.knock, false, dx, dy);
    o.reached = false; o.freeze = Math.max(o.freeze, 4);
    if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(B.stun * (o.type === 'rhino' ? 0.4 : 1));
    if (o.shieldOn && o.blocked) { o.shieldHits += B.shieldTear; FX.dust(P, o.x, o.y, 3, 0.7); }   // 방패를 물어뜯음: 금이 더 감
    else if (o.alive && !o.airborne && !o.blocked) { this.tearing = o; this.ticks = 0; this.setState('tear'); }
  }
  // 물린 적은 입 안에서는 죽지 않고 던져져 떨어질 때 죽음 (그래야 던지는 데 의미가 있음)
  bleed(o, dmg) { o.hp = Math.max(1, o.hp - dmg); o.flash = 2; o.showHp(); }
  gripped() {   // 물고 있던 적이 없어졌으면 그만둠
    const o = this.holding;
    if (o && o.alive && !o.remove && o.heldBy === this) return true;
    this.holding = null; this.setState('recover'); return false;
  }
  shake(dt) {
    const B = this.def.bite, o = this.holding, ts = this.stateTime;
    if (!this.gripped()) return;
    const n = Math.floor(ts / (B.shake / 3));
    if (n > this.ticks && n < 3) { this.ticks = n; this.bleed(o, B.shakeDamage); this.world.camera.shake(1.6); SFX.trexBite(this.x, false); }
    if (ts >= B.shake) { this.throwAt = this.pickThrow(o); this.swing = this.view.c >= 0 ? 1 : -1; this.setState('coil'); }
  }
  // 던질 곳: 앞쪽의 다른 적 가운데 뭉쳐 있는 곳
  pickThrow(v) {
    const H = this.H, w = this.world; let best = null, bs = 0;
    for (const o of w.near(this.x, this.y, 6.5 * H, NEAR).slice()) {
      if (o === v || !o.alive || o.airborne || !isFoe(this, o)) continue;
      const ax = (o.x - this.x) * this.facing, l = Math.hypot(o.x - this.x, (o.y - this.y) * 1.4);
      if (ax < 2 * H || l > 6.5 * H) continue;
      let n = 1; w.grid.query(o.x, o.y, 0.6 * H, (q) => { if (q !== o && q !== v && q.alive && isFoe(this, q)) n++; });
      const s = Math.min(n, 5) - Math.abs(l - 4.2 * H) / H * 0.4 - Math.abs(o.y - this.y) / H * 0.7 + 3;
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }
  toss() {
    const o = this.holding, g = this.throwAt && this.throwAt.alive ? this.throwAt : null, f = this.facing, H = this.H, w = this.world, V = this.def.bite.throwSpeed;
    let dx = f * 5 * H, dy = this.view.n * 0.8 * H;
    if (g) { const t = Math.hypot(g.x - o.x, g.y - o.y) / V; dx = g.x + g.vx * t - o.x; dy = g.y + g.vy * t - o.y; }
    if (dx * f < 1.9 * H) dx = f * 1.9 * H;
    fling(o, dx, dy, clamp(Math.hypot(dx, dy) / V, 0.24, 0.62));   // 가까우면 내리꽂고, 멀면 포물선으로
    this.holding = null; this.throwAt = null; this.sHead.impulse(20);
    w.camera.shake(3); SFX.axeSwing(this.x);
    FX.dust(w.particles, this.x + f * 0.4 * H, this.y, 4, 0.9);
  }
  // 달려오는 길에 부딪힌 작은 적은 튕겨 나감 (한 번 달릴 때 한 놈에 한 번)
  trample() {
    const R = this.def.trample, H = this.H, w = this.world, v = this.view; let n = 0;
    for (const o of w.near(this.x, this.y, 1.6 * H, NEAR)) {
      if (!o.alive || !isFoe(this, o) || (o.def.mass ?? 1) > R.mass || (o.alt || 0) > 14 || this.bumped.has(o)) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n, lat = dy * v.c - dx * v.n;
      if (ax < -0.2 * H || ax > 0.85 * H + o.radius || Math.abs(lat) > 0.42 * H + o.radius) continue;
      this.bumped.add(o); n++;
      const sd = Math.sign(lat) || 1, kx = v.c - v.n * sd * 0.8, ky = v.n + v.c * sd * 0.8;
      o.takeHit(R.damage * rnd(0.9, 1.1), kx, ky, R.knock, false, dx, o.y - this.y);
      if (o.alive && !o.blocked) o.stun?.(R.stun);
    }
    if (n) { this.vx *= 0.93; this.vy *= 0.93; w.camera.shake(2); FX.dust(w.particles, this.x + v.gx(0.6 * H), this.y + v.gy(0.6 * H), 3, 0.9); SFX.bash(this.x); }
  }
  drop() { this.climbV = 0; this.holding = null; }
  // 문 적을 이빨 자리에 붙여 둠
  carry() {
    const o = this.holding; if (!o || o.heldBy !== this) return;
    const j = this.jaws();
    carryTo(o, j.x, j.y, Math.max(j.z, gripH(o) * 0.6));
    o.vx = this.vx; o.vy = this.vy;
  }

  // 물린 적의 기울기: 다리를 물려 거꾸로 매달린 채 고개 흔드는 대로 휘둘림
  //  던질 땐 뒤로 처졌다가(coil) 앞으로 쭉 뻗으며 놓임(toss)
  gripRot() { const s = this.state; return this.facing * (s === 'coil' ? 3.3 : s === 'toss' ? 1.3 : 2.7 + Math.sin(this.stateTime * 19 - 0.7) * 0.6); }
  get gripRate() { return this.state === 'toss' ? 20 : 9; }

  // 꼬리가 닿는 곳: 엉덩이 둘레와 옆구리 (머리 앞은 빠짐)
  inTail(o, more = 0) {
    if (o === this || !o.alive || !isFoe(this, o) || (o.alt || 0) > 14) return false;
    const H = this.H, v = this.view, dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n;
    const lat = Math.abs(dy * v.c - dx * v.n);
    return (ax < 0.15 * H || ax < 0.8 * H && lat > 0.35 * H) && Math.hypot(ax + 0.35 * H, lat) * 0.92 < (this.def.tail.r + more) * H + o.radius;
  }
  tailHit() {
    const d = this.def, H = this.H, w = this.world, T = d.tail, v = this.view; let n = 0;
    for (const o of w.near(this.x, this.y, 2.6 * H, NEAR)) {
      if (!this.inTail(o, 0.1)) continue;
      const dx = o.x - this.x, dy = o.y - this.y, sd = Math.sign(dx) || -this.facing;
      o.takeHit(T.damage * rnd(0.9, 1.1), sd, dy * 0.03, T.knock, false, dx, dy);
      if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(T.stun * (o.type === 'rhino' ? 0.4 : 1));
      o.freeze = Math.max(o.freeze, 3); n++;
    }
    const bx = this.x - v.gx(1.4 * H), by = this.y - v.gy(1.4 * H);
    FX.dust(w.particles, bx, by, n ? 6 : 4, 1);
    SFX.rhinoRam(bx, n > 0);
    if (n) { FX.impact(w.particles, bx, by + 0.002, 0.45 * H, H / 34); this.pause = 3; w.camera.shake(3.5); }
  }
  roarHit() {
    const d = this.def, H = this.H, w = this.world, R = d.roar, v = this.view;
    for (const o of w.near(this.x, this.y, R.r * H, NEAR)) {
      if (!o.alive || !isFoe(this, o) || o.fear === undefined || Math.hypot(o.x - this.x, (o.y - this.y) * 1.4) > R.r * H) continue;
      addFear(o, R.fear);
    }
    SFX.trexRoar(this.x); w.camera.shake(4);
    FX.dust(w.particles, this.x + v.gx(0.3 * H), this.y + v.gy(0.3 * H), 6, 1);
    for (let i = 0; i < 3; i++) w.particles.spawn({ kind: 'custom', drawFn: drawRoar, x: this.x, y: this.y + 1, z: 0, who: this, delay: i * 0.16, maxLife: 0.9, layer: 'top' });
  }

  // 독수리가 덮치기 직전: 고개를 들어 덥석 (ai/Sky.js)
  onDive(e, eta) {
    if (this.attacking || this.state === 'hit' || this.cooldown > 0.3) return false;
    const B = this.def.bite;
    this.target = e; this.retarget = 0.8; this.face(e.x - this.x); this.start('bite');
    this.stateTime = Math.max(0, B.windup + B.strike - Math.max(eta, 0.2));
    return true;
  }

  // ---- 맞았을 때 ----
  takeHit(dmg, dirx, diry, force, light = false, ax, ay) {
    dmg *= light ? this.def.lightArmor : this.def.armor;
    super.takeHit(dmg, dirx, diry, force, light, ax, ay);
    if (this.time < this.flashAt) this.flash = 0; else this.flashAt = this.time + 0.35;   // 여럿에게 맞을 때 큰 몸이 계속 하얗게 번쩍이지 않게
    if (this.holding && !light && dmg >= this.def.loosen) { this.drop(); if (this.alive) { this.atk = 'bite'; this.setState('recover'); } }   // 세게 맞으면 문 적을 놓침
  }
  onHit(dx, dy, k) { this.sBob.impulse(-Math.min(0.5, k * 0.004)); this.sHead.impulse(-dx * this.facing * Math.min(40, k * 0.25)); }
  onLightHit(dx) { this.sHead.impulse(-dx * this.facing * 1.5); }
  // 여럿이 번갈아 기절시켜 영영 못 움직이는 일이 없게, 한 번 비틀거린 뒤엔 잠깐 버팀
  stun(sec) {
    if (this.attacking || this.time < this.steadyAt) return;
    super.stun(Math.min(sec, this.def.stunMax)); this.steadyAt = this.time + this.def.steady;
  }
  onDie() { this.drop(); this.rush = null; this.tearing = null; this.flash = 3; this.target = null; this.atk = null; }

  updateDying(dt) {
    const t = this.stateTime, H = this.H, w = this.world;
    this.vx *= Math.exp(-4 * dt); this.vy *= Math.exp(-4 * dt);
    this.integrate(dt);
    this.deathK = clamp((t - 0.15) / 0.6, 0, 1);
    if (this.deathK >= 1 && !this.landed) {
      this.landed = true; SFX.bodyFall(this.x, true); w.camera.shake(6); this.sBob.impulse(-0.5);
      FX.dust(w.particles, this.x + this.view.gx(0.6 * H), this.y + this.view.gy(0.6 * H), 9, 1.3); FX.dust(w.particles, this.x - this.view.gx(0.6 * H), this.y - this.view.gy(0.6 * H), 7, 1.1);
    }
    if (!this.ghosted && t > 1) { this.ghosted = true; FX.ghost(w.particles, this.x + this.facing * 0.2 * H, this.y, 0.7 * H, this.def.colors.body, this.variance.scale * 1.7); }
    if (t > 3.2) this.alpha = Math.max(0, 1 - (t - 3.2) / 0.8);
    if (t > 4) this.remove = true;
    this.view.to(dt, this.view.t, 4);
    this.computePose(dt);
  }

  // ---- 움직임 ----
  // 두 발 걸음: 디딘 발은 몸이 나아간 만큼 뒤로 → 땅에 붙어 보임
  walk(dt) {
    const d = this.def, H = this.H, sp = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.runK = lerp(this.runK, clamp((sp - d.speed * 1.3) / (d.runSpeed * 0.9 - d.speed * 1.3), 0, 1), 1 - Math.exp(-6 * dt));
    const skid = this.atk === 'rush' && this.state === 'recover';   // 돌진을 멈출 땐 발을 버티고 미끄러짐
    this.mv = lerp(this.mv, skid || this.state === 'tear' || this.atk === 'stomp' ? 0 : clamp(sp / 26, 0, 1), 1 - Math.exp(-(skid ? 20 : 9) * dt));
    if (sp < 4 || skid) return;
    const p0 = this.phase; this.phase = (p0 + sp / H * this.beta() / (2 * this.stride()) * dt) % 1;
    if (Math.floor(p0 * 2) !== Math.floor(this.phase * 2) && sp > 14) {   // 한 발 디딤
      const r = this.runK, sd = this.phase < 0.5 ? 1 : -1, v = this.view, fx = this.x + v.gx(0.45 * H, sd * 0.2 * H), fy = this.y + v.gy(0.45 * H, sd * 0.2 * H);
      this.sBob.impulse(-0.14 - 0.16 * r); this.sHead.impulse(-6 - 6 * r); this.sTail.impulse(sd * 5);
      FX.dust(this.world.particles, fx, fy, r > 0.4 ? 4 : 2, 0.6 + 0.5 * r);
      this.world.camera.shake(0.8 + 1.4 * r); SFX.trexStep(this.x, r);
    }
  }
  beta() { return lerp(0.6, 0.44, this.runK); }
  stride() { return lerp(0.19, 0.42, this.runK) * Math.max(0.35, this.mv); }
  foot(off) {
    const b = this.beta(), A = this.stride(), ph = (this.phase + off) % 1, r = this.runK, home = 0.08;
    if (ph < b) { const k = ph / b; return [home + lerp(A, -A, k), 0, -34 * Math.max(0, (k - 0.6) / 0.4) ** 2 * (0.6 + 0.6 * r)]; }
    const k = (ph - b) / (1 - b); return [home + lerp(-A, A, ease(k)), Math.sin(Math.PI * k) * (0.1 + 0.11 * r), lerp(-34 * (0.6 + 0.6 * r), 4, k) - Math.sin(Math.PI * k) * 30];
  }

  computePose(dt) {
    const st = this.state, ts = this.stateTime, a = this.atk, d = this.def, H = this.H, mv = this.mv, r = this.runK, P = this.P;
    let q = POSE.stand, rate = 6;
    if (st === 'dying') { q = ts < 0.15 ? POSE.rear : POSE.dead; rate = ts < 0.15 ? 14 : 6; }
    else if (st === 'hit') { q = POSE.hit; rate = 12; }
    else if (st === 'shake') { q = POSE.shake; rate = 13; }
    else if (st === 'coil') { q = POSE.coil; rate = 15; }
    else if (st === 'toss') { q = ts < 0.3 ? POSE.toss : POSE.stand; rate = ts < 0.3 ? 25 : 8; }
    else if (st === 'tear') { q = POSE.tear; rate = 16; }
    else if (a === 'snap') { q = st === 'windup' ? POSE.snapW : st === 'strike' || ts < 0.05 ? this.biteAim() : POSE.snapW; rate = st === 'windup' ? 20 : st === 'strike' ? 34 : 12; }
    else if (a === 'rush') { q = st === 'windup' ? POSE.rushW : st === 'strike' ? POSE.rush : POSE.skid; rate = st === 'windup' ? 15 : 14; }
    else if (a === 'stomp') { q = st === 'windup' ? POSE.stompW : POSE.stomp; rate = st === 'windup' ? 17 : 34; if (st === 'recover' && ts > 0.1) { q = POSE.stand; rate = 10; } }
    else if (a === 'bite' && st === 'windup') { q = POSE.rear; rate = 13; }
    else if (a === 'bite' && st === 'strike') { q = this.biteAim(); rate = 30; }
    else if (a === 'bite' && st === 'recover') { q = ts < 0.1 ? this.biteAim() : POSE.stand; rate = ts < 0.1 ? 30 : 8; }
    else if (a === 'roar') { q = st === 'windup' ? POSE.roarW : st === 'strike' ? POSE.roar : POSE.stand; rate = st === 'windup' ? 11 : 10; }
    else if (a === 'tail') { q = st === 'windup' ? POSE.tailW : POSE.tailS; rate = st === 'windup' ? 10 : 20; if (st === 'recover' && ts > 0.12) { q = POSE.stand; rate = 7; } }
    else if (r > 0.3) q = POSE.run;
    else if (mv > 0.3) q = POSE.walk;
    const v = this.pose.to(dt, q, rate);
    for (const i in v) P[i] = v[i];
    if (a === 'tail' || st === 'coil' || st === 'toss') { P.sway *= this.swing; P.yaw *= this.swing; }
    // 걸음
    if (st !== 'dying' && mv > 0.01) {
      const n = this.foot(0), f = this.foot(0.5);
      P.Nx = lerp(P.Nx, n[0], mv); P.Nl = n[1] * mv; P.Na = n[2] * mv; P.Fx = lerp(P.Fx, f[0], mv); P.Fl = f[1] * mv; P.Fa = f[2] * mv;
      const c = Math.cos(this.phase * Math.PI * 4), s = Math.sin(this.phase * Math.PI * 2);
      P.hy += mv * (0.012 + 0.022 * r) * -c; P.sway += mv * s * (2.2 + 1.5 * r); P.yaw -= mv * s * 4; P.neck += mv * c * (1.6 + 2 * r); P.pitch += mv * r * 1.6 * -c;
    }
    // 출렁임과 숨쉬기
    const live = st === 'dying' ? 1 - this.deathK : 1, calm = live * (1 - mv);
    const bob = this.sBob.update(dt, 0), hd = this.sHead.update(dt, 0), tl = this.sTail.update(dt, 0);
    P.hy += clamp(bob, -0.08, 0.06) + Math.sin(this.time * 1.9) * 0.006 * calm;
    P.neck += clamp(hd, -26, 26) * 0.35 * live + Math.sin(this.time * 1.9 - 0.6) * 1.2 * calm; P.head += clamp(hd, -26, 26) * 0.5 * live;
    P.curl += Math.sin(this.time * 1.3) * 1.1 * live; P.sway += Math.sin(this.time * 0.9) * 2.2 * calm + tl * 0.12;
    if (st === 'idle' && !this.target) {   // 적이 없을 땐 두리번거리며 냄새를 맡음
      const g = Math.sin(this.time * 0.55 + this.id); P.yaw += clamp(g * 2, -1, 1) * 16; P.head += Math.max(0, Math.sin(this.time * 0.8)) * 5;
    }
    if (st === 'shake') { const w = Math.sin(ts * 19), g = Math.min(1, ts / 0.12); P.yaw += w * 34 * g; P.head += Math.cos(ts * 19) * 9 * g; P.pitch += Math.sin(ts * 9.5) * 2.5 * g; P.sway -= w * 6 * g; }
    if (st === 'tear') { const w = Math.sin(ts * 23), g = Math.min(1, ts / 0.08); P.yaw += w * 26 * g; P.head += Math.cos(ts * 23) * 11 * g; P.sway -= w * 7 * g; P.pitch += w * 3 * g; }
    if (a === 'snap') {   // 한쪽으로 젖혔다가 반대쪽으로 휘두르며 닫음
      const A = d.snap, k = st === 'windup' ? ease(ts / A.windup) * 38 : st === 'strike' ? lerp(38, -26, ts / A.strike) : -26 * (1 - ease(ts / A.recover));
      P.yaw += k * this.side; P.sway -= k * this.side * 0.24; if (st === 'recover') P.jaw = Math.min(P.jaw, 4);
    }
    if (a === 'roar' && st === 'strike') { const g = Math.sin(Math.PI * clamp(ts / d.roar.strike, 0, 1)); P.head += Math.sin(ts * 47) * 2.2 * g; P.jaw += Math.sin(ts * 39) * 3 * g; P.neck += Math.sin(ts * 5) * 3; P.yaw += Math.sin(ts * 7) * 9; }
    if (a === 'bite' && st === 'recover') P.jaw = Math.min(P.jaw, 34 * clamp(ts / 0.25, 0, 1) * 0.15);     // 딱 다물음
    this.mouth = mouthAt(P);
  }
  // 무는 자세: 목표까지 거리와 높이에 맞춤
  biteAim() {
    const t = this.target, H = this.H, B = BITE; if (!t) return B.farHi;
    if (t.airborne) return B.up;
    const L = Math.hypot(t.x - this.x, (t.y - this.y) / K) / H - (t.def.stretchX > 1 ? effR(this, t) * 0.5 / H : 0), kx = clamp((L - NEAR_X) / (FAR_X - NEAR_X), 0, 1), h = 0.6 * (t.H || t.def.height) / H, kh = clamp((h - 0.15) / 0.55, 0, 1);
    return mix(this.aim, mix(this.aim, B.nearLo, B.farLo, kx), mix(this.aim2, B.nearHi, B.farHi, kx), kh);
  }
  // 배치 중: 숨쉬며 두리번거림
  idleTick(dt) { this.time += dt; this.computePose(dt); }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H, v = this.view, m = Math.abs(v.n);
    ctx.globalAlpha = 0.16 * this.alpha; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy, (1.5 - 0.5 * m) * H, (0.15 + 0.22 * m) * H, v.c * v.n * 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  draw(ctx, a) {
    const { ox, oy } = this.interp(a), x = this.x + ox, y = this.y + oy, o = this.holding;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(x, y);
    drawTrex(ctx, this.P, this.view, this.H, charColors(this, this.def.colors), this.flash > 0, this.state === 'dying' ? 'dead' : this.state === 'hit' && this.stunDur > 0 ? 'dizzy' : '', this.time,
      o && o.heldBy === this ? () => { ctx.save(); ctx.translate(-x, -y); this.world.drawUnit(ctx, o, a); ctx.restore(); } : null);
    ctx.restore();
  }
  drawDebug(ctx) {
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state} ${this.atk || ''}`, this.x - 20, this.y + 14);
  }
}

// 포효: 입 앞에서 퍼져 나가는 소리 물결 (그림만)
function drawRoar(ctx, p) {
  const u = p.who, H = u.H, k = (p.life - p.delay) / (p.maxLife - 0.34);
  if (k <= 0 || k >= 1 || !u.alive || u.atk !== 'roar') return;
  const v = u.view, m = u.mouth, q = v.p(m.x * H, -m.h * H, m.s * H), x = (u.drawX ?? u.x) + q.x, y = (u.drawY ?? u.y) + q.y, g = v.p(H, -0.25 * H), a = Math.atan2(g.y, g.x), r = (0.3 + 1.5 * k) * H;
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#1a1a1a'; ctx.globalAlpha = 0.5 * (1 - k); ctx.lineWidth = 3 * (1 - k) + 1;
  ctx.beginPath(); ctx.arc(x, y, r, a - 0.5, a + 0.5); ctx.stroke();
  ctx.restore();
}
