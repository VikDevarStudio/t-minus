#!/usr/bin/env node
// t-minus slides-scan: a zero-dependency linter for .pptx decks (Node 18+).
// It only reads the file. It finds the measurable signs of a generic or
// AI-made deck: purple-blue gradients, rows of icons in circles, identical
// cards, an accent line under every title, palette and font drift, small
// text, likely overflow, decoration over text, repeated layouts, missing
// speaker notes, click-to-reveal content, heavy animation, broken Morph
// pairs, personal data, filler phrases and (with --source) numbers or quotes
// that are not in the source material.
//
//   node slides-scan.mjs deck.pptx [--source notes.md] [--max-mb 25] [--json]
//   node tminus.mjs slides-scan deck.pptx ...   (same thing)
//
// Taste is not measurable: the visual concept, whether a slide feels generic
// and whether an image fits are judged by looking at rendered slides. This
// script gives the evidence; the slides mode in SKILL.md does the judging.
// Exit codes: 0 = no HIGH finding, 1 = usage error, 2 = at least one HIGH.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
// Print to the terminal; a trailing newline in the text is not doubled.
const say = (t) => { const s = String(t); console.log(s.endsWith('\n') ? s.slice(0, -1) : s); };
const warn = (t) => { const s = String(t); console.error(s.endsWith('\n') ? s.slice(0, -1) : s); };


const VERSION = '3.2.0';

// ------------------------------------------------------------------ zip read

const quoted = (v) => '"' + v + '"';

function readZip(file) {
  const buf = fs.readFileSync(file);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip file (is this a .pptx?)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    entries.set(name, { method, csize, usize, lho });
    p += 46 + nlen + xlen + clen;
  }
  return {
    size: buf.length,
    names: [...entries.keys()],
    entry: (name) => entries.get(name),
    read(name) {
      const e = entries.get(name);
      if (!e) return null;
      const lnlen = buf.readUInt16LE(e.lho + 26);
      const lxlen = buf.readUInt16LE(e.lho + 28);
      const start = e.lho + 30 + lnlen + lxlen;
      const data = buf.subarray(start, start + e.csize);
      if (e.method === 0) return Buffer.from(data);
      if (e.method === 8) return zlib.inflateRawSync(data);
      throw new Error(('unsupported zip method ' + e.method + ' in ' + name));
    },
    text(name) { const b = this.read(name); return b ? b.toString('utf8') : null; },
  };
}

// ------------------------------------------------------------------ xml bits

const attr = (s, name) => { const m = String(s).match(new RegExp(('\\s' + name + '="([^"]*)"'))); return m ? m[1] : null; };
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
const dirOf = (p) => p.slice(0, p.lastIndexOf('/'));

