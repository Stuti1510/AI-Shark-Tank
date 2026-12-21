import { useRef } from 'react';
import { still, useTick } from './Creature';
import { loudness } from './voice/ears';

interface Bubble { x: number; y: number; r: number; v: number; p: number }

/**
 * The tank. Its surface is the founder's microphone: speak and the water moves.
 * `depth` runs from 0 (daylight) to 1 (seabed) and darkens everything.
 */
export function Water({ depth, talkX }: { depth: number; talkX?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = useRef({ d: depth, mic: 0, bubbles: [] as Bubble[], w: 0, h: 0 });

  useTick((t, dt) => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const k = s.current;
    const dpr = Math.min(devicePixelRatio, 1.5);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    k.d += (depth - k.d) * Math.min(1, dt * 1.2);
    k.mic += (loudness.mic - k.mic) * Math.min(1, dt * 14);

    g.fillStyle = '#d5f3ea';
    g.fillRect(0, 0, w, h);
    const top = Math.min(92, h * 0.13);
    // Three flat sheets of water, each darker and lower, sinking with the founder.
    const sheets: [number, string, number][] = [[top, mix('#58c9bf', '#0d6b7c', k.d), 1], [top + h * 0.2, mix('#26a5a5', '#0a4f68', k.d), 0.55], [top + h * 0.5, mix('#12808c', '#08344e', k.d), 0.35], [top + h * 0.76, mix('#0c6376', '#06263c', k.d), 0.2]];
    for (const [i, [y, color, amp]] of sheets.entries()) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w + 12; x += 12) {
        const swell = still ? 0 : Math.sin(x * 0.008 + t * (0.9 - i * 0.15) + i * 2) * 7;
        const voice = Math.sin(x * 0.035 + t * 9) * Math.sin(x * 0.011 - t * 3) * k.mic * 34;
        g.lineTo(x, y + (swell + voice) * (i ? amp * 1.4 : 1));
      }
      g.lineTo(w, h);
      g.fill();
    }
    if (!still) {
      if (Math.random() < dt * (1.2 + (talkX !== undefined ? loudness.shark * 26 : 0))) {
        const near = talkX !== undefined && Math.random() < 0.85;
        k.bubbles.push({ x: near ? talkX * w + (Math.random() - 0.5) * 60 : Math.random() * w, y: near ? h * 0.42 : h + 10, r: 2 + Math.random() * 7, v: 50 + Math.random() * 70, p: Math.random() * 6 });
      }
      g.strokeStyle = 'rgba(244,252,248,.6)';
      g.lineWidth = 2;
      k.bubbles = k.bubbles.filter((b) => b.y > top + b.r);
      for (const b of k.bubbles) {
        b.y -= b.v * dt;
        g.beginPath();
        g.arc(b.x + Math.sin(t * 2 + b.p) * 6, b.y, b.r, 0, 7);
        g.stroke();
      }
    }
  });
  return <canvas ref={ref} className="water" aria-hidden="true" />;
}

function mix(a: string, b: string, t: number) {
  const p = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t)).join()})`;
}

/** The founder, in a cage, on a cable. */
export function Cage({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 200" className={`cage ${className}`} aria-hidden="true">
      <path d="M80 0v26" stroke="#0b2338" strokeWidth="5" />
      <circle cx="80" cy="30" r="9" fill="none" stroke="#0b2338" strokeWidth="6" />
      <rect x="52" y="122" width="56" height="60" rx="16" fill="#ff6247" />
      <path d="M52 146c-14 4-18 14-16 26M108 146c14 4 18 14 16 26" stroke="#ff6247" strokeWidth="15" strokeLinecap="round" fill="none" />
      <circle cx="80" cy="94" r="38" fill="#ffc62b" /><rect x="50" y="122" width="60" height="12" rx="6" fill="#d99400" />
      <circle cx="80" cy="94" r="26" fill="#0b2338" /><circle cx="80" cy="94" r="22" fill="#bfeee5" />
      <g fill="#0b2338"><circle cx="72" cy="92" r="3.6" /><circle cx="88" cy="92" r="3.6" /></g><path d="M74 103q6 4 12 0" stroke="#0b2338" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M62 78q8-9 18-8" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g stroke="#0b2338" strokeWidth="6" fill="none"><path d="M14 58 Q80 20 146 58 V190 H14Z" strokeLinejoin="round" /><path d="M14 146H146" strokeWidth="5" /><path d="M36 48V190M124 48V190" strokeWidth="4" /></g>
    </svg>
  );
}
