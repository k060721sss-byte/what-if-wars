import { Unit } from './Unit.js';
import { STAND, LEGS, SHAPE, drawMammoth, aimTrunk, trunkTip, bodyXY } from './mammothArt.js';
import { View, PoseMix, K } from '../anim/View.js';
import { Spring } from '../anim/Spring.js';
import { clamp, lerp } from '../anim/Ease.js';
import { separation, isFoe, effR } from '../ai/Steering.js';
import { skyWait, swat } from '../ai/Sky.js';
import { charColors } from '../ai/Burn.js';
import { canLift, hold, carryTo, launch } from '../core/Lift.js';
import { matchup } from '../core/Matchup.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

// 매머드 (고대): 걸어다니는 성벽. 느리게 출발해 멈추지 않고 밀고 들어감.
//  - 밀고 가기: 걸을수록 빨라지고(기세 mo), 기세가 붙으면 앞의 작은 적을 밟고 밀어냄
//  - 돌파: 기세가 붙은 채 무리에 닿으면 상아를 낮추고 뚫고 지나가며 좌우로 튕겨 냄. 큰 적은 들이받음
//  - 상아 휘두르기: 앞에 있는 적을 한꺼번에 퍼 올려 날림. 좌우로 번갈아 이어짐
//  - 코로 패대기: 가벼운 적 하나를 감아 땅에 두 번 내리치고 던짐 (둘레의 적도 다침)
//  - 앞발 구르기: 여럿이 달라붙으면 뒷발로 일어섰다가 쾅 (충격파)
//  약점: 뒤로 돌아서는 게 느림. 털에 불이 잘 붙고, 불붙으면 싸움을 잊고 날뜀
//  자세 숫자의 뜻은 mammothArt.js, 수치는 defs.mammoth
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));
const sep = { x: 0, y: 0 }, SW = { x: 0, y: 0, run: false }, NEAR = [];

const at = (o) => ({ ...STAND, ...o });
const POSE = {
  stand: at({}),
  walk: at({ head: 1, tr: 8, c1: 2, c2: 9, ear: 0.15 }),
  run: at({ tuck: 0.09, pitch: -2, hy: 0, head: -7, tr: 34, c1: 7, c2: 15, ear: 0.7 }),                                     // 고개를 낮추고 코를 말아 상아를 앞세움
  call: at({ pitch: 4, head: 14, tr: 92, c1: 13, c2: 11, mouth: 1, ear: 1 }),                                       // 코를 들고 울부짖음
  sweepW: at({ pitch: -6, hy: 0.04, head: -22, yaw: -34, tr: -16, c1: -5, c2: -9, ear: 0.6 }),                     // 상아를 땅에 대고 옆으로 감음
  goreW: at({ pitch: 7, hy: -0.01, head: 17, tr: 60, c1: 11, c2: 15, mouth: 1, ear: 1 }),                       // 돌파 준비: 고개를 치켜듦
  gore: at({ tuck: 0.16, pitch: -5, hy: 0, head: -22, tr: 46, c1: 10, c2: 16, mouth: 0.6, ear: 1 }),                        // 돌파: 상아를 낮추고 코를 말아 올림
  swatW: at({ pitch: -2, head: -4, tr: -22, c1: -4, c2: -8, ear: 0.8 }),
  swatS: at({ pitch: 6, head: 18, tr: 128, c1: 5, c2: 3, mouth: 1, ear: 1 }),
  sweepS: at({ pitch: 5, hy: -0.02, head: 24, yaw: 34, tr: -10, c1: -6, c2: -12, mouth: 0.5, ear: 1 }),            // 반대쪽으로 퍼 올림
  rear: at({ rear: 33, hy: 0.02, head: 4, tr: 78, c1: 12, c2: 13, mouth: 1, ear: 1 }),
  stomp: at({ pitch: -9, hy: 0.09, head: -14, tr: 24, c1: 5, c2: 9, ear: 0.9 }),
  reach: at({ pitch: -3, head: 2, c1: -3, c2: 5, ear: 0.7 }),
  lift: at({ pitch: 6, hy: -0.02, head: 14, c1: 5, c2: 9, mouth: 0.8, ear: 1 }),
  slam: at({ pitch: -8, hy: 0.06, head: -12, c1: 2, c2: 4, ear: 0.6 }),
  hit: at({ pitch: -5, hy: 0.04, head: -14, tr: -6, c1: 0, c2: 5, ear: 0.4 }),
  panic: at({ pitch: 2, head: 10, tr: 100, c1: 9, c2: 12, mouth: 1, ear: 1 }),
  kneel: at({ hy: 0.13, pitch: -17, head: 16, tr: 74, c1: 8, c2: 8, mouth: 1, ear: 0.8 }),      // 앞무릎이 꺾이며 마지막 울음
  dead: at({ tuck: 0.12, hy: 0.36, pitch: -2, head: -15, tr: 66, c1: 3, c2: 1, mouth: 0.4 }),
};
// 코가 가리키는 방향(0 아래, 90 앞, 180 위)과 뻗은 길이(H): 들어 올렸을 때 → 땅에 내리쳤을 때
const UP = [158, 0.86], DOWN = [47, 0.86];
// 걸음 순서: 뒷발 → 같은 쪽 앞발 → 반대쪽 (코끼리는 빨리 가도 뛰지 않고 이 순서 그대로)
const PH = { HN: 0, FN: 0.25, HF: 0.5, FF: 0.75 }, IDS = ['HN', 'FN', 'HF', 'FF'];

