// GL2D의 도형 계산을 웹어셈블리로. fill·stroke는 칠하기·선만, run은 적어 둔 명령 묶음(gfx/Tape.js)을 통째로 읽어 경로 만들기부터 전부.
// 계산은 src/gfx/GL2D.js의 같은 이름 함수와 한 글자도 다르지 않은 결과를 내야 함 (비교: tools/kernel/check.mjs, tools/tape-check/check.mjs)
// 빌드: node tools/kernel/build.mjs → src/gfx/kernel.js
#include <wasm_simd128.h>
typedef unsigned int u32; typedef unsigned short u16; typedef unsigned char u8;
#define EXP(n) __attribute__((export_name(#n)))
#define CAP 16384
#define SCAP 4096
#define VCAP (1 << 18)
enum { NONE, SEG, TRI, INNER, INNER2, CAPR, DISC, IMG, EDGE, HEAD, TAIL, KITE, MITER, BEVEL, SKEW = 16 };
#define HALF (32u << 19)
static double px[CAP], py[CAP], qx[CAP], qy[CAP], dash[32];
static int ss[SCAP], sc[SCAP];
static u32 po[CAP], V[VCAP];
static u8 sf[160];
static int ea[320];
static double bb[SCAP][5];
extern u8 __heap_base;
EXP(at) void *at(int i) { switch (i) { case 0: return px; case 1: return py; case 2: return ss; case 3: return sc; case 4: return po; case 5: return V; case 6: return dash; default: return &__heap_base; } }

static u32 *U; static int N; static u32 MK, COL;
static inline double rt(double x) { return __builtin_sqrt(x); }
static inline double ab(double x) { return __builtin_fabs(x); }
static inline u32 pack(double x, double y) {
  v128_t v = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_add(wasm_f64x2_mul(wasm_f64x2_make(x, y), wasm_f64x2_const_splat(128)), wasm_f64x2_const_splat(65536.5)));
  return (u32)wasm_i32x4_extract_lane(wasm_i8x16_shuffle(v, v, 0, 1, 4, 5, 0, 1, 4, 5, 0, 1, 4, 5, 0, 1, 4, 5), 0);
}
static inline void raw4(double x, double y, u32 a, u32 b, u32 o) {
  v128_t v = wasm_i32x4_trunc_sat_f64x2_zero(wasm_f64x2_add(wasm_f64x2_mul(wasm_f64x2_make(x, y), wasm_f64x2_const_splat(32)), wasm_f64x2_const_splat(262144.5)));
  v = wasm_i32x4_min(wasm_i32x4_max(v, wasm_i32x4_const_splat(0)), wasm_i32x4_const_splat(524287));
  wasm_v128_store(U + 4 * (u32)N++, wasm_v128_or(v, wasm_i32x4_make(a | MK, b, o, COL)));
}
static inline u32 hb(double h) { int H = (int)(h * 64 + 0.5); return (u32)(H > 8191 ? 8191 : H) << 19; }
static inline void put(int t, double x, double y, double ox, double oy, double h) { raw4(x, y, (u32)t << 19, hb(h), pack(ox, oy)); }

// ---- 오목한 다각형 나누기를 기억해 둔 것 ----
#define TN 600
typedef struct { int g, used, tl, sl; u16 *T, *Q; u8 *K; } Topo;
typedef struct { int n; Topo *t[12]; } List;
static List L[TN + 1];
static u32 heap;           // 다음 빈자리 (기록 버퍼보다 앞쪽에 따로 잡아 둔 곳)
static u32 heapEnd;
static u16 tmp[3 * TN + 8];
EXP(tmpAt) u16 *tmpAt(void) { return tmp; }
EXP(setHeap) void setHeap(u32 a, u32 b) { heap = (a + 7) & ~7u; heapEnd = b; for (int i = 0; i <= TN; i++) L[i].n = 0; }
static void *take(u32 n) { u32 p = heap; if (p + n + 8 > heapEnd) return 0; heap = (p + n + 7) & ~7u; return (void *)p; }

