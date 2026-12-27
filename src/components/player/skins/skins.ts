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
  { id: 'halo', label: 'Halo' }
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

/** Radius of the tape left on a reel: the tape has a fixed area, so it goes with the square root. */
export function tapeRadius(share: number, empty: number, full: number): number {
  return Math.sqrt(empty ** 2 + (full ** 2 - empty ** 2) * share);
}
