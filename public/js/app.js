// app.js: the voice form engine. It reads a form config (forms/pmmvy.js) and runs a
// spoken conversation: ask, listen, understand, confirm, recover from errors, review,
// and finish. It never needs the user to read anything.

import form from './forms/pmmvy.js';
import { createSpeechProvider } from './speech.js';
import {
  normalize, parseYesNo, parseNumber, parseDigits, parseMonth, rankChoices, parsePick,
  cleanText, detectCommand, detectIntent, detectFaq, isUnclear,
} from './nlu.js';
import { rows, renderPrintForm, shareText, openWhatsApp } from './output.js';

// ---------- Spoken lines used across every form ----------
const LINES = {
  hello: 'नमस्ते। मैं बोल के भरो हूँ। जब बीप सुनाई दे, तब अपनी भाषा में बोलिए।',
  intent: 'क्या आपको नया फॉर्म भरना है, या पहले भरे फॉर्म की जानकारी चाहिए?',
  intentSimple: 'नया फॉर्म भरना है, तो बोलिए नया फॉर्म। पैसे की जानकारी चाहिए, तो बोलिए जानकारी।',
  notHeard: 'मुझे ठीक से सुनाई नहीं दिया। फोन थोड़ा पास लेकर दोबारा बोलिए।',
  notUnderstood: 'माफ़ कीजिए, मैं समझ नहीं पाई।',
  family: 'अगर घर में कोई है, तो उन्हें फोन दे दीजिए। वो मदद कर सकते हैं।',
  skip: 'कोई बात नहीं। यह जानकारी आंगनवाड़ी दीदी भर देंगी। आगे बढ़ते हैं।',
  paused: 'मैं रुक गई हूँ। जब तैयार हों, बीच का बड़ा बटन दबाइए।',
  resumed: 'चलिए, वहीं से शुरू करते हैं।',
  yesNoHint: 'हाँ या नहीं बोलिए।',
  reviewIntro: 'अब मैं आपकी सारी जानकारी पढ़कर सुनाती हूँ। ध्यान से सुनिए।',
  reviewAsk: 'क्या सब सही है?',
  reviewWhich: 'कौन सी जानकारी बदलनी है? जैसे नाम, मोबाइल, या आधार।',
  reviewRest: 'ठीक है। बाकी सब जानकारी वैसी ही है।',
  missing: (label) => `${label}, आंगनवाड़ी दीदी भरेंगी।`,
  pickTwo: (a, b) => `क्या आपने ${a} कहा, या ${b}? पहला हो तो पहला बोलिए, दूसरा हो तो दूसरा।`,
};

// ---------- State ----------
const speech = createSpeechProvider('browser', { lang: 'hi-IN', rate: 0.9 });
const state = {
  running: false, finished: false, pauseRequested: false,
  answers: {}, flags: [], stepIndex: -1,
  typedResolver: null, tapResolver: null, audio: null,
  token: { cancelled: false }, // replaced on every new session so "Start over" stops old ones
};

class Cancelled extends Error {}
function checkCancelled(tok) { if (tok.cancelled) throw new Cancelled('session cancelled'); }

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const ui = {
  mic: $('mic'), caption: $('caption'), progress: $('progress'), log: $('log'), interim: $('interim'),
  fields: $('fields'), flags: $('flags'), warnings: $('warnings'), typeForm: $('typeForm'),
  typeInput: $('typeInput'), restart: $('restart'), print: $('print'), share: $('share'),
  panel: $('panel'), panelToggle: $('panelToggle'), panelClose: $('panelClose'),
  printForm: $('printForm'), engine: $('engine'),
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
  row.innerHTML = `<b>${who === 'app' ? 'App' : who === 'user' ? 'She said' : 'Note'}</b><span></span>`;
  row.querySelector('span').textContent = text;
  ui.log.appendChild(row);
  ui.log.scrollTop = ui.log.scrollHeight;
}

function renderProgress() {
  const total = form.steps.length;
  ui.progress.innerHTML = Array.from({ length: total }, (_, i) =>
    `<i class="${i < state.stepIndex ? 'done' : i === state.stepIndex ? 'now' : ''}"></i>`).join('');
}

function renderFields() {
  ui.fields.innerHTML = rows(form, state.answers, { forShare: true })
    .map((r) => `<tr class="${r.filled ? 'filled' : ''} ${r.missing ? 'missing' : ''}"><th>${r.labelEn}</th><td>${r.filled ? escapeHtml(r.value) : '…'}</td></tr>`)
    .join('');
  ui.flags.innerHTML = state.flags.map((f) => `<li>⚠ ${escapeHtml(f)}</li>`).join('');
}
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Low-level voice turn helpers ----------

