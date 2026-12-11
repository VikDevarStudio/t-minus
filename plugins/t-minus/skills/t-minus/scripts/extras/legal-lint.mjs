// legal-lint: lints the legal pages (privacy, terms, refund, cookie) as text.
// Template leftovers ([Company Name], {{company}}, lorem ipsum, example.com), other
// companies' names left from a copied template, last-updated dates that are old, in the
// future or missing, GDPR-only wording, services named in the policy that the code never
// uses and services the code uses that the policy never names, missing contact details,
// links to the legal pages that go nowhere, and very long sentences. Static, read-only,
// and never legal advice: every hit is a lead for the owner (and a lawyer) to read.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'legal-lint',
  idea: '#263',
  kind: 'static',
  summary: 'Legal pages: template leftovers, copied company names, stale/future dates, GDPR-only wording, services named vs used, missing contact, dead legal links, long sentences',
  usage: 'node tminus.mjs legal-lint <project-dir> [--today YYYY-MM-DD] [--json]',
};

const LEGAL_NAME = /(privacy|privasi|kebijakan|terms|syarat|ketentuan|\btos\b|refund|pengembalian|cookie|legal|imprint|impressum|disclaimer|eula|acceptable-use|aup|gdpr|data-protection)/i;
const LEGAL_EXT = /\.(html?|md|mdx|txt|jsx|tsx|vue|svelte|astro|ejs|hbs|njk|jinja|j2|erb|php|liquid)$/i;
const CODE = /\.(m?js|cjs|jsx|tsx?|py|rb|php|vue|svelte|html?|ejs|hbs|njk|jinja|j2|astro)$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|fixtures?|scripts\/extras|node_modules|docs?)\//i;
const MONTHS = { jan: 0, january: 0, januari: 0, feb: 1, february: 1, februari: 1, mar: 2, march: 2, maret: 2, apr: 3, april: 3, may: 4, mei: 4, jun: 5, june: 5, juni: 5, jul: 6, july: 6, juli: 6, aug: 7, august: 7, agustus: 7, agu: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, oktober: 9, okt: 9, nov: 10, november: 10, dec: 11, december: 11, desember: 11, des: 11 };
// [service, words that name it in a policy, code that shows it is used]
const SERVICES = [
  ['Google Analytics', /google analytics|\bGA4\b/i, /gtag\(|googletagmanager\.com|google-analytics\.com|\bga\(\s*[\x27\x22]create|react-ga|@next\/third-parties\/google|GA_MEASUREMENT_ID/],
  ['Stripe', /\bstripe\b/i, /\bstripe\b|js\.stripe\.com/i],
  ['PayPal', /paypal/i, /paypal/i],
  ['Midtrans', /midtrans/i, /midtrans/i],
  ['Xendit', /xendit/i, /xendit/i],
  ['OpenAI', /openai|chatgpt|\bGPT\b/i, /\bopenai\b|api\.openai\.com/i],
  ['Anthropic', /anthropic|claude/i, /@anthropic-ai|\banthropic\b/i],
  ['Google Gemini', /gemini/i, /@google\/generative-ai|generativelanguage\.googleapis|google\.generativeai|@google\/genai/],
  ['Sentry', /sentry/i, /@sentry\/|sentry_sdk|Sentry\.init/],
  ['Mixpanel', /mixpanel/i, /mixpanel/i],
  ['Segment', /\bsegment\b/i, /analytics\.load\(|@segment\/|cdn\.segment\.com/],
  ['Amplitude', /amplitude/i, /amplitude/i],
  ['PostHog', /posthog/i, /posthog/i],
  ['Hotjar', /hotjar/i, /hotjar/i],
  ['Microsoft Clarity', /clarity/i, /clarity\.ms/],
  ['Meta Pixel', /facebook pixel|meta pixel/i, /fbq\(|connect\.facebook\.net/],
  ['Firebase', /firebase/i, /firebase/i],
  ['Supabase', /supabase/i, /supabase/i],
  ['Cloudinary', /cloudinary/i, /cloudinary/i],
  ['Amazon Web Services', /amazon web services|\bAWS\b|amazon s3/i, /@aws-sdk|aws-sdk|boto3/],
  ['Twilio', /twilio/i, /twilio/i],
  ['SendGrid', /sendgrid/i, /sendgrid/i],
  ['Mailgun', /mailgun/i, /mailgun/i],
  ['Resend', /\bresend\b/i, /\bresend\b/],
  ['Postmark', /postmark/i, /postmark/i],
  ['WhatsApp messaging provider', /whatsapp/i, /send_whatsapp|sendWhatsApp|wa-gateway|fonnte|wablas|whatsapp\.com\/send|graph\.facebook\.com\/[^\s]*messages/i],
  ['Intercom', /intercom/i, /intercom/i],
  ['Crisp', /\bcrisp\b/i, /crisp\.chat/],
  ['Plausible', /plausible/i, /plausible\.io/],
  ['Vercel Analytics', /vercel analytics/i, /@vercel\/analytics/],
];
const PLACE = /\[(?:company|your|insert|name|date|address|email|website|app|business|jurisdiction|country|state|city|contact)[^\]]{0,40}\]|\{\{\s*(?:company|company_name|app_?name|site_?name|business_?name)\s*\}\}|lorem ipsum|\byour company\b|\bcompany name\b|\byour app\b|\bacme\b|\bXX\/XX\/XXXX\b|\bTBD\b|\bTODO\b/gi;
const EXAMPLE_DOMAIN = /[\w.+-]*@?[\w-]+\.example(?:\.(?:com|org|net))?\b|\bexample\.(?:com|org|net)\b/gi;
const COMPANY = /\b([A-Z][\w&\x27.-]+(?:\s+[A-Z][\w&\x27.-]+){0,3}),?\s+(Inc\.?|LLC|L\.L\.C\.|Ltd\.?|Limited|GmbH|Pty\.? Ltd|B\.V\.|S\.A\.|Corp\.?|Corporation|Tbk)(?=[\s,.;)]|$)|\bPT\.?\s+([A-Z][\w-]+(?:\s+[A-Z][\w-]+){0,3})/g;
const PROVIDERS = /google|apple|amazon|microsoft|meta|facebook|stripe|openai|anthropic|paypal|twilio|sentry|cloudflare|vercel|netlify|github|supabase|midtrans|xendit|mailgun|sendgrid|functional software|alphabet|automattic/i;

function strip(t, rel) {
  let s = t;
  if (/\.(jsx|tsx|vue|svelte|astro)$/i.test(rel)) s = s.replace(/^\s*import[^\n]*$/gm, '').replace(/className=\{[^}]*\}|className=\x22[^\x22]*\x22/g, '');
  return s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/\{%[\s\S]*?%\}/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, '\x27').replace(/&quot;/g, '\x22');
}

