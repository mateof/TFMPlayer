import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { Pause, Play } from 'lucide-react';
import { scratchEngine } from '@/services/audio/ScratchEngine';
import { useSettingsStore } from '@/stores/settingsStore';
import { cuesOf, useCueStore } from '@/stores/cueStore';
import { formatDuration } from '@/utils/format';
import { t } from '@/i18n';
import { CoverShape, Layer, Spin } from './PlayerSkin';
import { Info, Knob, Modes, NextKey, PreviousKey, SeekBar, Stage, Times, type FaceProps } from './parts';
import { angleAt, playedRatio, tempoLabel, turnBy } from './skins';
import { useTurn } from './useTurn';
import { LOW_MID_HIGH, useLevels } from './useLevels';
import './dj.css';

export type DjModel = 'pioneer' | 'denon';
type P = { p: FaceProps };

/** Seconds of music in one turn of the edge of the jog wheel, for searching. */
const JOG_SECONDS = 15;
/** ...and in one turn of the platter: a record at 33 turns per minute. */
const PLATTER_SECONDS = 1.8;
/** Resting the finger this long stops the platter; a shorter touch is a tap. */
const HOLD_MS = 120;
const PAD_COLOURS = ['#22c55e', '#f97316', '#3b82f6', '#eab308', '#ec4899', '#06b6d4', '#a855f7', '#ef4444'];
const WAVE = { width: 640, height: 112, step: 4 };
const WAVE_COLOURS: Record<DjModel, string[]> = {
  pioneer: ['#1d6ff2', '#f59e0b', '#ffffff'],
  denon: ['#2563eb', '#22c55e', '#f8fafc']
};

/** Waveform of what has just sounded: lows, mids and highs, with "now" on the right. */
function LiveWave({ p, model }: P & { model: DjModel }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const history = useRef<number[][]>([]);
  const lastSample = useRef(0);
  useLevels(p.isPlaying, LOW_MID_HIGH, 25, (levels, now) => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || now - lastSample.current < 24) return;
    lastSample.current = now;
    // Paused: the wave stays as it was
    if (levels.some((l) => l > 0)) history.current.push([...levels]);
    history.current = history.current.slice(-WAVE.width / WAVE.step);
    ctx.clearRect(0, 0, WAVE.width, WAVE.height);
    const start = WAVE.width - history.current.length * WAVE.step;
    // Each band is drawn over the previous one and is shorter
    [1, 0.72, 0.5].forEach((scale, band) => {
      ctx.fillStyle = WAVE_COLOURS[model][band];
      history.current.forEach((sample, i) => {
        const h = Math.max(2, sample[band] ** 1.6 * scale * WAVE.height);
        ctx.fillRect(start + i * WAVE.step, (WAVE.height - h) / 2, WAVE.step - 1, h);
      });
    });
  });
  return (
    <div className="dj-wave" aria-hidden>
      <canvas ref={canvas} width={WAVE.width} height={WAVE.height} />
    </div>
  );
}

/** Column of LEDs with the level of the music. */
function LedMeter({ active }: { active: boolean }) {
  const lit = useRef<(HTMLElement | null)[]>([]);
  useLevels(active, LOW_MID_HIGH, 60, (levels) => {
    [levels[0], (levels[1] + levels[2]) / 2].forEach((level, i) => {
      const el = lit.current[i];
      // Whole segments, as LEDs do
      if (el) el.style.clipPath = `inset(${100 - Math.round(Math.min(1, level * 1.15) * 12) / 12 * 100}% 0 0 0)`;
    });
  });
  return (
    <div className="dj-meter" aria-hidden>
      {[0, 1].map((i) => <span key={i}><i ref={(el) => { lit.current[i] = el; }} style={{ clipPath: 'inset(100% 0 0 0)' }} /></span>)}
    </div>
  );
}

