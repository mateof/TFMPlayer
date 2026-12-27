import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { Music } from 'lucide-react';
import { formatDuration } from '@/utils/format';
import { t } from '@/i18n';
import { clip, discRpm, playedRatio, tapeRadius, tonearmAngle, type SkinId } from './skins';
import { LOW_HIGH, useLevels } from './useLevels';
import './skins.css';
import './skin-themes.css';

export interface SkinProps {
  cover: string | null | undefined;
  title: string;
  artist: string;
  isPlaying: boolean;
  position: number;
  duration: number;
  /** Miniature of the skin picker: nothing moves and the audio is not analysed. */
  still?: boolean;
}

// Every skin fills a square. What spins is an HTML layer of its own (an SVG
// group would be repainted on every frame), drawn on a 200x200 or 400x400 SVG.

export function Layer({ children, size = 400, className = '', style }: { children: ReactNode; size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={`absolute inset-0 w-full h-full ${className}`} style={style} aria-hidden>
      {children}
    </svg>
  );
}

/** Square box placed by its centre and width, in % of the skin. */
export function Box({ cx, cy, width, className = '', style, children }: { cx: number; cy: number; width: number; className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div
      className={`absolute aspect-square ${className}`}
      style={{ left: `${cx - width / 2}%`, top: `${cy - width / 2}%`, width: `${width}%`, ...style }}
    >
      {children}
    </div>
  );
}

/**
 * Something that turns. The motor takes a moment to reach its speed and to
 * stop (`ramp`, in milliseconds); `rate` multiplies the speed without a jump.
 */
export function Spin({ on, seconds, rate = 1, ramp = 800, children }: { on: boolean; seconds: number; rate?: number; ramp?: number; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  const speed = useRef(0);
  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const goal = on ? rate : 0;
    if (goal === 0 && speed.current === 0) return;
    el.dataset.moving = 'true';
    // No animation with reduced motion
    const animation = el.getAnimations?.()[0];
    if (!animation) return;
    const from = speed.current;
    // Small changes of speed along the disc need no motor
    const length = on && from > 0 && Math.abs(goal - from) < goal * 0.2 ? 0 : ramp;
    const start = performance.now();
    let raf = 0;
    const step = () => {
      const t = length > 0 ? Math.min(1, (performance.now() - start) / length) : 1;
      // Speeds up gently and brakes the same way
      speed.current = from + (goal - from) * t * t * (3 - 2 * t);
      animation.playbackRate = speed.current;
      if (t < 1) raf = requestAnimationFrame(step);
      else if (goal === 0) el.dataset.moving = 'false';
    };
    step();
    return () => cancelAnimationFrame(raf);
  }, [on, rate, ramp]);
  return (
    <div ref={layer} className="skin-spin absolute inset-0" style={{ animationDuration: `${seconds}s` }}>
      {children}
    </div>
  );
}

/** The cover cut to a shape, or a note on the accent colour when there is none. */
export function CoverShape({ cover, x, y, width, height = width, shape }: { cover: SkinProps['cover']; x: number; y: number; width: number; height?: number; shape: ReactNode }) {
  const id = useId();
  const note = Math.min(width, height) * 0.4;
  return (
    <>
      <clipPath id={id}>{shape}</clipPath>
      <g clipPath={`url(#${id})`}>
        {cover ? (
          <image href={cover} x={x} y={y} width={width} height={height} preserveAspectRatio="xMidYMid slice" />
        ) : (
          <>
            <rect x={x} y={y} width={width} height={height} fill="var(--color-emerald-600)" />
            <Music x={x + (width - note) / 2} y={y + (height - note) / 2} width={note} height={note} color="#ffffff" opacity={0.75} />
          </>
        )}
      </g>
    </>
  );
}

/** The outline of what turns stays still, so it is always a perfect circle. */
function Round({ children, className = 'inset-0' }: { children: ReactNode; className?: string }) {
  return <div className={`absolute rounded-full overflow-hidden ${className}`}>{children}</div>;
}

const GROOVES = Array.from({ length: 18 }, (_, i) => 41 + i * 3.2);