export class Mammoth extends Unit {
  constructor(world, x, y) {
    super(world, 'mammoth', x, y);
    this.H = this.def.height * this.variance.scale;
    this.phase = Math.random();
    this.mo = 0; this.mv = 0;           // 기세 0~1 / 걷는 정도 0~1
    this.sBob = new Spring(1.8, 0.5); this.sHead = new Spring(1.9, 0.4); this.sTrunk = new Spring(1.3, 0.28); this.sFur = new Spring(1.5, 0.35);
    this.cooldown = rnd(0.1, 0.4);
    this.stompCD = rnd(0.5, 1.5); this.grabCD = rnd(0, 1); this.chargeCD = 0; this.gored = new Set(); this.callT = 0; this.called = false;
    this.atk = null; this.side = 1; this.holding = null; this.climbV = 0;
    this.flashAt = 0; this.steadyAt = 0; this.bumped = new Map(); this.rageA = 0; this.rageT = 0; this.rageEnd = 0; this.rageNext = 0;
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.pose = new PoseMix(STAND); this.P = { ...STAND, feet: { FN: [0, 0], FF: [0, 0], HN: [0, 0], HF: [0, 0] }, wag: 0 };
    this.view = new View(this.facing, 1.0);
    this.computePose(1 / 60);
  }
  get attacking() { const s = this.state; return s === 'windup' || s === 'strike' || s === 'recover' || s === 'slam'; }
  get running() { return this.mo > 0.55; }   // 밀고 들어오는 걸 본 사람은 겁을 먹음 (ai/Morale.js)
  get raging() { return this.burnT > 0 && this.time < this.rageEnd; }