/** Short beep so she knows it is her turn to speak. */
function beep() {
  try {
    state.audio = state.audio || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = state.audio, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch { /* audio not available: the green pulse still shows it is her turn */ }
}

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

/** Listen for one answer, by voice or (for testing) typed into the helper panel. */
async function hear(timeoutMs = 8000) {
  const tok = state.token;
  checkCancelled(tok);
  setMode('listening');
  beep();
  await delay(250); // let the beep finish so the mic does not pick it up
  const typed = new Promise((resolve) => { state.typedResolver = resolve; });
  const canListen = speech.support().stt;
  const spoken = canListen
    ? speech.listen({ timeoutMs, onInterim: (t) => { ui.interim.textContent = `… ${t}`; } })
    : new Promise(() => {}); // no speech recognition: wait for typed input only
  const result = await Promise.race([spoken, typed]);
  checkCancelled(tok);
  speech.cancel();
  state.typedResolver = null;
  ui.interim.textContent = '';
  setMode('thinking');
  if (result.status === 'ok') log('user', result.alternatives[0].transcript);
  if (result.status === 'error') {
    log('note', `Speech error: ${result.error}`);
    if (result.error === 'not-allowed' || result.error === 'service-not-allowed') {
      // She cannot fix this by speaking, so tell her by voice and wait for a tap.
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
    await say(prompt);
    const r = await hear();
    if (r.status === 'repeat') { i--; continue; }
    if (r.status !== 'ok') { prompt = `${question} ${LINES.yesNoHint}`; continue; }
    const v = parseYesNo(r.alternatives[0].transcript);
    if (v === 'unknown' && !allowUnknown) { prompt = `${question} ${LINES.yesNoHint}`; continue; }
    if (v) return v;
    const faq = detectFaq(r.alternatives[0].transcript);
    if (faq) { await say(faq); continue; }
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
      if (first && first.score >= 0.55) {
        return { ok: false, guesses: ranked.slice(0, 2).map((r) => r.item) };
      }
      return { ok: false };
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

async function askStep(step) {
  if (step.before) await say(step.before);
  let prompt = step.prompt;
  let failures = 0;
  let silences = 0;

  while (true) {
    await say(prompt);
    const r = await hear();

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

    // Off-topic question: answer briefly, then return to the question.
    const faq = step.type !== 'yesno' ? detectFaq(text) : null;
    if (faq) { await say(faq); prompt = step.prompt; continue; }

    // Background noise or a mumble.
    if (isUnclear(r.alternatives)) {
      failures++;
      if (failures >= 3) return skipStep(step);
      await say(LINES.notHeard);
      prompt = step.prompt;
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
  state.answers[step.key] = value;
  renderFields();
  const outcome = step.onAnswer ? step.onAnswer(value, state.flags) : null;
  renderFields();
  if (outcome && outcome.say) await say(outcome.say);
  if (outcome && outcome.end) return { action: 'end', message: outcome.end };
  return { action: 'next' };
}

async function skipStep(step) {
  state.answers[step.key] = null;
  state.flags.push(`${step.labelEn}: could not be captured by voice, please fill manually`);
  renderFields();
  await say(LINES.skip);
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

async function review() {
  await say(LINES.reviewIntro);
  for (const step of form.steps) {
    if (!(step.key in state.answers)) continue;
    const v = state.answers[step.key];
    await say(v === null ? LINES.missing(step.label) : step.review(v));
  }
  for (let round = 0; round < 5; round++) {
    const ok = await askYesNo(LINES.reviewAsk);
    if (ok === 'yes' || ok === null) return;
    await say(LINES.reviewWhich);
    const r = await hear();
    const step = r.status === 'ok' ? findStepFromSpeech(r.alternatives[0].transcript) : null;
    if (!step) { await say(LINES.notUnderstood); continue; }
    state.stepIndex = form.steps.indexOf(step);
    renderProgress();
    await askStep(step);
    await say(LINES.reviewRest);
  }
}

async function finish() {
  state.finished = true;
  state.stepIndex = form.steps.length;
  renderProgress();
  renderPrintForm(ui.printForm, form, state.answers, state.flags);
  ui.print.disabled = false;
  ui.share.disabled = false;
  const docs = form.documents;
  await say(`आपका फॉर्म तैयार है। आंगनवाड़ी में ये ${docs.length} कागज़ लेकर जाइए। ${docs.join('। ')}।`);
  await say(`फिर से सुनिए। ${docs.join('। ')}।`);
  if (state.flags.length) await say('आंगनवाड़ी दीदी के लिए ज़रूरी बातें फॉर्म में लिख दी हैं।');
  await say('अब हरे बटन को दबाइए। फॉर्म व्हाट्सऐप पर खुल जाएगा। उसे आंगनवाड़ी दीदी को भेज दीजिए।');
  setMode('done');
}

// ---------- Flows ----------

async function runForm() {
  const go = await askYesNo(form.welcome);
  if (go !== 'yes') { await say(form.welcomeDecline); return endSession(); }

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
  key: 'statusMobile', type: 'digits', label: 'मोबाइल नंबर', labelEn: 'Registered mobile',
  prompt: 'फॉर्म में दिया हुआ मोबाइल नंबर, एक एक अंक करके बोलिए।',
  simple: 'अपना दस अंक का मोबाइल नंबर धीरे धीरे बोलिए।',
  validate: (d) => (/^[6-9]\d{9}$/.test(d) ? null : `मुझे ${d.length} अंक सुनाई दिए। मोबाइल नंबर में दस अंक होते हैं। फिर से बोलिए।`),
};

function demoStatus(mobile) {
  const last = Number(mobile.slice(-1));
  if (last <= 3) return 'आपका फॉर्म मिल गया है, और जांच चल रही है। मंज़ूरी मिलते ही पहली किस्त, तीन हज़ार रुपये, आपके खाते में आएगी।';
  if (last <= 6) return 'आपकी पहली किस्त, तीन हज़ार रुपये, आपके खाते में भेज दी गई है। दूसरी किस्त, दो हज़ार रुपये, बच्चे के जन्म का पंजीकरण और पहला टीका लगने के बाद आएगी।';
  return 'आपका पैसा रुका हुआ है, क्योंकि आपका बैंक खाता आधार से नहीं जुड़ा है। बैंक जाकर आधार जुड़वा लीजिए। उसके बाद पैसा आ जाएगा।';
}

async function runStatus() {
  log('note', 'Status check is simulated in this prototype (no government connection).');
  await say('ठीक है। मैं आपके फॉर्म की जानकारी देती हूँ।');
  let mobile = null;
  for (let i = 0; i < 3 && !mobile; i++) {
    await say(i === 0 ? STATUS_STEP.prompt : STATUS_STEP.simple);
    const r = await hear();
    if (r.status !== 'ok') continue;
    const d = parseDigits(r.alternatives[0].transcript);
    const err = STATUS_STEP.validate(d);
    if (err) { await say(err); continue; }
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

async function start() {
  if (state.running) return;
  state.running = true;
  state.finished = false;
  state.token = { cancelled: false };
  try {
    await say(LINES.hello);
    let intent = null;
    for (let i = 0; i < 2 && !intent; i++) {
      await say(i === 0 ? LINES.intent : LINES.intentSimple);
      const r = await hear();
      if (r.status === 'ok') intent = detectIntent(r.alternatives[0].transcript);
    }
    if (intent === 'status') await runStatus();
    else await runForm(); // default to filling the form
  } catch (err) {
    if (err instanceof Cancelled) return; // "Start over" was pressed
    log('note', `Unexpected error: ${err.message}`);
    endSession();
  }
}

function endSession() {
  state.running = false;
  if (!state.finished) setMode('idle');
}

function resetAll() {
  state.token.cancelled = true; // stops the running conversation at its next step
  speech.cancel();
  if (state.typedResolver) state.typedResolver({ status: 'aborted' });
  if (state.tapResolver) state.tapResolver();
  Object.assign(state, { running: false, finished: false, pauseRequested: false, answers: {}, flags: [], stepIndex: -1, tapResolver: null });
  ui.log.innerHTML = '';
  ui.print.disabled = true;
  ui.share.disabled = true;
  renderFields();
  renderProgress();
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
  if (state.typedResolver) state.typedResolver({ status: 'ok', alternatives: [{ transcript: text, confidence: 1 }] });
  else if (!state.running) start();
});

ui.restart.addEventListener('click', resetAll);
ui.print.addEventListener('click', () => window.print());
ui.share.addEventListener('click', () => openWhatsApp(shareText(form, state.answers, state.flags)));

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
  setMode('idle');
})();
