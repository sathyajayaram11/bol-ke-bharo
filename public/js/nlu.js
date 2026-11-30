// nlu.js: understands short spoken answers in Hindi, Hinglish, Bhojpuri and Awadhi.
// No AI model and no API key. Every answer type is "constrained" (yes/no, a number,
// a list item, a month), which keeps recognition errors recoverable.

// ---------- Normalising ----------

const DEV_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

// Dialect and spelling variants mapped to one standard form, word by word.
const DIALECT = {
  // Bhojpuri / Awadhi
  'हमार': 'मेरा', 'हमरा': 'मेरा', 'हमर': 'मेरा', 'हमनी': 'हम', 'नाहीं': 'नहीं', 'नाही': 'नहीं',
  'नहि': 'नहीं', 'नही': 'नहीं', 'नइखे': 'नहीं', 'ना': 'नहीं', 'हँ': 'हाँ', 'हां': 'हाँ', 'हा': 'हाँ',
  'हव': 'हाँ', 'हउ': 'हाँ', 'बाटे': 'है', 'बा': 'है', 'रहल': 'था', 'गइल': 'गया',
  'पाँच': 'पांच', 'छः': 'छह', 'छे': 'छह', 'छै': 'छह', 'ज़ीरो': 'जीरो', 'सुन्य': 'शून्य', 'सुन्ना': 'शून्य',
  'महीना': 'महीने', 'महिना': 'महीने', 'महिने': 'महीने', 'माह': 'महीने',
  // Romanised (Hinglish keyboards / English recognisers)
  'hamar': 'mera', 'naahi': 'nahi', 'nahin': 'nahi', 'nai': 'nahi', 'haan': 'haan', 'han': 'haan',
  'ha': 'haan', 'hn': 'haan',
};

