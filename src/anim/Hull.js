// 네발짐승 몸통·머리를 어느 방향에서든 한 덩어리로 보이게: 옆모습 윤곽 + 몸 두께를 나타내는 고리를 화면에 눌러 놓고 바깥선(볼록 껍질)을 땀
// 조절점 곡선(smoothPath와 같은 모양)을 점으로 풀어 냄
export function sample(q, m = 3) {
  const n = q.length, o = [];
  for (let i = 0; i < n; i++) {
    const p = q[(i + n - 1) % n], a = q[i], b = q[(i + 1) % n];
    const x0 = (p[0] + a[0]) / 2, y0 = (p[1] + a[1]) / 2, x1 = (a[0] + b[0]) / 2, y1 = (a[1] + b[1]) / 2;
    for (let j = 0; j < m; j++) { const t = j / m, u = 1 - t; o.push([u * u * x0 + 2 * u * t * a[0] + t * t * x1, u * u * y0 + 2 * u * t * a[1] + t * t * y1]); }
  }
  return o;
}
const RING = [];   // 12각 고리
for (let i = 0; i < 12; i++) RING.push([Math.cos(i / 12 * Math.PI * 2), Math.sin(i / 12 * Math.PI * 2)]);
// side: 옆모습 윤곽 [[x, y]…], rings: [[x, y, 옆 반지름, 위아래 반지름]…] (몸 기준). 결과는 화면 점 목록
export function bodyHull(v, side, rings) {
  const pts = [], o = {};
  for (const [x, y] of side) { v.p(x, y, 0, o); pts.push([o.x, o.y]); }
  for (const [x, y, w, h] of rings) for (const [a, b] of RING) { v.p(x, y + b * h, a * w, o); pts.push([o.x, o.y]); }
  return even(hull(pts), 15);
}
// 둘레를 같은 간격의 점 n개로 다시 찍음: 곡선으로 이으면 뾰족한 모서리가 둥글어짐
export function even(h, n) {
  let L = 0; const m = h.length;
  for (let i = 0; i < m; i++) { const a = h[i], b = h[(i + 1) % m]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const o = [], st = L / n; let at = 0;
  for (let i = 0; i < m; i++) {
    const a = h[i], b = h[(i + 1) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (at < l) { const t = at / l; o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); at += st; }
    at -= l;
  }
  return o;
}
const byXY = (a, b) => a[0] - b[0] || a[1] - b[1];
// 점이 적을 땐 비교 함수를 부르지 않는 끼워 넣기 정렬이 훨씬 빠름 (결과는 같음)
function sortXY(p) {
  const n = p.length; if (n > 60) return p.sort(byXY);
  for (let i = 1; i < n; i++) {
    const q = p[i], x = q[0], y = q[1]; let j = i - 1;
    for (; j >= 0; j--) { const r = p[j], d = r[0]; if (d < x || (d === x && r[1] <= y)) break; p[j + 1] = r; }
    p[j + 1] = q;
  }
}
export function hull(p) {   // 매 프레임 유닛마다 여러 번 불리므로 함수 호출 없이 풀어 씀
  sortXY(p);
  const n = p.length, o = []; let k = 0;
  for (let i = 0; i < n; i++) {
    const q = p[i], x = q[0], y = q[1];
    while (k > 1) { const a = o[k - 2], b = o[k - 1]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) <= 0) k--; else break; }
    o[k++] = q;
  }
  const t = k;   // 아래쪽 끝점은 위쪽의 시작점이기도 함
  for (let i = n - 2; i >= 0; i--) {
    const q = p[i], x = q[0], y = q[1];
    while (k > t) { const a = o[k - 2], b = o[k - 1]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) <= 0) k--; else break; }
    o[k++] = q;
  }
  o.length = Math.max(0, k - 1);
  return o;
}
