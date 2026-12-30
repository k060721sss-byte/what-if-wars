// 캔버스 2D와 같은 명령(beginPath·fill·stroke·clip·drawImage…)을 받아 WebGL로 한꺼번에 그리는 그리기 도구.
//  캔버스 2D는 도형 하나마다 그래픽카드에 따로 일을 시켜서 유닛이 많으면 느림 → 여기선 도형을 모두 모았다가 몇 번 만에 그림
//  - 여기서는 '점'만 모으고(점 하나 = 기록 하나 = 16바이트), 점을 삼각형으로 펴는 일은 그래픽카드(VS)가 함. 삼각형을 여기서 다 만들어 보내면 계산도 전송도 6배쯤 무거움
//  - 가장자리는 1픽셀 폭으로 옅어지게 만들어(fringe) 캔버스 2D와 같은 매끈함을 냄. 원과 선의 둥근 끝은 픽셀마다 거리를 재서 정확히 둥글게. MSAA는 clip 경계를 맡음
//  - clip은 먼저 그 모양들을 가림 그림(MASK) 한 장에 모아 그려 두고, 칠할 때 픽셀마다 거기서 읽어 곱함 → clip이 많아도 그리기 명령이 늘지 않음
//    clip 안의 clip이나 꼬인 모양만 스텐실 버퍼의 번호로 구분 (그때마다 묶음이 끊김)
//  - 글자(fillText)와 그라데이션은 지원 안 함 (글자는 위에 겹친 2D 캔버스에 그림: main.js)
import earcut from 'earcut';
import { GLPath, useGLPaths } from './paths.js';
import { makeKernel } from './kern.js';

const TAU = Math.PI * 2, TOL = 0.25;         // TOL: 곡선을 직선으로 나눌 때 허용 오차 (픽셀). 캔버스 2D(크롬)와 같은 값
const ATLAS = 2048, BIG = 600;               // 작은 이미지는 한 장(ATLAS)에 모아 둠. BIG보다 크면 따로
const MASK = 2048;                           // 가림 그림 크기. 자리가 모자라거나 번호(255개)를 다 쓰면 거기까지 그리고 새로 시작
const CLIP_MAX = 31;                         // 스텐실 8비트 = clip 번호(위 5비트) + 겹침 세기(아래 3비트)