export function normalize(text = '') {
  let t = String(text).toLowerCase();
  t = t.replace(/[०-९]/g, (d) => DEV_DIGITS[d]);
  t = t.replace(/[।|,.?!;:"'“”‘’()\-]/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return t.split(' ').map((w) => DIALECT[w] || w).join(' ');
}

const words = (t) => normalize(t).split(' ').filter(Boolean);

// ---------- Yes / No / Don't know ----------

const YES = new Set(['हाँ', 'जी', 'हांजी', 'सही', 'ठीक', 'बिल्कुल', 'बिलकुल', 'हम्म', 'हूं', 'चलो', 'चलिए',
  'करें', 'करो', 'yes', 'yeah', 'haan', 'ji', 'sahi', 'theek', 'thik', 'ok', 'okay', 'ओके', 'right',
  'correct', 'chalo', 'यस']);
const NO = new Set(['नहीं', 'गलत', 'ग़लत', 'मत', 'no', 'nahi', 'galat', 'wrong', 'नो']);
const UNKNOWN = [/पता नहीं/, /मालूम नहीं/, /नहीं पता/, /नहीं मालूम/, /pata nahi/, /maloom nahi/, /don ?t know/];

export function parseYesNo(text) {
  const t = normalize(text);
  if (UNKNOWN.some((re) => re.test(t))) return 'unknown';
  const ws = t.split(' ');
  const noAt = ws.findIndex((w) => NO.has(w));
  // "जी" is only politeness when a no-word is present: "जी नहीं" means no.
  const yesAt = ws.findIndex((w) => YES.has(w) && !(noAt !== -1 && (w === 'जी' || w === 'ji')));
  if (yesAt === -1 && noAt === -1) return null;
  if (noAt === -1) return 'yes';
  if (yesAt === -1) return 'no';
  return yesAt < noAt ? 'yes' : 'no'; // first word wins: "नहीं, सही है" means no
}

// ---------- Numbers ----------

const HINDI_NUMBERS = ('शून्य जीरो एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस ' +
  'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस ' +
  'सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास ' +
  'इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ ' +
  'अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी ' +
  'बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे ' +
  'छियानवे सत्तानवे अट्ठानवे निन्यानवे').split(' ');

const NUM = {};
HINDI_NUMBERS.forEach((w, i) => { NUM[w] = i === 0 ? 0 : i - 1; });
NUM['जीरो'] = 0;
Object.assign(NUM, {
  'पन्द्रह': 15, 'अठाईस': 28, 'नो': 9,
  // English said in Hindi script
  'वन': 1, 'टू': 2, 'थ्री': 3, 'फोर': 4, 'फाइव': 5, 'सिक्स': 6, 'सेवन': 7, 'एट': 8, 'नाइन': 9, 'टेन': 10,
  // Romanised
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, sat: 7,
  aath: 8, nau: 9, das: 10, bees: 20, bais: 22, tees: 30, chalis: 40, pachas: 50,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
});
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, 'ट्वेंटी': 20, 'थर्टी': 30, 'फोर्टी': 40, 'फिफ्टी': 50 };

/** A single quantity such as an age: "बाईस", "22", "twenty two", "ट्वेंटी टू". */
export function parseNumber(text) {
  const t = normalize(text);
  const digits = t.match(/\d+/);
  if (digits) return parseInt(digits[0], 10);
  const ws = t.split(' ');
  for (let i = 0; i < ws.length; i++) {
    if (TENS[ws[i]] !== undefined) {
      const next = NUM[ws[i + 1]];
      return TENS[ws[i]] + (next !== undefined && next < 10 ? next : 0);
    }
    if (NUM[ws[i]] !== undefined) return NUM[ws[i]];
  }
  return null;
}

/** A digit string such as a phone number, said digit by digit or in pairs, in any language mix.
 *  Handles "डबल नौ" / "double nine" and "ट्रिपल" / "triple". */
export function parseDigits(text) {
  const ws = words(text);
  let out = '';
  let repeat = 1;
  for (const w of ws) {
    if (['डबल', 'double'].includes(w)) { repeat = 2; continue; }
    if (['ट्रिपल', 'triple'].includes(w)) { repeat = 3; continue; }
    let chunk = null;
    if (/^\d+$/.test(w)) chunk = w;
    else if (NUM[w] !== undefined) chunk = String(NUM[w]);
    if (chunk !== null) {
      out += repeat > 1 && chunk.length === 1 ? chunk.repeat(repeat) : chunk;
      repeat = 1;
    }
  }
  return out;
}

const DIGIT_WORDS = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'];

/** Turn "9876543210" into Hindi words in groups, for the app to read back clearly. */
export function speakDigits(str, group = 5) {
  const parts = [];
  for (let i = 0; i < str.length; i += group) {
    parts.push(str.slice(i, i + group).split('').map((d) => DIGIT_WORDS[+d]).join(' '));
  }
  return parts.join(', ');
}

export const mask = (str, keep = 4) =>
  str ? 'X'.repeat(Math.max(0, str.length - keep)).replace(/(.{4})/g, '$1 ').trim() + ' ' + str.slice(-keep) : '';

// ---------- Free text (names, village) ----------

const FILLERS = [/^(मेरा|मेरे|मेरी|हमारा|my)\s+/, /^(पति का |पति )?(नाम|naam|name)\s+(है|is)?\s*/, /^(नाम|naam)\s+/,
  /^(जी|ji)\s+/, /\s+(है|हैं|hai|ji|जी)$/, /^(गांव|गाँव|गाव|gaon)\s+(का नाम\s+)?/, /^(is|hai)\s+/];

export function cleanText(text) {
  let t = String(text || '').replace(/[।.,?!]/g, ' ').replace(/\s+/g, ' ').trim();
  for (let pass = 0; pass < 3; pass++) for (const re of FILLERS) t = t.replace(re, '').trim();
  // Title-case words written in Latin script; leave Devanagari as it is.
  return t.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

// ---------- Matching against a list (districts, banks) ----------

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function similarity(a, b) {
  const x = normalize(a).replace(/\s/g, ''), y = normalize(b).replace(/\s/g, '');
  if (!x || !y) return 0;
  return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

/** Rank list items by how well any of their names match the spoken text. */
export function rankChoices(text, items) {
  const t = normalize(text);
  const scored = items.map((item) => {
    let best = 0;
    for (const name of item.names) {
      const n = normalize(name);
      if (n.length >= 2 && (` ${t} `).includes(` ${n} `)) best = Math.max(best, 0.98);
      best = Math.max(best, similarity(t, n));
      // Also try each word of a multi-word answer ("जिला गोरखपुर है")
      for (const w of t.split(' ')) if (w.length >= 2) best = Math.max(best, similarity(w, n) - 0.02);
    }
    return { item, score: best };
  });
  return scored.sort((a, b) => b.score - a.score);
}

/** Pick "the first" or "the second" of two offered options. */
export function parsePick(text, options = []) {
  const t = normalize(text);
  if (/(पहला|पहली|पहले|first|pehla|pahla|^एक$|^1$)/.test(t)) return 0;
  if (/(दूसरा|दूसरी|दूसरे|second|doosra|dusra|^दो$|^2$)/.test(t)) return 1;
  const ranked = options.map((o, i) => ({ i, s: similarity(t, o) })).sort((a, b) => b.s - a.s);
  return ranked.length && ranked[0].s > 0.7 ? ranked[0].i : null;
}

// ---------- Months (last period date) ----------

const GREGORIAN = [
  ['जनवरी', 'january'], ['फरवरी', 'february'], ['मार्च', 'march'], ['अप्रैल', 'april', 'अप्रेल'],
  ['मई', 'may'], ['जून', 'june'], ['जुलाई', 'july'], ['अगस्त', 'august'],
  ['सितंबर', 'september', 'सितम्बर'], ['अक्टूबर', 'october', 'अक्तूबर'],
  ['नवंबर', 'november', 'नवम्बर'], ['दिसंबर', 'december', 'दिसम्बर'],
];
// Hindu calendar months mapped to the Gregorian month they mostly fall in (0 = January).
const HINDU = [
  [['चैत्र', 'चैत', 'chait'], 3], [['वैशाख', 'बैसाख', 'baisakh'], 4], [['ज्येष्ठ', 'जेठ', 'jeth'], 5],
  [['आषाढ़', 'असाढ़', 'आषाढ', 'asadh'], 6], [['श्रावण', 'सावन', 'sawan', 'saawan'], 7],
  [['भाद्रपद', 'भादो', 'भादों', 'bhado', 'bhadon'], 8], [['आश्विन', 'क्वार', 'कुआर', 'आसिन', 'kwar'], 9],
  [['कार्तिक', 'कातिक', 'kartik'], 10], [['मार्गशीर्ष', 'अगहन', 'aghan'], 11],
  [['पौष', 'पूस', 'poos'], 0], [['माघ', 'magh'], 1], [['फाल्गुन', 'फागुन', 'phagun', 'fagun'], 2],
];
export const MONTH_NAMES_HI = GREGORIAN.map((g) => g[0]);

/** Returns { month, year } for the most recent matching month, or null. */
export function parseMonth(text, now = new Date()) {
  const t = normalize(text);
  const curM = now.getMonth(), curY = now.getFullYear();
  const back = (n) => {
    const d = new Date(curY, curM - n, 1);
    return { month: d.getMonth(), year: d.getFullYear() };
  };
  const latest = (m) => (m <= curM ? { month: m, year: curY } : { month: m, year: curY - 1 });

  if (/(पिछले|पिछला|last)\s*(महीने|month)/.test(t)) return back(1);
  if (/(इस|इसी|this)\s*(महीने|month)/.test(t)) return back(0);
  const rel = t.match(/(\S+)\s*(महीने|month|months|mahine)\s*(पहले|पहिले|ago|pehle|pahle)/);
  if (rel) {
    const n = parseNumber(rel[1]);
    if (n !== null && n >= 0 && n < 12) return back(n);
  }
  for (let i = 0; i < GREGORIAN.length; i++) {
    if (GREGORIAN[i].some((name) => t.split(' ').includes(name))) return latest(i);
  }
  for (const [names, m] of HINDU) {
    if (names.some((name) => t.split(' ').includes(name))) return latest(m);
  }
  return null;
}

export const monthsSince = ({ month, year }, now = new Date()) =>
  (now.getFullYear() - year) * 12 + (now.getMonth() - month);

// ---------- Commands, intents and quick questions ----------

/** Short commands she can say at any point. Only checked on short utterances. */
export function detectCommand(text) {
  const ws = words(text);
  if (ws.length > 4) return null;
  const t = ws.join(' ');
  if (/(दोबारा|फिर से|फिर से बोलो|repeat|dobara|phir se|समझ नहीं आया|क्या बोला)/.test(t)) return 'repeat';
  if (/(पीछे|वापस जाओ|back|peeche|pichhe)/.test(t)) return 'back';
  if (/(रुको|रुकिए|रुक जाओ|बंद करो|stop|ruko|band karo)/.test(t)) return 'pause';
  return null;
}

/** "I'll fill it myself", "later", "skip it", "I don't remember": move on without asking again. */
export function detectSkip(text) {
  const t = normalize(text);
  return /(खुद भर|ख़ुद भर|खुद से भर|बाद में|छोड़ दो|छोड़ो|छोड़िए|आगे बढ़ो|आगे चलो|याद नहीं|नहीं याद|नहीं बताना|नहीं बताऊंगी|नहीं बताऊंगा|skip|later|baad me|chhodo|khud bhar|yaad nahi)/.test(t);
}

/** At the start: does she want to fill a new form or check an old one? */
export function detectIntent(text) {
  const t = normalize(text);
  if (/(स्टेटस|status|पैसा|पैसे|paisa|किस्त|जानकारी|पता करना|कब आएगा|कब आयेगा|पुराना|भरा था|check|चेक)/.test(t)) return 'status';
  if (/(नया|फॉर्म|फार्म|form|भरना|भरनी|bharna|naya|रजिस्ट्रेशन|registration|आवेदन)/.test(t)) return 'form';
  const yn = parseYesNo(t);
  return yn === 'yes' ? 'form' : null;
}

const QUESTION_WORDS = /(कब|क्या|कितना|कितने|कैसे|kab|kya|kitna|kaise|kaun)/;
const FAQ = [
  { match: /(पैसा|पैसे|रुपये|रुपया|किस्त|paisa|paise)/,
    answer: 'पहले बच्चे के लिए पाँच हज़ार रुपये, दो किस्तों में, सीधे आपके बैंक खाते में आते हैं।' },
  { match: /(कागज|काग़ज़|दस्तावेज|डॉक्यूमेंट|document|kagaz)/,
    answer: 'आपको आधार कार्ड, एमसीपी कार्ड, और बैंक पासबुक चाहिए।' },
  { match: /(योजना|यह क्या|ये क्या|yojana)/,
    answer: 'यह सरकार की योजना है, जो गर्भवती माँ को अच्छे खान पान के लिए पैसे देती है।' },
];

/** If she asks an off-topic question mid-form, return a one-line answer. */
export function detectFaq(text) {
  const t = normalize(text);
  if (!QUESTION_WORDS.test(t)) return null;
  const hit = FAQ.find((f) => f.match.test(t));
  return hit ? hit.answer : null;
}

/** Treat recognition as unclear when it is empty, tiny, or low-confidence (if a score exists). */
export function isUnclear(alternatives = [], minConfidence = 0.6) {
  if (!alternatives.length) return true;
  const top = alternatives[0];
  const text = (top.transcript || '').trim();
  if (text.length < 2 && !/^\d$/.test(text)) return true;
  // Chrome often reports 0 when it has no score; only trust real scores.
  if (typeof top.confidence === 'number' && top.confidence > 0 && top.confidence < minConfidence) return true;
  return false;
}
