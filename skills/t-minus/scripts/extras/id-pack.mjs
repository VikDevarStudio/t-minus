// id-pack: Indonesian payment gateway webhooks (Midtrans, Xendit, DOKU), WhatsApp
// integrations, Rupiah amounts and KTP/NIK handling. Static, read-only lead finder.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt, walk } from './_lib.mjs';

export const meta = {
  name: 'id-pack',
  idea: '#11 #78 #79',
  kind: 'static',
  summary: 'Indonesia pack: Midtrans/Xendit/DOKU webhooks, WhatsApp, Rupiah amounts, KTP/NIK exposure',
  usage: 'node tminus.mjs id-pack <project-dir> [--json]',
};

const CODE_EXT = new Set(['.py', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.php', '.rb', '.go']);
const TPL_EXT = new Set(['.html', '.htm', '.ejs', '.hbs', '.njk', '.jinja', '.j2', '.vue', '.svelte', '.astro', '.jsx', '.tsx']);

const READS_REQUEST = /request\.body|request\.data\b|request\.POST|req\.body|await\s+req(?:uest)?\.(?:json|text)\(|request\.get_json|request\.json\b|json\.loads\(\s*request|\$_POST|php:\/\/input|c\.Bind|ShouldBindJSON/;
const CONST_TIME = /compare_digest|timingSafeEqual|hash_equals|ConstantTimeCompare|secure_compare|constantTimeEqual/;
const MIDTRANS_STATUS_API = /api(?:\.sandbox)?\.midtrans\.com\/v2|\/v2\/[^\x27\x22\x60\s]*\/status|transactions\.(?:status|notification)\s*\(|transaction\.(?:status|notification)\s*\(|\.notification\(\s*\w+\s*\)|getStatus|get_status/;
const AMOUNT_WORD = '(?:amount|total|price|harga|gross|fee|biaya|discount|diskon|deposit|balance|saldo|subtotal|nominal|payout)';

// Skip t-minus helper files themselves (they contain these patterns as rules).
function isHelperFile(rel, text) {
  return /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta');
}

function lines(text) { return text.split('\n'); }

function findLine(text, re) {
  const m = re.exec(text);
  return m ? lineOf(text, m.index) : 0;
}

export async function scan(root) {
  const findings = [];
  const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const all = textFiles(root, (rel) => {
    const ext = path.extname(rel).toLowerCase();
    return CODE_EXT.has(ext) || TPL_EXT.has(ext);
  }).filter((f) => !isHelperFile(f.rel, f.text));
  const code = all.filter((f) => CODE_EXT.has(path.extname(f.rel).toLowerCase()));
  const projectText = code.map((f) => f.text).join('\n');

  const uses = {
    midtrans: /midtrans|signature_key|transaction_status/i.test(projectText),
    xendit: /xendit|x-callback-token/i.test(projectText),
    doku: /\bdoku\b|api(?:-sandbox)?\.doku\.com/i.test(projectText),
    waCloud: /hub\.verify_token|hub\.challenge|hub_challenge|x-hub-signature|graph\.facebook\.com\/v[\d.]+\/\w+\/messages|whatsapp_business_account/i.test(projectText),
    whatsapp: /whatsapp|wa\.me|fonnte|wablas|graph\.facebook\.com/i.test(projectText),
  };
  const indonesian = uses.midtrans || uses.xendit || uses.doku || /\bIDR\b|rupiah|\bRp\s?\d|\bNIK\b|\bKTP\b/i.test(projectText);
  const statusApiAnywhere = MIDTRANS_STATUS_API.test(projectText);

  // ---- Midtrans notification handlers
  for (const { rel, text } of code) {
    if (!/transaction_status/.test(text) || !READS_REQUEST.test(text)) continue;
    // a handler reads the incoming notification and acts on transaction_status
    const L = findLine(text, /transaction_status/);
    let hasSig = /signature_key/.test(text);
    if (!hasSig) {
      add('CRITICAL', rel, L, 'Midtrans notification handler acts on transaction_status with no signature_key check: anyone can POST a fake \x22settlement\x22',
        'Compute SHA512(order_id + status_code + gross_amount + ServerKey), compare in constant time, reject on mismatch or missing field.');
    } else {
      const opt = /if\s*\(?\s*[\x27\x22]signature_key[\x27\x22]\s+in\s+\w+\s+and|if\s*\(?\s*\w+(?:\.get\(\s*[\x27\x22]signature_key[\x27\x22]\s*\)|\[[\x27\x22]signature_key[\x27\x22]\]|\.signature_key)\s*(?:and|&&)|signature_key[\x27\x22]?\s*\)?\s*&&\s*!|\.signature_key\s*&&/.exec(text);
      if (opt) {
        hasSig = false; // optional check counts as no check for the status rule below
        add('CRITICAL', rel, lineOf(text, opt.index), ('Signature is only checked when the notification includes signature_key: a forged notification without that field is accepted (\x22' + (excerpt(opt[0], 60)) + '\x22)'),
          'Reject the request when signature_key is missing; never make the check conditional on the attacker-controlled body.');
      }
      if (!CONST_TIME.test(text)) {
        const cmp = /(?:hexdigest\(\)|digest\([\x27\x22]hex[\x27\x22]\)|sig\w*|signature\w*|expected\w*|hash\w*)\s*(?:===?|!==?)\s*[\w.[\]\x27\x22()]*signature/i.exec(text)
          || /signature_key[\x27\x22\]\)]*\s*(?:===?|!==?)/i.exec(text);
        if (cmp) add('MEDIUM', rel, lineOf(text, cmp.index), ('Signature compared with ' + (/!/.test(cmp[0]) ? '!=' : '==') + ' instead of a constant-time compare'),
          'Use hmac.compare_digest (Python), crypto.timingSafeEqual (Node) or hash_equals (PHP).');
      }
    }
    if (!MIDTRANS_STATUS_API.test(text) && !statusApiAnywhere) {
      add(hasSig ? 'MEDIUM' : 'HIGH', rel, L, 'Payment status is taken from the notification body; no Midtrans Get Status API call found before fulfilling',
        'Call GET /v2/{order_id}/status (or the SDK notification/status helper) with the server key and fulfil from that answer.');
    }
    const pend = lines(text).findIndex((ln) => /[\x27\x22]pending[\x27\x22]/.test(ln) && /[\x27\x22](?:settlement|capture)[\x27\x22]/.test(ln));
    if (pend >= 0) {
      add('HIGH', rel, pend + 1, ('\x22pending\x22 is grouped with paid statuses: an unpaid order is fulfilled (' + (excerpt(lines(text)[pend], 70)) + ')'),
        'Fulfil only on settlement, or capture with fraud_status accept. Treat pending as waiting.');
    } else {
      const eqPend = /(?:transaction_status|status)\s*(?:===?|in)\s*\(?\s*[\x27\x22]pending[\x27\x22][\s\S]{0,160}?(?:paid|fulfil|lunas|complete|success)/i.exec(text);
      if (eqPend) add('HIGH', rel, lineOf(text, eqPend.index), 'Order looks marked paid/fulfilled on transaction_status \x22pending\x22', 'Fulfil only on settlement, or capture with fraud_status accept.');
    }
    if (/\.objects\.create\(|\.create\(\{|INSERT\s+INTO|\.insert\(|\.save\(/.test(text)
      && !/already|idempot|get_or_create|processed|select_for_update|ON CONFLICT|upsert|\.status\s*(?:===?|!==?|in)\s*\(?[\x27\x22](?:paid|settlement|pending|lunas)[\x27\x22]/i.test(text)) {
      add('MEDIUM', rel, L, 'Notification handler is not idempotent: no \x22already paid / already processed\x22 check, so Midtrans retries or a replay repeat the fulfilment',
        'Before fulfilling, check the order is still unpaid inside a transaction (or store processed notification ids) and return 200 for repeats.');
    }
    if (/[\x27\x22]capture[\x27\x22]/.test(text) && !/fraud_status/.test(text)) {
      add('MEDIUM', rel, findLine(text, /[\x27\x22]capture[\x27\x22]/), 'Handles \x22capture\x22 and never reads fraud_status (card payments can be captured with fraud_status challenge/deny)',
        'Treat capture as paid only when fraud_status is accept.');
    }
    const missing = ['deny', 'cancel', 'expire', 'refund'].filter((s) => !new RegExp(('[\x27\x22]' + s + '[\x27\x22]')).test(text));
    if (missing.length) add('LOW', rel, L, ('transaction_status values not handled: ' + (missing.join(', '))), 'Handle every status so expired, cancelled and refunded orders release stock and access.');
  }

  // ---- Xendit and DOKU callbacks
  for (const { rel, text } of code) {
    if (/xendit/i.test(text) && READS_REQUEST.test(text) && /callback|webhook|invoice|status/i.test(text) && /[\x27\x22\x60](?:PAID|SETTLED|COMPLETED|SUCCEEDED)[\x27\x22\x60]|\.status\b/.test(text)) {
      if (!/x-callback-token|x_callback_token|HTTP_X_CALLBACK_TOKEN|callback[_-]?token/i.test(text)) {
        add('CRITICAL', rel, findLine(text, /xendit/i), 'Xendit callback handler with no x-callback-token check', 'Compare the x-callback-token header to your verification token (constant time) and reject on mismatch.');
      } else if (!CONST_TIME.test(text)) {
        const m = /callback[_-]?token\w*[\x27\x22\])]*\s*(?:===?|!==?)|(?:===?|!==?)\s*[\w.[\]\x27\x22()]*callback[_-]?token/i.exec(text);
        if (m) add('MEDIUM', rel, lineOf(text, m.index), 'x-callback-token compared with == instead of a constant-time compare', 'Use hmac.compare_digest / crypto.timingSafeEqual.');
      }
    }
    if (/\bdoku\b/i.test(text) && READS_REQUEST.test(text) && /notif|callback|webhook/i.test(text)) {
      if (!/signature/i.test(text)) {
        add('CRITICAL', rel, findLine(text, /\bdoku\b/i), 'DOKU notification handler with no Signature header check', 'Rebuild the HMAC-SHA256 signature from Client-Id, Request-Id, Request-Timestamp, Request-Target and the body digest; compare in constant time.');
      }
    }
  }

  // ---- WhatsApp Cloud API webhook
  for (const { rel, text } of code) {
    const inbound = /hub\.challenge|hub_challenge|hub\.verify_token|whatsapp_business_account|[\x27\x22]messages[\x27\x22]\s*\]|\.entry\b[\s\S]{0,80}changes/i.test(text) && READS_REQUEST.test(text);
    if (!inbound || !/whatsapp|hub\.|messages/i.test(text)) continue;
    if (!/x-hub-signature-256|HTTP_X_HUB_SIGNATURE_256|x-hub-signature/i.test(text)) {
      add('HIGH', rel, findLine(text, /hub\.challenge|hub_challenge|entry/i), 'WhatsApp webhook receives POSTs with no X-Hub-Signature-256 check: anyone can inject fake inbound messages',
        'HMAC-SHA256 the raw body with the app secret, compare to the X-Hub-Signature-256 header in constant time, reject on mismatch.');
    } else if (!CONST_TIME.test(text)) {
      add('MEDIUM', rel, findLine(text, /x-hub-signature/i), 'X-Hub-Signature-256 present but no constant-time compare found', 'Use hmac.compare_digest / crypto.timingSafeEqual on the raw body HMAC.');
    }
  }

  // ---- OTP over WhatsApp: send limits
  for (const { rel, text } of code) {
    if (!/otp/i.test(text) || !/whatsapp|send_wa|sendWa|wa_send|fonnte|wablas|graph\.facebook\.com|send_sms|sendSms/i.test(text) || !READS_REQUEST.test(text)) continue;
    let L = findLine(text, /otp/i);
    const limiter = /rate.?limit|throttle|ratelimit|cache\.(?:get|incr|add)|redis\.(?:incr|get)|\.incr\(|express-rate-limit|limiter/i.test(text);
    if (!limiter) {
      add('HIGH', rel, L, 'OTP is sent over WhatsApp/SMS with no send limit seen (cost and spam to any number)', 'Limit sends per phone number and per IP (for example 3 per number per 15 minutes), with a cool-down between resends.');
      continue;
    }
    const keyLines = lines(text).filter((ln) => /otp/i.test(ln) && /key|limit|cache|redis/i.test(ln));
    const perPhone = keyLines.some((ln) => /phone|number|msisdn|nomor|\bto\b|recipient/i.test(ln));
    const perIp = keyLines.some((ln) => /\bip\b|addr|client_ip|_ip\b|-ip/i.test(ln));
    const ipIdx = lines(text).findIndex((ln) => /otp/i.test(ln) && /key|limit|cache|redis/i.test(ln) && /\bip\b|addr|client_ip|_ip\b|-ip/i.test(ln));
    if (ipIdx >= 0) L = ipIdx + 1;
    if (perIp && !perPhone) {
      add('MEDIUM', rel, L, 'OTP send limit is keyed on the IP only: one number can still be flooded from many IPs (and X-Forwarded-For is easy to fake)',
        'Add a per-number limit next to the per-IP one; read the client IP only from a trusted proxy header.');
    }
  }

  // ---- Hard-coded keys and sandbox hosts
  const KEY_RES = [
    [/[\x27\x22\x60](Mid-server-[A-Za-z0-9_-]{8,})[\x27\x22\x60]/, 'CRITICAL', 'Midtrans production server key in source'],
    [/[\x27\x22\x60](SB-Mid-server-[A-Za-z0-9_-]{8,})[\x27\x22\x60]/, 'HIGH', 'Midtrans sandbox server key in source (it signs notifications; production keys tend to follow the same path)'],
    [/[\x27\x22\x60](xnd_production_[A-Za-z0-9]{10,})[\x27\x22\x60]/, 'CRITICAL', 'Xendit production secret key in source'],
    [/[\x27\x22\x60](xnd_development_[A-Za-z0-9]{10,})[\x27\x22\x60]/, 'HIGH', 'Xendit development secret key in source'],
  ];
  for (const { rel, text } of code) {
    for (const [re, sev, what] of KEY_RES) {
      const m = re.exec(text);
      if (m) add(sev, rel, lineOf(text, m.index), ('' + what + ' (' + (m[1].slice(0, 12)) + '...)'), 'Read keys from the environment with no default; rotate any key that was committed.');
    }
    const sb = /(?:app|api)\.sandbox\.midtrans\.com|api-sandbox\.doku\.com|sandbox\.doku\.com/.exec(text);
    if (sb) {
      const hasProd = /(?:app|api)\.midtrans\.com|api\.doku\.com/.test(text) || /is_?production|isProduction|IS_PRODUCTION/i.test(text);
      if (!hasProd) add('MEDIUM', rel, lineOf(text, sb.index), ('Only a sandbox host is configured (' + (sb[0]) + '): production payments would go to the sandbox'), 'Switch host by an environment flag and check it is set in production.');
      else notes.push(('' + rel + ':' + (lineOf(text, sb.index)) + ' sandbox and production hosts both present; check the production flag is set in the deployed environment.'));
    }
  }

  // ---- Rupiah amounts as floats
  if (indonesian) {
    const reFloatField = new RegExp(('\\b(\\w*' + AMOUNT_WORD + '\\w*)\\s*=\\s*models\\.(?:FloatField)'), 'i');
    const reFloatCast = new RegExp(('(?:\\bfloat|parseFloat|Number\\.parseFloat)\\(\\s*[\\w.\\[\\]\x27\x22]*' + AMOUNT_WORD), 'i');
    const reSqlReal = new RegExp(('\\b(\\w*' + AMOUNT_WORD + '\\w*)\\s+(?:REAL|FLOAT|DOUBLE)\\b'), 'i');
    for (const { rel, text } of code) {
      const ls = lines(text);
      ls.forEach((ln, i) => {
        let m;
        if ((m = reFloatField.exec(ln))) add('MEDIUM', rel, i + 1, ('Money field ' + (m[1]) + ' is a FloatField: Rupiah amounts drift (e.g. 0.1 + 0.2) and gateways reject decimals'), 'Store Rupiah as an integer (IntegerField/BigIntegerField) and round once, on the server.');
        else if ((m = reFloatCast.exec(ln))) add('MEDIUM', rel, i + 1, ('Amount parsed as a float: ' + (excerpt(ln, 70))), 'Parse to an integer and validate it; better, compute the amount on the server and ignore any amount from the client.');
        else if ((m = reSqlReal.exec(ln))) add('LOW', rel, i + 1, ('Money column ' + (m[1]) + ' stored as REAL/FLOAT'), 'Use INTEGER for Rupiah.');
      });
    }
  }

  // ---- KTP / NIK storage and exposure
  const ID_WORD = /ktp|\bnik\b|id_?card|identity_?(?:card|doc|photo)|kyc|selfie/i;
  const djangoMediaServed = code.some((f) => /django\.views\.static\s+import\s+serve|views\.static\.serve/.test(f.text) && /MEDIA_ROOT/.test(f.text))
    || code.some((f) => /static\(\s*settings\.MEDIA_URL/.test(f.text));
  const djangoMediaCond = code.some((f) => /if\s+settings\.DEBUG[\s\S]{0,120}static\(\s*settings\.MEDIA_URL/.test(f.text));
  for (const { rel, text } of code) {
    if (/(^|\/)migrations\//.test(rel)) continue; // models are checked, not their migrations
    const ls = lines(text);
    ls.forEach((ln, i) => {
      // Django file fields for ID documents
      if (/models\.(?:File|Image)Field\(/.test(ln) && (ID_WORD.test(ln) || /upload_to\s*=\s*(\w+)/.test(ln) && ID_WORD.test(ln.split('=')[0]))) {
        let fnUpload = /upload_to\s*=\s*([A-Za-z_]\w*)\s*[,)]/.exec(ln);
        let predictable = '';
        if (fnUpload) {
          const fm = new RegExp(('def\\s+' + (fnUpload[1]) + '\\s*\\([\\s\\S]{0,300}?return\\s+([^\\n]+)')).exec(text);
          if (fm && /\{instance\.(?:pk|id)\}|%s|\.format\(/.test(fm[1]) && !/uuid|token|secrets|random/i.test(fm[1])) predictable = (' File names are predictable (' + (excerpt(fm[1], 50)) + '), so URLs can be guessed.');
        }
        if (djangoMediaServed) {
          add(djangoMediaCond ? 'HIGH' : 'CRITICAL', rel, i + 1, ('ID document upload (' + (excerpt(ln.trim(), 60)) + ') is stored under MEDIA_ROOT, which the URL config serves to anyone.' + predictable),
            'Store ID photos in private storage (outside MEDIA_ROOT or a private bucket) and serve them only through a view that checks the user and logs access.');
        } else {
          add('MEDIUM', rel, i + 1, ('ID document upload field (' + (excerpt(ln.trim(), 60)) + '): check where files land and who can fetch them.' + predictable),
            'Private storage, short-lived signed URLs, access checks, encryption at rest, and a deletion schedule.');
        }
      }
      // Express / Node: static serving of an uploads folder that holds ID docs
      if (/express\.static\(\s*[^)]*(?:upload|media|ktp|kyc)/i.test(ln) && ID_WORD.test(text)) {
        add('HIGH', rel, i + 1, ('Uploads folder served publicly (' + (excerpt(ln.trim(), 60)) + ') in a file that also handles ID documents'), 'Serve ID documents through an authenticated route, not express.static.');
      }
      // NIK in a plain model field or column
      if (/\bnik\b\s*=\s*models\.CharField|\bnik\b\s+(?:VARCHAR|TEXT|CHAR)/i.test(ln)) {
        add('LOW', rel, i + 1, 'NIK stored as plain text (high-risk ID data: protected population data, covered by UU PDP)', 'Collect it only if needed, encrypt at rest, mask it in lists, and limit who can see it.');
      }
    });
  }
  // ID images committed in the repo
  const idImgs = walk(root).filter((r) => /(^|\/)(?:ktp|kyc|id_?cards?|identity)\/[^/]+\.(?:jpe?g|png|webp|pdf|heic)$/i.test(r));
  if (idImgs.length) add('HIGH', idImgs[0], 0, ('' + idImgs.length + ' ID document file(s) are inside the project folder (e.g. ' + (idImgs[0]) + ')'), 'Remove them from the repo and its history, keep uploads outside the code folder, and check they are not in the deploy image.');

  // ---- Phone numbers in responses (leads)
  for (const { rel, text } of all) {
    const ls = lines(text);
    ls.forEach((ln, i) => {
      if (/source\s*=\s*[\x27\x22][\w.]*\.phone[\x27\x22]/.test(ln) || /\bfields\s*=\s*\[[^\]]*[\x27\x22](?:phone|phone_number|no_hp|whatsapp)[\x27\x22]/.test(ln)) {
        add('LOW', rel, i + 1, ('API serializer exposes a phone number (' + (excerpt(ln.trim(), 60)) + '): lead, check every endpoint using it is limited to people who should see it'), 'Drop the phone field or mask it for anyone but the owner.');
      } else if (/(?:res\.json|res\.send|JsonResponse|Response|jsonify)\s*\([^;]*(?:\bphone\b|no_hp|whatsapp_number)/.test(ln) && !/\.json\(\s*\{\s*(?:error|detail|message)/.test(ln)) {
        add('LOW', rel, i + 1, ('Response includes a phone number: ' + (excerpt(ln.trim(), 70)) + ' (lead)'), 'Return phone numbers only to their owner or a party that needs them.');
      } else if (TPL_EXT.has(path.extname(rel).toLowerCase()) && /\{\{[^}]*\.(?:phone|nik)\b[^}]*\}\}/.test(ln)
        && !/\{\{[^}]*\.(?:phone|nik)\b/.exec(ln)[0].match(/(?:^|[\s{|:(])(?:request\.)?user\.(?:phone|nik)\b/)) {
        add('LOW', rel, i + 1, ('Template shows a phone number or NIK: ' + (excerpt(ln.trim(), 70)) + ' (lead: check the page needs login and is scoped to the right user)'), 'Require login and an ownership check on the view; mask the value where possible.');
      }
    });
  }

  const seenIn = code.filter((f) => /midtrans|xendit|\bdoku\b/i.test(f.text)).map((f) => f.rel).slice(0, 4).join(', ');
  if (uses.midtrans || uses.xendit || uses.doku) notes.push(('Gateways seen: ' + (['midtrans', 'xendit', 'doku'].filter((g) => uses[g]).join(', ')) + ' (in ' + seenIn + '). If the app takes payments through them, also test for real: forge a notification with a bad or missing signature against the running app and check the database did not change.'));
  if (uses.whatsapp && !uses.waCloud) notes.push('WhatsApp is used for outbound messages only (no Cloud API webhook found). Check template/opt-in rules and per-number send limits by hand.');
  if (!uses.midtrans && !uses.xendit && !uses.doku && !uses.whatsapp && !indonesian) notes.push('No Indonesian gateway, WhatsApp integration or Rupiah/KTP data found; the pack likely does not apply.');
  return { title: 'id-pack (Indonesia: payments, WhatsApp, KTP/NIK)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write(('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
