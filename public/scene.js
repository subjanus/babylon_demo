import { drawSymbol } from "./bear.js";
import { avatarFor } from "./avatar.js";
import { createGestureLab } from "./gestureLab.js";
import { sceneryMeshes } from "./scenery.js";
export function makeScene(canvas, session, onPick, onStatus) {
  const B = BABYLON,
    engine = new B.Engine(canvas, true, {
      stencil: true,
      preserveDrawingBuffer: false,
    });
  const scene = new B.Scene(engine);
  scene.clearColor = new B.Color4(0.13, 0.25, 0.22, 1);
  scene.ambientColor = new B.Color3(0.25, 0.27, 0.21);
  const camera = new B.FreeCamera(
    "field-camera",
    new B.Vector3(0, 2.5, -5),
    scene,
  );
  camera.minZ = 0.06;
  camera.maxZ = 700;
  camera.rotation.x = 0.45;
  camera.inputs.removeByType("FreeCameraKeyboardMoveInput");
  camera.angularSensibility = 3200;
  const light = new B.HemisphericLight(
    "sky",
    new B.Vector3(-0.4, 1, 0.3),
    scene,
  );
  light.intensity = 1;
  const scenery = new B.TransformNode("field-sketch", scene);
  const plantRoot = new B.TransformNode("illustrated ground cover", scene);
  const updatePlants = sceneryMeshes(B, scene, plantRoot);
  const floor = B.MeshBuilder.CreateGround(
    "field floor",
    { width: 800, height: 800 },
    scene,
  );
  floor.position.y = -1.52;
  floor.parent = scenery;
  floor.isPickable = false;
  const groundMat = new B.StandardMaterial("moss", scene);
  groundMat.diffuseColor = B.Color3.FromHexString("#41634e");
  groundMat.specularColor = B.Color3.Black();
  floor.material = groundMat;
  const grid = [];
  for (let v = -100; v <= 100; v += 5) {
    grid.push(
      [new B.Vector3(v, -1.51, -100), new B.Vector3(v, -1.51, 100)],
      [new B.Vector3(-100, -1.51, v), new B.Vector3(100, -1.51, v)],
    );
  }
  const lines = B.MeshBuilder.CreateLineSystem(
    "five metre grid",
    { lines: grid },
    scene,
  );
  lines.color = B.Color3.FromHexString("#638068");
  lines.parent = scenery;
  lines.isPickable = false;

  const worldRoot = new BABYLON.TransformNode("worldRoot", scene);
  const horizonRoot = new BABYLON.TransformNode("horizonRoot", scene);
  const horizonRing = BABYLON.MeshBuilder.CreateTorus(
    "horizonRing",
    { diameter: 18, thickness: 0.06, tessellation: 96 },
    scene,
  );
  const horizonMat = new BABYLON.StandardMaterial("horizonMat", scene);
  horizonMat.emissiveColor = new BABYLON.Color3(0.3, 0.6, 1.0);
  horizonMat.alpha = 0.55;
  horizonMat.disableLighting = true;
  horizonRing.material = horizonMat;
  horizonRing.isPickable = false;
  horizonRing.parent = horizonRoot;

  const cardinalRadius = 9.25;
  for (const [letter, east, north, color] of [
    ["N", 0, 1, "#ff8268"],
    ["S", 0, -1, "#80ec91"],
    ["E", 1, 0, "#67deff"],
    ["W", -1, 0, "#cfa8ff"],
  ]) {
    const marker = B.MeshBuilder.CreatePlane("compass-" + letter, { size: 0.95 }, scene);
    marker.parent = horizonRoot;
    marker.position.set(east * cardinalRadius, 0.45, north * cardinalRadius);
    marker.billboardMode = B.Mesh.BILLBOARDMODE_ALL;
    marker.isPickable = false;

    const texture = new B.DynamicTexture("letter-" + letter, 128, scene, true);
    const ctx = texture.getContext();
    ctx.font = "bold 108px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#101c20";
    ctx.strokeText(letter, 64, 68);
    ctx.fillStyle = color;
    ctx.fillText(letter, 64, 68);
    texture.hasAlpha = true;
    texture.update();

    const material = new B.StandardMaterial("compass-ink-" + letter, scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.emissiveColor = B.Color3.White();
    material.disableLighting = true;
    marker.material = material;
  }

  // SYMBOLIC CALIBRATION v1 ---------------------------------------------------
  // These two objects deliberately do NOT depend on GPS/worldRoot. They stay
  // directly above and below the camera in world-Y so we can tell the difference
  // between "the camera failed to pitch" and "there was simply nothing there".
  const symbolicRoot = new BABYLON.TransformNode("symbolicRoot", scene);

  const symbolicUp = BABYLON.MeshBuilder.CreateSphere(
    "symbolicUpGold",
    { diameter: 1.5, segments: 24 },
    scene,
  );
  const symbolicUpMat = new BABYLON.StandardMaterial(
    "symbolicUpGoldMat",
    scene,
  );
  symbolicUpMat.diffuseColor = BABYLON.Color3.FromHexString("#FFD54A");
  symbolicUpMat.emissiveColor =
    BABYLON.Color3.FromHexString("#FFB300").scale(0.9);
  symbolicUpMat.specularColor = BABYLON.Color3.Black();
  symbolicUp.material = symbolicUpMat;
  symbolicUp.parent = symbolicRoot;
  symbolicUp.position.set(0, 6.0, 0);
  symbolicUp.isPickable = false;

  // Exact opposite of the gold sphere: an unmistakable cyan sphere below the
  // camera.  This avoids any ambiguity about whether a flat ground marker is
  // edge-on, occluded, or simply outside the frustum.
  const symbolicDownSphere = BABYLON.MeshBuilder.CreateSphere(
    "symbolicDownCyan",
    { diameter: 1.5, segments: 24 },
    scene,
  );
  const symbolicDownSphereMat = new BABYLON.StandardMaterial(
    "symbolicDownCyanMat",
    scene,
  );
  symbolicDownSphereMat.diffuseColor = BABYLON.Color3.FromHexString("#22D3EE");
  symbolicDownSphereMat.emissiveColor =
    BABYLON.Color3.FromHexString("#0891B2").scale(0.95);
  symbolicDownSphereMat.specularColor = BABYLON.Color3.Black();
  symbolicDownSphere.material = symbolicDownSphereMat;
  symbolicDownSphere.parent = symbolicRoot;
  symbolicDownSphere.position.set(0, -6.0, 0);
  symbolicDownSphere.isPickable = false;

  // A bright ring + triangular center directly below the camera. This is a local
  // "ME / DOWN" diagnostic, independent of the network player mesh.
  const symbolicDownRing = BABYLON.MeshBuilder.CreateTorus(
    "symbolicDownRing",
    { diameter: 2.4, thickness: 0.16, tessellation: 64 },
    scene,
  );
  const symbolicDownMat = new BABYLON.StandardMaterial(
    "symbolicDownMat",
    scene,
  );
  symbolicDownMat.diffuseColor = BABYLON.Color3.FromHexString("#22D3EE");
  symbolicDownMat.emissiveColor =
    BABYLON.Color3.FromHexString("#22D3EE").scale(0.95);
  symbolicDownMat.specularColor = BABYLON.Color3.Black();
  symbolicDownMat.disableLighting = true;
  symbolicDownRing.material = symbolicDownMat;
  symbolicDownRing.parent = symbolicRoot;
  symbolicDownRing.position.set(0, -2.05, 0);
  symbolicDownRing.isPickable = false;

  const symbolicDownTri = BABYLON.MeshBuilder.CreateDisc(
    "symbolicDownTriangle",
    { radius: 0.82, tessellation: 3, sideOrientation: BABYLON.Mesh.DOUBLESIDE },
    scene,
  );
  symbolicDownTri.material = symbolicDownMat;
  symbolicDownTri.parent = symbolicRoot;
  symbolicDownTri.rotation.x = Math.PI / 2;
  symbolicDownTri.position.set(0, -2.02, 0);
  symbolicDownTri.isPickable = false;

  function updateSymbolicCalibration() {
    // Follow camera translation only. Never inherit camera rotation.
    symbolicRoot.position.copyFrom(camera.position);
    symbolicRoot.rotationQuaternion = null;
    symbolicRoot.rotation.set(0, 0, 0);
  }

  const fieldMaterials = new Map();
  function objectMaterial(obj) {
    const key = typeof obj.id === "string" && obj.id.startsWith("bear/")
      ? obj.subtype + (obj.metadata.value ?? "") : null;
    if (fieldMaterials.has(key)) return fieldMaterials.get(key);
    const mat = new BABYLON.StandardMaterial(`mat_${obj.id}`, scene);
    const baseColor = BABYLON.Color3.FromHexString(
      obj.visual?.color || "#00A3FF",
    );
    mat.diffuseColor = baseColor;
    mat.emissiveColor =
      obj.kind === "triggerZone" ? baseColor.scale(0.4) : BABYLON.Color3.Black();
    mat.specularColor = BABYLON.Color3.Black();
    mat.alpha =
      typeof obj.visual?.opacity === "number" ? obj.visual.opacity : 1;
    mat.wireframe = !!obj.visual?.wireframe;
    mat.backFaceCulling = false;
    if (obj.visual?.imageUrl) {
      const tex = new BABYLON.Texture(
        obj.visual.imageUrl,
        scene,
        true,
        false,
        BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
      );
      tex.hasAlpha = true;
      mat.diffuseTexture = tex;
      mat.opacityTexture = tex;
      mat.emissiveTexture = tex;
      mat.emissiveColor = BABYLON.Color3.White();
      mat.useAlphaFromDiffuseTexture = true;
    }
    if (obj.metadata?.encounter && obj.kind === "billboard") {
      const tex = new BABYLON.DynamicTexture("symbol_" + obj.id, 128, scene, false);
      const ctx = tex.getContext();
      ctx.save(); ctx.translate(64,64); ctx.scale(3,3);
      drawSymbol(ctx,obj.subtype,obj.metadata.value);
      ctx.restore(); tex.update(); tex.hasAlpha = true;
      mat.diffuseTexture = tex;
      mat.emissiveColor = BABYLON.Color3.White();
      mat.useAlphaFromDiffuseTexture = true;
    }
    if (key) fieldMaterials.set(key, mat);
    return mat;
  }

  function buildMeshForObject(obj) {
    let mesh;
    const kind = obj.kind;
    if (kind === "sphere") {
      mesh = BABYLON.MeshBuilder.CreateSphere(
        `obj_${obj.id}`,
        { diameter: 1 },
        scene,
      );
    } else if (kind === "cylinder") {
      mesh = BABYLON.MeshBuilder.CreateCylinder(
        `obj_${obj.id}`,
        { diameter: 1, height: 1 },
        scene,
      );
    } else if (kind === "plane" || kind === "billboard") {
      mesh = BABYLON.MeshBuilder.CreatePlane(
        `obj_${obj.id}`,
        { width: 1, height: 1 },
        scene,
      );
    } else if (kind === "triggerZone") {
      mesh = BABYLON.MeshBuilder.CreateTorus(
        `obj_${obj.id}`,
        { diameter: 1, thickness: 0.05 },
        scene,
      );
    } else {
      mesh = BABYLON.MeshBuilder.CreateBox(
        `obj_${obj.id}`,
        { width: 1, height: 1, depth: 1 },
        scene,
      );
    }

    mesh.material = objectMaterial(obj);
    mesh.parent = worldRoot;
    mesh.isPickable = obj.metadata?.selectable !== false;
    if (obj.kind === "billboard" || obj.visual?.billboard)
      mesh.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
    mesh.metadata = { kind: "worldObject", objectId: obj.id };

    if (obj.visual?.label) {
      const plane = BABYLON.MeshBuilder.CreatePlane(
        `label_${obj.id}`,
        { width: 4, height: 1 },
        scene,
      );
      plane.parent = mesh;
      plane.position.y = 1.5;
      plane.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
      const tex = BABYLON.GUI.AdvancedDynamicTexture.CreateForMesh(
        plane,
        512,
        128,
        false,
      );
      const tb = new BABYLON.GUI.TextBlock(`tb_${obj.id}`, obj.visual.label);
      tb.color = "#e6edf3";
      tb.fontSize = 56;
      tex.addControl(tb);
      plane.isPickable = false;
    }

    return mesh;
  }

  const avatars = new Map(),
    objects = new Map();
  let mode = "map",
    video = null,
    layer = null,
    texture = null,
    stream = null,
    cameraRequest = 0,
    gesture = null;
  function clearCamera() {
    cameraRequest++;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    if (video) {
      video.pause();
      video.srcObject = null;
      video = null;
    }
    if (layer) {
      layer.texture = null;
      layer.dispose();
      layer = null;
    }
    texture?.dispose();
    texture = null;
  }
  async function startCamera(onLost) {
    clearCamera();
    const ticket = cameraRequest;
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error("Camera unavailable");
    const acquired = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    if (ticket !== cameraRequest) {
      acquired.getTracks().forEach((t) => t.stop());
      return false;
    }
    stream = acquired;
    try {
      const track = stream.getVideoTracks()[0];
      track?.addEventListener(
        "ended",
        () => {
          if (ticket === cameraRequest) onLost();
        },
        { once: true },
      );
      video = document.createElement("video");
      video.muted = true;
      video.autoplay = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (ticket !== cameraRequest) return false;
      texture = new B.VideoTexture(
        "arCameraTexture",
        video,
        scene,
        false,
        false,
        B.Texture.BILINEAR_SAMPLINGMODE,
      );
      layer = new B.Layer("arCameraLayer", null, scene, true);
      layer.texture = texture;
      return true;
    } catch (e) {
      if (ticket === cameraRequest) clearCamera();
      throw e;
    }
  }
  function syncControl() {
    if (mode === "map" || session.motion || gesture?.isEnabled())
      camera.detachControl();
    else camera.attachControl(canvas, true);
  }
  function setMode(next) {
    if (next !== "ar") clearCamera();
    if (next === "map" && gesture?.isEnabled()) gesture.setEnabled(false);
    mode = next;
    scenery.setEnabled(next === "scene");
    plantRoot.setEnabled(next === "scene");
    canvas.hidden = next === "map";
    if (next !== "map") {
      engine.resize();
      camera.rotation.y = session.yaw;
    }
    syncControl();
  }
  function sync(state) {
    const seen = new Set();
    for (const [id, c] of Object.entries(state.clients)) {
      if (
        c.role !== "player" ||
        c.anchorKey !== session.key ||
        !Number.isFinite(c.relX)
      )
        continue;
      seen.add(id);
      if (!avatars.has(id)) {
        const a = avatarFor(c.avatar).create(scene, id);
        a.root.parent = worldRoot;
        avatars.set(id, a);
      }
      const a = avatars.get(id);
      const onBlock = state.worldObjects.some(
        (o) =>
          o.anchorKey === c.anchorKey &&
          o.state.active &&
          o.subtype === "droppedCube" &&
          Math.abs(c.relX - o.position.x) < 0.52 &&
          Math.abs(c.relZ - o.position.z) < 0.52,
      );
      a.root.position.set(c.relX, onBlock ? -0.5 : -1.5, c.relZ);
      a.root.rotation.y = (c.yaw || 0) + Math.PI;
      a.resting = c.resting;
    }
    for (const [id, a] of avatars)
      if (!seen.has(id)) {
        a.root.dispose();
        avatars.delete(id);
      }
    seen.clear();
    for (const obj of state.worldObjects) {
      if (obj.anchorKey !== session.key || !obj.state.active) continue;
      const att = obj.metadata?.attachment || {},
        off = att.offset || {},
        aid = obj.metadata?.actorId;
      const actor = obj.metadata?.space === "actor" ? state.clients[aid] : null;
      if (
        obj.metadata?.space === "actor" &&
        (!actor || actor.anchorKey !== session.key)
      )
        continue;
      seen.add(obj.id);
      if (!objects.has(obj.id)) objects.set(obj.id, buildMeshForObject(obj));
      const mesh = objects.get(obj.id);
      if (obj.metadata?.encounter && mesh.metadata.encounterItem === obj) continue;
      mesh.position.set(
        actor ? actor.relX + (off.x || 0) : obj.position.x,
        actor
          ? (off.y ?? 2.8)
          : obj.position.y + (obj.subtype === "droppedCube" ? -1 : 0),
        actor ? actor.relZ + (off.z || 0) : obj.position.z,
      );
      mesh.rotation.set(obj.rotation.x, obj.rotation.y, obj.rotation.z);
      mesh.scaling.set(obj.scale.x, obj.scale.y, obj.scale.z);
      mesh.metadata = {
        objectId: obj.id,
        encounterItem: obj.metadata?.encounter ? obj : null,
        base: obj.scale,
        pulse: !!obj.metadata?.pulse,
        selfCharm: actor && aid === session.id ? att : null,
      };
    }
    for (const [id, mesh] of objects)
      if (!seen.has(id)) {
        mesh.dispose(false, !mesh.metadata.encounterItem);
        objects.delete(id);
      }
  }
  function select(pick) {
    onPick(pick?.pickedMesh?.metadata?.objectId ?? null);
  }
  scene.onPointerObservable.add((pi) => {
    if (pi.type === B.PointerEventTypes.POINTERTAP && !gesture?.isEnabled())
      select(pi.pickInfo);
  });
  function toggleGesture() {
    if (!gesture)
      gesture = createGestureLab({
        canvas,
        camera,
        scene,
        onStatus,
        onGestureComplete: (g) => {
          if (g.cancelled || g.sessionMaxFingers > 1) return;
          const r = canvas.getBoundingClientRect();
          if (g.type === "tap")
            select(scene.pick(g.endX - r.left, g.endY - r.top));
          if (g.type === "swipe" || g.type === "flick")
            select(scene.pickWithRay(camera.getForwardRay(250)));
        },
      });
    const on = gesture.setEnabled(!gesture.isEnabled());
    syncControl();
    return on;
  }
  engine.runRenderLoop(() => {
    if (mode === "map" || document.hidden) return;
    const pos = session.pos;
    worldRoot.position.set(-pos.x, 0, -pos.z);
    scenery.position.set(-(pos.x % 5), 0, -(pos.z % 5));
    if (session.motion) {
      camera.rotation.set(-session.pitch, session.yaw, 0);
    } else if (mode === "scene" || mode === "ar")
      session.setYaw(camera.rotation.y);
    if (mode === "scene") updatePlants(pos.x, pos.z);
    const chase = mode === "scene" ? 6.8 : 0;
    camera.position.set(
      -Math.sin(camera.rotation.y) * chase,
      mode === "ar" ? 2.4 : 2.6,
      -Math.cos(camera.rotation.y) * chase,
    );
    horizonRoot.position.copyFrom(camera.position);
    updateSymbolicCalibration();
    const time = performance.now();
    for (const a of avatars.values()) a.pose(a.resting, time);
    for (const mesh of objects.values()) {
      const { base, pulse, selfCharm } = mesh.metadata;
      if (pulse) {
        const k = 1 + 0.045 * Math.sin(time * 0.004);
        mesh.scaling.set(base.x * k, base.y * k, base.z * k);
      }
      if (selfCharm && Number.isFinite(selfCharm.selfForward)) {
        mesh.position.set(
          pos.x +
            camera.position.x +
            Math.sin(camera.rotation.y) * selfCharm.selfForward,
          camera.position.y + (selfCharm.selfUp ?? 0.25),
          pos.z +
            camera.position.z +
            Math.cos(camera.rotation.y) * selfCharm.selfForward,
        );
      }
    }
    scene.render();
  });
  new ResizeObserver(() => {
    if (mode !== "map") engine.resize();
  }).observe(canvas);
  return {
    sync,
    setMode,
    startCamera,
    clearCamera,
    syncControl,
    toggleGesture,
    setHeading: (y) => {
      camera.rotation.y = y;
    },
  };
}
