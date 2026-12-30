// 둘이 나눠 그리기: 유닛이 많아 그림 코드가 무거울 때, 일꾼 하나(쌍둥이)가 같은 전투를 똑같이 따라 돌리면서 유닛의 절반쯤을 맡아 그리기 명령을 적음.
//  본체와 쌍둥이가 적은 명령은 그림 일꾼(gfx/paint.worker.js)이 순서대로 섞어 그림. 유닛 상태를 넘기지 않고 '무엇을 했는지'(배치·시작·한 걸음)와 난수 상태만 넘기므로 가벼움
//  - 전투의 주인은 늘 본체. 쌍둥이의 전투가 조금이라도 어긋나거나(지문 비교) 문제가 생기면 본체가 전부 그리고, 전장을 비울 때 다시 맞춤
//  - 유닛이 적어 가벼우면 본체가 전부 그림. 쌍둥이는 전투만 따라 돎
import { getFields, check } from './mirror.js';
import { nextUnitId } from '../units/Unit.js';
import { dodgeId } from '../ai/Dodge.js';
import { setMirror, inSim, simRun, rngState, setRngState, seed, isDeterministic, trueRandom } from '../core/rng.js';

const ON = 3.5, OFF = 2;       // 그림 코드가 한 장면에 ON(ms)을 넘으면 나누고, 둘이 합쳐 OFF 아래면 다시 혼자

export class Twin {
  constructor(world, tape) {
    this.world = world; this.tape = tape; this.up = this.on = this.dead = this.live = this.busy = this.det = false; this.log = []; this.why = '';
    this.f = 0.5; this.avg = {}; this.solo = 0; this.simT = 0; this.mine = this.his = 0; this.shared = 0;   // f: 본체가 맡는 몫, avg: 종류별 명령 양, mine·his: 본체·쌍둥이가 한 장면에 쓰는 시간
    this.part = { base: true, top: false, from: 0, to: 0, lap: (u) => this.lap(u) };
    try { this.w = new Worker(new URL('./twin.worker.js', import.meta.url), { type: 'module' }); } catch (e) { this.dead = true; return; }
    this.w.onmessage = (e) => this.got(e.data); this.w.onerror = (e) => { e.preventDefault?.(); this.kill('쌍둥이를 못 띄움 ' + (e.message || '')); };
    const c = new MessageChannel(); this.w.postMessage({ port: c.port1 }, [c.port1]); tape.w.postMessage({ port: c.port2 }, [c.port2]);
    world.tap = this; setMirror(true);
    if (!world.units.length) this.fresh(); else this.why = '이미 유닛이 있음';   // 도중부터는 못 따라감 → 비울 때부터
  }
  // 아예 그만둠 / 전장을 비울 때까지 쉼
  kill(why) { if (this.dead) return; this.stop(why); this.dead = true; this.w.terminate(); this.world.tap = null; setMirror(false); }
  stop(why) { if (this.live) console.warn('나눠 그리기 멈춤:', why); this.why = why; this.live = this.on = false; this.log.length = 0; this.tape.w.postMessage({ drop: this.tape.seq }); }
  fresh() { this.live = true; this.det = false; this.log.length = 0; this.put(['z']); this.put(['m', false]); this.begin(); }

  // ---- 본체에서 한 일을 적어 둠 ----
  put(e) { this.log.push(e); }
  begin() {   // 장면마다 처음에: 밖에서 바뀐 값과 지운 유닛
    this.simT = 0; if (!this.live) return;
    if (this.det !== isDeterministic()) { this.det = !this.det; this.put(['m', this.det]); }
    let ids = null; for (const u of this.world.units) if (u.remove && !u.gone) { u.gone = true; (ids ||= []).push(u.id); }
    if (ids) this.put(['r', ids]);
    this.put(['f', getFields(this.world)]);
  }
  step(dt) {
    if (this.live) this.put(['s', rngState()]);
    const t = performance.now(); this.busy = true; try { simRun(() => this.world.update(dt)); } finally { this.busy = false; this.simT += performance.now() - t; }
  }
  call(op, args) {
    const w = this.world;
    if (this.busy) return w[op](...args);   // 전투 중에 스스로 만든 유닛은 쌍둥이도 스스로 만듦
    if (op === '_clear' && !this.live && !this.dead) { w._clear(); this.fresh(); }   // 다시 맞춤
    if (!this.live) return w[op](...args);
    this.begin();
    const keep = inSim() ? null : rngState(); if (keep) seed((trueRandom() * 4294967296) | 0);
    this.put(['c', op, args, rngState(), [nextUnitId(), dodgeId()]]);
    this.busy = true;
    try { return simRun(() => w[op](...args)); } finally { this.busy = false; if (keep) { const s = rngState(); keep[4] = s[4]; setRngState(keep); } }
  }

  // ---- 그리기 ----
  // tape.begin 다음에 부름. 나눠 그릴 거면 본체가 맡을 몫(World.render의 part)을, 아니면 null을 줌
  share(k, vx, vy, a) {
    if (!this.live) return null;
    const log = this.log, w = this.world, T = this.tape, on = this.on && this.up && w.units.length > 1; this.log = [];
    if (!on) { if (log.length) this.w.postMessage({ log }); return null; }
    const L = w.order(), W = L.map((u) => this.avg[u.type] || 900); let sum = 0, acc = 0, i = 0; for (const c of W) sum += c;
    while (i < L.length && acc + W[i] / 2 < sum * this.f) acc += W[i++];
    this.w.postMessage({ log, seq: T.seq + 1, chk: check(w, rngState()), draw: { k, vx, vy, a, from: i } });
    this.part.to = i; T.mark(-9); this.at = 0; return this.part;
  }
  lap(u) { const n = this.tape.n, d = n - this.at; this.at = n; if (!u.wraith && d < 60000) { const v = this.avg[u.type]; this.avg[u.type] = v ? v + (d - v) * 0.05 : d; } }
  // 본체가 적는 데 걸린 시간(ms)을 보고 나눌지, 얼마나 맡을지 정함
  drawn(ms, part) {
    if (!part) { this.solo += (ms - this.solo) * 0.1; if (this.solo > ON) this.on = true; return; }
    this.shared++; const t = ms + this.simT; this.mine += (t - this.mine) * 0.1;
    if (this.his) { this.f = Math.min(0.9, Math.max(0.1, this.f + (this.his - this.mine) / (this.his + this.mine + 1) * 0.03)); if (this.mine + this.his - 2 * this.simT < OFF) { this.on = false; this.solo = 0; } }
  }
  got(m) {
    if (m.up) this.up = true;
    else if (m.bad) { if (this.live) this.stop(m.bad); }
    else this.his += (m.ms - this.his) * 0.1;
  }
}
