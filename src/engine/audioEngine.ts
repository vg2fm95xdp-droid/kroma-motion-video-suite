import type { AudioMixState } from '../types/studio';
import { clamp } from './colorMath';

/**
 * Web Audio graph per video element with WeakMap safety (iOS Safari forbids creating
 * two MediaElementAudioSourceNodes for the same <video> element).
 */
export class VideoAudioEngine {
  private ctx: AudioContext | null = null;
  private sourceMap = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>();
  private bassNode: BiquadFilterNode | null = null;
  private midNode: BiquadFilterNode | null = null;
  private trebleNode: BiquadFilterNode | null = null;
  private highPassNode: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private meterBuffer = new Uint8Array(64);
  private connectedVideos = new Set<HTMLVideoElement>();

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.highPassNode = this.ctx.createBiquadFilter();
        this.highPassNode.type = 'highpass';
        this.highPassNode.frequency.value = 20;

        this.bassNode = this.ctx.createBiquadFilter();
        this.bassNode.type = 'lowshelf';
        this.bassNode.frequency.value = 120;

        this.midNode = this.ctx.createBiquadFilter();
        this.midNode.type = 'peaking';
        this.midNode.frequency.value = 1800;
        this.midNode.Q.value = 0.9;

        this.trebleNode = this.ctx.createBiquadFilter();
        this.trebleNode.type = 'highshelf';
        this.trebleNode.frequency.value = 8000;

        this.masterGain = this.ctx.createGain();
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 128;
        this.meterBuffer = new Uint8Array(this.analyser.frequencyBinCount);

        this.streamDest = this.ctx.createMediaStreamDestination();

        this.highPassNode.connect(this.bassNode);
        this.bassNode.connect(this.midNode);
        this.midNode.connect(this.trebleNode);
        this.trebleNode.connect(this.masterGain);
        this.masterGain.connect(this.analyser);
        this.masterGain.connect(this.ctx.destination);
        this.masterGain.connect(this.streamDest);
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  attachVideoElement(video: HTMLVideoElement): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.highPassNode) return;
    if (this.sourceMap.has(video)) return;

    try {
      const node = ctx.createMediaElementSource(video);
      node.connect(this.highPassNode);
      this.sourceMap.set(video, node);
      this.connectedVideos.add(video);
    } catch {
      // Fallback: ignore if cross-origin or already wired externally
    }
  }

  applyMix(
    mix: AudioMixState,
    globalTime: number,
    totalDuration: number,
    clipMuted = false,
    clipVolume = 100,
  ): void {
    if (!this.ctx || !this.masterGain || !this.bassNode || !this.midNode || !this.trebleNode || !this.highPassNode) {
      return;
    }

    const now = this.ctx.currentTime;
    this.highPassNode.frequency.setTargetAtTime(mix.voiceClarity ? 95 : 20, now, 0.04);
    this.bassNode.gain.setTargetAtTime(clamp(mix.bassDb, -12, 12), now, 0.04);
    this.midNode.gain.setTargetAtTime(clamp(mix.midDb, -12, 12), now, 0.04);
    this.trebleNode.gain.setTargetAtTime(clamp(mix.trebleDb, -12, 12), now, 0.04);

    if (mix.muted || clipMuted) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.03);
      return;
    }

    let env = 1;
    if (mix.fadeIn > 0.05 && globalTime < mix.fadeIn) {
      env *= clamp(globalTime / mix.fadeIn, 0, 1);
    }
    if (mix.fadeOut > 0.05 && totalDuration > mix.fadeOut && globalTime > totalDuration - mix.fadeOut) {
      env *= clamp((totalDuration - globalTime) / mix.fadeOut, 0, 1);
    }

    const gain = (clamp(mix.masterVolume, 0, 150) / 100) * (clamp(clipVolume, 0, 150) / 100) * env;
    this.masterGain.gain.setTargetAtTime(gain, now, 0.03);
  }

  getMeterLevel(isPlaying = false, timeSec = 0): number {
    if (!this.analyser || this.connectedVideos.size === 0) {
      if (!isPlaying) return 0;
      // Subtle ambient demo level readout when playing silent procedural demo clips
      return clamp(0.18 + Math.sin(timeSec * 3.8) * 0.08 + Math.cos(timeSec * 7.1) * 0.04, 0.05, 0.42);
    }
    this.analyser.getByteTimeDomainData(this.meterBuffer);
    let sumSq = 0;
    for (let i = 0; i < this.meterBuffer.length; i++) {
      const v = (this.meterBuffer[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.meterBuffer.length);
    return clamp(rms * 2.8, 0, 1);
  }

  getCaptureStream(): MediaStream | null {
    return this.streamDest ? this.streamDest.stream : null;
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.connectedVideos.clear();
  }
}
