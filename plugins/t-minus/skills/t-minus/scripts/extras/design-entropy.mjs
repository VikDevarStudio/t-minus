// t-minus extra check: design-entropy (idea #149, "how many one-off design values?").
// Counts the distinct colours, font sizes, font weights, spacing values, border radii,
// box shadows and button styles across CSS/SCSS, inline styles (HTML and JSX) and
// Tailwind classes. Gives an entropy score (0 tidy, 100 every value a one-off), the
// most used values, near-duplicate colours, and a small proposed token set built from
// the values already used most. Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles } from './_lib.mjs';

export const meta = {
  name: 'design-entropy',
  idea: '#149',
  kind: 'static',
  summary: 'Design entropy: distinct colours, font sizes/weights, spacing, radii, shadows, button styles; score, top values, proposed tokens',
  usage: 'node tminus.mjs design-entropy <project-dir> [--json]',
};

const STYLE = /\.(css|scss|sass|less)$/; const MARKUP = /\.(html?|jsx|tsx|vue|svelte|astro|ejs|hbs|njk|jinja|j2|erb|php|js|ts)$/;
const TARGET = { colour: 10, 'font size': 7, 'font weight': 3, spacing: 10, radius: 3, shadow: 3, button: 3 };
const NAMED = { white: '#ffffff', black: '#000000', red: '#ff0000', blue: '#0000ff', green: '#008000', gray: '#808080', grey: '#808080', orange: '#ffa500', yellow: '#ffff00', purple: '#800080' };
const TW_SIZES = 'xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl';
const TW_COLOURS = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black';

