import { expect, test } from '@playwright/test';
import { launchApp, play, type Launched } from './fixtures';

/**
 * Phase 4 checks in the real app (kiosk): the AudioContext is created once and running after the
 * Play click, letters make sound within the §10 budget (≤ 30 ms input → sound), and the speech
 * wrapper picks one English voice and gets `start`/`end` events from speech-dispatcher.
 * Whether the speech is actually *audible* needs ears; this checks everything short of that.
 */
let ctx: Launched | undefined;

test.beforeEach(async () => {
  ctx = await launchApp();
  await ctx.page.addInitScript(() => {
    interface Rec {
      created: number;
      ctx: AudioContext | null;
      starts: number[];
      keydowns: number[];
      speak: {
        text: string;
        voice: string | undefined;
        lang: string | undefined;
        events: string[];
      }[];
    }
    const rec: Rec = { created: 0, ctx: null, starts: [], keydowns: [], speak: [] };
    (window as unknown as { __audio: Rec }).__audio = rec;
    const Base = window.AudioContext;
    window.AudioContext = class extends Base {
      constructor(o?: AudioContextOptions) {
        super(o);
        rec.created++;
        rec.ctx = this;
      }
    };
    const origStart = AudioScheduledSourceNode.prototype.start;
    AudioScheduledSourceNode.prototype.start = function (
      this: AudioScheduledSourceNode,
      when?: number,
    ) {
      rec.starts.push(performance.now());
      origStart.call(this, when);
    };
    window.addEventListener('keydown', (e) => rec.keydowns.push(e.timeStamp), true);
    const speak = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      const r = { text: u.text, voice: u.voice?.name, lang: u.voice?.lang, events: [] as string[] };
      rec.speak.push(r);
      for (const ev of ['start', 'end', 'error'] as const) {
        u.addEventListener(ev, (e) =>
          r.events.push(ev + ((e as SpeechSynthesisErrorEvent).error ?? '')),
        );
      }
      speak(u);
    };
  });
  await ctx.page.reload();
  await ctx.page.waitForSelector('body[data-state="Menu"]');
});
test.afterEach(async () => {
  await ctx?.dispose();
  ctx = undefined;
});

test('Play resumes the single AudioContext; letters sound within budget; one English voice speaks', async () => {
  const { page, app } = ctx!;
  const before = await page.evaluate(() => {
    const a = (window as unknown as { __audio: { ctx: AudioContext | null; created: number } })
      .__audio;
    return { state: a.ctx?.state, created: a.created };
  });
  expect(before.created).toBe(1);
  // Electron's default autoplay policy starts the context `running`; a browser starts it
  // `suspended` until the Play click. Either is fine here (the web path is unit-tested).
  console.log('AudioContext before Play: ' + String(before.state));

  await play(page, app);
  const after = await page.evaluate(() => {
    const a = (window as unknown as { __audio: { ctx: AudioContext; created: number } }).__audio;
    return {
      state: a.ctx.state,
      created: a.created,
      baseMs: a.ctx.baseLatency * 1000,
      outMs: a.ctx.outputLatency * 1000,
    };
  });
  expect(after.state).toBe('running');
  expect(after.created).toBe(1);

  await page.waitForTimeout(1500); // speech-dispatcher loads its voice list asynchronously
  const voices = await page.evaluate(() => {
    const synth = window.speechSynthesis;
    const all = synth.getVoices();
    return {
      total: all.length,
      english: all.filter((v) => /^en([-_]|$)/i.test(v.lang)).length,
      sample: all
        .filter((v) => /^en[-_]us$/i.test(v.lang))
        .slice(0, 5)
        .map((v) => `${v.name} (${v.lang}, default=${String(v.default)})`),
    };
  });

  // Real key events (CDP), spaced so the spacing guard and the speech throttle do not interfere.
  const letters = ['KeyA', 'KeyB', 'KeyC', 'KeyD', 'KeyE', 'KeyF', 'KeyG', 'KeyH', 'KeyI', 'KeyJ'];
  for (const code of letters) {
    await page.keyboard.press(code);
    await page.waitForTimeout(320);
  }
  await page.waitForTimeout(1500);

  const data = await page.evaluate(() => {
    const a = (
      window as unknown as { __audio: { starts: number[]; keydowns: number[]; speak: unknown[] } }
    ).__audio;
    return { starts: a.starts, keydowns: a.keydowns, speak: a.speak };
  });
  const delays = data.keydowns.map((k) => {
    const s = data.starts.find((t) => t >= k);
    return s === undefined ? NaN : s - k;
  });
  const sorted = [...delays].sort((x, y) => x - y);
  const worst = sorted.at(-1) ?? NaN;
  const p50 = sorted[Math.floor(sorted.length / 2)] ?? NaN;
  const platform = after.baseMs + after.outMs;
  console.log(
    'AUDIO_RESULTS ' +
      JSON.stringify(
        {
          voices,
          softwareDelayMs: { p50, worst, samples: delays.map((d) => Math.round(d * 10) / 10) },
          platformLatencyMs: { base: after.baseMs, output: after.outMs },
          inputToSoundWorstMs: worst + platform,
          speak: data.speak,
        },
        null,
        2,
      ),
  );

  expect(delays.every((d) => Number.isFinite(d))).toBe(true);
  // What the app controls: input → start() within one frame (§10). The platform's own output
  // latency (PipeWire, ~23 ms here) is reported above, not asserted.
  expect(worst).toBeLessThanOrEqual(20);

  if (voices.english > 0) {
    const spoken = data.speak as { voice?: string; lang?: string; events: string[] }[];
    expect(spoken.length).toBeGreaterThan(0);
    expect(new Set(spoken.map((s) => s.voice)).size).toBe(1); // ONE voice
    expect(spoken[0]?.lang).toMatch(/^en/i);
    expect(spoken.some((s) => s.events.includes('start'))).toBe(true);
  }
});
