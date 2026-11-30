// Districts of Uttar Pradesh (75) and Bihar (38), with common local names as aliases.
// Used to match what the user says against a fixed list, which is far more
// reliable than free text for speech recognition.

const UP = [
  ['आगरा', 'Agra'], ['अलीगढ़', 'Aligarh'], ['अंबेडकर नगर', 'Ambedkar Nagar'],
  ['अमेठी', 'Amethi'], ['अमरोहा', 'Amroha'], ['औरैया', 'Auraiya'],
  ['अयोध्या', 'Ayodhya', ['फैजाबाद', 'फ़ैज़ाबाद', 'faizabad']], ['आजमगढ़', 'Azamgarh'],
  ['बागपत', 'Baghpat'], ['बहराइच', 'Bahraich'], ['बलिया', 'Ballia'],
  ['बलरामपुर', 'Balrampur'], ['बांदा', 'Banda'], ['बाराबंकी', 'Barabanki'],
  ['बरेली', 'Bareilly'], ['बस्ती', 'Basti'], ['भदोही', 'Bhadohi'],
  ['बिजनौर', 'Bijnor'], ['बदायूं', 'Budaun'], ['बुलंदशहर', 'Bulandshahr'],
  ['चंदौली', 'Chandauli'], ['चित्रकूट', 'Chitrakoot'], ['देवरिया', 'Deoria'],
  ['एटा', 'Etah'], ['इटावा', 'Etawah'], ['फर्रुखाबाद', 'Farrukhabad'],
  ['फतेहपुर', 'Fatehpur'], ['फिरोजाबाद', 'Firozabad'],
  ['गौतम बुद्ध नगर', 'Gautam Buddha Nagar', ['नोएडा', 'noida']],
  ['गाजियाबाद', 'Ghaziabad'], ['गाजीपुर', 'Ghazipur'], ['गोंडा', 'Gonda'],
  ['गोरखपुर', 'Gorakhpur'], ['हमीरपुर', 'Hamirpur'], ['हापुड़', 'Hapur'],
  ['हरदोई', 'Hardoi'], ['हाथरस', 'Hathras'], ['जालौन', 'Jalaun', ['उरई', 'orai']],
  ['जौनपुर', 'Jaunpur'], ['झांसी', 'Jhansi'], ['कन्नौज', 'Kannauj'],
  ['कानपुर देहात', 'Kanpur Dehat'], ['कानपुर नगर', 'Kanpur Nagar', ['कानपुर', 'kanpur']],
  ['कासगंज', 'Kasganj'], ['कौशांबी', 'Kaushambi'], ['कुशीनगर', 'Kushinagar'],
  ['लखीमपुर खीरी', 'Lakhimpur Kheri', ['लखीमपुर', 'खीरी']], ['ललितपुर', 'Lalitpur'],
  ['लखनऊ', 'Lucknow'], ['महराजगंज', 'Maharajganj'], ['महोबा', 'Mahoba'],
  ['मैनपुरी', 'Mainpuri'], ['मथुरा', 'Mathura'], ['मऊ', 'Mau'], ['मेरठ', 'Meerut'],
  ['मिर्जापुर', 'Mirzapur'], ['मुरादाबाद', 'Moradabad'], ['मुजफ्फरनगर', 'Muzaffarnagar'],
  ['पीलीभीत', 'Pilibhit'], ['प्रतापगढ़', 'Pratapgarh'],
  ['प्रयागराज', 'Prayagraj', ['इलाहाबाद', 'allahabad']], ['रायबरेली', 'Raebareli'],
  ['रामपुर', 'Rampur'], ['सहारनपुर', 'Saharanpur'], ['संभल', 'Sambhal'],
  ['संत कबीर नगर', 'Sant Kabir Nagar'], ['शाहजहांपुर', 'Shahjahanpur'], ['शामली', 'Shamli'],
  ['श्रावस्ती', 'Shravasti'], ['सिद्धार्थनगर', 'Siddharthnagar'], ['सीतापुर', 'Sitapur'],
  ['सोनभद्र', 'Sonbhadra'], ['सुल्तानपुर', 'Sultanpur'], ['उन्नाव', 'Unnao'],
  ['वाराणसी', 'Varanasi', ['बनारस', 'banaras', 'काशी']],
];

const BIHAR = [
  ['अररिया', 'Araria'], ['अरवल', 'Arwal'], ['औरंगाबाद', 'Aurangabad'], ['बांका', 'Banka'],
  ['बेगूसराय', 'Begusarai'], ['भागलपुर', 'Bhagalpur'], ['भोजपुर', 'Bhojpur', ['आरा', 'arrah']],
  ['बक्सर', 'Buxar'], ['दरभंगा', 'Darbhanga'],
  ['पूर्वी चंपारण', 'East Champaran', ['मोतिहारी', 'motihari']], ['गया', 'Gaya'],
  ['गोपालगंज', 'Gopalganj'], ['जमुई', 'Jamui'], ['जहानाबाद', 'Jehanabad'],
  ['कैमूर', 'Kaimur', ['भभुआ']], ['कटिहार', 'Katihar'], ['खगड़िया', 'Khagaria'],
  ['किशनगंज', 'Kishanganj'], ['लखीसराय', 'Lakhisarai'], ['मधेपुरा', 'Madhepura'],
  ['मधुबनी', 'Madhubani'], ['मुंगेर', 'Munger'], ['मुजफ्फरपुर', 'Muzaffarpur'],
  ['नालंदा', 'Nalanda', ['बिहार शरीफ']], ['नवादा', 'Nawada'], ['पटना', 'Patna'],
  ['पूर्णिया', 'Purnia'], ['रोहतास', 'Rohtas', ['सासाराम', 'sasaram']], ['सहरसा', 'Saharsa'],
  ['समस्तीपुर', 'Samastipur'], ['सारण', 'Saran', ['छपरा', 'chhapra']], ['शेखपुरा', 'Sheikhpura'],
  ['शिवहर', 'Sheohar'], ['सीतामढ़ी', 'Sitamarhi'], ['सीवान', 'Siwan'], ['सुपौल', 'Supaul'],
  ['वैशाली', 'Vaishali', ['हाजीपुर', 'hajipur']],
  ['पश्चिमी चंपारण', 'West Champaran', ['बेतिया', 'bettiah']],
];

function build(list, state) {
  return list.map(([hi, en, aliases = []]) => ({
    id: `${state}:${en}`,
    hi,
    en,
    state,
    names: [hi, en.toLowerCase(), ...aliases],
  }));
}

export const DISTRICTS = [...build(UP, 'Uttar Pradesh'), ...build(BIHAR, 'Bihar')];