export function Record({ cover, on, picture = false }: { cover: SkinProps['cover']; on: boolean; picture?: boolean }) {
  return (
    <>
      <Round>
      <Spin on={on} seconds={1.8}>
        <Layer size={200}>
          <rect width={200} height={200} fill="#101012" />
          {picture
            ? <CoverShape cover={cover} x={0} y={0} width={200} shape={<rect width={200} height={200} />} />
            : <CoverShape cover={cover} x={65} y={65} width={70} shape={<circle cx={100} cy={100} r={35} />} />}
          <g fill="none" stroke={picture ? '#000000' : '#ffffff'} strokeOpacity={picture ? 0.14 : 0.07}>
            {GROOVES.map((r) => <circle key={r} cx={100} cy={100} r={r} />)}
          </g>
          <circle cx={100} cy={100} r={3} fill="#e5e7eb" />
        </Layer>
      </Spin>
      </Round>
      <Layer size={200}><circle cx={100} cy={100} r={98.2} fill="none" stroke="#101012" strokeWidth={3} /></Layer>
      {/* The light stays still while the record turns */}
      <div className="skin-vinyl-shine absolute inset-0 rounded-full" />
    </>
  );
}

const BLUR_SIZE = 256;

/** The cover as the eye sees it at hundreds of turns per minute: smeared into rings. */
function MotionBlur({ cover, on }: { cover: string; on: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const ctx = canvas.current?.getContext('2d');
      if (!ctx) return;
      const copy = document.createElement('canvas');
      copy.width = copy.height = BLUR_SIZE;
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      ctx.globalAlpha = 1;
      ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, BLUR_SIZE, BLUR_SIZE);
      // Each pass mixes the picture with itself turned half as much: 128 angles in 7 passes
      for (let angle = Math.PI; angle > 0.04; angle /= 2) {
        copy.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.translate(BLUR_SIZE / 2, BLUR_SIZE / 2);
        ctx.rotate(angle);
        ctx.drawImage(copy, -BLUR_SIZE / 2, -BLUR_SIZE / 2);
        ctx.restore();
      }
    };
    image.src = cover;
    return () => { image.onload = null; };
  }, [cover]);
  return <canvas ref={canvas} width={BLUR_SIZE} height={BLUR_SIZE} data-on={on} className="skin-blur absolute inset-0 w-full h-full" />;
}