  turn(dt) {
    const v = this.view, H = this.H, f = this.facing, t = this.target && this.target.alive ? this.target : null, sp = Math.hypot(this.vx, this.vy);
    if (this.state === 'hit' || this.state === 'slam' || (this.attacking && (this.state !== 'windup' || this.atk === 'stomp'))) v.to(dt, v.t, 3);
    else if (!this.raging && t && (this.attacking || sp < 10 || Math.hypot(t.x - this.x, t.y - this.y) < ((t.def.mass ?? 1) >= 6 ? 3.6 : 2.4) * H)) v.look(dt, f * Math.max((t.x - this.x) * f, ((t.def.mass ?? 1) >= 6 ? 1.9 : 0.9) * H), t.y - this.y, 3.6);
    else if (sp > 10) v.look(dt, f * Math.max(this.vx * f, 0.3 * sp), this.vy, 3.6);
    else v.to(dt, v.t, 3);
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; this.carry(); return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;
    this.cooldown -= dt; this.stompCD -= dt; this.grabCD -= dt; this.chargeCD -= dt; this.retarget -= dt; this.callT -= dt;
    if (this.burnT > 0 && this.time >= this.rageNext) { this.rageEnd = this.time + d.rage.time; this.rageNext = this.rageEnd + d.rage.calm; }   // 불에 놀라 한동안 날뛰다가, 정신 차리고 탄 채로 다시 싸움
    if (this.raging && this.attacking && this.state !== 'recover') this.stop();   // 불붙으면 하던 공격을 놓음
    if (!this.attacking && (this.retarget <= 0 || (this.target && !this.target.alive))) this.think();
    const t = this.target && this.target.alive ? this.target : null;
    let dvx = 0, dvy = 0, acc = d.accel, go = 0;

    if (this.raging && this.state !== 'hit') {
      // 날뜀: 제멋대로 방향을 바꾸며 내달림
      const b = this.world.bounds, m = 1.6 * H; this.rageT -= dt;
      const stuck = this.wasRage && this.rageT < 0.6 && Math.hypot(this.x - this.rageX, this.y - this.rageY) < 0.3 * H;   // 누가 막고 있으면 다른 쪽으로
      if (!this.wasRage || this.rageT <= 0 || stuck) {
        if (!this.wasRage) SFX.mammothCall(this.x);
        // 노리던 적의 반대쪽으로 튀어 나가거나 그대로 들이받고, 그다음부터는 마구 돎
        const q = this.wasRage ? null : this.target, close = q && Math.hypot(q.x - this.x, q.y - this.y) < 4 * H, sg = close && Math.random() < 0.3 ? -1 : 1;
        this.rageA = close ? Math.atan2((this.y - q.y) * sg, (this.x - q.x) * sg) + rnd(-0.6, 0.6) * (sg < 0 ? 0.3 : 1) : this.rageA + rnd(0.9, 2.2) * (Math.random() < 0.5 ? -1 : 1);
        this.wasRage = true; this.rageT = rnd(1, 1.7); this.rageX = this.x; this.rageY = this.y;
      }
      let ax = Math.cos(this.rageA), ay = Math.sin(this.rageA) * 0.7;
      if ((this.x < b.x0 + m && ax < 0) || (this.x > b.x1 - m && ax > 0)) { ax = -ax; this.rageA = Math.PI - this.rageA; }
      if ((this.y < b.y0 + m * 0.6 && ay < 0) || (this.y > b.y1 - m * 0.6 && ay > 0)) { ay = -ay; this.rageA = -this.rageA; }
      dvx = ax * d.rageSpeed * vs; dvy = ay * d.rageSpeed * vs; acc = d.accel * 3; go = 1;
      this.face(dvx);
    } else if (this.attacking) {
      acc = this.atk === 'charge' ? d.brake : d.decel;   // 돌파 뒤엔 발을 버티며 확 멈춤
      const st = this.state;
      if (this.atk === 'charge' && st !== 'recover') {   // 똑바로 밀고 나감
        const sp = d.charge.speed * vs * (st === 'windup' ? 0.6 : this.rammed ? 0.4 : 1); dvx = this.cx * sp; dvy = this.cy * sp; acc = d.accel * (this.rammed ? 12 : 7); go = 1;
      } else if (t && st === 'windup' && this.atk !== 'stomp' && this.atk !== 'swat') {   // 준비하면서도 계속 밀고 들어감
        this.face(t.x - this.x);
        dvx = this.facing * clamp(((t.x - this.x) * this.facing - (this.atk === 'grab' ? 1.45 * H : Math.max(1.15 * H, this.gap(t)))) * 3, -24, d.speed * 1.7) * vs; dvy = clamp((t.y - this.y) * 2.5, -55, 55);
      } else if (st === 'strike' && d[this.atk].lunge) { dvx = this.facing * d[this.atk].lunge * vs; acc = d.accel * 8; }
    } else if (this.state !== 'hit' && t) {
      if (this.cooldown <= 0 && this.choose(t)) { this.turn(dt); this.computePose(dt); this.carry(); return; }
      if (skyWait(this, t, SW)) { const k = d.speed * vs * (SW.run ? 1.8 : 1); dvx = SW.x * k; dvy = SW.y * k; this.face(t.x - this.x); }
      else {
        // 목표 옆(내가 온 쪽), 상아가 닿는 거리로. 벽에 막히면 반대쪽
        const b = this.world.bounds, reach = this.gap(t), dx = t.x - this.x;
        let f = Math.abs(dx) > 0.35 * H ? Math.sign(dx) : this.facing;
        if (Math.abs(clamp(t.x - f * reach, b.x0, b.x1) - t.x) < 0.7 * H) f = -f;
        const gx = t.x - f * reach - this.x, gy = t.y - this.y, l = Math.hypot(gx, gy);
        if (l > 0.12 * H) {
          const far = l > 0.7 * H, sp = (far ? lerp(d.speed, d.runSpeed * (l > 1.6 * H ? d.chase : 1), this.mo) : d.speed * clamp(l / (0.4 * H), 0.5, 1.3)) * vs;
          dvx = gx / l * sp; dvy = gy / l * sp * (far ? 0.85 : 1); if (far) go = 1;
        }
        this.face(l > 1.5 * H ? dvx : dx);
      }
    }
    if (!this.raging) this.wasRage = false;
    if (!this.attacking && this.state !== 'hit' && dvx * this.vx + dvy * this.vy < 0) acc = Math.max(acc, d.brake);   // 돌아설 땐 미끄러지지 않고 버티며 돎
    if (acc === d.brake && Math.hypot(this.vx, this.vy) > 90 && (this.skidT = (this.skidT || 0) - 1) <= 0) { this.skidT = 3; FX.dust(this.world.particles, this.x + this.vx * 0.3, this.y + this.vy * 0.3 + rnd(-6, 8), 3, 1.2); }
    // 기세: 앞으로 계속 가면 쌓이고, 멈추거나 돌아서면 빠짐
    const fwd = this.vx * this.facing > 0.4 * d.speed || Math.abs(this.vy) > 0.5 * d.speed;
    this.mo = clamp(this.mo + (go && fwd ? dt / d.moTime : -dt * (this.attacking ? (this.atk === 'charge' ? 0.2 : 0.5) : 1.4)), 0, 1);
    if (this.mo > 0.5 && !this.called) { this.called = true; this.callT = 0.9; SFX.mammothCall(this.x); }   // 처음 밀고 들어갈 때 한 번 울부짖음
    if (!this.attacking && !this.raging) { separation(this, this.world.grid, sep); dvx += sep.x * d.speed; dvy += sep.y * d.speed; }
    if (this.state === 'hit') { dvx = 0; dvy = 0; acc = d.decel; }
    if (!this.attacking && this.state !== 'hit') { const s = Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle'; if (this.state !== s) this.setState(s); }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    this.stage(dt);
    this.walk(dt);
    if (this.atk === 'charge') this.goreThrough(); else if (this.mo > d.trample.from || (this.raging && this.mv > 0.6)) this.trample(); else if (this.bumped.size) this.bumped.clear();
    this.turn(dt);
    this.computePose(dt);
    this.carry();
  }

  // ---- 판단 ----
  think() {
    this.retarget = 0.4;
    const H = this.H, w = this.world; let best = null, bs = Infinity;
    for (const o of w.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) * 1.4;
      let s = Math.hypot(dx, dy);
      if (o.airborne) s += 1e4; else if ((o.alt || 0) > 14) s += 6 * H;
      if (o === this.target) s -= 0.5 * H;
      if (s < 9 * H) s -= Math.min(6, w.near(o.x, o.y, 1.1 * H, NEAR).reduce((n, q) => n + (q.alive && isFoe(this, q) ? 1 : 0), -1)) * 0.25 * H;   // 뭉친 쪽으로
      if (dx * this.facing < 0) s += 0.9 * H;          // 돌아서기 싫어함
      if (s < bs) { bs = s; best = o; }
    }
    this.target = best;
  }
  face(dx) {   // 몸이 커서 자주 못 돌아섬
    const f = Math.sign(dx) || this.facing;
    if (f === this.facing || Math.abs(dx) < 0.25 * this.H || this.time - (this.faceAt ?? -9) < (this.raging ? 0.4 : 0.7)) return;
    this.facing = f; this.faceAt = this.time; this.mo *= 0.55;
  }
  // 상대와 마주 설 때 중심끼리의 거리
  gap(t) { return t.type === this.type ? (this.radius + t.radius) * 0.9 * this.def.selfStretch : Math.max(1.05 * this.H, effR(this, t) + this.radius); }
  // 상아가 쓸고 가는 앞쪽
  inSweep(o, more = 0) {
    const H = this.H, r = Math.max(o.def.stretchX > 1 ? effR(this, o) * 0.7 : o.radius, (o.def.mass ?? 1) >= 6 ? this.gap(o) * 1.1 - 1.62 * H : 0), ax = (o.x - this.x) * this.facing;
    return ax > 0.25 * H - r && ax < (1.62 + more) * H + r && Math.abs(o.y - this.y) * 1.6 < (0.85 + more) * H + r && !((o.alt || 0) > 14 && !(o.airborne && o.low));
  }
  // 코끝이 닿는 앞쪽
  inGrab(o, more = 0) { return canLift(o) && o.type !== 'chicken' && !o.wraith && this.inSweep(o, more) && (o.x - this.x) * this.facing > this.def.grab.near * this.H; }
  weight(o) { return o.type === 'chicken' ? 0.3 : (o.def.mass ?? 1) >= 2.6 ? 1.6 : 1; }
  // 지금 할 공격. 시작했으면 true
  choose(t) {
    const d = this.def, H = this.H, w = this.world, S = d.stomp, C = d.charge;
    if (this.chargeCD <= 0 && this.mo >= (this.gored0 ? C.from : C.first) && !t.airborne && (t.x - this.x) * this.facing > 0.4 * H && Math.hypot(t.x - this.x, (t.y - this.y) * 1.3) < (this.gored0 ? C.reach : C.reach0) * H) { this.start('charge'); return true; }
    if (this.stompCD <= 0 && this.view.c * this.facing > 0.35) {   // 몸이 다 돌아선 뒤에만 (일어선 채 도는 모습 방지)
      const cx = this.x + this.facing * 0.45 * H; let n = 0;
      for (const o of w.near(cx, this.y, S.r * H, NEAR)) if (o.alive && isFoe(this, o) && !((o.alt || 0) > 14) && Math.hypot(o.x - cx, (o.y - this.y) * 1.5) < S.r * 0.85 * H + o.radius) n += this.weight(o);
      if (n >= S.count) { this.start('stomp'); return true; }
    }
    let n = 0, best = null, bl = Infinity;
    for (const o of w.near(this.x, this.y, 3.3 * H, NEAR)) {
      if (!o.alive || o.airborne || !isFoe(this, o) || !this.inSweep(o)) continue;   // 하늘의 독수리는 휘두를 때쯤이면 떠나고 없음
      n += this.weight(o); const l = Math.hypot(o.x - this.x, (o.y - this.y) * 1.6); if (l < bl) { bl = l; best = o; }
    }
    if (!best) return false;
    const g = this.inGrab(t) ? t : this.inGrab(best) ? best : null;
    if (g && this.grabCD <= 0 && this.mo < 0.6 && n < 3.6) { this.target = g; this.start('grab'); return true; }
    if (!this.inSweep(t)) this.target = best;
    this.start('sweep'); return true;
  }
  start(a) {
    const d = this.def;
    this.combo = a === 'sweep' && this.atk0 === 'sweep' && this.time - this.endAt < 0.8;   // 이어지는 휘두르기는 준비가 짧음
    this.atk = a; this.sky = null; this.setState('windup');
    if (a === 'stomp') { this.stompCD = d.stomp.cooldown * this.variance.cooldown; SFX.mammothCall(this.x); }
    if (a === 'charge') {
      this.gored0 = true;
      const t = this.target, dx = t.x - this.x, dy = clamp(t.y - this.y, -0.6 * Math.abs(dx), 0.6 * Math.abs(dx)), l = Math.hypot(dx, dy) || 1;
      this.cx = dx / l; this.cy = dy / l; this.chargeCD = d.charge.cooldown * this.variance.cooldown; this.gored.clear(); this.nGore = 0; this.rammed = false; this.lastGore = 0; this.goreLen = l;
      SFX.mammothCall(this.x);
    }
    if (a === 'grab') this.grabCD = d.grab.cooldown * this.variance.cooldown;
    if (a === 'sweep') this.side = this.combo ? -this.side : this.target && (this.target.y - this.y) * this.facing > 0 ? -1 : 1;
  }
  stop() { this.drop(); this.atk0 = this.atk; this.endAt = this.time; this.atk = null; this.setState('idle'); }
  finish() {
    const d = this.def; let n = 0;
    for (const o of this.world.near(this.x, this.y, 3.3 * this.H, NEAR)) if (o.alive && isFoe(this, o) && this.inSweep(o, 0.1)) n++;
    this.cooldown = (n ? d.again : d.cooldown) * this.variance.cooldown; this.retarget = 0; this.stop();
  }

