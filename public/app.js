import { fieldAudio } from "./field-audio.js";
import { bearObjects } from "./bear.js";
import { makeMap } from "./map.js";
import { avatarFor } from "./avatar.js";
import { attitude } from "./orientation.js";

const $ = (id) => document.getElementById(id);
const status = (text) => {
  $("status").textContent = text;
};
const fieldCode = new URLSearchParams(location.search).get("field") ?? "glen";
const encounterSounds = fieldAudio($("fieldSound"));
const socket = io({ auth: {field: fieldCode}, path: "/socket.io", transports: ["websocket", "polling"] });
let state = { clients: {}, worldObjects: [] },
  selected = null,
  view = "map",
  wanted = "map",
  version = 0,
  zoom = 13;
let baseState = state, encounter = null;
let viewer = null,
  viewerPromise = null,
  geoWatch = null,
  origin = null,
  lastFix = null,
  lastSent = 0,
  lastPos = null;
let quietSince = performance.now(),
  resting = false,
  lastYawTime = 0,
  sentYaw = null,
  gpsActive = false,
  gpsWaiting = false;
const memory = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  },
  set(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {}
  },
};
const stored = memory.get("fieldkit.anchor.v1");
const validAnchor = (lat, lon) =>
  Number.isFinite(lat) &&
  Number.isFinite(lon) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lon) <= 180;
const anchor = validAnchor(stored?.lat, stored?.lon)
  ? stored
  : { lat: 0, lon: 0 };
const session = {
  get id() {
    return socket.id;
  },
  get key() {
    return anchor.lat.toFixed(6) + "," + anchor.lon.toFixed(6);
  },
  pos: { x: 0, z: 0 },
  yaw: 0,
  pitch: 0,
  motion: false,
  setYaw(yaw) {
    if (!Number.isFinite(yaw)) return;
    if (Math.abs(delta(yaw, this.yaw)) > 0.07) wake();
    this.yaw = yaw;
    if (
      socket.connected &&
      (sentYaw === null || Math.abs(delta(yaw, sentYaw)) > 0.03) &&
      performance.now() - lastYawTime >= 120
    ) {
      socket.emit("orientationUpdate", { yaw });
      sentYaw = yaw;
      lastYawTime = performance.now();
    }
  },
};
const originKey = "fieldkit.sessionOrigin.v1";
const savedOrigin = memory.get(originKey);
if (
  savedOrigin?.anchorKey === session.key &&
  validAnchor(savedOrigin.lat, savedOrigin.lon)
)
  origin = savedOrigin;
