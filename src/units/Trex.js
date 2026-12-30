import { bleed, spurt, clink } from '../core/Bleed.js';
import { Unit } from './Unit.js';
import { STAND, mouthAt, drawTrex } from './trexArt.js';
import { View, PoseMix, K, wrap } from '../anim/View.js';
import { Spring } from '../anim/Spring.js';
import { clamp, lerp } from '../anim/Ease.js';
import { separation, isFoe, effR } from '../ai/Steering.js';
import { skyWait } from '../ai/Sky.js';
import { addFear } from '../ai/Morale.js';
import { charColors, igniteK, RUSH } from '../ai/Burn.js';
import { canLift, hold, carryTo, gripH, fling, knockUp } from '../core/Lift.js';
import { matchup } from '../core/Matchup.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

// 티라노 (고대): 폭군. 느긋하고 묵직하게 다가와, 한 방 한 방을 온몸으로 내리꽂음.
//  - 덮치기(pounce): 웅크렸다가 한 걸음에 뛰어들어 위에서 내리찍어 묾 (몸길이 절반쯤만 뜀)
//  - 물기(bite): 들 수 있는 적은 → 패대기(slam): 높이 쳐들었다가 땅에 내리치고, 휘둘러 던짐
//               무거운 적은 → 밀어붙이기(drive): 문 채로 밀고 나가다가 옆으로 비틀어 내팽개침. 닭은 한입
//  - 머리 휘두르기(swing): 낮게 깐 머리를 퍼올리듯 휘둘러 앞의 적을 한꺼번에 날림
//  - 발 구르기(stomp): 발밑에 둘 이상 붙으면
//  - 꼬리(tail): 뒤에 적이 붙으면 온몸을 반 바퀴 돌리며 쓸어 냄. 끝나면 그쪽을 보고 섬
//  - 포효(roar): 싸움이 시작될 때, 그 뒤로는 가끔. 겁을 줄 뿐 피해는 없음
//  - 불: 불줄기에 닿으면 옆으로 비켜서고, 몸에 불이 붙으면 하던 걸 팽개치고 달아남. 잠시 뒤엔 성이 나서 되돌아옴 (구석에 몰리면 맞섬)
//  약점: 동작이 크고 느림 → 멀리서 여럿이 쏘거나 에워싸면 버거움. 물고 있을 때 세게 맞으면 놓침
//  동작은 CLIP에 [시각(초), 자세, 속도감]으로 적음. 자세 숫자의 뜻은 trexArt.js, 때리는 시각과 수치는 defs.trex
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));
const sep = { x: 0, y: 0 }, SW = { x: 0, y: 0, run: false }, NEAR = [];

const at = (o) => ({ ...STAND, ...o });
const POSE = {
  stand: at({ pitch: -1, hy: -.03, tail: 3, curl: 2, neck: 38, head: -9 }),
  prowl: at({ pitch: -6, hy: -.05, tail: 6, curl: .8, neck: 22, reach: .06, head: -7, jaw: 7, arm: 6 }),            // 걷기: 머리를 낮게 깔고 노려봄
  stride: at({ pitch: -9, hy: -.05, tail: 8, curl: 0, neck: 14, reach: .12, head: -3, jaw: 17, arm: 14 }),         // 빠른 걸음
  coiled: at({ pitch: 4, hy: -.25, tail: 3, curl: 1, neck: 64, reach: -.2, head: -12, jaw: 24, arm: 14, Nx: -.22, Fx: .3 }),
  leap: at({ pitch: 3, hy: .1, tail: 2, curl: 1, neck: 54, reach: .16, head: 0, jaw: 52, arm: 42, Nx: -.44, Nl: .1, Na: -42, Fx: .58, Fl: .3, Fa: 12 }),
  chomp: at({ pitch: -25, hy: -.18, tail: 13, curl: -1, neck: 4, reach: .18, head: -42, jaw: 5, arm: 24, Nx: -.32, Fx: .52 }),
  press: at({ pitch: -20, hy: -.2, tail: 10, curl: 0, neck: 2, reach: .1, head: -46, jaw: 4, arm: 20, Nx: -.32, Fx: .52 }),
  rear: at({ pitch: 15, hy: -.03, tail: -2, curl: 2, neck: 68, reach: -.06, head: 4, jaw: 46, arm: 18, Fx: .32 }),
  high: at({ pitch: 25, hy: .02, tail: -7, curl: 3, neck: 74, reach: .16, head: 24, jaw: 13, arm: 32, Nx: -.2, Fx: .34 }),
  coil: at({ pitch: -12, hy: -.11, tail: 7, curl: 1, neck: 24, reach: -.06, yaw: 62, head: -34, jaw: 9, arm: 6, Nx: -.22, Fx: .36 }),
  toss: at({ pitch: 14, hy: .02, tail: -4, curl: 2, neck: 52, reach: .24, yaw: -16, head: 26, jaw: 46, arm: 34, Nx: -.28, Fx: .42 }),
  low: at({ pitch: -17, hy: -.13, tail: 8, curl: 1, neck: 2, reach: .06, yaw: 32, head: -36, jaw: 8, arm: 10, Nx: -.24, Fx: .36 }),
  scoop: at({ pitch: 16, hy: .01, tail: -5, curl: 3, neck: 60, reach: .24, yaw: -24, head: 16, jaw: 30, arm: 30, Nx: -.3, Fx: .4 }),
  clamp: at({ pitch: -12, hy: -.12, tail: 8, curl: 0, neck: 12, reach: .1, head: -24, jaw: 14, arm: 30, Nx: -.3, Fx: .36 }),
  wrenchW: at({ pitch: -6, hy: -.13, tail: 6, curl: 1, neck: 26, reach: 0, yaw: 44, head: -22, jaw: 13, arm: 26, Nx: -.3, Fx: .4 }),
  wrench: at({ pitch: -14, hy: -.12, tail: 7, curl: 1, neck: 16, reach: .2, yaw: -52, head: -14, jaw: 30, arm: 34, Nx: -.3, Fx: .46 }),
  foot: at({ pitch: 25, hy: .07, tail: -8, curl: 3, neck: 52, head: -30, jaw: 14, arm: 24, Nx: .42, Nl: .62, Na: 18, Fx: -.07 }),
  stomp: at({ pitch: -15, hy: -.17, tail: 10, curl: 0, neck: 28, head: -34, jaw: 30, arm: 28, Nx: .42, Fx: -.18 }),
  cock: at({ pitch: -7, hy: -.15, tail: 1, curl: .5, sway: 4, neck: 26, yaw: -24, head: -10, jaw: 8, Nx: -.1, Fx: .34 }),
  whip: at({ pitch: -5, hy: -.13, tail: -2, curl: 0, neck: 26, yaw: 34, head: -8, jaw: 24, arm: 20, Nx: -.06, Fx: .3 }),
  inhale: at({ pitch: -13, hy: -.13, tail: 6, curl: 1, neck: 18, reach: -.06, head: -26, jaw: 4, Nx: -.2, Fx: .34 }),
  roar: at({ pitch: 9, hy: -.05, tail: 1, curl: 2, neck: 38, reach: .16, head: 10, jaw: 52, arm: 36, Nx: -.24, Fx: .38 }),
  watch: at({ pitch: 5, hy: -.03, tail: 1, curl: 2, neck: 58, head: 12, jaw: 12, arm: 8, Fx: .2 }),                   // 하늘의 독수리를 노려봄
  sear: at({ pitch: -4, hy: -.05, tail: 4, curl: .5, neck: 46, reach: .06, head: 10, jaw: 40, arm: 32 }),            // 불이 붙어 비명을 지르며 달아남
  hit: at({ pitch: -8, hy: -.08, neck: 22, head: -20, jaw: 12 }),
  gasp: at({ pitch: 14, hy: -.02, tail: -3, curl: 3, neck: 68, head: 8, jaw: 44, arm: 16 }),
  dead: at({ pitch: 0, hy: -.58, curl: 0, neck: -8, head: -2, jaw: 9, Nx: .36, Na: 46, Fx: .5, Fa: 46, arm: 30 }),
};
// 속도감: io = 천천히 시작해 천천히 멈춤, in = 점점 빨라져 끝에서 꽂힘, out = 튀어나가 천천히 멈춤
const EASE = { io: ease, in: (k) => k * k * k, out: (k) => 1 - (1 - k) ** 3 };
// 무거워 보이게: 준비는 길게, 때리는 건 순식간에, 때린 자세로 잠깐 눌러 버틴 뒤 천천히 일어섬. 'aim' = 목표에 맞춘 무는 자세
const CLIP = {
  pounce: [[.3, 'coiled', 'io'], [.38, 'coiled', 'io'], [.5, 'leap', 'out'], [.58, 'chomp', 'in'], [.78, 'press', 'out'], [1.04, 'stand', 'io']],
  bite: [[.26, 'rear', 'io'], [.3, 'rear', 'io'], [.37, 'aim', 'in'], [.46, 'aim', 'io'], [.7, 'stand', 'io']],
  slam: [[.28, 'high', 'io'], [.35, 'high', 'io'], [.45, 'chomp', 'in'], [.6, 'press', 'out'], [.82, 'coil', 'io'], [.87, 'coil', 'io'], [.97, 'toss', 'out'], [1.08, 'toss', 'io'], [1.32, 'stand', 'io']],
  drive: [[.12, 'clamp', 'out'], [.52, 'clamp', 'io'], [.68, 'wrenchW', 'io'], [.78, 'wrench', 'in'], [.9, 'wrench', 'io'], [1.14, 'stand', 'io']],
  swing: [[.3, 'low', 'io'], [.37, 'low', 'io'], [.5, 'scoop', 'in'], [.62, 'scoop', 'io'], [.9, 'stand', 'io']],
  stomp: [[.3, 'foot', 'io'], [.39, 'foot', 'io'], [.46, 'stomp', 'in'], [.64, 'stomp', 'io'], [.9, 'stand', 'io']],
  tail: [[.32, 'cock', 'io'], [.42, 'cock', 'io'], [.6, 'whip', 'io'], [.8, 'whip', 'io'], [1.14, 'stand', 'io']],
  roar: [[.34, 'inhale', 'io'], [.48, 'roar', 'out'], [1.14, 'roar', 'io'], [1.4, 'stand', 'io']],
};
// 무는 순간: 목표까지의 거리(가까움·멂)와 높이(낮음·높음)에 맞춰 섞음. 옆의 숫자 = 그 자세에서 입이 가는 앞쪽 거리
const BLUNT = { swing: 1, stomp: 1, tail: 1 };   // 이빨이 아니라 덩치로 때리는 공격: 돌에도 잘 먹힘 (Matchup의 trexBlunt)
const BITE = {
  farHi: at({ pitch: -6, hy: -.06, tail: 4, curl: 1, neck: 20, reach: .18, head: -14, jaw: 26, arm: 20, Fx: .4 }),       // 1.70
  nearHi: at({ pitch: -14, hy: -.08, tail: 6, curl: 1, neck: 30, reach: -.12, head: -58, jaw: 26, arm: 20, Fx: .4 }),    // 1.09
  farLo: at({ pitch: -20, hy: -.12, tail: 8, curl: 0, neck: 2, reach: .14, head: -28, jaw: 26, arm: 20, Fx: .4 }),        // 1.59
  nearLo: at({ pitch: -26, hy: -.14, tail: 10, curl: 0, neck: -4, reach: -.14, head: -56, jaw: 26, arm: 20, Fx: .4 }),   // 1.05
  up: at({ pitch: 14, tail: -4, curl: 3, neck: 66, reach: .14, head: 24, jaw: 34, arm: 20 }),                    // 하늘의 독수리
};
const NEAR_X = 1.06, FAR_X = 1.66;
const mix = (o, a, b, k) => { for (const i in o) o[i] = lerp(a[i], b[i], k); return o; };

