import { Unit } from './Unit.js';
import { matchup } from '../core/Matchup.js';
import { Spring } from '../anim/Spring.js';
import { View, K, PoseMix } from '../anim/View.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe, touchR, effR } from '../ai/Steering.js';
import { skyWait, swat } from '../ai/Sky.js';
import { nativeRandom } from '../core/rng.js';
import * as FX from '../fx/effects.js';
import { rubble, angerMark } from '../fx/rubble.js';
import * as SFX from '../audio/Sfx.js';
import { IDLE, KS, drawGolem, drawParts, golemParts, tumble, restY } from './golemArt.js';
import { MOVES, STAGGER, poseAt } from './golemPose.js';
import { flight } from '../core/Boulders.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 }, SW = { x: 0, y: 0, run: false }, NEAR = [], KEY = {};
const YK = 1.5;                       // 판정할 때 위아래 거리 보정
const STEP = 0.4, HOLD = 0.07;        // 초: 한 발 옮기는 시간 / 두 발 다 딛고 있는 시간
const HOME = 0.23;                    // ×H, 발 간격의 반
const dist = (u, o) => Math.hypot(o.x - u.x, (o.y - u.y) * YK);
const gap = (u, o) => dist(u, o) - effR(u, o);        // 내 중심에서 상대 몸 가장자리까지

// 세게 맞은 순간의 색: 온통 하얗게 하지 않고 밝아지기만 해서 돌 모양이 남음
const PALE = ['#ffffff', '#efece4', '#d3cfc5'];
const HIT = { stone: PALE, far: PALE, core: '#bdb5a8', moss: '#dbe8b8', eye: '#ffd45e', glow: 'rgba(255,196,60,.35)', crack: '#8d8880' };

