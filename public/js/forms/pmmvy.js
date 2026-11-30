// PMMVY (Pradhan Mantri Matru Vandana Yojana) maternity benefit, as a form config.
// The engine in app.js reads this file and runs the voice flow. Adding a new scheme
// (pension, e-Shram, scholarship) means writing another config like this one.

import { DISTRICTS } from '../data/districts.js';
import { BANKS } from '../data/banks.js';
import { speakDigits, MONTH_NAMES_HI, monthsSince } from '../nlu.js';

export default {
  id: 'pmmvy',
  title: 'प्रधानमंत्री मातृ वंदना योजना (PMMVY)',
  titleEn: 'PMMVY Maternity Benefit, Form 1A',

  // Opening: what this is, what to keep ready, how to talk to it. Kept short on purpose.
  intro: 'नमस्ते। माँ बनने पर सरकार पाँच हज़ार रुपये की मदद देती है। मैं इसका फॉर्म बोलकर भरवाऊंगी, लिखना नहीं पड़ेगा। पहले ये कागज़ पास रख लीजिए: आधार कार्ड, बैंक पासबुक, और एमसीपी कार्ड। बीप के बाद बोलिए। समझ न आए, तो दोबारा बोलिए।',
  welcome: 'फॉर्म शुरू करें? पहले भरे फॉर्म के पैसे की जानकारी चाहिए, तो जानकारी बोलिए।',
  welcomeDecline: 'ठीक है। जब चाहें, बटन दबाकर वापस आइए। नमस्ते।',

  documents: ['आधार कार्ड', 'एमसीपी कार्ड, यानी माँ और बच्चे का कार्ड', 'बैंक पासबुक'],

  steps: [
    {
      key: 'firstChild', icon: '👶', type: 'yesno', label: 'पहला बच्चा?', labelEn: 'First child',
      prompt: 'क्या यह आपका पहला बच्चा है?',
      simple: 'क्या आप पहली बार माँ बन रही हैं? हाँ या नहीं बोलिए।',
      review: (v) => (v === 'yes' ? 'यह आपका पहला बच्चा है।' : 'यह आपका पहला बच्चा नहीं है।'),
      keywords: ['पहला', 'बच्चा', 'बच्चे'],
      onAnswer: (v, flags) => {
        if (v === 'no') {
          flags.push('दूसरा बच्चा: केवल बेटी होने पर लाभ, आंगनवाड़ी जांच करेगी');
          return { say: 'कोई बात नहीं। दूसरे बच्चे के लिए मदद तब मिलती है जब बेटी हो। हम फॉर्म भर लेते हैं, आंगनवाड़ी दीदी बाद में जांच कर लेंगी।' };
        }
        return null;
      },
    },
    {
      key: 'govtJob', icon: '🏢', type: 'yesno', label: 'सरकारी नौकरी?', labelEn: 'Central/State govt or PSU employee',
      prompt: 'क्या आप सरकारी नौकरी करती हैं?',
      simple: 'क्या आप किसी सरकारी दफ़्तर में काम करती हैं? हाँ या नहीं बोलिए।',
      review: (v) => (v === 'yes' ? 'आप सरकारी नौकरी करती हैं।' : 'आप सरकारी नौकरी नहीं करती हैं।'),
      keywords: ['सरकारी', 'नौकरी'],
      onAnswer: (v) => (v === 'yes'
        ? { end: 'सरकारी नौकरी वाली बहनों को इस योजना में पैसे नहीं मिलते, क्योंकि उन्हें दफ़्तर से छुट्टी का वेतन मिलता है। ज़्यादा जानकारी के लिए आंगनवाड़ी दीदी से मिलिए। नमस्ते।' }
        : null),
    },
    {
      key: 'name', icon: '🙋‍♀️', type: 'text', label: 'लाभार्थी का नाम', labelEn: 'Beneficiary name',
      prompt: 'आपका पूरा नाम क्या है?',
      simple: 'अपना नाम बोलिए। जैसे, सुनीता देवी।',
      confirm: (v) => `आपने कहा, ${v}। सही है?`,
      review: (v) => `आपका नाम, ${v}।`,
      keywords: ['नाम', 'मेरा नाम'],
    },
    {
      key: 'husbandName', icon: '👨', type: 'text', label: 'पति का नाम', labelEn: "Husband's name",
      prompt: 'आपके पति का नाम क्या है?',
      simple: 'पति का नाम बोलिए।',
      confirm: (v) => `पति का नाम, ${v}। सही है?`,
      review: (v) => `पति का नाम, ${v}।`,
      keywords: ['पति'],
    },
    {
      key: 'age', icon: '🎂', type: 'number', label: 'उम्र', labelEn: 'Age (years)',
      prompt: 'आपकी उम्र कितनी है?',
      simple: 'आप कितने साल की हैं? जैसे, बाईस।',
      validate: (n) => (n >= 15 && n <= 55 ? null : 'उम्र पंद्रह से पचपन साल के बीच होनी चाहिए। फिर से बोलिए।'),
      confirm: (v) => `${v} साल। सही है?`,
      review: (v) => `उम्र, ${v} साल।`,
      keywords: ['उम्र', 'साल'],
    },
    {
      key: 'mobile', icon: '📱', type: 'digits', length: 10, label: 'मोबाइल नंबर', labelEn: 'Mobile number',
      prompt: 'अपना मोबाइल नंबर, एक एक अंक करके बोलिए।',
      simple: 'फोन नंबर धीरे धीरे बोलिए। दस अंक।',
      validate: (d) => (d.length !== 10 ? `मुझे ${d.length} अंक सुनाई दिए। मोबाइल नंबर में दस अंक होते हैं। फिर से बोलिए।`
        : /^[6-9]/.test(d) ? null : 'मोबाइल नंबर छह, सात, आठ या नौ से शुरू होता है। फिर से बोलिए।'),
      confirm: (v) => `आपका नंबर है, ${speakDigits(v)}। सही है?`,
      review: (v) => `मोबाइल नंबर, ${speakDigits(v)}।`,
      keywords: ['मोबाइल', 'फोन', 'नंबर'],
    },
    {
      key: 'aadhaar', icon: '💳', type: 'digits', length: 12, sensitive: true, label: 'आधार नंबर', labelEn: 'Aadhaar number',
      before: 'आपकी जानकारी कहीं जमा नहीं होती। अब आधार नंबर। धीरे बोलिए, ताकि आसपास कोई न सुने।',
      prompt: 'अपना आधार नंबर, एक एक अंक करके बोलिए।',
      simple: 'आधार कार्ड पर लिखा बारह अंक का नंबर बोलिए। किसी से पढ़वा भी सकती हैं।',
      validate: (d) => (d.length !== 12 ? `मुझे ${d.length} अंक सुनाई दिए। आधार में बारह अंक होते हैं। फिर से बोलिए।`
        : /^[2-9]/.test(d) ? null : 'आधार नंबर शून्य या एक से शुरू नहीं होता। कार्ड देखकर फिर से बोलिए।'),
      confirm: (v) => `आपका आधार नंबर है, ${speakDigits(v, 4)}। सही है?`,
      review: (v) => `आधार नंबर, जो ${speakDigits(v.slice(-4), 4)} पर खत्म होता है।`,
      keywords: ['आधार'],
    },
    {
      key: 'village', icon: '🏠', type: 'text', label: 'गांव', labelEn: 'Village',
      prompt: 'आप किस गांव में रहती हैं?',
      simple: 'अपने गांव का नाम बोलिए।',
      confirm: (v) => `गांव, ${v}। सही है?`,
      review: (v) => `गांव, ${v}।`,
      keywords: ['गांव', 'गाँव'],
    },
    {
      key: 'district', icon: '📍', type: 'choice', allowFreeText: true, label: 'ज़िला', labelEn: 'District',
      options: DISTRICTS,
      prompt: 'आपका ज़िला कौन सा है?',
      simple: 'ज़िले का नाम बोलिए। जैसे, गोरखपुर या पटना।',
      confirm: (item) => (item.free ? `ज़िला, ${item.hi}। सही है?` : `${item.hi} ज़िला, ${item.state === 'Bihar' ? 'बिहार' : 'उत्तर प्रदेश'}। सही है?`),
      review: (item) => `ज़िला, ${item.hi}।`,
      display: (item) => (item.free ? `${item.hi} (not in UP/Bihar list)` : `${item.hi} (${item.en}), ${item.state}`),
      keywords: ['ज़िला', 'जिला', 'जिले'],
    },
    {
      key: 'lmp', icon: '📅', type: 'month', label: 'आख़िरी माहवारी (LMP)', labelEn: 'Last menstrual period (month)',
      prompt: 'आख़िरी बार महीना कब आया था? लगभग बता दीजिए।',
      simple: 'कितने महीने पहले आख़िरी बार महीना आया था? जैसे, तीन महीने पहले, या भादो में।',
      validate: (m) => (monthsSince(m) <= 10 ? null : 'यह बहुत पुराना लग रहा है। फिर से बताइए, आख़िरी बार महीना कब आया था?'),
      confirm: (m) => `${MONTH_NAMES_HI[m.month]} ${m.year}। सही है?`,
      review: (m) => `आख़िरी महीना, ${MONTH_NAMES_HI[m.month]} ${m.year}।`,
      display: (m) => `${MONTH_NAMES_HI[m.month]} ${m.year} (लगभग ${monthsSince(m)} महीने पहले)`,
      onAnswer: (m, flags) => {
        if (monthsSince(m) > 5) flags.push('गर्भ के पाँच महीने से ज़्यादा: पंजीकरण की समय सीमा जांचें');
        return null;
      },
      keywords: ['महीना', 'महीने', 'माहवारी', 'तारीख'],
    },
    {
      key: 'bank', icon: '🏦', type: 'choice', allowFreeText: true, label: 'बैंक', labelEn: 'Bank',
      options: BANKS,
      before: 'अब बैंक की जानकारी। पैसे इसी खाते में आएंगे।',
      prompt: 'आपका बैंक खाता किस बैंक में है?',
      simple: 'बैंक का नाम बोलिए। जैसे, स्टेट बैंक, या डाकघर।',
      confirm: (item) => `${item.hi}। सही है?`,
      review: (item) => `बैंक, ${item.hi}।`,
      display: (item) => (item.free ? `${item.hi} (not in list)` : `${item.hi} (${item.en})`),
      keywords: ['बैंक'],
    },
    {
      key: 'account', icon: '📒', type: 'digits', length: 18, sensitive: true, label: 'खाता नंबर', labelEn: 'Bank account number',
      prompt: 'अपना बैंक खाता नंबर बोलिए। यह पासबुक के पहले पन्ने पर होता है।',
      simple: 'पासबुक पर लिखा खाता नंबर धीरे धीरे बोलिए। किसी से पढ़वा भी सकती हैं।',
      validate: (d) => (d.length >= 9 && d.length <= 18 ? null : `मुझे ${d.length} अंक सुनाई दिए। खाता नंबर में नौ से अठारह अंक होते हैं। फिर से बोलिए।`),
      confirm: (v) => `खाता नंबर है, ${speakDigits(v, 4)}। सही है?`,
      review: (v) => `खाता नंबर, जो ${speakDigits(v.slice(-4), 4)} पर खत्म होता है।`,
      keywords: ['खाता', 'अकाउंट'],
    },
    {
      key: 'seeded', icon: '🔗', type: 'yesno', allowUnknown: true, label: 'खाता आधार से जुड़ा?', labelEn: 'Account Aadhaar-seeded',
      prompt: 'क्या आपका बैंक खाता आधार से जुड़ा है?',
      simple: 'क्या बैंक में आधार कार्ड जमा किया था? हाँ, नहीं, या पता नहीं, बोलिए।',
      review: (v) => ({ yes: 'खाता आधार से जुड़ा है।', no: 'खाता आधार से नहीं जुड़ा।', unknown: 'खाता आधार से जुड़ा है या नहीं, पता नहीं।' }[v]),
      onAnswer: (v, flags) => {
        if (v !== 'yes') {
          flags.push('बैंक खाता आधार से जोड़ना ज़रूरी: वरना पैसा अटक सकता है');
          return { say: 'ध्यान दीजिए। पैसा पाने के लिए खाता आधार से जुड़ा होना चाहिए। बैंक जाकर आधार जुड़वा लीजिए। मैं आंगनवाड़ी दीदी के लिए यह बात लिख रही हूँ।' };
        }
        return null;
      },
      keywords: ['जुड़ा', 'आधार से'],
    },
  ],
};
