// app.js: the voice form engine. It reads a form config (forms/pmmvy.js) and runs a
// spoken conversation: ask, listen, understand, confirm, recover from errors, review,
// and finish. It never needs the user to read anything.

import form from './forms/pmmvy.js';
import { createSpeechProvider } from './speech.js';
import {
  normalize, parseYesNo, parseNumber, parseDigits, parseMonth, rankChoices, parsePick,
  cleanText, detectCommand, detectIntent, detectFaq, detectSkip, isUnclear,
} from './nlu.js';
import { rows, renderPrintForm, shareText, openWhatsApp } from './output.js';

// ---------- Spoken lines used across every form ----------
const LINES = {
  notHeard: 'ठीक से सुनाई नहीं दिया। फोन थोड़ा पास लेकर दोबारा बोलिए।',
  notUnderstood: 'माफ़ कीजिए, मैं समझ नहीं पाई।',
  family: 'अगर घर में कोई है, तो उन्हें फोन दे दीजिए। वो मदद कर सकते हैं।',
  skipFirst: 'कोई बात नहीं। यह जानकारी आंगनवाड़ी दीदी भर देंगी। आगे बढ़ते हैं।',
  skipShort: 'ठीक है, आगे बढ़ते हैं।',
  paused: 'मैं रुक गई हूँ। जब तैयार हों, बीच का बड़ा बटन दबाइए।',
  resumed: 'चलिए, वहीं से शुरू करते हैं।',
  yesNoHint: 'हाँ या नहीं बोलिए।',
  digitsHint: 'रुक रुक कर भी बोल सकती हैं, मैं पूरा सुनूंगी।',
  reviewIntro: 'अब मैं आपकी जानकारी सुनाती हूँ।',
  reviewMissing: (labels) => `${labels.join(', ')}, आंगनवाड़ी दीदी भरेंगी।`,
  reviewAsk: 'क्या सब सही है?',
  reviewWhich: 'कौन सी जानकारी बदलनी है? जैसे नाम, मोबाइल, या आधार।',
  reviewRest: 'ठीक है। बाकी सब वैसा ही है।',
  pickTwo: (a, b) => `क्या आपने ${a} कहा, या ${b}? पहला हो तो पहला बोलिए, दूसरा हो तो दूसरा।`,
  freeText: (t) => `यह नाम मेरी सूची में नहीं है। आपने कहा, ${t}। सही है?`,
};

// ---------- State ----------
const speech = createSpeechProvider('browser', { lang: 'hi-IN', rate: 0.95 });
const freshStats = () => ({ startedAt: null, endedAt: null, answered: 0, retries: 0, silences: 0, skipped: 0, corrections: 0 });
const state = {
  running: false, finished: false, pauseRequested: false,
  answers: {}, flags: [], stepIndex: -1, skips: 0,
  typedResolver: null, pendingTyped: null, tapResolver: null, micRetryResolver: null, audio: null,
  stats: freshStats(),
  token: { cancelled: false }, // replaced on every new session so "Start over" stops old ones
};

class Cancelled extends Error {}
function checkCancelled(tok) { if (tok.cancelled) throw new Cancelled('session cancelled'); }

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const ui = {
  mic: $('mic'), caption: $('caption'), log: $('log'), interim: $('interim'),
  fields: $('fields'), flags: $('flags'), warnings: $('warnings'), typeForm: $('typeForm'),
  typeInput: $('typeInput'), restart: $('restart'), print: $('print'), share: $('share'),
  panel: $('panel'), panelToggle: $('panelToggle'), panelClose: $('panelClose'),
  printForm: $('printForm'), engine: $('engine'),
  pot: $('pot'), potWater: $('potWater'), potWave: $('potWave'), qIcon: $('qIcon'), stats: $('stats'), dataBtn: $('dataBtn'), dataCard: $('dataCard'),
};

const MODES = ['idle', 'speaking', 'listening', 'thinking', 'paused', 'done'];
function setMode(mode) {
  MODES.forEach((m) => ui.mic.classList.toggle(`mode-${m}`, m === mode));
  document.body.dataset.mode = mode;
  const labels = {
    idle: 'शुरू करने के लिए दबाइए', speaking: 'ऐप बोल रहा है', listening: 'सुन रही हूँ, अपनी भाषा में बोलिए',
    thinking: 'समझ रही हूँ', paused: 'रुका हुआ है, शुरू करने के लिए दबाइए', done: 'व्हाट्सऐप पर भेजने के लिए दबाइए',
  };
  ui.mic.setAttribute('aria-label', labels[mode]);
  ui.caption.textContent = labels[mode];
}

