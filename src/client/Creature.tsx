import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import type { SharkId } from '../engine/types';

/** Every animated thing shares one animation frame. */
type Tick = (t: number, dt: number) => void;
const ticks = new Set<Tick>();
let last = 0;
function loop(ms: number) {
  const t = ms / 1000;
  const dt = Math.min(0.05, t - last);
  last = t;
  for (const f of ticks) f(t, dt);
  if (ticks.size) requestAnimationFrame(loop);
}
export function useTick(f: Tick) {
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => {
    const g: Tick = (t, dt) => ref.current(t, dt);
    if (!ticks.size) requestAnimationFrame(loop);
    ticks.add(g);
    return () => { ticks.delete(g); };
  }, []);
}
export const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const pointer = { x: 0.5, y: 0.5 };
if (typeof window !== 'undefined') addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });

export interface CreatureProps {
  id: SharkId;
  /** 0..100. Drives how they hold themselves. */
  mood: number;
  talking?: boolean;
  /** Wants the microphone, 0..1. */
  eager?: number;
  /** Element to look at. Defaults to the pointer. */
  watch?: RefObject<Element | null>;
}

interface Pose { jaw: number; mad: number; glad: number; eager: number }

export function Creature({ id, mood, talking = false, eager = 0, watch }: CreatureProps) {
  const svg = useRef<SVGSVGElement>(null);
  const uid = useId();
  const pose = useRef<Pose>({ jaw: 0, mad: 0, glad: 0, eager: 0 });
  const seed = id.charCodeAt(0) * 1.7;
  const Body = BODIES[id];

  useTick((t, dt) => {
    const el = svg.current;
    if (!el) return;
    const p = pose.current;
    const go = (from: number, to: number, speed: number) => from + (to - from) * Math.min(1, dt * speed);
    const syllable = talking ? Math.max(0, Math.sin(t * 17 + seed) * 0.55 + Math.sin(t * 29) * 0.35 + 0.35) : 0;
    p.jaw = go(p.jaw, syllable, 26);
    p.mad = go(p.mad, Math.max(0, (46 - mood) / 46), 4);
    p.glad = go(p.glad, Math.max(0, (mood - 55) / 45), 4);
    p.eager = go(p.eager, eager, 7);
    const s = el.style;
    s.setProperty('--jaw', p.jaw.toFixed(3));
    s.setProperty('--mad', p.mad.toFixed(3));
    s.setProperty('--glad', p.glad.toFixed(3));
    s.setProperty('--eager', p.eager.toFixed(3));
    s.setProperty('--sway', still ? '0' : Math.sin(t * 1.1 + seed).toFixed(3));
    s.setProperty('--flap', still ? '0' : Math.sin(t * 2.3 + seed).toFixed(3));

    const box = el.getBoundingClientRect();
    let tx = pointer.x;
    let ty = pointer.y;
    const w = watch?.current?.getBoundingClientRect();
    if (w) { tx = w.left + w.width / 2; ty = w.top + w.height / 2; }
    const dx = tx - (box.left + box.width / 2);
    const dy = ty - (box.top + box.height * 0.4);
    const d = Math.hypot(dx, dy) || 1;
    const reach = Math.min(1, d / 160);
    s.setProperty('--lx', ((dx / d) * reach).toFixed(3));
    s.setProperty('--ly', ((dy / d) * reach).toFixed(3));
    if (id === 'octavia') tentacles(el, t, p);
  });

  return (
    <svg ref={svg} viewBox="0 0 300 300" className={`creature ${id}`} aria-hidden="true" overflow="visible">
      <Body uid={uid} />
    </svg>
  );
}

function Eye({ x, y, r, pupil = 0.5, white = '#fff', lid, blink = 0 }: { x: number; y: number; r: number; pupil?: number; white?: string; lid: string; blink?: number }) {
  const clip = useId();
  return (
    <g transform={`translate(${x} ${y})`}>
      <clipPath id={clip}><circle r={r} /></clipPath>
      <circle r={r} fill={white} />
      <g clipPath={`url(#${clip})`}>
        <g className="look" style={{ ['--r' as string]: `${r * 0.42}px` }}>
          <circle r={r * pupil} fill="#0b2338" />
          <circle cx={r * 0.18} cy={-r * 0.2} r={r * 0.14} fill="#fff" />
        </g>
        <rect className="lid" x={-r - 1} y={-r * 3 - 1} width={r * 2 + 2} height={r * 2 + 1} fill={lid} style={{ ['--h' as string]: `${r * 2}px`, animationDelay: `${blink}s` }} />
      </g>
    </g>
  );
}

