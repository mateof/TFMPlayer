import { useRef, type ChangeEvent, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Pause, Play, Repeat, Repeat1, RotateCcw, RotateCw, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { formatDuration } from '@/utils/format';
import { t } from '@/i18n';
import type { Track } from '@/types/models';
import { FavoriteButton } from '../FavoriteButton';
import { angleAt, playedRatio, ringValue, turnBy } from './skins';

/** Everything a device needs to show and drive the player. */
export interface FaceProps {
  track: Track;
  cover: string | null | undefined;
  title: string;
  artist: string;
  /** Channel (or folder) the music comes from. */
  place: string;
  /** Technical data under the title (desktop). */
  chips: string[];
  index: number;
  total: number;
  isPlaying: boolean;
  isLoading: boolean;
  position: number;
  duration: number;
  /** Preloaded stretches, in seconds. */
  ranges: { start: number; end: number }[];
  seekInput: {
    value: number;
    onChange: (e: ChangeEvent<HTMLInputElement>) => void;
    onPointerDown: () => void;
    onTouchStart: () => void;
  };
  volume: number;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  shuffle: boolean;
  toggleShuffle: () => void;
  repeatMode: 'none' | 'one' | 'all';
  cycleRepeatMode: () => void;
  previous: () => void;
  next: () => void;
  togglePlayPause: () => void;
  /** Jump buttons, when they are enabled in the settings. */
  skip: { back: number; forward: number; by: (seconds: number) => void } | null;
  showQueue: () => void;
  showInfo: () => void;
  /** Close, timer, skin... (on the phone; the desktop has its own header). */
  bar: ReactNode;
  /** Queue or details, shown inside the device instead of the artwork. */
  panel: ReactNode;
  /** Swipe to change track, on the artwork. */
  swipe: { handlers: object; style: CSSProperties };
}

type P = { p: FaceProps };

function Key({ label, onClick, on, children, className = '' }: { label: string; onClick: () => void; on?: boolean; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`face-key ${on ? 'text-emerald-400' : ''} ${className}`}
    >
      {children}
    </button>
  );
}

export function PlayKey({ p, className = '' }: P & { className?: string }) {
  return (
    <button
      type="button"
      data-part="play"
      data-on={p.isPlaying}
      disabled={p.isLoading}
      aria-label={p.isPlaying ? t('Pause') : t('Play')}
      onClick={(e) => { e.stopPropagation(); p.togglePlayPause(); }}
      className={`face-play ${className}`}
    >
      {p.isLoading
        ? <div className="w-1/2 aspect-square border-3 rounded-full animate-spin" />
        : p.isPlaying
          ? <Pause fill="currentColor" aria-hidden />
          : <Play fill="currentColor" aria-hidden />}
    </button>
  );
}

export function PreviousKey({ p }: P) {
  return <Key label={t('Previous track')} onClick={p.previous}><SkipBack className="w-7 h-7" fill="currentColor" aria-hidden /></Key>;
}

export function NextKey({ p }: P) {
  return <Key label={t('Next track')} onClick={p.next}><SkipForward className="w-7 h-7" fill="currentColor" aria-hidden /></Key>;
}

export function ShuffleKey({ p }: P) {
  return <Key label={t('Shuffle')} on={p.shuffle} onClick={p.toggleShuffle}><Shuffle className="w-5 h-5" aria-hidden /></Key>;
}

export function RepeatKey({ p }: P) {
  const mode = p.repeatMode === 'one' ? t('This track') : p.repeatMode === 'all' ? t('All tracks') : t('Off');
  return (
    <Key label={t('Repeat: {mode}', { mode })} on={p.repeatMode !== 'none'} onClick={p.cycleRepeatMode}>
      {p.repeatMode === 'one' ? <Repeat1 className="w-5 h-5" aria-hidden /> : <Repeat className="w-5 h-5" aria-hidden />}
    </Key>
  );
}

function SkipKey({ p, forward = false }: P & { forward?: boolean }) {
  if (!p.skip) return null;
  const { back, forward: ahead, by } = p.skip;
  const count = forward ? ahead : back;
  const Icon = forward ? RotateCw : RotateCcw;
  return (
    <Key
      label={forward ? t('Forward {count} seconds', { count }) : t('Back {count} seconds', { count })}
      onClick={() => by(forward ? count : -count)}
    >
      <Icon className="w-5 h-5" aria-hidden />
      <span className="text-[10px] leading-none tabular-nums">{count}s</span>
    </Key>
  );
}