static double AR;
static int convex(const double *X, const double *Y, int n) {
  double s = 0, x0 = X[n - 1], y0 = Y[n - 1], dx = x0 - X[n - 2], dy = y0 - Y[n - 2], sx = dx; int pos = 0, neg = 0, turn = 0;
  for (int i = 0; i < n; i++) {
    double x = X[i], y = Y[i], ex = x - x0, ey = y - y0, c = dx * ey - dy * ex;
    if (c > 1e-3) pos = 1; else if (c < -1e-3) neg = 1; else if (dx * ex + dy * ey < 0) turn = 9;
    if (ex != 0) { if ((ex > 0) != (sx > 0)) turn++; sx = ex; }
    s += x0 * y - x * y0; dx = ex; dy = ey; x0 = x; y0 = y;
  }
  AR = s / 2;
  return !(pos && neg) && turn < 4;
}
static int fits(Topo *t, const u16 *T, int tl, const double *X, const double *Y, double s, double A) {
  double sum = 0;
  for (int i = 0; i < tl; i += 3) {
    int p = T[i], q = T[i + 1], r = T[i + 2]; double c = ((X[q] - X[p]) * (Y[r] - Y[p]) - (Y[q] - Y[p]) * (X[r] - X[p])) * s * (t->g ? t->g : 1);
    if (c < -0.12) { if (i == 0 && !t->g) { t->g = -1; i = -3; sum = 0; continue; } return 0; }
    sum += c;
  }
  return ab(sum / 2 - A) < 0.3 + A * 0.002;
}
static int stat, cur; static Topo *want;
EXP(stat_) int stat_(void) { return stat; }
EXP(cur_) int cur_(void) { return cur; }
EXP(wantT) u16 *wantT(void) { return want->T; }
EXP(wantL) int wantL(void) { return want->tl; }
EXP(wantQ) u16 *wantQ(int l) { want->sl = l; return want->Q; }
EXP(wantK) u8 *wantK(void) { return want->K; }
static Topo *find(const double *X, const double *Y, int n) {
  if (n > TN) return 0;
  double s = AR > 0 ? 1 : -1, A = ab(AR); List *l = &L[n];
  for (int j = 0; j < l->n; j++) { Topo *t = l->t[j]; if (fits(t, t->T, t->tl, X, Y, s, A)) { if (j) { l->t[j] = l->t[j - 1]; l->t[j - 1] = t; } return t; } }
  return 0;
}
// 새로 나눈 것(tmp, len)을 외워 둠. 안 맞으면 0
static Topo *learn(const double *X, const double *Y, int n, int len) {
  if (n > TN || len > 3 * TN) return 0;
  double s = AR > 0 ? 1 : -1, A = ab(AR); List *l = &L[n]; Topo k = { 0 };
  if (!fits(&k, tmp, len, X, Y, s, A)) return 0;
  Topo *t;
  if (l->n < 12) { u8 *m = take(sizeof(Topo) + 15 * n); if (!m) { if (!l->n) return 0; t = l->t[--l->n]; } else { t = (Topo *)m; t->T = (u16 *)(m + sizeof(Topo)); t->Q = t->T + 3 * n; t->K = (u8 *)(t->Q + 3 * n); } }
  else t = l->t[--l->n];
  for (int i = l->n++; i > 0; i--) l->t[i] = l->t[i - 1];
  l->t[0] = t; t->g = k.g; t->used = 0; t->sl = 0; t->tl = len; for (int i = 0; i < len; i++) t->T[i] = tmp[i];
  return t;
}
static int strips(Topo *t, const double *X, const double *Y, int ins) {
  if (!t->sl) {
    if (++t->used < 4) { for (int i = 0; i < t->tl; i++) { int j = t->T[i]; raw4(X[j], Y[j], i % 3 ? 0 : (u32)INNER << 19, HALF, ins ? po[j] : 0); } return 1; }
    want = t; stat = 2; return 0;   // 띠로 잇는 건 JS에서 (toStrips)
  }
  for (int i = 0; i < t->sl; i++) { int j = t->Q[i]; raw4(X[j], Y[j], (u32)t->K[i] << 19, HALF, ins ? po[j] : 0); }
  return 1;
}
// 볼록 다각형을 0, 1, n-1, 2, n-2… 순서의 띠로
static void zig(const double *X, const double *Y, int n, const u8 *F) {
  int l = 0, r = n, j = 0; u32 *p0 = U + 4 * N;
  raw4(X[0], Y[0], (u32)(F && F[0] ? INNER : TRI) << 19, HALF, po[0]);
  for (int i = 0; i < n; i++) {
    u32 w = i >= n - 1 ? 0 : (u32)(F && F[i & 1 ? j : (j ? j : n) - 1] ? INNER : TRI) << 19;
    raw4(X[j], Y[j], w, HALF, po[j]); j = i & 1 ? --r : ++l;
  }
  u32 *k = U + 4 * N++; k[0] = k[-4]; k[1] = k[-3]; k[2] = k[-2]; k[3] = COL; (void)p0;
}
static void fringe(const double *X, const double *Y, int n) {
  double s = AR > 0 ? 0.5 : -0.5, x = X[0], y = Y[0], dx = x - X[n - 1], dy = y - Y[n - 1], l = rt(dx * dx + dy * dy); if (!l) l = 1; double ux = dy / l, uy = -dx / l;
  for (int i = 0; i < n; i++) {
    int j = i + 1 < n ? i + 1 : 0; double nx = X[j], ny = Y[j]; dx = nx - x; dy = ny - y; l = rt(dx * dx + dy * dy); if (!l) l = 1;
    double wx = dy / l, wy = -dx / l, d = 1 + ux * wx + uy * wy, g = s / (d < 0.3 ? 0.3 : d); po[i] = pack((ux + wx) * g, (uy + wy) * g);
    x = nx; y = ny; ux = wx; uy = wy;
  }
}
// 다각형 하나. len >= 0이면 tmp에 새로 나눈 것이 들어 있음. 0 = JS 도움 필요(stat: 1 새로 나누기, 2 띠로 잇기, 3 못 나눔)
static int poly(const double *X, const double *Y, int n, int len) {
  Topo *t = 0;
  if (!convex(X, Y, n)) { t = find(X, Y, n); if (!t) { if (len < 0) { stat = 1; return 0; } t = learn(X, Y, n, len); if (!t) { stat = 3; return 0; } } }
  if (AR == 0) return 1;
  if (t && !t->sl && t->used >= 3) { t->used++; want = t; stat = 2; return 0; }   // 기록을 넣기 전에
  fringe(X, Y, n);
  if (!t) { zig(X, Y, n, 0); return 1; }
  for (int i = 0; i <= n; i++) { int j = i < n ? i : 0; raw4(X[j], Y[j], i < n ? (u32)EDGE << 19 : 0, HALF, po[j]); }
  return strips(t, X, Y, 1);
}
static int subLen(int i, int pn, int sn) {
  int a = ss[i], n = (i + 1 < sn ? ss[i + 1] : pn) - a;
  while (n > 2 && ab(px[a] - px[a + n - 1]) + ab(py[a] - py[a + n - 1]) < 0.02) n--;
  return n;
}
static int len_[SCAP];
// 조각끼리 겹쳐서 따로 칠하면 안 되는지: 1 겹침, 2 도는 방향도 섞임
static int tangled(int sn) {
  int k = 0, mixed = 0, over = 0;
  for (int i = 0; i < sn; i++) {
    int n = len_[i]; if (n < 3) continue; const double *X = px + ss[i], *Y = py + ss[i];
    double x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, s = 0;
    for (int j = 0, q = n - 1; j < n; q = j++) { double x = X[j], y = Y[j]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; s += X[q] * y - x * Y[q]; }
    if (ab(s) < 0.2) continue;
    double g = s > 0 ? 1 : -1;
    for (int j = 0; j < k; j++) { double *b = bb[j]; if (b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0) { over = 1; if (b[4] != g) mixed = 1; } }
    double *b = bb[k++]; b[0] = x0; b[1] = y0; b[2] = x1; b[3] = y1; b[4] = g;
  }
  return mixed ? 2 : over;
}
// 조각끼리 맞닿은 변 찾기 (sf에 표시)
// 점이 놓인 칸마다 몇 개인지 세어 두고, 겹친 점이 있는 칸만 훑음
static u16 cnt[4096];
static inline int cell(double v) { return (int)(v * 16); }
#define HASH(a, b) (((u32)(a) * 73u + (u32)(b) * 1031u) & 4095u)
static int shared(int sn) {
  int k = 0, any = 0; __builtin_memset(cnt, 0, sizeof cnt);
  for (int i = 0; i < sn; i++) { int a = ss[i], n = len_[i]; if (n > 2) for (int j = 0; j < n; j++) { sf[a + j] = 0; ea[k++] = a + j; ea[k++] = j + 1 < n ? a + j + 1 : a;
    double x = px[a + j], y = py[a + j]; int c = cell(x - 1.1e-3), c1 = cell(x + 1.1e-3), d = cell(y - 1.1e-3), d1 = cell(y + 1.1e-3);
    cnt[HASH(c, d)]++; if (c1 != c) cnt[HASH(c1, d)]++; if (d1 != d) { cnt[HASH(c, d1)]++; if (c1 != c) cnt[HASH(c1, d1)]++; } } }
  for (int i = 0; i < k; i += 2) {
    int p = ea[i], q = ea[i + 1]; double x = px[p], y = py[p]; if (sf[p] || cnt[HASH(cell(x), cell(y))] < 2) continue;
    for (int j = i + 2; j < k; j += 2) {
      int r = ea[j + 1]; double dx = px[r] - x; if (dx > 1e-3 || dx < -1e-3) continue; double dy = py[r] - y; if (dy > 1e-3 || dy < -1e-3) continue;
      int s = ea[j]; if (ab(px[s] - px[q]) < 1e-3 && ab(py[s] - py[q]) < 1e-3) { sf[p] = sf[s] = 1; any = 1; break; }
    }
  }
  return any;
}
static int facet(int a, int n, int len) {
  const double *X = px + a, *Y = py + a; const u8 *F = sf + a; if (!convex(X, Y, n)) return poly(X, Y, n, len);
  if (AR == 0) return 1;
  double g = AR > 0 ? 1 : -1;
  for (int i = 0; i < n; i++) {
    int o = (i + n - 1) % n, q = (i + 1) % n; double x = X[i], y = Y[i], ax = x - X[o], ay = y - Y[o], bx = X[q] - x, by = Y[q] - y, l = rt(ax * ax + ay * ay), m = rt(bx * bx + by * by); if (!l) l = 1; if (!m) m = 1;
    double ux = ay / l * g, uy = -ax / l * g, wx = by / m * g, wy = -bx / m * g, s = F[o] ? 0 : 0.5, t = F[i] ? 0 : 0.5, d = ux * wx + uy * wy, e = 1 - d * d; if (e < 0.15) e = 0.15;
    double c0 = (s - t * d) / e, c1 = (t - s * d) / e; po[i] = pack(c0 * ux + c1 * wx, c0 * uy + c1 * wy);
  }
  zig(X, Y, n, F); return 1;
}
// 지금 경로를 칠함. i0 = 이어서 할 조각, len = tmp에 넣어 준 나눔(없으면 -1). stat 0이면 끝, 4 = 스텐실로 해야 함(cur = 1 겹침, 2 섞임)
static int sh, dull; static u32 h0, h1;
EXP(dullOn) void dullOn(u32 a, u32 b) { dull = 1; h0 = a; h1 = b; }   // 비교 도구용: 나눈 방식을 매번 잊음
EXP(fill) int fill(int pn, int sn, u32 *u, int n, u32 mk, u32 col, int solid, int i0, int len) {
  U = u; N = n; MK = mk; COL = col; stat = 0;
  if (!i0 && len < 0) {
    if (dull) setHeap(h0, h1);
    for (int i = 0; i < sn; i++) len_[i] = subLen(i, pn, sn);
    if (sn > 1) { int t = tangled(sn); if (t == 2 || (t && !solid)) { stat = 4; cur = t; return N; } }
    sh = sn > 1 && pn <= 160 && shared(sn);
  }
  for (int i = i0; i < sn; i++) { int a = ss[i], m = len_[i]; if (m > 2) { if (!(sh ? facet(a, m, len) : poly(px + a, py + a, m, len))) { cur = i; return N; } len = -1; } }
  return N;
}

