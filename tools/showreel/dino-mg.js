// 릴스 "공룡이 멸종한 진짜 이유" 모션그래픽: 자막, 이름표, 카운트다운, 마녀 수, 온도계, 성에, 말풍선 (화면 1080x1920 좌표. 릴스 버튼·설명이 덮는 아래 380px에는 글자를 두지 않음)
for (const w of ['Black']) { const f = new FontFace('Pre' + w, `url(/tools/showreel/fonts/Pretendard-${w}.otf)`); await f.load().then((x) => document.fonts.add(x)).catch(() => {}); }
const cl = (k) => Math.max(0, Math.min(1, k)), lerp = (a, b, k) => a + (b - a) * cl(k), sm = (k) => { k = cl(k); return k * k * (3 - 2 * k); }, out = (k) => 1 - (1 - cl(k)) ** 3;
const INK = '#181618', YEL = '#ffc82d', RED = '#ff4326', ICE = '#8fdcff', pop = (t) => (t <= 0 ? 0 : 1 + .75 * Math.exp(-t * 17) * Math.cos(t * 26));
const F = (s, w = 'Black') => `${s}px Pre${w}, Pretendard, sans-serif`;
// 글자 한 덩어리: 가운데 정렬, 얇은 테두리
const txt = (c, s, x, y, size, col = '#fff', o = {}) => { const k = o.k ?? 1; if (k <= 0) return; c.save(); c.translate(x, y); c.rotate(o.r || 0); c.scale(k, k); c.globalAlpha = cl(o.a ?? 1); c.font = F(size); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = o.lw ?? size * .13; c.strokeStyle = o.st || INK; if (o.sh !== 0) { c.fillStyle = INK; c.strokeText(s, 0, size * .055); } c.strokeText(s, 0, 0); c.fillStyle = col; c.fillText(s, 0, 0); c.restore(); };
const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
// 두 줄 자막: 윗줄 다음 아랫줄이 꽂힘
const two = (c, t, a, b, col = YEL, o = {}) => { txt(c, a, 540, o.y ?? 330, o.s1 ?? 104, '#fff', { k: pop(t), a: t * 14 }); txt(c, b, 540, (o.y ?? 330) + (o.g ?? 150), o.s2 ?? 156, col, { k: pop(t - (o.d ?? .1)), a: (t - (o.d ?? .1)) * 14, r: o.r || 0 }); };
// 경고 띠
const tape = (c, y, t, dir, r, k) => { c.save(); c.translate(540, y); c.rotate(r); const w = 1500 * out(k); c.beginPath(); c.rect(-w / 2, -40, w, 80); c.clip(); c.fillStyle = YEL; c.fillRect(-750, -40, 1500, 80); c.fillStyle = INK; const off = ((t * 260 * dir) % 420 + 420) % 420; for (let x = -1200; x < 1200; x += 420) { const X = x + off; c.font = F(44); c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText('충돌 경보', X, 2); for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(X + 215 + i * 44, 40); c.lineTo(X + 237 + i * 44, 40); c.lineTo(X + 267 + i * 44, -40); c.lineTo(X + 245 + i * 44, -40); c.fill(); } } c.restore(); };
// 성에: 가장자리에서 자라 들어오는 얼음 결정
const frost = (c, W, H, k) => { if (k <= 0) return; c.save(); const g = c.createRadialGradient(W / 2, H / 2, H * .32, W / 2, H / 2, H * .62); g.addColorStop(0, 'rgba(190,235,255,0)'); g.addColorStop(1, `rgba(190,235,255,${.75 * k})`); c.fillStyle = g; c.fillRect(0, 0, W, H); c.lineJoin = 'round';
  const P = []; for (let i = 0; i < 15; i++) P.push([i / 14 * W, 0, Math.PI / 2], [i / 14 * W, H, -Math.PI / 2]); for (let i = 1; i < 24; i++) P.push([0, i / 24 * H, 0], [W, i / 24 * H, Math.PI]);
  // 뾰족한 얼음 조각을 크기순으로 겹침 (밝은 면·어두운 면 두 쪽)
  P.forEach(([x, y, a], i) => { const h = Math.abs(Math.sin(i * 53.17)), h2 = Math.abs(Math.sin(i * 17.3)), side = i >= 30, q = out((k - h * .35) / .65), L = ((side ? 34 : 60) + h * h * (side ? 110 : 210)) * q, w = (30 + h2 * 40) * q, A = a + (h2 - .5) * .5; if (L < 4) return; c.save(); c.translate(x, y); c.rotate(A);
    c.beginPath(); c.moveTo(-30, -w); c.lineTo(L, 0); c.lineTo(-30, w); c.closePath(); c.lineWidth = 9; c.strokeStyle = '#2b4b5c'; c.stroke(); c.fillStyle = '#e9f9ff'; c.fill(); c.beginPath(); c.moveTo(-30, w * .15); c.lineTo(L, 0); c.lineTo(-30, w); c.closePath(); c.fillStyle = '#a5def5'; c.fill(); c.restore(); }); c.restore(); };
