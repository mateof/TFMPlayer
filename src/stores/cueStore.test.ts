import { beforeEach, describe, expect, it } from 'vitest';
import { cuesOf, useCueStore } from './cueStore';

describe('DJ cue points', () => {
  beforeEach(() => {
    useCueStore.setState({ tracks: {} });
  });

  it('keeps the points of each track apart', () => {
    const { setMain, setHot } = useCueStore.getState();
    setMain('a', 12);
    setHot('a', 2, 40);
    expect(cuesOf(useCueStore.getState(), 'a')).toMatchObject({ main: 12, hot: [null, null, 40, null, null, null, null, null] });
    expect(cuesOf(useCueStore.getState(), 'b')).toMatchObject({ main: 0 });
    setHot('a', 2, null);
    expect(cuesOf(useCueStore.getState(), 'a').hot[2]).toBeNull();
  });

  it('forgets the oldest tracks', () => {
    const { setMain } = useCueStore.getState();
    for (let i = 0; i < 301; i++) setMain(`t${i}`, i + 1);
    expect(Object.keys(useCueStore.getState().tracks)).toHaveLength(300);
    expect(cuesOf(useCueStore.getState(), 't0').main).toBe(0);
    expect(cuesOf(useCueStore.getState(), 't300').main).toBe(301);
  });
});