$("anchor").value = session.key;
const map = makeMap($("map"), selectObject);
function delta(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}
let portraitKey;
function refresh() {
  if (view === "map") map(state, session, zoom, selected);
  const me = state.clients[session.id],
    players = Object.values(state.clients).filter(
      (p) => p.role === "player" && p.anchorKey === session.key,
    );
  const objects = state.worldObjects.filter(
    (o) => o.anchorKey === session.key && o.state.active,
  );
  const avatar = avatarFor(me?.avatar), isResting = !!me?.resting;
  const key = avatar.name + isResting;
  if (portraitKey !== key) {
    portraitKey = key;
    $("critterName").textContent = avatar.name;
    $("mood").textContent = isResting ? "Resting · ears folded" : "Exploring · ears up";
    const ctx = $("portrait").getContext("2d");
    ctx.clearRect(0, 0, 96, 96);
    avatar.draw(ctx, 48, 51, 84, isResting);
  }
  $("counts").textContent =
    players.length +
    " nearby · " +
    objects.length +
    " " +
    (objects.length === 1 ? "object" : "objects");
  $("coords").textContent =
    "E " + session.pos.x.toFixed(1) + " · N " + session.pos.z.toFixed(1);
  $("drop").disabled = !socket.connected || !me || me.anchorKey !== session.key;
  const obj = objects.find((o) => o.id === selected);
  if (!obj) selected = null;
  $("selection").hidden = !obj;
  if (obj) {
    $("selectionText").textContent =
      (obj.visual.label ||
        { droppedCube: "Trail block", magicCharm: "Magic charm" }[
          obj.subtype
        ] ||
        obj.subtype ||
        obj.kind) +
      " #" +
      obj.id;
    $("delete").hidden =
      obj.subtype !== "droppedCube" ||
      Math.hypot(
        obj.position.x - session.pos.x,
        obj.position.z - session.pos.z,
      ) > 8;
  }
}
function selectObject(id) {
  const item = state.worldObjects.find(o => o.id === id);
  if (item?.metadata?.encounter) {
    if (item.metadata.selectable && encounter?.game) {
      wake();
      socket.emit("bearAction", {type:item.subtype, round:encounter.game.id, id:Number(id.split("/").pop())});
    }
    return;
  }
  selected = id;
  refresh();
  const obj = state.worldObjects.find((o) => o.id === id);
  if (obj?.trigger?.enabled && obj.trigger.type === "tap") trigger(obj, "tap");
}
const triggerMemory = new Map();
function trigger(obj, type) {
  const p =
    obj.metadata?.space === "actor"
      ? state.clients[obj.metadata.actorId]
      : null;
  socket.emit("objectTriggerEvent", {
    objectId: obj.id,
    triggerId: obj.trigger.triggerId,
    triggerType: type,
    relX: session.pos.x,
    relZ: session.pos.z,
    distM: Math.hypot(
      session.pos.x - (p?.relX ?? obj.position.x),
      session.pos.z - (p?.relZ ?? obj.position.z),
    ),
  });
}
function proximity() {
  const current = new Set();
  for (const obj of state.worldObjects) {
    if (
      obj.anchorKey !== session.key ||
      !obj.state.active ||
      !obj.trigger?.enabled ||
      obj.trigger.type !== "proximity"
    )
      continue;
    current.add(obj.id);
    const inside =
      Math.hypot(
        obj.position.x - session.pos.x,
        obj.position.z - session.pos.z,
      ) <= obj.trigger.radius;
    const last = triggerMemory.get(obj.id);
    if (
      inside &&
      (last === undefined ||
        (!obj.trigger.oncePerClient &&
          obj.trigger.cooldownMs > 0 &&
          Date.now() - last >= obj.trigger.cooldownMs))
    ) {
      triggerMemory.set(obj.id, Date.now());
      trigger(obj, "proximity");
    }
    if (!inside && !obj.trigger.oncePerClient) triggerMemory.delete(obj.id);
  }
  for (const id of triggerMemory.keys())
    if (!current.has(id)) triggerMemory.delete(id);
}
function publishPos() {
  if (!socket.connected) return;
  lastSent = Date.now();
  lastPos = { ...session.pos };
  socket.emit("gpsUpdate", {
    anchorLat: anchor.lat,
    anchorLon: anchor.lon,
    relX: session.pos.x,
    relY: 0,
    relZ: session.pos.z,
  });
}
function wake() {
  quietSince = performance.now();
  if (resting) {
    resting = false;
    if (socket.connected) socket.emit("avatarRest", false);
  }
}
document.addEventListener(
  "pointerdown",
  (e) => {
    if (!e.target.closest("[data-view]")) wake();
  },
  { passive: true },
);
document.addEventListener("keydown", (e) => {
  if (!e.target.closest("[data-view]")) wake();
});
setInterval(() => {
  session.setYaw(session.yaw);
  if (
    !document.hidden &&
    !resting &&
    socket.connected &&
    performance.now() - quietSince >= 12000
  ) {
    resting = true;
    socket.emit("avatarRest", true);
  }
}, 500);
socket.on("connect", () => {
  $("connection").textContent = "Field connected";
  $("connection").className = "live";
  sentYaw = null;
  publishPos();
  socket.emit("orientationUpdate", { yaw: session.yaw });
  socket.emit("avatarRest", resting);
});
socket.on("disconnect", () => {
  showEncounter(null);
  $("connection").textContent = "Reconnecting…";
  $("connection").className = "";
  refresh();
});
socket.on("worldState", (next) => {
  baseState = next;
  updateWorld();
});
let fieldItems = [], renderPending = false;
function updateWorld() {
  state = { ...baseState, worldObjects: baseState.worldObjects.concat(fieldItems) };
  proximity();
  if (view === "map") {
    refresh();
    return;
  }
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(() => {
    renderPending = false;
    if (view !== "map") viewer?.sync(state);
    refresh();
  });
}
function showEncounter(next) {
  encounterSounds(encounter?.game, next?.game);
  fieldItems = bearObjects(next?.game);
  encounter = next;
  const game = next?.game;
  $("encounter").hidden = !next;
  $("startBear").hidden = !next?.canStart;
  $("startBear").textContent = game ? "Play again" : "Start encounter";
  $("food").textContent = game ? "Group food " + game.group + " · Bear food " + game.food : "";
  $("bearHint").textContent = game?.message || ({
    forage:"Tap carrots to gather food. Tap the cave to wake the bear.",
    bear:"Tap the bear within 5 m to feed it. Step clear of red patches before its next turn."
  }[game?.phase] || (next?.canStart ? "The bear’s clearing is ready." : "Waiting for the first player to start."));
  updateWorld();
}
socket.on("bearState", showEncounter);
socket.on("bearNotice", status);
$("startBear").onclick = () => {
  if (socket.connected && encounter?.canStart) socket.emit("bearAction", { type:"start", round:encounter.game?.id ?? null });
};
socket.on("deleteResult", (r) =>
  status(r.ok ? "Block removed." : "Block could not be removed."),
);
$("drop").onclick = () => {
  if (!socket.connected) return;
  socket.emit("dropCube", {
    anchorLat: anchor.lat,
    anchorLon: anchor.lon,
    relX: session.pos.x,
    relY: 0,
    relZ: session.pos.z,
  });
  status("Block dropped at your feet.");
};
$("delete").onclick = () => {
  if (socket.connected && selected !== null)
    socket.emit("deleteCube", { objectId: selected });
};
$("dismiss").onclick = () => selectObject(null);
function walk(dir) {
  if (!socket.connected) return;
  if (gpsActive && gpsWaiting) {
    gpsTicket++;
    stopGps();
    status("Practice walking enabled.");
  }
  if (gpsActive) return;
  const [x, z] = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }[dir];
  wake();
  session.pos = { x: session.pos.x + x * 1.5, z: session.pos.z + z * 1.5 };
  if (!session.motion) {
    const yaw = Math.atan2(x, z);
    session.setYaw(yaw);
    viewer?.setHeading(yaw);
  }
  publishPos();
  refresh();
}
for (const b of document.querySelectorAll("[data-walk]"))
  b.onclick = () => walk(b.dataset.walk);
