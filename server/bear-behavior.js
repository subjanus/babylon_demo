// All distances are in the same horizontal metres as the practice pad and GPS.
const PATCH_RADIUS = 0.9;
const FEED_RANGE = 5;
const STRIDE = 1.25;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function stepBear(bear, people) {
  const nearest = people.reduce((a, b) => distance(bear, a) <= distance(bear, b) ? a : b);
  const d = distance(bear, nearest);
  // Approach a distant player, give a crowded player space, otherwise linger.
  const step = d > 4 ? Math.min(STRIDE, d - 4) : -Math.min(STRIDE, Math.max(0, 2.5 - d));
  const dx = d ? (nearest.x - bear.x) / d : 1;
  const dz = d ? (nearest.z - bear.z) / d : 0;
  return { x: bear.x + step * dx, z: bear.z + step * dz };
}

function warnPlayers(game, people) {
  const closest = Math.min(...people.map(p => distance(p, game.bear)));
  const near = people.filter(p => distance(p, game.bear) <= closest + 4);
  const focus = near[Math.floor(game.turn / 3) % near.length];
  // Open off target; then mix one aimed warning into each three-turn group.
  if (game.turn % 3 === 0) {
    const firstSlot = game.turn === 0 || game.aimTurn === 2 ? 1 : 0;
    game.aimTurn = firstSlot + Math.floor(Math.random() * (3 - firstSlot));
  }
  const aimed = game.turn % 3 === game.aimTurn;
  const angle = Math.atan2(focus.z - game.bear.z, focus.x - game.bear.x) + (Math.random() - .5);
  const side = (Math.random() < .5 ? -1 : 1) * 1.8;
  // Rotate the short trail to find open ground on an off-target turn.
  let best = [];
  for (let i = 0; i < 8; i++) {
    const a = angle + i*Math.PI/4, dx = Math.cos(a), dz = Math.sin(a);
    const marks = [-2.7, 0, 2.7].map(along => {
      const across = (aimed ? 0 : side) + (along === 0 ? 0 : .3);
      return { x:focus.x + dx*along - dz*across, z:focus.z + dz*along + dx*across };
    }).filter(m => aimed || people.every(p => distance(p, m) > PATCH_RADIUS));
    if (marks.length === 3) return marks;
    if (marks.length > best.length) best = marks;
  }
  return best;
}
module.exports = { PATCH_RADIUS, FEED_RANGE, distance, stepBear, warnPlayers };