// ---- 선 ----
static struct { int cap, join, M; double hw, wo, wd, jd, ml, f, a, b, c, d, e, g; } S;
static void bend(double x, double y, double dx, double dy, double ex, double ey) {
  double side = dx * ey - dy * ex > 0 ? -1 : 1, wo = S.wo, h = S.hw, mx = -(dy + ey) * side, my = (dx + ex) * side, l = rt(mx * mx + my * my), k = l / 2;
  if (S.join == 1) {
    if (k < 0.3) put(CAPR, x, y, (dx - ex) / 2 / rt(1 - k * k) * wo, (dy - ey) / 2 / rt(1 - k * k) * wo, h);
    else { double g = wo / k / l; put(KITE, x, y, mx * g, my * g, h); }
  } else if (S.join == 0 && k * S.ml >= 1) { double g = wo / k / l; put(MITER, x, y, mx * g, my * g, h); }
  else if (k > 0.02) { double g = wo * k / l; put(BEVEL, x, y, mx * g, my * g, h); }
}
static void m_at(int t, double x, double y, double ox, double oy, double w) { put(t, S.a * x + S.c * y + S.e, S.b * x + S.d * y + S.g, S.a * ox + S.c * oy, S.b * ox + S.d * oy, w); }
static void skew(int t, double x, double y, double ox, double oy, double c) { m_at(t | SKEW, x, y, ox, oy, S.wd); m_at(NONE, x, y, -oy, ox, c * 64); }
static void lineM(const double *X, const double *Y, int n, int closed) {
  double f = S.f, wo = S.wo, w = S.wd, x = X[0], y = Y[0], x1 = X[1], y1 = Y[1], l = rt((x1 - x) * (x1 - x) + (y1 - y) * (y1 - y)); if (!l) l = 1e-9; double dx = (x1 - x) / l, dy = (y1 - y) / l;
  double sq = S.cap == 2 ? S.hw : 0; int rd = S.cap == 1;
  if (closed) m_at(SEG, x, y, -dy * wo, dx * wo, w);
  else if (rd) { skew(CAPR, x, y, -dx * wo, -dy * wo, 0); m_at(SEG, x, y, -dy * wo, dx * wo, w); }
  else { m_at(HEAD, x - dx * (sq + f), y - dy * (sq + f), -dy * wo, dx * wo, w); m_at(SEG, x - dx * (sq - f), y - dy * (sq - f), -dy * wo, dx * wo, w); }
  for (int i = 1, m = closed ? n + 1 : n - 1; i < m; i++) {
    x = x1; y = y1; int j = (i + 1) % n; x1 = X[j]; y1 = Y[j]; double ex = x1 - x, ey = y1 - y; l = rt(ex * ex + ey * ey); if (!l) l = 1e-9; ex /= l; ey /= l;
    double d = dx * ex + dy * ey; int end = closed && i == n;
    if (d > S.jd) { double g = wo / (1 + d); m_at(end ? NONE : SEG, x, y, -(dy + ey) * g, (dx + ex) * g, w); }
    else {
      m_at(NONE, x, y, -dy * wo, dx * wo, w); double side = dx * ey - dy * ex > 0 ? -1 : 1, mx = -(dy + ey) * side, my = (dx + ex) * side, G = rt(mx * mx + my * my); if (!G) G = 1e-9; double k = G / 2;
      if (S.join == 1) { if (k < 0.3) { double g = wo / 2 / rt(1 - k * k); skew(CAPR, x, y, (dx - ex) * g, (dy - ey) * g, 0); } else skew(KITE, x, y, mx * wo / k / G, my * wo / k / G, k); }
      else if (S.join == 0 && k * S.ml >= 1) skew(MITER, x, y, mx * wo / k / G, my * wo / k / G, k);
      else if (k > 0.02) skew(BEVEL, x, y, mx * wo * k / G, my * wo * k / G, k);
      if (!end) m_at(SEG, x, y, -ey * wo, ex * wo, w);
    }
    dx = ex; dy = ey;
  }
  if (closed) return;
  x = x1; y = y1;
  if (rd) { m_at(NONE, x, y, -dy * wo, dx * wo, w); skew(CAPR, x, y, dx * wo, dy * wo, 0); }
  else { m_at(TAIL, x + dx * (sq - f), y + dy * (sq - f), -dy * wo, dx * wo, w); m_at(NONE, x + dx * (sq + f), y + dy * (sq + f), -dy * wo, dx * wo, w); }
}
static void line(const double *X, const double *Y, int n, int closed) {
  if (S.M) { lineM(X, Y, n, closed); return; }
  double h = S.hw, wo = S.wo, jd = S.jd, x = X[0], y = Y[0], x1 = X[1], y1 = Y[1], l = rt((x1 - x) * (x1 - x) + (y1 - y) * (y1 - y)); if (!l) l = 1e-9; double dx = (x1 - x) / l, dy = (y1 - y) / l, fx = 0, fy = 0; u32 H = hb(h);
  if (closed) {
    double x0 = X[n - 1], y0 = Y[n - 1], q = rt((x - x0) * (x - x0) + (y - y0) * (y - y0)); if (!q) q = 1e-9; double ex = (x - x0) / q, ey = (y - y0) / q, d = dx * ex + dy * ey;
    if (d > jd) { double g = wo / (1 + d); fx = -(dy + ey) * g; fy = (dx + ex) * g; put(SEG, x, y, fx, fy, h); } else put(SEG, x, y, -dy * wo, dx * wo, h);
  } else if (S.cap == 1) { put(CAPR, x, y, -dx * wo, -dy * wo, h); put(SEG, x, y, -dy * wo, dx * wo, h); }
  else { double e = S.cap == 2 ? h : 0; put(HEAD, x - dx * (e + 0.5), y - dy * (e + 0.5), -dy * wo, dx * wo, h); put(SEG, x - dx * (e - 0.5), y - dy * (e - 0.5), -dy * wo, dx * wo, h); }
  for (int i = 1, m = closed ? n : n - 1; i < m; i++) {
    x = x1; y = y1; int j = i + 1 < n ? i + 1 : 0; x1 = X[j]; y1 = Y[j]; double ex = x1 - x, ey = y1 - y; l = rt(ex * ex + ey * ey); if (!l) l = 1e-9; ex /= l; ey /= l;
    double d = dx * ex + dy * ey;
    if (d > jd) { double g = wo / (1 + d) * 128; raw4(x, y, (u32)SEG << 19, H, ((u32)(int)(65536.5 - (dy + ey) * g) & 65535u) | ((u32)(int)(65536.5 + (dx + ex) * g) << 16)); }
    else { put(NONE, x, y, -dy * wo, dx * wo, h); bend(x, y, dx, dy, ex, ey); put(SEG, x, y, -ey * wo, ex * wo, h); }
    dx = ex; dy = ey;
  }
  x = x1; y = y1;
  if (closed) {
    if (fx != 0 || fy != 0) { put(NONE, x, y, fx, fy, h); return; }
    put(NONE, x, y, -dy * wo, dx * wo, h); double ex = X[1] - x, ey = Y[1] - y; l = rt(ex * ex + ey * ey); if (!l) l = 1e-9; ex /= l; ey /= l; bend(x, y, dx, dy, ex, ey);
  } else if (S.cap == 1) { put(NONE, x, y, -dy * wo, dx * wo, h); put(CAPR, x, y, dx * wo, dy * wo, h); }
  else { double e = S.cap == 2 ? h : 0; put(TAIL, x + dx * (e - 0.5), y + dy * (e - 0.5), -dy * wo, dx * wo, h); put(NONE, x + dx * (e + 0.5), y + dy * (e + 0.5), -dy * wo, dx * wo, h); }
}
// 점선이 아닌 선 전부. M이면 가로세로 배율이 다른 변환 (a b c d e g)
EXP(stroke) int stroke(int pn, int sn, u32 *u, int n, u32 mk, u32 col, int cap, int join, double ml, double hw, double wo, double wd, double jd, double f, int M, double a, double b, double c, double d, double e, double g) {
  U = u; N = n; MK = mk; COL = col; S.cap = cap; S.join = join; S.ml = ml; S.hw = hw; S.wo = wo; S.wd = wd; S.jd = jd; S.f = f; S.M = M; S.a = a; S.b = b; S.c = c; S.d = d; S.e = e; S.g = g;
  const double *X = px, *Y = py;
  if (M) { double det = a * d - b * c; for (int i = 0; i < pn; i++) { double x = px[i] - e, y = py[i] - g; qx[i] = (d * x - c * y) / det; qy[i] = (a * y - b * x) / det; } X = qx; Y = qy; }
  for (int i = 0; i < sn; i++) {
    int s = ss[i], k = sc[i], m = k == 1 ? subLen(i, pn, sn) : (i + 1 < sn ? ss[i + 1] : pn) - s;
    if (m < 2) { if (k == 2 && cap == 1) { if (M) skew(DISC, X[s], Y[s], wo, 0, 0); else put(DISC, X[s], Y[s], hw + 0.5, 0, hw); } continue; }
    line(X + s, Y + s, m, k == 1 && m > 2);
  }
  return N;
}