function log(who, text) {
  const row = document.createElement('div');
  row.className = `msg msg-${who}`;
  const label = { app: 'App', user: 'User said', typed: 'User typed', note: 'Note' }[who];
  row.innerHTML = `<b>${label}</b><span></span>`;
  row.querySelector('span').textContent = text;
  ui.log.appendChild(row);
  ui.log.scrollTop = ui.log.scrollHeight;
}

/** The pot fills up as she answers. */
function renderProgress() {
  const total = form.steps.length;
  const done = Math.max(0, Math.min(total, state.stepIndex));
  const level = state.finished ? 1 : done / total;
  // Water inside the pot: y goes from 112 (empty) to 30 (full); the wave rides on top.
  const y = 112 - level * 82;
  ui.potWater.setAttribute('y', String(y));
  ui.potWater.setAttribute('height', String(120 - y));
  ui.potWave.setAttribute('transform', `translate(0 ${y - 5})`);
  ui.potWave.style.opacity = level > 0 ? '1' : '0';
  ui.pot.classList.toggle('show', state.finished || state.stats.answered > 0);
  const step = form.steps[state.stepIndex];
  ui.qIcon.textContent = state.finished ? '✅' : step && step.icon ? step.icon : '';
  ui.qIcon.classList.toggle('show', !!ui.qIcon.textContent);
}

function renderFields() {
  ui.fields.innerHTML = rows(form, state.answers, { forShare: true })
    .map((r) => {
      const mark = r.missing ? '<span class="mark warn" aria-label="left for worker">!</span>' : r.filled ? '<span class="mark ok" aria-label="answered">✓</span>' : '<span class="mark"></span>';
      return `<tr class="${r.filled && !r.missing ? 'filled' : ''} ${r.missing ? 'missing' : ''}"><th>${mark}${r.labelEn}</th><td>${r.filled ? escapeHtml(r.value) : '…'}</td></tr>`;
    })
    .join('');
  ui.flags.innerHTML = state.flags.map((f) => `<li>⚠ ${escapeHtml(f)}</li>`).join('');
}
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Session data for the helper / worker / judges. Shown only behind the Data button. */
function renderStats() {
  const s = state.stats;
  const end = s.endedAt || Date.now();
  const secs = s.startedAt ? Math.round((end - s.startedAt) / 1000) : 0;
  const time = `${Math.floor(secs / 60)} min ${secs % 60} s`;
  const items = [
    ['Time taken', s.startedAt ? time : '–'],
    ['Questions answered', `${s.answered} of ${form.steps.length}`],
    ['Retries (misheard or unclear)', s.retries],
    ['Silences', s.silences],
    ['Corrections after read-back', s.corrections],
    ['Left for Anganwadi worker', s.skipped],
    ['Status', state.finished ? 'Completed' : state.running ? 'In progress' : 'Not started'],
  ];
  ui.stats.innerHTML = items.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('');
}

// ---------- Sounds and vibration ----------

function tone(freqs, { dur = 0.16, gap = 0.05, vol = 0.15 } = {}) {
  try {
    state.audio = state.audio || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = state.audio;
    freqs.forEach((f, i) => {
      const t = ctx.currentTime + i * (dur + gap);
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  } catch { /* no audio: colour and vibration still work */ }
}
const vibrate = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* ignore */ } };

const sounds = {
  turn: () => { tone([880], { dur: 0.18 }); vibrate(60); },                      // her turn to speak
  error: () => { tone([392, 294], { dur: 0.14, vol: 0.12 }); vibrate([40, 60, 40]); }, // didn't get that
  done: () => { tone([523, 659, 784, 1047], { dur: 0.16, gap: 0.03 }); vibrate([80, 60, 80, 60, 200]); },
};

// ---------- Low-level voice turn helpers ----------

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const waitForTap = () => new Promise((resolve) => { state.tapResolver = resolve; });