/** A compact disc on its spindle, in a steel rim. The print and the spindle turn: edge and light are still. */
export function Disc({ cover, on, played = 0, still = false }: { cover: SkinProps['cover']; on: boolean; played?: number; still?: boolean }) {
  const id = useId();
  // In whole steps, so the speed isn't touched several times per second
  const rate = Math.round(discRpm(played) / 5) * 5 / 60;
  return (
    <div className="absolute inset-0 rounded-full disc-shadow">
      <Round className="inset-[1.5%]">
        <Spin on={on} seconds={1} rate={rate} ramp={1100}>
          <Layer size={200}><CoverShape cover={cover} x={0} y={0} width={200} shape={<rect width={200} height={200} />} /></Layer>
        </Spin>
        {cover && !still && <MotionBlur cover={cover} on={on} />}
        <div className="skin-cd-shine absolute inset-0" />
      </Round>
      {/* The bare plastic around the hub, with the colours of the light */}
      <div className="disc-hologram absolute inset-[30.75%] rounded-full" />
      <Layer size={200}>
        <linearGradient id={`${id}rim`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#aeb3ba" /><stop offset="0.35" stopColor="#5d6269" />
          <stop offset="0.7" stopColor="#90959c" /><stop offset="1" stopColor="#4b4f55" />
        </linearGradient>
        <radialGradient id={`${id}hub`} cx="0.4" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#2c2e32" /><stop offset="0.6" stopColor="#141517" /><stop offset="1" stopColor="#060607" />
        </radialGradient>
        <radialGradient id={`${id}ball`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" /><stop offset="0.6" stopColor="#c4c7cb" /><stop offset="1" stopColor="#6f7378" />
        </radialGradient>
        <circle cx={100} cy={100} r={97.8} fill="none" stroke={`url(#${id}rim)`} strokeWidth={2.6} />
        <circle cx={100} cy={100} r={96.3} fill="none" stroke="#0b0c0d" strokeOpacity={0.7} strokeWidth={0.8} />
        <circle cx={100} cy={100} r={30} fill={`url(#${id}hub)`} stroke="#000000" strokeWidth={1} />
        <circle cx={100} cy={100} r={27.5} fill="none" stroke="#ffffff" strokeOpacity={0.1} strokeWidth={0.7} />
      </Layer>
      {/* Turns with the disc: same speed and same motor */}
      <Spin on={on} seconds={1} rate={rate} ramp={1100}>
        <Layer size={200}>
          <circle cx={100} cy={100} r={12} fill={`url(#${id}hub)`} stroke="#000000" strokeWidth={1.4} />
          <circle cx={100} cy={100} r={2.8} fill={`url(#${id}ball)`} />
          {[0, 120, 240].map((angle) => <circle key={angle} cx={100} cy={91} r={2.2} fill={`url(#${id}ball)`} transform={`rotate(${angle} 100 100)`} />)}
        </Layer>
      </Spin>
    </div>
  );
}

type ArtProps = Pick<SkinProps, 'cover' | 'title' | 'artist' | 'isPlaying' | 'position' | 'duration'>;

/** `bare`: without its box, when the whole player is the turntable. */
export function Turntable({ cover, isPlaying, position, duration, bare = false }: ArtProps & { bare?: boolean }) {
  const angle = tonearmAngle(playedRatio(position, duration), isPlaying);
  return (
    <>
      <Layer>
        {!bare && <rect width={400} height={400} rx={22} fill="#5b3a22" />}
        {!bare && <rect x={8} y={8} width={384} height={384} rx={16} fill="#2a2b30" />}
        <circle cx={176} cy={196} r={166} fill="#17181b" />
        <circle cx={352} cy={60} r={30} fill="#3f4148" />
        <circle cx={40} cy={366} r={11} fill="#3f4148" />
        <circle cx={40} cy={366} r={4} fill={isPlaying ? 'var(--color-emerald-400)' : '#17181b'} />
        {!bare && <rect x={360} y={250} width={8} height={100} rx={4} fill="#17181b" />}
        {!bare && <rect x={354} y={294} width={20} height={12} rx={3} fill="#9ca3af" />}
      </Layer>
      <Box cx={44} cy={49} width={78}><Record cover={cover} on={isPlaying} /></Box>
      <div className="skin-arm absolute inset-0" style={{ transformOrigin: '88% 15%', transform: `rotate(${angle}deg)` }}>
        <Layer>
          <rect x={341} y={22} width={22} height={26} rx={4} fill="#6b7280" />
          <rect x={349} y={44} width={6} height={214} rx={3} fill="#d1d5db" />
          <circle cx={352} cy={60} r={14} fill="#9ca3af" />
          <rect x={343} y={252} width={18} height={38} rx={4} fill="#e5e7eb" />
        </Layer>
      </div>
    </>
  );
}

function Sleeve({ cover, isPlaying }: SkinProps) {
  return (
    <>
      <Box cx={isPlaying ? 66 : 50} cy={50} width={64} className="skin-slide"><Record cover={cover} on={isPlaying} /></Box>
      <Layer className="drop-shadow-2xl">
        <CoverShape cover={cover} x={6} y={60} width={280} shape={<rect x={6} y={60} width={280} height={280} rx={5} />} />
        <rect x={278} y={60} width={8} height={280} fill="#000000" fillOpacity={0.25} />
      </Layer>
    </>
  );
}

function PortableCd({ cover, title, isPlaying, position, still }: SkinProps) {
  return (
    <>
      <Layer>
        <rect x={6} y={6} width={388} height={388} rx={90} fill="#0c0c0e" />
        <rect x={12} y={12} width={376} height={376} rx={84} fill="#2b2c30" />
        <circle cx={200} cy={176} r={152} fill="#151618" />
        <rect x={92} y={340} width={216} height={34} rx={8} fill="#9fb59a" />
        <text x={102} y={363} fontSize={17} fontFamily="monospace" fill="#1c2b1b">{formatDuration(position)}</text>
        <text x={298} y={362} fontSize={13} fontFamily="monospace" textAnchor="end" fill="#1c2b1b">{clip(title, 15)}</text>
      </Layer>
      <Box cx={50} cy={44} width={70}><Disc cover={cover} on={isPlaying} still={still} /></Box>
    </>
  );
}

function ReelHub({ cx, cy, width, on }: { cx: number; cy: number; width: number; on: boolean }) {
  return (
    <Box cx={cx} cy={cy} width={width}>
      <Spin on={on} seconds={3.5}>
        <Layer size={200}>
          <circle cx={100} cy={100} r={96} fill="#f3f4f6" />
          <circle cx={100} cy={100} r={66} fill="#1f2937" />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <rect key={a} x={91} y={32} width={18} height={26} fill="#f3f4f6" transform={`rotate(${a} 100 100)`} />
          ))}
        </Layer>
      </Spin>
    </Box>
  );
}