document.addEventListener("keydown", (e) => {
  const dir = { ArrowUp: "n", ArrowDown: "s", ArrowRight: "e", ArrowLeft: "w" }[
    e.key
  ];
  if (
    dir &&
    !e.target.matches("input,textarea,select") &&
    $("options").hidden
  ) {
    e.preventDefault();
    walk(dir);
  }
});
$("plus").onclick = () => {
  zoom = Math.min(30, zoom * 1.3);
  refresh();
};
$("minus").onclick = () => {
  zoom = Math.max(3, zoom / 1.3);
  refresh();
};
$("settings").onclick = () => {
  $("options").hidden = false;
  $("close").focus();
};
$("close").onclick = () => {
  $("options").hidden = true;
  $("settings").focus();
};
function stopGps() {
  if (geoWatch !== null) navigator.geolocation.clearWatch(geoWatch);
  geoWatch = null;
  gpsActive = false;
  gpsWaiting = false;
  $("gps").textContent = "Use device GPS";
  $("pad").hidden = false;
}
function useFix(coords) {
  const { latitude: lat, longitude: lon } = coords;
  if (!validAnchor(lat, lon)) return;
  lastFix = { lat, lon };
  if (!origin) {
    origin = { lat, lon, anchorKey: session.key };
    memory.set(originKey, origin);
  }
  const next = {
    x: (lon - origin.lon) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
    z: (lat - origin.lat) * 111320,
  };
  if (lastPos && Math.hypot(next.x - lastPos.x, next.z - lastPos.z) > 1.5)
    wake();
  session.pos = next;
  if (Number.isFinite(coords.heading) && !session.motion) {
    session.setYaw((coords.heading * Math.PI) / 180);
    viewer?.setHeading(session.yaw);
  }
  if (
    !lastPos ||
    (Date.now() - lastSent >= 350 &&
      (Math.hypot(next.x - lastPos.x, next.z - lastPos.z) >= 0.35 ||
        Date.now() - lastSent >= 1200))
  )
    publishPos();
  refresh();
}
let gpsTicket = 0;
$("gps").onclick = () => {
  if (gpsActive) {
    gpsTicket++;
    stopGps();
    status("Practice walking enabled.");
    return;
  }
  if (!navigator.geolocation) {
    status("GPS unavailable. Use the practice arrows.");
    return;
  }
  const ticket = ++gpsTicket;
  gpsActive = true;
  gpsWaiting = true;
  lastFix = null;
  $("gps").textContent = "Use practice walking";
  $("pad").hidden = false;
  status("Waiting for a GPS fix. You can still walk in practice.");
  lastPos = null;
  geoWatch = navigator.geolocation.watchPosition(
    (p) => {
      if (ticket === gpsTicket && gpsActive) {
        if (gpsWaiting) status("GPS walking enabled.");
        gpsWaiting = false;
        $("pad").hidden = true;
        useFix(p.coords);
      }
    },
    (err) => {
      if (ticket !== gpsTicket) return;
      if (err.code === 1) {
        gpsTicket++;
        stopGps();
        status("GPS unavailable. Practice arrows are ready.");
        return;
      }
      gpsWaiting = true;
      $("pad").hidden = false;
      status("GPS signal lost. Waiting for a fix, or use practice arrows.");
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
  );
};
$("setAnchor").onclick = () => {
  const parts = $("anchor").value.trim().split(",");
  const [lat, lon] = parts.map(Number);
  if (
    parts.length !== 2 ||
    parts.some((v) => !v.trim()) ||
    !validAnchor(lat, lon)
  ) {
    status("Enter a latitude and longitude in range.");
    return;
  }
  Object.assign(anchor, { lat, lon });
  memory.set("fieldkit.anchor.v1", anchor);
  origin = null;
  memory.set(originKey, null);
  session.pos = { x: 0, z: 0 };
  selected = null;
  if (gpsActive && lastFix)
    useFix({ latitude: lastFix.lat, longitude: lastFix.lon });
  publishPos();
  viewer?.sync(state);
  refresh();
  status("Shared anchor set.");
  $("anchor").value = session.key;
};
$("motion").onclick = async () => {
  if (session.motion) {
    session.motion = false;
    $("motion").textContent = "Enable phone orientation";
    viewer?.syncControl();
    status("Touch camera enabled.");
    return;
  }
  try {
    const api = window.DeviceOrientationEvent;
    if (
      !api ||
      (api.requestPermission && (await api.requestPermission()) !== "granted")
    )
      throw Error();
    session.motion = true;
    $("motion").textContent = "Disable phone orientation";
    viewer?.syncControl();
    status("Waiting for phone orientation…");
  } catch {
    status("Orientation unavailable. Drag the 3D view to look around.");
  }
};
let receiveMotion = false,
  quietPose = null;
window.addEventListener("deviceorientation", (e) => {
  if (!session.motion) return;
  const pose = attitude(e);
  if (!pose) return;
  if (
    !quietPose ||
    Math.abs(delta(pose.yaw, quietPose.yaw)) > 0.1 ||
    Math.abs(pose.pitch - quietPose.pitch) > 0.1
  ) {
    wake();
    quietPose = pose;
  }
  session.pitch = pose.pitch;
  session.setYaw(pose.yaw);
  if (!receiveMotion) {
    receiveMotion = true;
    status("Phone orientation active.");
  }
});
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = src;
    tag.onload = resolve;
    tag.onerror = () => {
      tag.remove();
      reject(Error("Renderer could not load"));
    };
    document.head.append(tag);
  });
}
async function getViewer() {
  if (!viewerPromise)
    viewerPromise = (async () => {
      if (!window.BABYLON) await loadScript("/vendor/babylon.js");
      if (!BABYLON.GUI) await loadScript("/vendor/babylon.gui.js");
      const { makeScene } = await import("./scene.js");
      const instance = makeScene(
        $("renderCanvas"),
        session,
        selectObject,
        status,
      );
      instance.sync(state);
      viewer = instance;
      return instance;
    })().catch((e) => {
      viewerPromise = null;
      throw e;
    });
  return viewerPromise;
}
function show(next) {
  view = next;
  document.body.dataset.view = next;
  if (next !== "map") viewer?.sync(state);
  viewer?.setMode(next);
  $("map").hidden = next !== "map";
  $("renderCanvas").hidden = next === "map";
  for (const b of document.querySelectorAll("[data-view]"))
    b.setAttribute("aria-pressed", String(b.dataset.view === next));
  $("view-title").textContent = {
    map: "Glen map",
    scene: "Glen in 3D",
    ar: "Camera field",
  }[next];
  for (const id of ["minus", "plus", "scale"]) $(id).hidden = next !== "map";
  document.querySelector(".compass").hidden = next !== "map";
  $("gesture").hidden = next === "map";
  if (next === "map") $("gesture").textContent = "Enable gesture lab";
  refresh();
}
async function choose(next) {
  const ticket = ++version;
  wanted = next;
  if (next !== "ar") viewer?.clearCamera();
  if (next === "map") {
    show("map");
    status("Map view · north is up.");
    return;
  }
  try {
    const scene = await getViewer();
    if (ticket !== version) return;
    show("scene");
    if (next === "scene") {
      status("Drag to look around. Arrow keys or pad to walk in practice.");
      return;
    }
    status("Opening the rear camera…");
    try {
      if (
        (await scene.startCamera(() => {
          if (wanted === "ar") {
            choose("scene");
            status("Camera ended. Continuing in 3D.");
          }
        })) &&
        ticket === version
      ) {
        show("ar");
        status("Camera view · video stays on this device.");
      }
    } catch (err) {
      console.warn("Camera startup:", err.name, err.message);
      if (ticket === version) {
        wanted = "scene";
        show("scene");
        status("Camera unavailable. Continuing in 3D.");
      }
    }
  } catch {
    if (ticket === version) {
      wanted = "map";
      show("map");
      status("3D unavailable on this device. Map controls are ready.");
    }
  }
}
for (const b of document.querySelectorAll("[data-view]"))
  b.onclick = () => choose(b.dataset.view);
$("gesture").onclick = () => {
  if (viewer)
    $("gesture").textContent = viewer.toggleGesture()
      ? "Disable gesture lab"
      : "Enable gesture lab";
};
for (const event of ["visibilitychange", "pagehide"]) {
  window.addEventListener(event, () => {
    if (event === "pagehide" || document.hidden) {
      if (wanted === "ar") choose("scene");
      wake();
    } else wake();
  });
}
new ResizeObserver(refresh).observe($("field"));
show("map");