async function pauseIfRequested() {
  if (!state.pauseRequested) return false;
  state.pauseRequested = false;
  setMode('speaking');
  log('app', LINES.paused);
  await speech.speak(LINES.paused);
  setMode('paused');
  await waitForTap();
  await say(LINES.resumed);
  return true;
}

async function say(text) {
  const tok = state.token;
  checkCancelled(tok);
  log('app', text);
  setMode('speaking');
  await speech.speak(text);
  checkCancelled(tok);
  await pauseIfRequested();
}

/** Something went wrong: a softer, different sound first, so she knows to repeat. */
async function sayError(text) {
  state.stats.retries++;
  sounds.error();
  await delay(300);
  await say(text);
}

/** Listen for one answer, by voice or typed into the helper panel (for testing). */
async function hear(timeoutMs = 8000, listenOpts = {}) {
  const tok = state.token;
  checkCancelled(tok);

  // An answer typed while the app was still talking is used now instead of being lost.
  if (state.pendingTyped) {
    const text = state.pendingTyped;
    state.pendingTyped = null;
    setMode('thinking');
    return { status: 'ok', alternatives: [{ transcript: text, confidence: 1, typed: true }] };
  }

  setMode('listening');
  sounds.turn();
  await delay(250); // let the beep finish so the mic does not pick it up
  const typed = new Promise((resolve) => { state.typedResolver = resolve; });
  const canListen = speech.support().stt;
  const spoken = canListen
    ? speech.listen({ timeoutMs, onInterim: (t) => { ui.interim.textContent = `… ${t}`; }, ...listenOpts })
    : new Promise(() => {}); // no speech recognition: wait for typed input only
  const result = await Promise.race([spoken, typed]);
  checkCancelled(tok);
  speech.cancel();
  state.typedResolver = null;
  ui.interim.textContent = '';
  setMode('thinking');
  if (result.status === 'ok' && !result.alternatives[0].typed) log('user', result.alternatives[0].transcript);
  if (result.status === 'silence') state.stats.silences++;
  if (result.status === 'error') {
    log('note', `Speech error: ${result.error}`);
    if (result.error === 'not-allowed' || result.error === 'service-not-allowed') {
      if (!state.micWarned) showWarning('Microphone permission was denied. Allow the mic in the browser address bar, then tap the big button.');
      state.micWarned = true;
      await say('मुझे आपकी आवाज़ सुनने की अनुमति नहीं मिली। फोन पर माइक की अनुमति दीजिए, फिर बीच का बटन दबाइए।');
      setMode('paused');
      await waitForTap();
      checkCancelled(tok);
      return { status: 'repeat' };
    }
    if (result.error === 'network') {
      if (!state.netWarned) showWarning('Speech recognition needs an internet connection.');
      state.netWarned = true;
      await say('इंटरनेट नहीं चल रहा। इंटरनेट चालू करके, बीच का बटन दबाइए।');
      setMode('paused');
      await waitForTap();
      checkCancelled(tok);
      return { status: 'repeat' };
    }
  }
  if (await pauseIfRequested()) return { status: 'repeat' };
  return result;
}

/** Ask a yes/no question and return 'yes', 'no', 'unknown' or null after retries. */
async function askYesNo(question, { allowUnknown = false, tries = 3 } = {}) {
  let prompt = question;
  for (let i = 0; i < tries; i++) {
    if (i > 0 && prompt !== question) await sayError(prompt);
    else await say(prompt);
    const r = await hear();
    if (r.status === 'repeat') { i--; prompt = question; continue; }
    if (r.status !== 'ok') { prompt = `${question} ${LINES.yesNoHint}`; continue; }
    const v = parseYesNo(r.alternatives[0].transcript);
    if (v === 'unknown' && !allowUnknown) { prompt = `${question} ${LINES.yesNoHint}`; continue; }
    if (v) return v;
    const faq = detectFaq(r.alternatives[0].transcript);
    if (faq) { await say(faq); prompt = question; continue; }
    prompt = `${LINES.notUnderstood} ${question} ${LINES.yesNoHint}`;
  }
  return null;
}

// ---------- Understanding one answer for a step ----------

