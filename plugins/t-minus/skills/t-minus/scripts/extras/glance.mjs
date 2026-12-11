// t-minus extra check: glance (idea #269, "what does a bystander learn at a glance?").
// For sensitive apps (health, therapy, dating, debt, fertility, recovery, legal and the
// like), finds the text that shows up where other people can see it: push notification
// titles and bodies, SMS and chat-message text, email subjects and sender names, and
// card statement descriptors. Flags the ones that reveal the sensitive topic. Decides
// whether the app is sensitive from words in the README and code; if it is not, it says
// "not applicable". Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'glance',
  idea: '#269',
  kind: 'static',
  summary: 'Sensitive apps: push/SMS/email subject/sender/statement descriptor text that tells a bystander something private',
  usage: 'node tminus.mjs glance <project-dir> [--force] [--json]',
};

export const TOPICS = {
  health: /\b(patient|diagnos\w*|symptom\w*|prescription|medication|clinic|doctor|lab results?|hiv|std|sti|cancer|diabetes|disease|blood test|telehealth|appointment with dr)\b/i,
  'mental health': /\b(therapy|therapist|counsel\w*|mental health|depression|anxiety|psychiatr\w*|psycholog\w*|suicid\w*|self[- ]harm|panic attack)\b/i,
  dating: /\b(dating|tinder|match(ed)? with|new match|swipe|hookup|singles)\b/i,
  debt: /\b(debt|overdue|past due|collections?|loan|repayment|arrears|bankrupt\w*|payday|late payment|pinjol)\b/i,
  fertility: /\b(fertility|ovulation|period tracker|menstrua\w*|pregnan\w*|ivf|conception|miscarriage|abortion|contracepti\w*)\b/i,
  recovery: /\b(sober|sobriety|addiction|rehab|relapse|recovery program|aa meeting|alcoholics|narcotics anonymous|gambling)\b/i,
  legal: /\b(lawyer|attorney|divorce|custody|lawsuit|court date|immigration|asylum|criminal record|bail)\b/i,
};
const CODE = /\.(m?js|cjs|jsx|tsx?|py|rb|php|go|kt|swift|dart|json|ya?ml|html?|txt|md)$/;

function topicsIn(text) { return Object.entries(TOPICS).filter(([, re]) => re.test(text)).map(([k]) => k); }