/** Shuffle, repeat and the jumps. */
export function Modes({ p }: P) {
  return (
    <div data-part="controls" className="face-row">
      <ShuffleKey p={p} /><SkipKey p={p} /><SkipKey p={p} forward /><RepeatKey p={p} />
    </div>
  );
}

/** One row with every key; play can live elsewhere in the device. */
export function Transport({ p, play = true }: P & { play?: boolean }) {
  return (
    <div data-part="controls" className="face-row">
      <ShuffleKey p={p} />
      <SkipKey p={p} />
      <PreviousKey p={p} />
      {play && <PlayKey p={p} />}
      <NextKey p={p} />
      <SkipKey p={p} forward />
      <RepeatKey p={p} />
    </div>
  );
}

export function SeekBar({ p }: P) {
  const percent = (seconds: number) => `${playedRatio(seconds, p.duration) * 100}%`;
  return (
    <div data-part="seek" className="face-seek">
      <div className="face-track">
        {p.ranges.map((r, i) => (
          <div key={i} className="face-loaded" style={{ left: percent(r.start), width: percent(r.end - r.start) }} />
        ))}
        <div className="face-played" style={{ width: percent(p.position) }} />
      </div>
      <input type="range" min={0} max={p.duration || 100} step="any" aria-label={t('Seek')} {...p.seekInput} className="relative w-full track-transparent" />
    </div>
  );
}

export function Times({ p }: P) {
  return (
    <div className="flex justify-between text-xs text-slate-400 tabular-nums">
      <span>{formatDuration(p.position)}</span>
      <span>{formatDuration(p.duration)}</span>
    </div>
  );
}

/** Seek bar bent around a disc. The hidden slider is for the keyboard and screen readers. */
export function SeekRing({ p }: P) {
  const last = useRef<number | null>(null);
  const length = 2 * Math.PI * 95;
  const played = playedRatio(p.position, p.duration);
  const move = (e: PointerEvent<SVGCircleElement>) => {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const ratio = ringValue(angleAt(e.clientX, e.clientY, box), last.current);
    last.current = ratio;
    p.seekInput.onChange({ target: { value: String(ratio * p.duration) } } as ChangeEvent<HTMLInputElement>);
  };
  return (
    <>
      <input type="range" min={0} max={p.duration || 100} step="any" aria-label={t('Seek')} {...p.seekInput} className="sr-only peer" />
      <svg viewBox="0 0 200 200" className="face-ring absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
        <g fill="none" transform="rotate(-90 100 100)">
          <circle cx={100} cy={100} r={95} stroke="var(--color-slate-600)" strokeWidth={3} />
          <circle cx={100} cy={100} r={95} stroke="var(--color-emerald-400)" strokeWidth={4} strokeDasharray={`${length * played} ${length}`} />
          <circle cx={195} cy={100} r={5} fill="var(--color-emerald-400)" stroke="none" transform={`rotate(${played * 360} 100 100)`} />
        </g>
        <circle
          cx={100} cy={100} r={94} fill="none" stroke="transparent" strokeWidth={16} data-no-dismiss
          className="cursor-pointer touch-none" style={{ pointerEvents: 'stroke' }}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (!p.duration) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = null;
            p.seekInput.onPointerDown();
            move(e);
          }}
          onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}
        />
      </svg>
    </>
  );
}

export function VolumeBar({ p }: P) {
  return (
    <div data-part="volume" className="flex items-center gap-2 min-w-0">
      <button type="button" onClick={p.toggleMute} aria-label={p.volume === 0 ? t('Unmute') : t('Mute')} className="p-2 -ml-2 text-slate-400">
        {p.volume === 0 ? <VolumeX className="w-5 h-5" aria-hidden /> : <Volume2 className="w-5 h-5" aria-hidden />}
      </button>
      <input
        type="range" min={0} max={1} step={0.01} value={p.volume} aria-label={t('Volume')}
        onChange={(e) => p.setVolume(parseFloat(e.target.value))} className="flex-1 min-w-0"
      />
    </div>
  );
}

/** The sliding fader at the side of a turntable, over its artwork. */
export function VolumeFader({ p }: P) {
  return (
    <input
      type="range" min={0} max={1} step={0.01} value={p.volume} aria-label={t('Volume')} aria-orientation="vertical"
      onChange={(e) => p.setVolume(parseFloat(e.target.value))}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="face-fader"
    />
  );
}

