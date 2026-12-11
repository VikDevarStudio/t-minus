// t-minus extra check: id-vault (idea #288, "ID document vault").
// ID cards, passports and selfies are the most damaging files an app can leak.
// Finds ID uploads (fields, routes and folders named ktp, nik, id_card, identity,
// passport, selfie, kyc, verification) and checks: are the files stored where a
// static route or public bucket serves them, are the names guessable, does the
// download route check the owner or an admin, are they deleted after verification,
// and are NIK / ID numbers kept in plain columns and returned to other roles.
// Static, read-only lead finder. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'id-vault',
  idea: '#288',
  kind: 'static',
  summary: 'ID documents and selfies: public storage or static serving, guessable names, download routes with no owner check, no deletion after verification, NIK/ID numbers in plain columns or API responses',
  usage: 'node tminus.mjs id-vault <project-dir> [--json]',
};

const CODE = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|php|go)$/;
const TPL = /\.(html?|ejs|hbs|njk|jinja|j2|vue|svelte|jsx|tsx)$/;
const IDW = '(?:ktp|e_?ktp|id_?card|idcard|identity(?:_?(?:card|doc|document|photo|file))?|passport(?:_?(?:photo|scan|file))?|selfie|kyc(?:_?\\w+)?|verification_?(?:photo|doc|file|image)|id_?(?:photo|scan|doc|document|image)|sim_?photo|ktm)';
const IDFIELD = new RegExp('\\b(\\w*' + IDW + '\\w*)\\b', 'i');
const NUM = /^(nik|no_?ktp|ktp_?(?:no|number)|nomor_?ktp|national_?id|nationalid|id_?number|id_?no|passport_?(?:no|number)|ssn|npwp|nkk|kitas|tax_?id)$/i;
const OWNER = /request\.user\b[^\n]*(?:==|!=|\bis\b)|\.owner\s*(?:==|!=|===)|user_id\s*(?:==|===|!=)|req\.user\.id\s*(?:===?|!==?)|(?:===?|!==?)\s*req\.user\.id|is_staff|is_superuser|role\s*(?:===?|==|!=)\s*[\x22\x27]admin|requireAdmin|isAdmin|has_perm|permission_required|IsAdminUser|get_object_or_404\([^)]*(?:user|owner)\s*=\s*request\.user|filter\([^)]*(?:user|owner|tenant)\s*=\s*request\.user/i;
const LOGIN = /login_required|IsAuthenticated|permission_classes|@auth|\bauth\b\s*,|requireAuth|isAuthenticated|authenticate|LoginRequiredMixin/;
const RETENTION = /retention|purge|delete_?after|expire_?at|clean_?up_?(?:ids?|kyc|ktp|documents?)|scheduled_?delet|deleteExpired|delete_expired/i;
const VERIFIED_SET = /(?:is_?verified|verified|verification_?status|kyc_?status|status)\s*(?:=|:)\s*(?:True|true|[\x22\x27](?:verified|approved|terverifikasi)[\x22\x27])/g;
const DELETES_ID = new RegExp('(?:' + IDW + ')\\w*(?:\\.delete\\(|\\s*=\\s*(?:None|null|[\\x22\\x27]{2}))|unlink|deleteObject|remove\\(', 'i');

