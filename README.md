# बोल के भरो | Bol Ke Bharo

**Fill a government form just by speaking.** A voice-only web app that helps a rural woman who cannot read register for the **PMMVY maternity benefit (Rs 5,000)** by talking in Hindi, Bhojpuri, Awadhi or Hinglish.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Round 2. Theme: *Public infrastructure and civic services*.

---

## Run it (one command)

```bash
git clone https://github.com/sathyajayaram11/bol-ke-bharo.git
cd bol-ke-bharo
docker compose up --build
```

Open **http://localhost:3000** in **Google Chrome** (desktop or Android), allow the microphone, and tap the big blue button.

- No secret keys, no `.env` file, no database. It starts as is.
- Hindi speech recognition works in **Chrome and Edge**. Firefox and Safari do not support it; the app shows a message and lets you type answers instead.
- Speech recognition in Chrome needs an internet connection.

**Without Docker** (any machine with Python 3): `cd public && python3 -m http.server 3000`, then open http://localhost:3000.

**Microphone permission:** on the first tap, the app says a popup is coming and triggers the browser's own "Allow microphone" popup. If the mic was blocked earlier, it shows a picture guide (lock icon, mic switch, green retry button) with spoken instructions. A website cannot open phone settings directly; a future native Android app could.

**Testing without a microphone:** the helper panel on the right has a text box. Type answers such as `हाँ`, `सुनीता देवी`, `बाईस`, `98765 43210`, `गोरखपुर`, `भादो में`, and the flow continues exactly as if spoken.

Run the language tests (Node 18+):

```bash
node tests/nlu.test.mjs
```

---

## The problem

- About 1 in 3 women in rural Uttar Pradesh and Bihar cannot read or write (PLFS 2023-24).
- The government allows PMMVY **self-registration** on a portal and app, but both need reading, so these women are locked out of it and depend on others.
- Errors in the form (wrong numbers, bank account not linked to Aadhaar) lead to rejected or stuck payments.

## Who it is for

Pregnant women aged 18 to 35 in rural UP and Bihar, using low-cost Android phones (often shared) in noisy homes. They speak Hindi, Bhojpuri, Awadhi or Hinglish. **The design assumes she cannot read anything.**

## How it works: the voice flow

The screen shows **one big button and nothing to read**. Colour and icon show the state: saffron (start / app speaking), green pulse plus a beep and a short vibration (her turn), amber (thinking), grey (paused), WhatsApp green (done). A different, softer sound means "please say that again".

- A **pot (kalash) fills with water** as she answers, so she can feel progress without reading.
- A **picture for each question** (👶 first child, 📱 mobile, 💳 Aadhaar, 🏠 village, 🏦 bank...) shows what is being asked.
- **Happy ending:** full pot, a big tick, confetti and a short chime.

1. **Short opening (about 15 seconds).** Explains the Rs 5,000 benefit, asks her to **keep the Aadhaar card, bank passbook and MCP card ready**, and tells her she can say "दोबारा" anytime.
2. **One question to start:** "फॉर्म शुरू करें?" (or say "जानकारी" for the status check).
3. **Eligibility.** First child? Government job? (Government employees are told politely they are not eligible.)
4. **Details, one question at a time:** name, husband's name, age, mobile, Aadhaar, village, district, last period month, bank, account number, whether the account is linked to Aadhaar.
5. **Every answer is read back** ("आपने कहा सुनीता देवी। सही है?").
6. **Full review** of all answers by voice. She can say "नाम गलत है" and only that question is asked again.
7. **Finish.** The app speaks the list of documents to carry twice, then the button turns into a WhatsApp button that sends a summary to the Anganwadi worker. A printable form (Print / Save PDF) is ready for the worker.

**Status check (simulated):** she can ask "मेरा पैसा कब आएगा?", say her mobile number, and hear her application status, instead of reading English SMS updates.

## When things go wrong

