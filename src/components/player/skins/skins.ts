import { formatDuration } from '@/utils/format';

/** Looks of the full player: artwork, controls and queue. Labels are i18n keys, translated where rendered. */
export const SKINS = [
  { id: 'cover', label: 'Cover art' },
  { id: 'turntable', label: 'Turntable' },
  { id: 'sleeve', label: 'Record and sleeve' },
  { id: 'picture', label: 'Picture disc' },
  { id: 'cd', label: 'CD' },
  { id: 'discman', label: 'Portable CD player' },
  { id: 'cassette', label: 'Cassette' },
  { id: 'boombox', label: 'Boombox' },
  { id: 'reel', label: 'Reel-to-reel tape' },
  { id: 'minidisc', label: 'MiniDisc' },
  { id: 'hifi', label: 'Hi-fi with needles' },
  { id: 'pocket', label: 'Pocket player' },
  { id: 'polaroid', label: 'Instant photo' },
  { id: 'halo', label: 'Halo' },
  { id: 'pioneer', label: 'DJ deck, Pioneer style' },
  { id: 'denon', label: 'DJ deck, Denon style' }
] as const;

export type SkinId = (typeof SKINS)[number]['id'];

export const DEFAULT_SKIN: SkinId = 'cover';

/** A stored id may belong to a skin that no longer exists. */
export function resolveSkin(id: string | undefined): SkinId {
  return SKINS.find((s) => s.id === id)?.id ?? DEFAULT_SKIN;
}

/** Skins that let the blurred cover show behind the player; the others have a material of their own. */
export function showsAmbient(skin: SkinId): boolean {
  return skin === 'cover' || skin === 'picture' || skin === 'halo';
}

const TWO_SIDED: SkinId[] = ['turntable', 'sleeve', 'picture', 'cassette'];
const MAX_TWO_SIDED = 40;

/** Number of a queue row: A1, B1... on records and tapes (not in endless queues), 01 on compact discs. */
export function trackNumber(skin: SkinId, index: number, total: number): string {
  if (TWO_SIDED.includes(skin) && total > 1 && total <= MAX_TWO_SIDED) {
    const sideA = Math.ceil(total / 2);
    return index < sideA ? `A${index + 1}` : `B${index - sideA + 1}`;
  }
  const number = String(index + 1);
  return skin === 'cd' || skin === 'discman' || skin === 'minidisc' ? number.padStart(2, '0') : number;
}

/** Playback speed as the display of a DJ deck shows it. */
export function tempoLabel(rate: number): string {
  const percent = Math.round((rate - 1) * 100);
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`;
}

const SEGMENTS: Record<string, string> = {
  '0': '1111110', '1': '0110000', '2': '1101101', '3': '1111001', '4': '0110011',
  '5': '1011011', '6': '1011111', '7': '1110000', '8': '1111111', '9': '1111011', '-': '0000001'
};

/** Which of the seven bars (a to g) of a digit (or a minus sign) are on; none for a blank. */
export function segmentsOf(digit: string): boolean[] {
  return [...(SEGMENTS[digit] ?? '0000000')].map((bar) => bar === '1');
}

/** Seconds already loaded from a position on. */
export function secondsAhead(ranges: { start: number; end: number }[], position: number): number {
  const range = ranges.find((r) => r.start <= position + 0.5 && r.end > position);
  return range ? range.end - position : 0;
}

/** SVG text has no ellipsis. */
export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function playedRatio(position: number, duration: number): number {
  return duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
}

/** Tonearm in degrees: beside the record until something has played, then from the edge to the label. */
export function tonearmAngle(ratio: number, isPlaying: boolean): number {
  return isPlaying || ratio > 0 ? 15 + 21 * ratio : 0;
}

/**
 * Turns per minute of a CD: fast at the start (inside) and slower outwards,
 * since it is read at a constant speed. Half the real one (1.25 m/s), which
 * on a screen looks too fast.
 */
export function discRpm(played: number): number {
  return (60 * 625) / (2 * Math.PI * tapeRadius(played, 25, 58));
}

/** Radius of the tape left on a reel: the tape has a fixed area, so it goes with the square root. */
export function tapeRadius(share: number, empty: number, full: number): number {
  return Math.sqrt(empty ** 2 + (full ** 2 - empty ** 2) * share);
}

/** Clockwise degrees from the top of a box to a point, 0 to 360. */
export function angleAt(x: number, y: number, box: { left: number; top: number; width: number; height: number }): number {
  const degrees = (Math.atan2(x - box.left - box.width / 2, box.top + box.height / 2 - y) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

/** Turn between two angles by the shortest way, -180 to 180. */
export function turnBy(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/** Share of a ring at an angle. Dragging over the top stops at the end instead of jumping to the other one. */
export function ringValue(angle: number, last: number | null): number {
  const value = angle / 360;
  if (last !== null && Math.abs(value - last) > 0.5) return last > 0.5 ? 1 : 0;
  return value;
}

/** Clock of a player: the time played or, with a minus sign, the time left (when the length is known). */
export function clockText(position: number, duration: number, remaining: boolean): string {
  if (!remaining || !(duration > 0)) return formatDuration(position);
  // In whole seconds, so that both add up to the length
  return `-${formatDuration(Math.max(0, Math.floor(duration) - Math.floor(position)))}`;
}