function isHelperFile(rel, text) { return /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta'); }
function pyBlock(ls, start) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length; const out = [ls[start]];
  for (let i = start + 1; i < Math.min(ls.length, start + 60); i++) { const ln = ls[i]; if (ln.trim() && (ln.match(/^\s*/) || [''])[0].length <= indent) break; out.push(ln); }
  return out.join('\n');
}
function jsBlock(ls, start) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length; const out = [ls[start]];
  for (let i = start + 1; i < Math.min(ls.length, start + 50); i++) { out.push(ls[i]); if (new RegExp('^\\s{0,' + indent + '}\\}\\)?;?\\s*$').test(ls[i])) break; }
  return out.join('\n');
}
// decorators above a def count as part of it
function withDecorators(ls, i) { let j = i; while (j > 0 && /^\s*@/.test(ls[j - 1])) j--; return ls.slice(j, i).join('\n') + '\n' + pyBlock(ls, i); }

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root).filter((f) => !isHelperFile(f.rel, f.text));
  const code = files.filter((f) => CODE.test(f.rel) && !/(^|\/)(tests?|__tests__)\//.test(f.rel) && !/\.(test|spec)\./.test(f.rel) && !/(^|\/)migrations\//.test(f.rel));
  const all = code.map((f) => f.text).join('\n');
  const uploads = []; // { rel, line, field, dir, guessable }

  // ---- where ID files come in
  for (const f of code) {
    const ls = f.text.split('\n');
    ls.forEach((ln, i) => {
      let m = /^\s*(\w+)\s*=\s*models\.(?:File|Image)Field\(([^\n]*)/.exec(ln);
      if (m && IDFIELD.test(m[1])) {
        const up = (/upload_to\s*=\s*(?:[\x22\x27]([^\x22\x27]*)[\x22\x27]|(\w+))/.exec(m[2]) || []);
        let dir = up[1] || ''; let guess = false;
        if (up[2]) { const fn = new RegExp('def\\s+' + up[2] + '\\s*\\([^)]*\\):([\\s\\S]{0,400}?)(?:\\n\\S|$)').exec(f.text); if (fn) { dir = (fn[1].match(/[\x22\x27]([\w-]+)\//) || [])[1] || dir; guess = /\{instance\.(?:pk|id|user_id|user\.(?:pk|id|username|phone))\}|instance\.pk|instance\.id/.test(fn[1]) && !/uuid|token_|secrets\.|random/.test(fn[1]); } }
        uploads.push({ rel: f.rel, line: i + 1, field: m[1], dir, guess, django: /storage\s*=/.test(m[2]) ? 'custom' : 'media' });
        return;
      }
      m = /(?:upload|multer\([^)]*\))\.(?:single|array|fields)\(\s*[\x22\x27\[{]*\s*(?:name\s*:\s*)?[\x22\x27]?(\w+)/.exec(ln) || /request\.FILES(?:\.get\(\s*|\[\s*)[\x22\x27](\w+)/.exec(ln) || /req\.files?\.(\w+)/.exec(ln) || /formData\.append\(\s*[\x22\x27](\w+)[\x22\x27]\s*,\s*\w*(?:file|blob|photo|image)/i.exec(ln);
      if (m && IDFIELD.test(m[1]) && !uploads.some((u) => u.field === m[1] && u.rel === f.rel)) uploads.push({ rel: f.rel, line: i + 1, field: m[1], dir: '', guess: /Date\.now\(\)|originalname|\.name\b/.test(f.text.slice(f.text.indexOf(ln), f.text.indexOf(ln) + 800)) && !/uuid|randomUUID|randomBytes|nanoid/.test(f.text), django: '' });
    });
  }
  const tplUploads = files.filter((f) => TPL.test(f.rel)).flatMap((f) => [...f.text.matchAll(/<input[^>]*type=[\x22\x27]?file[^>]*>/gi)].map((m) => ({ f, m })).filter(({ m }) => IDFIELD.test((m[0].match(/name=[\x22\x27]?(\w+)/) || [])[1] || '')));
  if (!uploads.length && tplUploads.length) for (const { f, m } of tplUploads) uploads.push({ rel: f.rel, line: lineOf(f.text, m.index), field: (m[0].match(/name=[\x22\x27]?(\w+)/) || [])[1], dir: '', guess: false, django: '' });

  // ---- is the storage public?
  if (uploads.length) {
    const u0 = uploads.find((u) => u.django) || uploads[0];
    const fieldsList = [...new Set(uploads.map((u) => u.field))].join(', ');
    const djangoMedia = uploads.some((u) => u.django === 'media');
    for (const f of code) {
      const ls = f.text.split('\n');
      ls.forEach((ln, i) => {
        if (djangoMedia && /re_path\(\s*r?[\x22\x27]\^?\/?media|static\(\s*settings\.MEDIA_URL|serve\s*,\s*\{\s*[\x22\x27]document_root[\x22\x27]\s*:\s*settings\.MEDIA_ROOT/.test(ln)) {
          const g = uploads.find((u) => u.guess);
          add(g ? 'CRITICAL' : 'HIGH', f.rel, i + 1, 'Media files are served to anyone by URL (' + excerpt(ln.trim(), 70) + '), and ID uploads (' + fieldsList + ') live under MEDIA_ROOT' + (g ? ': names like ' + (g.dir || 'ktp') + '/' + g.field.split('_')[0] + '_<id> are guessable, so every ID card can be downloaded by counting' : ''),
            'Store ID files in a private storage (a non-public bucket or a folder outside MEDIA_ROOT), give them random names (uuid4), and serve them only through a view that checks the owner or an admin (or short-lived signed URLs). Remove the public media route for that folder.');
        }
        const st = /express\.static\(\s*([^)]*)\)/.exec(ln);
        if (st && /upload|media|ktp|kyc|identity|selfie|document|files/i.test(st[1])) add('HIGH', f.rel, i + 1, 'A static route serves an upload folder (' + excerpt(ln.trim(), 70) + ') and the app takes ID uploads (' + fieldsList + '): anyone with the URL can open them',
          'Keep ID files out of every static folder; save them privately with random names and serve them through a route that checks the owner or an admin.');
        if (/(?:ACL\s*:\s*[\x22\x27]public-read|public\s*:\s*true|getPublicUrl\(|makePublic\(|publicRead)/.test(ln) && new RegExp(IDW, 'i').test(f.text)) add('HIGH', f.rel, i + 1, 'Uploads are made public (' + excerpt(ln.trim(), 60) + ') in a file that handles ID documents', 'Use a private bucket for ID files and hand out short-lived signed URLs only to the owner and admins.');
        if (/(?:path\.join|os\.path\.join)\([^)]*[\x22\x27](?:public|static)[\x22\x27][^)]*[\x22\x27](?:ktp|kyc|identity|selfie|id_?cards?)/i.test(ln)) add('HIGH', f.rel, i + 1, 'ID files are written into a public/static folder (' + excerpt(ln.trim(), 70) + ')', 'Write them to private storage outside the web root.');
      });
    }
    // ---- download routes that hand out media/ID files
    for (const f of code) {
      const ls = f.text.split('\n'); const py = f.rel.endsWith('.py');
      ls.forEach((ln, i) => {
        const startPy = py && /^\s*(?:async\s+)?def\s+(\w+)\s*\(\s*(?:self\s*,\s*)?request\b/.exec(ln);
        const startJs = !py && /\b(?:app|router)\.get\(\s*[\x22\x27\x60]([^\x22\x27\x60]+)/.exec(ln);
        if (!startPy && !startJs) return;
        const body = py ? withDecorators(ls, i) : jsBlock(ls, i);
        if (!/FileResponse|send_file|sendFile|res\.download|serve\(|StreamingHttpResponse|createReadStream|\.url\b[^\n]*redirect|generate_presigned_url|getSignedUrl/.test(body)) return;
        if (!new RegExp(IDW + '|MEDIA_ROOT|upload|document|dokumen|media', 'i').test(body + (startJs ? startJs[1] : startPy[1]))) return;
        if (OWNER.test(body)) return;
        add(LOGIN.test(body) ? 'HIGH' : 'CRITICAL', f.rel, i + 1, (startJs ? 'GET ' + startJs[1] : startPy[1] + '()') + ' sends stored files ' + (LOGIN.test(body) ? 'to any signed-in user' : 'to anyone') + ' with no owner or admin check, and the app stores ID uploads in the same storage',
          'Look the file up by its record, check record.user == the signed-in user or an admin role, and refuse otherwise; never build the path from a request parameter.');
      });
    }
    // ---- retention after verification
    const delOnVerify = code.some((f) => [...f.text.matchAll(VERIFIED_SET)].some((m) => DELETES_ID.test(f.text.slice(Math.max(0, m.index - 600), m.index + 600))));
    if (!RETENTION.test(all) && !delOnVerify) add('MEDIUM', u0.rel, u0.line, 'ID uploads (' + fieldsList + ') are kept forever: no deletion after verification and no retention period found',
      'Delete the ID file (or move it to restricted archive storage) once verification is done or after a stated period, keep only the result (verified yes/no, date, who checked), and say the period in the privacy policy.');
  }

  // ---- ID numbers: plain columns and who gets them back
  const numCols = [];
  for (const f of code) {
    for (const m of f.text.matchAll(/^\s*(\w+)\s*=\s*models\.(?:Char|Text|BigInteger|Integer)Field\(/gm)) if (NUM.test(m[1])) numCols.push({ rel: f.rel, line: lineOf(f.text, m.index), name: m[1] });
    for (const m of f.text.matchAll(/\b(\w+)\s+(?:VARCHAR|TEXT|CHAR|BIGINT|STRING)\b/gi)) if (NUM.test(m[1])) numCols.push({ rel: f.rel, line: lineOf(f.text, m.index), name: m[1] });
    for (const m of f.text.matchAll(/^\s*(\w+)\s*(?:String|BigInt)\b/gm)) if (f.rel.endsWith('.prisma') && NUM.test(m[1])) numCols.push({ rel: f.rel, line: lineOf(f.text, m.index), name: m[1] });
  }
  const enc = /encrypt|EncryptedCharField|fernet|pgcrypto|cipher|kms|vault/i.test(all);
  for (const c of numCols.slice(0, 5)) if (!enc) add('LOW', c.rel, c.line, 'ID number column ' + c.name + ' is stored as plain text', 'Collect it only if the law or the business needs it; encrypt it at rest, show it masked (last 4 digits), and limit which roles can read it.');
  const nums = new Set(numCols.map((c) => c.name.toLowerCase()));
  if (nums.size || uploads.length) {
    const re = new RegExp('source\\s*=\\s*[\\x22\\x27]\\w+\\.(' + [...nums, ...uploads.map((u) => u.field)].join('|') + ')[\\x22\\x27]', 'i');
    for (const f of code.filter((x) => x.rel.endsWith('.py'))) {
      for (const m of f.text.matchAll(/^class\s+(\w+)\([^)]*Serializer[^)]*\):/gm)) {
        const body = pyBlock(f.text.split('\n'), lineOf(f.text, m.index) - 1);
        const hits = [...body.matchAll(new RegExp(re.source, 'gi'))];
        if (hits.length) add('HIGH', f.rel, lineOf(f.text, m.index) + body.slice(0, hits[0].index).split('\n').length - 1, m[1] + ' returns another user\x27s ' + hits.map((h) => h[1]).join(' and ') + ' (' + excerpt(hits[0][0], 50) + ') to a different role', 'Drop the field, or return a masked value (last 4 digits) and no file URL; if another role must see the ID, log each view and give a short-lived link.');
      }
    }
    for (const f of files.filter((x) => TPL.test(x.rel))) {
      for (const m of f.text.matchAll(/\{\{\s*(\w+)\.(\w+)\.(\w+)[^}]*\}\}/g)) {
        if (!(nums.has(m[3].toLowerCase()) || uploads.some((u) => u.field === m[3]))) continue;
        if (/^(user|request|me|current_user)$/.test(m[1])) continue;
        add('MEDIUM', f.rel, lineOf(f.text, m.index), 'Template shows ' + m[2] + '.' + m[3] + ' (another person\x27s ID data): ' + excerpt(m[0], 50), 'Show a masked number (last 4 digits) and no ID photo link unless the viewer\x27s role needs it; log each view.');
      }
    }
    for (const f of code.filter((x) => !x.rel.endsWith('.py'))) {
      for (const m of f.text.matchAll(/res\.json\(\s*(?:db\.prepare\(\s*[\x22\x27]SELECT\s+\*\s+FROM\s+users|users|rows|await\s+\w+\.find(?:Many)?\()/gi)) if (nums.size) add('MEDIUM', f.rel, lineOf(f.text, m.index), 'A route returns whole user rows (' + excerpt(m[0], 50) + ') and users have ' + [...nums].join(', '), 'Select only the fields the caller needs; never return ID numbers in lists.');
    }
  }
  if (!uploads.length && !numCols.length) notes.push('No ID document upload or ID number field found (ktp, nik, id_card, identity, passport, selfie, kyc, verification). If the app checks identity through a provider, check what it stores by hand.');
  else notes.push(uploads.length + ' ID upload point(s), ' + numCols.length + ' ID number column(s). Prove each lead on a local copy: upload as user A, then try the file URL signed out and as user B.');
  return { title: 'ID document vault', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