export function Cassette({ cover, title, artist, isPlaying, position, duration }: ArtProps) {
  const id = useId();
  const played = playedRatio(position, duration);
  return (
    <>
      <Layer className="drop-shadow-2xl">
        <rect x={4} y={74} width={392} height={252} rx={16} fill="#26282e" />
        <path d="M84 326 L98 284 H302 L316 326 Z" fill="#1a1b20" />
        {[[18, 88], [382, 88], [18, 312], [382, 312]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={5} fill="#6b7280" />)}
        <CoverShape cover={cover} x={32} y={90} width={336} height={186} shape={<rect x={32} y={90} width={336} height={186} rx={8} />} />
        <rect x={42} y={99} width={316} height={48} rx={4} fill="#faf7ee" />
        <text x={52} y={119} fontSize={16} fontWeight={700} fill="#1f2937">{clip(title, 34)}</text>
        <text x={52} y={138} fontSize={13} fill="#4b5563">{clip(artist, 40)}</text>
        <rect x={82} y={162} width={236} height={82} rx={41} fill="#26282e" />
        <clipPath id={id}><rect x={164} y={168} width={72} height={70} /></clipPath>
        <rect x={164} y={168} width={72} height={70} fill="#0b0c0f" />
        <g clipPath={`url(#${id})`} fill="#5a3b28">
          <circle cx={126} cy={203} r={tapeRadius(1 - played, 34, 84)} />
          <circle cx={274} cy={203} r={tapeRadius(played, 34, 84)} />
        </g>
        <rect x={164} y={168} width={72} height={70} fill="none" stroke="#6b7280" strokeWidth={2} />
        {[140, 260].map((x) => <circle key={x} cx={x} cy={308} r={6} fill="#0b0c0f" />)}
      </Layer>
      <ReelHub cx={31.5} cy={50.75} width={15} on={isPlaying} />
      <ReelHub cx={68.5} cy={50.75} width={15} on={isPlaying} />
    </>
  );
}

export function Speaker({ cx, cy = 61, width = 32, on }: { cx: number; cy?: number; width?: number; on: boolean }) {
  return (
    <Box cx={cx} cy={cy} width={width}>
      <Layer size={200}>
        <circle cx={100} cy={100} r={98} fill="#9ca3af" />
        <circle cx={100} cy={100} r={90} fill="#15161a" />
      </Layer>
      <div className="skin-pulse absolute inset-0" data-on={on}>
        <Layer size={200}>
          <circle cx={100} cy={100} r={74} fill="#2b2d34" />
          <circle cx={100} cy={100} r={56} fill="none" stroke="#3f424b" strokeWidth={4} />
          <circle cx={100} cy={100} r={26} fill="#4b4f5a" />
        </Layer>
      </div>
    </Box>
  );
}

