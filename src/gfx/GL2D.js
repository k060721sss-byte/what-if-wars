// 캔버스 2D와 같은 명령(beginPath·fill·stroke·clip·drawImage…)을 받아 WebGL로 한꺼번에 그리는 그리기 도구.
//  캔버스 2D는 도형 하나마다 그래픽카드에 따로 일을 시켜서 유닛이 많으면 느림 → 여기선 도형을 모두 삼각형으로 바꿔 모았다가 몇 번 만에 그림
//  - 가장자리는 1픽셀 폭으로 옅어지게 만들어(fringe) 캔버스 2D와 같은 매끈함을 냄. 여기에 MSAA가 clip 경계를 맡음
//  - clip은 스텐실 버퍼의 번호로 구분
//  - 글자(fillText)와 그라데이션은 지원 안 함 (글자는 위에 겹친 2D 캔버스에 그림: main.js)
import earcut from 'earcut';
import { GLPath, useGLPaths } from './paths.js';

const TAU = Math.PI * 2, TOL = 0.12;         // TOL: 곡선을 직선으로 나눌 때 허용 오차 (픽셀)
const ATLAS = 2048, BIG = 600;               // 작은 이미지는 한 장(ATLAS)에 모아 둠. BIG보다 크면 따로
const CLIP_MAX = 31;                         // 스텐실 8비트 = clip 번호(위 5비트) + 겹침 세기(아래 3비트)

// centroid: 삼각형 가장자리에 걸친 픽셀이 바깥쪽 색을 넘겨짚어 밝은 점으로 튀는 것을 막음
const VS = `#version 300 es
in vec2 p; in vec2 t; in vec4 c; uniform vec2 s; centroid out vec2 v; centroid out vec4 k;
void main(){ v = t; k = c; gl_Position = vec4(p.x * s.x - 1.0, 1.0 - p.y * s.y, 0.0, 1.0); }`;
const FS = `#version 300 es
precision mediump float; uniform sampler2D i; centroid in vec2 v; centroid in vec4 k; out vec4 o;
void main(){ o = texture(i, v) * k; }`;

// ---- 색 ----
const COLORS = new Map();
let probe = null;
function parse(s) {
  let c = COLORS.get(s);
  if (c) return c;
  let m = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (m) {
    let h = m[1]; if (h.length < 6) h = h.replace(/./g, '$&$&');
    c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); c.push(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1);
  } else if ((m = /^rgba?\(([^)]+)\)$/i.exec(s)) && !m[1].includes('%')) { c = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); if (c.length < 4) c.push(1); }
  else {   // 이름으로 된 색 등: 브라우저가 풀어 줌
    probe ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#000'; probe.fillStyle = s; probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data; c = [d[0], d[1], d[2], d[3] / 255];
  }
  if (COLORS.size > 6000) COLORS.clear();
  COLORS.set(s, c);
  return c;
}

class State {
  constructor() { this.a = this.d = 1; this.b = this.c = this.e = this.f = 0; this.alpha = 1; this.fill = this.stroke = '#000'; this.lw = 1; this.cap = 'butt'; this.join = 'miter'; this.ml = 10; this.dash = null; this.clip = 0; this.clipG = null; }
  copy(o) { this.a = o.a; this.b = o.b; this.c = o.c; this.d = o.d; this.e = o.e; this.f = o.f; this.alpha = o.alpha; this.fill = o.fill; this.stroke = o.stroke; this.lw = o.lw; this.cap = o.cap; this.join = o.join; this.ml = o.ml; this.dash = o.dash; this.clip = o.clip; this.clipG = o.clipG; }
}

const FRESH = new State();

