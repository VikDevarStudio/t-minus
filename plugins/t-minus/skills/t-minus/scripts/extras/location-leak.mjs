// t-minus extra check: location-leak (idea #248, "does the API give away where people are?").
// Finds API responses and serializers that return raw latitude/longitude of people
// (users, drivers, couriers ...) at full precision, distances returned unrounded (three
// distances pin a person down by trilateration), live location sharing with no end
// condition, and location written on every request by middleware. Places such as shops
// are not people and are not flagged. Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'location-leak',
  idea: '#248',
  kind: 'static',
  summary: 'People\x27s raw lat/lng in responses, unrounded distances (trilateration), endless live sharing, location stored on every request',
  usage: 'node tminus.mjs location-leak <project-dir> [--json]',
};

const PEOPLE = /^(users?|accounts?|profiles?|drivers?|couriers?|riders?|members?|customers?|employees?|staff|tenants?|travell?ers?|runners?|children|kids?|patients?|people|persons?|players?|candidates?|agents?|workers?|partners?|\w+_(user|profile|driver|courier|rider|member|customer|tenant))$/i;
const GEO_COL = /\b(lat|lng|lon|long|latitude|longitude|location|coords|coordinates|geo|position|last_location|current_location|geopoint)\b/i;
const ROUNDED = /toFixed\(\s*[0-3]\s*\)|round\([^)]*,\s*[0-3]\s*\)|Math\.round\([^)]*\*\s*1?0{1,3}\s*\)|jitter|fuzz|obfuscat|blur|snap_to_grid|ST_SnapToGrid|geohash|bucket|approx/i;
const CODE = /\.(m?js|cjs|ts|py|rb|php|sql|go)$/;

function block(text, idx, py) {
  if (py) { const ls = text.slice(idx).split('\n'); const ind = /^\s*/.exec(ls[0])[0].length; const out = [ls[0]]; for (const l of ls.slice(1)) { if (l.trim() && /^\s*/.exec(l)[0].length <= ind) break; out.push(l); } return out.join('\n'); }
  const o = text.indexOf('{', idx); if (o < 0) return text.slice(idx, idx + 1500);
  let d = 0; for (let i = o; i < text.length; i++) { if (text[i] === '{') d++; else if (text[i] === '}' && --d === 0) return text.slice(idx, i + 1); }
  return text.slice(idx, idx + 1500);
}