function parseAnswer(step, alts) {
  const texts = alts.map((a) => a.transcript);
  const top = texts[0];
  switch (step.type) {
    case 'yesno': {
      const v = parseYesNo(top);
      if (!v || (v === 'unknown' && !step.allowUnknown)) return { ok: false };
      return { ok: true, value: v };
    }
    case 'text': {
      const guesses = [...new Set(texts.map((t) => cleanText(normalize(t))).filter((t) => t.length >= 2))];
      if (!guesses.length) return { ok: false };
      return { ok: true, value: guesses[0], display: guesses[0], guesses };
    }
    case 'number': {
      const n = parseNumber(top);
      if (n === null) return { ok: false };
      const err = step.validate && step.validate(n);
      return err ? { ok: false, error: err } : { ok: true, value: n, display: n };
    }
    case 'digits': {
      const candidates = texts.map(parseDigits).filter(Boolean);
      if (!candidates.length) return { ok: false };
      const valid = candidates.find((d) => !(step.validate && step.validate(d)));
      if (valid) return { ok: true, value: valid, display: valid };
      return { ok: false, error: step.validate(candidates[0]) };
    }
    case 'choice': {
      // Score every alternative transcript and keep the best match per option.
      const best = new Map();
      texts.forEach((t) => rankChoices(t, step.options).forEach(({ item, score }) => {
        if (!best.has(item.id) || best.get(item.id).score < score) best.set(item.id, { item, score });
      }));
      const ranked = [...best.values()].sort((a, b) => b.score - a.score);
      const [first, second] = ranked;
      if (first && first.score >= 0.8 && (!second || first.score - second.score >= 0.08)) {
        return { ok: true, value: first.item, display: first.item.hi };
      }
      if (first && first.score >= 0.6) {
        return { ok: false, guesses: ranked.slice(0, 2).map((r) => r.item), spoken: cleanText(normalize(top)) };
      }
      return { ok: false, spoken: cleanText(normalize(top)) };
    }
    case 'month': {
      const m = parseMonth(top);
      if (!m) return { ok: false };
      const err = step.validate && step.validate(m);
      return err ? { ok: false, error: err } : { ok: true, value: m };
    }
    default:
      return { ok: false };
  }
}

const guessLabel = (g) => (typeof g === 'string' ? g : g.hi);

// ---------- One step: ask, listen, understand, confirm, recover ----------

function listenOptionsFor(step) {
  if (step.type !== 'digits') return {};
  // Numbers: keep listening through pauses between digits; stop early once complete.
  const exact = step.length && step.length <= 12;
  return {
    long: true,
    endSilenceMs: 2500,
    timeoutMs: 10000,
    isComplete: (t) => exact && parseDigits(t).length >= step.length,
  };
}

