// Archive convention: Y yaw, full quaternion-derived pitch, zero camera roll.
function axis(x, y, z, r) {
  const s = Math.sin(r / 2);
  return [x * s, y * s, z * s, Math.cos(r / 2)];
}
function mul([x, y, z, w], [a, b, c, d]) {
  return [
    w * a + x * d + y * c - z * b,
    w * b - x * c + y * d + z * a,
    w * c + x * b - y * a + z * d,
    w * d - x * a - y * b - z * c,
  ];
}
export function attitude(event) {
  const { alpha, beta, gamma } = event;
  if (![alpha, beta, gamma].every(Number.isFinite)) return null;
  const rad = Math.PI / 180,
    screenAngle = window.orientation ?? screen.orientation?.angle ?? 0;
  let q = mul(axis(0, 1, 0, alpha * rad), axis(1, 0, 0, beta * rad));
  q = mul(
    mul(mul(q, axis(0, 0, 1, -gamma * rad)), axis(1, 0, 0, -Math.PI / 2)),
    axis(0, 0, 1, -screenAngle * rad),
  );
  const [x, y, z, w] = q,
    limit = 88.5 * rad;
  const pitch = Math.max(
    -limit,
    Math.min(limit, -Math.asin(Math.max(-1, Math.min(1, 2 * (y * z - w * x))))),
  );
  const heading = Number.isFinite(event.webkitCompassHeading)
    ? event.webkitCompassHeading
    : alpha;
  return { yaw: (heading - screenAngle) * rad, pitch };
}