export class Trex extends Unit {
  constructor(world, x, y) {
    super(world, 'trex', x, y);
    this.H = this.def.height * this.variance.scale;
    this.phase = Math.random();
    this.runK = 0; this.mv = 0;
    this.sBob = new Spring(1.7, 0.55);
    this.sHead = new Spring(2.2, 0.45);
    // 꼬리는 굵고 무거움: 몸이 움직인 뒤에 한 박자 늦게 끌려오고, 거의 출렁이지 않음
    this.sSway = new Spring(1.15, 0.8); this.sTail = new Spring(1.5, 0.9, 0, 3); this.sCurl = new Spring(1.3, 0.85, 0, 2);
    this.cooldown = rnd(0.1, 0.4);
    this.roarCD = rnd(0, 0.4); this.tailCD = 0; this.stompCD = 0; this.pounceCD = 0; this.snapCD = 0;
    this.atk = null; this.at = 0; this.last = null; this.side = 1; this.pause = 0;
    this.holding = null; this.grip = null; this.climbV = 0; this.flashAt = 0; this.steadyAt = 0; this.won = false; this.fleeT = 0; this.braveT = 0; this.weave = 0; this.aimed = null; this.slip = { x: 0, y: 0, k: 0 }; this.bumped = new Map();
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.pose = new PoseMix(POSE.stand); this.raw = { ...STAND, ...POSE.stand }; this.from = { ...this.raw }; this.P = { ...this.raw }; this.aim = { ...STAND }; this.aim2 = { ...STAND };
    this.base = new View(this.facing, 1.0);    // 걷는 방향 (몸이 길어 비스듬한 앞·뒷모습까지만)
    this.view = new View(this.facing, 9); this.viewA = this.view.a; this.twist = 0;   // 실제로 보이는 방향 = base + 몸 비틀기
    this.computePose(1 / 60);
  }
  get attacking() { return !!this.atk; }
  get running() { return this.runK > 0.6 || this.atk === 'pounce'; }   // 달려드는 걸 본 사람은 겁을 먹음 (ai/Morale.js)

