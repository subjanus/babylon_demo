import { drawSymbol } from "./bear.js";
import { avatarFor } from "./avatar.js";
import { patches, mapPatch } from "./scenery.js";
const TAU = Math.PI * 2;
const height = (x, z) =>
  Math.sin(x * 0.058 + Math.cos(z * 0.06)) * 0.8 +
  Math.cos(z * 0.1 - x * 0.045) * 0.51 +
  Math.sin(x * 0.14 + z * 0.08) * 0.19;
function drawTerrain(ctx, w, h, px, toWorld) {
  ctx.fillStyle = "#294c40";
  ctx.fillRect(0, 0, w, h);
  // Contours of a procedural field sketch; coordinates stay fixed while walking.
  const step = 14,
    cols = Math.ceil(w / step) + 1,
    rows = Math.ceil(h / step) + 1;
  const values = Array.from({ length: rows }, (_, j) =>
    Array.from({ length: cols }, (_, i) =>
      height(...toWorld(i * step, j * step)),
    ),
  );
  for (let k = -8; k <= 8; k++) {
    const level = k * 0.145;
    ctx.beginPath();
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const a = [
          values[j][i],
          values[j][i + 1],
          values[j + 1][i + 1],
          values[j + 1][i],
        ];
        const corners = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ];
        let first = null;
        for (let n = 0; n < 4; n++) {
          const m = (n + 1) % 4;
          if (a[n] > level === a[m] > level) continue;
          const f = (level - a[n]) / (a[m] - a[n]),
            x =
              (i + corners[n][0] + (corners[m][0] - corners[n][0]) * f) * step,
            y =
              (j + corners[n][1] + (corners[m][1] - corners[n][1]) * f) * step;
          if (first) {
            ctx.moveTo(...first);
            ctx.lineTo(x, y);
            first = null;
          } else first = [x, y];
        }
      }
    ctx.strokeStyle = k % 3 === 0 ? "#60806a" : "#3e6351";
    ctx.lineWidth = k % 3 === 0 ? 1.35 : 1;
    ctx.stroke();
  }
  const [left, top] = toWorld(0, 0),
    [right, bottom] = toWorld(w, h),
    grid = 5 * px;
  for (const p of patches(left - 2, right + 2, bottom - 2, top + 2))
    mapPatch(
      ctx,
      (p.x - left) * px,
      (top - p.z) * px,
      (p.size * px) / 13,
      p.kind,
    );
  ctx.fillStyle = "#bad0ad55";
  for (let x = (((-left * px) % grid) + grid) % grid; x < w; x += grid)
    for (let y = (((top * px) % grid) + grid) % grid; y < h; y += grid) {
      ctx.fillRect(x - 2, y, 5, 1);
      ctx.fillRect(x, y - 2, 1, 5);
    }
}
export function makeMap(canvas, onPick) {
  const ctx = canvas.getContext("2d"),
    bg = document.createElement("canvas");
  let key = "",
    hits = [];
  canvas.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    const hit = hits.find((p) => Math.hypot(p.x - x, p.y - y) < 19);
    onPick(hit?.id ?? null);
  });
  return function draw(state, session, zoom, selected) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    if (
      canvas.width !== Math.round(w * d) ||
      canvas.height !== Math.round(h * d)
    ) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const px = zoom,
      local = session.pos,
      cx = w * 0.5,
      cy = h * 0.5;
    const at = (x, z) => [cx + (x - local.x) * px, cy - (z - local.z) * px];
    const cache = [w, h, local.x, local.z, px].join();
    if (cache !== key) {
      key = cache;
      bg.width = w;
      bg.height = h;
      drawTerrain(bg.getContext("2d"), w, h, px, (x, y) => [
        local.x + (x - cx) / px,
        local.z - (y - cy) / px,
      ]);
    }
    ctx.drawImage(bg, 0, 0);
    hits = [];
    const players = Object.entries(state.clients).filter(
      ([, p]) =>
        p.role === "player" &&
        p.anchorKey === session.key &&
        Number.isFinite(p.relX),
    );
    const objects = state.worldObjects.filter(
      (o) => o.anchorKey === session.key && o.state.active,
    );
    function tag(x, y, str, color) {
      ctx.font = "bold 10px sans-serif";
      const tw = ctx.measureText(str).width + 14;
      ctx.fillStyle = "#132d28";
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, y - 8, tw, 17, 8);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.fillText(str, x, y + 4);
    }
    for (const obj of objects) {
      if (obj.metadata?.encounter) {
        const [x,y] = at(obj.position.x, obj.position.z);
        ctx.save();
        ctx.translate(x,y);
        if (obj.subtype === "danger") {
          ctx.beginPath(); ctx.arc(0,0,obj.metadata.radius*px,0,TAU);
          ctx.fillStyle = "#ef3d4380"; ctx.fill();
          ctx.strokeStyle = "#ff8b7e"; ctx.lineWidth = 2; ctx.stroke();
        } else {
          drawSymbol(ctx,obj.subtype,obj.metadata.value);
          if (obj.metadata.selectable) hits.unshift({x,y,id:obj.id});
        }
        ctx.restore();
        continue;
      }
      const attached = obj.metadata?.space === "actor",
        actor = attached && state.clients[obj.metadata.actorId];
      if (attached && (!actor || actor.anchorKey !== session.key)) continue;
      const off = obj.metadata?.attachment?.offset;
      const [x, y] = at(
        attached ? actor.relX + (off?.x || 0) : obj.position.x,
        attached ? actor.relZ + (off?.z || 0) : obj.position.z,
      );
      const near = players.some(
        ([, p]) =>
          Math.hypot(
            p.relX - (x - cx) / px - local.x,
            p.relZ - (cy - y) / px - local.z,
          ) *
            px <
          28,
      );
      const ox = x + (near ? 36 : 0),
        oy = y - (attached ? 41 : near ? 14 : 0);
      ctx.strokeStyle = "#d2e1bc";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ox, oy);
      ctx.stroke();
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = obj.visual.color;
      ctx.strokeStyle = selected === obj.id ? "#ffdd89" : "#def2db";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (obj.subtype === "droppedCube") {
        ctx.rect(-6, -6, 12, 12);
      } else if (attached) {
        ctx.moveTo(0, -10);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-7, 0);
        ctx.closePath();
      } else {
        ctx.arc(0, 0, 6, 0, TAU);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      hits.push({ x: ox, y: oy, id: obj.id });
    }
    for (const [id, p] of players.sort(
      ([a], [b]) => Number(a === session.id) - Number(b === session.id),
    )) {
      const self = id === session.id,
        [x, y] = at(p.relX, p.relZ);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.yaw || 0);
      ctx.fillStyle = self ? "#e2c88388" : "#b7d6d788";
      ctx.beginPath();
      ctx.moveTo(0, -36);
      ctx.lineTo(-4, -28);
      ctx.lineTo(4, -28);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = self ? "#efcb8f" : "#9cbcac";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 24, 0, TAU);
      ctx.stroke();
      avatarFor(p.avatar).draw(ctx, x, y, 40, p.resting);
      const close = !self && Math.hypot(x - cx, y - cy) < 60;
      tag(
        x,
        y + (close ? -44 : 35),
        avatarFor(p.avatar).name.toUpperCase() +
          " · " +
          (self ? "YOU" : id.slice(-3).toUpperCase()),
        "#f6e4bf",
      );
    }
    document.querySelector("#scale").style.width = 5 * px + "px";
  };
}