  // ---- 공격 단계 ----
  stage() {
    const s = this.state, ts = this.stateTime, d = this.def, A = d[this.atk];
    if (s === 'hit') { if (ts >= Math.max(0.2, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); } return; }
    if (s === 'windup' && ts >= (this.atk === 'swat' ? this.swatAt : A.windup * (this.combo ? 0.62 : 1))) {
      this.setState('strike'); this.swept = false;
      if (this.atk === 'sweep') { SFX.axeSwing(this.x); this.sHead.impulse(10); }
    } else if (s === 'strike' && this.atk === 'sweep' && !this.swept && ts >= A.hitAt) {   // 상아가 올라가는 순간 걸림
      this.swept = true; this.sweepHit();
    } else if (s === 'strike' && this.atk === 'swat') {
      if (this.sky && ts >= 0.04) { const x = this.sky.x; if (swat(this, A.damage, 1.5 * this.H)) SFX.rhinoRam(x, true); }
      if (ts >= A.strike) this.setState('recover');
    } else if (s === 'strike' && this.atk === 'charge') {   // 목표를 지나 조금 더 가면, 또는 큰 적에게 막히면 끝
      const b = this.world.bounds, m = 0.9 * this.H, wall = (this.cx > 0 ? this.x > b.x1 - m : this.x < b.x0 + m);
      if (ts >= Math.max(A.strike, this.goreLen / A.speed + 0.25) || wall || (this.rammed && ts - this.lastGore > 0.2) || ts * A.speed > this.goreLen + 1.3 * this.H) this.setState('recover');
    } else if (s === 'strike' && ts >= A.strike) {
      if (this.atk === 'grab') { this.grab(); return; }
      this.setState('recover');
      if (this.atk === 'stomp') this.stompHit();
    } else if (s === 'recover' && ts >= A.recover) this.finish();
    else if (s === 'slam') this.slamStep();
  }

