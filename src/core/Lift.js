import { isFoe } from '../ai/Steering.js';
import { clamp, lerp } from '../anim/Ease.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

// 낚아채여 하늘로 끌려간 유닛 (독수리 units/Eagle.js, 매머드 코에 감긴 유닛 units/Mammoth.js, 티라노에게 물린 유닛 units/Trex.js): 매달림 → 떨어짐 → 땅에 부딪힘.
//  u.heldBy = 붙잡은 유닛, u.lifted = 발이 땅에서 뜬 높이(px, u.alt도 같이 맞춰 총알이 제 높이로 날아옴), u.liftRot = 기울기
const G = 950;                 // 떨어지는 가속도
const FALL = 80;               // 제 높이(FULL)에서 떨어졌을 때 피해
const FULL = 115;
const SPLASH = { r: 26, damage: 14, knock: 150 };   // 몸이 떨어진 자리에 있던 적
const SKID = { len: 70, damage: 8, knock: 420, stun: 0.45 };   // 던져진 몸이 미끄러지며 들이받는 적
const LIE = 1.42;              // 떨어지며 눕는 각도 (사람 유닛의 쓰러진 각도와 같게 → 땅에 닿은 순간 그대로 이어짐)
const MAX_MASS = 1.5;          // 이보다 무거우면 못 듦

// 발톱이 잡는 높이 (어깨·등). 티라노 입에는 다리를 물림
export const gripH = (o) => (o.heldBy && o.heldBy.def.jaws ? o.heldBy.def.gripAt ?? 0.34 : o.type === 'chicken' ? 0.9 : o.type === 'dog' ? 0.95 : 0.8) * (o.H || o.def.height);
export function canLift(o) {
  if (!o.alive || o.remove || o.heldBy || o.lifted > 0 || o.riseT > 0 || (o.alt || 0) > 14 || o.type === 'eagle') return false;
  if (o.manned) return !o.wraith;   // 대형 석궁병은 병사만 뽑아 감
  if (o.type === 'tanker') return !o.shieldOn;   // 방패를 잃은 방패병은 들 수 있음
  return (o.def.mass ?? 1) <= MAX_MASS;
}

export function hold(by, o) {
  if (o.manned) o.leave();
  o.fling = null; o.pinD = o.pinK = 0;
  o.heldBy = by; o.lifted = o.liftPrev = 0; o.liftRot = o.liftRotPrev = 0; o.liftT = 0; o.liftV = 0; o.spin = 0;
  o.setState('hit'); o.stunDur = 0; o.target = null; o.fleeing = false; o.engaged = false; o.fly = null; o.freeze = 0;
  o.kx = o.ky = 0;
}
// 붙잡은 쪽이 매 프레임 부름: 매달린 자리(바닥 좌표)와 발톱 높이
export function carryTo(o, x, y, clawH) {
  o.prevX = o.x; o.prevY = o.y; o.liftPrev = o.lifted;
  const mx = x - o.x, my = y - o.y;
  o.x = x; o.y = y; o.lifted = Math.max(0, clawH - gripH(o)); o.alt = Math.max(15, o.lifted);
  moveFeet(o, mx, my);
}
const moveFeet = (o, mx, my) => { if (o.gait) for (const l of o.gait.limbs) { l.px += mx; l.x += mx; l.py += my; l.y += my; } };

function release(o) {
  const h = o.heldBy;
  o.heldBy = null; o.peak = o.lifted; o.liftV = Math.min(0, -(h && h.alive ? h.climbV || 0 : 0));   // 올라가던 힘이 남아 살짝 떴다가 떨어짐
  o.vx *= 0.55; o.vy *= 0.55; o.dropBy = h;
  if (!(o.lifted > 0)) o.alt = 0;  // 발이 뜨기도 전에 놓침
  if (!o.alive) o.landed = true;   // 공중에서 죽었으면 쓰러지는 소리는 땅에 닿을 때
}

