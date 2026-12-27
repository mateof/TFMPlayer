import { describe, expect, it } from 'vitest';
import { missingTranslations } from '@/i18n';
import { clip, playedRatio, resolveSkin, SKINS, tapeRadius, tonearmAngle } from './skins';

describe('player skins', () => {
  it('has every name translated (t(variable) is invisible to the i18n test)', () => {
    expect(missingTranslations(SKINS.map((s) => s.label))).toEqual([]);
  });

  it('falls back to the cover for an unknown stored skin', () => {
    expect(resolveSkin('cassette')).toBe('cassette');
    expect(resolveSkin('gone')).toBe('cover');
    expect(resolveSkin(undefined)).toBe('cover');
  });

  it('follows the progress of the track', () => {
    expect(playedRatio(30, 0)).toBe(0);
    expect(playedRatio(300, 200)).toBe(1);
    expect(tonearmAngle(0, false)).toBe(0);
    expect(tonearmAngle(0, true)).toBe(15);
    expect(tonearmAngle(1, false)).toBe(36);
    expect(tapeRadius(0, 34, 84)).toBe(34);
    expect(tapeRadius(1, 34, 84)).toBe(84);
  });

  it('shortens long titles', () => {
    expect(clip('short', 10)).toBe('short');
    expect(clip('a long title', 7)).toBe('a long…');
  });
});