const at = (x, X, Y) => [(X - x.c.x) * x.c.z + 540, (Y - x.c.y) * x.c.z + 960];

// 보스 이름표: t초에 들어와 x초에 접힘
const plate = (c, t, x) => { const k = out((t - .16) / .22), e = 1 - out((t - 1.3) / .12) * 0; if (k <= 0) return; c.save(); c.translate(0, 395); c.transform(1, 0, -.16, 1, 60, 0); c.fillStyle = RED; c.fillRect(-80, -128, 1240 * k, 256); c.fillStyle = INK; c.fillRect(-80, -108, 1240 * out((t - .22) / .22), 216); c.restore();
    txt(c, '티라노사우루스', lerp(-500, 540, out((t - .24) / .2)), 352, 122, '#fff', { lw: 0, sh: 0 }); txt(c, '지구 최강의 포식자', lerp(1600, 540, out((t - .32) / .2)), 454, 62, YEL, { lw: 0, sh: 0 });
    const g = (t - .55) / .3; if (g > 0 && g < 1) { c.save(); c.beginPath(); c.rect(0, 287, 1080, 216); c.clip(); c.globalAlpha = .5; c.fillStyle = '#fff'; c.transform(1, 0, -.5, 1, 200, 0); c.fillRect(-300 + 1500 * g, 200, 90, 400); c.restore(); } };
const bubble = (c, q, [X, Y]) => { const k = pop(q), by = 480, bw = 700, bh = 230; c.save(); c.translate(560, by); c.scale(k, k); c.lineWidth = 12; c.lineJoin = 'round'; c.strokeStyle = INK; c.fillStyle = '#fff';
    const tx = X - 560, ty = Math.max(150, Y - by - 40); c.beginPath(); c.roundRect(-bw / 2, -bh / 2, bw, bh, 90); c.stroke(); c.beginPath(); c.moveTo(tx * .5 - 40, bh / 2 - 8); c.lineTo(tx, ty); c.lineTo(tx * .5 + 45, bh / 2 - 8); c.stroke(); c.fill(); c.beginPath(); c.roundRect(-bw / 2, -bh / 2, bw, bh, 90); c.fill(); c.fillStyle = INK; c.font = F(128); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('오 시원하다', 0, 8); c.restore(); };