  // 보는 방향. 몸이 커서 천천히 돎
  turn(dt) {
    const v = this.base, H = this.H, f = this.facing, t = this.target && this.target.alive ? this.target : null, sp = Math.hypot(this.vx, this.vy), a = this.atk;
    if (this.fleeT > 0 && !a && sp > 10) this.look(dt, Math.atan2(this.vy / K, f * Math.max(this.vx * f, 0.25 * sp)));   // 달아날 땐 등을 돌림
    else if (this.state === 'hit' || a && !(this.at < this.def[a].hit && a !== 'tail' && a !== 'roar')) this.look(dt, v.t);
    else if (t && (a || sp < 10 || Math.hypot(t.x - this.x, t.y - this.y) < 3 * H)) this.look(dt, Math.atan2((t.y - this.y) / K, f * Math.max((t.x - this.x) * f, 0.9 * H)));
    else if (sp > 10) this.look(dt, Math.atan2(this.vy / K, f * Math.max(this.vx * f, 0.25 * sp)));
    else this.look(dt, v.t);
  }
  look(dt, a) { if (this.atk !== 'tail') this.base.to(dt, a, this.fleeT > 0 ? 8 : this.base.f === this.facing ? 3.4 : 5); this.view.set(this.base.a + this.twist); }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    this.freeze = 0;   // 맞는다고 멈칫하지 않음. 자기가 세게 때린 순간에만 잠깐 멈춤
    if (this.pause > 0) { this.pause--; this.carry(); return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;
    this.cooldown -= dt; this.tailCD -= dt; this.roarCD -= dt; this.stompCD -= dt; this.pounceCD -= dt; this.snapCD -= dt; this.retarget -= dt;
    if (!this.atk && (this.retarget <= 0 || (this.target && !this.target.alive))) this.think();
    const t = this.target && this.target.alive ? this.target : null;
    let dvx = 0, dvy = 0, acc = d.accel;
    const run = this.fireSense(dt);

    if (this.atk) {
      this.at += dt;
      const m = this.advance(dt, t); dvx = m.x; dvy = m.y; acc = m.acc;
    } else if (this.state !== 'hit' && run) {
      const k = d.runSpeed * vs * run.k; dvx = run.x * k; dvy = run.y * k; acc = 520;
      if (this.fleeT > 0) this.face(dvx);
    } else if (this.state !== 'hit' && t) {
      if (this.cooldown <= 0 && this.choose(t)) { this.turn(dt); this.computePose(dt); this.carry(); return; }
      if (skyWait(this, t, SW)) { const k = d.speed * vs * (SW.run ? 1.6 : 1); dvx = SW.x * k; dvy = SW.y * k; this.face(t.x - this.x); }
      else {
        // 목표의 옆(내가 온 쪽)에 서서 입이 닿는 거리로. 벽에 막히면 반대쪽으로
        const b = this.world.bounds, reach = Math.max(1.3 * H, effR(this, t) + this.radius * 0.6), dx = t.x - this.x;
        let f = Math.abs(dx) > 0.35 * H ? Math.sign(dx) : this.facing;
        if (t.x - f * reach < b.x0 || t.x - f * reach > b.x1) { if (Math.abs(clamp(t.x - f * reach, b.x0, b.x1) - t.x) < 0.8 * H) f = -f; }
        const gx = t.x - f * reach - this.x, gy = t.y - this.y, l = Math.hypot(gx, gy);
        if (l > 0.12 * H) {
          const far = l > d.runFrom * H || (this.runK > 0.5 && l > H), sp = (far ? d.runSpeed : d.speed * clamp(l / (0.4 * H), 0.5, 1.6)) * vs;
          dvx = gx / l * sp; dvy = gy / l * sp * (far ? 0.85 : 1);
        }
        this.face(l > 2 * H ? dvx : dx);
      }
    } else if (this.state === 'hit' && this.stateTime >= Math.max(0.2, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }
    if (!this.atk) {
      separation(this, this.world.grid, sep);
      dvx += sep.x * d.speed; dvy += sep.y * d.speed;
    }
    if (this.state === 'hit') { dvx = 0; dvy = 0; }
    if (!this.atk && this.state !== 'hit') { const s = Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle'; if (this.state !== s) this.setState(s); }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    this.walk(dt);
    if (!this.atk) this.shove();
    this.turn(dt);
    this.computePose(dt);
    this.carry();
  }

  // ---- 불 ---- 달아나거나 비켜설 방향 { x, y, k = 빠르기 }, 신경 안 써도 되면 null
  fireSense(dt) {
    const H = this.H, F = this.def.fire, src = this.fireSrc && this.fireSrc.alive ? this.fireSrc : null;
    this.braveT -= dt;
    if (this.fleeT > 0) {   // 내달리며 털어 내서 불이 빨리 꺼짐
      this.fleeT -= dt; this.burnT -= dt * 0.8; if (this.fleeT <= 0 || !(this.burnT > 0)) { this.fleeT = 0; this.braveT = F.brave; this.retarget = 0; } }
    else if (this.burnT > 0 && this.braveT <= 0 && this.atk !== 'tail') {   // 불이 막 붙음: 물고 있던 것도 놓고 달아남
      if (this.atk) { this.drop(); this.finish(); }
      this.fleeT = F.flee; this.faceAt = -9; this.sHead.impulse(26); SFX.trexRoar(this.x);
    }
    if (this.fleeT > 0) return this.escape(src);
    // 아직 안 붙었을 때: 멀리서 뿜는 불줄기 속을 그대로 걸어 들어가지 않고 옆으로 벗어남. 코앞이면 그냥 덤빔
    if (!src || this.braveT > 0 || igniteK(this) < 0.25 || Math.hypot(src.x - this.x, src.y - this.y) < F.near * H) { this.weave = 0; return null; }
    const b = this.world.bounds;
    if (!this.weave) this.weave = this.y < src.y ? -1 : 1;
    if (this.weave < 0 && this.y < b.y0 + H || this.weave > 0 && this.y > b.y1 - H) this.weave = -this.weave;
    return { x: Math.sign(src.x - this.x) * 0.45, y: this.weave * 0.9, k: 1 };
  }
  // 불에서 멀어지면서 불줄기 옆으로 빠지는 쪽. 벽에선 따라 미끄러지고, 구석에 몰려 갈 데가 없으면 null (맞서 싸움)
  escape(src) {
    const H = this.H, b = this.world.bounds, o = src || this.target; if (!o) return null;
    const dx = this.x - o.x, dy = this.y - o.y, l = Math.hypot(dx, dy) || 1, wr = 1.6 * H, wall = (v) => (v < wr ? (wr - v) / wr : 0);
    let x = dx / l, y = dy / l + (dy < 0 ? -0.7 : 0.7);
    const wx = wall(this.x - b.x0) - wall(b.x1 - this.x), wy = wall(this.y - b.y0) - wall(b.y1 - this.y);
    if (wx * x < 0) x *= 1 - Math.abs(wx);
    if (wy * y < 0) y *= 1 - Math.abs(wy);
    x += wx * 0.6; y += wy * 0.6;
    const m = Math.hypot(x, y); if (m < 0.35 && l < 2.4 * H) return null;
    return { x: x / (m || 1), y: y / (m || 1), k: 1 };
  }

  // ---- 판단 ----
  think() {
    this.retarget = 0.3;
    const H = this.H; let best = null, bs = Infinity, ridden = false;
    for (const o of this.world.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      if (o.rideOn === this) { ridden = true; continue; }   // 등에 매달린 적은 못 물음 (몸부림쳐 떨어뜨림)
      const dx = o.x - this.x, dy = (o.y - this.y) * 1.4;
      let s = Math.hypot(dx, dy);
      if (o.airborne) s += 1e4; else if ((o.alt || 0) > 14) s += 6 * H;   // 하늘에 있는 적은 맨 나중
      if (o === this.target) s -= 0.5 * H;
      if (dx * this.facing < 0) s += 0.4 * H;                    // 뒤에 있는 적보다 앞에 있는 적
      if (o.shieldOn) s += 0.8 * H;                              // 방패는 잘 안 뜯김
      if (s < bs) { bs = s; best = o; }
    }
    this.target = best;
    if (best) this.won = false;
    else if (ridden && this.state !== 'hit') this.start(this.tailCD <= 0 ? 'tail' : 'stomp');   // 등에 매달린 적만 남음: 가만히 있지 않고 발을 구르고 몸을 휘둘러 떨어뜨리려 함
    else if (this.last && !this.won && !ridden && this.state !== 'hit') { this.won = true; this.start('roar'); }   // 다 쓰러뜨리면 승리의 포효
  }
  // 좌우로 돌아봄: 방금 돌았으면 잠깐 참음
  face(dx) {
    const f = Math.sign(dx) || this.facing;
    if (f === this.facing || Math.abs(dx) < 0.2 * this.H || this.time - (this.faceAt ?? -9) < 0.5) return;
    this.facing = f; this.faceAt = this.time;
  }
  // 머리 앞을 스쳐 지나갈 독수리: 입을 다무는 순간에 있을 자리로 따짐
  passing(o) {
    if (!o.airborne || o.state === 'hit' || o.fly) return false;   // 얼음마녀는 높이 날아 안 닿음
    const H = this.H, T = this.def.bite.hit, ax = (o.x + o.vx * T - this.x) * this.facing;
    return ax > 0.35 * H && ax < 1.75 * H && Math.abs(o.y + o.vy * T - this.y) * 1.3 < 0.7 * H && o.alt + (o.climbV || 0) * T < 1.6 * H;
  }
  // 하늘을 나는 적에게 이빨이 닿았는지. 낮게 덮치는 중이 아니면 절반은 피함
  snaps(o) {
    const H = this.H, ax = (o.x - this.x) * this.facing;
    return !o.fly && ax > 0.1 * H && ax < 1.95 * H && Math.abs(o.y - this.y) * 1.3 < 0.85 * H && o.alt < 1.8 * H && (o.low || Math.random() < 0.5);
  }
  // 입이 닿는 곳에 있는지
  inBite(o, more = 0, wide = 0.62) {
    const H = this.H, r = o.def.stretchX > 1 ? effR(this, o) * 0.7 : o.radius, ax = (o.x - this.x) * this.facing;
    return ax > 0.3 * H - r && ax < (1.72 + more) * H + r && Math.abs(o.y - this.y) * 1.6 < (wide + more) * H + r && !((o.alt || 0) > 14 && !(o.airborne && o.low));
  }
  // 지금 할 공격. 시작했으면 true
  choose(t) {
    const d = this.def, H = this.H, w = this.world;
    const l = Math.hypot(t.x - this.x, t.y - this.y);
    if (this.roarCD <= 0 && l < d.roar.from * H && l > 1.6 * H && !t.airborne) {   // 겁먹을 줄 아는 적이 여럿일 때만
      let n = 0; for (const o of w.near(this.x, this.y, d.roar.r * H, NEAR)) if (o.alive && isFoe(this, o) && o.fear !== undefined) n++;
      if (n >= 3) { this.start('roar'); return true; }
      this.roarCD = 1;
    }
    if (this.tailCD <= 0) {   // 뒤에 둘 이상, 또는 노리던 적이 뒤로 돌아갔을 때
      let n = 0; for (const o of w.near(this.x, this.y, 2.6 * H, NEAR)) if (this.behind(o)) n += o.type === 'chicken' ? 0.4 : o === t || o.def.bigUnit ? 2 : 1;
      if (n >= 2) { this.start('tail'); return true; }
    }
    if (this.stompCD <= 0) {
      let n = 0; for (const o of w.near(this.x, this.y, 1.4 * H, NEAR)) if (this.underfoot(o) < 0.8) n += o.type === 'chicken' ? 0.4 : 1;
      if (n >= 2) { this.start('stomp'); return true; }
    }
    if (this.base.f !== this.facing) return false;   // 아직 돌아서는 중: 등진 채로 물지 않음
    // 노리던 적이 아니어도 코앞에 있으면 묾. 앞에 몇이나 있는지도 셈
    let best = !t.airborne && this.inBite(t, 0, 0.85) ? t : null, bl = best ? -1 : 1.6 * H, front = 0;
    for (const o of w.near(this.x, this.y, 2.3 * H, NEAR)) {
      if (!o.alive || !isFoe(this, o)) continue;
      if (o.airborne) { if (!best && this.snapCD <= 0 && this.passing(o)) best = o; continue; }
      if (!this.inBite(o)) continue;
      front += o.type === 'chicken' ? 0.3 : 1;
      const q = Math.hypot(o.x - this.x, (o.y - this.y) * 1.6) + (o.shieldOn ? 0.6 * H : 0);
      if (q < bl) { bl = q; best = o; }
    }
    if (best) {
      this.target = best; if (best.airborne) this.snapCD = 1;
      if (best.def.stone) { this.start(this.stompCD <= 0 && this.underfoot(best) < 1 ? 'stomp' : 'swing'); return true; }   // 돌은 물지 않고 머리로 들이받고 밟아 부숨
      const small = canLift(best);
      this.start(best.type !== 'chicken' && !best.airborne && this.last !== 'swing' && (front >= 2 || !small && this.last === 'bite') ? 'swing' : 'bite');
      return true;
    }
    if (this.pounceCD <= 0 && !t.airborne && (t.alt || 0) < 1.3 * H && l > d.pounce.min * H && l < d.pounce.max * H && Math.abs(t.y - this.y) < 0.9 * H && (t.x - this.x) * this.facing > 0) { this.start('pounce'); return true; }
    return false;
  }
  start(a) {
    this.atk = a; this.at = 0; this.aimed = null; Object.assign(this.from, this.raw); this.setState('windup');
    if (a === 'bite' || a === 'swing' || a === 'pounce') this.last = a;
    const cd = this.variance.cooldown;
    if (a === 'roar') this.roarCD = this.def.roar.cooldown * cd;
    if (a === 'stomp') this.stompCD = this.def.stomp.cooldown * cd;
    if (a === 'pounce') this.pounceCD = this.def.pounce.cooldown * cd;
    if (a === 'swing') { const v = this.base; this.side = Math.abs(v.n) > 0.15 ? Math.sign(v.n * v.c) : -this.side; }   // 비스듬히 볼 땐 옆모습 쪽으로 휘두름 (머리가 정면을 향하면 모양이 뭉개짐)
    if (a === 'slam' || a === 'drive') { this.setState(a); this.side = this.view.f; }
    if (a === 'tail') {
      this.tailCD = this.def.tail.cooldown * cd; this.bumped.clear();
      // 도는 쪽: 옆구리에 적이 많은 쪽을 꼬리가 지나가게. 비슷하면 보는 사람 쪽
      const v = this.base; let n = 0.5; for (const o of this.world.near(this.x, this.y, 2.4 * this.H, NEAR)) if (o.alive && isFoe(this, o)) n += Math.sign(o.y - this.y);
      this.side = (n > 0 ? -1 : 1) * v.f;
      let r = wrap(Math.PI - 2 * v.a); if (Math.sign(r) !== this.side) r += this.side * Math.PI * 2; this.spin = r;   // 좌우가 뒤집힌 쪽을 보고 멈춤
    }
  }
  // 하던 동작의 자세를 그대로 이어받아 서서히 풀림 (중간에 끊겨도 튀지 않게)
  settle() { const a = this.atk, v = Object.assign(this.pose.v, this.raw); if (a === 'swing' || a === 'slam' || a === 'drive' || a === 'tail') { v.sway *= this.side; v.yaw *= this.side; } }
  finish() {
    if (this.atk === 'tail') { this.base.set(this.base.a + this.spin); this.base.t = this.base.a; this.facing = this.base.f; this.faceAt = this.time; }
    this.settle();
    this.cooldown = this.def.cooldown * this.variance.cooldown; this.atk = null; this.twist = 0; this.grip = null; this.retarget = 0; this.setState('idle');
  }

  // ---- 공격 진행 ---- 때리는 순간들을 처리하고, 이번 프레임에 몸이 갈 속도를 돌려줌
  advance(dt, t) {
    const a = this.atk, s = this.at, d = this.def, A = d[a], H = this.H, f = this.facing, vs = this.variance.speed, w = this.world;
    const now = (k) => s >= k && s - dt < k, m = { x: 0, y: 0, acc: d.decel };
    if (now(A.hit)) this.setState(a === 'slam' || a === 'drive' ? a : 'recover');
    if (a === 'bite' || a === 'swing') {
      if (s < A.hit && t) {   // 준비하는 동안 한 발 다가섬. 살짝 앞쪽에 서서 머리가 적에게 안 가려지게
        this.face(t.x - this.x);
        const gx = (t.x - this.x) * this.facing - Math.max(1.25 * H, effR(this, t) + 0.35 * H), gy = t.y + 6 - this.y;
        m.x = this.facing * clamp(gx * 5, -40, d.lunge) * vs; m.y = clamp(gy * 4, -80, 80); m.acc = 900;
      }
      if (now(A.hit)) { if (a === 'bite') { this.biteHit(); return m; } this.swingHit(); }
    } else if (a === 'pounce') {
      if (s < A.leap) { m.x = -f * 26; if (t) m.y = clamp((t.y + 6 - this.y) * 3, -50, 50); }
      else if (s < A.hit) {   // 짧게 한 번 뛰어듦
        if (!this.jump) {
          const T = A.hit - A.leap, gx = t ? clamp((t.x + t.vx * T - this.x) * f - 1.42 * H, 0.2 * H, A.reach * H) : 0.8 * H, gy = t ? clamp(t.y + t.vy * T + 6 - this.y, -0.5 * H, 0.5 * H) : 0;
          this.jump = { x: f * gx / T, y: gy / T }; FX.skid(w.particles, this.x, this.y, f, 1.4); SFX.axeSwing(this.x);
        }
        this.vx = m.x = this.jump.x; this.vy = m.y = this.jump.y;
      } else { this.jump = null; m.acc = 2600; }
      if (now(A.hit)) this.pounceHit();
    } else if (a === 'slam') {
      if (this.holding && !this.gripped()) { this.finish(); return m; }
      if (now(A.hit)) this.slamHit();
      if (now(A.throwAt - 0.13)) this.throwTo = this.pickThrow(this.holding);
      if (now(A.throwAt - 0.06)) { this.vx += f * 90; SFX.axeSwing(this.x); }
      if (now(A.throwAt)) this.toss();
    } else if (a === 'drive') this.driveStep(dt, m);
    else if (a === 'stomp') { if (now(A.hit)) this.stompHit(); }
    else if (a === 'tail') this.tailStep(dt);
    else if (a === 'roar') { if (now(A.hit)) this.roarHit(); }
    if (this.atk === a) {
      const g = s < A.hit ? ease(s / (A.hit * 0.7)) : 0;
      if (a === 'swing') this.twist = this.side * (s < 0.37 ? 0.2 * g : s < A.hit ? lerp(0.2, -0.24, ((s - 0.37) / (A.hit - 0.37)) ** 2) : -0.24 * (1 - ease((s - A.hit - 0.1) / (A.end - A.hit - 0.1))));   // 머리만이 아니라 몸통째 휘두름
      if (s >= A.end) this.finish();
    }
    return m;
  }

  // 이빨 위치 (월드 바닥 좌표와 높이)
  jaws() { const H = this.H, v = this.view, m = this.mouth; return { x: this.x + v.gx(m.x * H, m.s * H), y: this.y + v.gy(m.x * H, m.s * H), z: m.h * H }; }
  // 한 번 때림. 작은 적은 (lx, ly)만큼 날아감
  smash(o, dmg, kx, ky, knock, stun, lx = 0, ly = 0, tf = 0.5) {
    o.reached = true; o.takeHit(dmg * matchup(BLUNT[this.atk] ? 'trexBlunt' : 'trex', o.type) * rnd(0.92, 1.08), kx, ky, knock, false, o.x - this.x, o.y - this.y); o.reached = false;
    if (!o.alive) return;
    if (o.shieldOn && o.blocked) { o.shieldHits += 1; return; }
    if (tf && (lx || ly) && canLift(o)) { knockUp(this, o, lx, ly, tf); return; }
    if (!o.blocked && o.type !== 'ape') o.stun?.(stun * (o.type === 'rhino' ? 0.5 : 1));
    o.freeze = Math.max(o.freeze, 4);
  }
  thud(x, y, power, r = 0.6) {
    const w = this.world; this.pause = Math.round(2 + 3 * power); this.sBob.impulse(-0.45 * power); w.camera.shake(3 + 5 * power);
    FX.slamRing(w.particles, x, y, r * this.H); FX.dust(w.particles, x, y, Math.round(5 + 6 * power), 0.9 + 0.5 * power); SFX.rhinoRam(x, true);
  }

  pounceHit() {   // 위에서 내리찍어 묾: 노린 적은 크게, 둘레의 작은 적은 튕겨 나감
    const A = this.def.pounce, H = this.H, w = this.world, f = this.facing, v = this.view, x = this.x + v.gx(1.35 * H), y = this.y + v.gy(1.35 * H), t = this.target;
    for (const o of w.near(x, y, 1.6 * H, NEAR).slice()) {
      const sky = (o.alt || 0) > 14 && o.alt < 1.3 * H && o === t && !o.airborne;   // 낮게 뜬 드래곤은 뛰어올라 물 수 있음 (서 있는 키와 비슷한 높이)
      if (!o.alive || !isFoe(this, o) || (o.alt || 0) > 14 && !sky || o.lifted > 0) continue;
      const dx = o.x - x, dy = (o.y - y) * 1.5, l = Math.hypot(dx, dy) || 1, main = o === t && (sky ? Math.abs(dx) < H + effR(this, o) * 0.5 && Math.abs(dy) < 1.2 * H : this.inBite(o, 0.3));
      if (sky && !main) continue;
      if (!main && l > A.r * H + (o.def.stretchX > 1 ? effR(this, o) * 0.5 : o.radius)) continue;
      const ux = dx / l + f * 0.5, uy = dy / l;
      if (main) { this.smash(o, A.damage * (sky ? 0.6 : 1), f, 0, A.knock, A.stun, 0, 0, 0); this.wound(o, A.bleed); } else this.smash(o, A.side, ux, uy, A.knock * 0.7, A.stun * 0.7, ux * rnd(0.9, 1.4) * H, uy * 0.6 * H, rnd(0.4, 0.55));
    }
    SFX.trexBite(x, true); this.thud(x, y, 1, 0.75);
  }
  swingHit() {   // 낮은 데서 퍼올리듯 휘두름: 앞에 있던 적이 한꺼번에 날아감
    const A = this.def.swing, H = this.H, w = this.world, v = this.view, sd = -this.side, b = this.base, kx = b.c * 0.75 - b.n * sd * 0.65, ky = (b.n * 0.75 + b.c * sd * 0.65) * K; let n = 0, big = false;
    for (const o of w.near(this.x, this.y, 2.6 * H, NEAR).slice()) {
      if (!o.alive || !isFoe(this, o) || !(this.inBite(o, 0.12))) continue;
      const heavy = !canLift(o);
      FX.impact(w.particles, o.x, o.y + 0.002, 0.55 * (o.H || o.def.height), H / (heavy ? 32 : 44));
      this.smash(o, heavy ? A.heavy : A.damage, kx, ky * 1.6, A.knock * (heavy ? 1.7 : 0.6), A.stun, kx * rnd(1.8, 2.8) * H, ky * rnd(1.6, 2.8) * H, rnd(0.55, 0.8));
      n++; if (heavy) big = true;
    }
    SFX.axeSwing(this.x + v.gx(H));
    if (n) { this.pause = big ? 5 : 4; w.camera.shake(big ? 6 : 4.5); SFX.rhinoRam(this.x, true); }
  }

  biteHit() {
    const d = this.def, H = this.H, w = this.world, B = d.bite, f = this.facing;
    const t = this.target && this.target.alive ? this.target : null;
    let o = t && (t.airborne ? this.snaps(t) : this.inBite(t, 0.12)) ? t : null;
    if (!o) {   // 피했으면 입 앞에 있는 다른 적
      const j = this.jaws(); let bl = 0.6 * H;
      for (const q of w.near(j.x, j.y, H, NEAR)) { if (!q.alive || !isFoe(this, q) || !this.inBite(q)) continue; const l = Math.hypot(q.x - j.x, (q.y - j.y) * 1.6) - q.radius; if (l < bl) { bl = l; o = q; } }
    }
    const j = this.jaws();
    SFX.trexBite(j.x, !!o);
    if (!o) return;
    const dx = o.x - this.x, dy = o.y - this.y, P = w.particles;
    this.pause = 4; w.camera.shake(3.5);
    FX.impact(P, o.x, o.y + 0.002, Math.min(j.z, 0.6 * (o.H || o.def.height)) + (o.alt || 0), H / 36);
    if (o.type === 'chicken') {   // 한입: 옆에 붙은 몇 마리까지
      let n = 0;
      for (const q of w.near(o.x, o.y, 0.5 * H, NEAR)) if (q.alive && q.type === 'chicken' && isFoe(this, q) && n < B.chicks && Math.hypot(q.x - o.x, (q.y - o.y) * 1.6) < 0.42 * H) { q.takeHit(q.hp + 9, f, 0, 120, false, dx, dy); n++; }
      return;
    }
    if (canLift(o)) {   // 물어 올려 패대기
      this.slip = { x: o.x - j.x, y: o.y - j.y, k: 1 };
      hold(this, o); this.holding = o;
      this.gnaw(o, B.damage * B.gnaw); this.wound(o, B.bleed);
      this.start('slam');
      return;
    }
    const low = o.airborne;
    this.smash(o, B.damage, f, 0, low ? B.knock : 60, B.stun, 0, 0, 0); this.wound(o, B.bleed);
    if (o.shieldOn && o.blocked) { o.shieldHits += B.shieldTear; FX.dust(P, o.x, o.y, 3, 0.7); }   // 방패를 물어뜯음: 금이 더 감
    else if (o.alive && !low) { this.grip = o; this.start('drive'); }
  }
  // 물린 적은 입 안에서는 죽지 않고 던져져 떨어질 때 죽음 (그래야 던지는 데 의미가 있음)
  gnaw(o, dmg) { o.hp = Math.max(1, o.hp - dmg); o.flash = 2; o.showHp(); }
  // 물린 자리에 상처. 돌이면 이빨이 튕김
  wound(o, n) {
    const P = this.world.particles, z = (o.alt || 0) + 0.5 * (o.H || o.def.height); if (o.def.stone) { clink(P, o.x, o.y + 0.02, z); return; }
    if (o.shieldOn && o.blocked) return;
    bleed(o, n); if (!o.wraith) spurt(P, o.x, o.y + 0.02, z, 4 + 2 * n, o.H);
  }
  gripped() {   // 물고 있던 적이 없어졌으면 false
    const o = this.holding;
    if (o && o.alive && !o.remove && o.heldBy === this) return true;
    this.holding = null; return false;
  }
  slamHit() {   // 땅에 내리침: 물린 적이 다치고, 둘레의 적은 튕겨 오름
    const A = this.def.slam, H = this.H, w = this.world, j = this.jaws(), v = this.holding; if (!v) return;
    this.gnaw(v, A.damage);
    for (const o of w.near(j.x, j.y, 1.4 * H, NEAR).slice()) {
      if (o === v || !o.alive || !isFoe(this, o) || (o.alt || 0) > 14 || o.lifted > 0) continue;
      const dx = o.x - j.x, dy = (o.y - j.y) * 1.5, l = Math.hypot(dx, dy) || 1; if (l > A.r * H + o.radius) continue;
      this.smash(o, A.splash, dx / l, dy / l, 260, 0.3, dx / l * rnd(0.6, 1) * H, dy / l * 0.6 * H, rnd(0.34, 0.46));
    }
    SFX.bodyFall(j.x, true); this.thud(j.x, j.y, 0.8, 0.6);
  }
  // 문 채로 밀고 나가다가 옆으로 비틀어 내팽개침
  driveStep(dt, m) {
    const A = this.def.drive, s = this.at, o = this.grip, f = this.facing, H = this.H, now = (k) => s >= k && s - dt < k;
    if (!o || !o.alive || o.remove || o.airborne || !this.inBite(o, 0.5)) { this.grip = null; if (s < A.hit) this.finish(); return; }
    if (s < 0.54) {   // 다리로 버티며 밀어붙임
      const push = A.push * this.variance.speed / Math.max(1, (o.def.mass ?? 1) / 9); m.x = f * push; m.acc = 1200; m.y = clamp((o.y + 6 - this.y) * 8, -120, 120);
      const room = (o.x - this.x) * f - effR(this, o) - this.radius * 0.5; if (room < 0.25 * H) o.kx = f * push * 1.05;   // 붙은 채 같이 밀림
      if (now(0.2) || now(0.4)) { o.reached = true; o.takeHit(A.tick * matchup('trex', o.type), f, 0, 40, false, o.x - this.x, o.y - this.y); o.reached = false; SFX.trexBite(this.x, true); FX.skid(this.world.particles, o.x, o.y, f, 0.9); this.world.camera.shake(2.5); }
    }
    if (now(A.hit)) {
      const b = this.base, sd = -this.side, kx = b.c * 0.7 - b.n * sd * 0.9, ky = b.n * 0.7 + b.c * sd * 0.9;
      this.smash(o, A.damage, kx, ky, A.knock, A.stun, 0, 0, 0); this.wound(o, A.bleed); this.grip = null;   // 물어뜯으며 놓음
      FX.impact(this.world.particles, o.x, o.y + 0.002, 0.5 * (o.H || o.def.height), H / 28); this.thud(o.x, o.y, 0.8, 0.7);
    }
  }
  // 짓밟기: 발밑의 적을 밟고, 둘레의 적은 밀려남
  stompHit() {
    const S = this.def.stomp, H = this.H, w = this.world, v = this.view, x = this.x + v.gx(0.42 * H, 0.19 * H), y = this.y + v.gy(0.42 * H, 0.19 * H); let left = S.crush;
    const L = []; for (const o of w.near(this.x, this.y, 1.8 * H, NEAR)) { const u = this.underfoot(o); if (u < 1.2) L.push([u, o]); }
    L.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
    for (const [u, o] of L) {
      const hit = u < 0.8 && left > 0, dx = o.x - x, dy = (o.y - y) * 1.5, l = Math.hypot(dx, dy) || 1; if (hit) left--;
      if (hit) this.smash(o, S.damage, dx || this.facing, dy, S.knock * 0.3, S.stun * 1.6, 0, 0, 0); else this.smash(o, S.wave, dx || this.facing, dy, S.knock, S.stun, dx / l * rnd(0.8, 1.3) * H, dy / l * 0.7 * H, rnd(0.36, 0.5));
    }
    this.thud(x, y, 1, 0.8); SFX.trexStep(this.x, 1);
  }
  // 꼬리: 온몸을 반 바퀴 돌림. 꼬리가 지나가는 순간에 맞음
  tailStep(dt) {
    const T = this.def.tail, s = this.at, H = this.H, w = this.world, over = 0.2 * this.side, back = -0.42 * this.side, p0 = this.twist;
    if (s < T.hit) this.twist = back * ease(s / (T.hit * 0.8));
    else if (s < T.to) { const k = (s - T.hit) / (T.to - T.hit); this.twist = lerp(back, this.spin + over, k * k * (3 - 2 * k)); }
    else this.twist = lerp(this.spin + over, this.spin, ease((s - T.to) / (T.end - T.to) * 1.4));
    this.view.set(this.base.a + this.twist); this.facing = this.view.f;
    if (s < T.hit || s - dt > T.to) return;
    if (s - dt < T.hit) { SFX.axeSwing(this.x); this.sBob.impulse(-0.2); }
    // 꼬리가 이번 프레임에 쓸고 간 부채꼴 (꼬리는 몸보다 조금 늦게 따라옴)
    const lag = 0.3 * this.side, a0 = this.base.a + p0 + Math.PI - lag, da = this.twist - p0; let n = 0;
    for (const o of w.near(this.x, this.y, 2.9 * H, NEAR).slice()) {
      if (!o.alive || !isFoe(this, o) || (o.alt || 0) > 14 || o.lifted > 0 || this.bumped.has(o)) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) / K, l = Math.hypot(dx, dy), rr = o.def.stretchX > 1 ? effR(this, o) * 0.7 : o.radius;
      if (l > T.r * H + rr) continue;
      const e = wrap(Math.atan2(dy, dx) - a0) * this.side, pad = 0.2 + Math.min(0.8, rr / Math.max(l, 1)); if (e < -pad || e > Math.abs(da) + pad) continue;
      this.bumped.set(o, this.time); n++;
      const ux = dx / (l || 1), uy = dy / (l || 1), kx = ux * 0.7 - uy * this.side * 0.8, ky = uy * 0.7 + ux * this.side * 0.8;
      FX.impact(w.particles, o.x, o.y + 0.002, 0.4 * (o.H || o.def.height), H / 36);
      this.smash(o, T.damage, kx, ky, T.knock * (canLift(o) ? 0.5 : 1), T.stun, kx * rnd(1.8, 2.7) * H, ky * K * rnd(1.8, 2.7) * H, rnd(0.5, 0.7));
    }
    const ta = this.base.a + this.twist + Math.PI - lag, tx = this.x + Math.cos(ta) * 1.6 * H, ty = this.y + Math.sin(ta) * 1.6 * H * K;
    FX.dust(w.particles, tx, ty, 2, 1.1);
    if (n) { this.pause = 4; w.camera.shake(6); SFX.rhinoRam(tx, true); }
  }
  // 던질 곳: 앞쪽의 다른 적 가운데 뭉쳐 있는 곳
  pickThrow(v) {
    const H = this.H, w = this.world; let best = null, bs = 0;
    for (const o of w.near(this.x, this.y, 6.5 * H, NEAR).slice()) {
      if (o === v || !o.alive || o.airborne || !isFoe(this, o)) continue;
      const ax = (o.x - this.x) * this.facing, l = Math.hypot(o.x - this.x, (o.y - this.y) * 1.4);
      if (ax < 1.9 * H || l > 6.5 * H) continue;
      let n = 1; w.grid.query(o.x, o.y, 0.6 * H, (q) => { if (q !== o && q !== v && q.alive && isFoe(this, q)) n++; });
      const s = Math.min(n, 5) - Math.abs(l - 4.2 * H) / H * 0.4 - Math.abs(o.y - this.y) / H * 0.7 + 3;
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }
  toss() {
    const o = this.holding, g = this.throwTo && this.throwTo.alive ? this.throwTo : null, f = this.facing, H = this.H, w = this.world, V = this.def.slam.throwSpeed; if (!o) return;
    let dx = f * 5 * H, dy = this.view.n * 0.8 * H;
    if (g) { const t = Math.hypot(g.x - o.x, g.y - o.y) / V; dx = g.x + g.vx * t - o.x; dy = g.y + g.vy * t - o.y; }
    if (dx * f < 1.9 * H) dx = f * 1.9 * H;
    fling(o, dx, dy, clamp(Math.hypot(dx, dy) / V, 0.24, 0.62));   // 가까우면 내리꽂고, 멀면 포물선으로
    this.holding = null; this.throwTo = null; this.sHead.impulse(20);
    w.camera.shake(3); SFX.axeSwing(this.x);
    FX.dust(w.particles, this.x + f * 0.4 * H, this.y, 4, 0.9);
  }
  // 걸어가는 길에 부딪힌 작은 적은 어깨로 밀쳐 냄 (한 놈에 1초에 한 번)
  shove() {
    const R = this.def.shove, H = this.H, w = this.world, v = this.view; if (Math.hypot(this.vx, this.vy) < 40) return; let n = 0;
    for (const o of w.near(this.x, this.y, 1.4 * H, NEAR)) {
      if (!o.alive || !isFoe(this, o) || (o.def.mass ?? 1) > R.mass || (o.alt || 0) > 14 || this.time - (this.bumped.get(o) ?? -9) < 1) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n, lat = dy * v.c - dx * v.n;
      if (ax < -0.1 * H || ax > 0.7 * H + o.radius || Math.abs(lat) > 0.4 * H + o.radius) continue;
      this.bumped.set(o, this.time); n++;
      const sd = Math.sign(lat) || 1;
      o.takeHit(R.damage, v.c * 0.7 - v.n * sd, v.n * 0.7 + v.c * sd, R.knock, false, dx, o.y - this.y);
      if (o.alive && !o.blocked) o.stun?.(R.stun);
    }
    if (n) { w.camera.shake(2); SFX.bash(this.x); }
  }
  drop() { this.climbV = 0; this.holding = null; }
  // 문 적을 이빨 자리에 붙여 둠
  carry() {
    const o = this.holding; if (!o || o.heldBy !== this) return;
    const j = this.jaws();
    const S = this.slip, k = S.k; S.k = k > 0.03 ? k * 0.7 : 0;   // 물린 순간엔 서 있던 자리에서 입으로 빨려 들어옴
    carryTo(o, j.x + S.x * k, j.y + S.y * k, lerp(Math.max(j.z, gripH(o) * 0.6), gripH(o), k));
    o.vx = this.vx; o.vy = this.vy;
  }
  // 다리를 물린 적의 기울기: 쳐들 땐 거꾸로 매달리고, 내리칠 땐 몸이 뒤처졌다가 땅에 납작, 던질 땐 앞으로 쭉 뻗음
  gripRot() { const s = this.at, A = this.def.slam; return this.facing * (s < 0.35 ? 2.9 : s < A.hit - 0.02 ? 0.7 : s < 0.62 ? 1.6 : s < A.throwAt - 0.06 ? 3.3 : 1.3); }
  get gripRate() { const s = this.at; return s > 0.35 && s < 0.62 ? 26 : s > this.def.slam.throwAt - 0.06 ? 22 : 9; }

  // 꼬리로 쓸어야 할 만큼 뒤에 있는지
  behind(o) {
    if (o === this || !o.alive || !isFoe(this, o) || (o.alt || 0) > 14 || o.lifted > 0) return false;
    const H = this.H, v = this.view, dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n;
    return ax < -0.1 * H && Math.hypot(dx, dy) < (this.def.tail.r - 0.15) * H + o.radius;
  }
  // 발밑에 있는 정도 (1 = 짓밟기가 닿는 끝), 아니면 9
  underfoot(o) {
    if (o === this || !o.alive || !isFoe(this, o) || (o.alt || 0) > 14 || (o.def.mass ?? 1) > 4) return 9;
    const H = this.H, v = this.view, dx = o.x - this.x, dy = (o.y - this.y) / K, ax = dx * v.c + dy * v.n, lat = dy * v.c - dx * v.n;
    return Math.max(0, Math.hypot(ax - 0.3 * H, lat * 0.85) - o.radius) / (this.def.stomp.r * H);
  }
  roarHit() {
    const d = this.def, H = this.H, w = this.world, R = d.roar, v = this.view;
    for (const o of w.near(this.x, this.y, R.r * H, NEAR)) {
      if (!o.alive || !isFoe(this, o)) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) * 1.4, l = Math.hypot(dx, dy); if (l > R.r * H) continue;
      if (o.fear !== undefined) addFear(o, R.fear);
      if (dx * this.facing > 0 && l < 2.6 * H && (o.def.mass ?? 1) <= 2.6) { o.kx += dx / l * R.push; o.ky += dy / l * R.push * 0.5; }   // 바로 앞의 적은 뒤로 밀림
    }
    SFX.trexRoar(this.x); w.camera.shake(7);
    FX.dust(w.particles, this.x + v.gx(0.3 * H), this.y + v.gy(0.3 * H), 9, 1.2);
    for (let i = 0; i < 3; i++) w.particles.spawn({ kind: 'custom', drawFn: drawRoar, x: this.x, y: this.y + 1, z: 0, who: this, delay: i * 0.16, maxLife: 0.9, layer: 'top' });
  }

  // 독수리가 덮치기 직전: 고개를 들어 덥석 (ai/Sky.js)
  onDive(e, eta) {
    if (this.atk || this.state === 'hit' || this.cooldown > 0.3) return false;
    this.target = e; this.retarget = 0.8; this.face(e.x - this.x); this.start('bite');
    this.at = Math.max(0, this.def.bite.hit - Math.max(eta, 0.2));
    return true;
  }

  // ---- 맞았을 때 ----
  takeHit(dmg, dirx, diry, force, light = false, ax, ay) {
    dmg *= light ? this.def.lightArmor : this.def.armor;
    super.takeHit(dmg, dirx, diry, force, light, ax, ay);
    if (this.time < this.flashAt) this.flash = 0; else this.flashAt = this.time + (light ? 0.8 : 0.35);   // 여럿에게 맞을 때 큰 몸이 계속 하얗게 번쩍이지 않게
    if (this.holding && !light && dmg >= this.def.loosen) { this.drop(); if (this.alive) this.finish(); }   // 세게 맞으면 문 적을 놓침
  }
  onHit(dx, dy, k) { this.sBob.impulse(-Math.min(0.3, k * 0.003)); this.sHead.impulse(-dx * this.facing * Math.min(22, k * 0.15)); }
  onLightHit(dx) { this.sHead.impulse(-dx * this.facing); }
  // 여럿이 번갈아 기절시켜 영영 못 움직이는 일이 없게, 한 번 비틀거린 뒤엔 잠깐 버팀
  stun(sec) {
    if (this.atk || this.time < this.steadyAt) return;
    super.stun(Math.min(sec, this.def.stunMax)); this.steadyAt = this.time + this.def.steady;
  }
  onDie() { this.drop(); this.fleeT = 0; this.grip = null; if (this.atk) { this.base.set(this.view.a); this.base.t = this.base.a; this.facing = this.base.f; this.settle(); } this.twist = 0; this.flash = 3; this.target = null; this.atk = null; this.pause = 0; }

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
    this.look(dt, this.base.t);
    this.computePose(dt);
  }

