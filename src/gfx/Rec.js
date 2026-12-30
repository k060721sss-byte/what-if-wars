// 그리지 않고 기록만 하는 GL2D. 여럿이 나눠 그릴 때(gfx/Farm.js) 일꾼과 본체가 하나씩 씀. 모은 것은 GL2D.drawParts가 한 장면으로 합쳐 그림
import { GL2D, REC, ROW, RUN, FW, FH } from './GL2D.js';
import { useGLPaths } from './paths.js';

export class Rec extends GL2D {
  // host: 본체의 GL2D (이미지를 거기에 바로 올림). 없으면 일꾼: 이미지는 따로 모아 넘김
  constructor(host = null) {
    super(null);
    this.host = host; this.canvas = { width: 0, height: 0 }; this.atlas = host ? host.atlas : this;
    this.slots = new WeakMap(); this.ax = this.ay = this.ah = 0; this.imgs = [];
    this.segs = []; this.pages = []; this.tabs = []; this.pv = 0;
  }
  take(W, H, buf) {
    this.canvas.width = W; this.canvas.height = H; this.out = buf ? new Uint32Array(buf) : null; if (this.out) this.U = this.out; if (this.host) this.atlas = this.host.atlas;
    this.segs.length = this.pages.length = this.tabs.length = 0; this.pv = 0; this.dirty = false; this.fresh();
  }
  // 여기부터는 순서 at의 조각
  mark(at) { this.cut(); this.segs.push(at, this.rn); this.dirty = true; }
  push(kind, start, count, ref) { super.push(kind, start, count, ref); this.runs[this.rn - 1].tab = this.tabs.length; }
  // 가림 그림: 자리는 아래로 계속 늘리고(합칠 때 크기를 맞춤), 번호를 다 쓰면 번호표만 새로 시작
  full(w, h) {
    if (this.ay2 + this.ah2 + h > 4096) throw new Error('가림 그림 자리 없음');
    if (this.mn > 254) { this.cut(); this.page(); }
    return false;
  }
  page() { this.pages.push(this.pv, this.vn - this.pv, 0); this.tabs.push(this.tab.slice(0, (this.mn + 1) * REC)); this.pv = this.vn; this.mn = 0; }
  flush() { throw new Error('기록 중에는 못 끊음'); }
  give() {
    this.cut(); this.page(); useGLPaths(false);
    const n = this.n, v = this.vn, P = this.pages, T = this.tabs; let m = v; for (const t of T) m += t.length / REC;
    this.room(m); this.U.set(this.V.subarray(0, v * REC), n * REC); let k = n + v;
    for (let i = 0; i < T.length; i++) { P[i * 3] += n; P[i * 3 + 2] = k; this.U.set(T[i], k * REC); k += T[i].length / REC; }
    const full = Math.ceil((k + 2) / ROW) * ROW * REC; if (this.U.length < full || (this.K && this.U.buffer === this.K.mem.buffer)) { const u = this.out && this.out.length >= full ? this.out : new Uint32Array(full + (full >> 2)); u.set(this.U.subarray(0, k * REC)); this.U = u; }   // 웹어셈블리 메모리는 넘길 수 없어 복사
    this.U.fill(0, k * REC, (k + 2) * REC);
    const R = new Int32Array(this.rn * RUN), tex = this.host ? [] : null;
    for (let i = 0; i < this.rn; i++) { const r = this.runs[i], j = i * RUN; R[j] = r.kind; R[j + 1] = r.start; R[j + 2] = r.count; R[j + 3] = r.ref; R[j + 4] = r.tab; if (tex) { let t = tex.indexOf(r.tex); if (t < 0) t = tex.push(r.tex) - 1; R[j + 5] = t; } }
    const out = { n: k, segs: Int32Array.from(this.segs), runs: R, pages: Int32Array.from(P), maskH: v ? this.ay2 + this.ah2 : 0, imgs: this.imgs, tex, U: this.U };
    this.imgs = []; return out;
  }
  slot(img) {
    if (this.host) return this.host.slot(img);
    let q = this.slots.get(img); if (q) return q;
    const W = img.width, H = img.height; if (img.ver || img.crisp) throw new Error('일꾼이 못 그리는 이미지');
    if (this.ax + W + 2 > FW) { this.ax = 0; this.ay += this.ah; this.ah = 0; }
    if (this.ay + H + 2 > FH) throw new Error('이미지 자리 없음');
    q = { t: this, x: this.ax + 1, y: this.ay + 1, w: FW, h: FH }; this.ax += W + 2; this.ah = Math.max(this.ah, H + 2);
    this.imgs.push({ x: q.x, y: q.y, w: W, h: H, d: img.getContext('2d').getImageData(0, 0, W, H).data.buffer }); this.slots.set(img, q);
    return q;
  }
}
