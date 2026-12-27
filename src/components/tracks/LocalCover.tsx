import { useEffect, useRef, useState, type ReactNode } from 'react';
import { knownLocalThumb, requestLocalThumb } from '@/services/cover/localCover';

interface LocalCoverProps {
  filePath: string;
  fileId: string;
  className?: string;
  /** Shown while there is no cover. */
  children: ReactNode;
}

/** Cover of a file in the server's local folder, read once the row is on screen. */
export function LocalCover({ filePath, fileId, className = 'w-full h-full object-cover', children }: LocalCoverProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [loaded, setLoaded] = useState<{ filePath: string; cover: string | null } | null>(null);
  const cover = (loaded?.filePath === filePath ? loaded.cover : undefined) ?? knownLocalThumb(filePath);

  useEffect(() => {
    const element = ref.current;
    if (!element || knownLocalThumb(filePath) !== undefined || typeof IntersectionObserver === 'undefined') return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let giveUp: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timeout);
      giveUp?.();
      giveUp = undefined;
      if (!entry.isIntersecting) return;
      // Rows flying by while scrolling ask for nothing
      timeout = setTimeout(() => {
        giveUp = requestLocalThumb(filePath, fileId, (result) => {
          observer.disconnect();
          setLoaded({ filePath, cover: result });
        });
      }, 150);
    });
    observer.observe(element);
    return () => {
      clearTimeout(timeout);
      giveUp?.();
      observer.disconnect();
    };
  }, [filePath, fileId]);

  if (cover) return <img src={cover} alt="" decoding="async" className={className} />;
  return <span ref={ref} className="flex items-center justify-center">{children}</span>;
}
