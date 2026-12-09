import type {
  BiquadLike,
  BufferLike,
  BufferSourceLike,
  ContextLike,
  DelayLike,
  GainLike,
  NodeLike,
  OscLike,
  ParamLike,
} from '../../src/audio/audio-engine';

export class FakeParam implements ParamLike {
  value = 0;
  calls: string[] = [];
  setValueAtTime(v: number, t: number): void {
    this.calls.push(`set ${v} @${t}`);
  }
  linearRampToValueAtTime(v: number, t: number): void {
    this.calls.push(`lin ${v} @${t}`);
  }
  exponentialRampToValueAtTime(v: number, t: number): void {
    this.calls.push(`exp ${v} @${t}`);
  }
  setTargetAtTime(v: number, t: number, tc: number): void {
    this.calls.push(`target ${v} @${t} tc${tc}`);
  }
  cancelScheduledValues(t: number): void {
    this.calls.push(`cancel @${t}`);
  }
}

export class FakeNode implements NodeLike {
  connected = true;
  targets: NodeLike[] = [];
  connect(dest: NodeLike): void {
    this.targets.push(dest);
  }
  disconnect(): void {
    this.connected = false;
  }
}

export class FakeGain extends FakeNode implements GainLike {
  readonly gain = new FakeParam();
}

export class FakeSource extends FakeNode {
  onended: (() => void) | null = null;
  started: number | null = null;
  stopped: number | null = null;
  start(when = 0): void {
    this.started = when;
  }
  stop(when = 0): void {
    this.stopped = when;
  }
  /** Simulates the engine finishing the sound. */
  end(): void {
    this.onended?.();
  }
}

export class FakeOsc extends FakeSource implements OscLike {
  type: OscLike['type'] = 'sine';
  readonly frequency = new FakeParam();
}

export class FakeBufferSource extends FakeSource implements BufferSourceLike {
  buffer: object | null = null;
  loop = false;
  readonly playbackRate = new FakeParam();
}

export class FakeDelay extends FakeNode implements DelayLike {
  readonly delayTime = new FakeParam();
}

export class FakeBiquad extends FakeNode implements BiquadLike {
  type: BiquadLike['type'] = 'lowpass';
  readonly frequency = new FakeParam();
}

export class FakeContext implements ContextLike {
  readonly sampleRate = 48_000;
  filters: FakeBiquad[] = [];
  createdBuffers: { length: number; sampleRate: number; data: Float32Array }[] = [];
  currentTime = 0;
  state = 'suspended';
  readonly destination = new FakeNode();
  baseLatency = 0.01;
  outputLatency = 0.005;
  resumeCalls = 0;
  resumeFails = false;
  gains: FakeGain[] = [];
  oscs: FakeOsc[] = [];
  bufferSources: FakeBufferSource[] = [];
  decoded: string[] = [];
  failDecode = new Set<number>(); // decode call numbers (0-based) that reject
  #listeners = new Set<() => void>();
  #decodeCalls = 0;

  resume(): Promise<void> {
    this.resumeCalls++;
    if (this.resumeFails) return Promise.reject(new Error('resume blocked'));
    this.state = 'running';
    return Promise.resolve();
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createOscillator(): FakeOsc {
    const o = new FakeOsc();
    this.oscs.push(o);
    return o;
  }
  createBufferSource(): FakeBufferSource {
    const b = new FakeBufferSource();
    this.bufferSources.push(b);
    return b;
  }
  createDelay(): FakeDelay {
    return new FakeDelay();
  }
  createBiquadFilter(): FakeBiquad {
    const f = new FakeBiquad();
    this.filters.push(f);
    return f;
  }
  createBuffer(_channels: number, length: number, sampleRate: number): BufferLike {
    const data = new Float32Array(length);
    this.createdBuffers.push({ length, sampleRate, data });
    return { getChannelData: () => data };
  }
  createDynamicsCompressor(): FakeNode {
    return new FakeNode();
  }
  decodeAudioData(data: ArrayBuffer): Promise<object> {
    const n = this.#decodeCalls++;
    if (this.failDecode.has(n)) return Promise.reject(new Error('bad audio data'));
    const label = new TextDecoder().decode(data);
    this.decoded.push(label);
    return Promise.resolve({ label });
  }
  addEventListener(_t: 'statechange', cb: () => void): void {
    this.#listeners.add(cb);
  }
  removeEventListener(_t: 'statechange', cb: () => void): void {
    this.#listeners.delete(cb);
  }
  setState(state: string): void {
    this.state = state;
    for (const cb of [...this.#listeners]) cb();
  }
  get listenerCount(): number {
    return this.#listeners.size;
  }
}

/** A "file server" whose bytes are the URL itself, so a decoded buffer is labelled by its URL. */
export const fakeFetch = (url: string): Promise<ArrayBuffer> => {
  const u8 = new TextEncoder().encode(url);
  return Promise.resolve(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
};