| Situation | What the app does |
|---|---|
| Silence | After 8 seconds, asks again in simpler words. Second time: suggests handing the phone to someone at home. Third time: pauses until she taps. |
| Background noise or a mumble | Empty, very short or low-confidence results are treated as unclear: "फोन थोड़ा पास लेकर दोबारा बोलिए।" |
| Not sure between two options | Reads out the top two guesses: "क्या आपने सुनीता कहा, या सुमिता? पहला हो तो पहला बोलिए।" |
| Dialects | Bhojpuri and Awadhi words are mapped before understanding ("हमार नाम" → "मेरा नाम", "नाहीं" → no, "हव" → yes). |
| Mixed language | "नौ आठ seven six…", "डबल नौ", pairs like "अट्ठानवे सत्तर", and Hindu calendar months ("भादो में") all work. |
| Wrong number of digits | "मुझे नौ अंक सुनाई दिए। मोबाइल नंबर में दस अंक होते हैं।" |
| Digits said with pauses | For numbers the app keeps listening through short pauses and joins the pieces, until she is quiet for 2.5 seconds or all digits have arrived. |
| "मैं खुद भर लूंगा", "बाद में", "याद नहीं" | The field is left for the Anganwadi worker straight away, without asking again. |
| Place or bank not in the list | After one miss, the app reads back what she said, saves it, and flags it for the worker. |
| Typed answer (testing) while the app is talking | Kept and used at the next turn; shown in the conversation at once. |
| Misheard three times | Marks the field for the Anganwadi worker and moves on. She is never stuck. |
| Off-topic question | "पैसा कब आएगा?" gets a one-line answer, then the question is repeated. |
| Commands at any time | "दोबारा" (repeat), "पीछे" (go back), "रुको" (pause). Tapping the button also pauses. |

## Session data (for the worker and testing)

The **📊 Data** button in the helper panel shows time taken, questions answered, retries, silences, corrections and fields left for the worker. It is never shown to the woman.

## What it depends on (and the fallback)

| Dependency | Today | If it gets costly or stops working |
|---|---|---|
| Speech recognition | Browser Web Speech API (free, in Chrome) | The speech layer is swappable (`public/js/speech.js`). Switch to Bhashini (Government of India's language platform) or open-source AI4Bharat Indian-language models. A Bhashini adapter stub is included; without a key it reports "key not set" and the free engine is used. |
| Text to speech | Browser speech synthesis (Hindi voice) | Same swap as above. |
| Understanding answers | Our own rules in `nlu.js`. **No AI model, no API key, zero running cost.** | Not needed. |
| Hosting | Static files (Docker / Vercel) | Any static host. |

## Privacy

- Nothing is stored. No database, no cookies, no local storage. Refreshing clears everything. The app says so out loud before asking for Aadhaar.
- Aadhaar and account numbers are **masked** in the helper panel and the WhatsApp summary. Full numbers appear only on the printable form, generated on the device.
- Known limit: browser speech recognition sends audio to the browser vendor's speech service. In production this moves to an Indian, government-approved engine.

## Built to scale: a form engine

The flow is not hard-coded. `public/js/app.js` is a general **voice form engine**, and each scheme is a config file. PMMVY lives in `public/js/forms/pmmvy.js`. A pension, e-Shram or scholarship form is a new config, not a rebuild.

## Project structure

```
public/
  index.html            One-button screen + helper panel
  css/styles.css
  js/app.js             Voice form engine (ask, listen, confirm, recover, review)
  js/speech.js          Swappable speech layer (browser today, Bhashini stub)
  js/nlu.js             Hindi / Hinglish / Bhojpuri understanding: yes-no, numbers, digits, months, list matching
  js/output.js          Printable form + masked WhatsApp summary
  js/forms/pmmvy.js     PMMVY form config
  js/data/              UP and Bihar districts (113), banks
tests/nlu.test.mjs      Language tests
Dockerfile, docker-compose.yml, nginx.conf (port 3000)
```

## Deploy to Vercel

Import the repo in Vercel, keep framework preset **Other**, and set the output directory to `public` (already set in `vercel.json`). No environment variables are needed.

## Built by voice

Prompts and specifications for this project were dictated with **Wispr Flow**.

## Honest limits of this prototype

- Hindi only for now; recognition of strong rural accents depends on the browser engine.
- Submission and status check are simulated (no connection to PMMVYsoft).
- IFSC code, branch and Anganwadi centre code are left for the Anganwadi worker.
