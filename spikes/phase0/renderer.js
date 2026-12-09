'use strict';
const $ = (id) => document.getElementById(id);
const logEl = $('log');
const t0 = performance.now();

function say(text) {
  const line = `${Math.round(performance.now() - t0).toString().padStart(7)} ms  ${text}`;
  logEl.textContent += line + '\n';
  logEl.scrollTop = logEl.scrollHeight;
  window.spike.log(text);
}

// ---- Key / Esc-hold analysis (spike d) ------------------------------------------------------
// Every key event is logged. For Esc we also summarise: repeats seen, largest gap between events,
// whether keyup arrived, and the total time held.
let esc = null; // { downAt, lastAt, repeats, maxGap, reached10 }
let lastKey = '-';

function escSummary(why) {
  if (!esc) return;
  const now = performance.now();
  say(`ESC SUMMARY (${why}): held=${Math.round(now - esc.downAt)} ms, repeatEvents=${esc.repeats}, ` +
      `maxGapBetweenEvents=${Math.round(esc.maxGap)} ms, reached10s=${esc.reached10}`);
  esc = null;
}

function onKey(e) {
  const down = e.type === 'keydown';
  lastKey = `${e.type} code=${e.code} key=${JSON.stringify(e.key)} repeat=${e.repeat}`;
  say(`${lastKey} meta=${e.metaKey} ctrl=${e.ctrlKey} alt=${e.altKey} shift=${e.shiftKey}`);
  if (e.code === 'Escape') {
    const now = performance.now();
    if (down && !e.repeat) {
      esc = { downAt: now, lastAt: now, repeats: 0, maxGap: 0, reached10: false };
    } else if (esc) {
      esc.maxGap = Math.max(esc.maxGap, now - esc.lastAt);
      esc.lastAt = now;
      if (down && e.repeat) esc.repeats += 1;
      if (!down) escSummary('keyup received');
    } else if (down) {
      say('ESC repeat/keydown seen with no initial non-repeat keydown (hold would never start)');
    }
  } else if (esc) {
    escSummary(`cancelled by other key ${e.code}`);
  }
  e.preventDefault();
}
window.addEventListener('keydown', onKey, { capture: true });
window.addEventListener('keyup', onKey, { capture: true });
window.addEventListener('blur', () => { say('window blur'); escSummary('blur'); });
window.addEventListener('focus', () => say('window focus'));
document.addEventListener('visibilitychange', () => say(`visibility=${document.visibilityState}`));
document.addEventListener('fullscreenchange', () => say(`DOM fullscreenchange: fullscreenElement=${Boolean(document.fullscreenElement)}`));
window.addEventListener('contextmenu', (e) => e.preventDefault());

setInterval(() => {
  if (esc && !esc.reached10 && performance.now() - esc.downAt >= 10_000) {
    esc.reached10 = true;
    say('ESC: 10000 ms reached, key still considered down (no keyup yet)');
  }
  const held = esc ? Math.round(performance.now() - esc.downAt) : 0;
  $('status').textContent = `last: ${lastKey}\nEsc held: ${esc ? held + ' ms (repeat events: ' + esc.repeats + ')' : '-'}`;
}, 100);

// ---- Buttons --------------------------------------------------------------------------------
$('kioskOn').onclick = () => window.spike.kiosk(true);
$('kioskOff').onclick = () => window.spike.kiosk(false);
$('quit').onclick = () => window.spike.quit();
$('clear').onclick = () => { logEl.textContent = ''; };
$('domfs').onclick = async () => {
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); say('requestFullscreen resolved'); }
  catch (err) { say(`requestFullscreen REJECTED: ${err}`); }
};
$('lock').onclick = async () => {
  if (!navigator.keyboard || typeof navigator.keyboard.lock !== 'function') {
    say('navigator.keyboard.lock is NOT available'); return;
  }
  try { await navigator.keyboard.lock(); say('navigator.keyboard.lock() resolved (no key list = capture all)'); }
  catch (err) { say(`navigator.keyboard.lock() REJECTED: ${err}`); }
};
$('unlock').onclick = () => {
  navigator.keyboard?.unlock();
  say('navigator.keyboard.unlock() called');
};

// ---- Speech voices (spike c) ----------------------------------------------------------------
function loadVoices(timeoutMs = 2000) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { resolve(null); return; }
    const done = () => resolve(speechSynthesis.getVoices());
    const now = speechSynthesis.getVoices();
    if (now.length) { resolve(now); return; }
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, timeoutMs);
  });
}
async function reportVoices() {
  const voices = await loadVoices();
  if (voices === null) { say('speechSynthesis is NOT available'); return; }
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  say(`voices: total=${voices.length}, english=${en.length} (after up-to-2s wait for voiceschanged)`);
  for (const v of voices.slice(0, 12)) say(`  voice name=${JSON.stringify(v.name)} lang=${v.lang} default=${v.default} local=${v.localService}`);
  return en;
}
$('voices').onclick = () => { void reportVoices(); };
$('speak').onclick = async () => {
  const en = await reportVoices();
  if (!en || en.length === 0) { say('no English voice: speaking skipped (toggle would be disabled in the real app)'); return; }
  const preferred = en.find((v) => v.lang === 'en-US') ?? en[0];
  const u = new SpeechSynthesisUtterance('A');
  u.voice = preferred;
  u.onstart = () => say('utterance start');
  u.onend = () => say('utterance end');
  u.onerror = (ev) => say(`utterance ERROR: ${ev.error}`);
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
};

// ---- Startup ---------------------------------------------------------------------------------
void (async () => {
  const info = await window.spike.info();
  say(`info: ${JSON.stringify(info)}`);
  say(`navigator.keyboard.lock available: ${Boolean(navigator.keyboard && navigator.keyboard.lock)}`);
  say(`window.isSecureContext=${window.isSecureContext} (file:// origin in this spike)`);
  await reportVoices();
  say('ready. Follow the checklist.');
})();