async function askStep(step) {
  if (step.before) await say(step.before);
  let prompt = step.type === 'digits' ? `${step.prompt} ${LINES.digitsHint}` : step.prompt;
  let failures = 0;
  let silences = 0;
  let freeTextOffered = false;
  const opts = listenOptionsFor(step);

  while (true) {
    if (failures > 0 && prompt !== step.prompt) await sayError(prompt);
    else await say(prompt);
    const r = await hear(opts.timeoutMs || 8000, opts);

    if (r.status === 'repeat') { prompt = step.prompt; continue; }
    if (r.status === 'silence' || r.status === 'error' || r.status === 'aborted') {
      silences++;
      if (silences === 1) { prompt = step.simple || step.prompt; continue; }
      if (silences === 2) { await say(LINES.family); prompt = step.prompt; continue; }
      state.pauseRequested = true; // third silence: pause until she taps
      await pauseIfRequested();
      silences = 0;
      prompt = step.prompt;
      continue;
    }

    const text = r.alternatives[0].transcript;

    // Commands she can say at any time.
    const cmd = detectCommand(text);
    if (cmd === 'repeat') { prompt = step.prompt; continue; }
    if (cmd === 'back') return { action: 'back' };
    if (cmd === 'pause') { state.pauseRequested = true; await pauseIfRequested(); prompt = step.prompt; continue; }

    // "I'll fill it myself", "later", "skip": move on at once, politely.
    if (step.type !== 'yesno' && detectSkip(text)) return skipStep(step, 'user will give this later');

    // Off-topic question: answer briefly, then return to the question.
    const faq = step.type !== 'yesno' ? detectFaq(text) : null;
    if (faq) { await say(faq); prompt = step.prompt; continue; }

    // Background noise or a mumble.
    if (isUnclear(r.alternatives)) {
      failures++;
      if (failures >= 3) return skipStep(step);
      prompt = LINES.notHeard;
      continue;
    }

    let parsed = parseAnswer(step, r.alternatives);

    // Not sure between two options: read both out and let her pick.
    if (!parsed.ok && parsed.guesses && parsed.guesses.length >= 2) {
      const pick = await askPick(parsed.guesses.map(guessLabel));
      if (pick !== null) {
        const g = parsed.guesses[pick];
        parsed = { ok: true, value: g, display: guessLabel(g) };
      }
    }

    // A place or bank that is not in our list: accept what she said, once confirmed.
    if (!parsed.ok && step.allowFreeText && parsed.spoken && parsed.spoken.length >= 2 && !freeTextOffered) {
      freeTextOffered = true;
      const ok = await askYesNo(LINES.freeText(parsed.spoken));
      if (ok === 'yes') {
        state.flags.push(`${step.labelEn} "${parsed.spoken}" is not in the list: please check`);
        return saveAnswer(step, { id: `free:${parsed.spoken}`, hi: parsed.spoken, en: parsed.spoken, state: 'Other', free: true });
      }
    }

    if (!parsed.ok) {
      failures++;
      if (failures >= 3) return skipStep(step);
      prompt = parsed.error || `${LINES.notUnderstood} ${step.simple || step.prompt}`;
      continue;
    }

    // Read back and confirm anything she could not check on paper.
    if (step.confirm) {
      const ok = await askYesNo(step.confirm(parsed.value));
      if (ok !== 'yes') {
        state.stats.corrections++;
        // For names, offer the recogniser's second guess before asking again.
        const alt = parsed.guesses && parsed.guesses[1];
        if (ok === 'no' && alt) {
          const altOk = await askYesNo(step.confirm(alt));
          if (altOk === 'yes') return saveAnswer(step, alt);
        }
        failures++;
        if (failures >= 3) return skipStep(step);
        prompt = step.prompt;
        continue;
      }
    }
    return saveAnswer(step, parsed.value);
  }
}

async function askPick(labels) {
  for (let i = 0; i < 2; i++) {
    await say(LINES.pickTwo(labels[0], labels[1]));
    const r = await hear();
    if (r.status !== 'ok') continue;
    const p = parsePick(r.alternatives[0].transcript, labels);
    if (p !== null) return p;
  }
  return null;
}

async function saveAnswer(step, value) {
  const isNew = !(step.key in state.answers) || state.answers[step.key] === null;
  state.answers[step.key] = value;
  if (isNew) state.stats.answered++;
  const outcome = step.onAnswer ? step.onAnswer(value, state.flags) : null;
  renderFields();
  renderStats();
  renderProgress();
  if (outcome && outcome.say) await say(outcome.say);
  if (outcome && outcome.end) return { action: 'end', message: outcome.end };
  return { action: 'next' };
}

/** Leave a field for the Anganwadi worker. The long explanation is spoken only once. */
async function skipStep(step, reason = 'could not be captured by voice') {
  state.answers[step.key] = null;
  state.flags.push(`${step.labelEn}: ${reason}`);
  state.stats.skipped++;
  renderFields();
  renderStats();
  await say(state.skips === 0 ? LINES.skipFirst : LINES.skipShort);
  state.skips++;
  return { action: 'next' };
}

// ---------- Review and finish ----------

function findStepFromSpeech(text) {
  const t = normalize(text);
  const byKeyword = form.steps.find((s) => (s.keywords || []).some((k) => t.includes(normalize(k))));
  if (byKeyword) return byKeyword;
  const ranked = rankChoices(t, form.steps.map((s) => ({ id: s.key, names: [s.label, ...(s.keywords || [])], step: s })));
  return ranked[0] && ranked[0].score > 0.6 ? ranked[0].item.step : null;
}

/** Read all answers back in a few grouped sentences (faster than one line per field). */
async function readAll() {
  const lines = [];
  const missing = [];
  for (const step of form.steps) {
    if (!(step.key in state.answers)) continue;
    const v = state.answers[step.key];
    if (v === null) missing.push(step.label);
    else lines.push(step.review(v));
  }
  for (let i = 0; i < lines.length; i += 4) await say(lines.slice(i, i + 4).join(' '));
  if (missing.length) await say(LINES.reviewMissing(missing));
}