// 퍼 올려 날림 (매머드): 바닥 속도 (vx, vy), 위로 up. 포물선으로 날아가 땅에 부딪힘
export function launch(o, by, vx, vy, up) {
  if (!o.alive && !(o.hp <= 0)) return;
  if (o.manned) o.leave();
  if (o.alive) { o.setState('hit'); o.stunDur = 0; o.target = null; o.fleeing = false; o.engaged = false; o.fly = null; }
  o.heldBy = null; o.fling = null; o.pinD = o.pinK = 0; o.dropBy = by; o.kx = o.ky = 0; o.vx = vx; o.vy = vy; o.liftT ??= 0;
  o.lifted = Math.max(o.lifted || 0, 1); o.liftPrev = o.lifted; o.spin = Math.random() * 2 - 1; o.liftRot ||= o.spin * 0.45; o.liftRotPrev = o.liftRot; o.liftV = -up;   // spin: 여럿이 함께 떠도 제각각 돎
  o.peak = o.lifted + up * up / (2 * G); o.alt = Math.max(15, o.lifted);
}
// 던지기 (티라노): tf초 뒤 (dx, dy)만큼 떨어진 곳에 닿게. 날아가며 뒤로 돌다가 누운 채 땅에 닿아 미끄러짐
export function fling(o, dx, dy, tf) {
  const d = Math.sign(dx) || 1, end = -o.facing * LIE, up = G * tf / 2 - o.lifted / tf;
  release(o);
  let turn = end - o.liftRot; while (turn * d > -2.4 - 4 * tf) turn -= d * Math.PI * 2;   // 휘두르던 방향 그대로 한 바퀴쯤
  o.vx = dx / tf; o.vy = dy / tf; o.liftV = -up; o.fling = { d, spin: turn / tf, end };
  o.world.particles.spawn({ kind: 'custom', drawFn: drawWake, x: o.x, y: o.y + 1, z: 0, who: o, maxLife: tf, layer: 'top' });
}
// 들이받혀 땅에서 튕겨 오름 (티라노 돌진). 던진 것과 달리 떨어지며 다른 적을 밀치지 않음
export function knockUp(by, o, dx, dy, tf) { hold(by, o); o.lifted = 1; fling(o, dx, dy, tf); o.dropBy = null; o.fling.stun = 0.5; }
// 던져진 몸 뒤로 끌리는 속도선 (그림만)
function drawWake(ctx, p) {
  const o = p.who; if (!o.fling || !(o.lifted > 0)) return;
  const H = o.H || o.def.height, sx = o.vx, sy = o.vy + o.liftV, l = Math.hypot(sx, sy) || 1, ux = sx / l, uy = sy / l, L = Math.min(l * 0.13, 1.5 * H) * Math.min(1, p.life * 9), x = o.x, y = o.y - o.lifted - 0.42 * H;
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#1a1a1a'; ctx.globalAlpha = 0.42; ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [q, k] of [[-0.34, 0.75], [0, 1], [0.34, 0.65]]) { const a = x - uy * q * H - ux * 0.5 * H, b = y + ux * q * H - uy * 0.5 * H; ctx.moveTo(a, b); ctx.lineTo(a - ux * L * k, b - uy * L * k); }
  ctx.stroke(); ctx.restore();
}

// 버둥거림: 발을 번갈아 차고 몸을 흔듦
function flail(o, dt) {
  o.time += dt; o.stateTime += dt; o.liftT += dt; o.freeze = 0;
  if (o.flash > 0) o.flash--;
  const H = o.H || o.def.height, t = o.liftT * 13 + o.id;
  if (o.gait) for (const l of o.gait.limbs) {
    const n = l.near ? 1 : -1, s = Math.sin(t + (n > 0 ? 0 : Math.PI)) * 0.17 * H, q = n * 0.05 * H, v = o.view;
    l.x = l.px = o.x + (v ? v.gx(s, q) : s * o.facing); l.y = l.py = o.y + (v ? v.gy(s, q) : q * 0.55);   // 대형 석궁병은 view가 없음
    l.lift = (0.02 + 0.07 * (1 + Math.cos(t + (n > 0 ? 0 : Math.PI)))) * H; l.stepping = false;
  }
  if (o.phase !== undefined) { o.phase = (o.phase + dt * 3.2) % 1; o.runK = 0.8; }   // 네발·닭: 허공에서 달리는 발
  if (o.looseCart) o.updateCart(dt);
  o.computePose?.(dt);
}

