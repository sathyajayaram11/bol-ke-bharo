// output.js: turns the answers into (1) a printable form for the Anganwadi worker
// and (2) a short WhatsApp summary. Sensitive numbers are masked in anything shared.
// Nothing is sent to a server: printing happens on the device, and WhatsApp opens
// only when the woman taps the green button.

import { mask } from './nlu.js';

function valueText(step, value, { forShare = false } = {}) {
  if (value === null || value === undefined) return '— (आंगनवाड़ी दीदी भरेंगी)';
  if (step.sensitive) return forShare ? mask(value) : value;
  if (step.display) return step.display(value);
  if (step.type === 'yesno') return { yes: 'हाँ', no: 'नहीं', unknown: 'पता नहीं' }[value];
  return String(value);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Rows for the helper panel table (masked) or the printed form (full numbers, on device only). */
export function rows(form, answers, opts = {}) {
  return form.steps.map((step) => ({
    key: step.key,
    label: step.label,
    labelEn: step.labelEn,
    value: valueText(step, answers[step.key], opts),
    missing: answers[step.key] === null,
    filled: step.key in answers,
  }));
}

export function renderPrintForm(container, form, answers, flags) {
  const today = new Date().toLocaleDateString('en-IN');
  const body = rows(form, answers)
    .map((r) => `<tr><th>${esc(r.labelEn)}<br><span class="hi">${esc(r.label)}</span></th><td class="${r.missing ? 'missing' : ''}">${esc(r.value)}</td></tr>`)
    .join('');
  const flagList = flags.length
    ? `<h3>Notes for Anganwadi worker / आंगनवाड़ी दीदी के लिए</h3><ul>${flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`
    : '';
  container.innerHTML = `
    <h1>${esc(form.titleEn)}</h1>
    <h2>${esc(form.title)}</h2>
    <p class="meta">Filled by voice with Bol Ke Bharo on ${today}. Please verify against original documents before entering on PMMVYsoft.</p>
    <table>${body}</table>
    ${flagList}
    <h3>Documents to bring / साथ लाने वाले कागज़</h3>
    <ul>${form.documents.map((d) => `<li>☐ ${esc(d)}</li>`).join('')}</ul>
    <p class="meta">To be completed by Anganwadi worker: IFSC code, branch, Anganwadi Centre code, signature.</p>`;
}

/** Short WhatsApp summary for the Anganwadi worker: Hindi first, numbers masked,
 *  and one line listing what is still missing (instead of a note per field). */
export function shareText(form, answers, flags) {
  const all = rows(form, answers, { forShare: true });
  const filled = all.filter((r) => r.filled && !r.missing).map((r) => `• ${r.label}: ${r.value}`);
  const missing = all.filter((r) => r.missing).map((r) => r.label);
  const otherNotes = flags.filter((f) => !/could not be captured|give this later/.test(f));
  const parts = [
    `🤰 *${form.title}*`,
    'बोल के भरो से आवाज़ द्वारा भरा गया फॉर्म',
    '',
    ...filled,
  ];
  if (missing.length) parts.push('', `❗ बाकी (आंगनवाड़ी दीदी भरें): ${missing.join(', ')}`);
  if (otherNotes.length) parts.push('', ...otherNotes.map((n) => `⚠ ${n}`));
  parts.push('', `📄 कागज़: ${form.documents.join(', ')}`);
  return parts.join('\n');
}

export function openWhatsApp(text) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
