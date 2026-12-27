import { useRef } from 'react';
import { Pause, Play } from 'lucide-react';
import { useSettingsStore } from '@/stores/settingsStore';
import { t } from '@/i18n';
import { FavoriteButton } from '../FavoriteButton';
import { SeekBar, type FaceProps } from './parts';
import { clockText, secondsAhead, segmentsOf } from './skins';
import { LOW_HIGH, useLevels } from './useLevels';

type P = { p: FaceProps };

/** The seven bars of a digit, a to g, in a 20x36 box. */
const BARS = [
  'M4 1 H16 L13 5 H7 Z', 'M19 3 V16 L15 14 V7 Z', 'M19 20 V33 L15 29 V22 Z', 'M4 35 H16 L13 31 H7 Z',
  'M1 20 V33 L5 29 V22 Z', 'M1 3 V16 L5 14 V7 Z', 'M4 18 L6 16 H14 L16 18 L14 20 H6 Z'
];

/** Clock of a liquid crystal display: the bars that are off still show a little. */
function SegmentClock({ text: value }: { text: string }) {
  const text = value.padStart(5, ' ');
  let x = 0;
  return (
    <svg viewBox={`0 0 ${[...text].reduce((w, c) => w + (c === ':' ? 10 : 25), 0)} 36`} preserveAspectRatio="xMaxYMid" className="lcd-clock" aria-hidden>
      {[...text].map((char, i) => {
        const at = x;
        x += char === ':' ? 10 : 25;
        if (char === ':') {
          return <g key={i} transform={`translate(${at} 0)`}><rect x={1.5} y={9} width={4.5} height={4.5} /><rect x={1.5} y={23} width={4.5} height={4.5} /></g>;
        }
        const lit = segmentsOf(char);
        return <g key={i} transform={`translate(${at} 0)`}>{BARS.map((d, bar) => <path key={bar} d={d} className={lit[bar] ? '' : 'lcd-off'} />)}</g>;
      })}
    </svg>
  );
}

/** The clock is a key: it switches between the time played and the time left. */
function ClockKey({ position, duration }: { position: number; duration: number }) {
  const showRemaining = useSettingsStore((s) => s.showRemaining);
  const setAppearance = useSettingsStore((s) => s.setAppearance);
  const text = clockText(position, duration, showRemaining);
  return (
    <button
      onClick={() => setAppearance({ showRemaining: !showRemaining })}
      className="lcd-clock-key"
      aria-label={showRemaining ? t('Time left: {time}', { time: text.replace('-', '') }) : t('Time played: {time}', { time: text })}
      title={showRemaining ? t('Show time played') : t('Show time left')}
    >
      <SegmentClock text={text} />
    </button>
  );
}

/** Little disc of eight sectors: one goes round while it plays. */
function LcdDisc({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="lcd-disc" data-on={on} aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d="M14.2 3.2 A18 18 0 0 1 25.8 3.2 L22.6 12.4 A8 8 0 0 0 17.4 12.4 Z" transform={`rotate(${i * 45} 20 20)`} style={{ animationDelay: `${i * 0.1 - 0.8}s` }} />
      ))}
      <circle cx={20} cy={20} r={3} />
    </svg>
  );
}

export function DiscmanLcd({ p }: P) {
  const flag = (text: string, on: boolean) => <span key={text} className={on ? '' : 'lcd-off'} aria-hidden>{text}</span>;
  return (
    <div data-part="panel" className="lcd">
      <div className="flex items-center gap-2.5 lcd-small">
        <Play className={p.isPlaying ? '' : 'lcd-off'} fill="currentColor" aria-hidden />
        <Pause className={p.isPlaying ? 'lcd-off' : ''} fill="currentColor" aria-hidden />
        {flag('SHUF', p.shuffle)}
        {flag('REP', p.repeatMode !== 'none')}
        {flag('1', p.repeatMode === 'one')}
        {flag('ALL', p.repeatMode === 'all')}
        <span className="ml-auto truncate">{p.tech.join('  ')}</span>
      </div>
      <div className="face-extra">
        <div className="flex items-center gap-2">
          <LcdDisc on={p.isPlaying} />
          <span className="lcd-small tabular-nums">{String(p.index + 1).padStart(2, '0')}/{String(p.total).padStart(2, '0')}</span>
          <FavoriteButton track={p.track} />
          <ClockKey position={p.position} duration={p.duration} />
        </div>
      </div>
      <h1 className="lcd-text truncate" title={p.title}>{p.title}</h1>
      <p className="lcd-text truncate">{p.artist}</p>
      <div className="face-extra"><SeekBar p={p} /></div>
    </div>
  );
}

/** What is printed on the body: a light that follows the music, and the seconds already loaded ahead. */
export function DiscmanLabels({ p }: P) {
  const led = useRef<HTMLElement>(null);
  useLevels(p.isPlaying, LOW_HIGH, 70, ([low]) => {
    if (led.current) led.current.style.opacity = String(p.isPlaying ? 0.35 + 0.65 * low : 0.15);
  });
  const ahead = Math.floor(secondsAhead(p.ranges, p.position));
  return (
    <div className="discman-labels face-extra" aria-hidden>
      <span>COMPACT DISC PLAYER</span>
      <span className="flex items-center gap-1.5"><b><i ref={led} /></b>SIGNAL</span>
      <span className="tabular-nums">ANTI-SHOCK {ahead > 99 ? '99+' : ahead}</span>
    </div>
  );
}