/** A row of triangles along the curve of Margo's lip. */
function teeth(n: number, from: number, to: number, depth: number, len: number) {
  const at = (u: number) => [94 + 112 * u, 160 + depth * 2 * u * (1 - u)] as const;
  let d = '';
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(from + ((to - from) * i) / n);
    const [bx, by] = at(from + ((to - from) * (i + 1)) / n);
    d += `M${ax} ${ay}L${bx} ${by}L${(ax + bx) / 2} ${(ay + by) / 2 + len}Z`;
  }
  return d;
}

const Margo = () => (
  <g className="float">
    <path className="finL" d="M88 190 C40 196 14 226 2 262 C44 258 80 246 108 226Z" fill="#4d7690" />
    <path className="finR" d="M212 190 C260 196 286 226 298 262 C256 258 220 246 192 226Z" fill="#4d7690" />
    <path d="M150 -6 C158 26 170 44 190 62 L112 62 C132 46 146 26 150 -6Z" fill="#4d7690" />
    <path d="M150 40 C214 40 236 108 230 172 C224 238 190 284 150 296 C110 284 76 238 70 172 C64 108 86 40 150 40Z" fill="#6b98b2" />
    <path d="M150 128 C196 128 222 150 222 184 C216 240 186 280 150 292 C114 280 84 240 78 184 C78 150 104 128 150 128Z" fill="#f3faf7" />
    <g stroke="#4d7690" strokeWidth="4" strokeLinecap="round"><path d="M80 206q8 10 8 22M90 202q8 10 8 22M220 206q-8 10-8 22M210 202q-8 10-8 22" fill="none" /></g>
    <g className="jaw-drop" style={{ ['--open' as string]: '20px' }}>
      <path d="M94 160 Q150 240 206 160 Q150 176 94 160Z" fill="#6d1730" />
      <path d={teeth(9, 0.14, 0.86, 80, -13)} fill="#fff" />
    </g>
    <path d="M90 158 Q150 176 210 158 L206 152 Q150 166 94 152Z" fill="#dcebea" />
    <path d={teeth(9, 0.06, 0.94, 17, 17)} fill="#fff" />
    <Eye x={104} y={114} r={14} pupil={0.62} lid="#6b98b2" blink={0.4} />
    <Eye x={196} y={114} r={14} pupil={0.62} lid="#6b98b2" blink={0.4} />
    <g className="brows" stroke="#2f536b" strokeWidth="7" strokeLinecap="round"><path className="browL" d="M86 94l34 4" /><path className="browR" d="M214 94l-34 4" /></g>
    <g fill="#2f536b"><circle cx="142" cy="120" r="3" /><circle cx="158" cy="120" r="3" /></g>
    <g fill="#ffd9cf" stroke="#e8a394" strokeWidth="1.5">{[96, 108, 121, 135, 150, 165, 179, 192, 204].map((x) => <circle key={x} cx={x} cy={238 + 22 * (1 - ((x - 150) / 58) ** 2)} r="7" />)}</g>
  </g>
);

const SPIKES = Array.from({ length: 22 }, (_, i) => (i / 22) * 360);
const Baz = () => (
  <g className="float">
    <g className="puff">
      <g fill="#e08a00">{SPIKES.map((a) => <path key={a} className="spike" d="M-9 -96 L0 -126 L9 -96Z" transform={`translate(150 154) rotate(${a})`} />)}</g>
      <path className="finL" d="M52 150 C20 126 6 140 0 166 C18 184 40 182 58 170Z" fill="#e08a00" />
      <path className="finR" d="M248 150 C280 126 294 140 300 166 C282 184 260 182 242 170Z" fill="#e08a00" />
      <circle cx="150" cy="154" r="104" fill="#ffc62b" />
      <path d="M52 188 A104 104 0 0 0 248 188 Q150 158 52 188Z" fill="#fff2c4" />
      <g fill="#e08a00"><circle cx="92" cy="78" r="9" /><circle cx="118" cy="64" r="6" /><circle cx="206" cy="76" r="10" /><circle cx="182" cy="62" r="5" /><circle cx="68" cy="106" r="6" /></g>
      <Eye x={102} y={124} r={29} pupil={0.42} lid="#f0b00f" blink={1.9} />
      <Eye x={198} y={124} r={29} pupil={0.42} lid="#f0b00f" blink={1.9} />
      <g className="brows" stroke="#a85c00" strokeWidth="11" strokeLinecap="round"><path className="browL" d="M74 84l46 4" /><path className="browR" d="M226 84l-46 4" /></g>
      <g className="jaw-drop" style={{ ['--open' as string]: '22px' }}><path d="M112 188 Q150 246 188 188Z" fill="#8c1c2c" /><ellipse cx="150" cy="212" rx="18" ry="9" fill="#ff7f6e" /><path d="M106 186 Q150 250 194 186" fill="none" stroke="#ff6247" strokeWidth="13" strokeLinecap="round" /></g>
      <path d="M106 186 Q128 172 150 184 Q172 172 194 186 Q150 198 106 186Z" fill="#ff6247" stroke="#ff6247" strokeWidth="6" strokeLinejoin="round" />
      <path d="M150 254 L112 238 L112 276Z M150 254 L188 238 L188 276Z" fill="#0b2338" /><circle cx="150" cy="256" r="9" fill="#ff6247" />
    </g>
  </g>
);