// 골렘: 느린 바위 거인. 총알·물기엔 끄떡없고, 둘러싸이면 한 바퀴 쓸어내고, 멀면 바위를 뽑아 던지고,
//  아군이 얻어맞으면 가슴을 두드려 적을 자기한테 끌어옴. 부서지면 작은 골렘 셋으로 갈라져 계속 싸움
export class Golem extends Unit {
  constructor(world, x, y, type = 'golem') {
    super(world, type, x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.aim = new View(this.facing);      // 실제로 겨누는 방향
    this.view = new View(this.facing);     // 그리는 방향 (옆을 볼 땐 앞쪽으로 조금 틀어 얼굴이 보이게)
    this.popT = -(this.def.popDelay || 0);
    this.cooldown = rnd(0.1, 0.4); this.spinCD = 0; this.throwCD = rnd(0.2, 1.4); this.tauntCD = this.def.taunt ? rnd(this.def.taunt.first, this.def.taunt.first + 1) : 0;
    this.atk = null; this.think = 0; this.staggerCD = 0; this.chipCD = 0; this.flashAt = -9; this.crack = 0; this.barUp = 0; this.punchN = Math.random() < 0.5;
    this.spinA = 0; this.hitSet = new Set();
    this.mix = new PoseMix(IDLE); this.pose = { ...IDLE }; this.feet = { Nx: 0, Nl: 0, Ns: HOME, Fx: 0, Fl: 0, Fs: -HOME };
    this.sLean = new Spring(1.5, 0.5); this.sBob = new Spring(2.2, 0.45); this.sRoll = new Spring(1.2, 0.6);
    this.turnView(0);
    this.legs = [1, -1].map((sd) => ({ sd, x: x + this.gx(0, sd * HOME * H), y: y + this.gy(0, sd * HOME * H), lift: 0, t: -1 }));
    this.stepI = Math.random() < 0.5 ? 0 : 1; this.hold = 0;
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  get rising() { return this.popT < this.def.popTime; }
  // 몸 기준 (앞 x, 옆 s) → 화면 바닥 좌표
  gx(x, s = 0) { return x * this.view.c - s * this.view.n; }
  gy(x, s = 0) { return x * this.view.n * K + s * this.view.c * KS; }

  turnView(dt) {
    if (dt) { const a = this.aim; a.to(dt, a.t, this.def.turn); }
    const a = this.aim.a, right = Math.cos(a) >= 0, e = right ? a : Math.atan2(Math.sin(a), -Math.cos(a)), q = e / 0.35, b = e + 0.3 * Math.exp(-q * q);
    this.view.set(right ? b : Math.PI - b);
  }
  // 위쪽(뒷모습)으로는 덜 돌아서 얼굴이 되도록 보이게
  lookAt(x, y) { if (y < 0) y *= 0.6; if (Math.abs(x) + Math.abs(y) > 2) { this.aim.t = Math.atan2(y / K, x); this.facing = x >= 0 ? 1 : -1; } }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    const up = (this.atk === 'slam' || this.atk === 'throw') && (this.state === 'windup' || this.state === 'strike');
    this.barUp += ((up ? 0.3 * this.H : 0) - this.barUp) * Math.min(1, dt * 9);
    this.time += dt; this.stateTime += dt; this.chipCD -= dt; this.staggerCD -= dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    if (this.rising) { this.rise(dt); return; }
    this.cooldown -= dt; this.spinCD -= dt; this.throwCD -= dt; this.tauntCD -= dt; this.think -= dt;
    if (!this.attacking) {
      this.retarget -= dt;
      if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.4; this.target = findTarget(this, this.world.units); }
    }
    const d = this.def, t = this.target && this.target.alive ? this.target : null, go = { x: 0, y: 0 };
    if (this.attacking) this.attackStep(t);
    else if (this.state === 'hit') { if (this.stateTime > 0.45) this.setState('idle'); }
    else if (t) this.act(t, go);
    if (!this.attacking && this.state !== 'hit') {
      separation(this, this.world.grid, sep); go.x += sep.x * d.speed; go.y += sep.y * d.speed;
      const s = Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle'; if (this.state !== s) this.setState(s);
    }
    const ex = go.x - this.vx, ey = go.y - this.vy, el = Math.hypot(ex, ey), step = (el > 0 && go.x * go.x + go.y * go.y > 1 ? d.accel : d.decel) * dt;
    if (el <= step) { this.vx = go.x; this.vy = go.y; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    this.turnView(dt);
    this.walk(dt);
    this.computePose(dt);
  }
  // 배치 중: 돌이 모여 몸이 되고, 그 뒤엔 천천히 숨 쉼
  idleTick(dt) {
    this.prevX = this.x; this.prevY = this.y; this.time += dt;
    if (this.rising) { this.rise(dt); return; }
    this.aim.t = this.facing > 0 ? 0 : Math.PI; this.turnView(dt); this.plant(); this.computePose(dt);
  }
  rise(dt) {
    const d = this.def, was = this.popT;
    this.popT += dt;
    this.vx = this.vy = 0; this.integrate(dt); this.plant(); this.computePose(dt);
    if (was < 0 && this.popT >= 0) FX.dust(this.world.particles, this.x, this.y, 5, 0.6);
    if (!this.rising) { this.sBob.impulse(0.5); FX.dust(this.world.particles, this.x, this.y, d.pieces ? 8 : 4, d.pieces ? 1.1 : 0.6); SFX.golemStep(this.x); }
  }

  // --- 판단 ---
  act(t, go) {
    const d = this.def, H = this.H, vs = this.variance.speed, dx = t.x - this.x, dy = t.y - this.y;
    if (!t.airborne || Math.abs(dx) > 0.7 * H) this.lookAt(dx, dy);      // 머리 위를 맴도는 독수리를 따라 고개를 휙휙 돌리지 않음
    if (skyWait(this, t, SW)) { const k = d.speed * vs * (SW.run ? 1.8 : 1); go.x = SW.x * k; go.y = SW.y * k; return; }
    if (this.think <= 0 && this.cooldown <= 0) { this.think = 0.12; if (this.choose(t)) return; }
    const M = d.slam || d.punch, near = gap(this, t) < (M.reach + M.r * 0.55) * H, high = t.alt > 14;
    if (high ? Math.abs(dx) > H || Math.abs(dy) > 0.6 * H : !near || dist(this, t) > touchR(this, t) * 1.5) {
      const q = near ? 1.8 : 1.15, m = Math.hypot(dx, dy * q) || 1;      // 붙을 땐 옆에 나란히 서는 쪽으로
      go.x = (dx / m) * d.speed * vs; go.y = ((dy * q) / m) * d.speed * vs;
    }
  }
  // 지금 쓸 공격을 고름. 시작했으면 true
  choose(t) {
    const d = this.def, H = this.H, w = this.world, high = (t.alt || 0) > 14;
    if (d.punch) { if (high || gap(this, t) > (d.punch.reach + d.punch.r * 0.8) * H) return false; this.punchN = !this.punchN; return this.begin('punch'); }
    let n = 0, back = 0, away = 0, rush = 0;
    for (const o of w.near(this.x, this.y, Math.max(d.taunt.r, d.spin.r) * H + 60, NEAR)) {
      if (!o.alive || !isFoe(this, o) || (o.alt || 0) > 30) continue;
      const g = gap(this, o);
      if (g < d.spin.r * H * 0.92) { n++; if ((o.x - this.x) * this.aim.c + ((o.y - this.y) / K) * this.aim.n < -0.15 * H) back++; }
      if (g < d.taunt.r * H && this.canTaunt(o)) away++;
      if (!o.def.ranged && o.target === this && g < 3 * H) rush++;       // 금방 달라붙을 적: 바위 뽑을 틈이 없음
    }
    if (this.spinCD <= 0 && (n >= d.spin.many || (n >= 2 && back >= 1))) return this.begin('spin');
    if (this.tauntCD <= 0 && away >= 2 && this.hp > this.maxHp * 0.15 && this.hasFriend()) return this.begin('taunt');
    if (!high && gap(this, t) < (d.slam.reach + d.slam.r * 0.7) * H) { this.target = this.pickSlam(t); return this.begin('slam'); }
    if (this.throwCD <= 0 && !rush && n === 0 && (this.rockAt = this.pickThrow())) return this.begin('throw');
    return false;
  }
  // 내려칠 쪽: 한 번에 가장 많이 맞는 적 (비슷하면 원래 목표)
  pickSlam(t) {
    const M = this.def.slam, H = this.H, L = NEAR.filter((o) => o.alive && isFoe(this, o) && (o.alt || 0) <= 14 && gap(this, o) < (M.reach + M.r * 0.7) * H);
    let best = t, bs = 0;
    for (const o of L) { let s = o === t ? 0.5 : 0; for (const q of L) if (dist(o, q) < M.r * H + q.radius) s++; if (s > bs) { bs = s; best = o; } }
    return best;
  }
  // 드래곤은 스스로 판단하는 유닛이라 도발에 안 넘어감
  canTaunt(o) { return o.type !== 'dragon' && o.target && o.target !== this && isFoe(o, o.target) && !o.airborne && !(o.alt > 5) && !o.fleeing && !(o.tauntUntil > this.world.clock) && o.state !== 'charge' && o.state !== 'aim' && o.target.def.side !== 'golem'; }
  hasFriend() {
    for (const o of this.world.units) if (o !== this && o.alive && !isFoe(this, o) && o.def.side !== 'golem' && o.type !== 'golem' && Math.hypot(o.x - this.x, o.y - this.y) < 9 * this.H) return true;
    return false;
  }
  // 바위를 던질 곳: 여럿이 뭉친 곳, 멀리서 쏘는 적, 덩치 큰 적을 좋아함. 닭 한 마리한텐 웬만하면 안 던짐
  pickThrow() {
    const d = this.def.throw, H = this.H; let best = null, bs = this.throwCD < -4 ? 0.2 : 1.2;   // 오래 못 던졌으면(도망 다니는 마지막 한 명) 아무나
    for (const o of this.world.units) {
      if (!o.alive || o.airborne || (o.alt || 0) > 5 || !isFoe(this, o)) continue;
      const r = dist(this, o); if (r < d.min * H || r > d.max * H) continue;
      let s = 0;
      for (const q of this.world.near(o.x, o.y, d.r * H + 20, NEAR)) if (q.alive && isFoe(this, q) && Math.hypot(q.x - o.x, (q.y - o.y) * YK) < d.r * H + q.radius) s += clamp(q.maxHp / 90, 0.25, 2);
      if (o.def.ranged) s *= 1.5;
      s *= 1 - 0.03 * (r / H);
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }
  begin(atk) {
    this.atk = atk; this.hitSet.clear(); this.sky = null; this.setState('windup');
    if (atk === 'throw') this.target = this.rockAt;
    return true;
  }

  // --- 공격 ---
  attackStep(t) {
    const d = this.def, M = d[this.atk], st = this.state, ts = this.stateTime, H = this.H, P = this.world.particles;
    if (st === 'windup') {
      if (t && this.atk !== 'taunt' && this.atk !== 'spin' && ts < M.windup * 0.85) this.lookAt(t.x - this.x, t.y - this.y);
      if (this.atk === 'throw') {
        if (ts > M.windup * 0.28 && ts < M.windup * 0.5 && nativeRandom() < 0.4) FX.dust(P, this.x + this.gx(0.5 * H), this.y + this.gy(0.5 * H), 1, 0.8);
        if (!this.dug && ts > M.windup * 0.4) { this.dug = true; rubble(P, this.x + this.gx(0.5 * H), this.y + this.gy(0.5 * H), 4, 5, 0.7, d.colors); SFX.golemDig(this.x); }
      }
      if (ts >= M.windup) { this.setState('strike'); this.dug = false; if (this.atk === 'spin') SFX.golemSwing(this.x); }
    } else if (st === 'strike') {
      if (this.atk === 'spin') this.spinHits(clamp(ts / M.strike, 0, 1));
      if (this.atk === 'taunt') this.pound(ts / M.strike);
      if (this.sky && ts > M.strike * 0.3) swat(this, d.slam ? d.slam.damage : d.punch.damage, 1.1 * H);
      if (ts < M.strike) return;
      if (this.atk === 'slam' || this.atk === 'punch') this.smash(M); else if (this.atk === 'throw') this.hurl(M);
      this.setState('recover');
    } else if (ts >= M.recover) {
      this.cooldown = d.cooldown * this.variance.cooldown; if (this.atk === 'spin') { this.spinCD = M.cooldown; this.spinA = 0; }
      if (this.atk === 'throw') this.throwCD = M.cooldown * rnd(0.9, 1.15); if (this.atk === 'taunt') this.tauntCD = M.cooldown;
      this.atk = null; this.setState('idle'); this.retarget = 0;
    }
  }
  // 주먹이 떨어진 자리(와 그 사이)에 있는 적을 모두 침
  smash(M) {
    const w = this.world, H = this.H, t = this.target, big = this.atk === 'slam', c = this.aim.c, n = this.aim.n; let hit = 0;
    const cx = this.x + this.gx(M.reach * H), cy = this.y + this.gy(M.reach * H), R = M.r * H;
    for (const o of w.near(this.x, this.y, (M.reach + M.r) * H + 90, NEAR)) {
      if (!o.alive || !isFoe(this, o) || (o.alt || 0) > 34) continue;
      const dx = o.x - this.x, dy = o.y - this.y, fw = dx * c + (dy / K) * n; if (fw < -0.1 * H) continue;
      const k = clamp(fw / (M.reach * H), 0, 1), er = effR(this, o) * (o === t ? 1.2 : 1);
      if (Math.hypot(o.x - lerp(this.x, cx, k), (o.y - lerp(this.y, cy, k)) * YK) > R + er) continue;
      this.deal(o, M, dx, dy); hit++;
      if (!big) break;                       // 주먹 한 방은 한 명만
    }
    if (big) {
      FX.slamRing(w.particles, cx, cy, R * 1.15); FX.dust(w.particles, cx, cy, 10, 1.4); rubble(w.particles, cx, cy, 3, 4, 0.7, this.def.colors);
      w.camera.shake(hit ? 5 : 3.5); this.sBob.impulse(0.7); SFX.golemSlam(cx, hit > 0);
    } else if (hit) { FX.dust(w.particles, cx, cy, 2, 0.6); SFX.golemPunch(cx); }
    if (hit) { FX.impact(w.particles, cx, cy + 0.002, 0.3 * H, H / 40); this.freeze = big ? 3 : 2; }
  }
  deal(o, M, dx, dy) {
    o.takeHit(M.damage * matchup(this.type, o.type) * rnd(0.94, 1.06), dx || this.facing, dy, M.knock, false, dx, dy);
    if (o.alive && !o.blocked && M.stun && (o.def.mass ?? 1) < 10) o.stun?.(M.stun);
    o.freeze = Math.max(o.freeze, 3);
  }
  // 한 바퀴 도는 두 팔이 지나가는 순간에 맞음
  spinHits(k) {
    const M = this.def.spin, H = this.H, a0 = this.spinA, w = this.world; this.spinA = -0.55 * (1 - Math.min(1, k * 8)) + k * TAU;
    for (const o of w.near(this.x, this.y, M.r * H + 90, NEAR)) {
      if (!o.alive || this.hitSet.has(o) || !isFoe(this, o) || (o.alt || 0) > 40 || gap(this, o) > M.r * H) continue;
      const dx = o.x - this.x, dy = o.y - this.y, v = this.view, th = Math.atan2(-dx * v.n + (dy / K) * v.c, dx * v.c + (dy / K) * v.n);
      // 팔은 몸통 각도 ±90°에 있음
      const pass = [0.25, -0.25].some((q) => { const r = (th / TAU - q - a0 / TAU) % 1, f = r < 0 ? r + 1 : r; return f <= Math.max(0.02, (this.spinA - a0) / TAU); });
      if (!pass) continue;
      this.hitSet.add(o); this.deal(o, M, dx, dy);
      if (this.hitSet.size === 1) { w.camera.shake(3.5); SFX.golemPunch(this.x); }
      FX.impact(w.particles, o.x, o.y + 0.002, 0.3 * H, 1.8);
    }
    if (nativeRandom() < 0.5) { const s = (nativeRandom() < 0.5 ? 1 : -1) * 0.8 * H, c = Math.cos(this.spinA), n = Math.sin(this.spinA); FX.dust(w.particles, this.x + this.gx(-s * n, s * c), this.y + this.gy(-s * n, s * c), 1, 0.7); }
  }
  // 바위 놓기: 걷는 속도까지만 앞질러 던짐 (빠르게 뛰는 적은 피할 수 있음)
  hurl(M) {
    const H = this.H; let t = this.target && this.target.alive && !this.target.airborne ? this.target : null, bd = 1.2 * H;
    for (const o of this.world.near(this.x, this.y, 2 * H, NEAR)) {     // 뽑는 사이 코앞까지 온 적이 있으면 그쪽에 내던짐
      const g = o.alive && isFoe(this, o) && !(o.alt > 5) ? gap(this, o) : 1e9; if (g < bd && (o.x - this.x) * this.aim.c > 0) { bd = g; t = o; }
    }
    const x = this.x + this.gx(0.62 * H), y = this.y + this.gy(0.62 * H);
    let tx = t ? t.x : x + this.aim.c * 3 * H, ty = t ? t.y : y + this.aim.n * K * 3 * H;
    if (t) {
      const v = Math.hypot(t.vx, t.vy), k = v > M.lead ? M.lead / v : 1, T = flight(Math.hypot(tx - x, ty - y)); tx += t.vx * k * T; ty += t.vy * k * T;
      const r = Math.hypot(tx - this.x, ty - this.y), m = M.max * 1.1 * H; if (r > m) { tx = this.x + ((tx - this.x) * m) / r; ty = this.y + ((ty - this.y) * m) / r; }
    }
    const b = this.world.bounds;
    this.world.boulders.throw(this, x, y, 0.85 * H, clamp(tx + rnd(-8, 8), b.x0, b.x1), clamp(ty + rnd(-5, 5), b.y0, b.y1));
    this.pose.rock = this.mix.v.rock = 0; SFX.golemThrow(this.x);
  }
  // 가슴 두드리기: 첫 쿵에 둘레의 적이 나를 노리게 됨
  pound(k) {
    const M = this.def.taunt, w = this.world, i = Math.floor(k * 4);
    if (i !== this.beat && i < 4) {
      this.beat = i; this.sBob.impulse(0.25); SFX.golemPunch(this.x);
      if (i % 2 === 0) FX.slamRing(w.particles, this.x, this.y, this.H * (0.5 + 0.2 * i));
      if (i === 0) for (const o of w.near(this.x, this.y, M.r * this.H + 90, NEAR)) {
        if (!o.alive || !isFoe(this, o) || !this.canTaunt(o) || gap(this, o) > M.r * this.H) continue;
        o.tauntBy = this; o.tauntUntil = w.clock + M.time; o.retarget = 0; angerMark(w.particles, o);
      }
    }
    if (k >= 1) this.beat = -1;
  }
  // 독수리가 덮치기 직전: 주먹으로 내려침 (ai/Sky.js)
  onDive(e, eta) {
    if (this.attacking || this.rising || this.state === 'hit' || this.cooldown > 0.3) return false;
    const M = this.def.slam; if (!M) return false;
    this.target = e; this.begin('slam'); this.sky = e; this.lookAt(e.x - this.x, e.y - this.y);
    this.stateTime = Math.max(0, M.windup - Math.max(eta - 0.1, 0.12));
    return true;
  }

  // --- 맞기 ---
  takeHit(dmg, dirx, diry, force, light = false) {
    if (!this.alive) return;
    const d = this.def;
    dmg *= (light ? d.lightArmor : d.armor) * (this.rising ? d.popArmor : 1);
    const f = this.flash;
    super.takeHit(dmg, dirx, diry, force, light);
    if (dmg < 20 || this.time - this.flashAt < 0.3) this.flash = f; else this.flashAt = this.time;   // 총알·물기엔 번쩍이지 않고 돌가루만
    if (this.chipCD <= 0 && this.alive) { this.chipCD = 0.14; this.chip(dirx, dmg < 20 ? 1 : 3); }
    const c = this.hp < this.maxHp * 0.33 ? 2 : this.hp < this.maxHp * 0.66 ? 1 : 0;
    if (c > this.crack && this.alive && d.pieces) {     // 금이 가며 돌조각이 우수수
      this.crack = c; rubble(this.world.particles, this.x, this.y + 0.01, 0.55 * this.H, 9, 1.2, d.colors);
      FX.dust(this.world.particles, this.x, this.y, 6, 1); this.sLean.impulse(-2.2); SFX.golemCrack(this.x);
    }
  }
  chip(dx, n) { rubble(this.world.particles, this.x - Math.sign(dx) * 0.3 * this.H, this.y + 0.01, (0.35 + 0.35 * nativeRandom()) * this.H, n, 0.55, this.def.colors); }
  onHit(dx, dy, k) { this.sLean.impulse(dx * this.view.f * Math.min(k * 0.03, 1.2)); this.sBob.impulse(Math.min(0.3, k * 0.006)); }
  onLightHit() {}
  // 돌이라 웬만해선 안 멈춤: 큰 충격에만 가끔 휘청
  stun(sec) {
    if (!this.alive || this.rising || sec < 0.4 || this.staggerCD > 0 || (this.attacking && this.def.pieces)) return;
    this.staggerCD = this.def.stagger; this.atk = null; this.setState('hit');
  }
  onDie(dx) {
    const d = this.def, w = this.world, H = this.H, P = golemParts(this.pose, this.feet, d.big);
    this.target = null; this.flash = 0; this.landed = false;
    // 몸이 부위별 돌로 흩어져 무너짐 (그림 전용이라 nativeRandom)
    const R = (a, b) => a + nativeRandom() * (b - a), bx = dx * this.view.c * 0.5;
    this.debris = P.parts.filter((p) => p.id !== 'rock').map((p) => ({ ...p, ax: [...p.ax], ay: [...p.ay], as: [...p.as], bias: 0,
      v: [p.c[0] * R(0.8, 1.8) + bx, p.id === 'body' ? 0 : R(-1.2, 0), p.c[2] * R(0.8, 1.8)], w: R(-4, 4), ax2: nativeRandom() < 0.5 ? 0 : 2 }));
    for (const p of this.debris) if (p.id === 'body') for (const k of ['ax', 'ay', 'as']) p[k] = p[k].map((v) => v * 0.78);   // 배 바위가 잔해를 다 가리지 않게
    if (d.pieces) {
      SFX.golemCrumble(this.x); w.camera.shake(6); FX.dust(w.particles, this.x, this.y, 12, 1.6); rubble(w.particles, this.x, this.y, 0.5 * H, 12, 1.4, d.colors);
      const b = w.bounds, a0 = Math.random() * TAU;
      for (let i = 0; i < d.pieces; i++) {
        const a = a0 + (i / d.pieces) * TAU, u = w.spawn('golemkin', clamp(this.x + Math.cos(a) * 0.4 * H, b.x0, b.x1), clamp(this.y + Math.sin(a) * 0.24 * H, b.y0, b.y1), this.team);
        u.facing = this.facing; u.aim.set(this.aim.a); u.aim.t = this.aim.a; u.turnView(0); u.plant(); u.popT -= i * 0.12;
      }
    } else { SFX.golemStep(this.x); FX.dust(w.particles, this.x, this.y, 5, 0.8); rubble(w.particles, this.x, this.y, 0.4 * H, 5, 0.9, d.colors); }
  }
  updateDying(dt) {
    this.vx = this.vy = 0; this.integrate(dt);
    const t = this.stateTime, end = this.def.pieces ? 0.95 : 1.3;
    for (const p of this.debris) {
      p.v[1] += 7.6 * dt; for (let i = 0; i < 3; i++) p.c[i] += p.v[i] * dt;
      const y = -restY(p); if (p.w) tumble(p, p.w * dt, p.ax2, 1);
      if (p.c[1] > y) { p.c[1] = y; p.v[1] *= -0.28; p.v[0] *= 0.7; p.v[2] *= 0.7; p.w *= 0.55; if (Math.abs(p.v[1]) < 0.25) { p.v[1] = 0; p.v[0] *= 0.8; p.v[2] *= 0.8; p.w = Math.abs(p.w) < 0.4 ? 0 : p.w; } }
    }
    if (!this.landed && t > 0.36) {
      this.landed = true; SFX.bodyFall(this.x, !!this.def.pieces); FX.dust(this.world.particles, this.x, this.y, 8, this.def.pieces ? 1.5 : 0.8); if (this.def.pieces) this.world.camera.shake(4);
    }
    // 돌들이 하나씩 잘게 부스러져 사라짐
    if (t > end) this.debris.forEach((p, i) => { if (t > end + (i % 6) * 0.07) for (const k of ['ax', 'ay', 'as']) p[k] = p[k].map((q) => q * Math.exp(-9 * dt)); });
    if (t > end + 0.75) this.remove = true;
  }

  // --- 걸음: 발은 땅에 붙어 있고 한 발씩 번갈아 옮김 ---
  plant() { for (const l of this.legs) { l.x = this.x + this.gx(0, l.sd * HOME * this.H); l.y = this.y + this.gy(0, l.sd * HOME * this.H); l.lift = 0; l.t = -1; } }
  walk(dt) {
    const H = this.H, v = Math.hypot(this.vx, this.vy), quick = this.def.pieces ? 1 : 0.55, T = STEP * quick, wide = this.atk && this.state !== 'recover' ? 1.12 : 1;
    this.hold -= dt;
    let moving = false;
    for (const l of this.legs) {
      const lead = T * 0.5 + HOLD, hx = this.x + this.gx(0, l.sd * HOME * H * wide) + this.vx * lead, hy = this.y + this.gy(0, l.sd * HOME * H * wide) + this.vy * lead;
      l.hx = hx; l.hy = hy;
      if (l.t < 0) { const far = Math.hypot(l.x - this.x, (l.y - this.y) / K); if (far > 0.75 * H) { l.x = lerp(l.x, hx, 0.3); l.y = lerp(l.y, hy, 0.3); } continue; }
      moving = true; l.t += dt / T;
      const k = Math.min(1, l.t), e = k * k * (3 - 2 * k), tx = hx + this.vx * (1 - k) * T, ty = hy + this.vy * (1 - k) * T;
      l.x = lerp(l.sx, tx, e); l.y = lerp(l.sy, ty, e); l.lift = Math.sin(Math.PI * k) * (0.07 + 0.07 * clamp(v / this.def.speed, 0, 1)) * H;
      if (k >= 1) { l.t = -1; l.lift = 0; this.hold = HOLD * quick; this.stepI = l === this.legs[0] ? 1 : 0; this.footfall(l, v); }
    }
    if (moving || this.hold > 0) return;
    const off = (l) => Math.hypot(l.x - l.hx, (l.y - l.hy) / K), first = this.legs[this.stepI], other = this.legs[1 - this.stepI];
    const l = off(first) > 0.07 * H ? first : off(other) > 0.12 * H ? other : null;
    if (l) { l.t = 0; l.sx = l.x; l.sy = l.y; }
  }
  footfall(l, v) {
    if (v < 8) return;
    this.sBob.impulse(this.def.pieces ? 0.42 : 0.3);
    if (!this.def.pieces) return;
    FX.dust(this.world.particles, l.x, l.y, 2, 0.8); this.world.camera.shake(0.7); SFX.golemStep(this.x);
  }

  computePose(dt) {
    const H = this.H, st = this.state, P = this.pose, d = this.def, br = Math.sin(this.time * 1.7);
    let to = IDLE, rate = 9, k = 0;
    if (this.atk && this.attacking) {
      const mv = MOVES[this.atk === 'punch' ? (this.punchN ? 'punchN' : 'punchF') : this.atk]; k = clamp(this.stateTime / d[this.atk][st], 0, 1);
      to = poseAt(mv[st], k, KEY); rate = st === 'strike' ? 40 : 20;
    } else if (st === 'hit') { to = STAGGER; rate = 14; }
    const v = this.mix.to(dt, to, rate); if (!to.rock) v.rock = 0;
    for (const n in P) P[n] = v[n];
    if (this.atk !== 'spin') this.spinA = 0;
    else if (st === 'windup') this.spinA = -0.55 * k;
    P.tw += this.spinA;
    // 걸을 땐 디딘 발 쪽으로 기우뚱, 팔은 반대로 흔들
    const [N, F] = this.legs, walk = this.attacking ? 0 : clamp(Math.hypot(this.vx, this.vy) / d.speed, 0, 1), sw = clamp((F.lift - N.lift) / (0.1 * H), -1, 1);
    const body = (l, key) => { const dx = l.x - this.x, dy = l.y - this.y, c = this.view.c, n = this.view.n, det = c * c * KS + n * n * K; this.feet[key + 'x'] = clamp((dx * c * KS + dy * n) / det / H, -0.42, 0.42); this.feet[key + 's'] = l.sd * clamp(l.sd * (dy * c - dx * n * K) / det / H, 0.12, 0.4); this.feet[key + 'l'] = l.lift / H; };
    body(N, 'N'); body(F, 'F');
    const fwd = clamp((this.feet.Nx - this.feet.Fx) * 2.2, -1, 1) * walk;
    P.roll += this.sRoll.update(dt, sw * 0.075 * walk);
    P.tw -= fwd * 0.2; P.lean += 0.05 * walk + clamp(this.sLean.update(dt, 0), -0.35, 0.35);
    P.Nx -= fwd * 0.2; P.Fx += fwd * 0.2; P.Ny -= Math.max(0, -fwd) * 0.05; P.Fy -= Math.max(0, fwd) * 0.05;
    P.hy += clamp(this.sBob.update(dt, 0), -0.03, 0.09) + 0.006 * br - 0.02 * Math.abs(sw) * walk;
    if (!this.attacking) { P.Ny += 0.008 * br; P.Fy += 0.008 * br; P.nod += 0.04 * Math.sin(this.time * 0.9) * (1 - walk); }
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a), k = this.rising ? clamp(this.popT / this.def.popTime, 0, 1) : 1; if (!k) return;
    ctx.globalAlpha = 0.17 * this.alpha * k; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy + 2, 0.52 * this.H, 0.19 * this.H, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  }
  draw(ctx, a) {
    if (this.popT < 0 && this.def.popDelay) return;      // 아직 잔해 속
    const { ox, oy } = this.interp(a), d = this.def, H = this.H, hit = this.flash > 0, ow = d.pieces ? 3.4 : 2.8;
    ctx.save(); ctx.globalAlpha = this.alpha; ctx.translate(this.x + ox, this.y + oy);
    if (this.debris) drawParts(ctx, this.debris, [], this.view, H, d.colors, { ow, eyes: false, crack: this.crack });
    else drawGolem(ctx, this.pose, this.view, H, hit ? HIT : d.colors, { ow, feet: this.feet, big: d.big, crack: this.crack, build: this.rising ? Math.max(0, this.popT / d.popTime) : 1, seed: this.id % 7, eyes: !this.rising || this.popT > d.popTime * 0.85, glare: this.atk === 'taunt' ? 1.35 : 1 });
    ctx.restore();
  }
  drawDebug(ctx) { ctx.strokeStyle = 'rgba(255,0,0,.5)'; ctx.beginPath(); ctx.ellipse(this.x, this.y, this.radius, this.radius / YK, 0, 0, TAU); ctx.stroke(); }
}

// 작은 골렘: 큰 골렘이 부서진 자리에서 일어나 주먹질만 함 (배치 목록엔 없음)
export class Golemkin extends Golem {
  constructor(world, x, y) { super(world, x, y, 'golemkin'); }
}