async function review() {
  await say(LINES.reviewIntro);
  await readAll();
  for (let round = 0; round < 5; round++) {
    const ok = await askYesNo(LINES.reviewAsk);
    if (ok === 'yes' || ok === null) return;
    await say(LINES.reviewWhich);
    const r = await hear();
    const step = r.status === 'ok' ? findStepFromSpeech(r.alternatives[0].transcript) : null;
    if (!step) { await sayError(LINES.notUnderstood); continue; }
    state.stats.corrections++;
    state.stepIndex = form.steps.indexOf(step);
    renderProgress();
    await askStep(step);
    await say(LINES.reviewRest);
  }
}

function celebrate() {
  document.body.classList.add('celebrate');
  const layer = document.getElementById('confetti');
  const colours = ['#f59e0b', '#16a34a', '#e11d48', '#2563eb', '#f97316'];
  layer.innerHTML = Array.from({ length: 36 }, (_, i) =>
    `<i style="left:${(i * 37) % 100}%;background:${colours[i % colours.length]};animation-delay:${(i % 9) * 0.12}s;animation-duration:${2.2 + (i % 5) * 0.3}s"></i>`).join('');
  sounds.done();
}

async function finish() {
  state.finished = true;
  state.stats.endedAt = Date.now();
  state.stepIndex = form.steps.length;
  renderProgress();
  renderStats();
  celebrate();
  renderPrintForm(ui.printForm, form, state.answers, state.flags);
  ui.print.disabled = false;
  ui.share.disabled = false;
  const docs = form.documents;
  await say(`बहुत बढ़िया! आपका फॉर्म तैयार है। आंगनवाड़ी में ये ${docs.length} कागज़ लेकर जाइए। ${docs.join('। ')}।`);
  if (state.flags.length) await say('आंगनवाड़ी दीदी के लिए ज़रूरी बातें फॉर्म में लिख दी हैं।');
  await say('अब हरे बटन को दबाइए। फॉर्म व्हाट्सऐप पर खुल जाएगा। उसे आंगनवाड़ी दीदी को भेज दीजिए।');
  setMode('done');
}

// ---------- Flows ----------

async function runForm() {
  let i = 0;
  while (i < form.steps.length) {
    state.stepIndex = i;
    renderProgress();
    const res = await askStep(form.steps[i]);
    if (res.action === 'back') { i = Math.max(0, i - 1); continue; }
    if (res.action === 'end') { await say(res.message); return endSession(); }
    i++;
  }
  await review();
  await finish();
}

/** Status check (simulated): she asks "मेरा पैसा कब आएगा?" and hears her application status. */
const STATUS_STEP = {
  key: 'statusMobile', type: 'digits', length: 10, label: 'मोबाइल नंबर', labelEn: 'Registered mobile',
  prompt: 'फॉर्म में दिया हुआ मोबाइल नंबर, एक एक अंक करके बोलिए।',
  simple: 'अपना दस अंक का मोबाइल नंबर धीरे धीरे बोलिए।',
  validate: (d) => (d.length !== 10 ? `मुझे ${d.length} अंक सुनाई दिए। मोबाइल नंबर में दस अंक होते हैं। फिर से बोलिए।`
    : /^[6-9]/.test(d) ? null : 'मोबाइल नंबर छह, सात, आठ या नौ से शुरू होता है। फिर से बोलिए।'),
};

function demoStatus(mobile) {
  const last = Number(mobile.slice(-1));
  if (last <= 3) return 'आपका फॉर्म मिल गया है, और जांच चल रही है। पास होते ही पहली किस्त, तीन हज़ार रुपये, आपके खाते में आएगी।';
  if (last <= 6) return 'आपकी पहली किस्त, तीन हज़ार रुपये, आपके खाते में भेज दी गई है। दूसरी किस्त, दो हज़ार रुपये, बच्चे के जन्म का पंजीकरण और पहला टीका लगने के बाद आएगी।';
  return 'आपका पैसा रुका हुआ है, क्योंकि आपका बैंक खाता आधार से नहीं जुड़ा है। बैंक जाकर आधार जुड़वा लीजिए। उसके बाद पैसा आ जाएगा।';
}