/** Turning a wheel or a knob with the finger changes the volume. A tap still reaches the buttons on it. */
function useTurn(volume: number, setVolume: (volume: number) => void) {
  const drag = useRef<{ angle: number; volume: number; moved: number } | null>(null);
  const turned = useRef(false);
  const end = () => { drag.current = null; };
  return {
    'data-no-dismiss': true,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      turned.current = false;
      drag.current = { angle: angleAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()), volume, moved: 0 };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d) return;
      const angle = angleAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
      const step = turnBy(d.angle, angle);
      d.angle = angle;
      d.moved += step;
      if (!turned.current) {
        if (Math.abs(d.moved) < 12) return;
        turned.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      d.volume = Math.min(1, Math.max(0, d.volume + step / 270));
      setVolume(d.volume);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: () => { if (!turned.current) end(); },
    onClickCapture: (e: React.MouseEvent) => {
      if (turned.current) e.stopPropagation();
      turned.current = false;
    }
  };
}

export function Knob({ p }: P) {
  const turn = useTurn(p.volume, p.setVolume);
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key];
    if (!step) return;
    // The arrows also seek in the whole app
    e.preventDefault();
    e.stopPropagation();
    p.setVolume(Math.min(1, Math.max(0, p.volume + step)));
  };
  return (
    <div className="face-knob">
      <div
        {...turn} role="slider" tabIndex={0} aria-label={t('Volume')}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.volume * 100)}
        onKeyDown={onKeyDown} className="face-knob-cap touch-none"
      >
        <div className="absolute inset-0" style={{ transform: `rotate(${-135 + p.volume * 270}deg)` }}><i /></div>
      </div>
      <span aria-hidden>{t('Volume')}</span>
    </div>
  );
}

/** Click wheel of the pocket player: its four keys, and turning it for the volume. */
export function Wheel({ p }: P) {
  const turn = useTurn(p.volume, p.setVolume);
  return (
    <div {...turn} className="pocket-wheel touch-none">
      <Key label={t('Queue')} onClick={p.showQueue} className="top-0 inset-x-1/4 wheel-end text-base font-bold tracking-wider">MENU</Key>
      <Key label={t('Previous track')} onClick={p.previous} className="left-0 inset-y-1/4 w-[34%]"><SkipBack className="w-7 h-7" fill="currentColor" aria-hidden /></Key>
      <Key label={t('Next track')} onClick={p.next} className="right-0 inset-y-1/4 w-[34%]"><SkipForward className="w-7 h-7" fill="currentColor" aria-hidden /></Key>
      <Key label={p.isPlaying ? t('Pause') : t('Play')} onClick={p.togglePlayPause} className="bottom-0 inset-x-1/4 wheel-end">
        <span className={`flex ${p.isLoading ? 'animate-pulse' : ''}`}><Play className="w-6 h-6" fill="currentColor" aria-hidden /><Pause className="w-6 h-6" fill="currentColor" aria-hidden /></span>
      </Key>
      <Key label={t('Details')} onClick={p.showInfo} className="pocket-centre inset-[33%]">{null}</Key>
    </div>
  );
}

/** Title, artist and the heart. */
export function Info({ p, align = 'left' }: P & { align?: 'left' | 'center' }) {
  return (
    <div data-part="info" className="flex items-center gap-2 min-w-0">
      {align === 'center' && <span className="w-9 shrink-0" aria-hidden />}
      <div className={`flex-1 min-w-0 ${align === 'center' ? 'text-center' : ''}`}>
        <p className="text-[11px] text-slate-400 truncate">
          {p.place}{p.total > 1 && <span className="tabular-nums"> · {p.index + 1}/{p.total}</span>}
        </p>
        <h1 className="text-xl font-bold text-white truncate" title={p.title}>{p.title}</h1>
        <p className="text-sm text-slate-300 truncate">{p.artist}</p>
        {p.chips.length > 0 && <p className="mt-1 text-xs text-slate-400 truncate tabular-nums">{p.chips.join(' · ')}</p>}
      </div>
      <FavoriteButton track={p.track} className="shrink-0" />
    </div>
  );
}

/** Room for the artwork, as big as fits with its proportions; the queue and the details open here. */
export function Stage({ p, ratio = 1, className = '', children }: P & { ratio?: number; className?: string; children: ReactNode }) {
  if (p.panel) return <div className="flex-1 min-h-0 flex flex-col">{p.panel}</div>;
  return (
    <div className={`face-stage ${className}`}>
      <div
        {...p.swipe.handlers}
        onClick={p.showInfo}
        className="relative cursor-pointer select-none touch-pan-y"
        style={{ width: `min(100cqw, ${ratio * 100}cqh)`, aspectRatio: ratio, ...p.swipe.style }}
      >
        {children}
      </div>
    </div>
  );
}
