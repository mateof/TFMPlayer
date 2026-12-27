import { useEffect, useState, type RefObject } from 'react';

const COMPACT_AFTER = 20;
const FULL_BEFORE = 4;

/**
 * Whether a header above a scrolling area should be compact. Hiding part of
 * the header (`collapsing` px) makes the area taller, so it scrolls less: when
 * there is not enough left to scroll, the browser moves it back to the top,
 * the header opens again and it never settles. So the header only shrinks if
 * the area stays scrolled afterwards, and only opens again at the top.
 */
export function nextCompact(
  compact: boolean,
  area: Pick<HTMLElement, 'scrollTop' | 'scrollHeight' | 'clientHeight'>,
  collapsing: number
): boolean {
  if (compact) return area.scrollTop > FULL_BEFORE;
  return area.scrollTop > COMPACT_AFTER && area.scrollHeight - area.clientHeight - collapsing > COMPACT_AFTER;
}

export function useCompactOnScroll(area: RefObject<HTMLElement | null>, collapsing: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const container = area.current;
    if (!container) return;
    const handleScroll = () => {
      const height = collapsing.current?.offsetHeight ?? 0;
      setCompact((current) => nextCompact(current, container, height));
    };
    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, [area, collapsing]);

  return compact;
}
