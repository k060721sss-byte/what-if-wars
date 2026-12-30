// 여럿이 나눠 그리기: 유닛이 많아 그림 계산이 무거울 때, 일꾼(Worker) 몇이 같은 전투를 똑같이 따라 돌리면서 유닛을 나눠 맡아 그림 기록을 만들고,
//  본체는 받은 기록을 순서대로 합쳐 그리기만 함. 유닛 상태를 넘기지 않고 '무엇을 했는지'(배치·시작·한 걸음)와 난수 상태만 넘기므로 가벼움
//  - 전투의 주인은 늘 본체. 일꾼의 전투가 조금이라도 어긋나거나(지문 비교) 문제가 생기면 본체 혼자 그리던 방식으로 돌아가고, 전장을 비울 때 다시 맞춤
//  - 유닛이 적어 가벼우면 본체가 혼자 그림. 일꾼은 전투만 따라 돎
import { Rec } from './Rec.js';
import { getFields, check } from './mirror.js';
import { nextUnitId } from '../units/Unit.js';
import { dodgeId } from '../ai/Dodge.js';
import { setMirror, inSim, simRun, rngState, setRngState, seed, isDeterministic, trueRandom } from '../core/rng.js';

const ON = 4, OFF = 2.2;       // 혼자 그리는 계산이 한 장면에 ON(ms)을 넘으면 나눠 그리고, 모두 합쳐 OFF 아래면 다시 혼자
const AHEAD = 2;               // 아직 안 끝난 장면이 이만큼이면 새 장면을 맡기지 않음
export const workersFor = (cores) => (cores >= 12 ? 4 : cores >= 8 ? 3 : cores >= 4 ? 2 : 0);

