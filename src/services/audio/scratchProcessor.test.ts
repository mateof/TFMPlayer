import { beforeEach, describe, expect, it } from 'vitest';
import source from '../../../public/scratch-processor.js?raw';

interface Processor {
  port: { onmessage: (e: { data: object }) => void };
  process: (inputs: Float32Array[][], outputs: Float32Array[][]) => boolean;
}

const RATE = 48000;
const BLOCK = 128;

function load(): new () => Processor {
  let found: (new () => Processor) | undefined;
  class Base { port = { onmessage: null }; }
  new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', source)(
    Base, (_name: string, type: new () => Processor) => { found = type; }, RATE
  );
  return found!;
}

describe('scratch processor', () => {
  let deck: Processor;
  let clock = 0;

  /** Records a ramp (each sample louder than the previous one) and returns what comes out. */
  const run = (seconds: number, onBlock?: (elapsed: number) => void) => {
    const out: number[] = [];
    for (let done = 0; done < seconds * RATE; done += BLOCK) {
      onBlock?.(done / RATE);
      const input = Float32Array.from({ length: BLOCK }, () => clock++ / (10 * RATE));
      const output = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
      deck.process([[input]], [output]);
      out.push(...output[0]);
    }
    return out;
  };

  beforeEach(() => {
    clock = 0;
    deck = new (load())();
    deck.port.onmessage({ data: { recording: true } });
  });

  it('is silent until the platter is held, and while it is held still', () => {
    expect(Math.max(...run(1))).toBe(0);
    deck.port.onmessage({ data: { held: true } });
    expect(Math.max(...run(0.2).map(Math.abs))).toBeLessThan(0.001);
  });

  it('plays backwards when the platter goes back, and forwards when it goes on', () => {
    run(3);
    deck.port.onmessage({ data: { held: true } });
    const back = run(0.5, (s) => deck.port.onmessage({ data: { offset: -s } }));
    // In the ramp, going back in time is getting quieter
    expect(back.at(-1)!).toBeLessThan(back[RATE / 4]);
    expect(back.at(-1)!).toBeCloseTo(0.235, 1);
    const on = run(0.4, (s) => deck.port.onmessage({ data: { offset: -0.5 + s } }));
    expect(on.at(-1)!).toBeGreaterThan(on[RATE / 5]);
  });

  it('fades out on release', () => {
    run(2);
    deck.port.onmessage({ data: { held: true } });
    run(0.3, (s) => deck.port.onmessage({ data: { offset: -s } }));
    deck.port.onmessage({ data: { held: false } });
    run(0.1);
    expect(Math.max(...run(0.1).map(Math.abs))).toBeLessThan(0.001);
  });
});