function Boombox({ cover, title, isPlaying, position, duration }: SkinProps) {
  const played = playedRatio(position, duration);
  return (
    <>
      <Layer className="drop-shadow-2xl">
        <path d="M70 96 V58 Q70 44 84 44 H316 Q330 44 330 58 V96" fill="none" stroke="#6b7280" strokeWidth={14} />
        <rect x={4} y={90} width={392} height={240} rx={18} fill="#b8bec9" />
        <rect x={16} y={102} width={368} height={56} rx={8} fill="#23252b" />
        <rect x={26} y={112} width={348} height={36} rx={4} fill="#f5e6b8" />
        <text x={36} y={128} fontSize={13} fontWeight={700} fill="#3b2f14">{clip(title, 44)}</text>
        <path d="M36 139 H364" stroke="#3b2f14" strokeOpacity={0.4} strokeWidth={2} strokeDasharray="2 6" />
        <rect x={35 + 326 * played} y={132} width={4} height={14} fill="#dc2626" />
        <rect x={148} y={178} width={104} height={104} rx={8} fill="#23252b" />
        <CoverShape cover={cover} x={156} y={186} width={88} shape={<rect x={156} y={186} width={88} height={88} rx={4} />} />
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={149 + i * 21} y={isPlaying && i === 2 ? 297 : 292} width={18} height={18} rx={3} fill={isPlaying && i === 2 ? 'var(--color-emerald-500)' : '#4b5563'} />
        ))}
      </Layer>
      <Speaker cx={19.5} on={isPlaying} />
      <Speaker cx={80.5} on={isPlaying} />
    </>
  );
}

export function BigReel({ cx, cy = 30, width = 46, on, share }: { cx: number; cy?: number; width?: number; on: boolean; share: number }) {
  return (
    <Box cx={cx} cy={cy} width={width}>
      <Spin on={on} seconds={4}>
        <Layer size={200}>
          <circle cx={100} cy={100} r={tapeRadius(share, 42, 92)} fill="#4a2f1f" />
          <circle cx={100} cy={100} r={96} fill="none" stroke="#d1d5db" strokeWidth={6} />
          {[0, 120, 240].map((a) => (
            <path key={a} d="M86 66 L74 8 H126 L114 66 Z" fill="#d1d5db" transform={`rotate(${a} 100 100)`} />
          ))}
          <circle cx={100} cy={100} r={38} fill="#d1d5db" />
          <circle cx={100} cy={100} r={13} fill="#374151" />
        </Layer>
      </Spin>
    </Box>
  );
}

function ReelToReel({ cover, title, artist, isPlaying, position, duration }: SkinProps) {
  const played = playedRatio(position, duration);
  return (
    <>
      <Layer>
        <rect width={400} height={400} rx={20} fill="#6b4a2f" />
        <rect x={12} y={10} width={376} height={380} rx={8} fill="#b4bac4" />
        {/* Tape from one reel to the other through the heads */}
        <path d="M14 140 L60 246 H340 L386 140" fill="none" stroke="#4a2f1f" strokeWidth={3} />
        <rect x={130} y={226} width={140} height={36} rx={6} fill="#374151" />
        {[60, 340].map((x) => <circle key={x} cx={x} cy={240} r={10} fill="#4b5563" />)}
        <rect x={28} y={284} width={344} height={92} rx={8} fill="#23252b" />
        <CoverShape cover={cover} x={36} y={292} width={76} shape={<rect x={36} y={292} width={76} height={76} rx={4} />} />
        <text x={126} y={318} fontSize={17} fontWeight={700} fill="#f3f4f6">{clip(title, 25)}</text>
        <text x={126} y={338} fontSize={14} fill="#9ca3af">{clip(artist, 30)}</text>
        <text x={126} y={362} fontSize={17} fontFamily="monospace" fill="#fbbf24">{formatDuration(position)}</text>
      </Layer>
      <BigReel cx={26.5} on={isPlaying} share={1 - played} />
      <BigReel cx={73.5} on={isPlaying} share={played} />
    </>
  );
}

