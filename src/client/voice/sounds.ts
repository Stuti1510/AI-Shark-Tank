/** Two tiny sound effects, made on the spot. */
let ctx: AudioContext | undefined;
const audio = () => { ctx ??= new AudioContext(); void ctx.resume(); return ctx; };

/** Jaws closing: a short falling knock. */
export function snap() {
  try {
    const a = audio();
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(210, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(48, a.currentTime + 0.14);
    g.gain.setValueAtTime(0.32, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.18);
    o.connect(g).connect(a.destination);
    o.start(); o.stop(a.currentTime + 0.2);
  } catch { /* sound is a bonus */ }
}

/** Something large swimming away: filtered noise. */
export function splash() {
  try {
    const a = audio();
    const b = a.createBuffer(1, a.sampleRate * 0.9, a.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const s = a.createBufferSource();
    s.buffer = b;
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1400, a.currentTime);
    f.frequency.exponentialRampToValueAtTime(140, a.currentTime + 0.8);
    const g = a.createGain();
    g.gain.value = 0.16;
    s.connect(f).connect(g).connect(a.destination);
    s.start();
  } catch { /* sound is a bonus */ }
}
