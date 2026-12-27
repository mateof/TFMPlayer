import { useEffect, useRef } from 'react';
import { audioPlayer } from '@/services/audio/AudioPlayerService';

/** Edges of each band in Hz. */
export const LOW_HIGH = [[40, 250], [250, 6000]];
export const LOW_MID_HIGH = [[30, 180], [180, 2500], [2500, 12000]];

/**
 * Calls back on every frame with the level (0 to 1) of each band of what is
 * playing. When it stops, or with reduced motion, it calls once with zeros.
 * `inertia` is how slowly the levels follow the music, in milliseconds.
 */
export function useLevels(active: boolean, bands: number[][], inertia: number, onLevels: (levels: number[], now: number) => void) {
  const callback = useRef(onLevels);
  useEffect(() => {
    callback.current = onLevels;
  });

  useEffect(() => {
    const levels = bands.map(() => 0);
    const still = document.documentElement.classList.contains('reduce-motion')
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const analyser = active && !still ? audioPlayer.initVisualizer() : null;
    if (!analyser) {
      callback.current(levels, performance.now());
      return;
    }
    const data = new Uint8Array(analyser.frequencyBinCount);
    const binWidth = analyser.context.sampleRate / analyser.fftSize;
    const ranges = bands.map((edges) => edges.map((hz) => Math.min(data.length, Math.round(hz / binWidth))));
    let last = performance.now();
    let raf = requestAnimationFrame(function draw(now) {
      analyser.getByteFrequencyData(data);
      // The same speed at 60 and at 120 Hz
      const ease = 1 - Math.exp(-(now - last) / inertia);
      last = now;
      ranges.forEach(([from, to], i) => {
        let sum = 0;
        for (let bin = from; bin < to; bin++) sum += data[bin];
        levels[i] += (Math.min(1, (sum / (to - from) / 255) * 1.15) - levels[i]) * ease;
      });
      callback.current(levels, now);
      raf = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(raf);
  }, [active, bands, inertia]);
}
