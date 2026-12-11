// form-feel: do the forms feel right on a phone and with a password manager?
// Checks input fields in HTML, JSX, Vue, Svelte and server templates: the right type
// (email, tel, number, url, password), inputmode, autocomplete tokens, autocapitalize off
// for email and user names, a label tied to each field, input text below 16px (iOS zooms
// in on focus), a real submit button inside a form, and required fields that are marked.
// Static and read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'form-feel',
  idea: '#258',
  kind: 'static',
  summary: 'Form fields: input type, inputmode, autocomplete tokens, autocapitalize, labels, input font under 16px (iOS zoom), submit buttons, required markers',
  usage: 'node tminus.mjs form-feel <project-dir> [--json]',
};

const MARKUP = /\.(html?|jsx|tsx|vue|svelte|astro|ejs|hbs|njk|jinja|j2|erb|php|liquid)$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|fixtures?|stories|storybook|scripts\/extras|docs?)\//i;
const TAG = /<(input|textarea|select|Input|TextField|TextInput)\b((?:[^>\x22\x27{]|\x22[^\x22]*\x22|\x27[^\x27]*\x27|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})*?)\/?>/g;

function attr(a, name) {
  const re = new RegExp('(?:^|\\s)(?::|v-bind:)?' + name + '\\s*=\\s*(?:\x22([^\x22]*)\x22|\x27([^\x27]*)\x27|\\{\\s*[\x27\x22\x60]([^\x27\x22\x60]*)[\x27\x22\x60]\\s*\\}|\\{([^}]*)\\}|([^\\s>]+))', 'i');
  const m = re.exec(a);
  return m ? (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? '') : null;
}
const has = (a, name) => new RegExp('(?:^|\\s)(?::|v-bind:)?' + name + '(?=[\\s=/>]|$)', 'i').test(a);

function purpose(hint, type) {
  const h = hint.toLowerCase();
  if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'checkbox' || type === 'radio' || type === 'file' || type === 'image' || type === 'reset' || type === 'range' || type === 'color') return '';
  if (/search|cari|query|\bq\b/.test(h)) return 'search';
  if (/card|kartu|\bcc\b|4242/.test(h)) return 'card';
  if (/otp|one.?time|verification.?code|kode|\bcode\b|\bpin\b|2fa|totp/.test(h) && !/promo|voucher|coupon|kupon|referral|discount|diskon|gift/.test(h)) return 'otp';
  if (/new.?pass|confirm.?pass|password.?confirm|pass(word)?2|repeat.?pass/.test(h)) return 'new-password';
  if (/pass(word)?|sandi|\bpwd\b/.test(h)) return 'password';
  if (/e-?mail|surel/.test(h)) return 'email';
  if (/phone|\btel\b|mobile|whatsapp|\bwa\b|no\.?\s*hp|\bhp\b|handphone|telepon/.test(h) && !/contact|kontak/.test(h)) return 'tel';
  if (/user.?name|login.?id|\bhandle\b/.test(h)) return 'username';
  if (/website|\burl\b|homepage|link/.test(h)) return 'url';
  if (/postal|zip|kode.?pos/.test(h)) return 'postal';
  if (/street|address|alamat/.test(h) && !/mail|ip/.test(h)) return 'address';
  if (/full.?name|first.?name|last.?name|given|family|\bname\b|nama/.test(h) && !/shop|store|product|company|toko|produk|file|kos|room/.test(h)) return 'name';
  if (/qty|quantity|amount|price|harga|jumlah|total|age|count|months|bulan/.test(h)) return 'number';
  return '';
}

