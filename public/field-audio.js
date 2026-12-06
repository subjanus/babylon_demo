// An original eight-bar field tune. Numbers are semitones above middle C.
const melody = [
  [4, 7, 9, null], [7, 4, 2, null], [0, 4, 7, 4], [2, null, null, null],
  [5, 9, 12, null], [9, 7, 4, null], [2, 5, 2, -1], [0, null, null, null],
];
const bass = [-12,-12,-15,-17,-7,-8,-17,-12];
const hz = note => 261.626 * 2 ** (note / 12);

export function fieldAudio(button) {
  const Context = window.AudioContext || window.webkitAudioContext;
  let ctx, master, timer, beat = 0, nextBeat = 0, enabled = false;
  if (!Context) button.hidden = true;

  function tone(freq, at, duration, volume, type = "sine", endFreq = freq) {
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    osc.frequency.exponentialRampToValueAtTime(endFreq, at + duration);
    env.gain.setValueAtTime(.0001, at);
    env.gain.exponentialRampToValueAtTime(volume, at + .012);
    env.gain.exponentialRampToValueAtTime(.0001, at + duration);
    osc.connect(env).connect(master);
    osc.onended = () => { osc.disconnect(); env.disconnect(); };
    osc.start(at); osc.stop(at + duration);
  }

  function music() {
    if (!enabled || document.hidden || ctx.state !== "running") return;
    const now = ctx.currentTime;
    nextBeat = Math.max(now + .01, nextBeat);
    while (nextBeat < now + .2) {
      const bar = Math.floor(beat / 4), slot = beat % 4, note = melody[bar][slot];
      if (slot === 0) tone(hz(bass[bar]), nextBeat, .85, .044);
      if (note !== null) tone(hz(note), nextBeat, .46, .055, "triangle");
      beat = (beat + 1) % 32;
      nextBeat += .42;
    }
  }

  function label() {
    button.textContent = enabled ? "Sound on" : "Sound off";
    button.setAttribute("aria-pressed", String(enabled));
  }
  async function playback() {
    clearInterval(timer);
    if (!ctx) return;
    if (!enabled || document.hidden) {
      master.gain.value = 0;
      await ctx.suspend().catch(() => {});
      return;
    }
    try {
      await ctx.resume();
      if (!enabled || document.hidden) return;
      master.gain.value = .65;
      clearInterval(timer);
      music();
      timer = setInterval(music, 100);
    } catch {
      enabled = false; label();
    }
  }
  button.onclick = () => {
    if (!ctx) {
      ctx = new Context();
      master = ctx.createGain();
      master.connect(ctx.destination);
    }
    enabled = !enabled;
    label(); playback();
  };
  document.addEventListener("visibilitychange", playback);

  return function encounterSounds(old, game) {
    if (!enabled || document.hidden || ctx.state !== "running" || !old || game?.id !== old.id) return;
    const now = ctx.currentTime + .01;
    if (game.carrots.length < old.carrots.length) {
      tone(784, now, .09, .16);
      tone(1175, now + .065, .17, .13);
    }
    if (game.turn > old.turn) {
      const pitch = [392, 494, 440, 587][(game.turn-1) % 4];
      tone(pitch, now, .17, .14, "triangle");
      tone(pitch * 1.5, now + .085, .15, .09);
      if (game.bear && old.bear && (game.bear.x !== old.bear.x || game.bear.z !== old.bear.z)) {
        tone(145, now + .26, .14, .21, "triangle", 60);
        tone(116, now + .43, .16, .18, "triangle", 49);
      }
    }
  };
}