  // ---- 움직임 ----
  // 두 발 걸음: 디딘 발은 몸이 나아간 만큼 뒤로 → 땅에 붙어 보임. 보폭이 크고 느려서 한 발 한 발이 쿵쿵 울림
  walk(dt) {
    const d = this.def, H = this.H, a = this.atk, sp = Math.hypot(this.vx + this.kx, this.vy + this.ky) + (a ? 0 : Math.min(60, Math.abs(wrap(this.base.a - (this.stepA ?? this.base.a))) / dt * 0.25 * H)) * (this.burnT > 0 ? 1 + RUSH : 1),   // 제자리에서 돌 때도 발을 옮겨 디딤
      step = !a || a === 'drive' && this.at < 0.54 || (a === 'bite' || a === 'swing') && this.at < 0.2;
    this.runK = lerp(this.runK, a ? 0 : clamp((sp - d.speed * 1.15) / (d.runSpeed * 0.92 - d.speed * 1.15), 0, 1), 1 - Math.exp(-5 * dt));
    this.mv = lerp(this.mv, step ? clamp(sp / 30, 0, 1) : 0, 1 - Math.exp(-(step ? 8 : 16) * dt));
    this.stepA = this.base.a;
    if (sp < 4 || !step) return;
    const p0 = this.phase; this.phase = (p0 + sp / H * this.beta() / (2 * this.stride()) * dt) % 1;
    if (Math.floor(p0 * 2) !== Math.floor(this.phase * 2) && sp > 14) {   // 한 발 디딤
      const r = this.runK, sd = this.phase < 0.5 ? 1 : -1, v = this.view, fx = this.x + v.gx(0.45 * H, sd * 0.2 * H), fy = this.y + v.gy(0.45 * H, sd * 0.2 * H);
      this.sBob.impulse(-0.26 - 0.14 * r); this.sHead.impulse(-9 - 5 * r);
      FX.dust(this.world.particles, fx, fy, 4, 0.8 + 0.3 * r);
      this.world.camera.shake(1.5 + 1.2 * r); SFX.trexStep(this.x, 0.5 + 0.5 * r);
    }
  }
  beta() { return lerp(0.62, 0.52, this.runK); }
  stride() { return lerp(0.3, 0.46, this.runK) * Math.max(0.35, this.mv); }
  foot(off) {
    const b = this.beta(), A = this.stride(), ph = (this.phase + off) % 1, r = this.runK, home = 0.08;
    if (ph < b) { const k = ph / b; return [home + lerp(A, -A, k), 0, -34 * Math.max(0, (k - 0.6) / 0.4) ** 2 * (0.6 + 0.6 * r)]; }
    const k = (ph - b) / (1 - b); return [home + lerp(-A, A, ease(k)), Math.sin(Math.PI * k) * (0.1 + 0.11 * r), lerp(-34 * (0.6 + 0.6 * r), 4, k) - Math.sin(Math.PI * k) * 30];
  }


