// silent-fail: the silent failure hunt. Static, read-only lead finder.
// Finds places where a failure disappears: empty catch/except, catch that only logs,
// unawaited sends, webhooks that answer 200 after failing, jobs with no error handling,
// "ok" replies after an error, send results nobody checks, success shown before the reply is read.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'silent-fail',
  idea: '#164',
  kind: 'static',
  summary: 'Silent failures: empty catch/except, log-only catch, unawaited sends, webhooks that 200 on failure, unchecked send results',
  usage: 'node tminus.mjs silent-fail <project-dir> [--json]',
};

const JS_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue', '.svelte']);
const SKIP_FILE = /(^|\/)(tests?|__tests__|spec|migrations|fixtures|e2e|mocks?|__mocks__)\/|\.(test|spec)\.\w+$|\.min\.js$/;
const isHelper = (rel, text) => /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta');
const SEND = /\b(?:send\w*|\w*[Mm]ail\w*|notify\w*|\w*[Ss]ms\w*|\w*[Ww]hats[Aa]pp\w*|dispatch\w*|deliver\w*|publish\w*|enqueue|trigger\w*Webhook|post\w*Webhook)/;
const OPTIONAL_TRY = /JSON\.parse|\.json\(\)|\.text\(\)|localStorage|sessionStorage|parseInt|parseFloat|decodeURI|new URL\(|unlinkSync|unlink\(|rmSync|mkdirSync|\.close\(|statSync|existsSync|readdirSync|require\(|import\(|navigator\.|clipboard|structuredClone|Notification\./;
// ---------- small parsers (strings and comments skipped) ----------
function matchEnd(text, open) {
  // open: index of ( { or [ ; returns index of its partner, or -1
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const stack = [pairs[text[open]]];
  for (let i = open + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '\x22' || c === "\x27" || c === '\x60') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? text.length : e + 1; continue; }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack[stack.length - 1]) { stack.pop(); if (!stack.length) return i; }
  }
  return -1;
}
function splitTop(s) {
  const out = []; let depth = 0; let cur = ''; let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') { cur += s[++i] || ''; } else if (c === q) q = null; continue; }
    if (c === '\x22' || c === "\x27" || c === '\x60') { q = c; cur += c; continue; }
    if ('({['.includes(c)) depth++;
    if (')}]'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function pyBody(ls, start) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length;
  const out = [ls[start]];
  for (let i = start + 1; i < ls.length; i++) {
    const ln = ls[i];
    if (ln.trim() && (ln.match(/^\s*/) || [''])[0].length <= indent && !/^\s*[)\]}]/.test(ln)) break;
    out.push(ln);
  }
  return out;
}

