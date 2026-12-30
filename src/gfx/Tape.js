// 캔버스 2D와 같은 명령을 받아 숫자로 적기만 하고, 한 장면치를 그림 일꾼(gfx/paint.worker.js)에게 넘김. 일꾼이 GL2D로 그림
//  유닛 그림 코드는 본체에서, 도형 계산·그래픽카드 일은 일꾼에서 동시에 돌아 한 장면에 걸리는 시간이 줄어듦
//  변환·색·굵기는 여기서 들고 있다가 쓰일 때만 적음. 경로는 적는 순간의 변환을 따름 (캔버스와 같음)
import { parse } from './GL2D.js';
import { GLPath, useGLPaths } from './paths.js';
import { MAT, BEGIN, CLOSE, MOVE, LINE, QUAD, CUBIC, ELLIPSE, RING, LOOP, USE, FILL, STROKE, CLIP, SAVE, RESTORE, RECT, IMAGE, DEF, LAYER } from './ops.js';

const AHEAD = 2;            // 아직 안 끝난 장면이 이만큼이면 새 장면을 보내지 않음
const SPARE = 1 << 14;      // 한 번에 적는 양보다 넉넉한 여유
const CAPS = { butt: 0, round: 1, square: 2 }, JOINS = { miter: 0, round: 1, bevel: 2 };

// 색 글자 → 숫자. whole = 진하기 1일 때 바로 쓰는 값
const INKS = new Map();
function shade(s) {
  let c = INKS.get(s); if (c !== undefined) return c;
  const [r, g, b, a] = parse(s); c = { r, g, b, a, whole: ((a * 255 + 0.5) << 24 | (b * a + 0.5) << 16 | (g * a + 0.5) << 8 | (r * a + 0.5)) >>> 0 };
  if (INKS.size > 6000) INKS.clear(); INKS.set(s, c); return c;
}

class State {
  constructor() { this.a = this.d = 1; this.b = this.c = this.e = this.f = 0; this.alpha = 1; this.fill = this.stroke = '#000'; this.lw = 1; this.cap = 'butt'; this.join = 'miter'; this.ml = 10; this.dash = null; this.sent = false; }
  copy(o) { this.a = o.a; this.b = o.b; this.c = o.c; this.d = o.d; this.e = o.e; this.f = o.f; this.alpha = o.alpha; this.fill = o.fill; this.stroke = o.stroke; this.lw = o.lw; this.cap = o.cap; this.join = o.join; this.ml = o.ml; this.dash = o.dash; }
}
const FRESH = new State(), SHEET = { id: 0, ver: 0 };

// 일꾼을 띄워 보고, 쓸 수 있으면 캔버스를 넘긴 Tape를, 아니면 null을 줌
export function openTape(canvas, { js = false, any = false } = {}) {
  return new Promise((yes) => {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !canvas.transferControlToOffscreen || !OffscreenCanvas.prototype.transferToImageBitmap) return yes(null);
    let w, t = 0; const no = () => { clearTimeout(t); w?.terminate(); yes(null); };
    try { w = new Worker(new URL('./paint.worker.js', import.meta.url), { type: 'module' }); } catch (e) { return no(); }
    t = setTimeout(no, 5000); w.onerror = (e) => { e.preventDefault?.(); no(); };
    w.onmessage = (e) => { if (!e.data.ok) return no(); clearTimeout(t); yes(new Tape(canvas, w, js, any)); };
  });
}

