import { Room } from '../src/engine/room';
import { ScriptedBrain } from '../src/engine/script';
import type { Brain, RoomEvent } from '../src/engine/types';

/** A founder with a fake clock and a fake loudspeaker (15 characters a second). */
export class Rig {
  t = 0;
  events: RoomEvent[] = [];
  room: Room;
  private lines = new Map<number, { text: string; since?: number; ended: boolean }>();
  autoplay = true;

  constructor(brain: Brain = new ScriptedBrain(), patience = 1e9) {
    this.room = new Room({ brain, patience, now: () => this.t, emit: (e) => this.on(e) });
  }

  private on(e: RoomEvent) {
    this.events.push(e);
    if (e.t === 'line') this.lines.set(e.id, { text: '', ended: false });
    if (e.t === 'chunk') {
      const l = this.lines.get(e.id)!;
      l.text += e.text + ' ';
      l.since ??= this.t;
    }
    if (e.t === 'lineEnd') this.lines.get(e.id)!.ended = true;
    if (e.t === 'cancel') this.lines.delete(e.id);
  }

  async run(ms: number, until?: () => boolean) {
    const end = this.t + ms;
    while (this.t < end) {
      this.t += 50;
      await new Promise((r) => setImmediate(r));
      if (this.autoplay) for (const [id, l] of this.lines) {
        if (l.since === undefined) continue;
        const chars = Math.floor(((this.t - l.since) / 1000) * 15);
        this.room.input({ t: 'heard', id, chars });
        if (l.ended && chars >= l.text.length) { this.lines.delete(id); this.room.input({ t: 'played', id }); }
      }
      this.room.tick();
      if (until?.()) return true;
    }
    return false;
  }

  /** Speaks at about 2.5 words a second, sending partials the way a recogniser does. */
  async speak(text: string, finalAtEnd = true) {
    const words = text.split(' ');
    for (let i = 1; i <= words.length; i++) { this.room.input({ t: 'partial', text: words.slice(0, i).join(' ') }); await this.run(400); }
    if (finalAtEnd) this.room.input({ t: 'final', text });
  }

  of<T extends RoomEvent['t']>(t: T) { return this.events.filter((e): e is Extract<RoomEvent, { t: T }> => e.t === t); }
  private lastBusy = 0;
  /** How long nobody has been speaking. */
  get sinceLine() { if (this.busy) this.lastBusy = this.t; return this.t - this.lastBusy; }
  get busy() { return this.lines.size > 0; }
  quiet(ms = 60_000) { return this.run(ms, () => !this.busy && this.idle()); }
  private idleAt = -1;
  private idle() { if (this.busy) { this.idleAt = -1; return false; } if (this.idleAt < 0) this.idleAt = this.t; const ok = this.t - this.idleAt > 200; if (ok) this.idleAt = -1; return ok; }
}