const ARMS = 8;
function tentacles(el: SVGSVGElement, t: number, p: Pose) {
  const arms = el.querySelectorAll<SVGPathElement>('.arm');
  const props = el.querySelectorAll<SVGGElement>('.prop');
  arms.forEach((a, i) => {
    const side = i - (ARMS - 1) / 2;
    const swing = still ? 0 : Math.sin(t * (1.3 + p.eager) + i * 0.9);
    const x0 = 150 + side * 17;
    const lift = Math.abs(side) > 2.4 ? 74 + p.eager * 26 : 0;
    const x1 = 150 + side * 32 + swing * 7;
    const x2 = 150 + side * (Math.abs(side) > 2.4 ? 42 : 34) + swing * 13;
    const y2 = 288 - lift + Math.cos(t * 1.4 + i) * (still ? 0 : 6);
    a.setAttribute('d', `M${x0} 178 C${x0 + side * 4} 232 ${x1} ${270 - lift * 0.1} ${x2} ${y2}`);
    const which = i === 0 ? 0 : i === 7 ? 1 : -1;
    if (which >= 0) props[which]?.setAttribute('transform', `translate(${x2} ${y2}) rotate(${side * 3 + swing * 8})`);
  });
}
const Octavia = () => (
  <g className="float">
    <g stroke="#d9472f" strokeWidth="25" strokeLinecap="round" fill="none">{Array.from({ length: ARMS }, (_, i) => <path key={i} className="arm" stroke={i % 2 ? '#d9472f' : '#f2664b'} d="M150 178L150 280" />)}</g>
    <g className="prop"><rect x="-15" y="-46" width="30" height="50" rx="6" fill="#0b2338" /><rect x="-11" y="-40" width="22" height="34" fill="#8fe3d6" /></g>
    <g className="prop"><path d="M-17 -34h34l-4 38h-26z" fill="#fff" /><rect x="-20" y="-41" width="40" height="9" rx="4" fill="#0b2338" /><rect x="-16" y="-22" width="32" height="13" fill="#ffc62b" /></g>
    <path d="M150 12 C226 12 246 74 232 122 C226 148 226 164 232 190 C204 212 96 212 68 190 C74 164 74 148 68 122 C54 74 74 12 150 12Z" fill="#f2664b" />
    <g fill="#ff9a80"><circle cx="108" cy="46" r="13" /><circle cx="136" cy="30" r="7" /><circle cx="196" cy="50" r="10" /><circle cx="90" cy="72" r="6" /></g>
    <Eye x={116} y={112} r={23} pupil={0.46} lid="#f2664b" blink={3.1} />
    <Eye x={184} y={112} r={23} pupil={0.46} lid="#f2664b" blink={3.1} />
    <g fill="none" stroke="#0b2338" strokeWidth="5"><circle cx="116" cy="112" r="28" /><circle cx="184" cy="112" r="28" /><path d="M144 110q6-5 12 0M88 106l-16-6M212 106l16-6" /></g>
    <g className="brows" stroke="#a42e1b" strokeWidth="7" strokeLinecap="round"><path className="browL" d="M96 72l34 2" /><path className="browR" d="M204 72l-34 2" /></g>
    <g className="jaw-drop" style={{ ['--open' as string]: '12px' }}><path d="M130 164 Q150 190 170 164Z" fill="#7d1f35" /></g>
    <path className="smile" vectorEffect="non-scaling-stroke" d="M126 163 Q150 172 174 163" fill="none" stroke="#7d1f35" strokeWidth="6" strokeLinecap="round" />
  </g>
);