  // 지금 시각의 자세: 앞뒤 자세 사이를 정해진 속도감으로 이음
  clip(s) {
    const C = CLIP[this.atk], R = this.raw; let t0 = 0, a = this.from;
    for (const [t1, name, e] of C) {
      const b = name === 'aim' ? this.biteAim() : POSE[name];
      if (s < t1) return mix(R, a, b, EASE[e](clamp((s - t0) / (t1 - t0), 0, 1)));
      t0 = t1; a = b;
    }
    return mix(R, a, a, 1);
  }
  computePose(dt) {
    const st = this.state, ts = this.stateTime, a = this.atk, s = this.at, mv = this.mv, r = this.runK, P = this.P;
    if (a) this.clip(s);
    else {
      let q = POSE.stand, rate = 5;
      if (st === 'dying') { q = ts < 0.15 ? POSE.gasp : POSE.dead; rate = ts < 0.15 ? 14 : 6; }
      else if (st === 'hit') { q = POSE.hit; rate = 11; }
      else if (this.fleeT > 0) { q = POSE.sear; rate = 9; }
      else if (r > 0.35) q = POSE.stride;
      else if (this.target && (this.target.airborne || (this.target.alt || 0) > 14) && mv < 0.5) q = POSE.watch;
      else if (mv > 0.3 || this.target) q = POSE.prowl;
      Object.assign(this.raw, this.pose.to(dt, q, rate));
    }
    for (const i in this.raw) P[i] = this.raw[i];
    if (a === 'swing' || a === 'slam' || a === 'drive' || a === 'tail') { P.sway *= this.side; P.yaw *= this.side; }
    // 걸음: 디딜 때마다 몸이 내려앉고, 골반이 좌우로 실리며, 머리는 앞뒤로 밀림
    if (st !== 'dying' && mv > 0.01) {
      const n = this.foot(0), f = this.foot(0.5);
      P.Nx = lerp(P.Nx, n[0], mv); P.Nl = lerp(P.Nl, n[1], mv); P.Na = lerp(P.Na, n[2], mv); P.Fx = lerp(P.Fx, f[0], mv); P.Fl = lerp(P.Fl, f[1], mv); P.Fa = lerp(P.Fa, f[2], mv);
      const c = Math.cos(this.phase * Math.PI * 4), w = Math.sin(this.phase * Math.PI * 2);
      P.hy += mv * (0.024 + 0.014 * r) * -c; P.pitch += mv * 1.8 * -c; P.yaw -= mv * w * 7; P.sway += mv * w * 2.6; P.neck += mv * c * 2.4; P.reach += mv * 0.035 * c;
    }
    // 출렁임과 숨쉬기
    const live = st === 'dying' ? 1 - this.deathK : 1, calm = live * (1 - mv) * (a ? 0 : 1);
    const bob = this.sBob.update(dt, 0), hd = this.sHead.update(dt, 0);
    P.hy += clamp(bob, -0.1, 0.05) + Math.sin(this.time * 1.5) * 0.009 * calm;
    P.neck += clamp(hd, -26, 26) * 0.35 * live + Math.sin(this.time * 1.5 - 0.6) * 1.6 * calm; P.head += clamp(hd, -26, 26) * 0.45 * live;
    if (st === 'idle' && !this.target) {   // 적이 없을 땐 두리번거리며 냄새를 맡음
      const g = Math.sin(this.time * 0.5 + this.id); P.yaw += clamp(g * 2, -1, 1) * 18; P.head += Math.max(0, Math.sin(this.time * 0.8)) * 5;
    }
    if (this.fleeT > 0 && !a && st !== 'dying') { P.yaw += Math.sin(this.time * 13) * 20; P.head += Math.cos(this.time * 9) * 7; P.jaw += Math.sin(this.time * 9) * 8; }   // 불을 털어 내려 머리를 내저음
    if (a === 'drive' && s < 0.54) { const g = Math.min(1, s / 0.1); P.yaw += Math.sin(s * 14) * 20 * g; P.head += Math.cos(s * 14) * 6 * g; }
    if (a === 'roar' && s > 0.42 && s < 1.2) { const k = (s - 0.42) / 0.78, g = Math.sin(Math.PI * clamp(k, 0, 1)) ** 0.5; P.head += Math.sin(s * 47) * 2 * g; P.jaw += Math.sin(s * 39) * 3 * g; P.yaw += lerp(-22, 22, ease(k)) * g; P.hy += Math.sin(s * 41) * 0.006 * g; }   // 고개를 천천히 돌리며 포효
    // 꼬리: 몸이 돌면 반대로 처지고, 모든 움직임을 늦게 따라감
    const w = wrap(this.view.a - this.viewA) / dt; this.viewA = this.view.a;
    P.sway = this.sSway.update(dt, clamp(P.sway + clamp(w * 1.7, -13, 13) + Math.sin(this.time * 0.7) * 1.1 * calm, -14, 14), 0);
    P.tail = this.sTail.update(dt, P.tail, 0); P.curl = this.sCurl.update(dt, P.curl, 0);
    this.mouth = mouthAt(P);
  }
  // 무는 자세: 목표까지 거리와 높이에 맞춤
  biteAim() {
    const t = this.target, H = this.H, B = BITE; if (this.aimed && (!t || this.at > this.def.bite.hit)) return this.aimed;   // 문 뒤에는 목표가 바뀌어도 자세를 그대로
    if (!t) return B.farHi;
    if (t.airborne) return this.aimed = B.up;
    const L = Math.hypot(t.x - this.x, (t.y - this.y) / K) / H - (t.def.stretchX > 1 ? effR(this, t) * 0.5 / H : 0), kx = clamp((L - NEAR_X) / (FAR_X - NEAR_X), 0, 1), h = 0.6 * (t.H || t.def.height) / H, kh = clamp((h - 0.15) / 0.55, 0, 1);
    return this.aimed = mix(this.aim, mix(this.aim, B.nearLo, B.farLo, kx), mix(this.aim2, B.nearHi, B.farHi, kx), kh);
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
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state} ${this.atk || ''} ${this.at.toFixed(2)}`, this.x - 20, this.y + 14);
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
