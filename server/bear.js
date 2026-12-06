// One operator per invite code. The browser requests turns, the server settles them.
const { randomUUID } = require("crypto");
const TURN_MS = 3000;
const { PATCH_RADIUS, FEED_RANGE, distance, stepBear, warnPlayers } = require("./bear-behavior");
const validCode = value => typeof value === "string" && /^[a-z0-9_-]{1,40}$/.test(value);
function installBear(io, clients, cue) {
  const fields = new Map();
  const codes = new Map();
  const gods = io.of("/god");
  function members(field) {
    return Object.entries(clients).filter(([id, p]) => codes.get(id) === field.code &&
      p.role === "player" && p.anchorKey && (!field.game || p.anchorKey === field.game.anchor));
  }
  function publish(field) {
    const roster = members(field);
    if (!roster.length && field.game) {
      field.game = null;
      return publish(field);
    }
    const first = roster[0]?.[0];
    const eligible = new Set(roster.map(([id]) => id));
    // Before starting, offer the encounter in the first player's anchor only.
    const anchor = first && clients[first].anchorKey;
    for (const [id, code] of codes) {
      if (code !== field.code) continue;
      io.to(id).emit("bearState", eligible.has(id) && clients[id].anchorKey === anchor
        ? { game: field.game, canStart: id === first && (!field.game || field.game.phase === "ended") } : null);
    }
    field.operator.emit("fieldStatus", { players: roster.length, game: field.game?.phase || "ready",
      group: field.game?.group || 0, bear: field.game?.food || 0 });
  }
  function schedule(field) {
    field.due = Date.now() + TURN_MS;
    field.operator.emit("scheduleTurn", { round: field.game.id, turn: field.game.turn, delay: TURN_MS });
  }
  function mark(roster) {
    return roster.map(([, p]) => ({ x: p.relX, z: p.relZ }));
  }
  function finish(game) {
    if (game.food < 6 && game.group >= 0) return false;
    game.phase = "ended";
    game.message = game.food >= 6 ? "The bear is happy!" : "The group ran out of food.";
    game.marks = [];
    return true;
  }
  function advance(field) {
    const g = field.game, roster = members(field);
    const people = mark(roster);
    if (!people.length) return publish(field);
    const hits = people.filter(p => g.marks.some(m => Math.hypot(p.x-m.x, p.z-m.z) <= PATCH_RADIUS)).length;
    g.group -= hits;
    g.food += hits;
    g.turn++;
    if (!finish(g)) {
      g.bear = stepBear(g.bear, people);
      g.marks = warnPlayers(g, people);
      schedule(field);
    }
    publish(field);
  }
  gods.on("connection", socket => {
    let field;
    socket.on("activate", (data, ack) => {
      if (typeof ack !== "function") return;
      if (field || !cue || data?.cue !== cue || !validCode(data?.code))
        return ack({ error: "Check the server cue and field code." });
      if (fields.has(data.code)) return ack({error:"This field already has an active daemon."});
      field = { code: data.code, operator: socket, game: null };
      fields.set(field.code, field);
      ack({ok:true});
      publish(field);
    });
    socket.on("turn", data => {
      const g = field?.game;
      if (g?.phase !== "bear" || data?.round !== g.id || data?.turn !== g.turn) return;
      const remaining = field.due - Date.now();
      if (remaining > 0) return socket.emit("scheduleTurn", { ...data, delay: remaining });
      advance(field);
    });
    socket.on("disconnect", () => {
      if (!field) return;
      fields.delete(field.code);
      for (const [id, code] of codes) if (code === field.code) io.to(id).emit("bearState", null);
    });
  });
  return {
    join(socket) {
      const code = socket.handshake.auth?.field ?? "glen";
      if (!validCode(code)) return;
      codes.set(socket.id, code);
      socket.on("bearAction", action => {
        const f = fields.get(code);
        if (!f) return;
        const roster = members(f);
        if (!roster.some(([id]) => id === socket.id)) return;
        const p = clients[socket.id], g = f.game;
        if (action?.type === "start" && roster[0][0] === socket.id && (!g || g.phase === "ended") &&
            (action.round ?? null) === (g?.id ?? null)) {
          const cave = { x:p.relX, z:p.relZ + 4 };
          const carrots = Array.from({length:10}, (_, i) => {
            const a = (i + .25) * Math.PI / 5, r = 5 + i%3;
            return { id:i, x:p.relX+r*Math.cos(a), z:p.relZ+r*Math.sin(a), value:1+i%3 };
          });
          f.game = { id:randomUUID(), anchor:p.anchorKey, phase:"forage", group:0, food:0,
            cave, carrots, bear:null, marks:[], radius:PATCH_RADIUS, turn:0 };
        } else if (!g || action?.round !== g.id || g.phase === "ended") return;
        else if (action.type === "carrot") {
          const i = g.carrots.findIndex(c => c.id === action.id);
          if (i < 0) return;
          g.group += g.carrots.splice(i,1)[0].value;
        } else if (action.type === "bear" && g.phase === "bear") {
          if (distance(g.bear, {x:p.relX, z:p.relZ}) > FEED_RANGE)
            return socket.emit("bearNotice", "Move within 5 m of the bear to feed it.");
          if (g.group < 1)
            return socket.emit("bearNotice", "Gather a carrot first. The group has no food to offer.");
          g.group--;
          g.food++;
          finish(g);
        } else if (action.type === "cave" && g.phase === "forage") {
          g.phase = "bear"; g.bear = {...g.cave}; g.marks = warnPlayers(g, mark(roster));
          schedule(f);
        } else return;
        publish(f);
      });
    },
    changed(id) { const f = fields.get(codes.get(id)); if (f) publish(f); },
    leave(id) { const f = fields.get(codes.get(id)); codes.delete(id); if (f) publish(f); }
  };
}
module.exports = { installBear, validCode };
