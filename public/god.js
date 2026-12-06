const socket = io("/god");
const el = id => document.getElementById(id);
const code = new URLSearchParams(location.search).get("field");
if (code) el("code").value = code;
let timer;
socket.on("connect", () => { el("notice").textContent = "Ready to activate."; });
socket.on("disconnect", () => {
  clearTimeout(timer);
  el("activate").disabled = false;
  el("code").disabled = false;
  el("invite").hidden = true;
  el("notice").textContent = "Daemon disconnected. Activate again after reconnecting.";
});
el("auth").onsubmit = event => {
  event.preventDefault();
  if (!socket.connected) return;
  const field = el("code").value;
  socket.emit("activate", {code:field, cue:el("cue").value}, answer => {
    if (answer.error) { el("notice").textContent = answer.error; return; }
    el("cue").value = "";
    el("code").disabled = el("activate").disabled = true;
    const link = new URL("/", location.origin);
    link.searchParams.set("field", field);
    el("join").href = el("join").textContent = link.href;
    el("qr").src = "/join-qr?url=" + encodeURIComponent(link.href);
    el("invite").hidden = false;
  });
};
socket.on("fieldStatus", s => {
  el("notice").textContent = s.game + " · " + s.players + " player(s) · Group food " + s.group + " · Bear food " + s.bear;
});
socket.on("scheduleTurn", ({round, turn, delay}) => {
  clearTimeout(timer);
  timer = setTimeout(() => { if (socket.connected) socket.emit("turn", {round, turn}); }, delay);
});
