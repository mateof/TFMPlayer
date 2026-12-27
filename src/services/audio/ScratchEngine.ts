import { audioPlayer } from './AudioPlayerService';
import { usePlayerStore } from '@/stores/playerStore';

/**
 * Scratching for the DJ decks: silences the player and plays what has just
 * sounded at the speed of the finger (see public/scratch-processor.js). The
 * song goes on underneath and is heard again on release, like the slip mode
 * of a real deck, so nothing has to be loaded again.
 */
class ScratchEngine {
  private node: AudioWorkletNode | null = null;
  private output: GainNode | null = null;
  private loading: Promise<void> | null = null;
  private tap: AudioNode | null = null;
  private held = false;

  /** A deck is on screen: starts recording what sounds. */
  async attach(): Promise<void> {
    if (!audioPlayer.canTapAudio()) return;
    const analyser = audioPlayer.initVisualizer();
    const context = analyser?.context as AudioContext | undefined;
    if (!analyser || !context?.audioWorklet) return;
    this.tap = analyser;
    this.loading ??= context.audioWorklet.addModule(`${import.meta.env.BASE_URL}scratch-processor.js`);
    try {
      await this.loading;
    } catch (error) {
      this.loading = null;
      console.warn('Scratch not available:', error);
      return;
    }
    // Closed while it was loading
    if (this.tap !== analyser || this.node) return;
    this.node = new AudioWorkletNode(context, 'scratch', { outputChannelCount: [2] });
    this.output = context.createGain();
    analyser.connect(this.node).connect(this.output).connect(context.destination);
    this.setPlaying(usePlayerStore.getState().state === 'playing');
  }

  detach(): void {
    this.release();
    if (this.node) {
      this.tap?.disconnect(this.node);
      this.node.disconnect();
      this.output?.disconnect();
    }
    this.node = this.output = this.tap = null;
  }

  setPlaying(recording: boolean): void {
    this.node?.port.postMessage({ recording });
  }

  /** The hand is on the platter. False when this browser can't scratch. */
  hold(): boolean {
    if (!this.node || !this.output || this.node.context.state !== 'running') return false;
    this.output.gain.value = audioPlayer.scratchVolume();
    this.node.port.postMessage({ held: true });
    audioPlayer.setScratching(true);
    this.held = true;
    return true;
  }

  /** Seconds of music from where the platter was held. */
  move(offset: number): void {
    this.node?.port.postMessage({ offset });
  }

  release(): void {
    if (!this.held) return;
    this.held = false;
    this.node?.port.postMessage({ held: false });
    audioPlayer.setScratching(false);
  }
}

export const scratchEngine = new ScratchEngine();