export class Farm {
  constructor(world, gfx, n = workersFor(navigator.hardwareConcurrency || 0)) {
    this.world = world; this.gfx = gfx; this.n = n; this.up = 0; this.live = false; this.dead = n < 1 || typeof OffscreenCanvas === 'undefined';
    this.busy = false; this.log = []; this.det = false; this.on = false; this.solo = 0; this.why = '';
    this.seq = 0; this.shown = 0; this.wait = new Map(); this.bufs = []; this.sizes = new WeakMap(); this.speed = []; this.last = 0; this.interval = 1 / 60;
    this.stats = { ms: 0, sim: 0, main: 0, frames: 0 };
    if (this.dead) return;
    this.rec = new Rec(gfx); this.rec.boost(); world.tap = this; setMirror(true); this.live = true;
    try {
      this.ws = Array.from({ length: n }, (_, k) => {
        const w = new Worker(new URL('./farm.worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => this.got(e.data); w.onerror = (e) => { e.preventDefault?.(); this.kill('일꾼을 못 띄움 ' + (e.message || '')); };
        this.bufs.push([]); this.speed.push(1); return w;
      });
    } catch (e) { this.kill(e.message); }
    gfx.onrestore = () => this.kill('그래픽 끊김');   // 일꾼이 올린 이미지가 사라짐
  }
  // 아예 그만둠 / 전장을 비울 때까지 쉼
  kill(why) { if (this.dead) return; this.stop(why); this.dead = true; for (const w of this.ws || []) w.terminate(); this.world.tap = null; setMirror(false); }
  stop(why) { if (this.live) console.warn('나눠 그리기 멈춤:', why); this.why = why; this.live = this.on = false; this.log.length = 0; this.wait.clear(); }

  // ---- 본체에서 한 일을 적어 둠 ----
  put(e) { this.log.push(e); }
  begin() {   // 장면마다 처음에: 밖에서 바뀐 값과 지운 유닛
    if (!this.live) return;
    if (this.det !== isDeterministic()) { this.det = !this.det; this.put(['m', this.det]); }
    let ids = null; for (const u of this.world.units) if (u.remove && !u.gone) { u.gone = true; (ids ||= []).push(u.id); }
    if (ids) this.put(['r', ids]);
    this.put(['f', getFields(this.world)]);
  }
  step(dt) {
    if (this.live) this.put(['s', rngState()]);
    this.busy = true; try { simRun(() => this.world.update(dt)); } finally { this.busy = false; }
  }
  call(op, args) {
    const w = this.world;
    if (this.busy) return w[op](...args);   // 전투 중에 스스로 만든 유닛은 일꾼도 스스로 만듦
    if (op === '_clear' && !this.live && !this.dead) { w._clear(); this.live = true; this.det = false; this.wait.clear(); this.put(['z']); this.put(['m', false]); this.begin(); }   // 다시 맞춤
    if (!this.live) return w[op](...args);
    this.begin();
    const keep = inSim() ? null : rngState(); if (keep) seed((trueRandom() * 4294967296) | 0);
    this.put(['c', op, args, rngState(), [nextUnitId(), dodgeId()]]);
    this.busy = true;
    try { return simRun(() => w[op](...args)); } finally { this.busy = false; if (keep) { const s = rngState(); keep[4] = s[4]; setRngState(keep); } }
  }

  // ---- 그리기 ----
  // 나눠 그리면 true (그림은 일꾼들이 끝내는 대로 나옴). ms = 혼자 그릴 때 걸린 시간
  draw(paper, k, vx, vy, a) {
    if (!this.live || this.up < this.n || !this.on || this.gfx.lost) return false;
    const W = this.gfx.canvas.width, H = this.gfx.canvas.height, w = this.world;
    if (W !== this.W || H !== this.H) { this.W = W; this.H = H; return false; }   // 크기가 바뀐 장면은 바로 그려야 빈 화면이 안 보임
    const ghosts = w.units.some((u) => u.wraith);
    if (this.wait.size >= (ghosts ? 1 : AHEAD)) return true;   // 악령 그림은 한 장을 돌려 쓰므로 앞 장면이 끝난 뒤에
    const t0 = performance.now(), seq = ++this.seq, r = this.rec; let mine;
    try {
      r.take(W, H, this.spare); this.spare = null; r.mark(-9); r.drawImage(paper, 0, 0); r.setTransform(k, 0, 0, k, vx, vy);
      const gen = this.gfx.gen; w.render(r, a, false, { main: true }); mine = r.give(); r.U = new Uint32Array(0);
      if (gen !== this.gfx.gen) return false;
    } catch (e) { r.U = new Uint32Array(1 << 14); this.stop(e.message); return false; }
    const f = { seq, W, H, gen: this.gfx.gen, parts: [mine], left: this.n, items: w.sorted.slice() }; this.wait.set(seq, f);
    const cut = this.share(f.items), chk = check(w, rngState()), log = this.log; this.log = [];
    f.cut = cut;
    for (let i = 0; i < this.n; i++) {
      const buf = this.bufs[i].pop(), d = { W, H, k, vx, vy, a, from: cut[i], to: cut[i + 1], ground: i === 0, top: i === this.n - 1 };
      this.ws[i].postMessage({ k: i, seq, log, chk, draw: d, buf }, buf ? [buf] : []);
    }
    this.stats.main = performance.now() - t0;
    return true;
  }
  // 정렬된 유닛들을 무게(지난번 점 개수)가 고르게 나눔. 느린 일꾼에겐 적게
  share(L) {
    const n = this.n, C = L.map((u) => (u.wraith ? 0 : 60 + (this.sizes.get(u) ?? 700))), g = this.gc || 0, t = this.tc || 0;
    let sum = g + t, sp = 0; for (const c of C) sum += c; for (const s of this.speed) sp += s;
    const cut = [0]; let i = 0, acc = g, want = 0;
    for (let k = 0; k < n - 1; k++) { want += sum * this.speed[k] / sp; while (i < L.length && acc + C[i] / 2 < want) acc += C[i++]; cut.push(i); }
    cut.push(L.length); return cut;
  }
  // 혼자 그렸을 때: 걸린 시간을 보고 나눠 그릴지 정함. 일꾼에겐 한 일만 넘김
  alone(ms) {
    if (!this.live) return;
    this.wait.clear();   // 먼저 맡긴 장면은 버림
    this.solo += (ms - this.solo) * 0.1; if (this.solo > ON && this.up === this.n) this.on = true;
    if (this.log.length) { const log = this.log; this.log = []; for (const w of this.ws) w.postMessage({ log }); }
  }
  got(m) {
    if (m.up) { this.up++; return; }
    if (m.bad) { if (this.live && this.wait.has(m.seq)) this.stop(m.bad); else if (this.live && m.bad) this.stop(m.bad); return; }
    const f = this.wait.get(m.seq); m.buf = m.U; m.U = new Uint32Array(m.U);
    if (!f) { this.lateImgs(m); this.bufs[m.k].push(m.buf); return; }
    f.parts.push(m); if (--f.left) return;
    this.wait.delete(m.seq); this.show(f);
  }
  lateImgs(m) { if (m.imgs.length && !this.gfx.lost) this.gfx.putImgs(m); }   // 버린 장면이라도 새 이미지는 챙김
  show(f) {
    const g = this.gfx, t0 = performance.now();
    if (!g.lost && f.W === g.canvas.width && f.H === g.canvas.height && f.gen === g.gen && f.seq > this.shown) {
      this.shown = f.seq; if (!g.drawParts(f.parts)) { this.stop('가림 그림이 너무 큼'); return; }
      const now = performance.now(); this.interval = Math.min(0.25, (now - this.last) / 1000); this.last = now; this.stats.frames++; this.onshow?.(this.interval);
    }
    let tot = 0, sp = 0;
    for (const p of f.parts) {
      if (p.k === undefined) { this.spare = p.U.buffer; continue; }
      const c = p.cost, a = f.cut[p.k], b = f.cut[p.k + 1]; let sum = 0;
      for (let i = a; i < b; i++) this.sizes.set(f.items[i], c[i - a + 1]); if (p.k === 0) this.gc = c[0]; if (p.k === this.n - 1) this.tc = c[c.length - 1];
      for (const x of c) sum += x; if (p.ms > 0.3) this.speed[p.k] += (Math.min(4, Math.max(0.25, (sum + 60 * (b - a)) / p.ms / 8000)) - this.speed[p.k]) * 0.05;
      tot += p.ms; sp = Math.max(sp, p.sim); this.bufs[p.k].push(p.buf);
    }
    this.stats.ms = tot; this.stats.sim = sp; this.stats.show = performance.now() - t0;
    this.solo += (tot - this.solo) * 0.05; if (this.solo < OFF) this.on = false;
  }
}
