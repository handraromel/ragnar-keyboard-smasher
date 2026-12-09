import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetErrorState, setErrorSink } from '../../src/core/errors';
import {
  SPEECH_LETTER_GAP_MS,
  SPEECH_UNAVAILABLE_NOTE,
  Speech,
  pickEnglishVoice,
  type SynthLike,
  type UtteranceLike,
  type VoiceLike,
} from '../../src/audio/speech';

const v = (name: string, lang: string, extra: Partial<VoiceLike> = {}): VoiceLike => ({
  name,
  lang,
  default: false,
  localService: true,
  ...extra,
});

describe('pickEnglishVoice (one voice out of ~945 espeak variants)', () => {
  it('returns null with no voices or no English voice', () => {
    expect(pickEnglishVoice([])).toBeNull();
    expect(pickEnglishVoice([v('Deutsch', 'de-DE'), v('français', 'fr')])).toBeNull();
  });

  it('prefers en-US over other English, whatever the order', () => {
    const list = [
      v('English (Great Britain)', 'en-GB'),
      v('English (America)', 'en-US'),
      v('Scots', 'en-GB-scotland'),
    ];
    expect(pickEnglishVoice(list)?.name).toBe('English (America)');
    expect(pickEnglishVoice([...list].reverse())?.name).toBe('English (America)');
  });

  it('accepts en_US spelling and bare "en"', () => {
    expect(pickEnglishVoice([v('x', 'en_US'), v('y', 'en')])?.name).toBe('x');
    expect(pickEnglishVoice([v('only', 'en')])?.name).toBe('only');
  });

  it('does not treat "enm" or other en-prefixed codes as English', () => {
    expect(pickEnglishVoice([v('Middle English', 'enm')])).toBeNull();
  });

  it('within en-US: the system default first, then a plain name over a "+variant"', () => {
    const plain = v('english-us', 'en-US');
    const variant = v('english-us+croak', 'en-US');
    const def = v('english-us+whisper', 'en-US', { default: true });
    expect(pickEnglishVoice([variant, plain])?.name).toBe('english-us');
    expect(pickEnglishVoice([variant, plain, def])?.name).toBe('english-us+whisper');
  });

  it('is deterministic: same set, any order → same voice', () => {
    const many = Array.from({ length: 200 }, (_, i) => v(`english-us+v${i}`, 'en-US'));
    many.push(v('english-us', 'en-US'));
    const a = pickEnglishVoice(many);
    const b = pickEnglishVoice([...many].reverse());
    expect(a?.name).toBe('english-us');
    expect(b?.name).toBe(a?.name);
  });

  it('is fast enough for ~15 000 voices', () => {
    const voices = Array.from({ length: 14805 }, (_, i) =>
      v(`voice${i}`, i % 16 === 0 ? 'en-US' : 'xx'),
    );
    const t0 = performance.now();
    expect(pickEnglishVoice(voices)).not.toBeNull();
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

class FakeSynth implements SynthLike {
  voices: VoiceLike[] = [];
  spoken: UtteranceLike[] = [];
  cancels = 0;
  listeners = new Set<() => void>();
  getVoices(): VoiceLike[] {
    return this.voices;
  }
  speak(u: UtteranceLike): void {
    this.spoken.push(u);
  }
  cancel(): void {
    this.cancels++;
  }
  addEventListener(_t: 'voiceschanged', cb: () => void): void {
    this.listeners.add(cb);
  }
  removeEventListener(_t: 'voiceschanged', cb: () => void): void {
    this.listeners.delete(cb);
  }
  fireVoicesChanged(): void {
    for (const cb of [...this.listeners]) cb();
  }
}

let clock: number;
let synth: FakeSynth;
let timers: { cb: () => void; ms: number; id: number; cleared: boolean }[];

function make(s: SynthLike | null = synth): Speech {
  return new Speech({
    synth: s,
    createUtterance: (text) =>
      ({
        text,
        voice: null,
        lang: '',
        rate: 1,
        pitch: 1,
        volume: 1,
        onerror: null,
      }) as UtteranceLike,
    now: () => clock,
    setTimeout: (cb, ms) => {
      const t = { cb, ms, id: timers.length, cleared: false };
      timers.push(t);
      return t.id;
    },
    clearTimeout: (h) => {
      const t = timers[h as number];
      if (t) t.cleared = true;
    },
  });
}

beforeEach(() => {
  clock = 1000;
  synth = new FakeSynth();
  timers = [];
  resetErrorState();
  setErrorSink({ toast: vi.fn() });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('Speech: detection', () => {
  it('no speechSynthesis → unavailable with the install note', async () => {
    const s = make(null);
    expect(await s.detect()).toEqual({ state: 'unavailable', note: SPEECH_UNAVAILABLE_NOTE });
    expect(s.available).toBe(false);
    expect(s.speakLetter('A')).toBe(false);
  });

  it('voices already loaded → available immediately, no timer', async () => {
    synth.voices = [v('english-us', 'en-US')];
    const s = make();
    expect(await s.detect()).toEqual({ state: 'available', voice: 'english-us' });
    expect(timers).toHaveLength(0);
  });

  it('voices that arrive via voiceschanged resolve detection and clear the timeout', async () => {
    const s = make();
    const p = s.detect();
    synth.voices = [v('English', 'en-US')];
    synth.fireVoicesChanged();
    expect(await p).toEqual({ state: 'available', voice: 'English' });
    expect(timers[0]?.cleared).toBe(true);
    expect(synth.listeners.size).toBe(0);
  });

  it('a voiceschanged with only non-English voices keeps waiting, then the 2 s timeout says unavailable', async () => {
    const s = make();
    const p = s.detect();
    synth.voices = [v('Deutsch', 'de-DE')];
    synth.fireVoicesChanged();
    expect(s.status.state).toBe('unknown');
    expect(timers[0]?.ms).toBe(2000);
    timers[0]?.cb();
    expect(await p).toEqual({ state: 'unavailable', note: SPEECH_UNAVAILABLE_NOTE });
    expect(synth.listeners.size).toBe(0);
  });

  it('detect() is memoized: concurrent callers share one wait', async () => {
    const s = make();
    const a = s.detect();
    const b = s.detect();
    expect(a).toBe(b);
    expect(timers).toHaveLength(1);
    timers[0]?.cb();
    await a;
  });

  it('notifies subscribers of the status (Settings enables or disables the toggle)', async () => {
    synth.voices = [v('English', 'en-US')];
    const s = make();
    const seen: string[] = [];
    s.subscribe((st) => seen.push(st.state));
    await s.detect();
    expect(seen).toEqual(['available']);
  });
});

describe('Speech: speaking', () => {
  async function ready(): Promise<Speech> {
    synth.voices = [v('English', 'en-US')];
    const s = make();
    await s.detect();
    return s;
  }

  it('cancels before each speak so utterances never queue, and sets the English voice', async () => {
    const s = await ready();
    expect(s.speakLetter('A')).toBe(true);
    expect(synth.cancels).toBe(1);
    expect(synth.spoken[0]).toMatchObject({ lang: 'en-US', voice: { name: 'English' } });
  });

  it('throttles letters to one per 250 ms', async () => {
    const s = await ready();
    expect(s.speakLetter('A')).toBe(true);
    clock += SPEECH_LETTER_GAP_MS - 1;
    expect(s.speakLetter('B')).toBe(false);
    clock += 1;
    expect(s.speakLetter('C')).toBe(true);
    expect(synth.spoken).toHaveLength(2);
  });

  it('logs a speech error once, ignores our own cancel(), and never throws', async () => {
    const s = await ready();
    s.speakLetter('A');
    const u = synth.spoken[0]!;
    u.onerror?.({ error: 'canceled' });
    expect(console.error).not.toHaveBeenCalled();
    u.onerror?.({ error: 'synthesis-failed' });
    u.onerror?.({ error: 'synthesis-failed' });
    const speechLogs = vi
      .mocked(console.error)
      .mock.calls.filter((c) => String(c[0]).includes('Speech failed'));
    expect(speechLogs).toHaveLength(1);
  });

  it('a throwing synth is caught and reported, not thrown into the frame loop', async () => {
    const s = await ready();
    synth.speak = () => {
      throw new Error('boom');
    };
    expect(s.speakLetter('A')).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });

  it('does nothing before detection finished', () => {
    const s = make();
    expect(s.speakLetter('A')).toBe(false);
    expect(synth.spoken).toHaveLength(0);
  });
});