export async function scan(root) {
  const findings = []; const notes = [];
  const files = textFiles(root, (rel) => (MARKUP.test(rel) || /\.(css|scss)$/i.test(rel)) && !SKIP.test(rel));
  const groups = new Map(); // key -> { sev, file, line, problem, fields: [], fix }
  const note = (sev, file, line, problem, field, fix) => {
    const k = file + '|' + problem;
    if (!groups.has(k)) groups.set(k, { sev, file, line, problem, fields: [], fix });
    groups.get(k).fields.push(field);
  };
  let fields = 0;
  for (const { rel, text } of files.filter((f) => MARKUP.test(f.rel))) {
    const jsx = /\.(jsx|tsx)$/i.test(rel);
    const forms = [...text.matchAll(/<form\b[\s\S]*?<\/form>/gi)].map((m) => ({ start: m.index, end: m.index + m[0].length, body: m[0] }));
    const labelsFor = new Set([...text.matchAll(/<label\b[^>]*\b(?:for|htmlFor)\s*=\s*(?:\x22([^\x22]+)\x22|\x27([^\x27]+)\x27|\{\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*\})/gi)].map((m) => m[1] || m[2] || m[3]));
    let pwOutside = null;
    for (const m of text.matchAll(TAG)) {
      const tag = m[1]; const a = m[2] || '';
      const type = (attr(a, 'type') || (tag.toLowerCase() === 'input' ? 'text' : tag.toLowerCase())).toLowerCase();
      const name = attr(a, 'name') || attr(a, 'id') || attr(a, 'v-model') || attr(a, 'formControlName') || attr(a, 'bind:value') || '';
      const label = attr(a, 'aria-label') || attr(a, 'label') || '';
      const ph = attr(a, 'placeholder') || '';
      const before = text.slice(Math.max(0, m.index - 220), m.index);
      const openLabel = before.lastIndexOf('<label'); const wrapped = openLabel >= 0 && !/<\/label>/i.test(before.slice(openLabel));
      const labelText = wrapped ? before.slice(openLabel).replace(/<[^>]+>/g, ' ') : '';
      const p = purpose([name, label, ph, labelText].join(' '), type);
      if (!p && !['email', 'tel', 'password', 'number', 'url'].includes(type)) { if (type !== 'text' && type !== 'textarea' && type !== 'select') continue; }
      if (['hidden', 'submit', 'button', 'checkbox', 'radio', 'file', 'image', 'reset'].includes(type)) continue;
      fields++;
      const line = lineOf(text, m.index);
      const id = name || ph || type;
      const ac = (attr(a, 'autocomplete') || attr(a, 'autoComplete') || '').toLowerCase();
      const im = (attr(a, 'inputmode') || attr(a, 'inputMode') || '').toLowerCase();
      const cap = (attr(a, 'autocapitalize') || attr(a, 'autoCapitalize') || '').toLowerCase();
      const inForm = forms.some((f) => m.index > f.start && m.index < f.end);
      const htmlId = attr(a, 'id');
      const labelled = wrapped || label || has(a, 'aria-labelledby') || attr(a, 'title') || (htmlId && labelsFor.has(htmlId)) || /<Text\w*\b[^>]*label=/.test(m[0]) || tag === 'TextField';
      if (!labelled && !/^(search)$/.test(p) && type !== 'select') note('MEDIUM', rel, line, 'fields with no label tied to them (a placeholder disappears as people type and is not read reliably by screen readers)', id, 'Add <label for="id"> (htmlFor in JSX) or wrap the field in <label>; keep the placeholder only as an example.');
      if (p === 'password' || p === 'new-password') {
        if (type !== 'password') note('HIGH', rel, line, 'password fields that show the password as plain text (type is not "password")', id, 'Use type="password" (add a show-password toggle if you like).');
        else if (!/current-password|new-password/.test(ac)) note('LOW', rel, line, 'password fields without autocomplete="current-password" / "new-password" (password managers guess wrong)', id, 'Sign-in: autocomplete="current-password"; sign-up and change: autocomplete="new-password".');
        if (!inForm && !jsx) pwOutside = pwOutside || line;
      }
      if (p === 'email') {
        if (type !== 'email') note('MEDIUM', rel, line, 'email fields not using type="email" (no @ keyboard, first letter capitalised, no browser check)', id, 'Use type="email" autocomplete="email" (plus autocapitalize="off" spellcheck="false" if you keep type text).');
        else if (ac !== 'email' && !/username/.test(ac)) note('LOW', rel, line, 'email fields without autocomplete="email"', id, 'Add autocomplete="email" (or "username" on a sign-in form).');
      }
      if (p === 'username' && cap !== 'off' && cap !== 'none') note('LOW', rel, line, 'user name fields without autocapitalize="off" (phones capitalise the first letter)', id, 'Add autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="username".');
      if (p === 'tel') {
        if (type !== 'tel') note('MEDIUM', rel, line, 'phone fields not using type="tel" (letters keyboard on phones)', id, 'Use type="tel" autocomplete="tel" (keep it a text value: phone numbers are not numbers).');
        else if (!/tel/.test(ac)) note('LOW', rel, line, 'phone fields without autocomplete="tel"', id, 'Add autocomplete="tel".');
      }
      if (p === 'otp' && !(ac === 'one-time-code' && /numeric/.test(im + type))) note('MEDIUM', rel, line, 'one-time code fields without inputmode="numeric" and autocomplete="one-time-code" (phones cannot fill the code from the SMS)', id, 'Use type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*".');
      if (p === 'number' && type !== 'number' && !/numeric|decimal/.test(im) && type !== 'select') note('LOW', rel, line, 'number fields with a letters keyboard', id, 'Add inputmode="numeric" (or "decimal" for money) or use type="number" for small counts.');
      if (p === 'card' && !(/cc-number/.test(ac) && /numeric/.test(im))) note('LOW', rel, line, 'card number fields without inputmode="numeric" autocomplete="cc-number" (better: use the payment provider\x27s hosted field)', id, 'Prefer the provider\x27s hosted card field; otherwise add inputmode="numeric" autocomplete="cc-number".');
      if (p === 'url' && type !== 'url') note('LOW', rel, line, 'web address fields not using type="url"', id, 'Use type="url" autocomplete="url".');
      if (p === 'name' && !ac) note('LOW', rel, line, 'name fields without an autocomplete token', id, 'Add autocomplete="name" (or given-name / family-name).');
      if (p === 'address' && !ac) note('LOW', rel, line, 'address fields without an autocomplete token', id, 'Add autocomplete="street-address" (or address-line1, postal-code, country).');
      if (jsx && /\bclassName\s*=\s*[\x22\x27{][^>]*\btext-(xs|sm)\b/.test(a)) note('MEDIUM', rel, line, 'fields styled text-xs / text-sm (below 16px: iOS Safari zooms the page on focus)', id, 'Use text-base (16px) on inputs at least on small screens (for example text-base sm:text-sm).');
    }
    if (pwOutside) findings.push({ sev: 'MEDIUM', file: rel, line: pwOutside, what: 'password field is not inside a <form>: Enter does not submit and password managers do not see a sign-in form', fix: 'Wrap the fields in a <form> with a <button type="submit"> and handle the submit event.' });
    for (const f of forms) {
      const hasSubmit = /<button\b(?![^>]*type\s*=\s*[\x22\x27]?(?:button|reset))[^>]*>|<input\b[^>]*type\s*=\s*[\x22\x27]?(?:submit|image)/i.test(f.body);
      const hasFields = /<(input|textarea|select)\b(?![^>]*type\s*=\s*[\x22\x27]?hidden)/i.test(f.body);
      if (hasFields && !hasSubmit) findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, f.start), what: 'form has fields but no submit button (Enter may not submit, and keyboard users have nothing to press)', fix: 'Add a <button type="submit"> inside the form.' });
      const req = (f.body.match(/\brequired\b/g) || []).length;
      const total = (f.body.match(/<(input|textarea|select)\b(?![^>]*type\s*=\s*[\x22\x27]?(hidden|submit|button|checkbox))/gi) || []).length;
      if (req && req < total && !/\*|required|wajib|optional|opsional|\(opt/i.test(f.body.replace(/\brequired\b(?=[\s/>=])/g, ''))) findings.push({ sev: 'LOW', file: rel, line: lineOf(text, f.start), what: 'form mixes required and optional fields (' + req + ' of ' + total + ' required) but nothing on screen says which', fix: 'Mark the optional fields "(optional)" (or the required ones with * and a legend).' });
    }
    if (/<div\b[^>]*\bonclick\s*=\s*[\x22\x27](?:login|signup|signin|submit|register)\w*\(/i.test(text)) findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, text.search(/<div\b[^>]*\bonclick\s*=\s*[\x22\x27](?:login|signup|signin|submit|register)/i)), what: 'a <div onclick> acts as the sign-in or submit button: not reachable by keyboard, Enter does nothing', fix: 'Use <button type="submit"> inside a <form>.' });
    const vp = /<meta\b[^>]*name\s*=\s*[\x22\x27]viewport[\x22\x27][^>]*>/i.exec(text);
    if (vp && /maximum-scale\s*=\s*1(?:\.0)?\b|user-scalable\s*=\s*(?:no|0)/i.test(vp[0])) findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, vp.index), what: 'viewport blocks zooming (often added to stop the iOS input zoom): people with low vision cannot zoom', fix: 'Remove maximum-scale / user-scalable and give inputs a 16px font instead.' });
  }
  for (const { rel, text } of files.filter((f) => /\.(css|scss)$/i.test(f.rel))) {
    for (const m of text.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!/(^|[\s,>+~])(input|select|textarea)\b|\.form-control|\.input\b|\[type=/i.test(m[1]) || /@media[^{]*min-width/i.test(text.slice(Math.max(0, m.index - 200), m.index).split('}').pop())) continue;
      const fs1 = /font-size\s*:\s*([\d.]+)(px|rem|em|pt)\b/i.exec(m[2]);
      if (!fs1) continue;
      const px = fs1[2] === 'px' ? +fs1[1] : fs1[2] === 'pt' ? +fs1[1] * 4 / 3 : +fs1[1] * 16;
      if (px < 16) findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, m.index + m[1].search(/\S/)), what: 'input text is ' + fs1[1] + fs1[2] + ' (below 16px) for "' + m[1].trim().slice(0, 60) + '": iOS Safari zooms the page when the field is focused', fix: 'Set font-size: 16px (1rem) on inputs, selects and textareas at least below the tablet breakpoint.' });
    }
  }
  for (const g of groups.values()) {
    const list = [...new Set(g.fields)];
    findings.push({ sev: g.sev, file: g.file, line: g.line, what: list.length + ' ' + g.problem + ': ' + list.slice(0, 6).join(', ') + (list.length > 6 ? ', +' + (list.length - 6) + ' more' : ''), fix: g.fix });
  }
  notes.push('Fields checked: ' + fields + '. Inputs drawn by framework widgets (Django {{ form.field }}, UI kit components with other names) are not seen: check those pages on a phone.');
  notes.push('Inputs with no font-size set use the browser default; open each form on an iPhone (or Safari responsive mode) and tap a field to see if the page zooms.');
  return { title: 'form-feel (form fields on phones and with password managers)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