/** The hand on the platter. `turned` gets the degrees it moves. */
function useScratch(p: FaceProps, turned: (degrees: number) => void) {
  const [held, setHeld] = useState(false);
  const hand = useRef<{ angle: number; degrees: number; moved: number; holding: boolean; timer: number } | null>(null);
  const wasHeld = useRef(false);

  useEffect(() => {
    void scratchEngine.attach();
    // The system may take the finger away (notifications, screen off)
    const stop = () => { if (document.hidden) scratchEngine.release(); };
    document.addEventListener('visibilitychange', stop);
    return () => {
      document.removeEventListener('visibilitychange', stop);
      clearTimeout(hand.current?.timer);
      scratchEngine.detach();
    };
  }, []);
  useEffect(() => scratchEngine.setPlaying(p.isPlaying), [p.isPlaying]);

  const angleOf = (e: PointerEvent<HTMLDivElement>) => angleAt(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
  const end = () => {
    const h = hand.current;
    hand.current = null;
    if (!h) return;
    clearTimeout(h.timer);
    if (!h.holding) return;
    scratchEngine.release();
    setHeld(false);
    // Playing, the song goes on where it would be; paused, it stays where the platter was left
    if (!p.isPlaying && h.degrees !== 0) p.seek(Math.min(p.duration, Math.max(0, p.position + (h.degrees / 360) * PLATTER_SECONDS)));
  };
  return {
    held,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        wasHeld.current = false;
        const el = e.currentTarget;
        const h = { angle: angleOf(e), degrees: 0, moved: 0, holding: false, timer: 0 };
        const hold = () => {
          if (hand.current !== h || h.holding || !scratchEngine.hold()) return;
          h.holding = wasHeld.current = true;
          el.setPointerCapture(e.pointerId);
          setHeld(true);
        };
        h.timer = window.setTimeout(hold, HOLD_MS);
        hand.current = h;
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        const h = hand.current;
        if (!h) return;
        const angle = angleOf(e);
        const step = turnBy(h.angle, angle);
        h.angle = angle;
        h.moved += step;
        if (!h.holding) {
          if (Math.abs(h.moved) < 4 || !scratchEngine.hold()) return;
          clearTimeout(h.timer);
          h.holding = wasHeld.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(true);
        }
        // Holding it, only the edge of the wheel searches
        e.stopPropagation();
        h.degrees += step;
        turned(step);
        scratchEngine.move((h.degrees / 360) * PLATTER_SECONDS);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onClick: (e: React.MouseEvent) => { if (wasHeld.current) e.stopPropagation(); }
    }
  };
}

/** The platter scratches; the lit edge moves through the song. */
function Jog({ p, model }: P & { model: DjModel }) {
  const glow = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const target = useRef(0);
  const angle = useRef(0);
  const rotate = (degrees: number) => {
    angle.current += degrees;
    if (plate.current) plate.current.style.transform = `rotate(${angle.current}deg)`;
  };
  const scratch = useScratch(p, rotate);
  useLevels(p.isPlaying, LOW_MID_HIGH, 110, ([low]) => {
    if (glow.current) glow.current.style.opacity = String(p.isPlaying ? 0.45 + 0.55 * low : 0.3);
  });
  const turn = useTurn((step, first) => {
    if (!p.duration) return;
    if (first) {
      target.current = p.position;
      p.seekInput.onPointerDown();
    }
    target.current = Math.min(p.duration, Math.max(0, target.current + (step / 360) * JOG_SECONDS));
    rotate(step);
    p.seekInput.onChange({ target: { value: String(target.current) } } as ChangeEvent<HTMLInputElement>);
  });
  return (
    <div {...turn} onTouchStart={(e) => e.stopPropagation()} className="dj-jog touch-none">
      <div ref={glow} className="dj-ring" />
      <div ref={plate} className="dj-plate">
        <Spin on={p.isPlaying && !scratch.held} seconds={1.8} ramp={scratch.held ? 60 : 500}>
          <Layer size={200}>
            {/* Dimples to put the finger in */}
            {Array.from({ length: model === 'pioneer' ? 20 : 12 }, (_, i) => (
              <circle key={i} cx={100} cy={model === 'pioneer' ? 9 : 14} r={model === 'pioneer' ? 4.5 : 6} fill="#000000" fillOpacity={0.45} transform={`rotate(${i * (model === 'pioneer' ? 18 : 30)} 100 100)`} />
            ))}
            {model === 'denon' && <CoverShape cover={p.cover} x={50} y={50} width={100} shape={<circle cx={100} cy={100} r={50} />} />}
            <rect x={98} y={model === 'pioneer' ? 20 : 26} width={4} height={model === 'pioneer' ? 34 : 22} rx={2} fill="var(--sk-accent)" />
          </Layer>
        </Spin>
      </div>
      {model === 'pioneer' && (
        <div className="dj-jog-screen">
          <Layer size={200}>
            <CoverShape cover={p.cover} x={30} y={30} width={140} shape={<circle cx={100} cy={100} r={66} />} />
            <circle cx={100} cy={100} r={84} fill="none" stroke="#1f2937" strokeWidth={9} />
            <circle
              cx={100} cy={100} r={84} fill="none" stroke="var(--sk-accent)" strokeWidth={9} transform="rotate(-90 100 100)"
              strokeDasharray={`${2 * Math.PI * 84 * playedRatio(p.position, p.duration)} 999`}
            />
          </Layer>
        </div>
      )}
      {/* Still, over the turning plate: its angles don't depend on the plate's */}
      <div {...scratch.handlers} className="dj-touch touch-none" />
    </div>
  );
}