// Strings that end up on a lock screen, a shared inbox, an SMS preview or a card statement.
const SITES = [
  { kind: 'push notification', re: /\b(?:title|body|subtitle|alert)\s*[:=]\s*([\x27\x22\x60])((?:(?!\1).){3,200})\1/g, near: /notification|push|fcm|apns|expo|messaging|onesignal|showNotification|sendPush|webpush/i },
  { kind: 'push notification', re: /showNotification\(\s*([\x27\x22\x60])((?:(?!\1).){3,200})\1/g },
  { kind: 'SMS / chat message', re: /\b(?:body|text|message|content)\s*[:=]\s*([\x27\x22\x60])((?:(?!\1).){3,300})\1/g, near: /twilio|sms|whatsapp|vonage|nexmo|messagebird|sendSms|send_sms|send_whatsapp|fonnte|wablas|telegram/i },
  { kind: 'email subject', re: /\bsubject\s*[:=]\s*f?([\x27\x22\x60])((?:(?!\1).){3,200})\1/gi },
  { kind: 'email subject', re: /\bsend_mail\(\s*f?([\x27\x22])((?:(?!\1).){3,200})\1/g },
  { kind: 'email sender name', re: /\b(?:from|DEFAULT_FROM_EMAIL|from_email|sender)\s*[:=]\s*([\x27\x22\x60])((?:(?!\1).){3,200})\1/gi },
  { kind: 'card statement descriptor', re: /\bstatement_descriptor(?:_suffix)?\s*[:=]\s*([\x27\x22\x60])((?:(?!\1).){2,40})\1/g },
  { kind: 'card statement descriptor', re: /\b(?:descriptor|soft_descriptor|merchant_name)\s*[:=]\s*([\x27\x22\x60])((?:(?!\1).){2,40})\1/g },
];

export async function scan(root, opt = {}) {
  const files = textFiles(root, (r) => CODE.test(r) && !/(^|\/)(scripts\/extras|tests?|__tests__|migrations|locales?\/(?!en))\//.test(r) && !/package-lock|\.min\./.test(r));
  const about = files.filter((f) => /(^|\/)(README|PRD|ABOUT|app\.json|package\.json|manifest)/i.test(f.rel) || /<title>/i.test(f.text)).map((f) => f.text).join('\n');
  const codeAll = files.filter((f) => !/\.(md|txt)$/.test(f.rel)).map((f) => f.text).join('\n');
  const aboutTopics = topicsIn(about); const codeTopics = Object.entries(TOPICS).filter(([, re]) => (codeAll.match(new RegExp(re.source, 'gi')) || []).length >= 3).map(([k]) => k);
  const topics = [...new Set([...aboutTopics, ...codeTopics])];
  if (!topics.length && !opt.force) return { title: 'glance', findings: [], notes: ['Not applicable: no sensitive topic (health, therapy, dating, debt, fertility, recovery, legal) found in the README or code. Run with --force if the app is sensitive in a way the words miss.'] };
  const findings = []; const seen = new Set(); let checked = 0;
  for (const { rel, text } of files) {
    if (/\.(md|txt)$/.test(rel)) continue;
    for (const s of SITES) {
      for (const m of text.matchAll(s.re)) {
        if (s.near && !s.near.test(text.slice(Math.max(0, m.index - 400), m.index + 400))) continue;
        const str = m[2]; checked++;
        const hit = topicsIn(str);
        if (!hit.length) continue;
        const key = rel + s.kind + str; if (seen.has(key)) continue; seen.add(key);
        const sev = s.kind === 'email sender name' ? 'MEDIUM' : 'HIGH';
        findings.push({ sev, file: rel, line: lineOf(text, m.index), what: s.kind + ' reveals ' + hit.join('/') + ': "' + str.slice(0, 90) + '". Anyone who sees the ' + (s.kind === 'card statement descriptor' ? 'card statement' : s.kind === 'push notification' ? 'lock screen' : s.kind === 'SMS / chat message' ? 'message preview' : 'inbox') + ' learns it.', fix: fixFor(s.kind) });
      }
    }
  }
  const notes = ['Sensitive topic(s) detected: ' + topics.join(', ') + ' (from ' + (aboutTopics.length ? 'README/app description' : 'code') + '). Strings checked: ' + checked + '.'];
  if (!checked) notes.push('No notification, SMS, email subject, sender or statement descriptor strings found in code; they may live in a provider dashboard (email templates, push campaigns, payment settings): check them there by hand.');
  notes.push('Also check by hand: the app name and icon on the lock screen, the payment descriptor set in the payment provider dashboard, calendar invite titles, and what a shared family device or account shows.');
  return { title: 'glance', findings, notes };
}

function fixFor(kind) {
  if (kind === 'push notification') return 'Use a neutral title and body ("You have a new message", "Reminder") and show the details only after the app is unlocked; offer a setting to hide previews.';
  if (kind === 'SMS / chat message') return 'Send neutral text ("Your code is 123456", "You have an update in the app"), with no topic words, names of conditions or amounts.';
  if (kind === 'email subject') return 'Use a neutral subject ("Your account update") and keep the topic inside the email body, ideally behind a sign-in.';
  if (kind === 'email sender name') return 'Use a neutral sender name (a company name that does not reveal the topic) and offer it as a choice.';
  return 'Set a neutral statement descriptor (company name, not the service), and tell users in advance what they will see on their statement.';
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n  --force  check even if no sensitive topic words are found\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
