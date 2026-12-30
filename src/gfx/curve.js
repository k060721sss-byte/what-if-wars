// 닫힌 도형 하나를 지금 경로에 더함. WebGL로 그릴 땐(GL2D) 점 목록을 통째로 넘겨 명령을 하나씩 부르는 비용을 없앰
// 조절점 곡선: 각 변의 중점을 지나는 2차 곡선
export function loop(ctx, q) {
  if (ctx.loop) { ctx.loop(q); return; }
  const n = q.length;
  ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  ctx.closePath();
}
// 다각형
export function ring(ctx, q) {
  if (ctx.ring) { ctx.ring(q); return; }
  ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath();
}
export function smoothPath(ctx, q) { ctx.beginPath(); loop(ctx, q); }