function Tempo() {
  const rate = useSettingsStore((s) => s.playbackRate);
  const setPlayback = useSettingsStore((s) => s.setPlayback);
  const set = (value: number) => setPlayback({ playbackRate: Math.round(value * 100) / 100 });
  return (
    <div className="dj-tempo">
      <span className="tabular-nums" aria-hidden>{tempoLabel(rate)}</span>
      {/* As on the real ones, down is faster */}
      <input
        type="range" min={0.84} max={1.16} step={0.01} value={rate} aria-label="Tempo" aria-orientation="vertical"
        aria-valuetext={tempoLabel(rate)} onChange={(e) => set(parseFloat(e.target.value))}
        className="dj-fader"
      />
      <button type="button" onClick={() => set(1)} data-lit={rate === 1} className="dj-small" aria-label={t('Reset tempo')}>RESET</button>
    </div>
  );
}

/** Pads that remember a point of the song: the first press sets it, the next ones jump there. */
function HotCues({ p }: P) {
  const id = p.track.fileId;
  const hot = useCueStore((s) => cuesOf(s, id)).hot;
  const setHot = useCueStore((s) => s.setHot);
  const [clearing, setClearing] = useState(false);
  const press = (pad: number) => {
    const point = hot[pad];
    if (clearing) {
      setHot(id, pad, null);
      setClearing(false);
    } else if (point === null) {
      setHot(id, pad, p.position);
    } else {
      p.seek(point);
      if (!p.isPlaying) p.togglePlayPause();
    }
  };
  return (
    <div className="dj-pads" role="group" aria-label="Hot cues">
      {hot.map((point, i) => {
        const name = 'ABCDEFGH'[i];
        return (
          <button
            key={name} type="button" onClick={() => press(i)} data-lit={point !== null} data-clearing={clearing && point !== null}
            style={{ '--pad': PAD_COLOURS[i] } as React.CSSProperties}
            aria-label={point === null
              ? t('Set hot cue {name} here', { name })
              : clearing ? t('Clear hot cue {name}', { name }) : t('Hot cue {name}: {time}', { name, time: formatDuration(point) })}
          >
            <b>{name}</b>
            <small className="tabular-nums">{point === null ? '' : formatDuration(point)}</small>
          </button>
        );
      })}
      <button type="button" onClick={() => setClearing(!clearing)} aria-pressed={clearing} data-lit={clearing} className="dj-small dj-clear" aria-label={t('Clear a hot cue')}>DEL</button>
    </div>
  );
}

function CueAndPlay({ p }: P) {
  const id = p.track.fileId;
  const main = useCueStore((s) => cuesOf(s, id)).main;
  const setMain = useCueStore((s) => s.setMain);
  const cue = () => {
    if (p.isPlaying) {
      p.togglePlayPause();
      p.seek(main);
    } else {
      setMain(id, p.position);
    }
  };
  return (
    <>
      <button
        type="button" onClick={cue} className="dj-cue" data-lit={!p.isPlaying}
        aria-label={p.isPlaying ? t('Back to the cue point ({time})', { time: formatDuration(main) }) : t('Set the cue point here')}
      >
        CUE
      </button>
      <button
        type="button" onClick={p.togglePlayPause} disabled={p.isLoading} className="dj-play" data-lit={p.isPlaying}
        aria-label={p.isPlaying ? t('Pause') : t('Play')}
      >
        <Play fill="currentColor" aria-hidden /><Pause fill="currentColor" aria-hidden />
      </button>
    </>
  );
}

/** Marks of the cue points over the seek bar. */
function CueMarks({ p }: P) {
  const { main, hot } = useCueStore((s) => cuesOf(s, p.track.fileId));
  const left = (seconds: number) => `${playedRatio(seconds, p.duration) * 100}%`;
  return (
    <div className="relative h-2" aria-hidden>
      {main > 0 && <i className="dj-mark" style={{ left: left(main), color: '#f59e0b' }} />}
      {hot.map((point, i) => point !== null && <i key={i} className="dj-mark" style={{ left: left(point), color: PAD_COLOURS[i] }} />)}
    </div>
  );
}

/** A DJ deck with its channel of the mixer. */
export function DjFace({ p, model }: P & { model: DjModel }) {
  const pads = <div className="face-extra"><HotCues p={p} /></div>;
  return (
    <>
      <div data-part="panel" className="face-lcd dj-screen">
        <Info p={p} />
        <div className="face-extra">
          <LiveWave p={p} model={model} />
          <CueMarks p={p} />
          <SeekBar p={p} />
          <Times p={p} />
        </div>
      </div>
      {model === 'pioneer' && pads}
      <div className="flex-1 min-h-0 flex gap-2">
        <Stage p={p}><Jog p={p} model={model} /></Stage>
        {!p.panel && <Tempo />}
      </div>
      {model === 'denon' && pads}
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 space-y-1">
          <div data-part="controls" className="face-row gap-1"><CueAndPlay p={p} /><PreviousKey p={p} /><NextKey p={p} /></div>
          <Modes p={p} />
        </div>
        <LedMeter active={p.isPlaying} />
        <Knob p={p} />
      </div>
    </>
  );
}