export const MG = {
  hunt(c, t) { const b = .07 * Math.exp(-t * 9); txt(c, '공룡이 멸종한', 540, 330, 124, '#fff', { k: 1 + b }); txt(c, '진짜 이유', 540, 500, 196, YEL, { k: 1 + b * 1.6, r: -.03 }); },
  king(c, t, W, H, x) { const u = x.o.u, e = sm((t - 1.75) / .22); if (e < 1) { c.save(); c.translate(-1250 * e, 0); plate(c, t - .25); c.restore(); }
    const q = t - 2.62; if (q > 0) { const [X, Y] = at(x, u.x + u.mouth.x * u.H * .72, u.y - u.mouth.h * u.H); for (const [i, d] of [[-1, 0], [0, .05], [1, .1]]) txt(c, '!', X - 40 + i * 78, Y - 300 + Math.abs(i) * 24, 180, YEL, { k: pop(q - d) * (1 - sm((t - 3.1) / .12)), r: i * .22 }); }
    two(c, t - 3.2, '그런데 그날,', '하늘에서…', '#fff', { s2: 150 }); },
  // 경고 띠 + 충돌 카운트다운
  fear(c, t) { tape(c, 205, t, 1, -.05, t / .25); tape(c, 1735, t, -1, .04, (t - .08) / .25); const left = Math.max(0, 2.3 - t) * 1.3, s = left.toFixed(2).padStart(5, '0'), n = Math.floor(t / .33), q = t - n * .33; txt(c, '충돌까지', 540, 318, 66, '#fff', { k: pop(t - .1) }); txt(c, s, 540, 440, 178, t > 1 ? RED : '#fff', { k: pop(t - .14) * (1 + .07 * Math.exp(-q * 14)) }); },
  witch(c, t, W, H, x) {
    // 운석에 취소선 → 마녀
    const a = t - 2.75, e = 1 - sm((t - 4.3) / .2); if (a > 0 && e > 0) { c.save(); c.translate(0, -300 * (1 - e)); txt(c, '운석', 540, 270, 140, '#fff', { k: pop(a), a: e }); const s = out((a - .3) / .16); if (s > 0) { c.save(); c.globalAlpha = e; c.lineCap = 'round'; for (const [w, k] of [[34, INK], [20, RED]]) { c.lineWidth = w; c.strokeStyle = k; c.beginPath(); c.moveTo(375, 288); c.lineTo(lerp(375, 710, s), lerp(288, 252, s)); c.stroke(); } c.restore(); } txt(c, '마녀?', 540, 440, 190, YEL, { k: pop(a - .55), a: e }); c.restore(); }
    // 온도계·성에
    const q = t - 4.7, z = 1 - sm((t - 8.3) / .25); frost(c, W, H, sm(q / 3) * .95 - .25 * sm((t - 8.3) / 1));
    if (q > 0 && z > 0) { const k = sm(q / 2.7), T = Math.round(lerp(30, -60, k)), X = 125, y0 = 1105, y1 = 1440, f = lerp(.95, .06, k), i = pop(q) * z; c.save(); c.translate(X, 1300); c.scale(i, i); c.translate(-X, -1300); c.lineWidth = 12; c.strokeStyle = INK; const col = T > 5 ? '#ff5a36' : '#3fb4ee';
      rr(c, X - 38, y0 - 40, 76, y1 - y0 + 60, 38); c.fillStyle = '#fff'; c.fill(); c.stroke(); c.beginPath(); c.arc(X, y1 + 50, 68, 0, 7); c.fillStyle = col; c.fill(); c.stroke(); c.fillStyle = col; rr(c, X - 21, lerp(y1, y0, f), 42, y1 - lerp(y1, y0, f) + 40, 18); c.fill(); for (let j = 0; j < 5; j++) { c.lineWidth = 6; c.beginPath(); c.moveTo(X + 14, y0 + 20 + j * 67); c.lineTo(X + 34, y0 + 20 + j * 67); c.stroke(); } c.restore(); txt(c, `${T}°C`.replace('-', '−'), 200, 1000, 104, T > 5 ? '#fff' : ICE, { k: i }); }
    if (t < 8.6) { c.save(); c.translate(40, 0); c.globalAlpha = 1; const o = sm((t - 8.3) / .25); c.translate(0, 700 * o); two(c, t - 6.9, '빙하기가', '날아왔다', ICE, { s1: 112, s2: 172, y: 1330, g: 150, d: .12 }); c.restore(); }
    // 말풍선
    const m = t - 10.3; if (m > 0) bubble(c, m, at(x, x.o.m.x + 120, x.o.m.y - 175)); },
};
