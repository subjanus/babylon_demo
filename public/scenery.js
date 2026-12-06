// Fixed illustrative scenery in local metres. It has no collision or server state.
const cell = 9;
function noise(x, z, salt) {
  let h = Math.imul(x + salt, 374761393) ^ Math.imul(z - salt, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function patches(left, right, bottom, top) {
  const out = [];
  for (let j = Math.floor(bottom / cell); j <= Math.floor(top / cell); j++)
    for (let i = Math.floor(left / cell); i <= Math.floor(right / cell); i++) {
      const r = noise(i, j, 7);
      if (r > 0.77) continue;
      const x = (i + 0.16 + 0.65 * noise(i, j, 21)) * cell,
        z = (j + 0.16 + 0.65 * noise(i, j, 33)) * cell;
      if (Math.hypot(x, z) < 4) continue;
      out.push({
        x,
        z,
        size: 0.65 + 0.6 * noise(i, j, 46),
        kind: r < 0.36 ? "trees" : r < 0.58 ? "stone" : "grass",
      });
    }
  return out;
}
export function mapPatch(ctx, x, y, s, kind) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineWidth = 1;
  const path = (points, color, edge) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const p of points.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
  };
  if (kind === "trees") {
    for (const [a, b, k] of [
      [-9, 0, 0.78],
      [7, -4, 0.9],
      [0, 6, 1.06],
    ]) {
      ctx.save();
      ctx.translate(a, b);
      ctx.scale(k, k);
      ctx.fillStyle = "#203d32";
      ctx.beginPath();
      ctx.ellipse(1, 2, 8, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ac9d6c";
      ctx.fillRect(-1, -1, 2, 5);
      path(
        [
          [-6, -1],
          [-3, -6],
          [-5, -6],
          [-2, -11],
          [-3, -11],
          [0, -19],
          [4, -11],
          [2, -11],
          [6, -5],
          [3, -5],
          [7, -1],
        ],
        "#527655",
        "#8da078",
      );
      path(
        [
          [0, -18],
          [0, -2],
          [-5, -2],
          [-2, -7],
          [-3, -7],
        ],
        "#638160",
      );
      ctx.restore();
    }
  } else if (kind === "stone") {
    path(
      [
        [-10, 2],
        [-7, -3],
        [-2, -4],
        [2, -1],
        [0, 3],
      ],
      "#859480",
      "#a1a88d",
    );
    path(
      [
        [0, 3],
        [3, -4],
        [8, -6],
        [12, -2],
        [11, 4],
      ],
      "#667e6c",
      "#93a18a",
    );
  } else {
    ctx.strokeStyle = "#849875";
    ctx.beginPath();
    for (const [a, b] of [
      [-5, 0],
      [2, 3],
      [6, -2],
    ]) {
      ctx.moveTo(a - 2, b - 3);
      ctx.lineTo(a, b);
      ctx.lineTo(a + 1, b - 5);
    }
    ctx.stroke();
  }
  ctx.restore();
}
export function sceneryMeshes(B, scene, parent) {
  const make = (name, mesh, hex) => {
    const m = new B.StandardMaterial(name, scene);
    m.diffuseColor = B.Color3.FromHexString(hex);
    m.emissiveColor = m.diffuseColor.scale(0.09);
    m.specularColor = B.Color3.Black();
    mesh.material = m;
    mesh.isVisible = false;
    return mesh;
  };
  const crown = make(
    "pine",
    B.MeshBuilder.CreateCylinder(
      "pine source",
      { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 7 },
      scene,
    ),
    "#708b66",
  );
  const stone = make(
    "slate",
    B.MeshBuilder.CreateIcoSphere(
      "slate source",
      { radius: 0.5, subdivisions: 0 },
      scene,
    ),
    "#94a38f",
  );
  let tile = "",
    items = [];
  return (px, pz) => {
    const x = Math.floor(px / cell),
      z = Math.floor(pz / cell);
    parent.position.set(-px, 0, -pz);
    if (tile === x + "," + z) return;
    tile = x + "," + z;
    for (const mesh of items) mesh.dispose();
    items = [];
    function place(src, x, y, z, w, h, d) {
      const inst = src.createInstance("field sketch");
      inst.parent = parent;
      inst.position.set(x, y - 1.5, z);
      inst.scaling.set(w, h, d);
      inst.isPickable = false;
      items.push(inst);
    }
    for (const p of patches(
      x * cell - 35,
      x * cell + 35,
      z * cell - 35,
      z * cell + 35,
    )) {
      if (p.kind === "trees")
        for (const [a, b, h] of [
          [-0.65, 0.2, 1.7],
          [0.6, -0.4, 2.1],
          [0, 0.65, 2.6],
        ]) {
          const k = h * p.size;
          place(crown, p.x + a, k * 0.35, p.z + b, k * 0.54, k * 0.7, k * 0.54);
          place(
            crown,
            p.x + a,
            k * 0.67,
            p.z + b,
            k * 0.41,
            k * 0.64,
            k * 0.41,
          );
        }
      else if (p.kind === "stone")
        place(stone, p.x, 0.21, p.z, p.size * 1.3, 0.68 * p.size, 0.9 * p.size);
    }
  };
}