// Express-style routes: { rel, line, method, path, mids, body, bodyStart }
function jsRoutes(rel, text) {
  const out = [];
  const re = /\b(?:app|router|server|api|\w+Router|\w+App)\.(get|post|put|patch|delete|all)\(\s*([\x27\x22\x60])([^\x27\x22\x60]+)\2/g;
  let m;
  while ((m = re.exec(text))) {
    const open = text.indexOf('(', m.index + m[0].indexOf('('));
    const end = matchEnd(text, open);
    if (end < 0) continue;
    const parts = splitTop(text.slice(open + 1, end));
    const handler = parts[parts.length - 1] || '';
    let body = handler; let bodyStart = text.indexOf(handler, open);
    if (/^[\w.]+$/.test(handler)) {
      const name = handler.split('.').pop();
      const d = new RegExp(('(?:function\\s+' + name + '\\s*\\(|(?:const|let|var)\\s+' + name + '\\s*=)')).exec(text);
      if (d) { const b = text.indexOf('{', d.index); const e = matchEnd(text, b); if (e > 0) { body = text.slice(d.index, e + 1); bodyStart = d.index; } }
    }
    out.push({ rel, line: lineOf(text, m.index), method: m[1].toUpperCase(), path: m[3], mids: parts.slice(1, -1), body, bodyStart });
  }
  // Next.js app router and pages/api
  if (/(^|\/)app\/.*route\.(t|j)sx?$/.test(rel)) {
    const r2 = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/g;
    while ((m = r2.exec(text))) {
      const b = text.indexOf('{', m.index); const e = matchEnd(text, b);
      if (e > 0) out.push({ rel, line: lineOf(text, m.index), method: m[1], path: '/' + rel.replace(/^.*?app\//, '').replace(/\/route\.\w+$/, ''), mids: [], body: text.slice(m.index, e + 1), bodyStart: m.index });
    }
  }
  return out;
}


function catchBlocks(text) {
  // JS try/catch: [{ index, tryBody, param, body, end }]
  const out = [];
  const re = /\bcatch\s*(\(\s*([\w$]*)[^)]*\))?\s*\{/g;
  let m;
  while ((m = re.exec(text))) {
    const open = m.index + m[0].length - 1;
    const end = matchEnd(text, open);
    if (end < 0) continue;
    // the try block right before
    let tryBody = '';
    const tIdx = text.lastIndexOf('try', m.index);
    if (tIdx >= 0) { const tb = text.indexOf('{', tIdx); const te = tb >= 0 ? matchEnd(text, tb) : -1; if (te > 0 && te < m.index && /^\s*$/.test(text.slice(te + 1, m.index))) tryBody = text.slice(tb, te + 1); }
    out.push({ index: m.index, param: m[2] || '', body: text.slice(open + 1, end), tryBody, end });
  }
  return out;
}

function onlyLogs(body) {
  const stmts = body.split(/;|\n/).map((s) => s.trim()).filter(Boolean);
  return stmts.length > 0 && stmts.every((s) => /^(?:console\.(?:log|error|warn|info|debug)|logger\.\w+|log\.\w+|debug)\(/.test(s) || /^[)}\],]+$/.test(s) || /^[\x27\x22\x60]/.test(s));
}

function inRoute(routes, rel, absIdx) {
  return routes.find((r) => r.rel === rel && absIdx >= r.bodyStart && absIdx < r.bodyStart + r.body.length);
}

export async function scan(root) {
  const findings = [];
  const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root, (rel) => (JS_EXT.has(path.extname(rel).toLowerCase()) || rel.endsWith('.py') || /\.(html|htm|ejs)$/.test(rel)) && !SKIP_FILE.test(rel))
    .filter((f) => !isHelper(f.rel, f.text));
  const jsFiles = files.filter((f) => JS_EXT.has(path.extname(f.rel)) || /\.(html|htm|ejs)$/.test(f.rel));
  const pyFiles = files.filter((f) => f.rel.endsWith('.py'));
  const routes = jsFiles.filter((f) => JS_EXT.has(path.extname(f.rel))).flatMap((f) => jsRoutes(f.rel, f.text));
  const isApp = routes.length > 0 || pyFiles.some((f) => /urlpatterns|@\w+\.route\(|api_view|APIRouter|celery|shared_task/.test(f.text)) || jsFiles.some((f) => /\bfetch\(|axios|XMLHttpRequest/.test(f.text) && /(^|\/)(public|static|src|app|pages|components)\//.test(f.rel));
  if (!isApp) {
    notes.push('No server routes or client API calls found: this looks like a library or tool, so app-level silent failure rules were not applied.');
    return { title: 'silent-fail (silent failure hunt)', findings, notes };
  }

  // ---- placeholder senders: mail/SMS modules that only print
  const printOnly = new Map(); // rel -> [fn names]
  for (const { rel, text } of files) {
    if (!/(^|\/)[\w-]*(mail|sms|whatsapp|notif\w*|otp|messag\w*)[\w-]*\.(js|ts|mjs|cjs|py)$/i.test(rel)) continue;
    if (/require\(|import\s/.test(text) && /nodemailer|sendgrid|resend|mailgun|twilio|vonage|smtplib|django\.core\.mail|requests|httpx|fetch\(|axios|boto3|ses/i.test(text)) continue;
    const names = [];
    for (const m of text.matchAll(/(?:function\s+(\w+)\s*\(|^def\s+(\w+)\s*\(|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\()/gm)) {
      const n = m[1] || m[2] || m[3];
      if (/send|notify|deliver/i.test(n)) names.push(n);
    }
    if (names.length && /console\.log|print\(|logger\.(?:info|debug)/.test(text)) {
      printOnly.set(rel, names);
      add('MEDIUM', rel, 1, ('' + (names.join(', ')) + '() only prints the message to the server log; no email/SMS provider is called. Users never get these messages (welcome, password reset, invites...) and nobody is told.'),
        'Wire a real provider before launch, fail loudly (throw) when it is not configured in production, and show the user an error if sending fails.');
    }
  }

  // ---- JS rules
  for (const { rel, text } of jsFiles) {
    const client = /(^|\/)(public|static|src\/(?:components|pages|app)|components|pages)\//.test(rel) || /\.(html|htm|ejs|vue|svelte|jsx|tsx)$/.test(rel);
    for (const c of catchBlocks(text)) {
      const body = c.body.trim();
      const route = inRoute(routes, rel, c.index);
      const optional = OPTIONAL_TRY.test(c.tryBody) && c.tryBody.length < 400;
      if (!body || /^\/\/[^\n]*$|^\/\*[\s\S]*\*\/$/.test(body)) {
        add(optional ? 'LOW' : 'MEDIUM', rel, lineOf(text, c.index), ('Empty catch' + (optional ? ' around an optional step' : '') + ': if ' + (excerpt(c.tryBody.replace(/^\{|\}$/g, ''), 60) || 'the try block') + ' fails, nobody (user or owner) ever learns it.'),
          'Log it with context and report it to error tracking; if the user is waiting on it, tell them it failed.');
        continue;
      }
      if (onlyLogs(body)) {
        const after = route ? route.body.slice(c.end - route.bodyStart) : '';
        const okAfter = /res\.(?:json|send)\(\s*\{[^}]*\b(?:ok|success|sent|saved|done)\s*:\s*true|res\.(?:sendStatus|status)\(\s*20\d/.test(after.slice(0, 400));
        add(okAfter ? 'HIGH' : client ? 'LOW' : 'LOW', rel, lineOf(text, c.index),
          okAfter ? ('Catch only logs, then ' + route.method + ' ' + route.path + ' still answers success: the user is told it worked and the owner only has a console line.') : ('Catch only logs to the console' + (client ? ' in the browser (the owner never sees it, the user sees nothing)' : '') + ': no alert, no retry, no message to the user.'),
          okAfter ? 'Return an error status (500/502) with a plain message, and send the error to error tracking.' : 'Send it to error tracking (Sentry or similar) and show the user a clear message if their action failed.');
      }
      if (/res\.(?:json|send)\(\s*\{[^}]*\b(?:ok|success)\s*:\s*true/.test(body) || /res\.(?:sendStatus|status)\(\s*200/.test(body)) {
        add('HIGH', rel, lineOf(text, c.index), 'The catch block answers success ({ ok: true } / 200): the error is hidden from the user and the caller will not retry.', 'Answer with an error status and log the error with context.');
      }
    }
    // promise .catch that swallows
    for (const m of text.matchAll(/\.catch\(\s*(?:\(\s*\w*\s*\)|\w+)\s*=>\s*(?:\{\s*\}|null|undefined|false|\[\]|\{\s*\}\s*)\s*\)|\.catch\(\s*(?:noop|function\s*\(\)\s*\{\s*\})\s*\)/g)) {
      add('MEDIUM', rel, lineOf(text, m.index), ('Promise error swallowed (' + (excerpt(m[0], 40)) + '): the failure is dropped without a trace.'), 'Log and report the error; tell the user if their action failed.');
    }
    // fire-and-forget sends on the server (statement-level, no await/return/assignment/then/catch)
    if (!client) {
      const re = new RegExp(('^([ \\t]*)((?:[\\w$]+\\.)*(?:' + (SEND.source.replace(/^\\b/, '')) + '))\\s*\\('), 'gm');
      let m;
      while ((m = re.exec(text))) {
        const call = m[2];
        if (/^(?:res|response|reply|ctx|socket|ws|io|process|worker|port|channel)\./.test(call) || /^(?:sendStatus|sendFile|send)$/.test(call) || /\bres\.send/.test(call)) continue;
        if (/^\s*(?:function|async|def)\b/.test(text.slice(m.index, m.index + 20))) continue;
        const open = text.indexOf('(', m.index + m[1].length + call.length);
        const end = matchEnd(text, open);
        if (end < 0) continue;
        const tail = text.slice(end + 1, end + 30);
        if (/^\s*\.(?:then|catch|finally)\(/.test(tail)) continue;
        const prev = text.slice(Math.max(0, m.index - 2), m.index);
        if (/[=(,?:]\s*$/.test(prev)) continue;
        const route = inRoute(routes, rel, m.index);
        const placeholder = [...printOnly.values()].some((ns) => ns.includes(call.split('.').pop()));
        if (!route && !/setInterval|cron|schedule|queue|worker|job/i.test(rel + text.slice(Math.max(0, m.index - 400), m.index))) continue;
        add(placeholder ? 'LOW' : 'MEDIUM', rel, lineOf(text, m.index),
          ('' + call + '() is called without await, .catch or a result check' + (route ? (' in ' + route.method + ' ' + route.path) : '') + ': if it fails the request still succeeds, the user waits for a message that never comes, and the owner sees at most an unhandled-rejection line.'),
          'await it inside try/catch (or add .catch) and log + alert on failure; for slow sends, put them on a queue with retries and record the delivery status.');
      }
    }
    // awaited money/send call whose result is thrown away (server)
    if (!client) {
      for (const m of text.matchAll(/^[ \t]*await\s+((?:[\w$]+\.)*((?:charge|pay|capture|refund|transfer|payout|send)\w*))\s*\(/gim)) {
        if (/^(?:res|reply|ctx)\./.test(m[1])) continue;
        const d = new RegExp(('(?:function\\s+' + (m[2]) + '\\s*\\(|(?:const|let)\\s+' + (m[2]) + '\\s*=)')).exec(text);
        if (!d) continue;
        const b = text.indexOf('{', d.index); const e = b > 0 ? matchEnd(text, b) : -1;
        if (e < 0 || !/return\s+[{\w]/.test(text.slice(b, e))) continue;
        const route = inRoute(routes, rel, m.index);
        add('MEDIUM', rel, lineOf(text, m.index), ('await ' + (m[1]) + '() returns a result' + (/ok|status|success|error/.test(text.slice(b, e)) ? ' (with an ok/status field)' : '') + ' that is never checked' + (route ? (' in ' + route.method + ' ' + route.path) : '') + ': a declined or failed ' + (/send/i.test(m[2]) ? 'send' : 'payment') + ' is treated as success.'),
          'Check the result (ok/status) and stop with a clear error when it failed; log and alert the owner.');
      }
    }
    // success shown before the response is read (client)
    if (client) {
      for (const m of text.matchAll(/^[ \t]*await\s+([\w$.]+)\(([^\n]*)\);?[ \t]*\n((?:[^\n]*\n){0,2}?)[^\n]*\b(alert|toast(?:\.success)?|showToast|notify|setMessage|setStatus|flash)\(\s*[\x27\x22\x60]([^\x27\x22\x60]*)/gm)) {
        if (!/sent|success|saved|done|placed|berhasil|terkirim|thank|updated|deleted|created|check/i.test(m[5])) continue;
        if (/\bif\s*\(/.test(m[3])) continue;
        const helper = new RegExp(('(?:function\\s+' + (m[1].split('.').pop()) + '\\s*\\(|(?:const|let)\\s+' + (m[1].split('.').pop()) + '\\s*=)')).exec(text);
        if (helper && /if\s*\(\s*!\s*\w+\.ok\s*\)\s*throw|\.ok\s*\)\s*\{?\s*throw|throw\s+new\s+Error/.test(text.slice(helper.index, helper.index + 600))) continue;
        add('MEDIUM', rel, lineOf(text, m.index), ('The page calls ' + (m[1]) + '(' + (excerpt(m[2], 30)) + ') and then shows \x22' + (excerpt(m[5], 40)) + '\x22 and never checks the reply: the user is told it worked even when the request failed.'),
          'Check the response (res.ok / data.error) before showing success, and show the server error otherwise.');
      }
    }
    // jobs with no error handling
    for (const m of text.matchAll(/\b(setInterval|cron\.schedule|schedule\.scheduleJob|new\s+CronJob|agenda\.define|queue\.process|\.process)\(/g)) {
      if (m[1] === '.process' && !/queue|bull|worker/i.test(text)) continue;
      const open = text.indexOf('(', m.index + m[1].length - 1);
      const end = matchEnd(text, open);
      if (end < 0) continue;
      const body = text.slice(open, end);
      if (/try\s*\{|\.catch\(/.test(body)) continue;
      add('LOW', rel, lineOf(text, m.index), ('' + (m[1].replace(/^new\s+/, '')) + ' job has no try/catch: when it throws, the job silently stops doing its work (or crashes the process) and no one is told.'),
        'Wrap the job body in try/catch, log with context, alert on repeated failures, and record the last successful run.');
    }
  }

  // ---- route answers "sent" but nothing sends
  for (const r of routes) {
    const m = r.body.match(/\b(?:sent|emailSent|smsSent|delivered)\s*:\s*true/);
    if (!m) continue;
    const callNames = [...r.body.matchAll(/([\w$.]+)\s*\(/g)].map((x) => x[1]);
    if (callNames.some((n) => SEND.test(n.split('.').pop()) && !/^res\./.test(n))) continue;
    add('HIGH', r.rel, r.line, ('' + r.method + ' ' + r.path + ' answers \x22' + (m[0]) + '\x22 but the handler calls nothing that sends a message: the user waits for a code or email that never arrives.'),
      'Call the real sender, check its result, and only answer sent:true when the provider accepted it.');
  }

  // ---- webhooks that answer 200 after failing (JS)
  for (const r of routes) {
    if (!/webhook|callback|notification|\/hooks?\//i.test(r.path)) continue;
    const { text } = files.find((f) => f.rel === r.rel);
    const called = [...r.body.matchAll(/\b(\w+)\s*\(/g)].map((x) => x[1]);
    for (const n of new Set(called)) {
      const d = new RegExp(('function\\s+' + n + '\\s*\\([^)]*\\)\\s*\\{|(?:const|let)\\s+' + n + '\\s*=\\s*(?:async\\s*)?\\([^)]*\\)\\s*=>\\s*\\{')).exec(text);
      if (!d) continue;
      const b = text.indexOf('{', d.index + d[0].length - 1); const e = matchEnd(text, b);
      const fb = text.slice(b, e + 1);
      const silent = fb.match(/if\s*\(\s*!\s*\w+\s*\)\s*return\s*;?/);
      if (silent && !/res\.status\(\s*[45]\d\d/.test(r.body)) {
        add('MEDIUM', r.rel, r.line, ('Webhook ' + r.method + ' ' + r.path + ' calls ' + n + '(), which returns quietly when the record is missing (' + (excerpt(silent[0], 30)) + '), and the webhook still answers 200: the provider will not retry and the payment/event is lost without a trace.'),
          'Return a non-2xx status when processing fails (so the provider retries), log the event id, and alert the owner.');
      }
    }
    const c = catchBlocks(r.body).find((x) => !/res\.status\(\s*[45]/.test(x.body));
    if (c && /res\.(?:json|send|sendStatus)/.test(r.body.slice(c.end))) add('MEDIUM', r.rel, r.line, ('Webhook ' + r.method + ' ' + r.path + ' catches errors and still answers 2xx: failed events are never retried.'), 'Answer 500 on failure so the provider retries; log and alert.');
  }

  // ---- Python rules
  const sendResultFns = new Map(); // name -> rel (project send functions that return a status)
  for (const { rel, text } of pyFiles) {
    const ls = text.split('\n');
    for (let i = 0; i < ls.length; i++) {
      const d = ls[i].match(/^def\s+(\w+)\s*\(/);
      if (d && SEND.test(d[1])) { const body = pyBody(ls, i).join('\n'); if (/return\s+\w+/.test(body) && /status|ok\b|failed|success/.test(body)) sendResultFns.set(d[1], rel); }
    }
  }
  for (const { rel, text } of pyFiles) {
    const ls = text.split('\n');
    for (let i = 0; i < ls.length; i++) {
      const ex = ls[i].match(/^(\s*)except\b([^:]*):\s*(pass)?\s*(#.*)?$/);
      if (ex) {
        const body = ex[3] ? ['pass'] : pyBody(ls, i).slice(1).map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
        const what = ex[2].trim() || 'everything';
        const tryStart = (() => { for (let j = i - 1; j >= 0; j--) if (/^\s*try\s*:/.test(ls[j]) && ls[j].match(/^\s*/)[0].length === ex[1].length) return j; return -1; })();
        const tryText = tryStart >= 0 ? ls.slice(tryStart + 1, i).join('\n') : '';
        if (body.length === 1 && /^(pass|continue|\.\.\.)$/.test(body[0])) {
          const optional = /int\(|float\(|json\.loads|ValueError|KeyError|DoesNotExist|ImportError|os\.remove|unlink/.test(what + tryText) && tryText.length < 300;
          add(optional ? 'LOW' : what === 'everything' || /Exception|BaseException/.test(what) ? 'MEDIUM' : 'LOW', rel, i + 1,
            ('except ' + what + ': ' + (body[0]) + ' - if ' + (excerpt(tryText.trim(), 60) || 'the try block') + ' fails, the error vanishes; nobody is told.'), 'Catch the specific error you expect, log it with logger.exception(), and tell the user if their action failed.');
        } else if (body.length && body.every((x) => /^(logger|logging|log|print)\b/.test(x)) && (what === 'everything' || /Exception/.test(what))) {
          add('LOW', rel, i + 1, ('except ' + what + ' only logs: no alert, no retry, and the caller carries on as if it worked.'), 'Re-raise or return an error to the caller; send to error tracking.');
        }
        if (body.some((x) => /JsonResponse\(\s*\{[^}]*[\x27\x22](?:ok|success)[\x27\x22]\s*:\s*True|Response\(\s*\{[^}]*[\x27\x22](?:ok|success)[\x27\x22]\s*:\s*True|status\s*=\s*200/.test(x))) {
          add('HIGH', rel, i + 1, 'The except block answers success: the error is hidden and the caller will not retry.', 'Return an error status and log the exception.');
        }
      }
      // send result not checked: bare statement call to a project send function that returns a status
      const call = ls[i].match(/^\s*(\w+)\s*\(/);
      if (call && sendResultFns.has(call[1]) && !/^\s*(def|return|if|elif|while)\b/.test(ls[i])) {
        const fnRel = sendResultFns.get(call[1]);
        add('MEDIUM', rel, i + 1, ('' + (call[1]) + '() result is ignored: it records failure (' + fnRel + ') but this caller never checks it, so a failed message is never retried and the user is not told.'),
          'Check the returned status; on failure retry (queue with backoff), alert the owner, or tell the user (e.g. \x22We could not send the code, try again\x22).');
      }
    }
    // Celery / periodic tasks with no error handling
    for (const m of text.matchAll(/^@(?:shared_task|app\.task|celery\.task|periodic_task|\w+\.task)[^\n]*\n(?:@[^\n]*\n)*def\s+(\w+)/gm)) {
      const start = lineOf(text, m.index) - 1;
      const di = ls.findIndex((x, k) => k >= start && /^def\s/.test(x));
      const body = pyBody(ls, di).join('\n');
      if (!/try:|autoretry_for|retry\(/.test(body + m[0])) add('LOW', rel, di + 1, ('Background task ' + (m[1]) + '() has no error handling or retry: when it fails, the work is silently skipped.'), 'Add autoretry_for/retry with backoff, log failures, and alert on repeated failures.');
    }
    // Python webhooks returning ok after doing work with unchecked results is covered by the send-result rule
  }

  // ---- Express 4 async handlers without error forwarding
  let pkgExpress = '';
  try { pkgExpress = (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies || {}).express || ''; } catch { /* no package.json */ }
  if (/^[\^~]?4\./.test(pkgExpress)) {
    const allJs = jsFiles.map((f) => f.text).join('\n');
    if (!/express-async-errors|express-async-handler|asyncHandler\(|catchAsync\(|wrapAsync\(/.test(allJs)) {
      const bad = routes.filter((r) => /^\s*async\b/.test(r.body) && /\bawait\b/.test(r.body) && !/try\s*\{/.test(r.body));
      if (bad.length) add('LOW', bad[0].rel, bad[0].line, ('' + bad.length + ' async route handler(s) on Express 4 with no try/catch (' + (bad.slice(0, 4).map((r) => ('' + r.method + ' ' + r.path)).join(', ')) + (bad.length > 4 ? ', ...' : '') + '): a rejected await never reaches the error handler, so the request hangs for the user and the process may crash.'),
        'Wrap handlers (express-async-errors or a small asyncHandler) or upgrade to Express 5, and keep one error handler that logs and answers 500.');
    }
  }

  notes.push('Static rules only: force each failure locally (bad provider key, stopped database, provider timeout) and look at what the user and the owner actually see.');
  return { title: 'silent-fail (silent failure hunt)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write(('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