function MiniDisc({ cover, title, artist, isPlaying, still }: SkinProps) {
  return (
    <>
      <Layer className="drop-shadow-2xl">
        <path d="M40 24 H360 Q376 24 376 40 V360 Q376 376 360 376 H64 L24 336 V40 Q24 24 40 24 Z" fill="var(--color-emerald-600)" fillOpacity={0.55} />
        <circle cx={200} cy={176} r={140} fill="#0b0c0f" fillOpacity={0.45} />
      </Layer>
      <Box cx={50} cy={44} width={66}><Disc cover={cover} on={isPlaying} still={still} /></Box>
      <Layer>
        <rect x={40} y={312} width={250} height={52} rx={5} fill="#faf7ee" />
        <text x={50} y={334} fontSize={16} fontWeight={700} fill="#1f2937">{clip(title, 27)}</text>
        <text x={50} y={353} fontSize={13} fill="#4b5563">{clip(artist, 32)}</text>
        <rect x={304} y={120} width={72} height={112} rx={4} fill="#d1d5db" />
        <rect x={314} y={130} width={8} height={92} rx={4} fill="#9ca3af" />
        <path d="M40 24 H360 Q376 24 376 40 V60 L24 150 V40 Q24 24 40 24 Z" fill="#ffffff" fillOpacity={0.1} />
      </Layer>
    </>
  );
}

const NEEDLE_REST = -48;

/** Moves two needles with the level of the lows and of the rest of the music. */
function useNeedles(active: boolean) {
  const low = useRef<HTMLDivElement>(null);
  const high = useRef<HTMLDivElement>(null);

  useLevels(active, LOW_HIGH, 90, (levels) => {
    [low.current, high.current].forEach((el, i) => {
      if (el) el.style.transform = `rotate(${NEEDLE_REST + levels[i] * 96}deg)`;
    });
  });
  return { low, high };
}