  // 상아로 퍼 올림: 가벼운 적은 공중으로 날아가 떨어지며 다침, 무거운 적은 밀려남
  sweepHit() {
    const d = this.def, H = this.H, w = this.world, S = d.sweep, f = this.facing, P = w.particles; let n = 0, big = 0, up = 0;
    const L = []; for (const o of w.near(this.x, this.y, 3.3 * H, NEAR)) if (o !== this && o.alive && isFoe(this, o) && this.inSweep(o, 0.12)) L.push(o);
    const far = (o) => Math.abs((o.x - this.x) * f - 1.15 * H) + Math.abs(o.y - this.y) * 1.6;   // 상아 끝에 가까운 순서로 걸림
    L.sort((p, q) => far(p) - far(q) || p.id - q.id);
    for (const o of L) {
      const dx = o.x - this.x, dy = o.y - this.y; n++;
      o.reached = true;
      const heavy = (o.def.mass ?? 1) > 1.5 || !canLift(o) || up >= S.lifts;   // 상아 둘에 걸리는 만큼만 뜨고 나머지는 밀려남
      o.takeHit((heavy ? S.damage : S.damage * 0.55) * matchup('mammoth', o.type) * rnd(0.92, 1.06), f, dy * 0.012 + this.side * f * 0.35, heavy ? S.knock * ((o.def.mass ?? 1) >= 2.6 ? S.bigKnock : 1) : 60, false, dx, dy);
      o.reached = false;
      if (heavy) { big++; if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(S.stun * (o.type === 'rhino' ? 0.4 : 1)); if (o.shieldOn && o.blocked) o.shieldHits += S.shieldTear; }
      else { launch(o, this, f * rnd(110, 330), this.side * f * rnd(10, 150) + dy * 0.7, rnd(S.up * 0.72, S.up * 1.18)); up++; }
      o.freeze = Math.max(o.freeze, 3);
    }
    const bx = this.x + this.view.gx(1.35 * H), by = this.y + this.view.gy(1.35 * H);
    FX.dust(P, bx, by, n ? 5 : 3, 1);
    if (n) { FX.impact(P, bx, by + 0.002, 0.45 * H, H / (big ? 34 : 42)); this.freeze = 3; w.camera.shake(2.5 + Math.min(3, n * 0.6)); SFX.rhinoRam(bx, true); }
  }
  // 돌파: 앞에 걸리는 적을 상아로 좌우로 튕겨 내며 지나감
  goreThrough() {
    if (this.state !== 'strike') return;
    if ((this.dustT = (this.dustT || 0) - 1) <= 0) { this.dustT = 4; FX.dust(this.world.particles, this.x - this.cx * 0.7 * this.H, this.y - this.cy * 0.7 * this.H + rnd(-6, 10), 3, 1.3); }   // 뒤로 길게 끌리는 먼지
    const d = this.def.charge, H = this.H, w = this.world, f = this.facing;
    for (const o of w.near(this.x, this.y, 3.3 * H, NEAR)) {
      if (o === this || !o.alive || this.gored.has(o) || o.airborne || (o.alt || 0) > 14 || !isFoe(this, o)) continue;
      const big = (o.def.mass ?? 1) >= 2.6, r = big ? this.gap(o) * 1.08 : 1.3 * H + o.radius;
      const dx = o.x - this.x, dy = o.y - this.y, ax = dx * this.cx + dy * this.cy, lat = (dy * this.cx - dx * this.cy) * 1.5;
      if (ax < -0.1 * H || ax > r || Math.abs(lat) > 0.72 * H + o.radius) continue;
      this.gored.add(o); this.lastGore = this.stateTime;
      const sd = Math.sign(lat) || 1, bx = o.x - this.cx * o.radius;
      if (big) {
        o.takeHit(d.big * matchup('mammoth', o.type) * rnd(0.92, 1.06), this.cx, this.cy, d.knock, false, dx, dy);
        if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(d.stun * (o.type === 'rhino' ? 0.4 : 1));
        this.rammed = true; this.freeze = 5; o.freeze = Math.max(o.freeze, 5); w.camera.shake(8);
      } else {
        o.takeHit(d.damage * matchup('mammoth', o.type) * rnd(0.92, 1.06), this.cx, this.cy + sd * 0.8, 260, false, dx, dy);
        if (canLift(o) && this.nGore < d.lifts) { launch(o, this, this.cx * rnd(90, 230), this.cy * 120 + sd * rnd(110, 230), rnd(d.up * 0.7, d.up * 1.15)); this.nGore++; }
        else if (o.alive && !o.blocked) o.stun?.(d.stun);
        w.camera.shake(3); if (this.nGore % 3 === 1) this.freeze = 2;
      }
      FX.impact(w.particles, bx, o.y + 0.002, 0.42 * H, H / (big ? 26 : 44)); FX.dust(w.particles, bx, o.y, 3, 1); this.sHead.impulse(12 * f * sd * f);
      SFX.rhinoRam(o.x, big);
    }
  }
  // 내리꽂는 독수리를 코로 쳐 냄 (ai/Sky.js braceDive)
  onDive(e, eta) {
    if (this.attacking || this.state === 'hit' || this.raging) return false;
    this.target = e; this.start('swat'); this.sky = e; this.swatAt = Math.max(0.05, eta - 0.1); return true;
  }
  // 땅을 치는 충격파: 가운데일수록 아픔
  quake(x, y, r, dmg, edge, knock, stun, skip) {
    const w = this.world; let n = 0;
    for (const o of w.near(x, y, r + 50, NEAR)) {
      if (o === this || o === skip || !o.alive || !isFoe(this, o) || (o.alt || 0) > 14 || o.airborne) continue;
      const dx = o.x - x, dy = o.y - y, l = Math.max(0, Math.hypot(dx, dy * 1.5) - o.radius * 0.6);
      if (l > r) continue;
      const k = 1 - l / r; n++;
      o.takeHit(lerp(edge, dmg, clamp(k * 1.5, 0, 1)) * matchup('mammoth', o.type), dx || this.facing, dy, knock * (0.55 + 0.45 * k), false, dx, dy);
      if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(stun * (0.5 + 0.5 * k) * (o.type === 'rhino' ? 0.4 : 1));
    }
    return n;
  }
  stompHit() {
    const d = this.def, H = this.H, w = this.world, S = d.stomp, P = w.particles, x = this.x + this.view.gx(0.5 * H), y = this.y + this.view.gy(0.5 * H);
    this.quake(x, y, S.r * H, S.damage, S.edge, S.knock, S.stun);
    FX.slamRing(P, x, y, S.r * H * 0.9);
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; FX.dust(P, x + Math.cos(a) * 0.55 * H, y + Math.sin(a) * 0.3 * H, 2, 1.4); }
    w.camera.shake(8); this.freeze = 4; this.sBob.impulse(1.1); this.sHead.impulse(-22); SFX.mammothStomp(this.x);
  }

  // 코로 감아쥠
  grab() {
    const w = this.world, H = this.H; let o = this.target;
    if (!(o && o.alive && this.inGrab(o, 0.2))) {   // 피했으면 손 닿는 다른 적
      o = null; let bl = Infinity;
      for (const q of w.near(this.x, this.y, 3.3 * H, NEAR)) { if (!q.alive || !isFoe(this, q) || !this.inGrab(q)) continue; const l = Math.hypot(q.x - this.x - this.facing * 1.4 * H, q.y - this.y); if (l < bl) { bl = l; o = q; } }
    }
    if (!o) { this.setState('recover'); return; }
    hold(this, o); this.gx = o.x; this.gy = o.y; this.holding = o; this.nSlam = 0; this.hitDone = false; this.setState('slam'); SFX.eagleGrab(this.x, true);
  }
  // 한 번: 들어 올림(up) → 내리침(down) → 잠깐 누름(rest). 마지막엔 던짐
  slamStep() {
    const G = this.def.grab, o = this.holding, ts = this.stateTime, w = this.world, H = this.H;
    if (!o || !o.alive || o.remove || o.heldBy !== this) { this.holding = null; this.setState('recover'); return; }
    const last = this.nSlam >= G.slams;
    if (last) {   // 던지기: 내리치듯 휘두르다가 앞에서 놓음
      if (ts >= G.up + G.down * 0.55) this.toss();
      return;
    }
    if (!this.hitDone && ts >= G.up + G.down) {
      this.hitDone = true;
      o.hp = Math.max(1, o.hp - G.damage); o.flash = 2; o.showHp();   // 패대기로는 죽지 않고 던져져 떨어질 때 죽음
      this.quake(o.x, o.y, G.r * H, G.splash, G.splash * 0.5, G.knock, G.stun, o);
      FX.dust(w.particles, o.x, o.y, 8, 1.2); FX.impact(w.particles, o.x, o.y + 0.002, 4, H / 36);
      w.camera.shake(4.5); this.freeze = 3; SFX.apeSlam(o.x, true);
    }
    if (ts >= G.up + G.down + G.rest) { this.nSlam++; this.hitDone = false; this.setState('slam'); }
  }
  toss() {
    const o = this.holding, w = this.world, H = this.H, f = this.facing; let g = null, bs = Infinity;
    for (const q of w.near(this.x, this.y, 6 * H, NEAR)) {   // 앞쪽의 다른 적에게
      if (q === o || !q.alive || q.airborne || !isFoe(this, q)) continue;
      const ax = (q.x - this.x) * f, s = Math.abs(ax - 3.6 * H) + Math.abs(q.y - this.y) * 1.2; if (ax > 1.8 * H && s < bs) { bs = s; g = q; }
    }
    const T = 0.62, dx = g ? g.x - o.x : f * 3.4 * H, dy = g ? g.y - o.y : this.view.n * H;
    this.drop(); launch(o, this, clamp(dx / T, -620, 620), clamp(dy / T, -260, 260), 210);
    w.camera.shake(2.5); SFX.axeSwing(this.x); this.setState('recover');
  }
  drop() { this.climbV = 0; this.holding = null; }
  carry() {
    const o = this.holding; if (!o || o.heldBy !== this) return;
    const q = trunkTip(this.P, this.view, this.H), v = this.view, gx = v.gx(q.x, q.s), gy = v.gy(q.x, q.s);   // 바닥 자리와, 화면에 그려진 코끝까지의 높이
    const k = this.nSlam ? 1 : ease(this.stateTime / 0.14);   // 감는 동안 서 있던 자리에서 코끝으로 끌려옴
    carryTo(o, lerp(this.gx, this.x + gx, k), lerp(this.gy, this.y + gy, k), Math.max(0, gy - q.py) * k); o.vx = this.vx; o.vy = this.vy;
  }
  gripRot() {   // 코에 허리를 감긴 채 휘둘림: 들 땐 아래로 처지고 내리칠 땐 뒤로 끌림
    const G = this.def.grab, ts = this.stateTime, f = this.facing;
    return f * (ts < G.up ? -0.5 - 0.5 * ease(ts / G.up) : ts < G.up + G.down ? -1.5 : -1.42);
  }
  get gripRate() { return 16; }

  // 밀고 가는 길의 작은 적: 옆으로 튕기거나 밟힘
  trample() {
    const R = this.def.trample, H = this.H, w = this.world, v = this.view, k = this.raging ? 0.8 : this.mo; let n = 0;
    for (const o of w.near(this.x, this.y, 1.8 * H, NEAR)) {
      if (o === this || !o.alive || !isFoe(this, o) || ((o.def.mass ?? 1) > R.mass && !this.raging) || (o.alt || 0) > 14 || this.time - (this.bumped.get(o) ?? -9) < R.again) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n, lat = dy * v.c - dx * v.n;
      if (ax < -0.2 * H || ax > 1.15 * H + o.radius || Math.abs(lat) > 0.5 * H + o.radius) continue;
      this.bumped.set(o, this.time); n++;
      if ((o.def.mass ?? 1) > R.mass) { o.takeHit(R.ram, v.c, v.n, R.ramKnock, false, dx, o.y - this.y); FX.impact(w.particles, o.x - dx * 0.3, o.y + 0.002, 0.5 * H, H / 34); w.camera.shake(5); SFX.rhinoRam(this.x, true); this.rageT = Math.min(this.rageT, 0.25); continue; }
      const sd = Math.sign(lat) || 1, kx = v.c * 0.7 - v.n * sd, ky = v.n * 0.7 + v.c * sd;
      o.takeHit(R.damage * (0.6 + 0.4 * k) * rnd(0.9, 1.1), kx, ky, R.knock * (0.6 + 0.4 * k), false, dx, o.y - this.y);
      if (o.alive && !o.blocked) o.stun?.(R.stun);
    }
    if (n) { this.vx *= 0.96; this.vy *= 0.96; this.mo = Math.max(0, this.mo - 0.05 * n); w.camera.shake(2); FX.dust(w.particles, this.x + v.gx(0.7 * H), this.y + v.gy(0.7 * H), 4, 1); SFX.bash(this.x); }
  }

  // ---- 맞았을 때 ----
  takeHit(dmg, dirx, diry, force, light = false, ax, ay) {
    // 상아가 못 막는 뒤쪽·옆구리로 파고든 공격은 더 아픔
    const bx = ax ?? dirx, by = ay ?? diry, back = !light && -(bx * this.view.c + by / K * this.view.n) / (Math.hypot(bx, by / K) || 1) < 0.1;
    super.takeHit(dmg * (light ? this.def.lightArmor : this.def.armor * (back ? this.def.flank : 1)), dirx, diry, force, light, ax, ay);
    if (back && this.alive) { this.sBob.impulse(0.32); this.sFur.impulse(dirx * 5); this.sHead.impulse(14); }   // 약한 곳을 맞으면 크게 움찔
    if (this.time < this.flashAt) this.flash = 0; else this.flashAt = this.time + 0.35;   // 여럿에게 맞을 때 큰 몸이 계속 번쩍이지 않게
  }
  onHit(dx, dy, k) { this.sBob.impulse(Math.min(0.4, k * 0.004)); this.sHead.impulse(-dx * this.facing * Math.min(24, k * 0.2)); this.sFur.impulse(dx * 2); }
  // 박힌 화살: 날아온 쪽 몸통의 한 점 (몸을 따라 움직임). 지저분하지 않게 마지막 8개만 보임
  stickAt(ux) {
    const fr = -ux * this.facing;
    return [clamp(fr * 0.2 - 0.2 + rnd(-0.6, 0.6), -0.85, 0.5), rnd(-0.95, -0.45), 0.36 * this.view.f, this.stuckN = (this.stuckN || 0) + 1];
  }
  stickXY(a) { if (a[3] <= this.stuckN - 8) return null; const p = bodyXY(this.P, this.view, this.H, a); return [(this.drawX ?? this.x) + p[0], (this.drawY ?? this.y) + p[1]]; }
  onLightHit(dx) { this.sFur.impulse(dx * 0.8); }
  stun(sec) {   // 어지간해선 안 비틀거림
    if (this.attacking || this.raging || this.time < this.steadyAt) return;
    super.stun(Math.min(sec, this.def.stunMax)); this.steadyAt = this.time + this.def.steady; this.mo *= 0.4;
  }
  onDie() { this.drop(); this.flash = 3; this.target = null; this.atk = null; }

  updateDying(dt) {
    const t = this.stateTime, H = this.H, w = this.world, v = this.view;
    this.vx *= Math.exp(-3.5 * dt); this.vy *= Math.exp(-3.5 * dt);
    this.integrate(dt);
    this.deathK = clamp((t - 0.7) / 0.42, 0, 1) ** 2;   // 앞무릎이 먼저 꺾이고, 버티다가 옆으로 쓰러짐
    if (t > 0.3 && !this.knelt) { this.knelt = true; SFX.mammothStomp(this.x); w.camera.shake(3); FX.dust(w.particles, this.x + v.gx(0.5 * H), this.y + v.gy(0.5 * H), 8, 1.2); }
    if (this.deathK >= 1 && !this.landed) {
      this.landed = true; SFX.bodyFall(this.x, true); w.camera.shake(9); this.sBob.impulse(-0.7);
      for (const k of [-0.7, 0, 0.7]) FX.dust(w.particles, this.x + v.gx(k * H), this.y + v.gy(k * H) + 0.1 * H, 11, 1.9);
    }
    if (!this.ghosted && t > 1.4) { this.ghosted = true; FX.ghost(w.particles, this.x + this.facing * 0.2 * H, this.y, 0.8 * H, this.def.colors.fur, this.variance.scale * 2); }
    if (t > 3.3) this.alpha = Math.max(0, 1 - (t - 3.3) / 0.8);
    if (t > 4.1) this.remove = true;
    this.computePose(dt);   // 쓰러지는 동안엔 돌지 않음
  }

  // ---- 움직임 ----
  stride() { return lerp(0.13, 0.22, this.mo) + (this.atk === 'charge' ? 0.1 : 0); }
  walk(dt) {
    const d = this.def, H = this.H, v = this.view, sp = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.mv = lerp(this.mv, clamp(sp / 24, 0, 1), 1 - Math.exp(-8 * dt));
    if (sp < 3) return;
    const p0 = this.phase, B = 0.64; this.phase = (p0 + sp / H * B / (2 * this.stride() * Math.max(0.4, this.mv)) * dt) % 1;
    for (const id of ['FN', 'FF']) {   // 앞발을 디딜 때마다 쿵
      const a = (p0 - PH[id] + 1) % 1, b = (this.phase - PH[id] + 1) % 1; if (b >= a || sp < 12) continue;
      const k = this.mo, s = LEGS[id].near ? 0.22 : -0.22;
      this.sBob.impulse(0.18 + (this.atk === 'charge' ? 0.45 : 0.2) * k); this.sHead.impulse(-4 - 5 * k); this.sTrunk.impulse(26 + 20 * k);
      FX.dust(this.world.particles, this.x + v.gx(0.5 * H, s * H * v.f), this.y + v.gy(0.5 * H, s * H * v.f), k > 0.4 ? 4 : 2, 0.6 + 0.5 * k);
      this.world.camera.shake(0.7 + 1.3 * k); SFX.mammothStep(this.x, k);
    }
  }
  computePose(dt) {
    const st = this.state, ts = this.stateTime, a = this.atk, d = this.def, H = this.H, mv = this.mv, P = this.P, G = d.grab;
    let q = POSE.stand, rate = 5, chord = null;
    if (st === 'dying') { q = ts < 0.7 ? POSE.kneel : POSE.dead; rate = ts < 0.7 ? 7 : 8; }
    else if (st === 'hit') { q = POSE.hit; rate = 10; }
    else if (st === 'slam') {
      const last = this.nSlam >= G.slams, up = ts < G.up, k = up ? ease(ts / G.up) : Math.pow(clamp((ts - G.up) / G.down, 0, 1), 1.6);
      const from = up ? DOWN : UP, to = up ? UP : last ? [100, 1] : DOWN; q = up ? POSE.lift : last ? POSE.call : POSE.slam; rate = up ? 13 : 24;
      chord = [lerp(from[0], to[0], k), lerp(from[1], to[1], k)];
    } else if (a === 'sweep') { q = st === 'windup' ? POSE.sweepW : st === 'strike' || ts < 0.1 ? POSE.sweepS : POSE.walk; rate = st === 'windup' ? (this.combo ? 17 : 11) : st === 'strike' || ts < 0.1 ? 22 : 7; }
    else if (a === 'stomp') { q = st === 'windup' ? POSE.rear : st === 'strike' || ts < 0.16 ? POSE.stomp : POSE.stand; rate = st === 'windup' ? 8.5 : st === 'strike' || ts < 0.16 ? 26 : 6; }
    else if (a === 'charge') { q = st === 'recover' ? POSE.sweepS : st === 'windup' && ts < 0.2 ? POSE.goreW : POSE.gore; rate = st === 'recover' ? 12 : 17; }
    else if (a === 'swat') { q = st === 'windup' ? POSE.swatW : ts < 0.14 || st === 'strike' ? POSE.swatS : POSE.walk; rate = st === 'windup' ? 14 : st === 'strike' ? 26 : 7; }
    else if (a === 'grab') { q = POSE.reach; rate = 12; if (st !== 'recover') chord = this.reachTo(clamp(st === 'windup' ? ts / d.grab.windup : 1, 0, 1)); }
    else if (this.raging) { q = POSE.panic; rate = 9; }
    else if (this.callT > 0) { q = POSE.call; rate = 8; }
    else if (this.mo > 0.35) q = POSE.run;
    else if (mv > 0.3) q = POSE.walk;
    if (q.yaw) q = { ...q, yaw: q.yaw * this.side };   // 휘두르는 쪽
    const v = this.pose.to(dt, q, rate);
    for (const i in v) P[i] = v[i];
    const live = 1 - this.deathK, calm = live * (1 - mv);
    // 네 발
    const A = this.stride() * mv, B = 0.64, up = 0.075 + (a === 'charge' ? 0.17 : 0.06) * this.mo;
    for (const id of IDS) {
      const F = P.feet[id], L = LEGS[id], ph = (this.phase - PH[id] + 1) % 1; let x, l = 0;
      if (ph < B) x = lerp(A, -A, ph / B); else { const k = (ph - B) / (1 - B); x = lerp(-A, A, ease(k)); l = Math.sin(Math.PI * k) * up * mv; }
      F[0] = L.x + x + this.deathK * (L.front ? 0.24 : -0.16); F[1] = l * live - this.deathK * (L.near ? 0.2 : 0.09);   // 옆으로 누우면 다리가 보는 쪽으로 뻗음
    }
    // 출렁임·숨쉬기
    const c2 = Math.cos(this.phase * Math.PI * 4), s1 = Math.sin(this.phase * Math.PI * 2), bob = this.sBob.update(dt, 0), hd = this.sHead.update(dt, 0);
    P.hy += clamp(bob, -0.05, 0.09) + mv * live * 0.012 * c2 + Math.sin(this.time * 1.7) * 0.006 * calm;
    P.pitch += mv * live * s1 * (a === 'charge' ? 4.2 : 1.3); P.head += (clamp(hd, -20, 20) * 0.5 + mv * c2 * 1.8) * live + Math.sin(this.time * 1.7 - 0.6) * 1.1 * calm; P.yaw += mv * live * s1 * 4;
    const tk = this.sTrunk.update(dt, clamp(-this.vx * this.facing * 0.06, -12, 12));
    if (!chord) { P.tr += clamp(tk, -30, 30) * 0.5 * live + Math.sin(this.time * 1.1 + this.id) * 4 * calm; P.c2 += clamp(tk, -30, 30) * 0.12 * live + Math.sin(this.time * 1.1 - 0.9 + this.id) * 2.2 * calm; P.ts = (Math.sin(this.time * 0.8) * 1.5 * calm + s1 * mv * 2) * live; }
    P.lean = clamp(this.sFur.update(dt, -(this.vx + this.kx) * 0.006), -0.9, 0.9) * live;
    P.ear += Math.max(0, Math.sin(this.time * 2.3 + this.id) - 0.72) * 1.8 * calm;   // 가끔 귀를 펄럭임
    P.wag = this.time * 2.4;
    if (st === 'idle' && !this.target) P.yaw += clamp(Math.sin(this.time * 0.5 + this.id) * 2, -1, 1) * 14;
    if (this.raging) { P.head += Math.sin(this.time * 13) * 6; P.yaw += Math.sin(this.time * 9) * 16; }
    if (a === 'stomp' && st === 'windup') { P.tr += Math.sin(ts * 30) * 3; P.head += Math.sin(ts * 26) * 1.5; }
    if (P.rear > 0 && this.view.n < 0) P.rear *= 1 + 0.45 * this.view.n;   // 뒷모습에선 덜 일어서야 얼굴이 가려지지 않음
    if (chord) aimTrunk(P, chord[0], chord[1]);
  }
  // 잡을 적에게 코를 뻗음: k = 0~1
  reachTo(k) {
    const t = this.target; if (!t) return DOWN;
    const v = this.view, dx = t.x - this.x, dy = (t.y - this.y) / K, ax = (dx * v.c + dy * v.n) / this.H, h = 0.5 * (t.H || t.def.height) / this.H;
    const X = Math.max(0.3, ax - 1), Y = 0.74 - h; return [lerp(20, Math.atan2(X, Y) * 180 / Math.PI, ease(k)), lerp(0.7, clamp(Math.hypot(X, Y), 0.5, 1.05), ease(k))];
  }
  idleTick(dt) { this.time += dt; this.computePose(dt); }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H, v = this.view, m = Math.abs(v.n);
    ctx.globalAlpha = 0.16 * this.alpha; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox - v.gx(0.08 * H), this.y + oy - v.gy(0.08 * H), (1.02 - 0.22 * m) * H, (0.17 + 0.16 * m) * H, v.c * v.n * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  draw(ctx, a) {
    const { ox, oy } = this.interp(a), x = this.x + ox, y = this.y + oy, o = this.holding;
    ctx.save(); ctx.globalAlpha = this.alpha; ctx.translate(x, y);
    if (this.deathK) ctx.transform(1, 0, 0.2 * this.deathK * this.facing, 1 - 0.17 * this.deathK, 0, 0);   // 보는 쪽으로 넘어가 눕는 만큼 낮아짐
    drawMammoth(ctx, this.P, this.view, this.H, charColors(this, this.def.colors), SHAPE, {
      white: this.flash > 0, dead: this.state === 'dying', mad: this.attacking || this.mo > 0.4,
      held: o && o.heldBy === this ? () => { ctx.save(); ctx.translate(-x, -y); this.world.drawUnit(ctx, o, a); ctx.restore(); } : null });
    ctx.restore();
  }
  drawDebug(ctx) {
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state} ${this.atk || ''} ${this.mo.toFixed(2)}`, this.x - 20, this.y + 14);
  }
}
