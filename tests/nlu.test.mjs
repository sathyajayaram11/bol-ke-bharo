// Run with: node tests/nlu.test.mjs
import assert from 'node:assert/strict';
import {
  parseYesNo, parseNumber, parseDigits, parseMonth, rankChoices, parsePick,
  cleanText, detectCommand, detectIntent, detectFaq, detectSkip, isUnclear, speakDigits, mask, normalize,
} from '../public/js/nlu.js';
import { DISTRICTS } from '../public/js/data/districts.js';
import { BANKS } from '../public/js/data/banks.js';

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; } catch (e) { console.error('FAIL:', name, '\n ', e.message); process.exitCode = 1; }
};

// Yes / no, including dialects and Hinglish
test('yes hindi', () => assert.equal(parseYesNo('हाँ'), 'yes'));
test('yes variant spelling', () => assert.equal(parseYesNo('हां जी'), 'yes'));
test('yes bhojpuri', () => assert.equal(parseYesNo('हव'), 'yes'));
test('yes hinglish', () => assert.equal(parseYesNo('haan sahi hai'), 'yes'));
test('no hindi', () => assert.equal(parseYesNo('नहीं'), 'no'));
test('no bhojpuri', () => assert.equal(parseYesNo('नाहीं'), 'no'));
test('ji nahi is no', () => assert.equal(parseYesNo('जी नहीं'), 'no'));
test('no first wins', () => assert.equal(parseYesNo('नहीं, गलत है'), 'no'));
test('galat is no', () => assert.equal(parseYesNo('गलत'), 'no'));
test('dont know', () => assert.equal(parseYesNo('पता नहीं'), 'unknown'));
test('unrelated is null', () => assert.equal(parseYesNo('गोरखपुर'), null));

// Numbers
test('age hindi word', () => assert.equal(parseNumber('बाईस'), 22));
test('age digits', () => assert.equal(parseNumber('मेरी उम्र 24 साल है'), 24));
test('age english words', () => assert.equal(parseNumber('twenty two'), 22));
test('age english in devanagari', () => assert.equal(parseNumber('ट्वेंटी फाइव'), 25));
test('age devanagari digits', () => assert.equal(parseNumber('२३'), 23));

// Digit strings: mixed language, pairs, double
test('mobile mixed', () => assert.equal(parseDigits('नौ आठ सात six five four तीन two one zero'), '9876543210'));
test('mobile double', () => assert.equal(parseDigits('डबल नौ आठ सात 6 5 4 3 2 1'), '9987654321'));
test('mobile grouped digits', () => assert.equal(parseDigits('98765 43210'), '9876543210'));
test('mobile pairs', () => assert.equal(parseDigits('अट्ठानवे सत्तर पैंसठ तैंतालीस इक्कीस'), '9870654321'));
test('speak digits', () => assert.equal(speakDigits('98765'), 'नौ आठ सात छह पाँच'));
test('mask aadhaar', () => assert.equal(mask('123456789012'), 'XXXX XXXX 9012'));

// Months
const now = new Date(2026, 10, 30); // 30 Nov 2026
test('gregorian month', () => assert.deepEqual(parseMonth('सितंबर में', now), { month: 8, year: 2026 }));
test('hindu month bhado', () => assert.deepEqual(parseMonth('भादो में आया था', now), { month: 8, year: 2026 }));
test('relative months', () => assert.deepEqual(parseMonth('तीन महीने पहले', now), { month: 7, year: 2026 }));
test('relative bhojpuri', () => assert.deepEqual(parseMonth('दो महीना पहिले', now), { month: 8, year: 2026 }));
test('last month', () => assert.deepEqual(parseMonth('पिछले महीने', now), { month: 9, year: 2026 }));
test('future month wraps to last year', () => assert.deepEqual(parseMonth('दिसंबर', now), { month: 11, year: 2025 }));

// Districts and banks
const top = (t, list) => rankChoices(t, list)[0];
test('district exact', () => assert.equal(top('गोरखपुर', DISTRICTS).item.en, 'Gorakhpur'));
test('district in sentence', () => assert.equal(top('जिला गोरखपुर है', DISTRICTS).item.en, 'Gorakhpur'));
test('district alias', () => assert.equal(top('मोतिहारी', DISTRICTS).item.en, 'East Champaran'));
test('district old name', () => assert.equal(top('इलाहाबाद', DISTRICTS).item.en, 'Prayagraj'));
test('district misheard', () => assert.equal(top('गोरखपूर', DISTRICTS).item.en, 'Gorakhpur'));
test('district english', () => assert.equal(top('patna', DISTRICTS).item.en, 'Patna'));
test('bank short', () => assert.equal(top('एसबीआई', BANKS).item.id, 'sbi'));
test('bank post office', () => assert.equal(top('डाकघर में खाता है', BANKS).item.id, 'ippb'));
test('district counts', () => {
  assert.equal(DISTRICTS.filter((d) => d.state === 'Uttar Pradesh').length, 75);
  assert.equal(DISTRICTS.filter((d) => d.state === 'Bihar').length, 38);
});

// Picking between two guesses
test('pick first', () => assert.equal(parsePick('पहला'), 0));
test('pick second', () => assert.equal(parsePick('दूसरा वाला'), 1));
test('pick by name', () => assert.equal(parsePick('सुमिता', ['सुनीता', 'सुमिता']), 1));

// Names
test('clean name filler', () => assert.equal(cleanText('मेरा नाम सुनीता देवी है'), 'सुनीता देवी'));
test('clean bhojpuri name', () => assert.equal(cleanText(normalize('हमार नाम रीना')), 'रीना'));
test('clean english name', () => assert.equal(cleanText('my name is sunita devi'), 'Sunita Devi'));

// Commands, intent, FAQ
test('repeat command', () => assert.equal(detectCommand('फिर से बोलो'), 'repeat'));
test('back command', () => assert.equal(detectCommand('पीछे'), 'back'));
test('no command in long answer', () => assert.equal(detectCommand('मेरा नाम सुनीता देवी है और मैं गोरखपुर से हूं'), null));
test('intent status', () => assert.equal(detectIntent('मेरा पैसा कब आएगा'), 'status'));
test('intent form', () => assert.equal(detectIntent('नया फॉर्म भरना है'), 'form'));
test('faq money', () => assert.ok(detectFaq('पैसा कब आएगा')));
test('faq needs a question', () => assert.equal(detectFaq('पैसा'), null));

// Skip phrases from real testing
test('skip: will fill myself', () => assert.equal(detectSkip('मैं अपना आधार खुद भर लूंगा'), true));
test('skip: later', () => assert.equal(detectSkip('बाद में बताऊंगी'), true));
test('skip: not a name', () => assert.equal(detectSkip('सुनीता देवी'), false));
test('skip: dont know is not skip', () => assert.equal(detectSkip('पता नहीं'), false));

// Unclear speech
test('unclear empty', () => assert.equal(isUnclear([]), true));
test('unclear low confidence', () => assert.equal(isUnclear([{ transcript: 'सुनीता', confidence: 0.3 }]), true));
test('clear zero confidence means unknown', () => assert.equal(isUnclear([{ transcript: 'सुनीता', confidence: 0 }]), false));
test('clear normal', () => assert.equal(isUnclear([{ transcript: 'हाँ', confidence: 0.9 }]), false));

console.log(`${passed} tests passed`);