function MeterFace({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 34)`}>
      <rect width={172} height={124} rx={8} fill="#f8e7b5" />
      <path d="M26 66 A88 88 0 0 1 112 32" fill="none" stroke="#3b2f14" strokeWidth={2.5} />
      <path d="M112 32 A88 88 0 0 1 146 66" fill="none" stroke="#dc2626" strokeWidth={5} />
      <text x={86} y={86} textAnchor="middle" fontSize={17} fontWeight={700} fill="#3b2f14">VU</text>
    </g>
  );
}

/** Two needle meters across the top of a 400x400 square. */
function MeterLayers({ active }: { active: boolean }) {
  const { low, high } = useNeedles(active);
  const needle = (x: number) => (
    <Layer><rect x={x - 1.5} y={62} width={3} height={90} fill="#1f2937" /></Layer>
  );
  return (
    <>
      <Layer>
        <MeterFace x={20} />
        <MeterFace x={208} />
      </Layer>
      <div ref={low} className="absolute inset-0" style={{ transformOrigin: '26.5% 38%', transform: `rotate(${NEEDLE_REST}deg)` }}>{needle(106)}</div>
      <div ref={high} className="absolute inset-0" style={{ transformOrigin: '73.5% 38%', transform: `rotate(${NEEDLE_REST}deg)` }}>{needle(294)}</div>
      <Layer>
        {[20, 208].map((x) => <path key={x} d={`M${x} 144 H${x + 172} V158 H${x} Z`} fill="#16171b" />)}
      </Layer>
    </>
  );
}

/** The meters alone, as wide as their parent. */
export function Meters({ active }: { active: boolean }) {
  return (
    <div className="relative w-full overflow-hidden rounded-md" style={{ aspectRatio: '360 / 124' }} aria-hidden>
      <div className="absolute aspect-square" style={{ width: '111.11%', left: '-5.56%', top: '-27.42%' }}>
        <MeterLayers active={active} />
      </div>
    </div>
  );
}

function HiFi({ cover, title, artist, isPlaying, still }: SkinProps) {
  return (
    <>
      <Layer>
        <rect width={400} height={400} rx={18} fill="#16171b" />
        <rect x={8} y={8} width={384} height={384} rx={12} fill="#2b2d34" />
      </Layer>
      <MeterLayers active={isPlaying && !still} />
      <Layer>
        <CoverShape cover={cover} x={20} y={180} width={196} shape={<rect x={20} y={180} width={196} height={196} rx={6} />} />
        <rect x={228} y={180} width={152} height={70} rx={6} fill="#071a14" />
        <text x={238} y={208} fontSize={15} fontWeight={700} fill="var(--color-emerald-400)">{clip(title, 16)}</text>
        <text x={238} y={232} fontSize={13} fill="var(--color-emerald-400)" opacity={0.75}>{clip(artist, 19)}</text>
        <circle cx={304} cy={316} r={52} fill="#16171b" />
        <circle cx={304} cy={316} r={45} fill="#8b909c" />
        <circle cx={304} cy={316} r={36} fill="#a9aeb9" />
        <rect x={302} y={274} width={4} height={20} rx={2} fill="#16171b" />
        <circle cx={372} cy={368} r={4} fill={isPlaying ? 'var(--color-emerald-400)' : '#4b5563'} />
      </Layer>
    </>
  );
}

function Pocket({ cover, title, artist, isPlaying, position, duration }: SkinProps) {
  return (
    <Layer className="drop-shadow-2xl">
      <rect x={78} y={2} width={244} height={396} rx={26} fill="#e8eaee" />
      <rect x={96} y={20} width={208} height={168} rx={8} fill="#0f1115" />
      <CoverShape cover={cover} x={104} y={30} width={92} shape={<rect x={104} y={30} width={92} height={92} rx={3} />} />
      <text x={204} y={56} fontSize={12} fontWeight={700} fill="#ffffff">{clip(title, 14)}</text>
      <text x={204} y={74} fontSize={11} fill="#9ca3af">{clip(artist, 16)}</text>
      {isPlaying
        ? <path d="M206 96 L218 103 L206 110 Z" fill="var(--color-emerald-400)" />
        : <path d="M206 96 h4 v14 h-4 Z M213 96 h4 v14 h-4 Z" fill="#9ca3af" />}
      <rect x={104} y={142} width={192} height={6} rx={3} fill="#374151" />
      <rect x={104} y={142} width={192 * playedRatio(position, duration)} height={6} rx={3} fill="var(--color-emerald-400)" />
      <text x={104} y={170} fontSize={11} fill="#9ca3af">{formatDuration(position)}</text>
      <text x={296} y={170} fontSize={11} textAnchor="end" fill="#9ca3af">{formatDuration(duration)}</text>
      <circle cx={200} cy={292} r={84} fill="#ffffff" stroke="#cbd0d8" strokeWidth={2} />
      <circle cx={200} cy={292} r={30} fill="#e8eaee" stroke="#cbd0d8" strokeWidth={2} />
      <g fill="#9aa1ad">
        <text x={200} y={234} textAnchor="middle" fontSize={13} fontWeight={700} letterSpacing={1}>MENU</text>
        <path d="M252 285 L262 292 L252 299 Z M262 285 L272 292 L262 299 Z" />
        <path d="M148 285 L138 292 L148 299 Z M138 285 L128 292 L138 299 Z" />
        <path d="M188 345 L200 352 L188 359 Z M204 345 h4 v14 h-4 Z M211 345 h4 v14 h-4 Z" />
      </g>
    </Layer>
  );
}

function Polaroid({ cover, title, artist }: SkinProps) {
  return (
    <Layer className="drop-shadow-2xl">
      <g transform="rotate(-3 200 200)">
        <rect x={36} y={12} width={328} height={376} rx={4} fill="#fbfaf5" />
        <CoverShape cover={cover} x={56} y={32} width={288} shape={<rect x={56} y={32} width={288} height={288} />} />
        <g textAnchor="middle" fontFamily="'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive" fill="#27303f">
          <text x={200} y={350} fontSize={19}>{clip(title, 28)}</text>
          <text x={200} y={374} fontSize={14} fillOpacity={0.7}>{clip(artist, 36)}</text>
        </g>
      </g>
    </Layer>
  );
}

function Halo({ cover, isPlaying, position, duration }: SkinProps) {
  const length = 2 * Math.PI * 186;
  return (
    <>
      <div className="skin-pulse absolute inset-[6%] rounded-full bg-emerald-500/40 blur-2xl" data-on={isPlaying} />
      <Box cx={50} cy={50} width={84}>
        <Spin on={isPlaying} seconds={30}>
          <Layer size={200}>
            <CoverShape cover={cover} x={0} y={0} width={200} shape={<circle cx={100} cy={100} r={100} />} />
          </Layer>
        </Spin>
      </Box>
      <Layer>
        <g fill="none" strokeWidth={8} transform="rotate(-90 200 200)">
          <circle cx={200} cy={200} r={186} stroke="#94a3b8" strokeOpacity={0.3} />
          <circle
            cx={200} cy={200} r={186} stroke="var(--color-emerald-400)"
            strokeDasharray={`${length * playedRatio(position, duration)} ${length}`}
          />
        </g>
      </Layer>
    </>
  );
}

/** Miniature of the DJ decks. */
function DjDeck({ cover, accent, square = false }: { cover: SkinProps['cover']; accent: string; square?: boolean }) {
  const pads = ['#22c55e', '#f97316', '#3b82f6', '#eab308'];
  return (
    <Layer className="drop-shadow-2xl">
      <rect x={50} y={2} width={300} height={396} rx={16} fill="#1f2024" />
      <rect x={70} y={18} width={260} height={92} rx={5} fill="#05070b" />
      {Array.from({ length: 24 }, (_, i) => {
        const h = 12 + 50 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6));
        return <rect key={i} x={80 + i * 10} y={64 - h / 2} width={6} height={h} fill={i % 4 ? accent : '#ffffff'} />;
      })}
      {pads.map((c, i) => <rect key={c} x={70 + i * 67} y={122} width={59} height={20} rx={3} fill={c} />)}
      <circle cx={188} cy={248} r={96} fill="#050506" />
      <circle cx={188} cy={248} r={89} fill="none" stroke={accent} strokeWidth={6} />
      <circle cx={188} cy={248} r={80} fill="#33353b" />
      <CoverShape cover={cover} x={146} y={206} width={84} shape={<circle cx={188} cy={248} r={42} />} />
      <rect x={308} y={160} width={8} height={170} rx={4} fill="#000000" />
      <rect x={298} y={232} width={28} height={18} rx={3} fill="#9ca3af" />
      {['#fb923c', '#22c55e'].map((c, i) => (
        <rect key={c} x={72 + i * 44} y={350} width={34} height={34} rx={square ? 5 : 17} fill="#1c1d21" stroke={c} strokeWidth={4} />
      ))}
    </Layer>
  );
}

function PlainCover({ cover }: SkinProps) {
  return (
    <div className="absolute inset-0 rounded-2xl overflow-hidden bg-slate-700 shadow-2xl flex items-center justify-center">
      {cover
        ? <img src={cover} alt="" className="w-full h-full object-cover" />
        : <Music className="w-1/3 h-1/3 text-slate-500" aria-hidden />}
    </div>
  );
}

const RENDERERS: Record<SkinId, (props: SkinProps) => ReactNode> = {
  cover: PlainCover,
  turntable: Turntable,
  sleeve: Sleeve,
  picture: ({ cover, isPlaying }) => <Record cover={cover} on={isPlaying} picture />,
  cd: ({ cover, isPlaying, still }) => <Disc cover={cover} on={isPlaying} still={still} />,
  discman: PortableCd,
  cassette: Cassette,
  boombox: Boombox,
  reel: ReelToReel,
  minidisc: MiniDisc,
  hifi: HiFi,
  pocket: Pocket,
  polaroid: Polaroid,
  halo: Halo,
  pioneer: ({ cover }) => <DjDeck cover={cover} accent="#38a8ff" />,
  denon: ({ cover }) => <DjDeck cover={cover} accent="#34e07f" square />
};

/** Artwork of the full player drawn as the chosen skin. Fills its (square) parent. */
export function PlayerSkin({ skin, ...props }: SkinProps & { skin: SkinId }) {
  const Skin = RENDERERS[skin];
  return (
    <div className="absolute inset-0 select-none" {...(props.still ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t('Cover') })}>
      <Skin {...props} />
    </div>
  );
}