async function runStatus() {
  log('note', 'Status check is simulated in this prototype (no government connection).');
  await say('ठीक है। मैं आपके फॉर्म की जानकारी देती हूँ।');
  let mobile = null;
  const opts = listenOptionsFor(STATUS_STEP);
  for (let i = 0; i < 3 && !mobile; i++) {
    if (i === 0) await say(`${STATUS_STEP.prompt} ${LINES.digitsHint}`);
    const r = await hear(opts.timeoutMs, opts);
    if (r.status !== 'ok') { await say(STATUS_STEP.simple); continue; }
    const d = parseDigits(r.alternatives[0].transcript);
    const err = STATUS_STEP.validate(d);
    if (err) { await sayError(err); continue; }
    mobile = d;
  }
  if (!mobile) { await say(LINES.family); return endSession(); }
  await say('एक पल रुकिए, जानकारी देख रही हूँ।');
  setMode('thinking');
  await delay(1200);
  await say(demoStatus(mobile));
  await say('और कुछ जानना हो, तो बटन दबाकर फिर से पूछिए। नमस्ते।');
  endSession();
}

/** Opening: one short intro, then one question that starts the form or the status check. */
async function chooseFlow() {
  await say(form.intro);
  let prompt = form.welcome;
  for (let i = 0; i < 3; i++) {
    if (i > 0) await sayError(prompt); else await say(prompt);
    const r = await hear();
    if (r.status === 'repeat') { i--; continue; }
    if (r.status !== 'ok') { prompt = `${form.welcome} ${LINES.yesNoHint}`; continue; }
    const text = r.alternatives[0].transcript;
    if (detectIntent(text) === 'status') return 'status';
    const yn = parseYesNo(text);
    if (yn === 'no') return 'decline';
    if (yn === 'yes' || detectIntent(text) === 'form') return 'form';
    prompt = `${LINES.notUnderstood} ${form.welcome}`;
  }
  return 'form'; // default to filling the form
}

// ---------- Microphone permission ----------
// A website cannot open phone settings, so we (1) warn her by voice that a popup is
// coming, (2) trigger the browser's own "Allow microphone" popup, and (3) if it was
// blocked earlier, show a picture guide with a big retry button.

async function requestMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'unavailable';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return 'granted';
  } catch (err) {
    return err && err.name === 'NotFoundError' ? 'no-mic' : 'denied';
  }
}

async function micState() {
  try {
    const p = await navigator.permissions.query({ name: 'microphone' });
    return p.state; // 'granted' | 'prompt' | 'denied'
  } catch { return 'prompt'; }
}

function showMicHelp(show) {
  document.body.classList.toggle('mic-help-open', show);
}

async function ensureMic() {
  if (!speech.support().stt) return true; // typing fallback; nothing to ask for
  const before = await micState();
  if (before === 'granted') return true;
  if (before === 'prompt') {
    await say('अभी फोन पर एक छोटी खिड़की आएगी। उसमें, अनुमति दें, या, Allow, वाला बटन दबाइए।');
  }
  for (;;) {
    const result = await requestMic();
    if (result === 'granted' || result === 'unavailable') { showMicHelp(false); return true; }
    if (result === 'no-mic') {
      showWarning('No microphone found on this device.');
      await say('इस फोन में माइक नहीं मिला। किसी और फोन से कोशिश कीजिए।');
      return false;
    }
    showMicHelp(true);
    log('note', 'Microphone is blocked. Showing picture guide.');
    await say('माइक बंद है। ऊपर ताले वाले निशान को दबाइए, फिर माइक का बटन चालू कीजिए। उसके बाद नीचे हरा बटन दबाइए।');
    await new Promise((resolve) => { state.micRetryResolver = resolve; });
    checkCancelled(state.token);
  }
}

async function start() {
  if (state.running) return;
  state.running = true;
  state.finished = false;
  state.token = { cancelled: false };
  state.stats = freshStats();
  state.stats.startedAt = Date.now();
  renderStats();
  try {
    if (!(await ensureMic())) return endSession();
    const flow = await chooseFlow();
    if (flow === 'status') await runStatus();
    else if (flow === 'decline') { await say(form.welcomeDecline); endSession(); }
    else await runForm();
  } catch (err) {
    if (err instanceof Cancelled) return; // "Start over" was pressed
    log('note', `Unexpected error: ${err.message}`);
    endSession();
  }
}