function resolveTarget(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = dirOf(base).split('/');
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

function rels(zip, part) {
  const relPath = dirOf(part) + '/_rels/' + part.slice(part.lastIndexOf('/') + 1) + '.rels';
  const x = zip.text(relPath) || '';
  const out = [];
  for (const m of x.matchAll(/<Relationship\b[^>]*>/g)) {
    const t = attr(m[0], 'Target'); const type = attr(m[0], 'Type') || ''; const id = attr(m[0], 'Id');
    if (!t || attr(m[0], 'TargetMode') === 'External') continue;
    out.push({ id, type: type.slice(type.lastIndexOf('/') + 1), target: resolveTarget(part, t) });
  }
  return out;
}

function paragraphs(xml) {
  const out = [];
  for (const m of xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\s[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const inner = m[1] ?? m[2] ?? '';
    const text = [...inner.matchAll(/<a:t>([^<]*)<\/a:t>|<a:t\s[^>]*>([^<]*)<\/a:t>/g)].map((t) => decode(t[1] ?? t[2] ?? '')).join('');
    const sizes = [...inner.matchAll(/<a:(?:rPr|endParaRPr)\b[^>]*\ssz=\x22(\d+)\x22/g)].map((s) => +s[1]);
    const runSizes = [...inner.matchAll(/<a:rPr\b[^>]*\ssz=\x22(\d+)\x22/g)].map((s) => +s[1]);
    out.push({ text, sizes: runSizes.length ? runSizes : sizes, bullet: /<a:buChar|<a:buAutoNum/.test(inner) });
  }
  return out;
}

// ---------------------------------------------------------------- colours

function hexToHsl(hex) {
  const n = parseInt(hex, 16); const r = ((n >> 16) & 255) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2;
  let h = 0; let s = 0;
  if (max !== min) {
    const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
  }
  return { h, s, l };
}
const isNeutral = ({ s, l }) => s < 0.2 || l < 0.12 || l > 0.93;
const FAMILY = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [160, 'green'], [195, 'teal'], [250, 'blue'], [290, 'purple'], [335, 'pink'], [361, 'red']];
const family = (h) => FAMILY.find(([max]) => h < max)[1];

function themeColors(zip) {
  const theme = zip.names.find((n) => /^ppt\/theme\/theme\d+\.xml$/.test(n));
  const x = theme ? zip.text(theme) : '';
  const map = {};
  const scheme = String(x || '').match(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/);
  if (scheme) for (const m of scheme[0].matchAll(/<a:(dk1|lt1|dk2|lt2|accent\d|hlink|folHlink)>([\s\S]*?)<\/a:\1>/g)) {
    const v = String(m[2]).match(/srgbClr val=\x22([0-9A-Fa-f]{6})\x22/) || String(m[2]).match(/lastClr=\x22([0-9A-Fa-f]{6})\x22/);
    if (v) map[m[1]] = v[1].toUpperCase();
  }
  map.tx1 = map.dk1; map.bg1 = map.lt1; map.tx2 = map.dk2; map.bg2 = map.lt2;
  const fonts = [];
  const major = String(x || '').match(/<a:majorFont>[\s\S]*?<a:latin typeface=\x22([^\x22]*)\x22/); const minor = String(x || '').match(/<a:minorFont>[\s\S]*?<a:latin typeface=\x22([^\x22]*)\x22/);
  if (major) fonts.push(major[1]); if (minor) fonts.push(minor[1]);
  return { map, fonts };
}

function colorsIn(xml, theme) {
  const out = [];
  for (const m of xml.matchAll(/<a:srgbClr val=\x22([0-9A-Fa-f]{6})\x22/g)) out.push(m[1].toUpperCase());
  for (const m of xml.matchAll(/<a:schemeClr val=\x22(\w+)\x22/g)) if (theme.map[m[1]]) out.push(theme.map[m[1]]);
  return out;
}

// ---------------------------------------------------------------- shapes

function parseShapes(xml) {
  const tree = String(xml).match(/<p:spTree>([\s\S]*)<\/p:spTree>/);
  if (!tree) return [];
  const shapes = [];
  let order = 0;
  for (const m of tree[1].matchAll(/<p:(sp|pic|cxnSp|graphicFrame)(?=[\s>])[\s\S]*?<\/p:\1>/g)) {
    const s = m[0]; const kind = m[1];
    const nv = String(s).match(/<p:cNvPr\b[^>]*>/);
    const off = String(s).match(/<a:off x=\x22(-?\d+)\x22 y=\x22(-?\d+)\x22\s*\/>/);
    const ext = String(s).match(/<a:ext cx=\x22(\d+)\x22 cy=\x22(\d+)\x22\s*\/>/);
    const ph = String(s).match(/<p:ph\b[^>]*\/?>/);
    const spPr = String(s).match(/<p:spPr\b[\s\S]*?<\/p:spPr>|<p:spPr\s*\/>/);
    const txBody = String(s).match(/<p:txBody>([\s\S]*?)<\/p:txBody>/);
    const paras = txBody ? paragraphs(txBody[1]) : [];
    const text = paras.map((p) => p.text).join('\n').trim();
    shapes.push({
      order: order++, kind,
      id: nv ? attr(nv[0], 'id') : null,
      name: nv ? decode(attr(nv[0], 'name') || '') : '',
      descr: nv ? attr(nv[0], 'descr') : null,
      phType: ph ? (attr(ph[0], 'type') || 'body') : null,
      phIdx: ph ? attr(ph[0], 'idx') : null,
      x: off ? +off[1] : null, y: off ? +off[2] : null, w: ext ? +ext[1] : null, h: ext ? +ext[2] : null,
      geom: (String(s).match(/<a:prstGeom prst=\x22(\w+)\x22/) || [])[1] || (kind === 'pic' ? 'picture' : kind === 'cxnSp' ? 'line' : kind === 'graphicFrame' ? 'frame' : 'custom'),
      grad: spPr && /<a:gradFill/.test(spPr[0]) ? spPr[0] : null,
      fillNone: spPr ? /<a:noFill\s*\/>/.test(spPr[0].replace(/<a:ln[\s\S]*?<\/a:ln>/g, '')) : false,
      alpha: (() => { const a = spPr && String(spPr[0]).match(/<a:solidFill>[\s\S]*?<a:alpha val=\x22(\d+)\x22/); return a ? +a[1] / 1000 : 100; })(),
      spPr: spPr ? spPr[0] : '',
      paras, text,
      autofit: txBody ? (/<a:spAutoFit/.test(txBody[1]) ? 'grow' : /<a:normAutofit/.test(txBody[1]) ? 'shrink' : null) : null,
      fontScale: txBody ? +((String(txBody[1]).match(/<a:normAutofit[^>]*fontScale=\x22(\d+)\x22/) || [0, 100000])[1]) / 100000 : 1,
      txBox: /txBox=\x221\x22/.test(s),
      fonts: [...s.matchAll(/<a:latin typeface=\x22([^\x22]*)\x22/g)].map((f) => f[1]),
      xml: s,
    });
  }
  return shapes;
}

function layoutPlaceholders(zip, layoutPart) {
  const map = {};
  if (!layoutPart) return map;
  const add = (part) => {
    const x = zip.text(part); if (!x) return;
    for (const s of parseShapes(x)) {
      if (!s.phType || s.x === null) continue;
      const k1 = ('type:' + s.phType); const k2 = s.phIdx ? ('idx:' + s.phIdx) : null;
      if (!map[k1]) map[k1] = s; if (k2 && !map[k2]) map[k2] = s;
    }
  };
  add(layoutPart);
  const master = rels(zip, layoutPart).find((r) => r.type === 'slideMaster');
  if (master) add(master.target);
  return map;
}

// ---------------------------------------------------------------- text lists

const CLICHES = [
  // English
  "in today's digital age", "in today's fast-paced world", "in today's world", "in the ever-evolving", 'ever-changing landscape',
  "let's dive in", "let's dive into", "let's explore", 'deep dive', 'unlock the power', 'unlock the potential', 'harness the power',
  'game-changer', 'game changer', 'revolutionize', 'revolutionise', 'seamless', 'seamlessly', 'cutting-edge', 'state-of-the-art',
  'embark on a journey', 'a testament to', 'navigate the complexities', 'at the end of the day', 'take it to the next level',
  'elevate your', 'empower you to', 'paradigm shift', 'synergy', 'delve into', 'in conclusion,', 'thank you for your attention',
  // Indonesian
  'di era digital ini', 'di era digital seperti sekarang', 'di era globalisasi', 'di zaman modern ini', 'seiring perkembangan zaman',
  'mari kita jelajahi', 'mari kita bahas', 'mari kita lihat', 'dalam dunia yang terus berkembang', 'tidak dapat dipungkiri',
  'perlu diingat bahwa', 'solusi inovatif', 'membuka peluang baru', 'sangat penting untuk diperhatikan', 'terima kasih atas perhatiannya',
];
const PATTERNS = [
  [/\bnot only\b[^.\n]{0,80}\bbut also\b/i, 'not only ... but also'],
  [/\btidak hanya\b[^.\n]{0,80}\b(?:tetapi|tapi|namun)\s+juga\b/i, 'tidak hanya ... tetapi juga'],
  [/\bbukan hanya\b[^.\n]{0,80}\b(?:tetapi|tapi|namun|melainkan)\s+juga\b/i, 'bukan hanya ... tetapi juga'],
];
const PII = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, 'email address'],
  [/(?:\+62|\b62|\b0)8\d{1,3}[\s.-]?\d{3,4}[\s.-]?\d{3,5}\b/g, 'Indonesian phone number'],
  [/\+\d{1,3}[\s.-]\(?\d{2,4}\)?[\s.-]\d{3,4}[\s.-]\d{3,4}\b/g, 'phone number'],
  [/\b(?:NIM|NPM|NRP|Student ID|NIS)\s*[:.]?\s*\d{5,}/gi, 'student ID number'],
  [/\b(?:NIK|KTP)\s*[:.]?\s*\d{16}\b/gi, 'national ID number'],
];

