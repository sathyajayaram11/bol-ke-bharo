// speech.js: the voice layer. Everything else in the app talks to a "provider"
// with two methods, speak() and listen(), so the speech engine can be swapped
// (browser today; Bhashini, AI4Bharat or another engine later) without touching the flow.

const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

/** Android Chrome sometimes re-sends a growing version of the last piece ("98", then "98 76").
 *  Keep only the longer one. Identical pieces are kept: "1234 5678 1234 5678" is a real number. */
function dedupePieces(list) {
  const squash = (s) => s.replace(/\s/g, '');
  const out = [];
  for (const s of list) {
    const last = out[out.length - 1];
    if (last && squash(s).length > squash(last).length && squash(s).startsWith(squash(last))) out[out.length - 1] = s;
    else out.push(s);
  }
  return out;
}

export class BrowserSpeech {
  constructor({ lang = 'hi-IN', rate = 0.9 } = {}) {
    this.lang = lang;
    this.rate = rate;
    this.voice = null;
    this.rec = null;
    this.name = 'Browser speech (free, built into Chrome)';
  }

  support() {
    return {
      stt: !!SR,
      tts: typeof window !== 'undefined' && 'speechSynthesis' in window,
      hindiVoice: !!this.voice,
    };
  }

  /** Load voices (Chrome loads them late) and pick a Hindi one. */
  async init() {
    if (!('speechSynthesis' in window)) return;
    const pick = () => {
      const voices = speechSynthesis.getVoices();
      const hindi = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('hi'));
      // Prefer Google's Hindi voice, then any female-sounding name, then any Hindi voice.
      this.voice = hindi.find((v) => /google/i.test(v.name))
        || hindi.find((v) => /(female|lekha|swara|kalpana|heera)/i.test(v.name))
        || hindi[0] || null;
      return voices.length > 0;
    };
    if (pick()) return;
    await new Promise((resolve) => {
      const done = () => { pick(); resolve(); };
      speechSynthesis.addEventListener('voiceschanged', done, { once: true });
      setTimeout(done, 1500);
    });
  }

  /** Speak Hindi text. Resolves when finished (with a safety timeout for a known Chrome bug). */
  speak(text) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = this.lang;
      u.rate = this.rate;
      if (this.voice) u.voice = this.voice;
      let finished = false;
      const finish = () => { if (!finished) { finished = true; clearTimeout(guard); resolve(); } };
      const guard = setTimeout(finish, 2500 + text.length * 110);
      u.onend = finish;
      u.onerror = finish;
      speechSynthesis.speak(u);
    });
  }

  /**
   * Listen once. Resolves with:
   *   { status: 'ok', alternatives: [{ transcript, confidence }] }
   *   { status: 'silence' } | { status: 'error', error } | { status: 'aborted' }
   */
  /**
   * Long mode (for numbers said digit by digit): keeps listening through short pauses
   * and joins the pieces, until she is quiet for `endSilenceMs` or `isComplete(text)`
   * says enough digits have arrived. Fixes the browser cutting her off mid-number.
   */
  listen({ timeoutMs = 8000, onInterim = () => {}, long = false, endSilenceMs = 2500, isComplete = () => false, maxMs = 30000 } = {}) {
    return new Promise((resolve) => {
      if (!SR) return resolve({ status: 'error', error: 'not-supported' });
      const rec = new SR();
      this.rec = rec;
      rec.lang = this.lang;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.continuous = long;

      let settled = false;
      let heardSomething = false;
      let earlier = []; // finished pieces from previous recognition sessions (long mode)
      let pieces = [];  // all finished pieces so far
      let quietTimer = null;
      const joined = () => pieces.join(' ').replace(/\s+/g, ' ').trim();

      const settle = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(maxTimer);
        clearTimeout(quietTimer);
        this.rec = null;
        try { rec.abort(); } catch { /* already stopped */ }
        resolve(value);
      };
      const finishLong = () => settle(joined()
        ? { status: 'ok', alternatives: [{ transcript: joined(), confidence: 0 }] }
        : { status: 'silence' });

      // Nothing said at all within the time limit: silence.
      const timer = setTimeout(() => { if (!heardSomething) settle({ status: 'silence' }); }, timeoutMs);
      const maxTimer = setTimeout(() => (long ? finishLong() : settle({ status: 'silence' })), maxMs);

      rec.onresult = (e) => {
        heardSomething = true;
        if (!long) {
          const result = e.results[e.results.length - 1];
          if (!result.isFinal) { onInterim(result[0].transcript); return; }
          const alternatives = Array.from(result).map((a) => ({ transcript: a.transcript.trim(), confidence: a.confidence }));
          settle({ status: 'ok', alternatives });
          return;
        }
        let finals = [];
        let interim = '';
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finals.push(r[0].transcript.trim());
          else interim += ` ${r[0].transcript}`;
        }
        pieces = [...earlier, ...dedupePieces(finals)];
        onInterim(`${joined()} ${interim}`.trim());
        if (isComplete(joined())) { finishLong(); return; }
        clearTimeout(quietTimer);
        quietTimer = setTimeout(finishLong, endSilenceMs);
      };
      rec.onerror = (e) => {
        if (e.error === 'no-speech') (long && heardSomething ? finishLong() : settle({ status: 'silence' }));
        else if (e.error === 'aborted') settle({ status: 'aborted' });
        else settle({ status: 'error', error: e.error });
      };
      rec.onend = () => {
        if (settled) return;
        if (long && heardSomething) {
          // The browser stopped on its own mid-number: keep what we have and listen again.
          earlier = pieces.slice();
          try { rec.start(); return; } catch { finishLong(); return; }
        }
        settle({ status: 'silence' });
      };
      try { rec.start(); } catch (err) { settle({ status: 'error', error: String(err) }); }
    });
  }

  /** Stop speaking and listening immediately. */
  cancel() {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (this.rec) { try { this.rec.abort(); } catch { /* ignore */ } }
  }
}

/**
 * Placeholder for a production engine trained on Indian accents (for example the
 * government's Bhashini platform). It needs an API key, so the app never depends on it:
 * without a key it reports "key not set" and the browser engine is used instead.
 */
export class BhashiniSpeech {
  constructor({ apiKey } = {}) {
    this.apiKey = apiKey;
    this.name = 'Bhashini (needs key)';
  }
  support() { return { stt: !!this.apiKey, tts: !!this.apiKey, hindiVoice: !!this.apiKey }; }
  async init() { if (!this.apiKey) throw new Error('Bhashini key not set'); }
  speak() { return Promise.reject(new Error('Bhashini key not set')); }
  listen() { return Promise.resolve({ status: 'error', error: 'Bhashini key not set' }); }
  cancel() {}
}

/** Pick a provider by name, falling back to the free browser engine. */
export function createSpeechProvider(name = 'browser', options = {}) {
  if (name === 'bhashini' && options.apiKey) return new BhashiniSpeech(options);
  return new BrowserSpeech(options);
}