function normColour(c) {
  c = c.trim().toLowerCase();
  if (NAMED[c]) return NAMED[c];
  let m = /^#([0-9a-f]{3,8})$/.exec(c);
  if (m) { let h = m[1]; if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join(''); return '#' + h.slice(0, h.length === 8 && h.endsWith('ff') ? 6 : 8); }
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(c);
  if (m) { const hex = '#' + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, '0')).join(''); return m[4] && m[4] !== '1' && m[4] !== '100%' ? hex + ' @' + m[4] : hex; }
  return c.replace(/\s+/g, '');
}
const rgb = (h) => { const m = /^#([0-9a-f]{6})/.exec(h); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
const toPx = (v) => { const m = /^(-?[\d.]+)(px|rem|em)?$/.exec(v); if (!m) return v; const n = parseFloat(m[1]) * (m[2] === 'rem' || m[2] === 'em' ? 16 : 1); return (Math.round(n * 10) / 10) + 'px'; };

export async function scan(root) {
  const counts = {}; for (const k of Object.keys(TARGET)) counts[k] = new Map();
  const where = {}; for (const k of Object.keys(TARGET)) where[k] = new Map();
  const add = (k, v, rel) => { if (!v || /var\(|\$|\{|inherit|initial|unset|currentcolor|transparent|none|auto|^0(px)?$/i.test(v)) return; counts[k].set(v, (counts[k].get(v) || 0) + 1); if (!where[k].has(v)) where[k].set(v, rel); };
  const decls = (body, rel) => {
    for (const m of body.matchAll(/(?:^|[;{\s])(color|background(?:-color)?|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|fill|stroke)\s*:\s*([^;}]+)/gi)) for (const c of m[2].match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black|red|blue|green|gray|grey|orange|yellow|purple)\b/gi) || []) add('colour', normColour(c), rel);
    for (const m of body.matchAll(/font-size\s*:\s*([^;}\s!]+)/gi)) add('font size', toPx(m[1]), rel);
    for (const m of body.matchAll(/font-weight\s*:\s*([^;}\s!]+)/gi)) add('font weight', m[1].replace(/^normal$/, '400').replace(/^bold$/, '700'), rel);
    for (const m of body.matchAll(/(?:^|[;{\s])(?:margin|padding|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left|inline|block))?\s*:\s*([^;}!]+)/gi)) for (const v of m[1].trim().split(/\s+/)) add('spacing', toPx(v), rel);
    for (const m of body.matchAll(/border-radius\s*:\s*([^;}!]+)/gi)) add('radius', m[1].trim().split(/\s+/).map(toPx).join(' '), rel);
    for (const m of body.matchAll(/box-shadow\s*:\s*([^;}!]+)/gi)) add('shadow', m[1].trim().replace(/\s+/g, ' ').toLowerCase(), rel);
  };
  const files = textFiles(root, (r) => (STYLE.test(r) || MARKUP.test(r)) && !/(^|\/)(scripts\/extras|tests?|migrations)\/|\.min\.(css|js)$/.test(r));
  let tw = 0;
  for (const { rel, text } of files) {
    if (STYLE.test(rel)) {
      decls(text, rel);
      for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\bbutton\b|\.btn|\[type=.?submit/i.test(m[1])) add('button', m[2].split(';').map((d) => d.trim().replace(/\s*:\s*/, ':').replace(/\s+/g, ' ')).filter(Boolean).sort().join('; ').slice(0, 200) || 'empty', rel);
      continue;
    }
    for (const m of text.matchAll(/\sstyle\s*=\s*\x22([^\x22]*)\x22|\sstyle\s*=\s*\x27([^\x27]*)\x27/g)) decls(';' + (m[1] || m[2]), rel);
    for (const m of text.matchAll(/style=\{\{([^}]*)\}\}/g)) decls(';' + m[1].replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(/,/g, ';').replace(/[\x27\x22]/g, '').replace(/:\s*(\d+)(?=\s*(;|$))/g, ':$1px'), rel);
    if (/\.(m?js|ts)$/.test(rel) && !/className|class=/.test(text)) continue;
    for (const m of text.matchAll(/\b(?:class|className)\s*=\s*[\x22\x27{\x60]([^\x22\x27}\x60]*)/g)) {
      const cls = m[1].split(/\s+/).filter(Boolean);
      for (const c0 of cls) {
        const c = c0.replace(/^([a-z0-9-]+:)+/, '');
        let x;
        if ((x = new RegExp('^(?:bg|text|border|ring|fill|stroke|from|via|to|outline|divide)-((?:' + TW_COLOURS + ')(?:-\\d{2,3})?(?:\\/\\d+)?)$').exec(c))) { add('colour', 'tw:' + x[1], rel); tw++; }
        else if ((x = /^(?:bg|text|border|fill|stroke)-\[(#[0-9a-fA-F]{3,8}|rgba?\([^\]]*\))\]$/.exec(c))) { add('colour', normColour(x[1].replace(/_/g, ' ')), rel); tw++; }
        else if ((x = new RegExp('^text-(' + TW_SIZES + '|\\[[\\d.]+(?:px|rem)\\])$').exec(c))) { add('font size', 'tw:' + x[1], rel); tw++; }
        else if ((x = /^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/.exec(c))) { add('font weight', 'tw:' + x[1], rel); tw++; }
        else if ((x = /^-?(?:p|m|px|py|pt|pr|pb|pl|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|space-x|space-y)-([\d.]+|px|\[[^\]]+\])$/.exec(c))) { add('spacing', 'tw:' + x[1], rel); tw++; }
        else if ((x = /^rounded(?:-[trbl]{1,2})?(?:-(none|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?$/.exec(c))) { add('radius', 'tw:' + (x[1] || 'base'), rel); tw++; }
        else if ((x = /^shadow(?:-(sm|md|lg|xl|2xl|inner|none|\[[^\]]+\]))?$/.exec(c))) { add('shadow', 'tw:' + (x[1] || 'base'), rel); tw++; }
      }
      if (/<button\b[^>]*$/.test(text.slice(Math.max(0, m.index - 200), m.index)) && cls.length) add('button', 'class:' + cls.filter((c) => !/^(w|h|mt|mb|ml|mr|mx|my|hidden|block|flex)-?/.test(c)).sort().join(' ').slice(0, 160), rel);
    }
  }
  const cats = Object.keys(TARGET);
  const stat = {}; let scoreSum = 0; let used = 0;
  for (const k of cats) {
    const arr = [...counts[k]].sort((a, b) => b[1] - a[1]); const total = arr.reduce((s, [, n]) => s + n, 0);
    const H = total ? -arr.reduce((s, [, n]) => s + (n / total) * Math.log2(n / total), 0) : 0;
    const over = Math.max(0, arr.length - TARGET[k]) / (2 * TARGET[k]);
    stat[k] = { distinct: arr.length, uses: total, bits: Math.round(H * 100) / 100, top: arr.slice(0, 6) };
    if (total) { scoreSum += Math.min(1, over); used++; }
  }
  const score = used ? Math.round((100 * scoreSum) / used) : 0;
  const findings = []; const notes = [];
  notes.push('Entropy score: ' + score + '/100 (0 = every category within a small token set, 100 = far more one-off values than a design system would allow). Tailwind classes counted: ' + tw + '.');
  for (const k of cats) { const s = stat[k]; if (!s.uses) continue; notes.push(k + ': ' + s.distinct + ' distinct in ' + s.uses + ' uses (' + s.bits + ' bits; aim for about ' + TARGET[k] + '). Top: ' + s.top.map(([v, n]) => v + ' x' + n).join(', ')); }
  for (const k of cats) {
    const s = stat[k];
    if (s.distinct > TARGET[k] * 2) {
      const once = [...counts[k]].filter(([, n]) => n === 1).map(([v]) => v);
      findings.push({ sev: 'LOW', file: where[k].get(once[0] || s.top[0][0]), what: s.distinct + ' distinct ' + k + ' values (' + once.length + ' used only once), more than twice a typical token set of ' + TARGET[k] + '.', fix: 'Pick a small set (see proposed tokens), define them once as CSS variables or theme tokens, replace the one-offs, and re-run to see the score fall.' });
    }
  }
  // near-duplicate colours
  const hexes = [...counts.colour.keys()].filter((h) => /^#[0-9a-f]{6}$/.test(h)); const pairs = [];
  for (let i = 0; i < hexes.length; i++) for (let j = i + 1; j < hexes.length; j++) { const a = rgb(hexes[i]); const b = rgb(hexes[j]); const d = Math.sqrt(a.reduce((s, x, t) => s + (x - b[t]) ** 2, 0)); if (d > 0 && d < 7) pairs.push(hexes[i] + '~' + hexes[j]); }
  if (pairs.length) findings.push({ sev: 'LOW', file: where.colour.get(pairs[0].split('~')[0]), what: pairs.length + ' pair(s) of near-identical colours: ' + pairs.slice(0, 6).join(', ') + '. Usually one intended colour typed twice.', fix: 'Merge each pair into one token and use it everywhere.' });
  const pick = (k, n) => stat[k].top.slice(0, n).map(([v]) => v).join(', ') || '-';
  notes.push('Proposed tokens (from the most used values): colours ' + pick('colour', 5) + '; font sizes ' + pick('font size', 5) + '; weights ' + pick('font weight', 3) + '; spacing ' + pick('spacing', 6) + '; radius ' + pick('radius', 2) + '; shadow ' + pick('shadow', 2) + '.');
  if (stat.button.distinct > TARGET.button) notes.push('Button styles: ' + stat.button.distinct + ' different declaration sets or class lists. Settle on primary, secondary and danger.');
  if (!files.length) notes.push('No stylesheets or markup found.');
  notes.push('Counts are a lead: the user decides the palette. Apply the tokens, replace one-offs, then re-run and compare the score.');
  return { title: 'design-entropy', findings, notes, score, stats: Object.fromEntries(cats.map((k) => [k, { distinct: stat[k].distinct, uses: stat[k].uses, bits: stat[k].bits, top: stat[k].top }])) };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