// World.update에서 유닛마다 먼저 부름. true면 그 유닛의 원래 update를 건너뜀
export function liftStep(o, dt) {
  const h = o.heldBy;
  if (h && (!o.alive || !h.alive || h.remove || h.holding !== o)) release(o);
  if (o.heldBy) {
    o.liftRotPrev = o.liftRot;
    const want = h.gripRot ? h.gripRot() : clamp(-o.vx * 0.0016, -0.4, 0.4) + Math.sin(o.liftT * 9) * 0.07;   // 끌려가는 반대쪽으로 쏠림
    o.liftRot += (want - o.liftRot) * (1 - Math.exp(-(h.gripRate || 9) * dt));
    if (o.looseCart) { o.cart.px = o.cart.x; o.cart.py = o.cart.y; }
    flail(o, dt);
    return true;
  }
  if (!(o.lifted > 0)) {
    if (o.pinD) {   // 덮쳐져 등이 땅에 깔림 (검치호)
      const on = o.pinT > o.world.clock && o.alive; o.pinKPrev = o.pinK; o.pinK = clamp(o.pinK + (on ? 11 : -7) * dt, 0, 1);
      o.liftRotPrev = o.liftRot; o.liftRot = o.pinD * LIE * o.pinK * (2 - o.pinK);
      if (!o.pinK) { o.pinD = 0; o.liftRot = 0; }
    } else if (o.liftRot) { o.liftRotPrev = o.liftRot; o.liftRot = Math.abs(o.liftRot) < 0.02 ? 0 : o.liftRot * Math.exp(-14 * dt); }
    return false;
  }
  // 떨어지는 중
  o.liftV += G * dt; o.liftPrev = o.lifted; o.lifted -= o.liftV * dt; o.liftRotPrev = o.liftRot;
  if (o.alive) {
    if (o.fling) o.liftRot += o.fling.spin * dt;
    else o.liftRot += (-o.facing * LIE - o.liftRot) * (1 - Math.exp(-5.5 * (1 + 0.6 * (o.spin || 0)) * dt));   // 뒤로 누우며 떨어짐
    o.prevX = o.x; o.prevY = o.y;
    const b = o.world.bounds, x = clamp(o.x + o.vx * dt, b.x0, b.x1), y = clamp(o.y + o.vy * dt, b.y0, b.y1);
    moveFeet(o, x - o.x, y - o.y); o.x = x; o.y = y;
    if (o.looseCart) { o.cart.px = o.cart.x; o.cart.py = o.cart.y; }
    flail(o, dt);
  } else o.liftRot *= Math.exp(-6 * dt);
  if (o.lifted > 0) { o.alt = Math.max(15, o.lifted); return o.alive; }
  land(o);
  return false;
}