function claimsIn(text) {
  const out = [];
  for (const m of text.matchAll(/(?:Rp\s?|\$|€|£|IDR\s?|USD\s?)?\d[\d.,]*\s?(?:%|persen|percent|x\b|×|k\b|K\b|M\b|jt\b|juta|miliar|billion|million|thousand|ribu)?/g)) {
    const raw = m[0].trim();
    const digits = raw.replace(/[^\d]/g, '');
    if (!digits) continue;
    const plainSmall = /^\d{1,2}$/.test(raw);
    if (plainSmall) continue; // slide numbers, list items and small counts are not claims
    if (/^(19|20)\d{2}$/.test(raw)) continue; // a bare year
    out.push({ kind: 'number', raw, key: digits });
  }
  for (const m of text.matchAll(/[“\x22]([^”\x22]{12,200})[”\x22]/g)) out.push({ kind: 'quote', raw: m[1], key: m[1].toLowerCase().replace(/\s+/g, ' ').trim() });
  return out;
}

// ---------------------------------------------------------------- scan

const F = (severity, code, msg, fix) => ({ severity, code, msg, fix });

export function slidesScan(file, opt = {}) {
  const zip = readZip(file);
  const pres = zip.text('ppt/presentation.xml');
  if (!pres) throw new Error('no ppt/presentation.xml: not a PowerPoint file');
  const sz = String(pres).match(/<p:sldSz cx=\x22(\d+)\x22 cy=\x22(\d+)\x22/) || [0, 12192000, 6858000];
  const SW = +sz[1]; const SH = +sz[2];
  const presRels = rels(zip, 'ppt/presentation.xml');
  const order = [...pres.matchAll(/<p:sldId\b[^>]*>/g)].map((m) => attr(m[0], 'r:id')).map((rid) => (presRels.find((r) => r.id === rid) || {}).target).filter(Boolean);
  const theme = themeColors(zip);
  const source = opt.source ? fs.readFileSync(opt.source, 'utf8') : null;
  const sourceDigits = source ? new Set(claimsIn(source).filter((c) => c.kind === 'number').map((c) => c.key)) : null;
  const sourceFlat = source ? source.toLowerCase().replace(/\s+/g, ' ') : null;

  const slides = [];
  const deck = [];
  const colorUse = new Map(); // family -> count of shapes
  const fontUse = new Map();
  let underlineSlides = 0; let animatedSlides = 0; let notesMissing = 0;

  order.forEach((part, i) => {
    const n = i + 1;
    const xml = zip.text(part) || '';
    const r = rels(zip, part);
    const layout = (r.find((x) => x.type === 'slideLayout') || {}).target;
    const phs = layoutPlaceholders(zip, layout);
    const shapes = parseShapes(xml);
    for (const s of shapes) {
      if (s.x === null && s.phType) {
        const l = phs[('idx:' + s.phIdx)] || phs[('type:' + s.phType)] || (s.phType === 'ctrTitle' ? phs['type:title'] : null);
        if (l) { s.x = l.x; s.y = l.y; s.w = l.w; s.h = l.h; s.inherited = true; }
      }
    }
    const f = [];
    const title = shapes.find((s) => s.phType === 'title' || s.phType === 'ctrTitle') || shapes.filter((s) => s.text && s.y !== null).sort((a, b) => a.y - b.y)[0];
    const titleText = title ? title.text.split('\n')[0].slice(0, 70) : '';
    const content = shapes.filter((s) => !['sldNum', 'ftr', 'dt'].includes(s.phType));
    const allText = content.map((s) => s.text).filter(Boolean).join('\n');
    const words = allText.split(/\s+/).filter(Boolean).length;
    const hidden = /<p:sld\b[^>]*\sshow=\x220\x22/.test(xml);

    // gradients
    const bg = String(xml).match(/<p:bg>[\s\S]*?<\/p:bg>/);
    const grads = [...shapes.filter((s) => s.grad).map((s) => s.grad), ...(bg && /<a:gradFill/.test(bg[0]) ? [bg[0]] : [])];
    for (const g of grads) {
      const hues = colorsIn(g, theme).map(hexToHsl).filter((c) => !isNeutral(c)).map((c) => c.h);
      const bluePurple = hues.length >= 2 && hues.every((h) => h >= 190 && h <= 320) && Math.max(...hues) - Math.min(...hues) >= 20;
      if (bluePurple) { f.push(F('MEDIUM', 'purple-blue-gradient', 'Blue-to-purple gradient, the most common look of AI-made decks.', 'Use one flat colour from your palette, or a photo or diagram that belongs to this topic.')); break; }
    }
    if (grads.length && !f.some((x) => x.code === 'purple-blue-gradient')) f.push(F('LOW', 'gradient', (grads.length + ' gradient fill(s). Fine if it is part of the design concept, otherwise it reads as template decoration.'), 'Keep gradients only where the design concept calls for them.'));

    // colours and fonts
    for (const s of content) {
      const fams = new Set(colorsIn(s.spPr + (s.xml.match(/<a:rPr[\s\S]*?<\/a:rPr>/g) || []).join(''), theme).map(hexToHsl).filter((c) => !isNeutral(c)).map((c) => family(c.h)));
      for (const fm of fams) colorUse.set(fm, (colorUse.get(fm) || 0) + 1);
      for (const ft of s.fonts) if (!ft.startsWith('+') && !/symbol|wingdings|webdings/i.test(ft)) fontUse.set(ft, (fontUse.get(ft) || 0) + 1);
    }

    // small text (footers, slide numbers and dates do not count)
    let minSz = Infinity;
    for (const s of content) for (const p of s.paras) if (p.text.trim()) for (const z of p.sizes) minSz = Math.min(minSz, Math.round(z * s.fontScale));
    if (minSz < 1800) f.push(F(minSz < 1200 ? 'HIGH' : 'MEDIUM', 'small-text', ('Smallest text is ' + (minSz / 100) + 'pt. People at the back cannot read text under about 18pt.'), 'Cut words until the rest fits at 18pt or more, or move detail into the speaker notes.'));

    // overflow estimate (character widths are approximate; confirm on the rendered slide)
    for (const s of content) {
      if (!s.text || !s.w || !s.h || s.y === null) continue;
      const wPt = s.w / 12700 - 14.4; const hPt = s.h / 12700 - 7.2;
      if (wPt <= 0) continue;
      let need = 0;
      for (const p of s.paras) {
        const size = ((p.sizes.length ? Math.max(...p.sizes) : 1800) / 100) * s.fontScale;
        const perLine = Math.max(1, Math.floor(wPt / (size * 0.52)));
        need += Math.max(1, Math.ceil(p.text.length / perLine)) * size * 1.2;
      }
      if (need <= hPt * 1.15 || need - hPt <= 12) continue;
      if (s.autofit === 'shrink') continue; // PowerPoint shrinks the text instead; small-text covers the result
      if (s.autofit === 'grow') {
        const bottom = s.y + (need + 7.2) * 12700;
        const hit = content.find((o) => o !== s && o.text && o.y !== null && o.w && o.y > s.y && o.y < bottom && o.x < s.x + s.w && o.x + o.w > s.x);
        if (bottom > SH) f.push(F('HIGH', 'overflow', ('Text in "' + s.name + '" grows its box past the bottom of the slide (needs about ' + Math.round(need) + 'pt of height).'), 'Shorten the text or split the slide. Check the rendered slide to confirm.'));
        else if (hit) f.push(F('HIGH', 'overflow', ('Text in "' + s.name + '" grows its box into "' + hit.name + '" (needs about ' + Math.round(need) + 'pt, the box is ' + Math.round(hPt) + 'pt).'), 'Shorten the text or move the boxes apart. Check the rendered slide to confirm.'));
        continue;
      }
      f.push(F('HIGH', 'overflow', ('Text in "' + s.name + '" probably runs past its box (needs about ' + Math.round(need) + 'pt of height, box is ' + Math.round(hPt) + 'pt).'), 'Shorten the text or split the slide. Check the rendered slide to confirm.'));
    }

    // crowded and empty
    const maxParas = Math.max(0, ...content.map((s) => s.paras.filter((p) => p.text.trim()).length));
    const visuals = shapes.filter((s) => s.kind === 'pic' || s.kind === 'graphicFrame').length;
    if (words > 80 || maxParas > 7) f.push(F('MEDIUM', 'crowded', words + ' words' + (maxParas > 7 ? ' and ' + maxParas + ' lines in one box' : '') + ': this reads as a document, not a slide.', 'Keep one idea per slide, about 40 words at most. Move the rest to the notes or a second slide.'));
    else if (words < 6 && !visuals && content.length <= 2 && n !== 1 && n !== order.length) f.push(F('LOW', 'empty', ('Only ' + words + ' word(s) and no picture, chart or diagram: the slide feels empty.'), 'Add one element that carries the point: a diagram, a real photo, a big number from your source, or merge it with the next slide.'));

    // icons in circles, identical cards, accent line
    const circles = content.filter((s) => s.geom === 'ellipse' && s.w && Math.abs(s.w - s.h) < s.w * 0.1 && s.w < SW * 0.22);
    const rowGroups = groupRow(circles, SH);
    if (rowGroups.some((g) => g.length >= 3)) f.push(F('MEDIUM', 'icon-row', ((Math.max(...rowGroups.map((g) => g.length))) + ' same-size circles in a row (icons in circles), a stock AI layout.'), 'Show the items another way that fits this topic: a timeline, a real diagram, numbered steps, or one strong image.'));
    const cards = content.filter((s) => ['rect', 'roundRect', 'snip1Rect', 'round2SameRect'].includes(s.geom) && s.w && s.w < SW * 0.4 && s.h > SH * 0.15 && !s.fillNone);
    const cardRows = groupRow(cards, SH, true);
    const sameCards = cardRows.filter((g) => g.length >= 3);
    if (sameCards.length) f.push(F('MEDIUM', 'identical-cards', (sameCards[0].length + ' identical cards side by side, the most common AI slide layout.'), 'Vary the shape to match the content: a comparison table, a before/after, a ranked list, or a single focus item with the rest smaller.'));
    if (title && title.y !== null && title.h) {
      const tb = title.y + title.h;
      const line = content.find((s) => s !== title && s.w && s.h !== null && s.y !== null && (s.geom === 'line' || s.h < SH * 0.02) && s.w > SW * 0.03 && s.y >= tb - SH * 0.04 && s.y <= tb + SH * 0.1);
      if (line) underlineSlides++;
    }

    // decoration covering text
    for (const deco of content) {
      if (deco.text || deco.kind === 'graphicFrame' || deco.w === null || deco.fillNone || deco.alpha < 25) continue;
      for (const t of content) {
        if (!t.text || t.order >= deco.order || t.w === null) continue;
        const ov = overlap(deco, t);
        if (ov > 0.25 * t.w * t.h) { f.push(F('HIGH', 'covers-text', ('"' + deco.name + '" sits on top of text in "' + t.name + '".'), 'Move the decoration behind the text (send to back) or out of the text area.')); break; }
      }
    }

    // personal data
    const piiText = shapes.map((s) => s.text).join('\n');
    const piiFound = new Set();
    for (const [re, label] of PII) for (const m of piiText.matchAll(re)) piiFound.add((label + ': ' + mask(m[0])));
    if (piiFound.size) f.push(F('HIGH', 'personal-data', 'Personal data on the slide: ' + [...piiFound].join(', ') + '.', 'Remove it unless the audience must have it. Never put ID numbers or phone numbers on a shared deck.'));

    // filler phrases
    const lower = allText.toLowerCase();
    const cl = CLICHES.filter((c) => lower.includes(c));
    for (const [re, label] of PATTERNS) if (re.test(allText)) cl.push(label);
    if (cl.length) f.push(F('MEDIUM', 'filler', 'Filler phrases: ' + cl.map(quoted).join(', ') + '.', 'Say the specific thing instead: a fact, a name, a number from your source.'));

    // claims against the source
    let claimText = allText;
    for (const [re] of PII) claimText = claimText.replace(re, ' ');
    const claims = claimsIn(claimText);
    if (source) {
      const missing = claims.filter((c) => (c.kind === 'number' ? !sourceDigits.has(c.key) && !sourceFlat.includes(c.raw.toLowerCase()) : !sourceFlat.includes(c.key)));
      if (missing.length) f.push(F('HIGH', 'not-in-source', 'Not found in the source: ' + missing.map((c) => quoted(c.raw.slice(0, 50))).join(', ') + '.', 'Remove it, or add where it comes from. Never present a number or quote the source does not contain.'));
    }

    // speaker notes
    const notesPart = (r.find((x) => x.type === 'notesSlide') || {}).target;
    let notes = '';
    if (notesPart) { const nx = zip.text(notesPart) || ''; notes = parseShapes(nx).filter((s) => s.phType === 'body').map((s) => s.text).join(' ').trim(); }
    if (!notes) { notesMissing++; f.push(F('LOW', 'no-notes', 'No speaker notes.', 'Write what you will say: the point of the slide in two or three sentences.')); }

    // transitions and animation
    const transition = String(xml).match(/<p:transition\b[\s\S]*?(?:<\/p:transition>|\/>)/);
    const morph = /:morph\b|<p:morph\b|<morph\b/.test(xml);
    const timing = String(xml).match(/<p:timing>[\s\S]*<\/p:timing>/);
    let clickEntr = 0; let anims = 0; const hiddenTargets = new Set();
    if (timing) {
      const starts = [...timing[0].matchAll(/<p:cTn\b[^>]*presetClass=\x22(entr|emph|exit|path)\x22[^>]*>/g)];
      starts.forEach((m, k) => {
        anims++;
        const seg = timing[0].slice(m.index, k + 1 < starts.length ? starts[k + 1].index : undefined);
        const spid = (String(seg).match(/<p:spTgt spid=\x22(\d+)\x22/) || [])[1];
        if (m[1] === 'entr' && /nodeType=\x22clickEffect\x22/.test(m[0])) { clickEntr++; if (spid) hiddenTargets.add(spid); }
      });
    }
    if (anims) animatedSlides++;
    const hiddenMain = shapes.filter((s) => hiddenTargets.has(s.id) && s.text);
    if (hiddenMain.length) f.push(F('MEDIUM', 'click-to-reveal', hiddenMain.length + ' text block(s) stay hidden until a click (' + hiddenMain.map((s) => quoted(s.name)).join(', ') + ').', 'Show content when the slide opens. Keep click reveals for a real build-up only, such as steps of a process.'));
    if (anims > 4) f.push(F('MEDIUM', 'heavy-animation', (anims + ' animations on one slide.'), 'Keep at most two or three purposeful animations, or use one Morph transition instead.'));

    const bang = shapes.filter((s) => s.name.startsWith('!!')).map((s) => s.name);
    const dupBang = bang.filter((nm, k) => bang.indexOf(nm) !== k);
    if (dupBang.length) f.push(F('HIGH', 'morph-duplicate', 'Two objects share the Morph name ' + [...new Set(dupBang)].join(', ') + ' on one slide: PowerPoint may pair the wrong one.', 'Give each !! name to exactly one object per slide.'));

    slides.push({ n, part, title: titleText, words, hidden, layout, shapes, bang, morph, transition: transition ? transition[0] : null, notes: notes.length, findings: f, claims: source ? undefined : claims.map((c) => c.raw.slice(0, 60)) });
  });

  // cross-slide checks
  for (let i = 1; i < slides.length; i++) {
    const a = slides[i - 1]; const b = slides[i];
    const shared = b.bang.filter((nm) => a.bang.includes(nm));
    if (b.morph && !shared.length) b.findings.push(F('MEDIUM', 'morph-unpaired', 'Morph transition, but no object shares a !! name with the previous slide, so nothing is paired on purpose.', 'Name the object that should move !!Name on both slides, or use a fade if the slides are unrelated.'));
    if (!b.morph && shared.length) b.findings.push(F('MEDIUM', 'morph-missing', 'Objects ' + shared.join(', ') + ' are paired with the previous slide but the transition is not Morph.', 'Set the transition of this slide to Morph, or rename the objects.'));
  }
  for (let i = 2; i < slides.length; i++) {
    const sig = (s) => s.shapes.filter((x) => !['sldNum', 'ftr', 'dt'].includes(x.phType)).map((x) => (x.kind + ':' + x.geom + ':' + q(x.x, SW) + ':' + q(x.y, SH) + ':' + q(x.w, SW) + ':' + q(x.h, SH))).sort().join('|');
    const [a, b, c] = [slides[i - 2], slides[i - 1], slides[i]];
    if (sig(a) && sig(a) === sig(b) && sig(b) === sig(c) && !c.findings.some((x) => x.code === 'repeated-layout') && !b.findings.some((x) => x.code === 'repeated-layout')) c.findings.push(F('LOW', 'repeated-layout', ('Slides ' + a.n + ' to ' + c.n + ' use exactly the same layout and decoration.'), 'Change the layout where the content changes: a big number, a picture, a diagram, a quote.'));
  }

  // deck-level checks
  const families = [...colorUse.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]);
  if (families.length > 2) deck.push(F('MEDIUM', 'palette-drift', families.length + ' colour families are used (' + families.map(([fm, c]) => fm + ' x' + c).join(', ') + '). A strong deck has one dominant colour and one accent.', 'Pick one main colour and one accent from your design concept and recolour the rest to neutrals.'));
  const fonts = [...fontUse.keys()];
  if (fonts.length > 2) deck.push(F('LOW', 'font-drift', fonts.length + ' fonts set by hand: ' + fonts.join(', ') + '.', 'Use one heading font and one body font, set in the theme.'));
  if (underlineSlides >= 3 && underlineSlides >= slides.length * 0.5) deck.push(F('MEDIUM', 'title-underline', (underlineSlides + ' of ' + slides.length + ' slides have an accent line under the title, a stock AI decoration.'), 'Drop the lines. Let size, weight and space separate the title.'));
  if (slides.length >= 4 && animatedSlides > slides.length * 0.6) deck.push(F('LOW', 'animation-everywhere', (animatedSlides + ' of ' + slides.length + ' slides have animations.'), 'Animate only where motion explains something.'));
  if (notesMissing && notesMissing === slides.length) deck.push(F('MEDIUM', 'no-notes-at-all', 'No slide has speaker notes.', 'Write notes for every slide so the presenter has the script.'));
  const maxMb = opt['max-mb'] ? +opt['max-mb'] : 25;
  const mb = zip.size / 1048576;
  const bigMedia = zip.names.filter((nm) => nm.startsWith('ppt/media/') && zip.entry(nm).usize > 2 * 1048576);
  if (mb > maxMb) deck.push(F('MEDIUM', 'file-size', ('File is ' + mb.toFixed(1) + ' MB, over the ' + maxMb + ' MB target.'), 'Compress pictures to about 150 to 200 dpi and remove unused media.'));
  if (bigMedia.length) deck.push(F('LOW', 'big-media', bigMedia.length + ' picture(s) over 2 MB: ' + bigMedia.map((x) => x.slice(10)).join(', ') + '.', 'Resize pictures to the size they are shown at.'));

  const all = [...deck, ...slides.flatMap((s) => s.findings)];
  const bySeverity = (sev) => all.filter((x) => x.severity === sev).length;
  return {
    tool: 't-minus slides-scan', version: VERSION, file: path.basename(file), slides: slides.length, mb: +mb.toFixed(2),
    size: (SW / 914400).toFixed(2) + 'x' + (SH / 914400).toFixed(2) + ' in', source: opt.source ? path.basename(opt.source) : null,
    totals: { HIGH: bySeverity('HIGH'), MEDIUM: bySeverity('MEDIUM'), LOW: bySeverity('LOW') }, colours: Object.fromEntries(families), fonts,
    deck, perSlide: slides.map((s) => ({ n: s.n, title: s.title, words: s.words, hidden: s.hidden, notes: s.notes > 0, morph: s.morph, morphNames: s.bang, findings: s.findings, claimsToCheck: s.claims })),
  };
}

