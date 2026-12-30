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
  return hullEven(pts, 15);
}
// 매 프레임 유닛마다 여러 번 불리므로, 점을 숫자 배열(X, Y)로 옮겨 놓고 계산함
const MAX = 256, X = new Float64Array(MAX), Y = new Float64Array(MAX), I = new Int32Array(MAX), S = new Int32Array(MAX * 2), D = new Float64Array(MAX * 2);
// 점 p의 볼록 껍질: X·Y·I(원래 번호)를 정렬해 두고, S에 껍질 점의 자리를 차례로 넣음. 껍질 점 수를 돌려줌
function wrap(p) {
  const n = p.length;
  for (let i = 0; i < n; i++) {   // 끼워 넣기 정렬 (x, 같으면 y)
    const q = p[i], x = q[0], y = q[1]; let j = i - 1;
    for (; j >= 0; j--) { const d = X[j]; if (d < x || (d === x && Y[j] <= y)) break; X[j + 1] = d; Y[j + 1] = Y[j]; I[j + 1] = I[j]; }
    X[j + 1] = x; Y[j + 1] = y; I[j + 1] = i;
  }
  let k = 0;
  for (let i = 0; i < n; i++) {
    const x = X[i], y = Y[i];
    while (k > 1) { const a = S[k - 2], b = S[k - 1], ax = X[a], ay = Y[a]; if ((X[b] - ax) * (y - ay) - (Y[b] - ay) * (x - ax) <= 0) k--; else break; }
    S[k++] = i;
  }
  const t = k;   // 아래쪽 끝점은 위쪽의 시작점이기도 함
  for (let i = n - 2; i >= 0; i--) {
    const x = X[i], y = Y[i];
    while (k > t) { const a = S[k - 2], b = S[k - 1], ax = X[a], ay = Y[a]; if ((X[b] - ax) * (y - ay) - (Y[b] - ay) * (x - ax) <= 0) k--; else break; }
    S[k++] = i;
  }
  return Math.max(0, k - 1);
}
export function hull(p) {
  if (p.length > MAX) throw new Error('껍질 점이 너무 많음');
  const m = wrap(p), o = []; for (let i = 0; i < m; i++) o.push(p[I[S[i]]]);
  return o;
}
// 껍질의 둘레를 같은 간격의 점 n개로 다시 찍음: 곡선으로 이으면 뾰족한 모서리가 둥글어짐
export function hullEven(p, n) {
  if (p.length > MAX) throw new Error('껍질 점이 너무 많음');
  const m = wrap(p), o = []; let L = 0;
  for (let i = 0; i < m; i++) { const a = S[i], b = S[i + 1 < m ? i + 1 : 0], x = X[b] - X[a], y = Y[b] - Y[a]; L += D[i] = Math.sqrt(x * x + y * y); }
  const st = L / n; let at = 0;
  for (let i = 0; i < m; i++) {
    const a = S[i], b = S[i + 1 < m ? i + 1 : 0], x = X[a], y = Y[a], dx = X[b] - x, dy = Y[b] - y, l = D[i];
    while (at < l) { const t = at / l; o.push([x + dx * t, y + dy * t]); at += st; }
    at -= l;
  }
  return o;
}
