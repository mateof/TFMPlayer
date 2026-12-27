import { describe, expect, it } from 'vitest';
import { nextCompact } from './useCompactOnScroll';

const SEARCH = 68;

/** Follows the header and the area until they settle; how many times it changed. */
function changesAtTheBottom(range: number): number {
  let compact = false;
  let scrollTop = range;
  let changes = 0;
  for (let i = 0; i < 20; i++) {
    const left = range - (compact ? SEARCH : 0);
    scrollTop = Math.max(0, Math.min(scrollTop, left));
    const next = nextCompact(compact, { scrollTop, scrollHeight: 1000 + left, clientHeight: 1000 }, SEARCH);
    if (next === compact) break;
    compact = next;
    changes++;
  }
  return changes;
}

describe('nextCompact', () => {
  it('settles whatever the length of the content', () => {
    for (let range = 0; range <= 300; range++) expect(changesAtTheBottom(range), `range ${range}`).toBeLessThanOrEqual(1);
  });

  it('shrinks with enough to scroll and opens again at the top', () => {
    const area = (scrollTop: number) => ({ scrollTop, scrollHeight: 2000, clientHeight: 600 });
    expect(nextCompact(false, area(10), SEARCH)).toBe(false);
    expect(nextCompact(false, area(30), SEARCH)).toBe(true);
    expect(nextCompact(true, area(10), SEARCH)).toBe(true);
    expect(nextCompact(true, area(0), SEARCH)).toBe(false);
  });
});