function land(o) {
  const w = o.world, by = o.dropBy, H = o.H || o.def.height, P = w.particles;
  const k = clamp((o.peak || 0) / FULL, 0.15, 1.15), fl = o.fling, sv = Math.hypot(o.vx, o.vy) || 1, ux = o.vx / sv, uy = o.vy / sv;
  if (fl) { o.fling = null; if (o.alive) o.liftRot = o.liftRotPrev = fl.end; }
  o.lifted = o.liftPrev = 0; o.alt = 0; o.dropBy = null; o.liftV = 0;
  o.vx *= 0.35; o.vy *= 0.35;
  FX.dust(P, o.x, o.y, Math.round(4 + 8 * k), 0.7 + 0.6 * k);
  FX.impact(P, o.x, o.y + 0.002, 4, H / 60);
  SFX.bodyFall(o.x, H > 40); w.camera.shake(H > 40 ? 3.5 * k : 1.5);
  if (o.alive) {
    const rot = o.liftRot;
    o.takeHit(FALL * k, -o.facing, 0, 40);
    if (!o.alive) {
      o.landed = true; o.liftRot = o.liftRotPrev = 0;
      if (o.deathA !== undefined && Math.abs(rot) > 0.6) {   // 이미 누운 채 떨어졌으니 다시 서서 넘어지지 않게
        o.deathA = Math.min(1.5, Math.abs(rot)); o.deathV = 1.2;
        const sx = o.facing * 0.42 * H; o.x += sx; o.prevX = o.x; moveFeet(o, sx, 0);
      }
    } else o.stun(fl && fl.stun || 1.2);
  }
  if (fl) { o.kx += ux * Math.min(sv * 0.75, 460); o.ky += uy * Math.min(sv * 0.75, 460); FX.skid(P, o.x, o.y, fl.d, 1.3); }   // 땅에 닿고도 미끄러짐
  // 떨어진 자리의 다른 적: 깔려서 다침
  if (by) for (const q of w.near(o.x, o.y, SPLASH.r + 40 + (fl ? SKID.len : 0), NEAR)) {
    if (q === o || q === by || !q.alive || q.heldBy || (q.alt || 0) > 14 || !isFoe(by, q)) continue;
    const dx = q.x - o.x, dy = (q.y - o.y) * 1.5;
    if (fl) {   // 날아온 쪽으로 볼링핀처럼 밀려남
      const s = clamp(dx * ux + dy * uy, -30, SKID.len);
      if (Math.hypot(dx - ux * s, dy - uy * s) > SPLASH.r + q.radius) continue;
      q.takeHit(SKID.damage, ux + dx * 0.006, uy + dy * 0.012, SKID.knock, false, dx || 1, dy);
      if (q.alive && !q.blocked && (q.def.mass ?? 1) <= 2.6) q.stun?.(SKID.stun);
      continue;
    }
    if (Math.hypot(dx, dy) > SPLASH.r + q.radius) continue;
    q.takeHit(SPLASH.damage * k, dx || 1, dy, SPLASH.knock * k, false, dx || 1, dy);
  }
}
const NEAR = [];

// 덮쳐 넘어뜨림 (검치호): sec초 동안 d(좌우) 쪽으로 머리를 두고 누워 있게. 매 프레임 다시 불러도 됨
export function pinDown(o, d, sec) {
  if (!o.pinD) { o.pinK = o.pinKPrev = 0; o.liftRot = o.pinD = d; o.liftRot *= 0.01; o.facing = -d; }
  o.pinT = o.world.clock + sec;
}
// 누운 채 죽음: 다시 서서 넘어지지 않게 쓰러진 자세로 이어 줌
export function pinDead(o) {
  if (!o.pinD || o.deathA === undefined) return;
  const H = o.H || o.def.height, sx = o.facing * 0.42 * H; o.deathA = 1.4; o.deathV = 1; o.landed = true; o.x += sx; o.prevX = o.x; moveFeet(o, sx, 0);
  o.pinD = o.pinK = 0; o.liftRot = o.liftRotPrev = 0;
}

// 그릴 때: 뜬 높이·기울기만큼 옮겨서 fn을 부름
export function drawLifted(ctx, o, a, fn) {
  const up = lerp(o.liftPrev || 0, o.lifted || 0, a) - (o.pinD ? 0.24 * (o.H || o.def.height) * lerp(o.pinKPrev, o.pinK, a) : 0), rot = lerp(o.liftRotPrev || 0, o.liftRot || 0, a);
  if (!up && !rot) { fn(); return; }
  const x = lerp(o.prevX, o.x, a), y = lerp(o.prevY, o.y, a), py = y - (o.heldBy ? gripH(o) : 0.42 * (o.H || o.def.height));   // 매달렸을 땐 잡힌 곳, 떨어질 땐 몸 가운데를 축으로
  ctx.save(); ctx.translate(0, -up); ctx.translate(x, py); ctx.rotate(rot); ctx.translate(-x, -py);
  fn(); ctx.restore();
}
export function clearLift(o) { o.fling = null; if (o.heldBy || o.lifted > 0) o.alt = 0; o.heldBy = null; o.lifted = o.liftPrev = 0; o.liftRot = o.liftRotPrev = 0; o.pinD = o.pinK = 0; if (o.holding) o.holding = null; }