function groupRow(items, SH, sameSize = false) {
  const groups = [];
  for (const s of items) {
    const cy = s.y + s.h / 2;
    const g = groups.find((gr) => Math.abs(gr.cy - cy) < SH * 0.03 && (!sameSize || (Math.abs(gr.w - s.w) < gr.w * 0.05 && Math.abs(gr.h - s.h) < gr.h * 0.05)) && (sameSize || Math.abs(gr.w - s.w) < gr.w * 0.1));
    if (g) g.items.push(s); else groups.push({ cy, w: s.w, h: s.h, items: [s] });
  }
  return groups.map((g) => g.items);
}
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const q = (v, total) => (v === null ? 'x' : Math.round((v / total) * 20));
const mask = (s) => (s.length <= 4 ? '****' : s.slice(0, 2) + '*'.repeat(Math.min(8, s.length - 4)) + s.slice(-2));

export function formatSlides(r) {
  const NL = '\n';
  const lines = [];
  lines.push('t-minus slides-scan: ' + r.file + ' (' + r.slides + ' slides, ' + r.mb + ' MB, ' + r.size + ')');
  lines.push('  ' + r.totals.HIGH + ' high, ' + r.totals.MEDIUM + ' medium, ' + r.totals.LOW + ' low' + (r.source ? '; numbers and quotes checked against ' + r.source : ''));
  const item = (x) => { lines.push('  [' + x.severity + '] ' + x.msg); lines.push('      Fix: ' + x.fix); };
  if (r.deck.length) { lines.push('', 'Whole deck:'); r.deck.forEach(item); }
  for (const s of r.perSlide) {
    if (!s.findings.length) continue;
    lines.push('', 'Slide ' + s.n + (s.title ? ' ' + quoted(s.title) : '') + (s.hidden ? ' (hidden)' : '') + ':');
    s.findings.forEach(item);
  }
  const claims = r.perSlide.filter((s) => s.claimsToCheck && s.claimsToCheck.length);
  if (claims.length) {
    lines.push('', 'Numbers and quotes to check against the source (run again with --source <file> to check them automatically):');
    for (const s of claims) lines.push('  Slide ' + s.n + ': ' + s.claimsToCheck.map(quoted).join(', '));
  }
  lines.push('', 'Not measurable here, judge from the rendered slides: one specific visual concept, images that fit the topic, hierarchy and taste.');
  return lines.join(NL) + NL;
}

export function cmdSlides(pos, opt) {
  if (!pos[0]) { warn('usage: slides-scan <deck.pptx> [--source notes.md] [--max-mb 25] [--json]\n'); return 1; }
  const r = slidesScan(pos[0], opt);
  if (opt.json) say(JSON.stringify(r, null, 2)); else say(formatSlides(r));
  return r.totals.HIGH ? 2 : 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const argv = process.argv.slice(2); const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) { const nx = argv[i + 1]; if (nx !== undefined && !nx.startsWith('--')) { opt[a.slice(2)] = nx; i++; } else opt[a.slice(2)] = true; } else pos.push(a); }
  try { process.exitCode = cmdSlides(pos, opt); } catch (e) { warn('t-minus slides-scan: ' + e.message); process.exitCode = 1; }
}