export class Tape {
  constructor(canvas, worker, js, any) {
    this.isGL = true; this.lost = true; this.seen = false; this.w = worker; this.W = canvas.width; this.H = canvas.height;   // lost: 일꾼이 준비될 때까지는 캔버스 2D로. seen: 일꾼이 그린 것이 화면에 나왔는지
    this.st = new State(); this.stack = []; this.sp = 0; this.moved = true;
    this.B = new Float64Array(1 << 17); this.n = 0; this.lim = this.B.length - SPARE; this.spare = []; this.cap = 0;   // cap: 이보다 작은 묶음은 다시 안 씀
    this.ids = new WeakMap(); this.sheet = { width: 0, height: 0 }; this.nid = 0; this.imgs = []; this.frame = 0;
    this.seq = this.back = 0; this.stats = { ms: 0, main: 0 };
    worker.onmessage = (e) => this.got(e.data); worker.onerror = (e) => { e.preventDefault?.(); console.warn('그림 일꾼 멈춤:', e.message); this.lost = true; };
    const c = canvas.transferControlToOffscreen(); worker.postMessage({ canvas: c, js, any }, [c]);
  }
  got(m) {
    if (m.up) this.lost = false;
    else if (m.lost !== undefined) { this.lost = m.lost; if (m.lost) { this.back = this.seq; this.seen = false; } if (m.why) console.warn('캔버스 2D로 그림:', m.why); }
    else { this.back = Math.max(this.back, m.seq); this.seen = !this.lost; if (m.buf.byteLength >= this.cap) this.spare.push(m.buf); this.stats.ms = m.ms; Object.assign(this.stats, m.stats); if (m.bad) console.error('그림 일꾼:', m.bad); this.ondone?.(m); }
  }
  get busy() { return !this.lost && this.seq - this.back >= AHEAD; }
  size(W, H) { this.W = W; this.H = H; }

  begin() {
    useGLPaths(true); this.t0 = performance.now(); this.frame++; const s = this.st; s.copy(FRESH); this.sp = 0; this.n = 0; this.moved = true;
    if (!this.B.length) { const b = this.spare.pop(); this.B = b ? new Float64Array(b) : new Float64Array(this.lim + SPARE); }
    this.lim = this.B.length - SPARE;
  }
  end() {
    useGLPaths(false); const buf = this.B.buffer, imgs = this.imgs; this.stats.main = performance.now() - this.t0;
    this.w.postMessage({ seq: ++this.seq, W: this.W, H: this.H, n: this.n, buf, imgs }, [buf, ...imgs.map((i) => i.bmp)]);
    this.imgs = []; this.B = new Float64Array(0);
  }
  grow(k = 0) { const b = new Float64Array(Math.max(this.B.length * 2, this.n + k + SPARE * 2)); b.set(this.B.subarray(0, this.n)); this.B = b; this.lim = b.length - SPARE; this.cap = b.byteLength; this.spare.length = 0; }

  // ---- 상태 ----
  save() { const o = this.stack[this.sp] || (this.stack[this.sp] = new State()); this.sp++; o.copy(this.st); o.sent = false; }
  restore() { if (!this.sp) return; const o = this.stack[--this.sp]; this.st.copy(o); this.moved = true; if (o.sent) this.B[this.n++] = RESTORE; }   // 일꾼에겐 clip을 한 save만 알림
  translate(x, y) { const s = this.st; s.e += s.a * x + s.c * y; s.f += s.b * x + s.d * y; this.moved = true; }
  scale(x, y) { const s = this.st; s.a *= x; s.b *= x; s.c *= y; s.d *= y; this.moved = true; }
  rotate(t) { const s = this.st, c = Math.cos(t), n = Math.sin(t), a = s.a, b = s.b; s.a = a * c + s.c * n; s.b = b * c + s.d * n; s.c = s.c * c - a * n; s.d = s.d * c - b * n; this.moved = true; }
  transform(a, b, c, d, e, f) { const s = this.st, A = s.a, B = s.b, C = s.c, D = s.d; s.a = A * a + C * b; s.b = B * a + D * b; s.c = A * c + C * d; s.d = B * c + D * d; s.e += A * e + C * f; s.f += B * e + D * f; this.moved = true; }
  setTransform(a, b, c, d, e, f) { const s = this.st; if (typeof a === 'object') ({ a, b, c, d, e, f } = a); s.a = a; s.b = b; s.c = c; s.d = d; s.e = e; s.f = f; this.moved = true; }
  getTransform() { const s = this.st; return { a: s.a, b: s.b, c: s.c, d: s.d, e: s.e, f: s.f }; }
  get globalAlpha() { return this.st.alpha; } set globalAlpha(v) { if (v >= 0 && v <= 1) this.st.alpha = v; }
  get fillStyle() { return this.st.fill; } set fillStyle(v) { this.st.fill = v; }
  get strokeStyle() { return this.st.stroke; } set strokeStyle(v) { this.st.stroke = v; }
  get lineWidth() { return this.st.lw; } set lineWidth(v) { if (v > 0 && v < 1e9) this.st.lw = v; }
  get lineCap() { return this.st.cap; } set lineCap(v) { this.st.cap = v; }
  get lineJoin() { return this.st.join; } set lineJoin(v) { this.st.join = v; }
  get miterLimit() { return this.st.ml; } set miterLimit(v) { if (v > 0) this.st.ml = v; }
  get globalCompositeOperation() { return 'source-over'; } set globalCompositeOperation(v) { /* 기본 합성만 */ }
  setLineDash(d) { this.st.dash = d.length ? (d.length % 2 ? d.concat(d) : d.slice()) : null; }
  mat() { this.moved = false; const B = this.B, s = this.st, n = this.n; B[n] = MAT; B[n + 1] = s.a; B[n + 2] = s.b; B[n + 3] = s.c; B[n + 4] = s.d; B[n + 5] = s.e; B[n + 6] = s.f; this.n = n + 7; }
  // 색 숫자와 진하기를 적음 (GL2D.color와 같은 계산)
  ink(str) {
    const c = str === this.cs ? this.cc : (this.cc = shade(this.cs = str)), al = this.st.alpha, n = this.n; if (al === 1) { this.B[n] = c.whole; this.B[n + 1] = c.a; this.n = n + 2; return; }
    const a = c.a * al; this.B[n] = ((a * 255 + 0.5) << 24 | (c.b * a + 0.5) << 16 | (c.g * a + 0.5) << 8 | (c.r * a + 0.5)) >>> 0; this.B[n + 1] = a; this.n = n + 2;
  }