const Silas = ({ uid }: { uid: string }) => (
  <g className="float">
    <radialGradient id={`${uid}g`}><stop offset="0" stopColor="#fff6b8" /><stop offset=".25" stopColor="#ffe066" stopOpacity=".85" /><stop offset="1" stopColor="#ffe066" stopOpacity="0" /></radialGradient>
    <path className="finL" d="M66 200 C30 190 14 208 4 236 C32 250 62 240 80 226Z" fill="#4f2d73" />
    <path className="finR" d="M234 200 C270 190 286 208 296 236 C268 250 238 240 220 226Z" fill="#4f2d73" />
    <g className="lure"><path d="M150 70 C150 14 196 -18 228 14" fill="none" stroke="#4f2d73" strokeWidth="9" strokeLinecap="round" /><circle className="glow" cx="231" cy="24" r="66" fill={`url(#${uid}g)`} /><circle cx="231" cy="24" r="14" fill="#fff2a1" /></g>
    <path d="M150 52 C222 52 250 108 248 168 C246 240 206 282 150 282 C94 282 54 240 52 168 C50 108 78 52 150 52Z" fill="#7747a3" />
    <g fill="#8f5fbd"><circle cx="92" cy="92" r="8" /><circle cx="112" cy="76" r="5" /><circle cx="214" cy="96" r="9" /><circle cx="196" cy="78" r="5" /></g>
    <Eye x={108} y={128} r={21} pupil={0.36} white="#fdf6d8" lid="#653a8d" blink={5.2} />
    <Eye x={192} y={128} r={21} pupil={0.36} white="#fdf6d8" lid="#653a8d" blink={5.2} />
    <path d="M84 116 Q108 100 132 120 M216 116 Q192 100 168 120" stroke="#653a8d" strokeWidth="13" strokeLinecap="round" fill="none" />
    <circle cx="192" cy="128" r="27" fill="none" stroke="#ffd64a" strokeWidth="5" /><path d="M217 140 Q236 176 222 214" fill="none" stroke="#ffd64a" strokeWidth="3" />
    <g className="jaw-drop" style={{ ['--open' as string]: '14px' }}>
      <path d="M62 186 Q150 232 238 186 Q236 268 150 272 Q64 268 62 186Z" fill="#5b3283" />
      <path d="M72 190 Q150 228 228 190 Q222 214 150 226 Q78 214 72 190Z" fill="#250f36" />
      <path d="M80 208l6-38 12 46zM106 218l7-50 13 53zM138 224l10-38 12 38zM174 220l12-52 9 47zM202 214l12-44 6 36z" fill="#fff9e3" />
    </g>
    <path d="M62 184 Q150 214 238 184" fill="none" stroke="#5b3283" strokeWidth="9" strokeLinecap="round" />
    <path d="M126 184l5 26 9-23zM162 187l8 25 6-28z" fill="#fff9e3" />
  </g>
);

const Ingrid = () => (
  <g className="float">
    <path d="M150 44 C246 44 282 122 270 196 C262 252 214 284 150 284 C86 284 38 252 30 196 C18 122 54 44 150 44Z" fill="#7a4a2c" />
    <g fill="#a8693d"><path d="M62 92l36-28 18 42-32 26zM238 92l-36-28-18 42 32 26zM44 148l34-8 10 46-44 12zM256 148l-34-8-10 46 44 12z" /></g>
    <path className="finL" d="M74 214 C26 210 4 242 6 280 C50 286 88 268 104 244Z" fill="#6fae5c" /><path className="finR" d="M226 214 C274 210 296 242 294 280 C250 286 212 268 196 244Z" fill="#6fae5c" />
    <path d="M94 244 Q150 210 206 244 L222 292 Q150 312 78 292Z" fill="#ff6247" /><path d="M98 260l-10 32M124 254l-6 44M176 254l6 44M202 260l10 32" stroke="#c93f27" strokeWidth="4" />
    <g className="nod">
      <path d="M150 74 C200 74 220 112 216 152 C214 206 186 242 150 242 C114 242 86 206 84 152 C80 112 100 74 150 74Z" fill="#8cc573" />
      <g fill="none" stroke="#5f984d" strokeWidth="4" strokeLinecap="round"><path d="M122 94q28-12 56 0M130 106q20-8 40 0M92 172q8 6 8 16M208 172q-8 6-8 16" /></g>
      <Eye x={116} y={140} r={18} pupil={0.52} lid="#7ab662" blink={2.4} /><Eye x={184} y={140} r={18} pupil={0.52} lid="#7ab662" blink={2.4} />
      <path d="M95 132 Q116 116 137 132L137 126 Q116 104 95 126Z M163 132 Q184 116 205 132L205 126 Q184 104 163 126Z" fill="#7ab662" />
      <g fill="none" stroke="#fff" strokeWidth="4"><path d="M94 156a24 18 0 0 0 46 0zM160 156a24 18 0 0 0 46 0zM140 157h20" /></g>
      <path d="M144 166l-3 6M156 166l3 6" stroke="#5f984d" strokeWidth="4" strokeLinecap="round" />
      <g className="jaw-drop" style={{ ['--open' as string]: '11px' }}><path d="M118 196 Q150 226 182 196Z" fill="#5e2b20" /></g>
      <path className="smile" vectorEffect="non-scaling-stroke" d="M112 194 Q150 208 188 194" fill="none" stroke="#4b7f3b" strokeWidth="7" strokeLinecap="round" />
    </g>
  </g>
);

const BODIES: Record<SharkId, (p: { uid: string }) => ReactNode> = { margo: Margo, baz: Baz, octavia: Octavia, silas: Silas, ingrid: Ingrid };
