// t-minus extra check: webhook-order (idea #289, "events out of order").
// Payment providers retry webhooks, send them more than once and in any order.
// For each webhook handler (Stripe, Midtrans, Xendit, PayPal, generic /webhook,
// /callback, /notification routes) this looks for: a stored event id or unique
// constraint (idempotency), a comparison with the current state before the status
// is changed (so a late "pending" or "expired" cannot overwrite "paid"), and an
// event-time check or a re-fetch of the status from the provider. It also flags a
// missing signature check for Stripe, PayPal and generic hooks; Midtrans, Xendit,
// DOKU and WhatsApp signatures are left to id-pack. Static, read-only lead finder.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'webhook-order',
  idea: '#289',
  kind: 'static',
  summary: 'Webhook ordering: no idempotency (event id / unique check), status overwritten without comparing current state, no event time or provider re-fetch, unsigned Stripe/PayPal/generic hooks',
  usage: 'node tminus.mjs webhook-order <project-dir> [--json]',
};

const CODE = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|php|go)$/;
const HOOK_PATH = /webhook|\/hooks?\b|callback|notification|notify|\bipn\b/i;
const IDEMP = /event\.id\b|event\[[\x22\x27]id[\x22\x27]\]|event_?id|eventId|webhook_?events?|processed_?(?:events?|ids?|notifications?)|idempot|already_?processed|get_or_create|update_or_create|ON\s+CONFLICT|INSERT\s+OR\s+IGNORE|IntegrityError|unique|upsert|notification_?id|transaction_?id\b[^\n]{0,60}(?:exists|filter|find|get)/i;
const TIME = /event\.created|[\x22\x27]created[\x22\x27]\]|event_?time|occurred_?at|transaction_time|settlement_time|status_?updated|update_time|\.created\s*[<>]|timestamp\s*[<>]|last_?event_?at/i;
const REFETCH = /\.retrieve\(|\.retrieve_|get_?status\(|\/v2\/[^\x22\x27\n]*status|status\.get|\.transactions?\.status\(|invoices?\.get|getInvoice|get_invoice|capture[s]?\/\w|\/v2\/checkout\/orders\/|orders\.get|fetch\(\s*[\x22\x27\x60]https:\/\/api|requests\.get\(|httpx\.get\(|axios\.get\(/i;
// current-state comparison: obj.status ==/in/!= where obj is not the incoming event
const EVENT_OBJ = /^(event|evt|data|payload|body|req|request|notification|notif|obj|object|params|json|session|intent|charge|invoice|resource|msg|message|e|d|n|p|json_data|post)$/i;
const STATE_SQL = /WHERE[^;\x60]*\bstatus\s*(?:=|IN|<>|!=|NOT\s+IN)|status__in|status__ne|exclude\(\s*status|filter\([^)]*status|\.where\([^)]*status|status_?rank|STATUS_ORDER|ORDER_OF|allowed_?transitions|can_?transition|transition_?to|state_?machine|FINAL_STATUSES|TERMINAL/i;
const SET_STATUS = /(?:\.status|\bstatus)\s*=\s*[\x22\x27](\w+)[\x22\x27]|SET\s+status\s*=\s*[\x22\x27\\]*(\w+)|\bstatus\s*:\s*[\x22\x27](\w+)[\x22\x27]|update\(\s*status\s*=\s*[\x22\x27](\w+)/gi;
const SET_FROM_EVENT = /(?:\.status|\bstatus)\s*=\s*(?:event|data|payload|body|notification|obj|req\.body|request\.data)[\w.[\]\x22\x27]*status|\bstatus\s*=\s*\w+\.get\(\s*[\x22\x27](?:transaction_)?status/i;

function isHelperFile(rel, text) { return /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta'); }

function block(ls, start, py) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length;
  const out = [ls[start]];
  for (let i = start + 1; i < Math.min(ls.length, start + 120); i++) {
    const ln = ls[i];
    if (py) { if (ln.trim() && (ln.match(/^\s*/) || [''])[0].length <= indent && !/^\s*[)\]]/.test(ln)) break; out.push(ln); continue; }
    out.push(ln);
    if (i > start && new RegExp('^\\s{0,' + indent + '}\\}\\)?;?\\s*$').test(ln)) break;
  }
  return out.join('\n');
}

// Bodies of functions in the same file that the handler calls (markPaid(), _fulfil()).
function withCallees(body, text, py) {
  const ls = text.split('\n');
  let extra = '';
  const names = new Set([...body.matchAll(/\b([A-Za-z_]\w{2,})\s*\(/g)].map((m) => m[1]));
  for (const n of names) {
    if (/^(if|for|while|switch|return|require|json|res|send|status|get|set|log|print|str|int|len|dict|list|filter|map|update|save|create|delete|JsonResponse|Response|HttpResponse)$/.test(n)) continue;
    const re = py ? new RegExp('^\\s*(?:async\\s+)?def\\s+' + n + '\\s*\\(') : new RegExp('^\\s*(?:export\\s+)?(?:async\\s+)?function\\s+' + n + '\\s*\\(|^\\s*(?:const|let)\\s+' + n + '\\s*=\\s*(?:async\\s*)?\\(');
    const i = ls.findIndex((ln) => re.test(ln));
    if (i >= 0 && !body.includes(ls[i])) extra += '\n' + block(ls, i, py);
  }
  return body + extra;
}

function provider(t) {
  if (/stripe|checkout\.session|payment_intent\.|invoice\.paid|Stripe-Signature/i.test(t)) return 'Stripe';
  if (/transaction_status|midtrans|signature_key/i.test(t)) return 'Midtrans';
  if (/xendit|x-callback-token/i.test(t)) return 'Xendit';
  if (/\bdoku\b/i.test(t)) return 'DOKU';
  if (/paypal|PAYMENT\.CAPTURE|CHECKOUT\.ORDER|event_type/i.test(t)) return 'PayPal';
  if (/hub\.challenge|whatsapp/i.test(t)) return 'WhatsApp';
  return 'generic';
}

function sigOk(prov, t) {
  if (prov === 'Stripe') return /constructEvent|construct_event|webhooks\.construct|Stripe-Signature|stripe_signature|HTTP_STRIPE_SIGNATURE/i.test(t);
  if (prov === 'PayPal') return /verify-webhook-signature|verifyWebhookSignature|verify_webhook_signature|PAYPAL-TRANSMISSION-SIG|transmission_sig|WebhookEvent\.verify/i.test(t);
  return /signature|hmac|createHmac|compare_digest|timingSafeEqual|hash_equals|x-hub-signature|verify\w*\(|webhook_?secret|x-webhook-token|x-callback-token/i.test(t);
}

function stateCompared(t) {
  if (STATE_SQL.test(t)) return true;
  for (const m of t.matchAll(/\b(\w+)(?:\.status|\[[\x22\x27]status[\x22\x27]\]|\.get\(\s*[\x22\x27]status[\x22\x27]\s*\))\s*(?:===?|!==?|==|!=|\bin\b|\bnot\s+in\b)/g)) if (!EVENT_OBJ.test(m[1])) return true;
  for (const m of t.matchAll(/(?:===?|!==?|==|!=)\s*(\w+)\.status\b/g)) if (!EVENT_OBJ.test(m[1])) return true;
  return /if\s*\(?\s*(?:not\s+)?\w+\.(?:is_paid|paid|paid_at|isPaid|paidAt)\b|already/i.test(t);
}

function handlers(code) {
  const out = [];
  const pyUrlHooks = new Set();
  for (const f of code) {
    if (!f.rel.endsWith('.py')) continue;
    for (const m of f.text.matchAll(/(?:path|re_path|url)\(\s*r?[\x22\x27]([^\x22\x27]*)[\x22\x27]\s*,\s*(?:[\w.]+\.)?(\w+)/g)) if (HOOK_PATH.test(m[1])) pyUrlHooks.add(m[2]);
  }
  for (const f of code) {
    const py = f.rel.endsWith('.py');
    const ls = f.text.split('\n');
    for (let i = 0; i < ls.length; i++) {
      const ln = ls[i];
      let label = null;
      const ex = /\b(?:app|router|api|server|r|fastify)\.(post|all|put)\(\s*[\x22\x27\x60]([^\x22\x27\x60]+)/.exec(ln);
      if (ex && HOOK_PATH.test(ex[2])) label = ex[1].toUpperCase() + ' ' + ex[2];
      const nx = /export\s+(?:async\s+)?function\s+POST\b/.exec(ln);
      if (!label && nx && HOOK_PATH.test(f.rel)) label = 'POST ' + f.rel;
      if (!label && py) {
        const fl = /@\w+\.(?:route|post)\(\s*[\x22\x27]([^\x22\x27]+)/.exec(ln);
        if (fl && HOOK_PATH.test(fl[1])) { let j = i + 1; while (j < ls.length && !/^\s*(?:async\s+)?def\s/.test(ls[j])) j++; if (j < ls.length) { label = 'POST ' + fl[1]; i = j; } }
        const d = /^\s*(?:async\s+)?def\s+(\w+)\s*\(\s*(?:self\s*,\s*)?request\b/.exec(ls[i]);
        if (!label && d && (pyUrlHooks.has(d[1]) || /webhook|notification|callback|ipn/i.test(d[1]))) label = 'view ' + d[1] + '()';
      }
      if (!label) continue;
      const body = block(ls, i, py);
      if (!/req\.body|request\.(?:body|data|json|POST|get_json|form)|req\.json\(\)|request\.json\(\)|json\.loads|await\s+req\.text\(\)|rawBody/i.test(body)) continue;
      out.push({ rel: f.rel, line: i + 1, label, body, full: withCallees(body, f.text, py), file: f.text, py });
    }
  }
  return out;
}

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const code = textFiles(root).filter((f) => CODE.test(f.rel) && !isHelperFile(f.rel, f.text) && !/(^|\/)(tests?|__tests__)\//.test(f.rel) && !/\.(test|spec)\./.test(f.rel));
  const hs = handlers(code);
  const projectText = code.map((f) => f.text).join('\n');
  const left = [];
  for (const h of hs) {
    const t = h.full;
    const prov = provider(t + '\n' + h.label);
    const where = h.label + ' (' + prov + ')';
    const sets = new Set();
    for (const m of t.matchAll(SET_STATUS)) sets.add((m[1] || m[2] || m[3] || m[4] || '').toLowerCase());
    sets.delete('');
    const fromEvent = SET_FROM_EVENT.test(t);
    const changesState = sets.size > 0 || fromEvent || /markPaid|mark_paid|fulfil|fulfill|\.paid_at|paid_at\s*=|setPaid|activate/i.test(t);
    const compared = stateCompared(t);
    const idemp = IDEMP.test(t);
    const time = TIME.test(t);
    const refetch = REFETCH.test(t) || (prov === 'Midtrans' && /\/v2\/[^\x22\x27\n]*\/status|\.transactions?\.status\(|Transaction\.status\(/i.test(projectText));

    if (['Midtrans', 'Xendit', 'DOKU', 'WhatsApp'].includes(prov)) left.push(prov);
    else if (!sigOk(prov, t)) {
      findings.push({ sev: prov === 'generic' ? 'HIGH' : 'CRITICAL', file: h.rel, line: h.line, what: where + ' acts on the request body with no signature check: anyone can post a fake "paid" event',
        fix: prov === 'Stripe' ? 'Verify with stripe.webhooks.constructEvent(rawBody, the Stripe-Signature header, the endpoint secret) on the raw body (express.raw for this route), and reject on failure.'
          : prov === 'PayPal' ? 'Verify each event with PayPal\x27s verify-webhook-signature API (transmission id, time, cert url, signature and your webhook id) before acting.'
            : 'Sign webhooks with a shared secret (HMAC-SHA256 of the raw body), compare with a constant-time compare, and reject unsigned or stale requests.' });
    }
    if (!changesState) continue;
    if (!idemp) {
      findings.push({ sev: compared ? 'LOW' : 'MEDIUM', file: h.rel, line: h.line, what: where + ' stores no event id and has no unique check: a retried or duplicated event runs the side effects again (points, payouts, emails, stock)',
        fix: 'Save each provider event id in a table with a unique constraint before doing the work (insert first; on a duplicate-key error answer 200 and stop), inside the same transaction as the status change.' });
    }
    const multi = [...sets].some((x) => !/^(paid|settlement|success|succeeded|completed|complete|active|lunas|capture|captured|confirmed)$/.test(x)) || fromEvent;
    if (!compared) {
      findings.push({ sev: multi ? 'HIGH' : 'MEDIUM', file: h.rel, line: h.line,
        what: where + ' sets the status' + (sets.size ? ' (' + [...sets].slice(0, 5).join(', ') + ')' : '') + ' from the event without comparing the current state: ' + (multi ? 'a late "expired", "pending" or "cancelled" event overwrites "paid"' : 'a delayed event can flip a refunded or cancelled order back to paid'),
        fix: 'Allow only forward moves: define the order of statuses (pending < paid < refunded) and update with a condition on the current status (UPDATE ... WHERE id = ? AND status IN (...), or select_for_update and compare), ignoring events that would move backwards.' });
    }
    if (!time && !refetch) {
      findings.push({ sev: compared ? 'LOW' : 'MEDIUM', file: h.rel, line: h.line, what: where + ' trusts the event body as the latest truth: no event time is compared and the status is not fetched again from the provider',
        fix: 'Fetch the current object from the provider API before acting (for example retrieve the session or payment intent, or call the provider status endpoint), or store the event time and ignore events older than the last one applied.' });
    }
  }
  if (!hs.length) notes.push('No webhook or callback handler found (POST routes with webhook, hook, callback, notification or ipn in the path). If payments arrive another way, check that path by hand.');
  else notes.push(hs.length + ' webhook handler(s) checked. Prove the result with the replay test in references/extras/webhook-order.md: shuffled, duplicated and delayed events against a sandbox copy.');
  if (left.length) notes.push('Signature checks for ' + [...new Set(left)].join(', ') + ' are reported by id-pack; run it too.');
  return { title: 'Webhook ordering and replays', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