export async function scan(root) {
  const files = textFiles(root, (r) => CODE.test(r) && !/(^|\/)(scripts\/extras|tests?|__tests__|migrations|public|static|dist)\//.test(r));
  const findings = []; const notes = [];
  // 1. where people's location is stored
  const peopleGeo = new Map(); // table/model -> { file, line, cols }
  for (const { rel, text } of files) {
    for (const m of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?[\x22\x60]?(\w+)[\x22\x60]?\s*\(([\s\S]*?)\)\s*;?\s*(?:\n|$|[\x27\x22\x60])/gi)) {
      const cols = m[2].split(',').map((c) => (/^\s*[\x22\x60\[]?(\w+)/.exec(c) || [])[1]).filter((c) => c && GEO_COL.test(c));
      if (cols.length && PEOPLE.test(m[1])) peopleGeo.set(m[1].toLowerCase(), { file: rel, line: lineOf(text, m.index), cols });
    }
    if (rel.endsWith('.py')) for (const m of text.matchAll(/^class\s+(\w+)\s*\(([^)]*)\)\s*:/gm)) {
      const body = block(text, m.index, true);
      const cols = [...body.matchAll(/^\s+(\w+)\s*=\s*(?:models|gis_models|geo_models)\.(\w+)/gm)].filter((x) => GEO_COL.test(x[1]) || /PointField/.test(x[2])).map((x) => x[1]);
      if (cols.length && (PEOPLE.test(m[1]) || /AbstractUser|AbstractBaseUser/.test(m[2]))) peopleGeo.set(m[1].toLowerCase(), { file: rel, line: lineOf(text, m.index), cols, model: m[1] });
    }
    for (const m of text.matchAll(/(\w+)\s*=\s*new\s+(?:mongoose\.)?Schema\(\s*\{([\s\S]{0,3000}?)\}\s*[,)]/g)) {
      if (PEOPLE.test(m[1].replace(/Schema$/i, '')) && GEO_COL.test(m[2])) peopleGeo.set(m[1].replace(/Schema$/i, '').toLowerCase(), { file: rel, line: lineOf(text, m.index), cols: ['location'] });
    }
  }
  const tables = [...peopleGeo.keys()];
  // 2. responses that return those rows or columns
  for (const { rel, text } of files) {
    const py = rel.endsWith('.py');
    const handlers = py ? [...text.matchAll(/^(?:\s*@[^\n]*\n)*\s*(?:async\s+)?def\s+\w+\s*\([^)]*request[^)]*\)\s*:/gm)] : [...text.matchAll(/\.(get|post|put|patch|delete|all)\s*\(\s*[\x27\x22\x60][^\x27\x22\x60]+[\x27\x22\x60]/g)];
    for (const h of handlers) {
      const body = block(text, h.index, py);
      if (!(py ? /Response\(|JsonResponse\(|jsonify\(|render\(/ : /res\.(json|send)\(/).test(body)) continue;
      const route = py ? (/def\s+(\w+)/.exec(body) || [])[1] : (/[\x27\x22\x60]([^\x27\x22\x60]+)/.exec(h[0]) || [])[1];
      let why = null;
      const T = tables.map((t) => t + 's?').join('|');
      const star = tables.length ? new RegExp('select\\s+(\\*|(' + T + ')\\.\\*)[^;\\x27\\x22\\x60]*?\\b(from|join)\\s+[\\x22\\x60]?(' + T + ')\\b', 'i') : null;
      const geoSel = tables.length ? new RegExp('select\\s[^;]{0,200}\\b(lat|lng|latitude|longitude|location)\\b[^;]{0,200}\\bfrom\\s+[\\x22\\x60]?(' + T + ')\\b', 'i') : null;
      const outArgs = [...body.matchAll(/res\.(?:json|send)\(([^;]*)/g)].map((x) => x[1]).join(' ');
      const flows = (re) => {
        if (!re) return false;
        if (re.test(outArgs)) return true;
        for (const a of body.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*([^;]*)/g)) if (re.test(a[2]) && new RegExp('\\b' + a[1] + '\\b(?!\\s*[:.])').test(outArgs)) return true;
        return false;
      };
      const selAll = flows(star); const selGeo = !selAll && flows(geoSel);
      const wholeUser = !py && peopleGeo.has('users') && /res\.json\(\s*req\.user\s*\)|\.\.\.\s*req\.user|(?:const|let)\s*\{[^}]*\.\.\.\s*(\w+)\s*\}\s*=\s*req\.user/.test(body);
      if (selAll) why = 'returns whole rows (SELECT *) from a table holding people\x27s location';
      else if (selGeo) why = 'selects people\x27s latitude/longitude into the response';
      else if (wholeUser) why = 'returns the signed-in user\x27s whole record, which holds latitude/longitude';
      if (why && !ROUNDED.test(body)) {
        const t = [...peopleGeo.entries()].find(([k]) => new RegExp('\\b' + k, 'i').test(body)) || [...peopleGeo.entries()][0];
        findings.push({ sev: wholeUser && !selAll && !selGeo ? 'LOW' : /driver|courier|rider|child|kid|patient/i.test(t[0]) ? 'HIGH' : 'MEDIUM', file: rel, line: lineOf(text, h.index), what: (route ? route + ': ' : '') + why + ' (' + t[0] + '.' + t[1].cols.join('/') + ') at full precision. Raw coordinates locate a home or a person to a few metres.', fix: 'Return only the fields the screen needs; round or jitter coordinates on the server (2-3 decimals is roughly 1 km to 100 m), or return a neighbourhood or distance bucket instead; never send other people\x27s raw coordinates.' });
      }
      // distances
      if (/haversine|6371|6378|ST_Distance|geodesic|great_circle|geodist|distanceTo|getDistance|ST_DWithin|earth_?radius/i.test(body) && /distance/i.test(body) && !ROUNDED.test(body)) {
        findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, h.index), what: (route ? route + ': ' : '') + 'returns a computed distance unrounded. Asking from three spots gives three exact distances, which pins down the other person (trilateration).', fix: 'Return distance buckets ("under 1 km", "1-5 km") or round to a coarse step on the server, and rate-limit lookups so a caller cannot move around and re-query.' });
      }
    }
    // DRF serializers for people models with geo fields
    if (py) for (const m of text.matchAll(/^class\s+(\w+)\s*\([^)]*ModelSerializer[^)]*\)\s*:/gm)) {
      const body = block(text, m.index, true); const model = (/model\s*=\s*(\w+)/.exec(body) || [])[1];
      const info = model && peopleGeo.get(model.toLowerCase());
      if (info && (/fields\s*=\s*[\x27\x22]__all__/.test(body) || info.cols.some((c) => new RegExp('[\x27\x22]' + c + '[\x27\x22]').test(body))) && !ROUNDED.test(body)) {
        findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, m.index), what: 'Serializer ' + m[1] + ' sends ' + model + '.' + info.cols.join('/') + ' at full precision.', fix: 'Drop the coordinates from the serializer, or expose a SerializerMethodField that rounds/jitters them, and only to the person themselves.' });
      }
    }
    // live sharing with no end condition
    const live = /\b(live_?location|share_?location|location_?shar\w*|is_?sharing|sharing_?enabled|tracking_?enabled|live_?tracking)\b/i.exec(text);
    if (live && !/expires?_?at|share_?until|ends?_?at|duration|ttl|expir|stop_?sharing|until/i.test(text)) {
      findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, live.index), what: 'Live location sharing (' + live[0] + ') with no end condition in this file: once turned on it never stops by itself.', fix: 'Give every share an end (a duration, the end of the trip or delivery) enforced on the server, show who can see it, and let the person stop it in one tap.' });
    }
    // location written on every request by middleware
    const mwRe = py ? /class\s+\w*Middleware\w*[\s\S]*?def\s+(?:__call__|process_request)\s*\(/g : /\b(?:app|router)\.use\(\s*(?:async\s*)?(?:function\s*\w*)?\(\s*req\s*,\s*res\s*,\s*next\s*\)/g;
    for (const m of text.matchAll(mwRe)) {
      const body = block(text, m.index + m[0].length - 1, py);
      if (/(update\s+\w+\s+set[^;]*\b(lat|lng|latitude|longitude|location)\b|last_location|\.location\s*=|\blat(itude)?\s*=|geoip|ip_?location|lookup_ip)/i.test(body) && /(update|save\(|insert|\.create\()/i.test(body)) {
        findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, m.index), what: 'Middleware stores location (or IP geolocation) on every request: a full movement history builds up without the person noticing.', fix: 'Store location only when a feature needs it, keep only the latest coarse value, set a retention limit, and say so in the privacy policy.' });
      }
    }
  }
  notes.push(tables.length ? 'People\x27s location stored in: ' + [...peopleGeo].map(([k, v]) => k + ' (' + v.cols.join('/') + ', ' + v.file + ':' + v.line + ')').join('; ') + '.' : 'No table or model of people with location columns found.');
  notes.push('Lead list. Prove each leak on a local copy: call the endpoint as a second user and look for another person\x27s coordinates or exact distances; after the fix, the response holds only rounded or bucketed values.');
  return { title: 'location-leak', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