function endSession() {
  state.running = false;
  if (!state.finished) setMode('idle');
  renderStats();
}

function resetAll() {
  state.token.cancelled = true; // stops the running conversation at its next step
  speech.cancel();
  if (state.typedResolver) state.typedResolver({ status: 'aborted' });
  if (state.tapResolver) state.tapResolver();
  if (state.micRetryResolver) state.micRetryResolver();
  showMicHelp(false);
  Object.assign(state, {
    running: false, finished: false, pauseRequested: false, answers: {}, flags: [], stepIndex: -1, skips: 0,
    tapResolver: null, micRetryResolver: null, pendingTyped: null, stats: freshStats(),
  });
  document.body.classList.remove('celebrate');
  document.getElementById('confetti').innerHTML = '';
  ui.log.innerHTML = '';
  ui.print.disabled = true;
  ui.share.disabled = true;
  renderFields();
  renderProgress();
  renderStats();
  setMode('idle');
}

// ---------- Wiring ----------

function showWarning(text) {
  const p = document.createElement('p');
  p.textContent = text;
  ui.warnings.appendChild(p);
}

ui.mic.addEventListener('click', () => {
  if (state.finished) { openWhatsApp(shareText(form, state.answers, state.flags)); return; }
  if (state.tapResolver) { const r = state.tapResolver; state.tapResolver = null; r(); return; }
  if (!state.running) { start(); return; }
  // Tapping while it runs pauses the conversation.
  state.pauseRequested = true;
  speech.cancel();
  if (state.typedResolver) state.typedResolver({ status: 'aborted' });
});

ui.typeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = ui.typeInput.value.trim();
  if (!text) return;
  ui.typeInput.value = '';
  log('typed', text); // always visible straight away
  const answer = { status: 'ok', alternatives: [{ transcript: text, confidence: 1, typed: true }] };
  if (state.typedResolver) state.typedResolver(answer);
  else if (state.running) state.pendingTyped = text; // app still talking: use it at the next turn
  else start();
});

// Ask before wiping a form in progress, in case the button was tapped by mistake.
ui.restart.addEventListener('click', () => {
  const hasProgress = state.running || state.finished || Object.keys(state.answers).length > 0;
  if (hasProgress && !window.confirm('Start over? All answers in this form will be cleared.\n\nफिर से शुरू करें? इस फॉर्म के सारे जवाब मिट जाएंगे।')) return;
  resetAll();
});
ui.print.addEventListener('click', () => window.print());
ui.share.addEventListener('click', () => openWhatsApp(shareText(form, state.answers, state.flags)));
document.getElementById('micRetry').addEventListener('click', () => {
  if (state.micRetryResolver) { const r = state.micRetryResolver; state.micRetryResolver = null; r(); }
});
ui.dataBtn.addEventListener('click', () => {
  const open = ui.dataCard.hasAttribute('hidden');
  ui.dataCard.toggleAttribute('hidden', !open);
  ui.dataBtn.setAttribute('aria-expanded', String(open));
  renderStats();
});

const togglePanel = (open) => {
  document.body.classList.toggle('panel-open', open);
  ui.panelToggle.setAttribute('aria-expanded', String(open));
};
ui.panelToggle.addEventListener('click', () => togglePanel(!document.body.classList.contains('panel-open')));
ui.panelClose.addEventListener('click', () => togglePanel(false));

// ---------- Boot ----------
(async function boot() {
  await speech.init();
  const s = speech.support();
  ui.engine.textContent = speech.name;
  if (!s.stt) showWarning('This browser cannot listen to speech. Please open in Google Chrome or Edge. You can still test by typing answers below.');
  if (!s.tts) showWarning('This browser cannot speak. Please open in Google Chrome.');
  else if (!s.hindiVoice) showWarning('No Hindi voice found on this device, so the app may sound unclear. Chrome on Android and desktop usually include "Google हिन्दी".');
  if (window.matchMedia('(min-width: 900px)').matches) togglePanel(true);
  renderFields();
  renderProgress();
  renderStats();
  setMode('idle');
})();
