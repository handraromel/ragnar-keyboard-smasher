import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VOICE_CHEER_GAP_MS,
  VOICE_CHEERS,
  VOICE_PEEKABOO,
  VOICE_PROFILES,
} from '../../src/core/config';
import { resetErrorState, setErrorSink } from '../../src/core/errors';
import {
  pickEnglishVoice,
  Speech,
  type SynthLike,
  type UtteranceLike,
  type VoiceLike,
} from '../../src/audio/speech';

const v = (name: string, lang = 'en-US', def = false): VoiceLike => ({
  name,
  lang,
  default: def,
  localService: true,
});

/** What the machine in docs/spikes.md really reports (speech-dispatcher + espeak-ng). */
const MACHINE = [
  v('English (America) espeak-ng'),
  v('English (America)+Annie espeak-ng'),
  v('English (America)+Adam espeak-ng'),
  v('English (America)+john espeak-ng'),
  v('English (America)+Michael espeak-ng'),
  v('English (America)+steph espeak-ng'),
  v('English (America)+f5 espeak-ng'),
  v('English (America)+f3 espeak-ng'),
  v('English (America)+Mike2 espeak-ng'),
  v('English (America)+travis espeak-ng'),
  v('English (America, New York City)+Michael espeak-ng', 'en-US-NYC'),
  v('English (Great Britain)+Michael espeak-ng', 'en-GB'),
  v('Deutsch espeak-ng', 'de'),
];

const MAN = VOICE_PROFILES.man;
const WOMAN = VOICE_PROFILES.woman;

describe('the teacher voice: light and gentle, a man or a woman', () => {
  it("prefers the lightest man's variant of en-US over the deep ones", () => {
    expect(pickEnglishVoice(MACHINE)?.name).toBe('English (America)+john espeak-ng');
    expect(pickEnglishVoice([...MACHINE].reverse(), 'man')?.name).toBe(
      'English (America)+john espeak-ng',
    );
  });

  it('the woman is a soft espeak female variant, steph first, then f5', () => {
    expect(pickEnglishVoice(MACHINE, 'woman')?.name).toBe('English (America)+steph espeak-ng');
    const noSteph = MACHINE.filter((x) => !x.name.includes('steph'));
    expect(pickEnglishVoice(noSteph, 'woman')?.name).toBe('English (America)+f5 espeak-ng');
  });

  it('follows the preference list and ignores unknown variants', () => {
    const noJohn = MACHINE.filter((x) => !x.name.includes('john'));
    expect(pickEnglishVoice(noJohn)?.name).toBe('English (America)+Adam espeak-ng');
    const odd = [v('English (America) espeak-ng'), v('English (America)+Annie espeak-ng')];
    expect(pickEnglishVoice(odd)?.name).toBe('English (America) espeak-ng'); // no listed variant
  });

  it('both voices are lighter than the old heavy 0.8 and slower than normal speech', () => {
    for (const p of [MAN, WOMAN]) {
      expect(p.pitch - p.pitchJitter).toBeGreaterThanOrEqual(1);
      expect(p.rate + p.rateJitter).toBeLessThan(1);
      expect(p.cheerPitch).toBeGreaterThan(p.pitch);
    }
    expect(WOMAN.rate).toBeLessThan(MAN.rate); // the woman is the slower, calmer one
  });

  it('still prefers en-US over a better-ranked variant of another English', () => {
    expect(pickEnglishVoice([v('x+Michael', 'en-GB'), v('plain', 'en-US')])?.name).toBe('plain');
  });

  it('is deterministic whatever order the voices come in', () => {
    const forward = pickEnglishVoice(MACHINE);
    for (let i = 0; i < 5; i++) {
      const shuffled = [...MACHINE].sort(
        (a, b) => ((a.name.length * 31 + i) % 7) - ((b.name.length * 17 + i) % 5),
      );
      expect(pickEnglishVoice(shuffled)).toBe(forward);
    }
  });
});

class FakeSynth implements SynthLike {
  voices: VoiceLike[] = MACHINE;
  spoken: (UtteranceLike & { text: string })[] = [];
  cancels = 0;
  getVoices(): VoiceLike[] {
    return this.voices;
  }
  speak(u: UtteranceLike): void {
    this.spoken.push(u as UtteranceLike & { text: string });
  }
  cancel(): void {
    this.cancels++;
  }
  addEventListener(): void {
    return undefined;
  }
  removeEventListener(): void {
    return undefined;
  }
}

let clock: number;
let synth: FakeSynth;
let rnd: number;

async function make(): Promise<Speech> {
  const s = new Speech({
    synth,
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
    random: () => rnd,
  });
  await s.detect();
  return s;
}