export class GL2D {
  // 못 쓰는 기기면 예외를 던짐 → 부르는 쪽에서 캔버스 2D로
  constructor(canvas, anyGPU = false) {   // anyGPU: 그래픽카드 없이 CPU로 흉내 내는 WebGL도 허용 (비교 도구용)
    this.canvas = canvas; this.isGL = true;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: true, stencil: true, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !anyGPU });
    if (!gl) throw new Error('webgl2 없음');
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; });
    this.st = new State(); this.stack = []; this.sp = 0;
    this.px = new Float64Array(4096); this.py = new Float64Array(4096); this.pn = 0;   // 지금 경로의 점 (화면 픽셀)
    this.ss = []; this.sc = []; this.sn = 0; this.open = false; this.mx = this.my = 0;   // 조각 시작 위치·닫힘
    this.owner = null;
    this.grow(1 << 16, 1 << 17);
    this.vn = this.in = 0; this.runs = []; this.rn = 0; this.run0 = 0;
    this.topo = new Map();
    this.stats = { draws: 0, verts: 0, exact: 0, ear: 0 };
    this.init();
  }
  init() {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = this.pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    ['p', 't', 'c'].forEach((n, i) => gl.bindAttribLocation(pr, i, n)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('셰이더 실패: ' + gl.getProgramInfoLog(pr));
    gl.useProgram(pr); this.us = gl.getUniformLocation(pr, 's');
    this.vb = gl.createBuffer(); this.ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 16, 8); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DITHER); gl.disable(gl.CULL_FACE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.big = new WeakMap();
    this.atlas = this.tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ATLAS, ATLAS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.resetAtlas();
  }
  tex(f) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  resetAtlas() {   // 왼쪽 위 4×4는 흰색: 색만 칠하는 도형도 같은 텍스처로 그려서 끊기지 않게
    const gl = this.gl; this.slots = new WeakMap(); this.ax = 8; this.ay = 0; this.ah = 8;
    gl.bindTexture(gl.TEXTURE_2D, this.atlas); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(64).fill(255));
    this.white = ((2 / ATLAS * 65535 + 0.5) | 0) * 65537;
  }
  grow(v, i) {
    const b = new ArrayBuffer(v * 16), f = new Float32Array(b), u = new Uint32Array(b), x = new Uint32Array(i);
    if (this.vf) { u.set(this.vu.subarray(0, this.vn * 4)); x.set(this.ix.subarray(0, this.in)); }
    this.vf = f; this.vu = u; this.ix = x; this.vcap = v; this.icap = i;
  }
  need(v, i) { if (this.vn + v > this.vcap || this.in + i > this.icap) this.grow(Math.max(this.vcap * (this.vn + v > this.vcap ? 2 : 1), this.vn + v), Math.max(this.icap * (this.in + i > this.icap ? 2 : 1), this.in + i)); }

  // ---- 한 장면 시작·끝 ----
  begin() {
    useGLPaths(true);
    const s = this.st; this.sp = 0; s.copy(FRESH);
    this.vn = this.in = this.rn = this.run0 = 0; this.nextClip = 1; this.curTex = this.atlas; this.owner = null; this.beginPath();
    const st = this.stats; st.draws = st.verts = st.exact = st.ear = 0;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.uniform2f(this.us, 2 / this.canvas.width, 2 / this.canvas.height);
    gl.disable(gl.STENCIL_TEST); gl.stencilMask(255); gl.clearStencil(0); gl.clearColor(0.957, 0.941, 0.902, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  }
  end() { this.flush(); useGLPaths(false); }
  // 지금까지 모은 도형을 한 묶음으로 끊음. kind 0 = 색칠, 1 = clip 새김, 2 = 표시해 둔 곳의 clip 번호 바꾸기, 3 = 표시 지우기, 4 = 도는 횟수 세기(nonzero), 5 = 표시하기, 6 = 표시된 곳 칠하기, 7 = 스텐실 비우기
  cut() { if (this.in > this.run0) { this.push(0, this.run0, this.in - this.run0, this.st.clip); this.run0 = this.in; } }
  push(kind, start, count, ref) {
    const r = this.runs[this.rn] || (this.runs[this.rn] = { kind: 0, start: 0, count: 0, ref: 0, tex: null }); this.rn++;
    r.kind = kind; r.start = start; r.count = count; r.ref = ref; r.tex = this.curTex;
  }
  flush() {
    this.cut();
    const gl = this.gl;
    if (this.rn && !this.lost) {
      gl.bufferData(gl.ARRAY_BUFFER, this.vu.subarray(0, this.vn * 4), gl.STREAM_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.ix.subarray(0, this.in), gl.STREAM_DRAW);
      let tex = null, test = false, mode = -1, ref = -1, mask = true;
      for (let i = 0; i < this.rn; i++) {
        const r = this.runs[i], k = r.kind;
        if (r.tex !== tex) gl.bindTexture(gl.TEXTURE_2D, tex = r.tex);
        if (k === 7) { gl.stencilMask(255); gl.clear(gl.STENCIL_BUFFER_BIT); mode = -1; continue; }
        const want = k !== 0 || r.ref !== 0;
        if (want !== test) { test = want; if (want) gl.enable(gl.STENCIL_TEST); else gl.disable(gl.STENCIL_TEST); mode = -1; }
        const paint = k === 0 || k === 6;
        if (paint !== mask) { mask = paint; gl.colorMask(paint, paint, paint, paint); }
        if (want && (mode !== k || ref !== r.ref)) {
          mode = k; ref = r.ref;
          const c = r.ref << 3, cm = c ? 248 : 0;
          gl.stencilMask(k === 0 ? 0 : k < 3 ? 248 : 7);
          if (k === 0) { gl.stencilFunc(gl.EQUAL, c, 248); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); }
          else if (k === 1) { gl.stencilFunc(gl.ALWAYS, c, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
          else if (k === 2) { gl.stencilFunc(gl.EQUAL, c | 1, 7); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
          else if (k === 3) { gl.stencilFunc(gl.ALWAYS, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO); }
          else if (k === 4) { gl.stencilFunc(gl.EQUAL, c, cm); gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP); }
          else if (k === 5) { gl.stencilFunc(gl.EQUAL, c | 1, cm); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
          else { gl.stencilFunc(gl.NOTEQUAL, 0, 7); gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO); }
        }
        gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_INT, r.start * 4); this.stats.draws++;
      }
      if (!mask) gl.colorMask(true, true, true, true);
      gl.disable(gl.STENCIL_TEST);
    }
    this.stats.verts += this.vn;
    this.vn = this.in = this.rn = this.run0 = 0;
  }

  // ---- 상태 ----
  save() { const o = this.stack[this.sp] || (this.stack[this.sp] = new State()); this.sp++; o.copy(this.st); }
  restore() {
    if (!this.sp) return;
    const s = this.st, o = this.stack[--this.sp];
    if (s.clip !== o.clip) {
      this.cut();
      while (s.clip !== o.clip && s.clipG) {   // 겹친 clip이면 안쪽 번호를 바깥 번호로 되돌림
        const g = s.clipG; if (g.parent) this.reclip(g.X, g.Y, g.pts, s.clip, g.parent);
        s.clip = g.parent; s.clipG = g.up;
      }
    }
    s.copy(o);
  }
  translate(x, y) { const s = this.st; s.e += s.a * x + s.c * y; s.f += s.b * x + s.d * y; }
  scale(x, y) { const s = this.st; s.a *= x; s.b *= x; s.c *= y; s.d *= y; }
  rotate(t) { const s = this.st, c = Math.cos(t), n = Math.sin(t), a = s.a, b = s.b; s.a = a * c + s.c * n; s.b = b * c + s.d * n; s.c = s.c * c - a * n; s.d = s.d * c - b * n; }
  transform(a, b, c, d, e, f) { const s = this.st, A = s.a, B = s.b, C = s.c, D = s.d; s.a = A * a + C * b; s.b = B * a + D * b; s.c = A * c + C * d; s.d = B * c + D * d; s.e += A * e + C * f; s.f += B * e + D * f; }
  setTransform(a, b, c, d, e, f) { const s = this.st; if (typeof a === 'object') ({ a, b, c, d, e, f } = a); s.a = a; s.b = b; s.c = c; s.d = d; s.e = e; s.f = f; }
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
  color(str) { const c = parse(str), a = c[3] * this.st.alpha; this.ca = a; return ((a * 255 + 0.5) << 24 | (c[2] * a + 0.5) << 16 | (c[1] * a + 0.5) << 8 | (c[0] * a + 0.5)) >>> 0; }

  // ---- 경로 ----
  beginPath() { this.pn = this.sn = 0; this.open = false; this.owner = null; }
  pt(x, y) {   // 화면 좌표 점. 바로 앞 점과 거의 같으면 버림
    const n = this.pn, i = this.ss[this.sn - 1];
    if (n > i) { const dx = x - this.px[n - 1], dy = y - this.py[n - 1]; if (dx * dx + dy * dy < 1e-4) return; }
    if (n === this.px.length) { const g = (o) => { const q = new Float64Array(n * 2); q.set(o); return q; }; this.px = g(this.px); this.py = g(this.py); }
    this.px[n] = x; this.py[n] = y; this.pn = n + 1;
  }
  start(x, y) {
    if (this.open && this.pn === this.ss[this.sn - 1] + 1 && !this.sc[this.sn - 1]) this.pn--, this.sn--;   // moveTo만 하고 만 조각은 버림
    this.ss[this.sn] = this.pn; this.sc[this.sn] = 0; this.sn++; this.open = true; this.pt(x, y); this.mx = x; this.my = y;
  }
  moveTo(x, y) { const s = this.st; this.start(s.a * x + s.c * y + s.e, s.b * x + s.d * y + s.f); }
  lineTo(x, y) { const s = this.st, X = s.a * x + s.c * y + s.e, Y = s.b * x + s.d * y + s.f; if (this.open) this.cont(X, Y); else this.start(X, Y); }
  cont(X, Y) { if (this.sc[this.sn - 1] === 1) this.start(this.mx, this.my); const n = this.pn; this.pt(X, Y); if (n === this.pn && n === this.ss[this.sn - 1] + 1) this.sc[this.sn - 1] = 2; }   // 2 = 길이 0인 선 (둥근 끝이면 점으로 보임)
  closePath() { if (this.open && this.pn - this.ss[this.sn - 1] > 1) this.sc[this.sn - 1] = 1; }
  last() { if (this.sc[this.sn - 1] === 1) this.start(this.mx, this.my); }
  quadraticCurveTo(x1, y1, x2, y2) {
    const s = this.st, ax = s.a * x1 + s.c * y1 + s.e, ay = s.b * x1 + s.d * y1 + s.f, bx = s.a * x2 + s.c * y2 + s.e, by = s.b * x2 + s.d * y2 + s.f;
    if (!this.open) this.start(ax, ay); this.last();
    const x0 = this.px[this.pn - 1], y0 = this.py[this.pn - 1], n = Math.min(60, Math.ceil(Math.sqrt(Math.hypot(x0 - 2 * ax + bx, y0 - 2 * ay + by) / (4 * TOL))) || 1);
    for (let i = 1; i < n; i++) { const t = i / n, u = 1 - t, p = u * u, q = 2 * u * t, r = t * t; this.pt(p * x0 + q * ax + r * bx, p * y0 + q * ay + r * by); }
    this.pt(bx, by);
  }
  bezierCurveTo(x1, y1, x2, y2, x3, y3) {
    const s = this.st, ax = s.a * x1 + s.c * y1 + s.e, ay = s.b * x1 + s.d * y1 + s.f, bx = s.a * x2 + s.c * y2 + s.e, by = s.b * x2 + s.d * y2 + s.f, cx = s.a * x3 + s.c * y3 + s.e, cy = s.b * x3 + s.d * y3 + s.f;
    if (!this.open) this.start(ax, ay); this.last();
    const x0 = this.px[this.pn - 1], y0 = this.py[this.pn - 1], m = Math.max(Math.hypot(x0 - 2 * ax + bx, y0 - 2 * ay + by), Math.hypot(ax - 2 * bx + cx, ay - 2 * by + cy)), n = Math.min(80, Math.ceil(Math.sqrt(0.75 * m / TOL)) || 1);
    for (let i = 1; i < n; i++) { const t = i / n, u = 1 - t, p = u * u * u, q = 3 * u * u * t, r = 3 * u * t * t, w = t * t * t; this.pt(p * x0 + q * ax + r * bx + w * cx, p * y0 + q * ay + r * by + w * cy); }
    this.pt(cx, cy);
  }
  arc(x, y, r, a, b, ccw) { this.ellipse(x, y, r, r, 0, a, b, ccw); }
  ellipse(x, y, rx, ry, rot, a, b, ccw = false) {
    let d = b - a;
    if (!ccw) { if (d >= TAU) d = TAU; else { d %= TAU; if (d < 0) d += TAU; } } else if (d <= -TAU) d = -TAU; else { d %= TAU; if (d > 0) d -= TAU; }
    const s = this.st, cr = Math.cos(rot), sr = Math.sin(rot), ux = (s.a * cr + s.c * sr) * rx, uy = (s.b * cr + s.d * sr) * rx, vx = (s.c * cr - s.a * sr) * ry, vy = (s.d * cr - s.b * sr) * ry, ox = s.a * x + s.c * y + s.e, oy = s.b * x + s.d * y + s.f;
    const R = Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy)), full = Math.abs(d) >= TAU - 1e-9;
    const n = Math.max(2, Math.ceil(Math.abs(d) / (R > TOL ? 2 * Math.acos(1 - TOL / R) : 1.6)));
    const dc = Math.cos(d / n), ds = Math.sin(d / n); let c = Math.cos(a), e = Math.sin(a);   // 각도마다 sin·cos를 새로 구하지 않고 조금씩 돌림
    for (let i = 0; i <= n; i++) {
      const X = ox + ux * c + vx * e, Y = oy + uy * c + vy * e, c1 = c * dc - e * ds; e = e * dc + c * ds; c = c1;
      if (i) this.pt(X, Y); else if (this.open) this.cont(X, Y); else this.start(X, Y);
    }
    if (full && this.pn - this.ss[this.sn - 1] === n + 1) { this.pn--; this.sc[this.sn - 1] = 1; const i = this.ss[this.sn - 1]; this.mx = this.px[i]; this.my = this.py[i]; }   // 온전한 원은 닫힌 고리로 (이음매 없이)
  }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  roundRect(x, y, w, h, r = 0) {
    if (Array.isArray(r)) r = r[0]; if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } r = Math.min(r, w / 2, h / 2);
    const q = Math.PI / 2;
    this.moveTo(x + r, y); this.lineTo(x + w - r, y); this.arc(x + w - r, y + r, r, -q, 0); this.lineTo(x + w, y + h - r); this.arc(x + w - r, y + h - r, r, 0, q);
    this.lineTo(x + r, y + h); this.arc(x + r, y + h - r, r, q, 2 * q); this.lineTo(x, y + r); this.arc(x + r, y + r, r, 2 * q, 3 * q); this.closePath();
  }
  use(p) {   // 미리 만든 경로(GLPath)를 지금 변환으로 펼침
    const s = this.st, k = this.ok;
    if (this.owner === p && k[0] === s.a && k[1] === s.b && k[2] === s.c && k[3] === s.d && k[4] === s.e && k[5] === s.f) return;
    this.beginPath(); const o = p.ops;
    for (let i = 0; i < o.length;) switch (o[i]) {
      case 0: this.moveTo(o[i + 1], o[i + 2]); i += 3; break;
      case 1: this.lineTo(o[i + 1], o[i + 2]); i += 3; break;
      case 2: this.arc(o[i + 1], o[i + 2], o[i + 3], o[i + 4], o[i + 5]); i += 6; break;
      case 3: this.closePath(); i++; break;
      default: this.open = false; i++;   // addPath: 앞 조각과 잇지 않고 새로
    }
    this.owner = p; this.ok = [s.a, s.b, s.c, s.d, s.e, s.f];
  }

  // ---- 칠하기 ----
  fill(p) {
    if (p instanceof GLPath) this.use(p);
    const col = this.color(this.st.fill); if (this.ca <= 0.002) return;
    if (this.sn > 1 && this.tangled()) { this.exact(col, this.mixed ? 4 : 5); return; }
    const sh = this.sn > 1 && this.pn <= 160 && this.shared();
    for (let i = 0; i < this.sn; i++) { const a = this.ss[i], n = this.len(i); if (n > 2) { if (sh) this.facet(a, n, col); else this.poly(this.px, this.py, a, n, col); } }
  }
  // 조각끼리 맞닿은 변 찾기 (골렘의 돌 면처럼 이어 붙인 다각형). 그런 변은 옅게 하지 않아야 이음매에 실금이 안 보임
  shared() {
    const X = this.px, Y = this.py, F = this.sf || (this.sf = new Uint8Array(160)), A = this.ea || (this.ea = new Int32Array(320)); let k = 0, any = false;
    for (let i = 0; i < this.sn; i++) { const a = this.ss[i], n = this.len(i); if (n > 2) for (let j = 0; j < n; j++) { F[a + j] = 0; A[k++] = a + j; A[k++] = j + 1 < n ? a + j + 1 : a; } }
    for (let i = 0; i < k; i += 2) {
      const p = A[i], q = A[i + 1], x = X[p], y = Y[p]; if (F[p]) continue;
      for (let j = i + 2; j < k; j += 2) {
        const r = A[j + 1], dx = X[r] - x; if (dx > 1e-3 || dx < -1e-3) continue; const dy = Y[r] - y; if (dy > 1e-3 || dy < -1e-3) continue;
        const s = A[j]; if (Math.abs(X[s] - X[q]) < 1e-3 && Math.abs(Y[s] - Y[q]) < 1e-3) { F[p] = F[s] = 1; any = true; break; }
      }
    }
    return any;
  }
  // 맞닿은 변(sf)은 그대로 두고 나머지 변만 옅게 하는 볼록 다각형
  facet(a, n, col) {
    const X = this.px, Y = this.py, F = this.sf; if (!this.convex(X, Y, a, n)) return this.poly(X, Y, a, n, col);
    if (!this.ar) return;
    this.need(n * 2, n * 9); const g = this.ar > 0 ? 1 : -1, I = this.ix, v = this.vn; let k = this.in;
    for (let i = 0; i < n; i++) {
      const o = a + (i + n - 1) % n, p = a + i, q = a + (i + 1) % n, x = X[p], y = Y[p], ax = x - X[o], ay = y - Y[o], bx = X[q] - x, by = Y[q] - y, l = Math.hypot(ax, ay) || 1, m = Math.hypot(bx, by) || 1;
      const ux = ay / l * g, uy = -ax / l * g, wx = by / m * g, wy = -bx / m * g, s = F[o] ? 0 : 0.5, t = F[p] ? 0 : 0.5, d = ux * wx + uy * wy, e = Math.max(0.15, 1 - d * d), c0 = (s - t * d) / e, c1 = (t - s * d) / e, mx = c0 * ux + c1 * wx, my = c0 * uy + c1 * wy;
      this.v(x - mx, y - my, col); this.v(x + mx, y + my, 0);
      if (!F[p]) { const P = v + i * 2, Q = i + 1 < n ? P + 2 : v; I[k++] = P; I[k++] = P + 1; I[k++] = Q + 1; I[k++] = P; I[k++] = Q + 1; I[k++] = Q; }
      if (i > 1) { I[k++] = v; I[k++] = v + i * 2 - 2; I[k++] = v + i * 2; }
    }
    this.in = k;
  }
  len(i) {   // 조각의 점 수 (끝점이 시작점과 같으면 뺌)
    const a = this.ss[i], b = i + 1 < this.sn ? this.ss[i + 1] : this.pn; let n = b - a;
    while (n > 2 && Math.abs(this.px[a] - this.px[a + n - 1]) + Math.abs(this.py[a] - this.py[a + n - 1]) < 0.02) n--;
    return n;
  }
  // 조각끼리 겹쳐서 따로 칠하면 안 되는 경우: 도는 방향이 다르거나(구멍) 반투명한데 겹침
  tangled() {
    const B = this.bb || (this.bb = []), X = this.px, Y = this.py; let k = 0, mixed = false, over = false; this.mixed = false;
    for (let i = 0; i < this.sn; i++) {
      const a = this.ss[i], n = this.len(i); if (n < 3) continue;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, s = 0;
      for (let j = 0, q = n - 1; j < n; q = j++) { const x = X[a + j], y = Y[a + j]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; s += X[a + q] * y - x * Y[a + q]; }
      if (Math.abs(s) < 0.2) continue;
      const g = s > 0 ? 1 : -1;
      for (let j = 0; j < k; j += 5) if (B[j] < x1 && B[j + 2] > x0 && B[j + 1] < y1 && B[j + 3] > y0) { over = true; if (B[j + 4] !== g) mixed = true; }
      B[k++] = x0; B[k++] = y0; B[k++] = x1; B[k++] = y1; B[k++] = g;
    }
    this.mixed = mixed;
    return mixed || (over && this.ca < 0.999);
  }
  // 스텐실에 먼저 새기고 새긴 곳을 한 번만 칠함 (kind 4 = 도는 방향까지 셈, 5 = 합집합)
  exact(col, kind) {
    this.stats.exact++; this.cut();
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const X = this.px, Y = this.py;
    for (let i = 0; i < this.pn; i++) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; }
    const s = this.in, c = this.st.clip;
    for (let i = 0; i < this.sn; i++) { const n = this.len(i); if (n > 2) this.raw(X, Y, this.ss[i], n, kind === 4); }
    this.push(kind, s, this.in - s, c);
    const s2 = this.in; this.quad(x0 - 1, y0 - 1, x1 + 1, y1 + 1, col); this.push(6, s2, 6, c); this.run0 = this.in;
  }
  quad(x0, y0, x1, y1, col) {
    this.need(4, 6); let v = this.vn; const I = this.ix; let k = this.in;
    this.v(x0, y0, col); this.v(x1, y0, col); this.v(x1, y1, col); this.v(x0, y1, col);
    I[k++] = v; I[k++] = v + 1; I[k++] = v + 2; I[k++] = v; I[k++] = v + 2; I[k++] = v + 3; this.in = k;
  }
  v(x, y, c) { const i = this.vn++ * 4; this.vf[i] = x; this.vf[i + 1] = y; this.vu[i + 2] = this.white; this.vu[i + 3] = c; }
  // 가장자리 처리 없는 삼각형 (스텐실용). fan이면 부채꼴 그대로
  raw(X, Y, a, n, fan) {
    const T = fan || this.convex(X, Y, a, n) ? null : this.tris(X, Y, a, n), m = T ? T.length : (n - 2) * 3;
    this.need(n, m); const v = this.vn, I = this.ix; let k = this.in;
    for (let i = 0; i < n; i++) this.v(X[a + i], Y[a + i], 0);
    if (T) for (let i = 0; i < m; i++) I[k++] = v + T[i]; else for (let i = 2; i < n; i++) { I[k++] = v; I[k++] = v + i - 1; I[k++] = v + i; }
    this.in = k;
  }
  // 볼록한지 + 면적(this.ar)
  convex(X, Y, a, n) {
    let s = 0, pos = false, neg = false, turn = 0, px = X[a + n - 1], py = Y[a + n - 1], dx = px - X[a + n - 2], dy = py - Y[a + n - 2], sx = dx;
    for (let i = 0; i < n; i++) {
      const x = X[a + i], y = Y[a + i], ex = x - px, ey = y - py, c = dx * ey - dy * ex;
      if (c > 1e-3) pos = true; else if (c < -1e-3) neg = true; else if (dx * ex + dy * ey < 0) turn = 9;
      if (ex) { if (ex > 0 !== sx > 0) turn++; sx = ex; }
      s += px * y - x * py; dx = ex; dy = ey; px = x; py = y;
    }
    this.ar = s / 2;
    return !(pos && neg) && turn < 4;
  }
  // 오목한 다각형을 삼각형으로. 비슷한 모양은 지난번에 나눈 방식을 다시 씀 (매 프레임 새로 나누면 무거움)
  tris(X, Y, a, n) {
    const A = this.ar, s = A > 0 ? 1 : -1; let L = this.topo.get(n); if (!L) this.topo.set(n, L = []);
    for (let j = 0; j < L.length; j++) if (this.fits(L[j], X, Y, a, s, Math.abs(A))) { const T = L[j]; if (j) { L[j] = L[j - 1]; L[j - 1] = T; } return T; }
    const q = new Array(n * 2); for (let i = 0; i < n; i++) { q[i * 2] = X[a + i]; q[i * 2 + 1] = Y[a + i]; }
    const T = Uint16Array.from(earcut(q)); this.stats.ear++;
    if (this.fits(T, X, Y, a, s, Math.abs(A))) { L.unshift(T); if (L.length > 12) L.pop(); return T; }
    this.bad = true; return T;
  }
  fits(T, X, Y, a, s, A) {
    let sum = 0;
    for (let i = 0; i < T.length; i += 3) {
      const p = a + T[i], q = a + T[i + 1], r = a + T[i + 2], c = ((X[q] - X[p]) * (Y[r] - Y[p]) - (Y[q] - Y[p]) * (X[r] - X[p])) * s * (T.g || 1);
      if (c < -0.12) { if (i === 0 && !T.g) { T.g = -1; i = -3; sum = 0; continue; } return false; }
      sum += c;
    }
    return Math.abs(sum / 2 - A) < 0.3 + A * 0.002;
  }
  // 다각형 하나: 안쪽 면 + 1픽셀 폭으로 옅어지는 테두리
  poly(X, Y, a, n, col) {
    let T = null; this.bad = false;
    if (!this.convex(X, Y, a, n)) { T = this.tris(X, Y, a, n); if (this.bad) return this.exact1(X, Y, a, n, col); }
    if (this.ar === 0) return;
    const s = this.ar > 0 ? 0.5 : -0.5, m = T ? T.length : (n - 2) * 3;
    this.need(n * 2, m + n * 6);
    const V = this.vf, U = this.vu, I = this.ix, v = this.vn, w = this.white; let o = v * 4, k = this.in;
    let px = X[a + n - 1], py = Y[a + n - 1], x = X[a], y = Y[a], dx = x - px, dy = y - py, l = Math.sqrt(dx * dx + dy * dy) || 1, ux = dy / l, uy = -dx / l;   // 바깥쪽 법선 (면적 > 0일 때)
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? a + i + 1 : a, nx = X[j], ny = Y[j]; dx = nx - x; dy = ny - y; l = Math.sqrt(dx * dx + dy * dy) || 1;
      const wx = dy / l, wy = -dx / l, d = 1 + ux * wx + uy * wy, g = s / (d < 0.3 ? 0.3 : d), mx = (ux + wx) * g, my = (uy + wy) * g;
      V[o] = x - mx; V[o + 1] = y - my; U[o + 2] = w; U[o + 3] = col; V[o + 4] = x + mx; V[o + 5] = y + my; U[o + 6] = w; U[o + 7] = 0; o += 8;
      const p = v + i * 2, q = i + 1 < n ? p + 2 : v; I[k++] = p; I[k++] = p + 1; I[k++] = q + 1; I[k++] = p; I[k++] = q + 1; I[k++] = q;
      x = nx; y = ny; ux = wx; uy = wy;
    }
    if (T) for (let i = 0; i < m; i++) I[k++] = v + T[i] * 2; else for (let i = 2; i < n; i++) { I[k++] = v; I[k++] = v + i * 2 - 2; I[k++] = v + i * 2; }
    this.vn = v + n * 2; this.in = k;
  }
  exact1(X, Y, a, n, col) {   // 스스로 꼬인 다각형 하나
    this.stats.exact++; this.cut(); const s = this.in, c = this.st.clip; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = a; i < a + n; i++) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; }
    this.raw(X, Y, a, n, true); this.push(4, s, this.in - s, c);
    const s2 = this.in; this.quad(x0 - 1, y0 - 1, x1 + 1, y1 + 1, col); this.push(6, s2, 6, c); this.run0 = this.in;
  }
  fillRect(x, y, w, h) {
    const s = this.st, col = this.color(s.fill), X = this.rx || (this.rx = [0, 0, 0, 0]), Y = this.ry || (this.ry = [0, 0, 0, 0]); if (this.ca <= 0.002 || !w || !h) return;
    for (let i = 0; i < 4; i++) { const p = i === 1 || i === 2 ? x + w : x, q = i > 1 ? y + h : y; X[i] = s.a * p + s.c * q + s.e; Y[i] = s.b * p + s.d * q + s.f; }
    this.poly(X, Y, 0, 4, col);
  }
  strokeRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.stroke(); }

  // ---- 선 ----
  stroke(p) {
    if (p instanceof GLPath) this.use(p);
    const s = this.st; let col = this.color(s.stroke); if (this.ca <= 0.002) return;
    const la = s.a * s.a + s.b * s.b, lb = s.c * s.c + s.d * s.d, dt = s.a * s.c + s.b * s.d, det = s.a * s.d - s.b * s.c, sim = Math.abs(la - lb) < 0.002 * la && Math.abs(dt) < 0.002 * la;
    if (!det) return;
    // 가로세로 배율이 다르면 원래 좌표에서 굵기를 준 뒤 눌러야 캔버스와 같음
    const sc = Math.sqrt(Math.abs(det)); let X = this.px, Y = this.py, hw = s.lw / 2 * sc; this.fr = 0.5; this.M = null;
    if (!sim) {
      const n = this.pn; if (!this.qx || this.qx.length < n) { this.qx = new Float64Array(n * 2); this.qy = new Float64Array(n * 2); }
      for (let i = 0; i < n; i++) { const x = X[i] - s.e, y = Y[i] - s.f; this.qx[i] = (s.d * x - s.c * y) / det; this.qy[i] = (s.a * y - s.b * x) / det; }
      X = this.qx; Y = this.qy; hw = s.lw / 2; this.fr = 0.5 / sc; this.M = s;
    }
    const f = this.fr; this.wo = hw + f; this.wi = Math.max(0, hw - f);
    if (hw < f) col = fade(col, 2 * hw / (hw + f));   // 1픽셀보다 가는 선은 옅게
    this.col = col; this.hw = hw; this.wd = this.M ? hw * sc : hw;
    const ch = this.wd / (this.wd + TOL); this.jd = Math.max(0.3, 2 * ch * ch - 1);   // 꺾임이 이보다 완만하면(cos) 둥근 이음새를 따로 안 만들어도 차이가 TOL 픽셀 이하
    for (let i = 0; i < this.sn; i++) {
      const a = this.ss[i], c = this.sc[i], n = c === 1 ? this.len(i) : (i + 1 < this.sn ? this.ss[i + 1] : this.pn) - a;
      if (n < 2) { if (c === 2 && s.cap === 'round') { this.need(200, 900); this.pie(X[a], Y[a], 0, TAU); } continue; }
      if (s.dash) this.dashed(X, Y, a, n, c === 1, this.M ? 1 : sc); else this.line(X, Y, a, n, c === 1 && n > 2);
    }
  }
  dashed(X, Y, a, n, closed, k) {
    const D = this.st.dash; let j = 0, left = D[0] * k, on = true, qx = [X[a]], qy = [Y[a]], sum = 0; for (const d of D) sum += d; if (!(sum > 0)) return this.line(X, Y, a, n, closed);
    const put = () => { if (on && qx.length > 1) this.line(qx, qy, 0, qx.length, false); };
    for (let i = 1; i < n + (closed ? 1 : 0); i++) {
      let x = X[a + i - 1], y = Y[a + i - 1]; const X1 = X[a + i % n], Y1 = Y[a + i % n]; let L = Math.hypot(X1 - x, Y1 - y);
      if (L < 1e-9) continue;
      const ux = (X1 - x) / L, uy = (Y1 - y) / L;
      while (L > left) { x += ux * left; y += uy * left; L -= left; if (on) { qx.push(x); qy.push(y); put(); } on = !on; j = (j + 1) % D.length; left = D[j] * k; qx = [x]; qy = [y]; }
      left -= L; if (on) { qx.push(X1); qy.push(Y1); }
    }
    put();
  }
  // 선 굵기 방향으로 점 하나. o = 가운데에서의 거리
  e(x, y, c) { const M = this.M; if (M) this.v(M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f, c); else this.v(x, y, c); }
  // 가로 네 점(바깥·안쪽·안쪽·바깥). (mx, my) = 법선, k = 색
  col4(x, y, mx, my, c) { const o = this.wo, i = this.wi; this.e(x - mx * o, y - my * o, 0); this.e(x - mx * i, y - my * i, c); this.e(x + mx * i, y + my * i, c); this.e(x + mx * o, y + my * o, 0); }
  link(p, q) { const I = this.ix; let k = this.in; for (let j = 0; j < 3; j++) { I[k++] = p + j; I[k++] = p + j + 1; I[k++] = q + j + 1; I[k++] = p + j; I[k++] = q + j + 1; I[k++] = q + j; } this.in = k; }
  // (x, y)를 중심으로 각도 a0에서 d만큼의 부채꼴 (둥근 끝·둥근 모서리)
  pie(x, y, a0, d) {
    const n = Math.max(1, Math.ceil(Math.abs(d) / (this.wd > 0.4 ? 2 * Math.acos(1 - Math.min(0.5, TOL / this.wd)) : 1.6)));
    this.need(n * 2 + 3, n * 9); const v = this.vn, I = this.ix, c = this.col; let k = this.in;
    this.e(x, y, c); const dc = Math.cos(d / n), ds = Math.sin(d / n); let C1 = Math.cos(a0), S1 = Math.sin(a0);
    for (let i = 0; i <= n; i++) {
      const C = C1, S = S1; C1 = C * dc - S * ds; S1 = S * dc + C * ds; this.e(x + C * this.wi, y + S * this.wi, c); this.e(x + C * this.wo, y + S * this.wo, 0);
      if (i) { const p = v + i * 2 - 1, q = p + 2; I[k++] = v; I[k++] = p; I[k++] = q; I[k++] = p; I[k++] = p + 1; I[k++] = q + 1; I[k++] = p; I[k++] = q + 1; I[k++] = q; }
    }
    this.in = k;
  }
  line(X, Y, a, n, closed) {
    const s = this.st, c = this.col, f = this.fr, m = closed ? n + 1 : n;
    this.need(m * 24 + 16, m * 60 + 60);
    let x = X[a], y = Y[a], x1 = X[a + 1], y1 = Y[a + 1], l = Math.hypot(x1 - x, y1 - y) || 1e-9, dx = (x1 - x) / l, dy = (y1 - y) / l, prev;
    if (closed) {   // 첫 점의 이음새도 다른 점과 똑같이: 마지막 변에서 이어서 시작
      const px = X[a + n - 1], py = Y[a + n - 1], q = Math.hypot(x - px, y - py) || 1e-9, ex = (x - px) / q, ey = (y - py) / q;
      prev = this.joint(x, y, ex, ey, dx, dy, -1);
    } else prev = this.capAt(x, y, dx, dy, true);
    for (let i = 1; i < m; i++) {
      x = x1; y = y1;
      if (i === m - 1) {
        if (!closed) { const q = this.capAt(x, y, dx, dy, false); this.link(prev, q); return; }
        // 닫힘: 첫 이음새로 연결
        const px = X[a + 1], py = Y[a + 1]; l = Math.hypot(px - x, py - y) || 1e-9; this.joint(x, y, dx, dy, (px - x) / l, (py - y) / l, prev); return;
      }
      const j = i + 1 < n ? a + i + 1 : a + i + 1 - n; x1 = X[j]; y1 = Y[j]; let ex = x1 - x, ey = y1 - y; l = Math.sqrt(ex * ex + ey * ey) || 1e-9; ex /= l; ey /= l;
      const q = dx * ex + dy * ey;
      if (q > this.jd && !this.M) {   // 대부분의 점: 완만하게 꺾임 → joint와 같은 일을 함수 호출 없이 바로
        const g = 1 / (1 + q), nx = -(dy + ey) * g, ny = (dx + ex) * g, v = this.vn, V = this.vf, U = this.vu, I = this.ix, W = this.white, wo = this.wo, wi = this.wi; let o = v * 4, k = this.in;
        V[o] = x - nx * wo; V[o + 1] = y - ny * wo; U[o + 2] = W; U[o + 3] = 0; V[o + 4] = x - nx * wi; V[o + 5] = y - ny * wi; U[o + 6] = W; U[o + 7] = c;
        V[o + 8] = x + nx * wi; V[o + 9] = y + ny * wi; U[o + 10] = W; U[o + 11] = c; V[o + 12] = x + nx * wo; V[o + 13] = y + ny * wo; U[o + 14] = W; U[o + 15] = 0;
        for (let p = prev, r = v; r < v + 3; p++, r++) { I[k] = p; I[k + 1] = p + 1; I[k + 2] = r + 1; I[k + 3] = p; I[k + 4] = r + 1; I[k + 5] = r; k += 6; }
        this.vn = v + 4; this.in = k; prev = v; dx = ex; dy = ey; continue;
      }
      prev = this.joint(x, y, dx, dy, ex, ey, prev); dx = ex; dy = ey;
    }
  }
  // 두 선분이 만나는 곳. prev = 앞 선분 시작의 네 점(-1이면 연결 안 함). 다음 선분이 이어 붙일 네 점의 위치를 돌려줌
  joint(x, y, dx, dy, ex, ey, prev) {
    const d = dx * ex + dy * ey, c = this.col, s = this.st;
    if (d > this.jd) {   // 완만하면 네 점을 함께 씀
      const g = 1 / (1 + d), v = this.vn; this.col4(x, y, -(dy + ey) * g, (dx + ex) * g, c); if (prev >= 0) this.link(prev, v); return v;
    }
    let v = this.vn;
    if (prev >= 0) { this.col4(x, y, -dy, dx, c); this.link(prev, v); }
    const cr = dx * ey - dy * ex, side = cr > 0 ? -1 : 1, nx = -dy * side, ny = dx * side, mx = -ey * side, my = ex * side;   // 바깥쪽 법선 둘
    if (prev >= 0) {
      if (s.join === 'round') { const a0 = Math.atan2(ny, nx); let t = Math.atan2(my, mx) - a0; if (t > Math.PI) t -= TAU; else if (t < -Math.PI) t += TAU; this.pie(x, y, a0, t); }
      else {
        const I = this.ix, o = this.wo, w = this.wi, p = this.vn; let k = this.in;
        this.e(x, y, c); this.e(x + nx * w, y + ny * w, c); this.e(x + nx * o, y + ny * o, 0); this.e(x + mx * w, y + my * w, c); this.e(x + mx * o, y + my * o, 0);
        const g = 1 / Math.max(1e-6, 1 + d);
        if (s.join === 'miter' && 2 * g <= s.ml * s.ml) {   // 뾰족하게: 꼭짓점 하나 더
          const tx = (nx + mx) * g, ty = (ny + my) * g; this.e(x + tx * w, y + ty * w, c); this.e(x + tx * o, y + ty * o, 0);
          for (const j of [0, 1, 5, 0, 5, 3, 1, 2, 6, 1, 6, 5, 5, 6, 4, 5, 4, 3]) I[k++] = p + j;
        } else for (const j of [0, 1, 3, 1, 2, 4, 1, 4, 3]) I[k++] = p + j;
        this.in = k;
      }
    }
    v = this.vn; this.col4(x, y, -ey, ex, c); return v;
  }
  // 선의 양 끝. 돌려주는 값은 몸통과 이을 네 점
  capAt(x, y, dx, dy, first) {
    const cap = this.st.cap, c = this.col, f = this.fr, t = first ? -1 : 1;
    if (cap === 'round') { this.pie(x, y, Math.atan2(dy, dx) + (first ? Math.PI / 2 : -Math.PI / 2), Math.PI); const v = this.vn; this.col4(x, y, -dy, dx, c); return v; }
    const e = (cap === 'square' ? this.hw : 0) * t, v = this.vn;
    this.col4(x + dx * (e - f * t), y + dy * (e - f * t), -dy, dx, c); this.col4(x + dx * (e + f * t), y + dy * (e + f * t), -dy, dx, 0); this.link(v, v + 4);
    return v;
  }

  // ---- 잘라내기 ----
  clip(p) {
    if (p instanceof GLPath) this.use(p);
    this.cut(); const s = this.st, pts = [];
    if (!s.clip && this.nextClip > CLIP_MAX - 3) { this.push(7, 0, 0, 0); this.nextClip = 1; }   // 번호를 다 쓰면 비우고 처음부터 (겹친 clip용으로 조금 남김)
    for (let i = 0; i < this.sn; i++) { const n = this.len(i); if (n > 2) pts.push([this.ss[i], n]); }
    const id = Math.min(CLIP_MAX, this.nextClip++), g = { parent: s.clip, up: s.clipG };
    if (s.clip) { g.X = this.px.slice(0, this.pn); g.Y = this.py.slice(0, this.pn); g.pts = pts; this.reclip(g.X, g.Y, pts, s.clip, id); }
    else { const st = this.in; for (const [a, n] of pts) this.raw(this.px, this.py, a, n, false); if (this.in > st) this.push(1, st, this.in - st, id); }
    s.clip = id; s.clipG = g; this.run0 = this.in;
  }
  // 모양 안에서 clip 번호가 from인 곳만 to로
  reclip(X, Y, pts, from, to) {
    const st = this.in; for (const [a, n] of pts) this.raw(X, Y, a, n, false);
    const c = this.in - st; if (c) { this.push(5, st, c, from); this.push(2, st, c, to); this.push(3, st, c, 0); } this.run0 = this.in;
  }

  // ---- 이미지 ----
  // 내용이 바뀌는 캔버스는 img.ver를 올려 주면 다시 올림
  slot(img) {
    const gl = this.gl, W = img.width, H = img.height, ver = img.ver || 0;
    if (W > BIG || H > BIG || img.ver) {
      let b = this.big.get(img);
      if (!b) { b = { t: this.tex(img.crisp ? gl.NEAREST : gl.LINEAR), ver: -1, x: 0, y: 0 }; this.big.set(img, b); }
      if (b.ver !== ver) { gl.bindTexture(gl.TEXTURE_2D, b.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); b.ver = ver; }
      b.w = W; b.h = H; return b;
    }
    let q = this.slots.get(img);
    if (!q) {
      if (this.ax + W + 2 > ATLAS) { this.ax = 0; this.ay += this.ah; this.ah = 0; }
      if (this.ay + H + 2 > ATLAS) { this.flush(); this.resetAtlas(); }
      q = { t: this.atlas, x: this.ax + 1, y: this.ay + 1, w: ATLAS, h: ATLAS }; this.ax += W + 2; this.ah = Math.max(this.ah, H + 2);
      gl.bindTexture(gl.TEXTURE_2D, this.atlas); gl.texSubImage2D(gl.TEXTURE_2D, 0, q.x, q.y, gl.RGBA, gl.UNSIGNED_BYTE, img); this.slots.set(img, q);
    }
    return q;
  }
  drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
    if (sw === undefined) { dx = sx; dy = sy; dw = img.width; dh = img.height; sx = sy = 0; sw = dw; sh = dh; } else if (dx === undefined) { dx = sx; dy = sy; dw = sw; dh = sh; sx = sy = 0; sw = img.width; sh = img.height; }
    const s = this.st; if (s.alpha <= 0.002 || !img.width || !img.height) return;
    const q = this.slot(img);
    if (q.t !== this.curTex) { this.cut(); this.curTex = q.t; }
    this.need(4, 6); const k = (s.alpha * 255 + 0.5) | 0, col = (k * 0x01010101) >>> 0, v = this.vn, I = this.ix; let n = this.in;
    for (let i = 0; i < 4; i++) {
      const u = i === 1 || i === 2 ? 1 : 0, w = i > 1 ? 1 : 0, x = dx + dw * u, y = dy + dh * w; this.v(s.a * x + s.c * y + s.e, s.b * x + s.d * y + s.f, col);
      this.vu[(v + i) * 4 + 2] = ((q.x + sx + sw * u) / q.w * 65535 + 0.5 | 0) | ((q.y + sy + sh * w) / q.h * 65535 + 0.5 | 0) << 16;
    }
    I[n++] = v; I[n++] = v + 1; I[n++] = v + 2; I[n++] = v; I[n++] = v + 2; I[n++] = v + 3; this.in = n;
    if (q.t !== this.atlas) { this.cut(); this.curTex = this.atlas; }
  }
}
function fade(c, k) { return (((c >>> 24) * k + 0.5) << 24 | ((c >>> 16 & 255) * k + 0.5) << 16 | ((c >>> 8 & 255) * k + 0.5) << 8 | ((c & 255) * k + 0.5)) >>> 0; }