// ---- 명령 묶음 읽기 (src/gfx/ops.js) ----
#define IMP(n) __attribute__((import_module("env"), import_name(#n)))
IMP(sin) double sin_(double); IMP(cos) double cos_(double); IMP(acos) double acos_(double); IMP(fmod) double fmod_(double, double);
enum { MAT = 1, BEGIN, CLOSE, MOVE, LINE, QUAD, CUBIC, ELLIPSE, RING, LOOP, USE, FILL, STROKE, CLIP, SAVE, RESTORE, RECT, IMAGE, DEF };
#define TAU 6.283185307179586
#define TOL 0.25
// JS와 주고받는 상태: 0~5 변환, 6·7 조각 시작점, 8~15 원 하나뿐인 경로, 16~18 그 중심·반지름, 19 점 수, 20 조각 수, 21 열림, 22 원 하나인지, 23 지금 펼친 미리 만든 경로(적힌 자리)
static double G[24], ok[6]; static int pn, sn, opn, circ;
EXP(state) double *state(void) { return G; }
EXP(n_) int n_(void) { return N; }
#define X_(x, y) (G[0] * (x) + G[2] * (y) + G[4])
#define Y_(x, y) (G[1] * (x) + G[3] * (y) + G[5])
static inline double mx2(double a, double b) { return a > b ? a : b; }
static inline double up(double v) { return __builtin_ceil(v); }
static void pt(double x, double y) {
  int n = pn, i = ss[sn - 1]; if (n > i) { double dx = x - px[n - 1], dy = y - py[n - 1]; if (dx * dx + dy * dy < 1e-4) return; }
  px[n] = x; py[n] = y; pn = n + 1;
}
static void start(double x, double y) { if (opn && pn == ss[sn - 1] + 1 && !sc[sn - 1]) { pn--; sn--; } ss[sn] = pn; sc[sn] = 0; sn++; opn = 1; pt(x, y); G[6] = x; G[7] = y; }
static void last(void) { if (sc[sn - 1] == 1) start(G[6], G[7]); }
static void cont(double x, double y) { last(); int n = pn; pt(x, y); if (n == pn && n == ss[sn - 1] + 1) sc[sn - 1] = 2; }
static void round_(double ox, double oy, double ux, double uy, double vx, double vy, double a, double d) {
  double R = rt(mx2(ux * ux + uy * uy, vx * vx + vy * vy)); int full = ab(d) >= TAU - 1e-9;
  double q = up(ab(d) / (R > TOL ? 2 * acos_(1 - TOL / R) : 1.6)); int n = q > 2 ? (int)q : 2;
  double dc = cos_(d / n), ds = sin_(d / n), c = cos_(a), e = sin_(a);
  for (int i = 0; i <= n; i++) {
    double X = ox + ux * c + vx * e, Y = oy + uy * c + vy * e, c1 = c * dc - e * ds; e = e * dc + c * ds; c = c1;
    if (i) pt(X, Y); else if (opn) cont(X, Y); else start(X, Y);
  }
  if (full && pn - ss[sn - 1] == n + 1) { pn--; sc[sn - 1] = 1; int i = ss[sn - 1]; G[6] = px[i]; G[7] = py[i]; }
}
static void spread(void) { if (circ) { circ = 0; round_(G[8], G[9], G[10], G[11], G[12], G[13], G[14], G[15]); } }
static void ellipse(double x, double y, double rx, double ry, double rot, double a, double b, int ccw) {
  if (!(x - x + y - y + rx - rx + a - a + b - b == 0)) return;   // 숫자가 아니면 캔버스처럼 무시
  spread(); double d = b - a;
  if (!ccw) { if (d >= TAU) d = TAU; else { if (d <= -TAU) d = fmod_(d, TAU); if (d < 0) d += TAU; } } else if (d <= -TAU) d = -TAU; else { if (d >= TAU) d = fmod_(d, TAU); if (d > 0) d -= TAU; }
  double cr = 1, sr = 0; if (rot != 0) { cr = cos_(rot); sr = sin_(rot); }
  double ux = (G[0] * cr + G[2] * sr) * rx, uy = (G[1] * cr + G[3] * sr) * rx, vx = (G[2] * cr - G[0] * sr) * ry, vy = (G[3] * cr - G[1] * sr) * ry, ox = X_(x, y), oy = Y_(x, y);
  if (!sn && ab(d) >= TAU - 1e-9) {
    double l = ux * ux + uy * uy, r = rt(l);
    if (r > 1 && ab(l - vx * vx - vy * vy) < 0.002 * l && ab(ux * vx + uy * vy) < 0.002 * l) { circ = 1; G[8] = ox; G[9] = oy; G[10] = ux; G[11] = uy; G[12] = vx; G[13] = vy; G[14] = a; G[15] = d; G[16] = ox; G[17] = oy; G[18] = r; return; }
  }
  round_(ox, oy, ux, uy, vx, vy, a, d);
}
static void moveTo(double x, double y) { spread(); start(X_(x, y), Y_(x, y)); }
static void lineTo(double x, double y) { spread(); double X = X_(x, y), Y = Y_(x, y); if (!opn) start(X, Y); else cont(X, Y); }
static void closePath(void) { if (!circ && opn && pn - ss[sn - 1] > 1) sc[sn - 1] = 1; }
static void quad(double x1, double y1, double x2, double y2) {
  spread(); double ax = X_(x1, y1), ay = Y_(x1, y1), bx = X_(x2, y2), by = Y_(x2, y2);
  if (!opn) start(ax, ay);
  last();
  double x0 = px[pn - 1], y0 = py[pn - 1], qx = x0 - 2 * ax + bx, qy = y0 - 2 * ay + by, q = up(rt(rt(qx * qx + qy * qy) / (4 * TOL))); int n = q >= 60 ? 60 : q > 1 ? (int)q : 1, k = pn;
  if (n > 1) {
    double t = 1.0 / n, ex = qx * t * t, ey = qy * t * t, dx = 2 * (ax - x0) * t + ex, dy = 2 * (ay - y0) * t + ey, x = x0, y = y0;
    for (int i = 1; i < n; i++) { x += dx; y += dy; dx += 2 * ex; dy += 2 * ey; px[k] = x; py[k++] = y; }
    pn = k;
  }
  pt(bx, by);
}
static void cubic(const double *p) {
  spread(); double ax = X_(p[0], p[1]), ay = Y_(p[0], p[1]), bx = X_(p[2], p[3]), by = Y_(p[2], p[3]), cx = X_(p[4], p[5]), cy = Y_(p[4], p[5]);
  if (!opn) start(ax, ay);
  last();
  double x0 = px[pn - 1], y0 = py[pn - 1], ux = x0 - 2 * ax + bx, uy = y0 - 2 * ay + by, vx = ax - 2 * bx + cx, vy = ay - 2 * by + cy, m = rt(mx2(ux * ux + uy * uy, vx * vx + vy * vy)), q = up(rt(0.75 * m / TOL)); int n = q >= 80 ? 80 : q > 1 ? (int)q : 1;
  for (int i = 1; i < n; i++) { double t = (double)i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, r = 3 * u * t * t, w = t * t * t; pt(a * x0 + b * ax + r * bx + w * cx, a * y0 + b * ay + r * by + w * cy); }
  pt(cx, cy);
}
static int sub(void) { spread(); if (opn && pn == ss[sn - 1] + 1 && !sc[sn - 1]) { pn--; sn--; } int k = pn; ss[sn] = k; sc[sn++] = 1; opn = 1; return k; }
static void shut(int k, int i) { pn = k; G[6] = px[i]; G[7] = py[i]; if (k - i < 2) sc[sn - 1] = 0; }
static void ring(const double *q, int n) {
  int i0 = sub(), k = i0; double u = 1e9, v = 1e9;
  for (int i = 0; i < n; i++, q += 2) { double x = X_(q[0], q[1]), y = Y_(q[0], q[1]), dx = x - u, dy = y - v; if (dx * dx + dy * dy < 1e-4) continue; px[k] = u = x; py[k++] = v = y; }
  shut(k, i0);
}
static void loop(const double *q, int n) {
  int i0 = sub(), k = i0; const double *z = q + n * 2 - 2; double ox = X_(z[0], z[1]), oy = Y_(z[0], z[1]), x = X_(q[0], q[1]), y = Y_(q[0], q[1]), sx = (ox + x) / 2, sy = (oy + y) / 2;
  for (int i = 1; i <= n; i++) {
    const double *h = i < n ? q + i * 2 : q; double nx = X_(h[0], h[1]), ny = Y_(h[0], h[1]), tx = (x + nx) / 2, ty = (y + ny) / 2, ex = sx - 2 * x + tx, ey = sy - 2 * y + ty, m2 = ex * ex + ey * ey;
    px[k] = sx; py[k++] = sy;
    if (m2 > 16 * TOL * TOL) {
      double w = up(rt(rt(m2) / (4 * TOL))); int m = w >= 60 ? 60 : (int)w; double t = 1.0 / m, gx = ex * t * t, gy = ey * t * t, dx = 2 * (x - sx) * t + gx, dy = 2 * (y - sy) * t + gy, u = sx, v = sy;
      for (int j = 1; j < m; j++) { u += dx; v += dy; dx += 2 * gx; dy += 2 * gy; px[k] = u; py[k++] = v; }
    }
    sx = tx; sy = ty; x = nx; y = ny;
  }
  shut(k, i0);
}
static void begin(void) { pn = sn = 0; opn = circ = 0; G[23] = 0; }
// 미리 만든 경로 (gfx/paths.js의 GLPath.ops). 자리가 모자라면 0
static int use(const double *B, int at) {
  if (G[23] == at) { int same = 1; for (int j = 0; j < 6; j++) same &= ok[j] == G[j]; if (same) return 1; }
  begin(); const double *o = B + at + 1; int m = (int)B[at];
  for (int i = 0; i < m;) {
    if (pn > CAP - 1024 || sn > SCAP - 4) return 0;
    switch ((int)o[i]) {
      case 0: moveTo(o[i + 1], o[i + 2]); i += 3; break;
      case 1: lineTo(o[i + 1], o[i + 2]); i += 3; break;
      case 2: ellipse(o[i + 1], o[i + 2], o[i + 3], o[i + 3], 0, o[i + 4], o[i + 5], 0); i += 6; break;
      case 3: closePath(); i++; break;
      default: opn = 0; i++;
    }
  }
  G[23] = at; for (int j = 0; j < 6; j++) ok[j] = G[j];
  return 1;
}
static inline u32 fd(u32 c, double k) { return (u32)(int)((c >> 24) * k + 0.5) << 24 | (u32)(int)((c >> 16 & 255) * k + 0.5) << 16 | (u32)(int)((c >> 8 & 255) * k + 0.5) << 8 | (u32)(int)((c & 255) * k + 0.5); }
// 선 (점선이 아닌 것). p = 색, 진하기, 굵기, 끝 모양, 이음 모양, 뾰족함 한도. 자리가 모자라면 0
static int pen(const double *p, u32 *u, u32 mk, int cap) {
  u32 col = (u32)p[0]; if (p[1] <= 0.002) return 1;
  double a = G[0], b = G[1], c = G[2], d = G[3], la = a * a + b * b, lb = c * c + d * d, dt = a * c + b * d, det = a * d - b * c; int sim = ab(la - lb) < 0.002 * la && ab(dt) < 0.002 * la;
  if (det == 0) return 1;
  double s = rt(ab(det)), hw = p[2] / 2 * s, f = 0.5; if (!sim) { hw = p[2] / 2; f = 0.5 / s; }
  if (hw < f) { double w = sim ? hw : hw * s; col = fd(col, 2 * w / ((w + 0.5) * (w + 0.5))); }
  double wd = sim ? hw : hw * s;
  if (circ) { if (sim && G[18] < 90) { if (N + 3 > cap) return 0; U = u; MK = mk; COL = col; put(DISC, G[16], G[17], G[18] + hw + 0.5, 0, hw); return 1; } spread(); }
  if (N + pn * 6 + sn * 10 + 10 > cap) return 0;
  double ch = wd / (wd + TOL);
  stroke(pn, sn, u, N, mk, col, (int)p[3], (int)p[4], p[5], hw, hw + f, wd, mx2(0.3, 2 * ch * ch - 1), f, !sim, G[0], G[1], G[2], G[3], G[4], G[5]);
  return 1;
}
// 명령 묶음 B의 i번부터 읽음. 끝까지 읽으면 stat 0. 아니면 JS가 해야 할 명령의 자리를 돌려줌: stat 1~4 = 칠하다가 도움 필요(fill과 같음), 9 = 그 명령을 통째로 JS에서
EXP(run) int run(const double *B, int i, int n, u32 *u, int n0, u32 mk, int cap) {
  N = n0; U = u; stat = 0; pn = (int)G[19]; sn = (int)G[20]; opn = (int)G[21]; circ = (int)G[22];
  while (i < n) {
    const double *p = B + i + 1; int op = (int)B[i];
    if (pn > CAP - 1024 || sn > SCAP - 4) goto js;
    switch (op) {
      case MAT: for (int j = 0; j < 6; j++) G[j] = p[j]; i += 7; break;
      case BEGIN: begin(); i++; break;
      case CLOSE: closePath(); i++; break;
      case MOVE: moveTo(p[0], p[1]); i += 3; break;
      case LINE: lineTo(p[0], p[1]); i += 3; break;
      case QUAD: quad(p[0], p[1], p[2], p[3]); i += 5; break;
      case CUBIC: cubic(p); i += 7; break;
      case ELLIPSE: ellipse(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7] == 1); i += 9; break;
      case RING: { int m = (int)p[0]; if (pn + m > CAP - 1024) goto js; ring(p + 1, m); i += 2 + m * 2; break; }
      case LOOP: { int m = (int)p[0]; if (pn + m * 60 > CAP - 1024) goto js; loop(p + 1, m); i += 2 + m * 2; break; }
      case USE: if (!use(B, (int)p[0])) { begin(); goto js; } i += 2; break;
      case DEF: i += 2 + (int)p[0]; break;
      case FILL: {
        if (p[1] <= 0.002) { i += 3; break; }
        if (N + pn * 4 + sn * 4 + 10 > cap) goto js;
        if (circ) { U = u; MK = mk; COL = (u32)p[0]; put(DISC, G[16], G[17], G[18] + 0.5, 0, G[18]); }
        else { fill(pn, sn, u, N, mk, (u32)p[0], p[1] >= 0.999, 0, -1); if (stat) goto out; }
        i += 3; break;
      }
      case STROKE: if (p[6] != 0 || !pen(p, u, mk, cap)) goto js; i += 8; break;
      case RECT: {
        double x = p[2], y = p[3], w = p[4], h = p[5]; if (p[1] <= 0.002 || w == 0 || h == 0) { i += 7; break; }
        double RX[4] = { X_(x, y), X_(x + w, y), X_(x + w, y + h), X_(x, y + h) }, RY[4] = { Y_(x, y), Y_(x + w, y), Y_(x + w, y + h), Y_(x, y + h) };
        if (N + 24 > cap) goto js;
        U = u; MK = mk; COL = (u32)p[0]; if (!convex(RX, RY, 4)) goto js;
        poly(RX, RY, 4, -1); i += 7; break;
      }
      default: goto js;
    }
  }
  goto out;
js: stat = 9;
out: G[19] = pn; G[20] = sn; G[21] = opn; G[22] = circ; return i;
}