beforeEach(() => {
  clock = 1000;
  rnd = 0.5;
  synth = new FakeSynth();
  resetErrorState();
  setErrorSink({ toast: vi.fn() });
});

describe('speaking letters: upbeat, gentle, a little different every time', () => {
  it('says "A!" with the chosen voice at the man profile', async () => {
    const s = await make();
    expect(s.speakLetter('A')).toBe(true);
    const u = synth.spoken[0];
    expect(u?.text).toBe('A!');
    expect((u?.voice as VoiceLike).name).toContain('john');
    expect(u?.pitch).toBeCloseTo(MAN.pitch, 5); // random = 0.5 → no jitter
    expect(u?.rate).toBeCloseTo(MAN.rate, 5);
  });

  it('switching to the woman changes the voice, pitch and pace from the next utterance', async () => {
    const s = await make();
    s.setVoice('woman');
    s.speakLetter('A');
    const u = synth.spoken[0];
    expect((u?.voice as VoiceLike).name).toContain('steph');
    expect(u?.pitch).toBeCloseTo(WOMAN.pitch, 5);
    expect(u?.rate).toBeCloseTo(WOMAN.rate, 5);
    s.setVoice('man');
    clock += 1000;
    s.speakLetter('B');
    expect((synth.spoken[1]?.voice as VoiceLike).name).toContain('john');
  });

  it('preview() says a short sample even right after a letter', async () => {
    const s = await make();
    s.speakLetter('A');
    clock += 10;
    expect(s.preview()).toBe(true);
    expect(synth.spoken.at(-1)?.text).toBe(VOICE_PEEKABOO);
  });

  it('varies pitch and pace within the stated jitter', async () => {
    const s = await make();
    for (const r of [0, 1]) {
      rnd = r;
      clock += 1000;
      s.speakLetter('B');
    }
    const [lo, hi] = synth.spoken;
    expect(lo?.pitch).toBeCloseTo(MAN.pitch - MAN.pitchJitter, 5);
    expect(hi?.pitch).toBeCloseTo(MAN.pitch + MAN.pitchJitter, 5);
    expect(hi?.rate).toBeCloseTo(MAN.rate + MAN.rateJitter, 5);
  });

  it('is still throttled to one letter per 250 ms and cancels the previous utterance', async () => {
    const s = await make();
    expect(s.speakLetter('A')).toBe(true);
    clock += 100;
    expect(s.speakLetter('B')).toBe(false);
    clock += 200;
    expect(s.speakLetter('C')).toBe(true);
    expect(synth.cancels).toBe(2);
  });
});

describe('cheers: playful praise on a combo and on peek-a-boo', () => {
  it('cycles through the praise phrases on combos, a bit brighter than the letters', async () => {
    const s = await make();
    const said: string[] = [];
    for (let i = 0; i < VOICE_CHEERS.length + 1; i++) {
      clock += VOICE_CHEER_GAP_MS;
      expect(s.speakCheer('combo')).toBe(true);
      said.push(synth.spoken.at(-1)?.text ?? '');
    }
    expect(said.slice(0, VOICE_CHEERS.length)).toEqual([...VOICE_CHEERS]);
    expect(said.at(-1)).toBe(VOICE_CHEERS[0]); // and round again
    expect(synth.spoken[0]?.pitch).toBe(MAN.cheerPitch);
    expect(MAN.cheerPitch).toBeGreaterThan(MAN.pitch);
  });

  it('peek-a-boo says "Peek-a-boo!"', async () => {
    const s = await make();
    s.speakCheer('peekaboo');
    expect(synth.spoken[0]?.text).toBe(VOICE_PEEKABOO);
  });

  it('is rate-limited on its own, and a letter right after does not cut it off', async () => {
    const s = await make();
    expect(s.speakCheer('combo')).toBe(true);
    clock += VOICE_CHEER_GAP_MS - 1;
    expect(s.speakCheer('combo')).toBe(false);
    expect(s.speakLetter('A')).toBe(true); // the cheer is long over by now
    clock += 10;
    expect(s.speakCheer('combo')).toBe(true);
  });

  it('is silent with no voice (the toggle is disabled then)', async () => {
    synth.voices = [];
    const s = new Speech({
      synth,
      createUtterance: (text) => ({ text }) as unknown as UtteranceLike,
      now: () => clock,
      timeoutMs: 0,
      setTimeout: (cb) => {
        cb();
        return 0;
      },
      clearTimeout: () => undefined,
    });
    await s.detect();
    expect(s.speakCheer('combo')).toBe(false);
    expect(synth.spoken).toHaveLength(0);
  });
});