// ---- 점 기록 ----
// 32비트 넷: [x(19비트, 1/32픽셀) | 종류(5) | clip 번호(8)] [y(19비트) | 반폭 h(13비트, 1/64픽셀)] [벌어짐 ox, oy (16비트씩, 1/128픽셀)] [색]
//  기록 i는 뒤따르는 i+1, i+2번 점까지 써서 도형 하나(꼭짓점 5개짜리 띠)를 만듦
export const REC = 4, ROW = 2048, RUN = 6, FW = 2048, FH = 512;   // RUN: 나눠 그릴 때 묶음 하나의 칸 수, FW·FH: 일꾼 하나가 쓰는 이미지 모음 크기. ROW: 기록 텍스처 한 줄에 들어가는 기록 수
const NONE = 0, SEG = 1, TRI = 2, INNER = 3, INNER2 = 4, CAP = 5, DISC = 6, IMG = 7, EDGE = 8, HEAD = 9, TAIL = 10, KITE = 11, MITER = 12, BEVEL = 13, SKEW = 16;
//  SEG 선분 i→i+1 / TRI 삼각형(i,i+1,i+2) + 변 i→i+2의 옅은 테두리 / INNER 테두리 없는 삼각형(INNER2는 도는 방향 반대) / CAP 반원 / DISC 원·고리 / IMG 이미지
//  EDGE 변 i→i+1의 옅은 테두리만 / HEAD·TAIL 납작한 선 끝(옅어짐) / KITE·MITER·BEVEL 둥근·뾰족한·깎인 이음새 / +SKEW 가로세로 배율이 다른 선의 둥근 곳: 다음 기록의 벌어짐이 옆 방향
const VS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform usampler2D D; uniform vec2 s; uniform int b, c0, mo; uniform bool mk;
centroid out vec2 v; centroid out vec4 k; flat out vec2 h; flat out ivec4 x; flat out ivec2 y;
vec2 P(uvec4 r){ return vec2(int(r.x & 0x7ffffu) - 262144, int(r.y & 0x7ffffu) - 262144) / 32.0; }
vec2 O(uvec4 r){ return vec2(int(r.z << 16) >> 16, int(r.z) >> 16) / 128.0; }
vec4 C(uvec4 r){ return vec4(r.w & 255u, r.w >> 8 & 255u, r.w >> 16 & 255u, r.w >> 24) / 255.0; }
uvec4 R(int n){ return texelFetch(D, ivec2(n & ${ROW - 1}, n / ${ROW}), 0); }
void main(){
  int n = b + gl_InstanceID, q = gl_VertexID; uvec4 A = R(n); int t = int(A.x >> 19 & 15u), z = int(A.x >> 24); bool w = (A.x >> 23 & 1u) == 1u;
  x = ivec4(0); y = ivec2(0); if (z > 0) { uvec4 B = R(c0 + z); ivec2 u = ivec2(B.x & 65535u, B.x >> 16), l = ivec2(B.y & 65535u, B.y >> 16), a = ivec2(B.z & 65535u, int(B.z >> 16) + mo); if (mk) x = ivec4(a, a + l); else { x = ivec4(u, u + l); y = a - u; } }
  v = vec2(0); k = C(A); h = vec2(float(A.y >> 19) / 64.0, 0); vec2 p = P(A), o = O(A);
  if (t == ${SEG} || t == ${EDGE} || t == ${HEAD} || t == ${TAIL}) {
    bool e = q > 1; if (e) { uvec4 B = R(n + 1); p = P(B); o = O(B); }
    float g = (q & 1) == 0 ? 1.0 : -1.0; p += o * g;
    v.x = t == ${EDGE} ? max(g, 0.0) : g * (h.x + 0.5);
    if (t == ${HEAD} && !e || t == ${TAIL} && e) k = vec4(0);
  } else if (t == ${TRI} || t == ${INNER} || t == ${INNER2}) {
    if (t == ${INNER2}) q = q == 2 ? 3 : q == 3 ? 2 : q;
    if (q == 4) { uvec4 B = R(n + 1); p = P(B); o = O(B); } else if ((q & 1) == 1) { uvec4 B = R(n + 2); p = P(B); o = O(B); }
    float g = t == ${TRI} && q < 2 ? 1.0 : -1.0; p += o * g; v.x = max(g, 0.0);
  } else if (t == ${CAP} || t == ${DISC}) {
    float g = (q & 1) == 0 ? 1.0 : -1.0, a = q > 1 ? 1.0 : t == ${CAP} ? 0.0 : -1.0, r = w ? h.x + 0.5 : length(o);
    p += o * a + (w ? O(R(n + 1)) : vec2(-o.y, o.x)) * g; v = vec2(a, g) * r; if (t == ${DISC} && !w) h.y = max(0.0, r - h.x - 0.5);
  } else if (t == ${KITE} || t == ${MITER} || t == ${BEVEL}) {   // o = 바깥 꼭짓점, c = 꺾인 각 절반의 cos
    float r = h.x + 0.5, l = length(o), c = t == ${BEVEL} ? l / r : r / l; vec2 u = vec2(-o.y, o.x);
    if (w) { uvec4 B = R(n + 1); u = O(B); c = float(B.y >> 19) / 4096.0; }
    float j = sqrt(max(0.0, 1.0 - c * c)), g = q == 0 ? 1.0 : -1.0;
    if (q == 2) { p += o; v = vec2(t == ${KITE} ? r / c : r, 0); }
    else if (q != 1) { p += t == ${BEVEL} ? o + u * (g * j / c) : (o * c + u * (g * j)) * c; v = t == ${KITE} ? vec2(c, g * j) * r : vec2(r, 0); }
  } else if (t == ${IMG}) {
    uvec4 B = R(n + 1), E = R(n + 2); vec2 f = O(B); o *= 128.0 / 16384.0; f *= 128.0 / 16384.0; bool X = (q & 1) == 1, Y = q > 1;
    v = vec2(X ? f.x : o.x, Y ? f.y : o.y); p += (X ? P(B) - p : vec2(0)) + (Y ? P(E) - p : vec2(0)); h.x = -1.0;
  }
  if (mk) p.y += float(mo);
  gl_Position = vec4(p.x * s.x - 1.0, 1.0 - p.y * s.y, 0.0, 1.0);
}`;
// v = 가운데에서의 거리(이미지면 그림 위치), h = [반폭, 고리 반지름]. centroid: 가장자리에 걸친 픽셀이 바깥쪽 값을 넘겨짚어 밝은 점으로 튀는 것을 막음
// mh = 가림 그림 높이, mo = 그 안에서 이 묶음의 자리가 시작하는 높이 (여럿이 나눠 그릴 때)
// x = clip이 차지하는 네모(그 밖은 안 보임), y = 화면 → 가림 그림 위치. mk = 가림 그림을 만드는 중
const FS = `#version 300 es
precision highp float; precision highp int; uniform sampler2D i, m; uniform int H, mh; uniform bool mk; centroid in vec2 v; centroid in vec4 k; flat in vec2 h; flat in ivec4 x; flat in ivec2 y; out vec4 o;
void main(){
  float a = 1.0;
  if (x.z > 0) {
    ivec2 f = ivec2(int(gl_FragCoord.x), H - 1 - int(gl_FragCoord.y));
    if (f.x < x.x || f.y < x.y || f.x >= x.z || f.y >= x.w) a = 0.0; else if (!mk) { f += y; a = texelFetch(m, ivec2(f.x, mh - 1 - f.y), 0).r; }
  }
  o = k * (h.x < 0.0 ? textureLod(i, v, 0.0) * a : vec4(clamp(h.x + 0.5 - abs(length(v) - h.y), 0.0, 1.0) * a));
}`;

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

// 벌어짐 두 값을 16비트씩 한 칸에
const pack = (x, y) => (x * 128 + 65536.5 | 0) & 65535 | (y * 128 + 65536.5 | 0) << 16;
const SEG1 = SEG << 19, TRI1 = TRI << 19, INN1 = INNER << 19, EDG1 = EDGE << 19, HALF = 32 << 19;   // 면은 반폭 0.5 (= 32/64 → 둘째 칸에 HALF)

class State {
  constructor() { this.a = this.d = 1; this.b = this.c = this.e = this.f = 0; this.alpha = 1; this.fill = this.stroke = '#000'; this.lw = 1; this.cap = 'butt'; this.join = 'miter'; this.ml = 10; this.dash = null; this.clip = 0; this.clipG = null; this.mk = 0; }
  copy(o) { this.a = o.a; this.b = o.b; this.c = o.c; this.d = o.d; this.e = o.e; this.f = o.f; this.alpha = o.alpha; this.fill = o.fill; this.stroke = o.stroke; this.lw = o.lw; this.cap = o.cap; this.join = o.join; this.ml = o.ml; this.dash = o.dash; this.clip = o.clip; this.clipG = o.clipG; this.mk = o.mk; }   // clip = 스텐실 번호, mk = 가림 그림 번호 (<< 24)
}

const FRESH = new State();

export class GL2D {
  static AA = false;   // MSAA. 가장자리는 도형마다 스스로 옅게 하므로 없어도 됨 (그래픽카드 일이 1/4쯤 줄어듦)
  // 못 쓰는 기기면 예외를 던짐 → 부르는 쪽에서 캔버스 2D로
  constructor(canvas, anyGPU = false) {   // anyGPU: 그래픽카드 없이 CPU로 흉내 내는 WebGL도 허용 (비교 도구용)
    this.isGL = true; this.fields();
    if (!canvas) return;   // 기록만 하는 쪽 (gfx/Rec.js)
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: GL2D.AA, stencil: true, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !anyGPU });
    if (!gl) throw new Error('webgl2 없음');
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; this.onrestore?.(); });
    this.init();
  }
  fields() {
    this.st = new State(); this.stack = []; this.sp = 0;
    this.px = new Float64Array(4096); this.py = new Float64Array(4096); this.pn = 0; this.po = new Int32Array(4096);   // po = 점마다 바깥으로 벌어지는 양 (pack)
    this.ss = []; this.sc = []; this.sn = 0; this.open = false; this.mx = this.my = 0;   // 조각 시작 위치·닫힘
    this.K = null; this.need = 0;   // K: 웹어셈블리 계산 (kern.js). 준비되기 전이나 못 쓰는 브라우저에선 아래 JS 계산
    this.owner = null; this.rx = new Float64Array(4); this.ry = new Float64Array(4); this.kx = new Float64Array(256); this.ky = new Float64Array(256);   // 사각형·점선용. 점 배열은 늘 같은 종류로 넘겨야 브라우저가 빠르게 돌림
    this.U = new Uint32Array(1 << 18); this.n = 0; this.circ = null; this.cx = this.cy = this.cr = 0;   // 점 기록, 지금 경로가 온전한 원 하나면 그 중심·반지름
    this.V = new Uint32Array(1 << 14); this.vn = 0; this.tab = new Uint32Array(256 * REC); this.mn = 0; this.ax2 = this.ay2 = this.ah2 = 0; this.inMask = this.fail = this.dirty = false;   // 가림 그림: 점 기록, 번호별 자리표, 번호 수, 다음 자리
    this.runs = []; this.rn = 0; this.run0 = 0;
    this.topo = new Map(); this.ps = { tex: null, test: false, mode: -1, ref: -1, mask: true };
    this.stats = { draws: 0, verts: 0, exact: 0, ear: 0 };
  }
  init() {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = this.pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('셰이더 실패: ' + gl.getProgramInfoLog(pr));
    gl.useProgram(pr); this.us = gl.getUniformLocation(pr, 's'); this.ub = gl.getUniformLocation(pr, 'b'); this.uc = gl.getUniformLocation(pr, 'c0'); this.uh = gl.getUniformLocation(pr, 'H'); this.um = gl.getUniformLocation(pr, 'mk'); this.uo = gl.getUniformLocation(pr, 'mo'); this.uy = gl.getUniformLocation(pr, 'mh'); gl.uniform1i(gl.getUniformLocation(pr, 'm'), 2); gl.uniform1i(gl.getUniformLocation(pr, 'D'), 1); gl.uniform1i(gl.getUniformLocation(pr, 'i'), 0);
    this.data = []; this.turn = 0;   // 기록 텍스처 셋을 돌려 씀: 아직 그리는 중인 것을 덮어쓰느라 기다리지 않게
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DITHER); gl.disable(gl.CULL_FACE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.big = new WeakMap();
    this.atlas = this.tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ATLAS, ATLAS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.resetAtlas();
    this.fb = gl.createFramebuffer(); this.mask = null; this.maskTex(MASK); this.farmTex = [];   // farmTex: 일꾼마다 쓰는 이미지 모음
  }
  maskTex(h) {
    const gl = this.gl; if (this.mask) gl.deleteTexture(this.mask);
    this.mask = this.tex(gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, MASK, h); this.mh = h; gl.uniform1i(this.uy, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.mask, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.atlas);
  }
  tex(f) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  resetAtlas() { this.gen = (this.gen || 0) + 1; this.slots = new WeakMap(); this.ax = this.ay = this.ah = 0; }
  room(k) { const m = (this.n + k + 2) * REC; if (m > this.U.length) { if (!this.inMask) this.need = m / REC; const u = new Uint32Array(Math.max(m, this.U.length * 2)); u.set(this.U.subarray(0, this.n * REC)); this.U = u; } }
  // 점 기록 하나 (넣기 전에 room으로 자리 확보). o = 벌어짐, h = 반폭
  put(t, x, y, ox, oy, h, c) {
    const H = h * 64 + 0.5 | 0; this.raw4(this.n++ * REC, x, y, t << 19, (H > 8191 ? 8191 : H) << 19, pack(ox, oy), c);
  }
  raw4(i, x, y, a, b, o, c) {   // a, b = 종류와 반폭을 미리 자리에 맞춰 둔 것
    const U = this.U; x = x * 32 + 262144.5 | 0; y = y * 32 + 262144.5 | 0;
    if (x < 0) x = 0; else if (x > 524287) x = 524287; if (y < 0) y = 0; else if (y > 524287) y = 524287;
    U[i] = x | a | this.st.mk; U[i + 1] = y | b; U[i + 2] = o; U[i + 3] = c;
  }

  // ---- 한 장면 시작·끝 ----
  begin() {
    this.fresh(); this.clear();
    const st = this.stats; st.draws = st.verts = st.exact = st.ear = 0;
  }
  async boost() { try { this.next = await makeKernel(); } catch (e) { console.warn('웹어셈블리 못 씀:', e.message); } }
  // 점·기록 배열이 웹어셈블리 메모리에 있는지 (넘쳐서 JS 배열로 옮겨 갔으면 그 장면은 JS로 계산)
  kon() { const K = this.K; return K !== null && this.px === K.px && this.ss === K.ss && this.U.buffer === K.mem.buffer; }
  fresh() {
    useGLPaths(true);
    if (this.next) { this.K = this.next; this.next = null; }
    if (this.K) { const K = this.K; if (this.need > K.cap * 0.8) K.reserve(Math.ceil(this.need * 1.5)); this.px = K.px; this.py = K.py; this.po = K.po; this.ss = K.ss; this.sc = K.sc; this.U = K.U; this.V = K.V; this.need = 0; }
    const s = this.st; this.sp = 0; s.copy(FRESH);
    this.n = this.rn = this.run0 = 0; this.nextClip = 1; this.dropMasks(); this.curTex = this.atlas; this.owner = null; this.beginPath();
  }
  clear() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.disable(gl.STENCIL_TEST); gl.stencilMask(255); gl.clearStencil(0); gl.clearColor(0.957, 0.941, 0.902, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  }
  end() { this.flush(); useGLPaths(false); }
  // 지금까지 모은 도형을 한 묶음으로 끊음. kind 0 = 색칠, 1 = clip 새김, 2 = 표시해 둔 곳의 clip 번호 바꾸기, 3 = 표시 지우기, 4 = 도는 횟수 세기(nonzero), 5 = 표시하기, 6 = 표시된 곳 칠하기, 7 = 스텐실 비우기
  cut() { if (this.n > this.run0) { this.push(0, this.run0, this.n - this.run0, this.st.clip); this.run0 = this.n; } }
  push(kind, start, count, ref) {
    const r = this.runs[this.rn] || (this.runs[this.rn] = { kind: 0, start: 0, count: 0, ref: 0, tex: null }); this.rn++;
    r.kind = kind; r.start = start; r.count = count; r.ref = ref; r.tex = this.curTex;
  }
  flush() {
    this.cut();
    const gl = this.gl;
    if (this.rn && !this.lost) {
      const n = this.n; if (this.vn) this.addMasks(); this.upload(); this.n = n; if (this.vn) this.drawMasks(n);
      gl.uniform2f(this.us, 2 / this.canvas.width, 2 / this.canvas.height); gl.uniform1i(this.uh, this.canvas.height); gl.uniform1i(this.uc, n + this.vn);
      this.playStart();
      for (let i = 0; i < this.rn; i++) { const r = this.runs[i]; this.play(r.kind, r.start, r.count, r.ref, r.tex); }
      this.playEnd();
    }
    this.stats.verts += this.n + this.vn;
    this.n = this.rn = this.run0 = 0; if (!this.st.mk) this.dropMasks();   // clip 안에서 끊겼으면 그 가림 모양은 다음 묶음에서도 필요
  }
  // 묶음 하나를 그림. 앞 묶음과 같은 설정은 다시 하지 않음
  playStart() { const p = this.ps; p.tex = null; p.test = false; p.mode = p.ref = -1; p.mask = true; }
  playEnd() { const gl = this.gl; if (!this.ps.mask) gl.colorMask(true, true, true, true); gl.disable(gl.STENCIL_TEST); }
  play(k, start, count, rf, tex) {
    const gl = this.gl, p = this.ps;
    if (tex !== p.tex) gl.bindTexture(gl.TEXTURE_2D, p.tex = tex);
    if (k === 7) { gl.stencilMask(255); gl.clear(gl.STENCIL_BUFFER_BIT); p.mode = -1; return; }
    const want = k !== 0 || rf !== 0;
    if (want !== p.test) { p.test = want; if (want) gl.enable(gl.STENCIL_TEST); else gl.disable(gl.STENCIL_TEST); p.mode = -1; }
    const paint = k === 0 || k === 6;
    if (paint !== p.mask) { p.mask = paint; gl.colorMask(paint, paint, paint, paint); }
    if (want && (p.mode !== k || p.ref !== rf)) {
      p.mode = k; p.ref = rf;
      const c = rf << 3, cm = c ? 248 : 0;
      gl.stencilMask(k === 0 ? 0 : k < 3 ? 248 : 7);
      if (k === 0) { gl.stencilFunc(gl.EQUAL, c, 248); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); }
      else if (k === 1) { gl.stencilFunc(gl.ALWAYS, c, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
      else if (k === 2) { gl.stencilFunc(gl.EQUAL, c | 1, 7); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
      else if (k === 3) { gl.stencilFunc(gl.ALWAYS, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO); }
      else if (k === 4) { gl.stencilFunc(gl.EQUAL, c, cm); gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP); }
      else if (k === 5) { gl.stencilFunc(gl.EQUAL, c | 1, cm); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }
      else { gl.stencilFunc(gl.NOTEQUAL, 0, 7); gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO); }
    }
    gl.uniform1i(this.ub, start); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 5, count); this.stats.draws++;
  }
  // ---- 가림 그림 ----
  dropMasks() { this.vn = this.mn = this.ax2 = this.ay2 = this.ah2 = 0; }
  // 지금 경로를 가림 그림의 빈자리에 그려 둠. 못 하는 경우(너무 큼, 꼬인 모양)는 false → 스텐실로
  cover() {
    const X = this.px, Y = this.py, s = this.st, W = this.canvas.width, H = this.canvas.height; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    if (this.circ) { const r = this.cr; x0 = this.cx - r; x1 = this.cx + r; y0 = this.cy - r; y1 = this.cy + r; }
    else for (let i = 0; i < this.pn; i++) { const x = X[i], y = Y[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    x0 = Math.max(0, Math.floor(x0) - 1); y0 = Math.max(0, Math.floor(y0) - 1); x1 = Math.min(W, Math.ceil(x1) + 1); y1 = Math.min(H, Math.ceil(y1) + 1);
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), out = !(x1 > x0 && y1 > y0); if (out) x0 = y0 = 0;
    if (w > MASK / 2 || h > MASK / 2) return false;
    this.ca = 1; if (!this.circ && this.sn > 1 && !this.K && this.tangled()) return false;
    if (this.full(w, h)) this.flush();
    if (this.ax2 + w > MASK) { this.ax2 = 0; this.ay2 += this.ah2; this.ah2 = 0; }
    const id = ++this.mn, T = this.tab, U = this.U, n = this.n, v0 = this.vn; this.U = this.V; this.n = v0; s.mk = id << 24; this.inMask = true; this.fail = false;
    if (!out) this.paint(0xffffffff);
    this.V = this.U; const v1 = this.n; this.U = U; this.n = n; this.inMask = false;
    if (this.fail) { this.mn--; s.mk = 0; return false; }
    const V = this.V, dx = (this.ax2 - x0) * 32, dy = (this.ay2 - y0) * 32; for (let i = v0 * REC; i < v1 * REC; i += REC) { V[i] += dx; V[i + 1] += dy; }
    T[id * REC] = x0 | y0 << 16; T[id * REC + 1] = out ? 0 : w | h << 16; T[id * REC + 2] = this.ax2 | this.ay2 << 16;
    this.vn = v1; this.ax2 += w; if (h > this.ah2) this.ah2 = h;
    return true;
  }
  full(w, h) { return this.mn > 254 || (this.ax2 + w > MASK && this.ay2 + this.ah2 + h > MASK) || this.ay2 + h > MASK; }
  addMasks() { const v = this.vn, m = this.mn + 1; this.room(v + m); this.U.set(this.V.subarray(0, v * REC), this.n * REC); this.n += v; this.U.set(this.tab.subarray(0, m * REC), this.n * REC); this.n += m; }
  drawMasks(at) {
    this.maskStart(Math.min(MASK, this.ay2 + this.ah2)); this.maskPage(at, this.vn, at + this.vn, 0); this.maskEnd();
  }
  maskStart(h) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, MASK, this.mh);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, this.mh - h, MASK, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
    gl.uniform2f(this.us, 2 / MASK, 2 / this.mh); gl.uniform1i(this.uh, this.mh); gl.uniform1i(this.um, 1);
  }
  maskPage(at, n, tab, mo) { const gl = this.gl; gl.uniform1i(this.uo, mo); gl.uniform1i(this.uc, tab); gl.uniform1i(this.ub, at); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 5, n); this.stats.draws++; }
  maskEnd() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.uniform1i(this.um, 0); gl.uniform1i(this.uo, 0); gl.bindTexture(gl.TEXTURE_2D, this.mask); gl.activeTexture(gl.TEXTURE0); }
  // ---- 여럿이 나눠 기록한 것(gfx/Rec.js)을 한 장면으로 ----
  putImgs(p) {   // 일꾼이 처음 쓰는 이미지
    const gl = this.gl;
    for (const m of p.imgs) {
      let t = this.farmTex[p.k]; if (!t) { t = this.farmTex[p.k] = this.tex(gl.LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, FW, FH); }
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, m.x, m.y, m.w, m.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(m.d));
    }
  }
  // parts: [{ U, n(기록 수), segs, runs, pages, maskH, imgs, tex }]
  drawParts(parts) {
    const gl = this.gl, st = this.stats; st.draws = st.verts = 0;
    let rows = 0, mh = 0;
    for (const p of parts) { p.row = rows; rows += Math.ceil((p.n + 2) / ROW); p.mo = mh; mh += p.maskH; st.verts += p.n; }
    if (mh > this.mh) { const max = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)); if (mh > max) return false; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); this.maskTex(Math.min(max, Math.ceil(mh / 1024) * 1024)); }
    this.clear();
    for (const p of parts) this.putImgs(p);
    this.dataTex(rows); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const p of parts) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, p.row, ROW, Math.ceil((p.n + 2) / ROW), gl.RGBA_INTEGER, gl.UNSIGNED_INT, p.U);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.activeTexture(gl.TEXTURE0);
    if (mh) { this.maskStart(mh); for (const p of parts) for (let i = 0; i < p.pages.length; i += 3) if (p.pages[i + 1]) this.maskPage(p.row * ROW + p.pages[i], p.pages[i + 1], p.row * ROW + p.pages[i + 2], p.mo); this.maskEnd(); }
    gl.uniform2f(this.us, 2 / this.canvas.width, 2 / this.canvas.height); gl.uniform1i(this.uh, this.canvas.height);
    // 조각(segs: [순서, 시작 묶음])을 순서대로. 조각의 끝은 다음 조각의 시작
    for (const p of parts) p.at = 0;
    this.playStart(); let lp = null, lt = -1;
    for (;;) {
      let p = null; for (const q of parts) if (q.at < q.segs.length && (!p || q.segs[q.at] < p.segs[p.at])) p = q;
      if (!p) break;
      const S = p.segs, R = p.runs, a = S[p.at + 1], b = p.at + 2 < S.length ? S[p.at + 3] : R.length / RUN, base = p.row * ROW; p.at += 2;
      for (let i = a * RUN; i < b * RUN; i += RUN) {
        const t = R[i + 4]; if (lp !== p) { gl.uniform1i(this.uo, p.mo); lt = -1; lp = p; }
        if (t !== lt) { lt = t; gl.uniform1i(this.uc, base + p.pages[t * 3 + 2]); }
        this.play(R[i], base + R[i + 1], R[i + 2], R[i + 3], p.tex ? p.tex[R[i + 5]] : this.farmTex[p.k] || this.atlas);
      }
    }
    this.playEnd(); gl.uniform1i(this.uo, 0);
    return true;
  }
  upload() {
    const gl = this.gl, n = this.n + 2; this.room(0); this.U.fill(0, this.n * REC, n * REC);
    const rows = Math.ceil(n / ROW); this.dataTex(rows);
    if (this.U.length < rows * ROW * REC) { const u = new Uint32Array(rows * ROW * REC); u.set(this.U.subarray(0, n * REC)); this.U = u; }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, this.U); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0);
  }

  dataTex(rows) {
    const gl = this.gl, j = this.turn = (this.turn + 1) % 3; let d = this.data[j];
    gl.activeTexture(gl.TEXTURE1);
    if (!d || d.rows < rows) {
      if (d) gl.deleteTexture(d.t); d = this.data[j] = { t: this.tex(gl.NEAREST), rows: Math.max(32, rows * 1.5 | 0) };
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, ROW, d.rows);
    } else gl.bindTexture(gl.TEXTURE_2D, d.t);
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
  beginPath() { this.pn = this.sn = 0; this.open = false; this.owner = null; this.circ = null; }
  spread() { const c = this.circ; this.circ = null; this.round(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]); }   // 원 하나로만 기억하던 경로를 점으로 풂
  pt(x, y) {   // 화면 좌표 점. 바로 앞 점과 거의 같으면 버림
    const n = this.pn, i = this.ss[this.sn - 1];
    if (n > i) { const dx = x - this.px[n - 1], dy = y - this.py[n - 1]; if (dx * dx + dy * dy < 1e-4) return; }
    if (n === this.px.length) this.more();
    this.px[n] = x; this.py[n] = y; this.pn = n + 1;
  }
  moreS() { this.ss = Array.from(this.ss); this.sc = Array.from(this.sc); }
  more() { const g = (o, T) => { const q = new T(o.length * 2); q.set(o); return q; }; this.px = g(this.px, Float64Array); this.py = g(this.py, Float64Array); this.po = g(this.po, Int32Array); }
  start(x, y) {
    if (this.open && this.pn === this.ss[this.sn - 1] + 1 && !this.sc[this.sn - 1]) this.pn--, this.sn--;   // moveTo만 하고 만 조각은 버림
    if (this.sn === 4096 && this.K && this.ss === this.K.ss) this.moreS();
    this.ss[this.sn] = this.pn; this.sc[this.sn] = 0; this.sn++; this.open = true; this.pt(x, y); this.mx = x; this.my = y;
  }
  moveTo(x, y) { if (this.circ) this.spread(); const s = this.st; this.start(s.a * x + s.c * y + s.e, s.b * x + s.d * y + s.f); }
  lineTo(x, y) {
    if (this.circ) this.spread(); const s = this.st, X = s.a * x + s.c * y + s.e, Y = s.b * x + s.d * y + s.f, n = this.pn, k = this.sn - 1;
    if (!this.open) return this.start(X, Y);
    if (this.sc[k] !== 1 && n > this.ss[k] && n < this.px.length) {   // 대부분: 바로 점 추가
      const dx = X - this.px[n - 1], dy = Y - this.py[n - 1]; if (dx * dx + dy * dy >= 1e-4) { this.px[n] = X; this.py[n] = Y; this.pn = n + 1; return; }
    }
    this.cont(X, Y);
  }
  cont(X, Y) { if (this.sc[this.sn - 1] === 1) this.start(this.mx, this.my); const n = this.pn; this.pt(X, Y); if (n === this.pn && n === this.ss[this.sn - 1] + 1) this.sc[this.sn - 1] = 2; }   // 2 = 길이 0인 선 (둥근 끝이면 점으로 보임)
  closePath() { if (!this.circ && this.open && this.pn - this.ss[this.sn - 1] > 1) this.sc[this.sn - 1] = 1; }
  last() { if (this.sc[this.sn - 1] === 1) this.start(this.mx, this.my); }
  quadraticCurveTo(x1, y1, x2, y2) {
    if (this.circ) this.spread();
    const s = this.st, ax = s.a * x1 + s.c * y1 + s.e, ay = s.b * x1 + s.d * y1 + s.f, bx = s.a * x2 + s.c * y2 + s.e, by = s.b * x2 + s.d * y2 + s.f;
    if (!this.open) this.start(ax, ay); this.last();
    const x0 = this.px[this.pn - 1], y0 = this.py[this.pn - 1], n = Math.min(60, Math.ceil(Math.sqrt(Math.hypot(x0 - 2 * ax + bx, y0 - 2 * ay + by) / (4 * TOL))) || 1);
    let k = this.pn; if (k + n >= this.px.length) this.more();
    const X = this.px, Y = this.py, t = 1 / n, ex = (x0 - 2 * ax + bx) * t * t, ey = (y0 - 2 * ay + by) * t * t;   // 앞 점에서 조금씩 더해 가며(차분) 곡선 위의 점을 구함
    if (n > 1) {
      let dx = 2 * (ax - x0) * t + ex, dy = 2 * (ay - y0) * t + ey, x = x0, y = y0;
      for (let i = 1; i < n; i++) { x += dx; y += dy; dx += 2 * ex; dy += 2 * ey; X[k] = x; Y[k++] = y; }
      this.pn = k;
    }
    this.pt(bx, by);
  }
  // 닫힌 도형 하나를 한 번에 더함 (gfx/curve.js): ring = 다각형, loop = 각 변의 중점을 지나는 2차 곡선 고리
  sub(n) { if (this.circ) this.spread(); if (this.open && this.pn === this.ss[this.sn - 1] + 1 && !this.sc[this.sn - 1]) this.pn--, this.sn--; while (this.pn + n >= this.px.length) this.more(); if (this.sn === 4096 && this.K && this.ss === this.K.ss) this.moreS(); const k = this.pn; this.ss[this.sn] = k; this.sc[this.sn++] = 1; this.open = true; return k; }
  shut(k, i) { this.pn = k; this.mx = this.px[i]; this.my = this.py[i]; if (k - i < 2) this.sc[this.sn - 1] = 0; }
  ring(q) {
    const s = this.st, n = q.length, { a, b, c, d, e, f } = s, i0 = this.sub(n), X = this.px, Y = this.py; let k = i0, u = 1e9, v = 1e9;
    for (let i = 0; i < n; i++) { const p = q[i], x = a * p[0] + c * p[1] + e, y = b * p[0] + d * p[1] + f, dx = x - u, dy = y - v; if (dx * dx + dy * dy < 1e-4) continue; X[k] = u = x; Y[k++] = v = y; }
    this.shut(k, i0);
  }
  loop(q) {
    const s = this.st, n = q.length, { a, b, c, d, e, f } = s, i0 = this.sub(n * 8), z = q[n - 1]; let k = i0, X = this.px, Y = this.py;
    let ox = a * z[0] + c * z[1] + e, oy = b * z[0] + d * z[1] + f, p = q[0], x = a * p[0] + c * p[1] + e, y = b * p[0] + d * p[1] + f, sx = (ox + x) / 2, sy = (oy + y) / 2;   // (sx, sy) = 조각의 시작점
    for (let i = 1; i <= n; i++) {
      p = q[i < n ? i : 0]; const nx = a * p[0] + c * p[1] + e, ny = b * p[0] + d * p[1] + f, tx = (x + nx) / 2, ty = (y + ny) / 2, ex = sx - 2 * x + tx, ey = sy - 2 * y + ty, m2 = ex * ex + ey * ey;
      X[k] = sx; Y[k++] = sy;
      if (m2 > 16 * TOL * TOL) {
        const m = Math.min(60, Math.ceil(Math.sqrt(Math.sqrt(m2) / (4 * TOL)))), t = 1 / m, gx = ex * t * t, gy = ey * t * t; let dx = 2 * (x - sx) * t + gx, dy = 2 * (y - sy) * t + gy, u = sx, v = sy;
        if (k + m + n >= X.length) { this.more(); X = this.px; Y = this.py; }
        for (let j = 1; j < m; j++) { u += dx; v += dy; dx += 2 * gx; dy += 2 * gy; X[k] = u; Y[k++] = v; }
      }
      sx = tx; sy = ty; x = nx; y = ny;
    }
    this.shut(k, i0);
  }
  bezierCurveTo(x1, y1, x2, y2, x3, y3) {
    if (this.circ) this.spread();
    const s = this.st, ax = s.a * x1 + s.c * y1 + s.e, ay = s.b * x1 + s.d * y1 + s.f, bx = s.a * x2 + s.c * y2 + s.e, by = s.b * x2 + s.d * y2 + s.f, cx = s.a * x3 + s.c * y3 + s.e, cy = s.b * x3 + s.d * y3 + s.f;
    if (!this.open) this.start(ax, ay); this.last();
    const x0 = this.px[this.pn - 1], y0 = this.py[this.pn - 1], m = Math.max(Math.hypot(x0 - 2 * ax + bx, y0 - 2 * ay + by), Math.hypot(ax - 2 * bx + cx, ay - 2 * by + cy)), n = Math.min(80, Math.ceil(Math.sqrt(0.75 * m / TOL)) || 1);
    for (let i = 1; i < n; i++) { const t = i / n, u = 1 - t, p = u * u * u, q = 3 * u * u * t, r = 3 * u * t * t, w = t * t * t; this.pt(p * x0 + q * ax + r * bx + w * cx, p * y0 + q * ay + r * by + w * cy); }
    this.pt(cx, cy);
  }
  arc(x, y, r, a, b, ccw) { this.ellipse(x, y, r, r, 0, a, b, ccw); }
  ellipse(x, y, rx, ry, rot, a, b, ccw = false) {
    if (this.circ) this.spread();
    let d = b - a;
    if (!ccw) { if (d >= TAU) d = TAU; else { d %= TAU; if (d < 0) d += TAU; } } else if (d <= -TAU) d = -TAU; else { d %= TAU; if (d > 0) d -= TAU; }
    const s = this.st, cr = Math.cos(rot), sr = Math.sin(rot), ux = (s.a * cr + s.c * sr) * rx, uy = (s.b * cr + s.d * sr) * rx, vx = (s.c * cr - s.a * sr) * ry, vy = (s.d * cr - s.b * sr) * ry, ox = s.a * x + s.c * y + s.e, oy = s.b * x + s.d * y + s.f;
    if (!this.sn && Math.abs(d) >= TAU - 1e-9) {
      const l = ux * ux + uy * uy, r = Math.sqrt(l);
      if (r > 1 && Math.abs(l - vx * vx - vy * vy) < 0.002 * l && Math.abs(ux * vx + uy * vy) < 0.002 * l) { this.circ = [ox, oy, ux, uy, vx, vy, a, d]; this.cx = ox; this.cy = oy; this.cr = r; return; }
    }
    this.round(ox, oy, ux, uy, vx, vy, a, d);
  }
  round(ox, oy, ux, uy, vx, vy, a, d) {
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
    this.paint(col);
  }
  paint(col) {
    if (this.circ) { this.room(1); this.put(DISC, this.cx, this.cy, this.cr + 0.5, 0, this.cr, col); return; }
    if (this.K) { this.room(this.pn * 4 + this.sn * 4 + 8); if (this.kon()) return this.paintK(col); }
    if (this.sn > 1 && this.tangled()) { this.exact(col, this.mixed ? 4 : 5); return; }
    const sh = this.sn > 1 && this.pn <= 160 && this.shared();
    for (let i = 0; i < this.sn; i++) { const a = this.ss[i], n = this.len(i); if (n > 2) { if (sh) this.facet(a, n, col); else this.poly(this.px, this.py, a, n, col); } }
  }
  paintK(col) {
    const K = this.K, x = K.x, pn = this.pn, sn = this.sn, solid = this.ca >= 0.999 ? 1 : 0; let i = 0, l = -1;
    for (;;) {
      this.n = x.fill(pn, sn, this.U.byteOffset, this.n, this.st.mk, col, solid, i, l); const t = x.stat_(); if (!t) return;
      i = x.cur_(); l = -1;
      if (t === 4) { if (this.inMask) this.fail = true; else this.exact(col, i === 2 ? 4 : 5); return; }
      if (t === 2) { const T = Uint16Array.from(new Uint16Array(K.mem.buffer, x.wantT(), x.wantL())), Q = toStrips(T); new Uint16Array(K.mem.buffer, x.wantQ(Q.length), Q.length).set(Q); new Uint8Array(K.mem.buffer, x.wantK(), Q.length).set(T.k); continue; }
      const a = this.ss[i], n = this.len(i);
      if (t === 1) { const q = new Array(n * 2); for (let j = 0; j < n; j++) { q[j * 2] = this.px[a + j]; q[j * 2 + 1] = this.py[a + j]; } const T = earcut(q); this.stats.ear++; if (T.length <= K.tmp.length) { K.tmp.set(T); l = T.length; continue; } }
      if (this.inMask) { this.fail = true; return; }   // 스스로 꼬인 모양
      this.exact1(this.px, this.py, a, n, col); this.room(pn * 4 + sn * 4 + 8); if (!this.kon()) { for (i++; i < sn; i++) { const m = this.len(i); if (m > 2) this.poly(this.px, this.py, this.ss[i], m, col); } return; }
      if (++i >= sn) return;
    }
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
    const g = this.ar > 0 ? 1 : -1, PO = this.po;
    for (let i = 0; i < n; i++) {
      const o = a + (i + n - 1) % n, p = a + i, q = a + (i + 1) % n, x = X[p], y = Y[p], ax = x - X[o], ay = y - Y[o], bx = X[q] - x, by = Y[q] - y, l = Math.hypot(ax, ay) || 1, m = Math.hypot(bx, by) || 1;
      const ux = ay / l * g, uy = -ax / l * g, wx = by / m * g, wy = -bx / m * g, s = F[o] ? 0 : 0.5, t = F[p] ? 0 : 0.5, d = ux * wx + uy * wy, e = Math.max(0.15, 1 - d * d), c0 = (s - t * d) / e, c1 = (t - s * d) / e;
      PO[i] = pack(c0 * ux + c1 * wx, c0 * uy + c1 * wy);
    }
    this.zig(X, Y, a, n, col, F);
  }
  // 볼록 다각형을 0, 1, n-1, 2, n-2… 순서의 띠로. 각 점의 벌어짐은 po에 미리. F = 옅게 하지 않을 변 표시
  zig(X, Y, a, n, col, F) {
    this.room(n + 2); const PO = this.po, U = this.U, mk = this.st.mk; let l = 0, r = n, k = this.n * REC; this.n += n + 2;
    this.raw4(k, X[a], Y[a], F && F[a] ? INN1 : TRI1, HALF, PO[0], col); k += REC;
    for (let i = 0, j = 0; i < n; i++, k += REC) {
      // j → 띠에서 두 칸 뒤 점까지가 다각형의 변 하나
      const w = i >= n - 1 ? 0 : F && F[a + (i & 1 ? j : (j || n) - 1)] ? INN1 : TRI1; let x = X[a + j] * 32 + 262144.5 | 0, y = Y[a + j] * 32 + 262144.5 | 0;
      if (x < 0) x = 0; else if (x > 524287) x = 524287; if (y < 0) y = 0; else if (y > 524287) y = 524287;
      U[k] = x | w | mk; U[k + 1] = y | HALF; U[k + 2] = PO[j]; U[k + 3] = col;
      j = i & 1 ? --r : ++l;
    }
    U[k] = U[k - 4]; U[k + 1] = U[k - 3]; U[k + 2] = U[k - 2]; U[k + 3] = col;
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
    const s = this.n, c = this.st.clip;
    for (let i = 0; i < this.sn; i++) { const n = this.len(i); if (n > 2) this.raw(X, Y, this.ss[i], n, kind === 4); }
    this.push(kind, s, this.n - s, c);
    const s2 = this.n; this.quad(x0 - 1, y0 - 1, x1 + 1, y1 + 1, col); this.push(6, s2, 2, c); this.run0 = this.n;
    for (let i = 0; i < this.sn; i++) { const n = this.len(i); if (n > 2) this.hem(X, Y, this.ss[i], n, col); }
  }
  quad(x0, y0, x1, y1, col) { this.room(4); this.put(INNER, x0, y0, 0, 0, 0.5, col); this.put(INNER, x1, y0, 0, 0, 0.5, col); this.put(NONE, x0, y1, 0, 0, 0.5, col); this.put(NONE, x1, y1, 0, 0, 0.5, col); }
  // 가장자리 처리 없는 다각형 (스텐실용). fan이면 오목해도 그대로 띠로: 띠의 삼각형이 번갈아 뒤집혀 있어 도는 횟수를 세면 원래 모양이 됨
  raw(X, Y, a, n, fan) {
    if (!fan && !this.convex(X, Y, a, n)) { const T = this.tris(X, Y, a, n); if (!this.bad) return this.strips(X, Y, a, T, 0, false); }
    this.room(n); let l = 0, r = n;
    for (let i = 0, j = 0; i < n; i++) { this.put(i > n - 3 ? NONE : i & 1 ? INNER2 : INNER, X[a + j], Y[a + j], 0, 0, 0.5, 0); j = i & 1 ? --r : ++l; }
  }
  // 나눠 둔 삼각형들을 띠로 이어서 기록. ins면 ox·oy만큼 안쪽으로
  strips(X, Y, a, T, col, ins) {
    if (!T.s && (T.used = (T.used || 0) + 1) < 4) {   // 한두 번 쓰고 말 모양이면 띠로 잇는 계산이 더 비쌈 → 삼각형 그대로
      const PO = this.po; this.room(T.length); let k = this.n * REC; this.n += T.length;
      for (let i = 0; i < T.length; i++) { const j = T[i]; this.raw4(k, X[a + j], Y[a + j], i % 3 ? 0 : INN1, HALF, ins ? PO[j] : 0, col); k += REC; }
      return;
    }
    const Q = T.s || (T.s = toStrips(T)), K = T.k, n = Q.length, PO = this.po; this.room(n); let k = this.n * REC; this.n += n;
    for (let i = 0; i < n; i++) { const j = Q[i]; this.raw4(k, X[a + j], Y[a + j], K[i] << 19, HALF, ins ? PO[j] : 0, col); k += REC; }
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
    this.bad = false;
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
    if (!this.convex(X, Y, a, n)) { T = this.tris(X, Y, a, n); if (this.bad) { if (this.inMask) this.fail = true; else this.exact1(X, Y, a, n, col); return; } }
    if (this.ar === 0) return;
    this.lean(X, Y, a, n);
    if (!T) return this.zig(X, Y, a, n, col, null);
    this.edges(X, Y, a, n, col); this.strips(X, Y, a, T, col, true);
  }
  // 점마다 바깥으로 반 픽셀 벌어질 양(po). 바깥쪽은 면적 부호(this.ar)로
  lean(X, Y, a, n) {
    const s = this.ar > 0 ? 0.5 : -0.5, PO = this.po;
    let px = X[a + n - 1], py = Y[a + n - 1], x = X[a], y = Y[a], dx = x - px, dy = y - py, l = Math.sqrt(dx * dx + dy * dy) || 1, ux = dy / l, uy = -dx / l;   // 바깥쪽 법선 (면적 > 0일 때)
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? a + i + 1 : a, nx = X[j], ny = Y[j]; dx = nx - x; dy = ny - y; l = Math.sqrt(dx * dx + dy * dy) || 1;
      const wx = dy / l, wy = -dx / l, d = 1 + ux * wx + uy * wy, g = s / (d < 0.3 ? 0.3 : d); PO[i] = pack((ux + wx) * g, (uy + wy) * g);
      x = nx; y = ny; ux = wx; uy = wy;
    }
  }
  edges(X, Y, a, n, col) { const PO = this.po;
    this.room(n + 1); let k = this.n * REC; this.n += n + 1; for (let i = 0; i <= n; i++, k += REC) { const j = i < n ? i : 0; this.raw4(k, X[a + j], Y[a + j], i < n ? EDG1 : 0, HALF, PO[j], col); }
  }
  hem(X, Y, a, n, col) { if (this.ca > 0.99) { this.convex(X, Y, a, n); this.lean(X, Y, a, n); this.edges(X, Y, a, n, col); } }   // 스텐실로 칠한 면은 가장자리가 딱딱하므로 옅은 테두리를 덧댐
  exact1(X, Y, a, n, col) {   // 스스로 꼬인 다각형 하나
    this.stats.exact++; this.cut(); const s = this.n, c = this.st.clip; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = a; i < a + n; i++) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; }
    this.raw(X, Y, a, n, true); this.push(4, s, this.n - s, c);
    const s2 = this.n; this.quad(x0 - 1, y0 - 1, x1 + 1, y1 + 1, col); this.push(6, s2, 2, c); this.run0 = this.n; this.hem(X, Y, a, n, col);
  }
  fillRect(x, y, w, h) {
    const s = this.st, col = this.color(s.fill), X = this.rx, Y = this.ry; if (this.ca <= 0.002 || !w || !h) return;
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
    const K = this.K && !s.dash;
    if (!sim && K) { hw = s.lw / 2; this.fr = 0.5 / sc; this.M = s; } else if (!sim) {
      const n = this.pn; if (!this.qx || this.qx.length < n) { this.qx = new Float64Array(n * 2); this.qy = new Float64Array(n * 2); }
      for (let i = 0; i < n; i++) { const x = X[i] - s.e, y = Y[i] - s.f; this.qx[i] = (s.d * x - s.c * y) / det; this.qy[i] = (s.a * y - s.b * x) / det; }
      X = this.qx; Y = this.qy; hw = s.lw / 2; this.fr = 0.5 / sc; this.M = s;
    }
    const f = this.fr; this.wo = hw + f; this.wi = Math.max(0, hw - f);
    if (hw < f) { const w = this.M ? hw * sc : hw; col = fade(col, 2 * w / ((w + 0.5) * (w + 0.5))); }   // 1픽셀보다 가는 선은 옅게
    this.col = col; this.hw = hw; this.wd = this.M ? hw * sc : hw;
    if (this.circ) {   // 원 테두리는 고리 하나로
      if (!this.M && !s.dash && this.cr < 90) { this.room(1); this.put(DISC, this.cx, this.cy, this.cr + hw + 0.5, 0, hw, col); return; }
      this.spread(); if (this.M) return this.stroke();
    }
    X = this.M ? this.qx : this.px; Y = this.M ? this.qy : this.py;
    const ch = this.wd / (this.wd + TOL); this.jd = Math.max(0.3, 2 * ch * ch - 1);   // 꺾임이 이보다 완만하면(cos) 둥근 이음새를 따로 안 만들어도 차이가 TOL 픽셀 이하
    if (K) {
      this.room(this.pn * 6 + this.sn * 10 + 8);
      if (this.kon()) { this.n = this.K.x.stroke(this.pn, this.sn, this.U.byteOffset, this.n, s.mk, col, s.cap === 'round' ? 1 : s.cap === 'square' ? 2 : 0, s.join === 'round' ? 1 : s.join === 'miter' ? 0 : 2, s.ml, hw, this.wo, this.wd, this.jd, f, sim ? 0 : 1, s.a, s.b, s.c, s.d, s.e, s.f); return; }
      if (this.M) { const n = this.pn; if (!this.qx || this.qx.length < n) { this.qx = new Float64Array(n * 2); this.qy = new Float64Array(n * 2); } for (let i = 0; i < n; i++) { const x = this.px[i] - s.e, y = this.py[i] - s.f; this.qx[i] = (s.d * x - s.c * y) / det; this.qy[i] = (s.a * y - s.b * x) / det; } X = this.qx; Y = this.qy; }
    }
    for (let i = 0; i < this.sn; i++) {
      const a = this.ss[i], c = this.sc[i], n = c === 1 ? this.len(i) : (i + 1 < this.sn ? this.ss[i + 1] : this.pn) - a;
      if (n < 2) { if (c === 2 && s.cap === 'round') { this.room(2); if (this.M) this.skew(DISC, X[a], Y[a], this.wo, 0, 0); else this.put(DISC, X[a], Y[a], hw + 0.5, 0, hw, col); } continue; }
      if (s.dash) this.dashed(X, Y, a, n, c === 1, this.M ? 1 : sc); else this.line(X, Y, a, n, c === 1 && n > 2);
    }
  }
  dashed(X, Y, a, n, closed, k) {
    const D = this.st.dash; let j = 0, left = D[0] * k, on = true, m = 1, sum = 0; for (const d of D) sum += d; if (!(sum > 0)) return this.line(X, Y, a, n, closed);
    if (this.kx.length < n + 4) { this.kx = new Float64Array(n * 2); this.ky = new Float64Array(n * 2); }
    const qx = this.kx, qy = this.ky; qx[0] = X[a]; qy[0] = Y[a];
    for (let i = 1; i < n + (closed ? 1 : 0); i++) {
      let x = X[a + i - 1], y = Y[a + i - 1]; const X1 = X[a + i % n], Y1 = Y[a + i % n]; let L = Math.hypot(X1 - x, Y1 - y);
      if (L < 1e-9) continue;
      const ux = (X1 - x) / L, uy = (Y1 - y) / L;
      while (L > left) { x += ux * left; y += uy * left; L -= left; if (on) { qx[m] = x; qy[m++] = y; this.line(qx, qy, 0, m, false); } on = !on; j = (j + 1) % D.length; left = D[j] * k; qx[0] = x; qy[0] = y; m = 1; }
      left -= L; if (on) { qx[m] = X1; qy[m++] = Y1; }
    }
    if (on && m > 1) this.line(qx, qy, 0, m, false);
  }
  // 선 하나: 점마다 기록 하나. 급하게 꺾인 곳은 끊고 이음새를 따로
  line(X, Y, a, n, closed) {
    if (this.M) return this.lineM(X, Y, a, n, closed);
    const st = this.st, c = this.col, h = this.hw, wo = this.wo, jd = this.jd, ha = SEG1 | st.mk, hb = Math.min(8191, h * 64 + 0.5 | 0) << 19; this.room(n * 4 + 8); const U = this.U;
    let x = X[a], y = Y[a], x1 = X[a + 1], y1 = Y[a + 1], l = Math.sqrt((x1 - x) * (x1 - x) + (y1 - y) * (y1 - y)) || 1e-9, dx = (x1 - x) / l, dy = (y1 - y) / l, fx = 0, fy = 0;
    if (closed) {   // 첫 점: 완만하면 시작과 끝이 같은 벌어짐을 쓰고, 급하면 이음새는 마지막에
      const px = X[a + n - 1], py = Y[a + n - 1], q = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py)) || 1e-9, ex = (x - px) / q, ey = (y - py) / q, d = dx * ex + dy * ey;
      if (d > jd) { const g = wo / (1 + d); fx = -(dy + ey) * g; fy = (dx + ex) * g; this.put(SEG, x, y, fx, fy, h, c); } else this.put(SEG, x, y, -dy * wo, dx * wo, h, c);
    } else if (st.cap === 'round') { this.put(CAP, x, y, -dx * wo, -dy * wo, h, c); this.put(SEG, x, y, -dy * wo, dx * wo, h, c); }
    else { const e = st.cap === 'square' ? h : 0; this.put(HEAD, x - dx * (e + 0.5), y - dy * (e + 0.5), -dy * wo, dx * wo, h, c); this.put(SEG, x - dx * (e - 0.5), y - dy * (e - 0.5), -dy * wo, dx * wo, h, c); }
    const m = closed ? n : n - 1;
    for (let i = 1; i < m; i++) {
      x = x1; y = y1; const j = i + 1 < n ? a + i + 1 : a; x1 = X[j]; y1 = Y[j]; let ex = x1 - x, ey = y1 - y; l = Math.sqrt(ex * ex + ey * ey) || 1e-9; ex /= l; ey /= l;
      const d = dx * ex + dy * ey;
      if (d > jd) {   // 대부분: put을 풀어 씀
        const g = wo / (1 + d) * 128, k = this.n++ * REC; let p = x * 32 + 262144.5 | 0, q = y * 32 + 262144.5 | 0;
        if (p < 0) p = 0; else if (p > 524287) p = 524287; if (q < 0) q = 0; else if (q > 524287) q = 524287;
        U[k] = p | ha; U[k + 1] = q | hb; U[k + 2] = (65536.5 - (dy + ey) * g | 0) & 65535 | (65536.5 + (dx + ex) * g | 0) << 16; U[k + 3] = c;
      }
      else { this.put(NONE, x, y, -dy * wo, dx * wo, h, c); this.bend(x, y, dx, dy, ex, ey, d); this.put(SEG, x, y, -ey * wo, ex * wo, h, c); }
      dx = ex; dy = ey;
    }
    x = x1; y = y1;
    if (closed) {
      if (fx || fy) { this.put(NONE, x, y, fx, fy, h, c); return; }
      this.put(NONE, x, y, -dy * wo, dx * wo, h, c); let ex = X[a + 1] - x, ey = Y[a + 1] - y; l = Math.sqrt(ex * ex + ey * ey) || 1e-9; ex /= l; ey /= l; this.bend(x, y, dx, dy, ex, ey, dx * ex + dy * ey);
    } else if (st.cap === 'round') { this.put(NONE, x, y, -dy * wo, dx * wo, h, c); this.put(CAP, x, y, dx * wo, dy * wo, h, c); }
    else { const e = st.cap === 'square' ? h : 0; this.put(TAIL, x + dx * (e - 0.5), y + dy * (e - 0.5), -dy * wo, dx * wo, h, c); this.put(NONE, x + dx * (e + 0.5), y + dy * (e + 0.5), -dy * wo, dx * wo, h, c); }
  }
  // 급하게 꺾인 곳의 바깥쪽 이음새. d = 두 방향의 cos
  bend(x, y, dx, dy, ex, ey, d) {
    const s = this.st, side = dx * ey - dy * ex > 0 ? -1 : 1, wo = this.wo, h = this.hw, c = this.col; let mx = -(dy + ey) * side, my = (dx + ex) * side; const l = Math.sqrt(mx * mx + my * my), k = l / 2;   // k = 꺾인 각 절반의 cos
    if (s.join === 'round') {
      if (k < 0.3) this.put(CAP, x, y, (dx - ex) / 2 / Math.sqrt(1 - k * k) * wo, (dy - ey) / 2 / Math.sqrt(1 - k * k) * wo, h, c);   // 거의 되돌아감: 반원
      else { const g = wo / k / l; this.put(KITE, x, y, mx * g, my * g, h, c); }
    } else if (s.join === 'miter' && k * s.ml >= 1) { const g = wo / k / l; this.put(MITER, x, y, mx * g, my * g, h, c); }
    else if (k > 0.02) { const g = wo * k / l; this.put(BEVEL, x, y, mx * g, my * g, h, c); }
  }
  // ---- 가로세로 배율이 다른 선: 방향과 굵기는 원래 좌표에서 구하고, 점과 벌어짐만 화면으로 옮김 ----
  at(t, x, y, ox, oy) { const M = this.M; this.put(t, M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f, M.a * ox + M.c * oy, M.b * ox + M.d * oy, this.wd, this.col); }
  skew(t, x, y, ox, oy, c) { this.at(t | SKEW, x, y, ox, oy); const w = this.wd; this.wd = c * 64; this.at(NONE, x, y, -oy, ox); this.wd = w; }   // 다음 기록에 옆 방향과 꺾인 각
  lineM(X, Y, a, n, closed) {
    const s = this.st, f = this.fr, wo = this.wo; this.room(n * 5 + 10);
    let x = X[a], y = Y[a], x1 = X[a + 1], y1 = Y[a + 1], l = Math.hypot(x1 - x, y1 - y) || 1e-9, dx = (x1 - x) / l, dy = (y1 - y) / l;
    const sq = s.cap === 'square' ? this.hw : 0, rd = s.cap === 'round';
    if (closed) this.at(SEG, x, y, -dy * wo, dx * wo);
    else if (rd) { this.skew(CAP, x, y, -dx * wo, -dy * wo, 0); this.at(SEG, x, y, -dy * wo, dx * wo); }
    else { this.at(HEAD, x - dx * (sq + f), y - dy * (sq + f), -dy * wo, dx * wo); this.at(SEG, x - dx * (sq - f), y - dy * (sq - f), -dy * wo, dx * wo); }
    for (let i = 1, m = closed ? n + 1 : n - 1; i < m; i++) {
      x = x1; y = y1; const j = a + (i + 1) % n; x1 = X[j]; y1 = Y[j]; let ex = x1 - x, ey = y1 - y; l = Math.hypot(ex, ey) || 1e-9; ex /= l; ey /= l;
      const d = dx * ex + dy * ey, end = closed && i === n;
      if (d > this.jd) { const g = wo / (1 + d); this.at(end ? NONE : SEG, x, y, -(dy + ey) * g, (dx + ex) * g); }
      else {
        this.at(NONE, x, y, -dy * wo, dx * wo); const side = dx * ey - dy * ex > 0 ? -1 : 1; let mx = -(dy + ey) * side, my = (dx + ex) * side; const L = Math.hypot(mx, my) || 1e-9, k = L / 2;
        if (s.join === 'round') { if (k < 0.3) { const g = wo / 2 / Math.sqrt(1 - k * k); this.skew(CAP, x, y, (dx - ex) * g, (dy - ey) * g, 0); } else this.skew(KITE, x, y, mx * wo / k / L, my * wo / k / L, k); }
        else if (s.join === 'miter' && k * s.ml >= 1) this.skew(MITER, x, y, mx * wo / k / L, my * wo / k / L, k);
        else if (k > 0.02) this.skew(BEVEL, x, y, mx * wo * k / L, my * wo * k / L, k);
        if (!end) this.at(SEG, x, y, -ey * wo, ex * wo);
      }
      dx = ex; dy = ey;
    }
    if (closed) return;
    x = x1; y = y1;
    if (rd) { this.at(NONE, x, y, -dy * wo, dx * wo); this.skew(CAP, x, y, dx * wo, dy * wo, 0); }
    else { this.at(TAIL, x + dx * (sq - f), y + dy * (sq - f), -dy * wo, dx * wo); this.at(NONE, x + dx * (sq + f), y + dy * (sq + f), -dy * wo, dx * wo); }
  }

  // ---- 잘라내기 ----
  clip(p) {
    if (p instanceof GLPath) this.use(p);
    if (!this.st.mk && !this.st.clip && this.cover()) return;
    if (this.circ) this.spread(); this.cut(); const s = this.st, pts = [];
    if (!s.clip && (this.nextClip > CLIP_MAX - 3 || this.dirty)) { this.push(7, 0, 0, 0); this.nextClip = 1; this.dirty = false; }   // 번호를 다 쓰면 비우고 처음부터 (겹친 clip용으로 조금 남김)
    for (let i = 0; i < this.sn; i++) { const n = this.len(i); if (n > 2) pts.push([this.ss[i], n]); }
    const id = Math.min(CLIP_MAX, this.nextClip++), g = { parent: s.clip, up: s.clipG };
    if (s.clip) { g.X = this.px.slice(0, this.pn); g.Y = this.py.slice(0, this.pn); g.pts = pts; this.reclip(g.X, g.Y, pts, s.clip, id); }
    else { const st = this.n; for (const [a, n] of pts) this.raw(this.px, this.py, a, n, false); if (this.n > st) this.push(1, st, this.n - st, id); }
    s.clip = id; s.clipG = g; this.run0 = this.n;
  }
  // 모양 안에서 clip 번호가 from인 곳만 to로
  reclip(X, Y, pts, from, to) {
    const st = this.n; for (const [a, n] of pts) this.raw(X, Y, a, n, false);
    const c = this.n - st; if (c) { this.push(5, st, c, from); this.push(2, st, c, to); this.push(3, st, c, 0); } this.run0 = this.n;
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
    this.room(3); const k = (s.alpha * 255 + 0.5) | 0, col = (k * 0x01010101) >>> 0, a = 128 / q.w, b = 128 / q.h, x = s.a * dx + s.c * dy + s.e, y = s.b * dx + s.d * dy + s.f;   // 그림 위치는 16384 = 1 (벌어짐 단위 1/128을 빌려 씀)
    this.put(IMG, x, y, (q.x + sx) * a, (q.y + sy) * b, 0, col); this.put(NONE, x + s.a * dw, y + s.b * dw, (q.x + sx + sw) * a, (q.y + sy + sh) * b, 0, col); this.put(NONE, x + s.c * dh, y + s.d * dh, 0, 0, 0, col);
    if (q.t !== this.atlas) { this.cut(); this.curTex = this.atlas; }
  }
}
function fade(c, k) { return (((c >>> 24) * k + 0.5) << 24 | ((c >>> 16 & 255) * k + 0.5) << 16 | ((c >>> 8 & 255) * k + 0.5) << 8 | ((c & 255) * k + 0.5)) >>> 0; }
// 삼각형 목록을 앞뒤로 두 점씩 나눠 쓰는 띠로 이음 (점 기록 수가 절반 아래로). T.k = 그 점에서 시작하는 삼각형이 있으면 INNER
function toStrips(T) {
  const m = T.length / 3, E = new Map(), used = new Uint8Array(m), Q = [], K = [], key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (let i = 0; i < m * 3; i++) { const k = key(T[i], T[i % 3 === 2 ? i - 2 : i + 1]), l = E.get(k); if (l) l.push(i / 3 | 0); else E.set(k, [i / 3 | 0]); }
  const next = (a, b, mark) => { for (const t of E.get(key(a, b)) || []) if (!used[t] && !mark.has(t)) { mark.add(t); for (let j = 0; j < 3; j++) { const v = T[t * 3 + j]; if (v !== a && v !== b) return v; } } return -1; };
  for (let t = 0; t < m; t++) while (!used[t]) {
    let best = null, bm = null;
    for (let r = 0; r < 6; r++) {   // 시작 삼각형을 여섯 방향으로 놓아 보고 가장 긴 띠를 고름. 앞쪽으로도 늘림
      const i = r % 3, j = r < 3 ? 1 : 2, S = [T[t * 3 + i], T[t * 3 + (i + j) % 3], T[t * 3 + (i + 3 - j) % 3]], M = new Set([t]);
      for (let v; (v = next(S[S.length - 2], S[S.length - 1], M)) >= 0;) S.push(v);
      for (let v; (v = next(S[1], S[0], M)) >= 0;) S.unshift(v);
      if (!best || S.length > best.length) { best = S; bm = M; }
    }
    for (const u of bm) used[u] = 1;
    best.forEach((v, i) => { Q.push(v); K.push(i < best.length - 2 ? INNER : NONE); });
  }
  T.k = Uint8Array.from(K); return Uint16Array.from(Q);
}