  // ---- 경로 ----
  beginPath() { if (this.n > this.lim) this.grow(); this.B[this.n++] = BEGIN; }
  closePath() { this.B[this.n++] = CLOSE; }
  moveTo(x, y) { if (this.moved) this.mat(); if (this.n > this.lim) this.grow(); const B = this.B, n = this.n; B[n] = MOVE; B[n + 1] = x; B[n + 2] = y; this.n = n + 3; }
  lineTo(x, y) { if (this.moved) this.mat(); if (this.n > this.lim) this.grow(); const B = this.B, n = this.n; B[n] = LINE; B[n + 1] = x; B[n + 2] = y; this.n = n + 3; }
  quadraticCurveTo(a, b, c, d) { if (this.moved) this.mat(); if (this.n > this.lim) this.grow(); const B = this.B, n = this.n; B[n] = QUAD; B[n + 1] = a; B[n + 2] = b; B[n + 3] = c; B[n + 4] = d; this.n = n + 5; }
  bezierCurveTo(a, b, c, d, e, f) { if (this.moved) this.mat(); if (this.n > this.lim) this.grow(); const B = this.B, n = this.n; B[n] = CUBIC; B[n + 1] = a; B[n + 2] = b; B[n + 3] = c; B[n + 4] = d; B[n + 5] = e; B[n + 6] = f; this.n = n + 7; }
  arc(x, y, r, a, b, ccw) { this.ellipse(x, y, r, r, 0, a, b, ccw); }
  ellipse(x, y, rx, ry, rot, a, b, ccw = false) { if (this.moved) this.mat(); if (this.n > this.lim) this.grow(); const B = this.B, n = this.n; B[n] = ELLIPSE; B[n + 1] = x; B[n + 2] = y; B[n + 3] = rx; B[n + 4] = ry; B[n + 5] = rot; B[n + 6] = a; B[n + 7] = b; B[n + 8] = ccw ? 1 : 0; this.n = n + 9; }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  roundRect(x, y, w, h, r = 0) {
    if (Array.isArray(r)) r = r[0]; if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } r = Math.min(r, w / 2, h / 2);
    const q = Math.PI / 2;
    this.moveTo(x + r, y); this.lineTo(x + w - r, y); this.arc(x + w - r, y + r, r, -q, 0); this.lineTo(x + w, y + h - r); this.arc(x + w - r, y + h - r, r, 0, q);
    this.lineTo(x + r, y + h); this.arc(x + r, y + h - r, r, q, 2 * q); this.lineTo(x, y + r); this.arc(x + r, y + r, r, 2 * q, 3 * q); this.closePath();
  }
  ring(q) { this.pts(RING, q); }
  loop(q) { this.pts(LOOP, q); }
  pts(op, q) {
    if (this.moved) this.mat(); const m = q.length; let n = this.n; if (n + m * 2 > this.lim) this.grow(m * 2);
    const B = this.B; B[n++] = op; B[n++] = m; for (let i = 0; i < m; i++) { const p = q[i]; B[n++] = p[0]; B[n++] = p[1]; } this.n = n;
  }
  use(p) {   // 미리 만든 경로는 한 장면에 처음 한 번만 내용을 적고 다음부터는 적힌 자리로
    const o = p.ops, m = o.length;
    if (p.frame !== this.frame || p.sent !== m) {
      p.frame = this.frame; p.sent = m; if (this.n + m > this.lim) this.grow(m);
      const B = this.B; let n = this.n; B[n++] = DEF; p.at = n; B[n++] = m; for (let i = 0; i < m; i++) B[n++] = o[i]; this.n = n;
    }
    if (this.moved) this.mat(); this.B[this.n++] = USE; this.B[this.n++] = p.at;
  }

  // ---- 그리기 ----
  fill(p) { if (p instanceof GLPath) this.use(p); if (this.n > this.lim) this.grow(); this.B[this.n++] = FILL; this.ink(this.st.fill); }
  stroke(p) {
    if (p instanceof GLPath) this.use(p); if (this.moved) this.mat(); if (this.n > this.lim) this.grow();
    this.B[this.n++] = STROKE; const s = this.st, d = s.dash; this.ink(s.stroke); const B = this.B; let n = this.n;
    B[n] = s.lw; B[n + 1] = CAPS[s.cap]; B[n + 2] = JOINS[s.join]; B[n + 3] = s.ml; B[n + 4] = d ? d.length : 0; n += 5; if (d) for (let i = 0; i < d.length; i++) B[n++] = d[i]; this.n = n;
  }
  clip(p) {
    if (this.n > this.lim) this.grow(); for (let i = 0; i < this.sp; i++) if (!this.stack[i].sent) { this.stack[i].sent = true; this.B[this.n++] = SAVE; }
    if (p instanceof GLPath) this.use(p); if (this.moved) this.mat(); this.B[this.n++] = CLIP;
  }
  fillRect(x, y, w, h) { if (this.moved) this.mat(); if (this.n > this.lim) this.grow(); this.B[this.n++] = RECT; this.ink(this.st.fill); const B = this.B, n = this.n; B[n] = x; B[n + 1] = y; B[n + 2] = w; B[n + 3] = h; this.n = n + 4; }
  strokeRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.stroke(); }
  // 곁그림 (GL2D.layer)
  layer(mode, x = 0, y = 0, w = 0, h = 0) {
    if (this.n > this.lim) this.grow(); if (mode === 1) { const S = this.sheet; S.width = Math.max(S.width, w); S.height = Math.max(S.height, h); }
    const B = this.B, n = this.n; B[n] = LAYER; B[n + 1] = mode; B[n + 2] = x; B[n + 3] = y; B[n + 4] = w; B[n + 5] = h; this.n = n + 6;
  }
  drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
    if (sw === undefined) { dx = sx; dy = sy; dw = img.width; dh = img.height; sx = sy = 0; sw = dw; sh = dh; } else if (dx === undefined) { dx = sx; dy = sy; dw = sw; dh = sh; sx = sy = 0; sw = img.width; sh = img.height; }
    if (this.st.alpha <= 0.002 || !img.width || !img.height) return;
    let q = img === this.sheet ? SHEET : this.ids.get(img); if (!q) this.ids.set(img, q = { id: ++this.nid, ver: -1 });
    const ver = img.ver || 0; if (q.ver !== ver) { q.ver = ver; this.imgs = this.imgs.filter((i) => i.id !== q.id || (i.bmp.close(), false)); this.imgs.push({ id: q.id, ver, crisp: !!img.crisp, width: img.width, height: img.height, bmp: snap(img) }); }
    if (this.moved) this.mat(); if (this.n > this.lim) this.grow(); const B = this.B, n = this.n;
    B[n] = IMAGE; B[n + 1] = q.id; B[n + 2] = this.st.alpha; B[n + 3] = sx; B[n + 4] = sy; B[n + 5] = sw; B[n + 6] = sh; B[n + 7] = dx; B[n + 8] = dy; B[n + 9] = dw; B[n + 10] = dh; this.n = n + 11;
  }
}
// 캔버스 내용을 일꾼에게 넘길 수 있는 그림으로 복사 (되읽지 않아 빠름)
function snap(img) { const c = new OffscreenCanvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); return c.transferToImageBitmap(); }
