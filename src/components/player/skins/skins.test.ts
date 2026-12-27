import { describe, expect, it } from 'vitest';
import { missingTranslations } from '@/i18n';
import { clip, clockText, discRpm, playedRatio, resolveSkin, SKINS, tapeRadius, tonearmAngle, trackNumber, angleAt, ringValue, secondsAhead, segmentsOf, tempoLabel, turnBy } from './skins';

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

  it('numbers the queue as the medium does', () => {
    expect([0, 1, 2, 3, 4].map((i) => trackNumber('cassette', i, 5))).toEqual(['A1', 'A2', 'A3', 'B1', 'B2']);
    expect(trackNumber('turntable', 99, 2000)).toBe('100');
    expect(trackNumber('cd', 4, 12)).toBe('05');
    expect(trackNumber('cover', 4, 12)).toBe('5');
  });

  it('reads the angle of a finger on a wheel', () => {
    const box = { left: 0, top: 0, width: 100, height: 100 };
    expect(angleAt(50, 0, box)).toBe(0);
    expect(angleAt(100, 50, box)).toBe(90);
    expect(angleAt(0, 50, box)).toBe(270);
    expect(turnBy(350, 10)).toBe(20);
    expect(turnBy(10, 350)).toBe(-20);
  });

  it('does not jump from the end to the start of a seek ring', () => {
    expect(ringValue(90, null)).toBe(0.25);
    expect(ringValue(5, 0.98)).toBe(1);
    expect(ringValue(355, 0.02)).toBe(0);
  });

  it('shows the tempo as a change', () => {
    expect([1, 1.06, 0.92].map(tempoLabel)).toEqual(['0%', '+6%', '−8%']);
  });

  it('turns compact discs at half the real speed, slower towards the end', () => {
    expect(Math.round(discRpm(0))).toBe(239);
    expect(Math.round(discRpm(1))).toBe(103);
  });

  it('lights the bars of a digit', () => {
    expect(segmentsOf('8').every(Boolean)).toBe(true);
    expect(segmentsOf('1').filter(Boolean)).toHaveLength(2);
    expect(segmentsOf(' ').some(Boolean)).toBe(false);
  });

  it('shows the time played or left', () => {
    expect(clockText(65.9, 200.4, false)).toBe('1:05');
    expect(clockText(65.9, 200.4, true)).toBe('-2:15');
    expect(clockText(201, 200.4, true)).toBe('-0:00');
    expect(clockText(65, 0, true)).toBe('1:05');
    expect(segmentsOf('-').filter(Boolean)).toHaveLength(1);
  });

  it('counts what is loaded ahead', () => {
    expect(secondsAhead([{ start: 0, end: 20 }, { start: 60, end: 100 }], 70)).toBe(30);
    expect(secondsAhead([{ start: 0, end: 20 }], 40)).toBe(0);
  });

  it('shortens long titles', () => {
    expect(clip('short', 10)).toBe('short');
    expect(clip('a long title', 7)).toBe('a long…');
  });
});
