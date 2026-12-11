#!/usr/bin/env node
// t-minus seatbelt (idea #110): an opt-in Claude Code PreToolUse hook.
// The plugin does not register it; a project owner adds it to the project's
// .claude/settings.json (see docs/seatbelt.md in the t-minus repository).
//
// Reads the hook event as JSON on stdin. For Edit, Write and MultiEdit it
// compares what the edit removes with what it adds and, when the edit looks
// dangerous, prints a hook answer that asks the human to decide:
//   {"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"..."}}
// It never blocks on its own and never changes the edit. When nothing looks
// dangerous, or the input is not understood, it prints nothing and exits 0.
// Reads only the file being edited (to see what a Write replaces). Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Each rule counts matches in the text before and after the edit.
// kind 'removed': flags when the edit lowers the count. kind 'added': flags when it raises it.
const AUTH_GUARD = /@login_required\b|@permission_required\b|@requires?_auth\w*|@jwt_required\b|@auth\.login_required|@user_passes_test\b|@staff_member_required\b|\bIsAuthenticated\b|\bIsAdminUser\b|\bIsOwner\w*\b|\bLoginRequiredMixin\b|\bPermissionRequiredMixin\b|@UseGuards\s*\(|\[Authorize\b|@PreAuthorize\s*\(|@Secured\s*\(|before_action\s+:authenticate\w*|before_action\s+:require_\w+|->middleware\(\s*[\x27\x22]auth|\b(?:requireAuth|requireLogin|requireUser|requireAdmin|requireRole|isAuthenticated|isLoggedIn|ensureAuth\w*|ensureLoggedIn|verifyToken|verifyJWT|checkAuth|authMiddleware|authenticate(?:Token|User|JWT)?|authorize|protect|adminOnly|withAuth|withApiAuth\w*|getServerSession|auth\.protect)\b|passport\.authenticate\s*\(|,\s*auth\s*,/g;

const RULES = [
  { id: 'auth-removed', kind: 'removed', re: AUTH_GUARD, codeOnly: true,
    why: 'This edit removes an authentication or permission check (middleware, decorator or guard).',
    safer: 'Keep the check. If a route must be public, say which one and why, and add a test that an anonymous request to every other route is refused.' },
  { id: 'rls-off', kind: 'added', re: /\bDISABLE\s+ROW\s+LEVEL\s+SECURITY\b|\bNO\s+FORCE\s+ROW\s+LEVEL\s+SECURITY\b|\bDROP\s+POLICY\b/gi,
    why: 'This edit turns off row level security or drops a policy, which can open every row of a table to every user.',
    safer: 'Keep row level security on and write a narrower policy instead (for example using auth.uid() = owner_id); test it with two accounts.' },
  { id: 'secret-added', kind: 'added', re: /\bsk_live_[0-9A-Za-z]{8,}|\brk_live_[0-9A-Za-z]{8,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY-----|\b(?:NEXT_PUBLIC|VITE|EXPO_PUBLIC|REACT_APP|PUBLIC)_\w*SERVICE_ROLE\w*|service_role[\x27\x22]?\s*[:=]\s*[\x27\x22]eyJ[\w-]{10,}/g, secret: true,
    why: 'This edit writes a secret-looking value (live payment key, cloud access key, private key or Supabase service_role key) into a file that git does not ignore.',
    safer: 'Read it from an environment variable at runtime, keep the value in an ignored env file or the host\x27s secret store, and rotate it if it was ever committed.' },
  { id: 'price-from-client', kind: 'added', re: /\b(?:req\.body|req\.query|request\.data|request\.POST|request\.json|request\.form|body|params)\s*(?:\.|\[\s*[\x27\x22]|\.get\(\s*[\x27\x22])\s*(?:price|amount|total|unit_?price|unitPrice|cost|subtotal)\b|\{[^}]*\b(?:price|amount|total|unit_?price|unitPrice|cost|subtotal)\b[^}]*\}\s*=\s*(?:req\.body|req\.query|request\.data|await\s+req\.json\(\)|await\s+request\.json\(\))/gi, needs: /charge|stripe|paymentIntent|payment_intent|checkout|invoice|capture|paypal|midtrans|xendit|order/i,
    why: 'This edit takes a price or amount from the request for a payment or order, so a user can set their own price.',
    safer: 'Look the price up on the server (from the product or plan record) and compute the total there; accept only the item ID and quantity from the client.' },
  { id: 'tests-skipped', kind: 'added', re: /\b(?:it|test|describe|context)\.skip\s*\(|\bx(?:it|describe|test)\s*\(|@pytest\.mark\.skip\b|@unittest\.skip\b|\bt\.Skip\(|\bskip\s*\(\s*\)|^\s*(?:\/\/|#)\s*(?:it|test|describe)\s*\(|^\s*#\s*def\s+test_|^\s*\/\/\s*(?:expect|assert)\b|--passWithNoTests|[\x22\x27]test[\x22\x27]\s*:\s*[\x22\x27](?:exit 0|true|echo[^\x22\x27]*)[\x22\x27]/gim,
    why: 'This edit skips, comments out or empties tests.',
    safer: 'Fix the code or the test instead. If a test is truly obsolete, delete it in its own change with a reason, so the reviewer sees it.' },
  { id: 'cors-open', kind: 'added', re: /Access-Control-Allow-Origin[\x27\x22]?\s*[,:]\s*[\x27\x22]\*[\x27\x22]|\borigin\s*:\s*(?:[\x27\x22]\*[\x27\x22]|true\b)|\bCORS_(?:ALLOW_ALL_ORIGINS|ORIGIN_ALLOW_ALL)\s*=\s*True\b|allow_origins\s*=\s*\[\s*[\x27\x22]\*[\x27\x22]\s*\]|\bcors\(\s*\)/g,
    why: 'This edit lets any website call the app (CORS origin set to * or reflected).',
    safer: 'List the app\x27s own origins explicitly (for example origin: [\x27https://app.example.com\x27]) and keep credentials off for any wildcard.' },
];

const CODE_EXT = /\.(js|mjs|cjs|jsx|ts|tsx|py|rb|php|go|java|kt|cs|vue|svelte)$/i;

function count(re, text) {
  if (!text) return 0;
  re.lastIndex = 0;
  const m = text.match(re);
  return m ? m.length : 0;
}

function gitIgnored(file) {
  const r = spawnSync('git', ['-c', 'core.fsmonitor=false', '-C', path.dirname(file), 'check-ignore', '-q', '--', path.basename(file)], { encoding: 'utf8', timeout: 5000 });
  return r.status === 0;
}

// Returns [beforeText, afterText] for the part of the file the edit changes.
function sides(ev) {
  const t = ev.tool_input || {};
  if (ev.tool_name === 'Edit') return [String(t.old_string || ''), String(t.new_string || '')];
  if (ev.tool_name === 'MultiEdit') {
    const edits = Array.isArray(t.edits) ? t.edits : [];
    return [edits.map((e) => String((e && e.old_string) || '')).join('\n'), edits.map((e) => String((e && e.new_string) || '')).join('\n')];
  }
  if (ev.tool_name === 'Write') {
    let old = '';
    try { if (t.file_path && fs.statSync(t.file_path).size < 2000000) old = fs.readFileSync(t.file_path, 'utf8'); } catch { old = ''; }
    return [old, String(t.content || '')];
  }
  return null;
}

export function check(ev) {
  if (!ev || typeof ev !== 'object') return [];
  const s = sides(ev);
  if (!s) return [];
  const [before, after] = s;
  const file = String((ev.tool_input && ev.tool_input.file_path) || '');
  const hits = [];
  for (const r of RULES) {
    if (r.codeOnly && file && !CODE_EXT.test(file)) continue;
    const a = count(r.re, before); const b = count(r.re, after);
    const flagged = r.kind === 'removed' ? b < a : b > a;
    if (!flagged) continue;
    if (r.needs && !r.needs.test(after) && !r.needs.test(file)) {
      // The edit itself may not name the payment call; look at the rest of the file.
      let whole = '';
      try { whole = fs.readFileSync(file, 'utf8'); } catch { whole = ''; }
      if (!r.needs.test(whole)) continue;
    }
    if (r.secret && file && gitIgnored(file)) continue;
    hits.push(r);
  }
  return hits;
}

export function answer(hits, file) {
  const reason = 't-minus seatbelt' + (file ? ' (' + path.basename(file) + ')' : '') + ': ' + hits.map((h) => h.why + ' Safer: ' + h.safer).join(' Also: ') + ' Approve only if this is intended.';
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: reason } };
}

function main() {
  let raw = '';
  try { raw = fs.readFileSync(0, 'utf8'); } catch { return 0; }
  let ev;
  try { ev = JSON.parse(raw); } catch { return 0; }
  const hits = check(ev);
  if (hits.length) process.stdout.write(JSON.stringify(answer(hits, ev.tool_input && ev.tool_input.file_path)) + '\n');
  return 0;
}

const self = path.resolve(fileURLToPath(import.meta.url));
if (process.argv[1] && path.resolve(process.argv[1]) === self) process.exitCode = main();
