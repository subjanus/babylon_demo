// A definition supplies both appearances. Every view resolves the same server key.
const coat = "#db9863",
  cream = "#ffe6b2",
  ink = "#332f28",
  light = "#ffd077";
function disk(ctx, x, y, rx, ry, color, angle = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}
function drawWick(ctx, x, y, size, resting) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 64, size / 64);
  disk(ctx, 0, 22, 23, 5, "#142d2866");
  disk(ctx, -9, -13, 6, 15, coat, resting ? -0.84 : -0.3);
  disk(ctx, 8, -16, 6, 16, coat, resting ? 0.78 : 0.22);
  disk(ctx, -14, resting ? -18 : -26, 4, 5, light, -0.4);
  disk(ctx, resting ? 17 : 11, resting ? -23 : -30, 4, 5, light, 0.25);
  disk(ctx, -17, 11, 8, 7, cream);
  disk(ctx, 0, 7, 18, 16, coat);
  disk(ctx, 0, 0, 17, 14, coat);
  disk(ctx, 0, 4, 12, 9, cream);
  for (const sign of [-1, 1]) {
    disk(ctx, sign * 7, -1, resting ? 3 : 2.3, resting ? 1 : 3, ink);
    disk(ctx, sign * 9, 20, 7, 3.6, coat);
  }
  disk(ctx, 0, 5, 2.4, 1.8, ink);
  ctx.restore();
}
function makeWick(scene, id) {
  const B = BABYLON,
    root = new B.TransformNode("avatar_" + id, scene);
  const mats = new Map();
  function oval(name, color, pos, scale, tilt = 0) {
    if (!mats.has(color)) {
      const m = new B.StandardMaterial("wick-" + color + "-" + id, scene);
      m.diffuseColor = B.Color3.FromHexString(color);
      m.emissiveColor = m.diffuseColor.scale(color === light ? 0.45 : 0.12);
      m.specularColor = B.Color3.Black();
      mats.set(color, m);
    }
    const mesh = B.MeshBuilder.CreateSphere(
      name,
      { diameter: 1, segments: 12 },
      scene,
    );
    mesh.parent = root;
    mesh.position.set(...pos);
    mesh.scaling.set(...scale);
    mesh.rotation.z = tilt;
    mesh.material = mats.get(color);
    mesh.isPickable = false;
    return mesh;
  }
  oval("body", coat, [0, 0.38, 0], [0.68, 0.72, 0.62]);
  oval("head", coat, [0, 0.78, -0.08], [0.72, 0.62, 0.58]);
  oval("muzzle", cream, [0, 0.7, -0.3], [0.5, 0.32, 0.24]);
  oval("nose", ink, [0, 0.74, -0.43], [0.1, 0.065, 0.055]);
  oval("tail", cream, [0.2, 0.37, 0.29], [0.27, 0.28, 0.27]);
  const ears = [],
    tips = [],
    eyes = [];
  for (const side of [-1, 1]) {
    ears.push(
      oval(
        "ear",
        coat,
        [side * 0.16, 1.15, -0.02],
        [0.19, 0.56, 0.18],
        -side * 0.2,
      ),
    );
    tips.push(
      oval(
        "lantern tip",
        light,
        [side * 0.21, 1.38, -0.02],
        [0.145, 0.18, 0.15],
        -side * 0.2,
      ),
    );
    eyes.push(
      oval("eye", ink, [side * 0.17, 0.83, -0.34], [0.082, 0.11, 0.055]),
    );
    oval("paw", cream, [side * 0.18, 0.1, -0.14], [0.24, 0.19, 0.33]);
  }
  root.onDisposeObservable.add(() => {
    for (const mat of mats.values()) mat.dispose();
  });
  return {
    root,
    pose(resting, time) {
      root.scaling.y =
        (resting ? 0.82 : 1) +
        0.025 * Math.sin(time * (resting ? 0.0018 : 0.0032));
      for (const [i, side] of [-1, 1].entries()) {
        ears[i].rotation.z = -side * (resting ? 0.73 : 0.2);
        tips[i].position.x = side * (resting ? 0.33 : 0.21);
        tips[i].position.y = resting ? 1.31 : 1.38;
        eyes[i].scaling.y = resting ? 0.031 : 0.11;
      }
    },
  };
}
export const avatars = {
  wick: { name: "Wick", draw: drawWick, create: makeWick },
};
export function avatarFor(key) {
  return avatars[key] || avatars.wick;
}