function parseDate(s) {
  let m;
  if ((m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if ((m = /([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s)) && MONTHS[m[1].toLowerCase()] !== undefined) return new Date(Date.UTC(+m[3], MONTHS[m[1].toLowerCase()], +m[2]));
  if ((m = /(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})/.exec(s)) && MONTHS[m[2].toLowerCase()] !== undefined) return new Date(Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1]));
  if ((m = /([A-Za-z]{3,9})\s+(\d{4})/.exec(s)) && MONTHS[m[1].toLowerCase()] !== undefined) return new Date(Date.UTC(+m[2], MONTHS[m[1].toLowerCase()], 1));
  if ((m = /(\d{1,2})[/.](\d{1,2})[/.](\d{4})/.exec(s))) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return null;
}

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const today = opt.today && /^\d{4}-\d{2}-\d{2}$/.test(String(opt.today)) ? new Date(String(opt.today) + 'T00:00:00Z') : new Date();
  const all = textFiles(root, (rel) => !SKIP.test(rel));
  const legal = all.filter((f) => LEGAL_EXT.test(f.rel) && LEGAL_NAME.test(f.rel.split('/').slice(-2).join('/')) && !/(^|\/)(README|CHANGELOG|LICEN[CS]E|CONTRIBUTING|SECURITY|PRD)[^/]*$/i.test(f.rel) && !/\.(test|spec)\./.test(f.rel));
  const code = all.filter((f) => CODE.test(f.rel) && !legal.includes(f));
  const deps = all.filter((f) => /(^|\/)(package\.json|requirements[\w.-]*\.txt|pyproject\.toml|Gemfile|composer\.json)$/.test(f.rel)).map((f) => f.text).join('\n');
  const codeText = code.map((f) => f.text).join('\n') + '\n' + deps;
  let appNames = [];
  try { const pj = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); appNames.push(pj.name, pj.productName, pj.author && (pj.author.name || pj.author)); } catch { /* none */ }
  const readme = all.find((f) => /^README\.md$/i.test(f.rel));
  if (readme) appNames.push((/^#\s+(.+)$/m.exec(readme.text) || [])[1]);
  for (const f of code) { const t = /<title>([^<{]+)/i.exec(f.text); if (t) appNames.push(t[1]); }
  appNames.push(path.basename(root));
  const appTokens = new Set(appNames.filter(Boolean).flatMap((n) => String(n).toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length >= 4 && !/^(react|app|vite|next|home|page|the|marketplace|privacy|policy|terms)$/.test(w)));

  // links to legal pages that go nowhere
  for (const f of code) for (const m of f.text.matchAll(/<a\b[^>]*href\s*=\s*[\x22\x27](#?)[\x22\x27][^>]*>\s*(privacy|privasi|terms|syarat|kebijakan[^<]*|cookie[^<]*|refund[^<]*|legal)\s*</gi)) add('MEDIUM', f.rel, lineOf(f.text, m.index), 'the "' + m[2].trim() + '" link goes nowhere (href="' + m[1] + '")', 'Point it at the real page (and make sure that page exists).');

  const signup = /signup|sign-up|register|daftar|createUser|create_user|otp/i.test(codeText);
  if (!legal.length) {
    if (signup) add('MEDIUM', '', 0, 'no privacy policy or terms page found, but the app has accounts', 'Write a privacy policy from the data map (see references/legal.md) and link it from sign-up and the footer.');
    notes.push('No legal pages found by name (privacy, terms, refund, cookie, kebijakan, syarat). Pages with other names: point at them by hand.');
    return { title: 'legal-lint (legal pages as text)', findings, notes };
  }
  const privacy = legal.filter((f) => /privacy|privasi|kebijakan-privasi|data-protection|gdpr/i.test(f.rel));
  const policyText = privacy.map((f) => strip(f.text, f.rel)).join('\n') || legal.map((f) => strip(f.text, f.rel)).join('\n');
  for (const f of legal) {
    const text = strip(f.text, f.rel);
    const isTemplate = /\{%|\{\{\s*\w+\s*\}\}/.test(f.text) && /\.(html|jinja|j2|njk|hbs)$/.test(f.rel);
    const lineAt = (needle) => { const i = f.text.indexOf(needle); return i >= 0 ? lineOf(f.text, i) : 1; };
    for (const m of text.matchAll(PLACE)) {
      if (isTemplate && /^\{\{/.test(m[0])) continue;
      add('HIGH', f.rel, lineAt(m[0]), 'template leftover "' + m[0] + '"', 'Replace every placeholder with the real value (legal name, address, dates) before launch.');
    }
    const ex = new Set([...text.matchAll(EXAMPLE_DOMAIN)].map((m) => m[0]));
    for (const e of [...ex].slice(0, 3)) add('MEDIUM', f.rel, lineAt(e), 'placeholder domain "' + e + '" (mail to it goes nowhere)', 'Use a real address you read, on your own domain.');
    for (const m of text.matchAll(COMPANY)) {
      const nm = (m[1] || m[3] || '').trim();
      if (!nm || PROVIDERS.test(nm) || nm.toLowerCase().split(/[^a-z0-9]+/).some((w) => appTokens.has(w))) continue;
      add('MEDIUM', f.rel, lineAt(nm), 'company "' + m[0].trim() + '" does not match the app name (' + ([...appTokens].slice(0, 3).join(', ') || 'unknown') + '): left over from a copied template?', 'Use your own legal entity name everywhere, or explain who this company is.');
    }
    const upd = /(last\s+updated|last\s+modified|effective(?:\s+date)?|updated(?:\s+on)?|terakhir\s+(?:diperbarui|diubah)|berlaku\s+(?:sejak|mulai)|tanggal\s+berlaku)\s*[:\-]?\s*([^\n]{0,40})/i.exec(text);
    const d = upd && parseDate(upd[2]);
    if (!upd || !d) add('LOW', f.rel, 1, 'no "last updated" date found', 'Add a last-updated (or effective) date and change it whenever the text changes.');
    else {
      const days = (today - d) / 86400000;
      if (days > 365) add('LOW', f.rel, lineAt(upd[2].trim().slice(0, 12)), 'last updated ' + upd[2].trim().slice(0, 25) + ', more than 12 months ago', 'Re-read it against what the app does today and update the date.');
      else if (days < -1) add('MEDIUM', f.rel, lineAt(upd[2].trim().slice(0, 12)), 'last-updated date ' + upd[2].trim().slice(0, 25) + ' is in the future', 'Use the real date the text took effect.');
    }
    const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter((s) => s.split(' ').length > 4);
    const long = sentences.filter((s) => s.split(' ').length > 35);
    if (long.length >= 2 || (long.length && long.length / sentences.length > 0.2)) add('LOW', f.rel, lineAt(long[0].split(' ').slice(0, 4).join(' ')), long.length + ' sentence(s) over 35 words, first: "' + excerpt(long[0], 80) + '"', 'Split long sentences; most readers should understand each one on the first read.');
    const contact = /[\w.+-]+@[\w-]+\.[\w.-]+|mailto:|contact|hubungi|kontak|wa\.me|whatsapp|\+?\d[\d\s-]{8,}\d|\baddress\b|\balamat\b/i.test(text + f.text);
    if (/privacy|privasi|kebijakan/i.test(f.rel) && !contact) add('MEDIUM', f.rel, 1, 'privacy page gives no way to contact you (email, form or address)', 'Add a contact email or form for privacy requests, and the legal entity and address.');
  }
  const laws = /\bGDPR\b|General Data Protection/i.test(policyText);
  const others = /\bCCPA\b|\bCPRA\b|California|UU\s*PDP|Pelindungan Data Pribadi|Perlindungan Data Pribadi|\bLGPD\b|\bPIPEDA\b|\bPDPA\b|\bAPPI\b|Privacy Act|\bPOPIA\b|\bDPDP\b/i.test(policyText);
  if (laws && !others) add('LOW', privacy[0] ? privacy[0].rel : legal[0].rel, 1, 'the policy names only the GDPR', 'Check where your users live and which laws apply (for example UU PDP in Indonesia, US state laws); name them or write the policy in law-neutral terms.');
  // services named vs used
  const usedNotNamed = []; const namedNotUsed = [];
  for (const [name, inPolicy, inCode] of SERVICES) {
    const used = inCode.test(codeText); const named = inPolicy.test(policyText);
    if (used && !named) usedNotNamed.push(name);
    if (named && !used && !/never|do not use|tidak menggunakan/i.test(policyText.slice(Math.max(0, policyText.search(inPolicy) - 60), policyText.search(inPolicy)))) namedNotUsed.push(name);
  }
  const tracker = [...codeText.matchAll(/<script\b[^>]*src\s*=\s*[\x22\x27](https?:)?\/\/([\w.-]+)[^\x22\x27]*[\x22\x27]/gi)].map((m) => m[2]).filter((h) => /analytic|track|pixel|tag|metric|stat|insight/i.test(h) && !SERVICES.some(([, , c]) => c.test(h)));
  for (const h of [...new Set(tracker)]) if (!new RegExp(h.split('.').slice(-2, -1)[0] || h, 'i').test(policyText)) usedNotNamed.push('tracking script from ' + h);
  const target = privacy[0] ? privacy[0].rel : legal[0].rel;
  if (usedNotNamed.length) add('MEDIUM', target, 1, 'the code uses services the policy never names: ' + usedNotNamed.join(', '), 'Name each service, what data it gets and why (or the category of provider), and link their policies.');
  if (namedNotUsed.length) add('LOW', target, 1, 'the policy names services the code does not seem to use: ' + namedNotUsed.join(', '), 'Remove them if they are gone, or check they are added outside the code (tag manager, hosting dashboard).');
  // personal data collected but not mentioned
  const cats = [
    ['phone number', /\bphone\b|no_?hp|whatsapp|telepon/i, /phone|telephone|telepon|nomor (hp|telepon|whatsapp)|whatsapp/i],
    ['birth date', /birth_?date|birthday|tanggal_?lahir|\bdob\b/i, /birth|lahir|age/i],
    ['address', /home_address|\baddress\b|alamat/i, /(?<!e-?mail )address|alamat/i],
    ['location', /geolocation|\blat\b|\blng\b|latitude/i, /location|lokasi|gps/i],
    ['health data', /allerg\w*|alergi|medical_\w+|health_\w+|blood_?type|diagnos\w+/i, /allerg|alergi|health|kesehatan|medical/i],
    ['ID card / ID number', /\bnik\b|ktp|passport|national_?id|id_card/i, /identity|ID card|KTP|NIK|passport|identitas/i],
  ];
  const missing = cats.filter(([, inCode, inPol]) => inCode.test(codeText) && !inPol.test(policyText)).map((c) => c[0]);
  if (missing.length && privacy.length) add('MEDIUM', target, 1, 'the app collects data the policy does not mention: ' + missing.join(', '), 'List every kind of personal data collected, why, and how long it is kept (build the data map first; data-diet helps).');
  notes.push('Legal pages read: ' + legal.map((f) => f.rel).slice(0, 8).join(', ') + '. This is a text lint, not legal advice: the owner (and a lawyer for anything unclear) decides the wording.');
  return { title: 'legal-lint (legal pages as text)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
