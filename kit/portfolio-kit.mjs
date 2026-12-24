#!/usr/bin/env node
// Portfolio Kit: one file that is both the command-line tool and the shared rule library.
// Node 20+ and the standard library only, so a project can run it without `npm install`.
//
//   node portfolio-kit.mjs check [path] [--json] [--contract <url|path>] [--repo <owner/name>]
//   node portfolio-kit.mjs version
//
// `check` validates a project's portfolio.json and pictures against the contract the portfolio
// publishes at https://yorkerhodes3.github.io/portfolio/kit/. Exit 0 = pass (warnings allowed),
// 1 = errors, 2 = could not check. See kit/SPECIFICATION.md and kit/README.md.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const KIT_VERSION = '0.4.0';
export const SCHEMA_VERSION = 1;
export const CUTOFF = '2026-01-01';
export const DEFAULT_CONTRACT = 'https://yorkerhodes3.github.io/portfolio/kit/kit.json';
export const CACHE_MAX_AGE_DAYS = 7;
export const PICTURE_MAX_SIDE = 1600;
export const PICTURE_WARN_BYTES = 250 * 1024;

// The card layout where a title must fit on one line (spec §8, plan D-06).
export const REFERENCE_LAYOUT = Object.freeze({
  viewportWidth: 1280,
  titleWidthPx: 334,
  font: 'Bebas Neue',
  fontSizePx: 30,
  letterSpacingEm: 0.02,
  textTransform: 'uppercase',
});

// ---------------------------------------------------------------- schema validation
// A small JSON Schema validator for the keywords the record schema uses. It follows Ajv's evaluation
// order and English messages (Ajv 8, allErrors), so a project sees exactly what the portfolio's refresh
// reports. A schema with any other keyword is refused (exit 2) rather than half-checked.

const ANNOTATIONS = ['$schema', '$id', '$comment', '$defs', 'title', 'description', 'default', 'examples'];
const VALIDATION = ['type', 'const', 'enum', 'maxLength', 'minLength', 'pattern', 'format', 'maxItems', 'minItems', 'uniqueItems', 'items', 'required', 'additionalProperties', 'properties', '$ref'];
export const SUPPORTED_KEYWORDS = Object.freeze([...ANNOTATIONS, ...VALIDATION]);
const JSON_TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'];
// Ajv groups typed keywords by data type, in this order; untyped keywords (const, enum) run first.
const GROUPS = [['number', ['format']], ['string', ['maxLength', 'minLength', 'pattern', 'format']], ['array', ['maxItems', 'minItems', 'items', 'uniqueItems']], ['object', ['required', 'additionalProperties', 'properties']]];

// The date and uri checks are copied from ajv-formats 3.0.1 ("full" mode), MIT License,
// Copyright (c) 2020 Evgeny Poberezkin, so the kit and the portfolio agree on every value.
const DATE = /^(\d\d\d\d)-(\d\d)-(\d\d)$/;
const DAYS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeapYear = year => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
const NOT_URI_FRAGMENT = /\/|:/;
const URI = /^(?:[a-z][a-z0-9+\-.]*:)(?:\/?\/(?:(?:[a-z0-9\-._~!$&'()*+,;=:]|%[0-9a-f]{2})*@)?(?:\[(?:(?:(?:(?:[0-9a-f]{1,4}:){6}|::(?:[0-9a-f]{1,4}:){5}|(?:[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){4}|(?:(?:[0-9a-f]{1,4}:){0,1}[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){3}|(?:(?:[0-9a-f]{1,4}:){0,2}[0-9a-f]{1,4})?::(?:[0-9a-f]{1,4}:){2}|(?:(?:[0-9a-f]{1,4}:){0,3}[0-9a-f]{1,4})?::[0-9a-f]{1,4}:|(?:(?:[0-9a-f]{1,4}:){0,4}[0-9a-f]{1,4})?::)(?:[0-9a-f]{1,4}:[0-9a-f]{1,4}|(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?))|(?:(?:[0-9a-f]{1,4}:){0,5}[0-9a-f]{1,4})?::[0-9a-f]{1,4}|(?:(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4})?::)|[Vv][0-9a-f]+\.[a-z0-9\-._~!$&'()*+,;=:]+)\]|(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)|(?:[a-z0-9\-._~!$&'()*+,;=]|%[0-9a-f]{2})*)(?::\d*)?(?:\/(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})*)*|\/(?:(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})+(?:\/(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})*)*)?|(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})+(?:\/(?:[a-z0-9\-._~!$&'()*+,;=:@]|%[0-9a-f]{2})*)*)(?:\?(?:[a-z0-9\-._~!$&'()*+,;=:@/?]|%[0-9a-f]{2})*)?(?:#(?:[a-z0-9\-._~!$&'()*+,;=:@/?]|%[0-9a-f]{2})*)?$/i;
const FORMATS = {
  date(str) {
    const m = DATE.exec(str);
    if (!m) return false;
    const year = +m[1], month = +m[2], day = +m[3];
    return month >= 1 && month <= 12 && day >= 1 && day <= (month === 2 && isLeapYear(year) ? 29 : DAYS[month]);
  },
  uri: str => NOT_URI_FRAGMENT.test(str) && URI.test(str),
};

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isType = (type, v) => type === 'object' ? isObject(v)
  : type === 'array' ? Array.isArray(v)
    : type === 'null' ? v === null
      : type === 'integer' ? Number.isInteger(v)
        : type === 'number' ? typeof v === 'number' && Number.isFinite(v)
          : typeof v === type;
const charLength = s => [...s].length; // Ajv counts Unicode code points
const pointer = key => `/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`;

function deepEqual(a, b) {
  if (a === b) return true;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return a !== a && b !== b; // NaN
}

function resolveRef(root, ref) {
  let node = root;
  for (const part of ref.slice(2).split('/')) node = node?.[decodeURIComponent(part).replace(/~1/g, '/').replace(/~0/g, '~')];
  if (node === undefined) throw new Error(`Cannot resolve $ref ${ref}`);
  return node;
}

/** Keywords, formats or references in a schema that this kit cannot validate. Empty means supported. */
export function unsupportedKeywords(schema) {
  const found = [];
  const visit = (node, at) => {
    if (typeof node === 'boolean') return;
    if (!isObject(node)) { found.push(`${at || '(root)'}: not a schema`); return; }
    for (const key of Object.keys(node)) if (!SUPPORTED_KEYWORDS.includes(key)) found.push(`${at}/${key}`);
    if (node.$ref !== undefined && (typeof node.$ref !== 'string' || !node.$ref.startsWith('#/') || Object.keys(node).some(k => VALIDATION.includes(k) && k !== '$ref'))) found.push(`${at}/$ref (only a local "#/" reference on its own is supported)`);
    if (node.format !== undefined && !Object.hasOwn(FORMATS, node.format)) found.push(`${at}/format "${node.format}"`);
    if (node.type !== undefined && ![].concat(node.type).every(t => JSON_TYPES.includes(t))) found.push(`${at}/type`);
    for (const [key, sub] of Object.entries(node.properties || {})) visit(sub, `${at}/properties${pointer(key)}`);
    for (const [key, sub] of Object.entries(node.$defs || {})) visit(sub, `${at}/$defs${pointer(key)}`);
    if (node.items !== undefined) visit(node.items, `${at}/items`);
    if (isObject(node.additionalProperties)) visit(node.additionalProperties, `${at}/additionalProperties`);
  };
  visit(schema, '');
  return found;
}

function duplicateItems(items, itemSchema) {
  const itemTypes = itemSchema?.type === undefined ? [] : [].concat(itemSchema.type);
  if (itemTypes.length && !itemTypes.some(t => t === 'object' || t === 'array')) {
    const indices = {};
    for (let i = items.length - 1; i >= 0; i--) {
      let item = items[i];
      if (!itemTypes.some(t => isType(t, item))) continue;
      if (itemTypes.length > 1 && typeof item === 'string') item += '_';
      if (typeof indices[item] === 'number') return { i, j: indices[item] };
      indices[item] = i;
    }
    return null;
  }
  for (let i = items.length - 1; i >= 0; i--) for (let j = i - 1; j >= 0; j--) if (deepEqual(items[i], items[j])) return { i, j };
  return null;
}

function validateNode(schema, data, path, out, root) {
  if (schema === true) return;
  if (schema === false) { out.push([path, 'boolean schema is false']); return; }
  if (schema.$ref !== undefined) { validateNode(resolveRef(root, schema.$ref), data, path, out, root); return; }
  const say = (message, extra = '') => out.push([path, message, extra]);
  const types = schema.type === undefined ? [] : [].concat(schema.type);
  const hasRules = type => GROUPS.find(([t]) => t === type)?.[1].some(k => schema[k] !== undefined) || false;
  const checkTypes = types.length > 0 && !(types.length === 1 && hasRules(types[0]));
  if (checkTypes && !types.some(t => isType(t, data))) say(`must be ${types.join(',')}`);
  if (schema.const !== undefined && !deepEqual(data, schema.const)) say('must be equal to constant');
  if (schema.enum !== undefined && !schema.enum.some(v => deepEqual(v, data))) say('must be equal to one of the allowed values');
  for (const [type, keywords] of GROUPS) {
    if (!keywords.some(k => schema[k] !== undefined)) continue;
    if (!isType(type, data)) {
      if (!checkTypes && types.length === 1 && types[0] === type) say(`must be ${type}`);
      continue;
    }
    if (type === 'string') {
      if (schema.maxLength !== undefined && charLength(data) > schema.maxLength) say(`must NOT have more than ${schema.maxLength} characters`);
      if (schema.minLength !== undefined && charLength(data) < schema.minLength) say(`must NOT have fewer than ${schema.minLength} characters`);
      if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(data)) say(`must match pattern "${schema.pattern}"`);
      if (schema.format !== undefined && !FORMATS[schema.format](data)) say(`must match format "${schema.format}"`);
    } else if (type === 'array') {
      if (schema.maxItems !== undefined && data.length > schema.maxItems) say(`must NOT have more than ${schema.maxItems} items`);
      if (schema.minItems !== undefined && data.length < schema.minItems) say(`must NOT have fewer than ${schema.minItems} items`);
      // Ajv evaluates items before uniqueItems (items2020 is declared `before: "uniqueItems"`).
      if (schema.items !== undefined) data.forEach((item, i) => validateNode(schema.items, item, `${path}/${i}`, out, root));
      if (schema.uniqueItems === true && data.length > 1) {
        const dup = duplicateItems(data, schema.items);
        if (dup) say(`must NOT have duplicate items (items ## ${dup.j} and ${dup.i} are identical)`);
      }
    } else if (type === 'object') {
      for (const name of schema.required || []) if (data[name] === undefined) say(`must have required property '${name}'`);
      const props = schema.properties || {};
      if (schema.additionalProperties !== undefined && schema.additionalProperties !== true) {
        for (const key in data) {
          if (Object.hasOwn(props, key)) continue;
          if (schema.additionalProperties === false) say('must NOT have additional properties', key);
          else validateNode(schema.additionalProperties, data[key], `${path}${pointer(key)}`, out, root);
        }
      }
      for (const [key, sub] of Object.entries(props)) if (data[key] !== undefined) validateNode(sub, data[key], `${path}${pointer(key)}`, out, root);
    }
  }
}

/** Schema problems as "<path> <message>" strings, identical to the portfolio's Ajv-based validator. */
export function schemaProblems(schema, data) {
  const out = [];
  validateNode(schema, data, '', out, schema);
  return out.map(([path, message, extra]) => `${path || '(record)'} ${message}${extra ? `: ${extra}` : ''}`);
}

// ---------------------------------------------------------------- portfolio rules
// The rules the portfolio applies after the schema passes. src/lib/validate.mjs imports these.

/** Vocabulary, picture, cutoff and private-source rules. Assumes the record already matches the schema. */
export function semanticProblems(record, { vocab, repo, cutoff = CUTOFF } = {}) {
  const problems = [];
  const methods = vocab.facets.method.tags, domains = vocab.facets.domain.tags, known = (map, key) => Object.hasOwn(map, key);
  for (const t of record.methodTags) if (!known(methods, t)) problems.push(`/methodTags unknown tag "${t}" (add it to catalog/tags.json first)`);
  for (const t of record.domainTags) if (!known(domains, t)) problems.push(`/domainTags unknown tag "${t}"`);
  if (!known(vocab.kinds, record.kind)) problems.push(`/kind unknown "${record.kind}"`);
  if (!known(vocab.roles, record.contribution.role)) problems.push(`/contribution/role unknown "${record.contribution.role}"`);
  if (!known(vocab.evidenceLevels, record.evidence.level)) problems.push(`/evidence/level unknown "${record.evidence.level}"`);
  const ids = record.images.map(i => i.id);
  if (new Set(ids).size !== ids.length) problems.push('/images ids must be distinct');
  if (new Set(record.images.map(i => i.src)).size !== ids.length) problems.push('/images must be three different pictures');
  if (!ids.includes(record.defaultImageId)) problems.push(`/defaultImageId "${record.defaultImageId}" is not one of the three images`);
  if (repo && record.repo.toLowerCase() !== repo.toLowerCase() && !(record.aliases || []).some(a => a.toLowerCase() === repo.toLowerCase())) problems.push(`/repo "${record.repo}" does not match the repository it was read from (${repo})`);
  if (record.contribution.date < cutoff) problems.push(`/contribution/date is before the ${cutoff} cutoff`);
  if (record.sourceVisibility === 'private') {
    if (record.methodTags.includes('open-source')) problems.push('/methodTags private-source case studies must not be tagged open-source');
    const localImage = /^\.portfolio\/[a-z0-9][a-z0-9-]*\.(webp|png|jpe?g|gif)$/;
    for (const image of record.images) if (!localImage.test(image.src)) problems.push(`/images/${image.id}/src must be an approved local .portfolio image`);
    if (record.icons?.shareImage && !localImage.test(record.icons.shareImage)) problems.push('/icons/shareImage must be an approved local .portfolio image');
    for (const link of record.evidence.links) {
      const url = new URL(link.url);
      if (url.hostname.toLowerCase() === 'github.com' && (url.pathname.toLowerCase() === `/${record.repo.toLowerCase()}` || url.pathname.toLowerCase().startsWith(`/${record.repo.toLowerCase()}/`))) problems.push('/evidence/links must not present private repository contents as public evidence');
    }
  }
  return problems;
}

/** Everything the portfolio's refresh checks in a record: schema first, then the portfolio rules. */
export function validateRecord(record, { schema, vocab, repo, cutoff = CUTOFF }) {
  const problems = schemaProblems(schema, record);
  return problems.length ? problems : semanticProblems(record, { vocab, repo, cutoff });
}

// ---------------------------------------------------------------- pictures

/** Format, size and animation read from a picture's header bytes, or null if it is not WebP, PNG, JPEG or GIF. */
export function pictureInfo(bytes) {
  const b = Buffer.from(bytes);
  try {
    if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a && b.toString('ascii', 12, 16) === 'IHDR') {
      let animated = false;
      for (let pos = 8; pos + 8 <= b.length;) {
        const type = b.toString('ascii', pos + 4, pos + 8);
        if (type === 'acTL') animated = true;
        if (type === 'IDAT' || type === 'IEND') break;
        pos += 12 + b.readUInt32BE(pos);
      }
      return { format: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20), animated };
    }
    if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
      for (let pos = 2; pos + 4 <= b.length;) {
        if (b[pos] !== 0xff) return null;
        const marker = b[pos + 1];
        if (marker === 0xff) { pos++; continue; }
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { pos += 2; continue; }
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { format: 'jpeg', width: b.readUInt16BE(pos + 7), height: b.readUInt16BE(pos + 5), animated: false };
        pos += 2 + b.readUInt16BE(pos + 2);
      }
      return null;
    }
    if (b.length >= 13 && /^GIF8[79]a$/.test(b.toString('ascii', 0, 6))) {
      let pos = 13 + (b[10] & 0x80 ? 3 * 2 ** ((b[10] & 7) + 1) : 0), frames = 0;
      const skipBlocks = () => { while (pos < b.length && b[pos]) pos += b[pos] + 1; pos++; };
      while (pos < b.length && b[pos] !== 0x3b) {
        if (b[pos] === 0x21) { pos += 2; skipBlocks(); }
        else if (b[pos] === 0x2c) { frames++; const packed = b[pos + 9]; pos += 10 + (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0) + 1; skipBlocks(); }
        else break;
      }
      return { format: 'gif', width: b.readUInt16LE(6), height: b.readUInt16LE(8), animated: frames > 1 };
    }
    if (b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const chunk = b.toString('ascii', 12, 16);
      if (chunk === 'VP8 ') return { format: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, animated: false };
      if (chunk === 'VP8L') { const bits = b.readUInt32LE(21); return { format: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, animated: false }; }
      if (chunk === 'VP8X') return { format: 'webp', width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1, animated: (b[20] & 0x02) !== 0 };
    }
  } catch { /* truncated header */ }
  return null;
}

const KB = n => `${Math.round(n / 1024)} KB`;

// Walks a repository-relative path one name at a time: "file", "missing", "case" (only a different
// letter case exists, which a case-insensitive disk would hide) or "symlink".
function repositoryPath(dir, rel) {
  let current = dir;
  for (const name of rel.split(/[\\/]/)) {
    let entries;
    try { entries = readdirSync(current); } catch { return 'missing'; }
    if (!entries.includes(name)) return entries.some(e => e.toLowerCase() === name.toLowerCase()) ? 'case' : 'missing';
    current = join(current, name);
    if (lstatSync(current).isSymbolicLink()) return 'symlink';
  }
  return statSync(current).isFile() ? 'file' : 'missing';
}

/** Checks that each picture exists in the project, is a supported format and size, and that the three differ. */
export function checkPictures(record, dir) {
  const errors = [], warnings = [], pictures = [];
  const seen = new Map();
  (Array.isArray(record?.images) ? record.images : []).forEach((image, i) => {
    const at = `/images/${i}/src`, src = image?.src;
    if (typeof src !== 'string' || !src) return; // reported by the schema
    if (/^https:\/\//.test(src)) { pictures.push({ id: image.id, src, remote: true }); return; } // the refresh accepts lowercase https only
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//')) { errors.push(`${at} "${src}" must be a path in this repository or an https URL`); return; }
    const file = resolve(dir, src), rel = relative(dir, file);
    if (isAbsolute(src) || rel.startsWith('..') || isAbsolute(rel)) { errors.push(`${at} "${src}" must be a path inside this repository`); return; }
    // The refresh fetches from GitHub: paths are case-sensitive, and a symlink may not resolve there.
    const found = repositoryPath(dir, rel);
    if (found === 'symlink') { errors.push(`${at} "${src}" goes through a symbolic link; commit the picture itself`); return; }
    if (found === 'case') { errors.push(`${at} "${src}" differs in letter case from the file in the repository; GitHub paths are case-sensitive`); return; }
    if (found !== 'file') { errors.push(`${at} "${src}" was not found`); return; }
    const bytes = readFileSync(file), info = pictureInfo(bytes);
    if (!info) { errors.push(`${at} "${src}" is not a WebP, PNG, JPEG or GIF picture`); return; }
    const digest = createHash('sha256').update(bytes).digest('hex');
    pictures.push({ id: image.id, src, ...info, bytes: bytes.length, sha256: digest });
    if (Math.max(info.width, info.height) > PICTURE_MAX_SIDE) errors.push(`${at} "${src}" is ${info.width}×${info.height}; the long side must be at most ${PICTURE_MAX_SIDE.toLocaleString('en-US')} px`);
    if (bytes.length > PICTURE_WARN_BYTES) warnings.push(`${at} "${src}" is ${KB(bytes.length)}; pictures are normally under ${KB(PICTURE_WARN_BYTES)}`);
    if (seen.has(digest)) errors.push(`${at} "${src}" is the same picture as ${seen.get(digest)}; use three distinct views`);
    else seen.set(digest, `"${src}"`);
  });
  return { errors, warnings, pictures };
}

// ---------------------------------------------------------------- presentation
// Rules that keep a record presentable in the portfolio (spec FR-07 to FR-09). They block a project's
// pull request; the portfolio's refresh only reports them and never unpublishes a project for them.

export const HYPE_WORDS = /\b(?:revolutionar(?:y|ily)|cutting[- ]edge|powerful(?:ly)?|seamless(?:ly)?)\b/i;
// Commit authors that are not people (same pattern as the portfolio's src/lib/github.mjs).
export const BOT = /\[bot\]$|^(copilot|github-actions|dependabot|actions-user|claude)$/i;

/** Width in CSS px of a title on a project card, from the published font metrics, and any characters it cannot measure. */
export function titleWidth(title, metrics) {
  // The card renders the title as HTML text: runs of spaces, tabs and line breaks collapse to one space and the ends are trimmed.
  const chars = [...String(title).replace(/[\t\n\f\r ]+/g, ' ').trim().toUpperCase()];
  let width = 0;
  const unknown = new Set();
  chars.forEach((c, i) => {
    if (Object.hasOwn(metrics.advances, c)) width += metrics.advances[c]; else unknown.add(c);
    if (i && Object.hasOwn(metrics.kerning, chars[i - 1] + c)) width += metrics.kerning[chars[i - 1] + c];
  });
  return { width, unknown: [...unknown] };
}

/** All-capital words of two or more letters in a title, such as "EII" or "VANGO". */
export const titleAcronyms = title => [...new Set(String(title).split(/[^\p{L}\p{N}]+/u).filter(w => /^\p{Lu}{2,}$/u.test(w)))];
const hasWord = (text, word) => new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'u').test(String(text));

/** Card fit, acronym and hype-word problems. Title and summary must be strings. */
export function presentationProblems(record, { metrics, layout, acceptedAcronyms = [] } = {}) {
  const errors = [], warnings = [];
  if (!metrics || !layout) warnings.push('/title The contract has no title metrics, so the card fit was not checked');
  else {
    const { width, unknown } = titleWidth(record.title, metrics);
    if (width > layout.titleWidthPx) errors.push(`/title "${record.title}" is ${width.toFixed(1)} px wide on a project card; it must fit on one line (${layout.titleWidthPx} px, in windows ${layout.viewportWidth} px and wider)`);
    else if (unknown.length) warnings.push(`/title uses characters the card font does not include (${unknown.join(' ')}), so its width was not fully checked`);
  }
  for (const word of titleAcronyms(record.title)) if (!acceptedAcronyms.includes(word) && !hasWord(record.summary, word)) errors.push(`/title acronym "${word}" does not appear in the summary`);
  const hype = String(record.summary).match(HYPE_WORDS);
  if (hype) errors.push(`/summary uses the hype word "${hype[0]}"`);
  return { errors, warnings };
}

const rolePriority = role => ['built', 'co-built'].includes(role) ? 0 : role === 'advisor-prof' ? 1 : 2;
const compareDefault = (a, b) => rolePriority(a.role) - rolePriority(b.role) || b.contributionDate.localeCompare(a.contributionDate) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

/** The site's default order (src/site/js/project-order.js) over published-project entries: role, newest first, curated placements. */
export function defaultOrder(projects, placeAfter = {}) {
  let ordered = [...projects].sort(compareDefault);
  for (const [anchorId, ids] of Object.entries(placeAfter || {})) {
    const anchor = ordered.find(p => p.id === anchorId);
    if (!anchor) continue;
    const moving = ids.map(id => ordered.find(p => p.id === id)).filter((p, i, list) => p && p !== anchor && list.indexOf(p) === i && rolePriority(p.role) === rolePriority(anchor.role));
    ordered = ordered.filter(p => !moving.includes(p));
    ordered.splice(ordered.indexOf(anchor) + 1, 0, ...moving);
  }
  return ordered;
}

/**
 * The film inputs (see the portfolio's src/lib/project-film.mjs) that differ between a local record and the
 * published one. Any difference withholds the project's reel and epic until they are re-rendered.
 * `pictures` maps image id to the local file's SHA-256, when the picture is a file in the repository.
 */
export function filmChanges(record, film, pictures = {}) {
  const changed = [];
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const fields = (name, a = {}, b = {}) => {
    if (same(a, b)) return;
    const keys = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(key => !same(a?.[key], b?.[key]));
    changed.push(...(keys.length ? keys.map(key => `${name}.${key}`) : [`${name} (field order)`]));
  };
  if (film.repo !== undefined && !same(record.repo, film.repo)) changed.push('repo');
  if (!same(record.title, film.title)) changed.push('title');
  if (!same(record.summary, film.summary)) changed.push('summary');
  fields('narrative', record.narrative, film.narrative);
  fields('contribution', record.contribution, film.contribution);
  fields('evidence', record.evidence, film.evidence);
  const ids = list => (list || []).map(i => i.id);
  // The film shows the default picture first and the others in record order.
  const shown = (list, first) => [...ids(list)].sort((a, b) => Number(b === first) - Number(a === first));
  if (!same([...ids(record.images)].sort(), [...ids(film.images)].sort())) changed.push('images (which pictures)');
  else if (!same(shown(record.images, record.defaultImageId), shown(film.images, film.defaultImageId))) changed.push(record.defaultImageId !== film.defaultImageId ? 'defaultImageId' : 'images (order)');
  for (const published of film.images || []) {
    const local = (record.images || []).find(i => i.id === published.id);
    if (!local) continue;
    for (const key of ['alt', 'caption', 'credit', 'source']) if (!same(local[key], published[key])) changed.push(`images.${published.id}.${key}`);
    const changedPicture = published.sourceSha256 && pictures[published.id] ? pictures[published.id] !== published.sourceSha256 : local.src !== published.src;
    if (changedPicture) changed.push(`images.${published.id} picture`);
  }
  return changed;
}

/**
 * Date of the latest commit by a person (not a bot or AI agent) that changes the project itself, or null.
 * Merges do not count, nor do commits that only change the portfolio record, its pictures, the skill copies
 * or the check workflow, nor commits marked with a "Portfolio-Kit: metadata" trailer (such as an adoption's
 * share image): keeping the record current is not new work, so it must not move the project up the portfolio.
 */
export function latestHumanCommitDate(dir) {
  try {
    const log = execFileSync('git', ['-C', dir, '-c', 'core.quotePath=false', 'log', '--no-merges', '-n', '200', '--name-only', '--format=%x1e%an%x1f%as%x1f%B%x1f'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    for (const entry of log.split('\x1e').slice(1)) {
      const [name, date, message = '', files = ''] = entry.split('\x1f');
      // Anywhere in the message, not only the trailer block: a squash merge lists each commit's message.
      if (!date || BOT.test(name) || /^Portfolio-Kit:[ \t]*metadata[ \t]*$/mi.test(message)) continue;
      const changed = files.split('\n').filter(Boolean);
      if (changed.length && changed.every(isRecordPath)) continue;
      return date;
    }
  } catch { /* not a Git checkout */ }
  return null;
}

// ---------------------------------------------------------------- contract

export class ContractError extends Error {}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const isRemote = source => /^https?:\/\//i.test(source);

function defaultCacheRoot() {
  if (process.env.PORTFOLIO_KIT_CACHE) return process.env.PORTFOLIO_KIT_CACHE;
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'portfolio-kit', 'cache');
  return join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'portfolio-kit');
}

function parseContract(manifestBytes, readFile, where) {
  let manifest;
  try { manifest = JSON.parse(manifestBytes.toString('utf8')); } catch { throw new ContractError(`${where} is not a valid kit.json`); }
  if (!isObject(manifest?.files) || !manifest.files['portfolio.schema.json'] || !manifest.files['tags.json']) throw new ContractError(`${where} does not list the schema and vocabulary`);
  const files = {};
  for (const [name, { sha256: expected }] of Object.entries(manifest.files)) {
    if (!/^[a-z0-9.-]+$/.test(name)) throw new ContractError(`${where} lists an unexpected file "${name}"`);
    const bytes = readFile(name);
    if (sha256(bytes) !== expected) throw new ContractError(`${name} does not match the digest in ${where} (the contract may be mid-deploy; try again in a few minutes)`);
    files[name] = bytes;
  }
  return { manifest, files };
}

async function fetchBytes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'cache-control': 'no-cache' } });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

/**
 * Loads the published contract: a local folder or kit.json (origin "local"), or a URL fetched live
 * (origin "live") with a fallback to a cached copy no older than 7 days (origin "cache").
 */
export async function loadContract(source = DEFAULT_CONTRACT, { cacheRoot = defaultCacheRoot(), now = Date.now() } = {}) {
  if (!isRemote(source)) {
    const path = source.startsWith('file:') ? fileURLToPath(source) : resolve(source);
    const manifestPath = existsSync(path) && statSync(path).isDirectory() ? join(path, 'kit.json') : path;
    if (!existsSync(manifestPath)) throw new ContractError(`No contract at ${manifestPath}`);
    const dir = dirname(manifestPath);
    const read = name => { const p = join(dir, name); if (!existsSync(p)) throw new ContractError(`${name} is missing next to ${manifestPath}`); return readFileSync(p); };
    return { ...parseContract(readFileSync(manifestPath), read, manifestPath), origin: 'local', location: manifestPath };
  }
  const cacheDir = join(cacheRoot, sha256(source).slice(0, 16));
  try {
    const manifestBytes = await fetchBytes(source);
    const fetched = {};
    for (const name of Object.keys(JSON.parse(manifestBytes.toString('utf8')).files || {})) {
      if (/^[a-z0-9.-]+$/.test(name)) fetched[name] = await fetchBytes(new URL(name, source).href);
    }
    const contract = parseContract(manifestBytes, name => fetched[name], source);
    try {
      mkdirSync(cacheDir, { recursive: true });
      for (const [name, bytes] of Object.entries({ 'kit.json': manifestBytes, ...fetched })) writeFileSync(join(cacheDir, name), bytes);
      writeFileSync(join(cacheDir, 'meta.json.tmp'), JSON.stringify({ url: source, fetchedAt: new Date(now).toISOString() }));
      renameSync(join(cacheDir, 'meta.json.tmp'), join(cacheDir, 'meta.json'));
    } catch { /* a read-only cache only costs the offline fallback */ }
    return { ...contract, origin: 'live', location: source };
  } catch (err) {
    const reason = err instanceof ContractError ? err.message : err.cause?.code || err.message;
    let meta = null;
    try { meta = JSON.parse(readFileSync(join(cacheDir, 'meta.json'), 'utf8')); } catch { /* no cache */ }
    const ageDays = meta ? (now - Date.parse(meta.fetchedAt)) / 86400000 : Infinity;
    if (meta?.url === source && ageDays <= CACHE_MAX_AGE_DAYS) {
      try {
        const contract = parseContract(readFileSync(join(cacheDir, 'kit.json')), name => readFileSync(join(cacheDir, name)), `the cached ${source}`);
        return { ...contract, origin: 'cache', location: source, fetchedAt: meta.fetchedAt, notice: `The live contract could not be reached (${reason}); using the copy cached ${Math.floor(ageDays)} day(s) ago.` };
      } catch { /* fall through */ }
    }
    throw new ContractError(`The contract at ${source} could not be reached (${reason})${meta ? `, and the cached copy is more than ${CACHE_MAX_AGE_DAYS} days old` : ' and there is no cached copy'}. Nothing was checked.`);
  }
}

// ---------------------------------------------------------------- skill and init

export const SKILL_NAME = 'portfolio-record';
export const SKILL_FILE = 'portfolio-record-skill.md';
// One Agent Skills file, in the folder each agent reads: GitHub Copilot, Claude Code, OpenAI Codex.
export const SKILL_DIRS = ['.github/skills', '.claude/skills', '.agents/skills'];
// The workflow a project adds (kit/templates/portfolio.yml) to run the check on its pull requests.
export const CALLER_WORKFLOW = '.github/workflows/portfolio.yml';
// Everything a project keeps for the portfolio; the caller workflow runs when any of it changes.
export const RECORD_PATHS = ['portfolio.json', '.portfolio/**', ...SKILL_DIRS.map(d => `${d}/${SKILL_NAME}/**`), CALLER_WORKFLOW];
export const isRecordPath = file => RECORD_PATHS.some(p => p.endsWith('/**') ? file.startsWith(p.slice(0, -2)) : file === p);
export const SCHEMA_URL = 'https://yorkerhodes3.github.io/portfolio/schema/portfolio.schema.json';
const YORKE = { name: /^yorke (e\.? )?rhodes/i, logins: ['yorkerhodes3', 'yorhodes'] };
const AGENT = /copilot|claude|codex/i;

// Walks a skill copy's path from the project root without following links, so a copy can never
// read or write outside the project: "file", "missing", or why it is refused.
function skillPath(root, path) {
  let current = root;
  const names = path.split('/');
  for (const [i, name] of names.entries()) {
    current = join(current, name);
    let stat;
    try { stat = lstatSync(current); } catch (err) { if (err.code === 'ENOENT') return { state: 'missing' }; throw err; }
    const at = names.slice(0, i + 1).join('/');
    if (stat.isSymbolicLink()) return { state: 'blocked', reason: `${at} is a symbolic link` };
    if (i < names.length - 1 ? !stat.isDirectory() : !stat.isFile()) return { state: 'blocked', reason: `${at} is not a ${i < names.length - 1 ? 'folder' : 'file'}` };
  }
  return { state: 'file' };
}

// Git for Windows checks text files out with CRLF line endings by default; that is still the published skill.
const sameText = (a, b) => a.toString('utf8').replace(/\r\n/g, '\n') === b.toString('utf8').replace(/\r\n/g, '\n');

/** Status of each copy of the skill in a project: "current", "outdated", "missing" or "blocked" (with a reason). */
export function skillCopies(root, published) {
  return SKILL_DIRS.map(dir => {
    const path = `${dir}/${SKILL_NAME}/SKILL.md`, found = skillPath(root, path);
    if (found.state === 'blocked') return { path, status: 'blocked', reason: found.reason };
    return { path, status: found.state === 'missing' ? 'missing' : sameText(readFileSync(join(root, path)), published) ? 'current' : 'outdated' };
  });
}

/** Writes the published skill to all three folders; returns each path and whether it changed. Never writes through a link. */
export function writeSkill(root, published) {
  return skillCopies(root, published).map(copy => {
    if (copy.status === 'blocked') return { ...copy, status: 'refused' };
    if (copy.status !== 'current') {
      const file = join(root, copy.path), temporary = `${file}.${process.pid}.tmp`;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(temporary, published, { flag: 'wx' });
      renameSync(temporary, file);
    }
    return { path: copy.path, status: copy.status === 'current' ? 'unchanged' : copy.status === 'missing' ? 'installed' : 'updated' };
  });
}

// "TODO" strings are what `init` could not know; the check reports each one.
export function placeholders(record, at = '') {
  if (typeof record === 'string') return /^TODO\b/.test(record) ? [at] : [];
  if (record && typeof record === 'object') return Object.entries(record).flatMap(([key, value]) => placeholders(value, `${at}/${Array.isArray(record) ? key : String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`));
  return [];
}

const loginFromEmail = email => (String(email).match(/^(?:\d+\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com$/i) || [])[1] || null;

const git = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

/** Commit facts for `init`: latest commit, latest commit by a person, and commit counts by author (after .mailmap). */
export function gitHistory(dir, repo) {
  if (git(dir, ['rev-parse', '--is-shallow-repository']).trim() === 'true') throw new Error('this clone is shallow, so its history is incomplete; run `git fetch --unshallow` first');
  const log = git(dir, ['log', '--format=%H%x1f%aN%x1f%aE%x1f%as']);
  const ownRepo = String(repo).split('/')[0].toLowerCase() === YORKE.logins[0];
  const people = new Map();
  let yorke = 0, latest = null, latestHuman = null;
  for (const line of log.split('\n').filter(Boolean)) {
    const [sha, name, email, date] = line.split('\x1f');
    latest ??= { sha, date };
    const login = loginFromEmail(email);
    const isYorke = YORKE.name.test(name) || YORKE.logins.includes(String(login).toLowerCase());
    if (BOT.test(name) || /\[bot\]/i.test(email)) {
      // In Yorke's own repositories, AI agents work under his direction (plan D-11).
      if (ownRepo && AGENT.test(name)) yorke++;
      continue;
    }
    latestHuman ??= { sha, date };
    if (isYorke) { yorke++; continue; }
    const key = login ? `@${login.toLowerCase()}` : name;
    const person = people.get(key) || { name, ...(login ? { github: login } : {}), commits: 0 };
    person.commits++;
    people.set(key, person);
  }
  // A person who committed both with and without a GitHub no-reply address is one contributor.
  for (const [key, person] of people) {
    if (person.github) continue;
    const same = [...people.values()].find(p => p.github && p.name.toLowerCase() === person.name.toLowerCase());
    if (same) { same.commits += person.commits; people.delete(key); }
  }
  const others = [...people.values()].reduce((n, p) => n + p.commits, 0);
  const role = !yorke ? 'advisor-prof' : yorke / (yorke + others) >= 0.8 ? 'built' : 'co-built';
  return { latest, latestHuman, role, credits: [...people.values()].sort((a, b) => b.commits - a.commits).map(({ name, github }) => ({ name, ...(github ? { github } : {}), role: 'Contributor' })) };
}

// The README's first level-one heading in document order (# Title, Title over ===, or <h1>), outside
// front matter, code blocks and HTML comments, as plain text.
export function readmeTitle(dir) {
  const name = ['README.md', 'readme.md', 'Readme.md', 'README.markdown'].find(n => existsSync(join(dir, n)));
  if (!name) return null;
  let lines = readFileSync(join(dir, name), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  if (/^---\s*$/.test(lines[0])) { const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l)); if (end > 0) lines = lines.slice(end + 1); }
  let fence = null, comment = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (comment) { comment = !line.includes('-->'); continue; }
    if (fence) { if (new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`).test(line)) fence = null; continue; }
    const opens = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (opens) { fence = opens[1]; continue; }
    if (/^\s*<!--/.test(line) && !line.includes('-->')) { comment = true; continue; }
    let heading = line.match(/^ {0,3}#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/)?.[1];
    if (heading === undefined && line.trim() && !/^ {0,3}[-*+>|#<]/.test(line) && /^ {0,3}=+\s*$/.test(lines[i + 1] || '')) heading = line;
    if (heading === undefined && /<h1[\s>]/i.test(line)) {
      const block = lines.slice(i, i + 10).join(' ');
      heading = block.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
    }
    if (heading === undefined) continue;
    const text = plainHeading(heading);
    if (text) return text;
  }
  return null;
}

const plainHeading = heading => heading
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/<[^>]+>/g, '').replace(/`([^`]*)`/g, '$1')
  .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2').replace(/(^|[^\w*])\*(?=\S)(.+?)(?<=\S)\*(?!\w)/g, '$1$2').replace(/(^|[^\w])_(?=\S)(.+?)(?<=\S)_(?!\w)/g, '$1$2')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
  .replace(/\s+/g, ' ').trim();

/**
 * Drafts a portfolio.json from the repository's own facts; never overwrites an existing record.
 * `published` (the contract's projects, when reachable) stops it from drafting over a project the portfolio
 * already shows: that project adopts the kit through the owner's adoption pull request instead.
 */
export function init(target = '.', { repo: repoOption, id: idOption, published = [] } = {}) {
  const dir = resolve(target), path = join(dir, 'portfolio.json');
  if (existsSync(path)) return { verdict: 'fail', message: `${path} already exists; init never overwrites a record. Edit it, then run check.` };
  const repo = detectRepo(dir, repoOption).value;
  if (!repo) return { verdict: 'fail', message: 'Could not tell which GitHub repository this is. Run init with --repo owner/name.' };
  if (!REPO.test(repo)) return { verdict: 'fail', message: `"${repo}" is not a GitHub repository; give --repo as owner/name.` };
  const same = r => typeof r === 'string' && r.toLowerCase() === repo.toLowerCase();
  const shown = published.find(p => same(p.repo) || (p.aliases || []).some(same));
  if (shown) return { verdict: 'fail', message: `${repo} is already in the portfolio as "${shown.id}" ("${shown.title}"). Do not draft a new record: ask the portfolio owner for this project's adoption pull request, which brings the published record, its pictures and the skill copies. Open an issue in yorkerhodes3/portfolio if there is none.` };
  // Without the full history, role, credits and date would be guesses, so they are left to a person.
  let history, unknown = null;
  try { history = gitHistory(dir, repo); }
  catch (err) { unknown = String(err.stderr || err.message).trim().split('\n')[0].replace(/^fatal: /, ''); history = { latest: null, latestHuman: null, role: 'TODO: built, co-built, advisor-prof or directed, from the commit history', credits: [] }; }
  const name = repo.split('/')[1];
  const date = (!unknown && (latestHumanCommitDate(dir) || history.latestHuman?.date || history.latest?.date)) || 'TODO: the date of the latest commit by a person (YYYY-MM-DD)';
  const id = (idOption || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '')) || 'TODO: a lowercase kebab-case id';
  const todoImage = (id, what) => ({ id, src: `TODO: .portfolio/${id}.webp`, alt: `TODO: what is visible in the ${what}.`, caption: `TODO: what the ${what} shows and why it matters.`, credit: 'TODO: for example "Screenshot of the project site"' });
  const record = {
    $schema: SCHEMA_URL,
    schemaVersion: SCHEMA_VERSION,
    id,
    title: readmeTitle(dir) || name,
    repo,
    summary: 'TODO: one plain sentence (20 to 220 characters): what it is and for whom.',
    kind: 'TODO',
    methodTags: ['TODO'],
    domainTags: ['TODO'],
    contribution: { date, role: history.role, credits: history.credits },
    narrative: {
      problem: 'TODO: the problem as it exists today, without the solution.',
      decision: 'TODO: one consequential design choice the repository evidences.',
      tradeoff: 'TODO: what that choice costs or rules out.',
      limitation: 'TODO: an honest current limitation.',
    },
    evidence: {
      level: 'design',
      links: [
        { label: 'README', url: `https://github.com/${repo}#readme`, date },
        ...(history.latest ? [{ label: 'Latest commit', url: `https://github.com/${repo}/commit/${history.latest.sha}`, date: history.latest.date }] : []),
      ],
    },
    links: { source: `https://github.com/${repo}` },
    images: [todoImage('overview', 'overview'), todoImage('action', 'key interaction'), todoImage('result', 'result or limitation')],
    defaultImageId: 'overview',
  };
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
  return { verdict: 'pass', path, record, todo: placeholders(record).length, ...(unknown ? { historyUnreadable: unknown } : {}) };
}

// ---------------------------------------------------------------- check

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GITHUB_URL = /github\.com[/:]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i;

function detectRepo(dir, explicit) {
  if (explicit) return { value: explicit.match(GITHUB_URL)?.[1] || explicit, from: '--repo' };
  if (process.env.GITHUB_REPOSITORY) return { value: process.env.GITHUB_REPOSITORY, from: 'GITHUB_REPOSITORY' };
  try {
    const url = execFileSync('git', ['-C', dir, 'config', '--get', 'remote.origin.url'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const m = url.match(GITHUB_URL);
    if (m) return { value: m[1], from: 'git remote' };
  } catch { /* not a Git checkout */ }
  return { value: null, from: null };
}

const FIXES = [
  [/unknown tag|\/kind unknown|\/role unknown|\/level unknown/, c => `Use a value from ${c.tagsUrl}. Adding one is an owner decision: open a pull request to yorkerhodes3/portfolio.`],
  [/must have required property '([^']+)'/, (_, m) => `Add "${m[1]}".`],
  [/must NOT have additional properties: (.+)$/, (_, m) => `Remove "${m[1]}"; the schema does not allow it.`],
  [/must NOT have more than (\d+) characters/, (_, m) => `Shorten it to at most ${m[1]} characters.`],
  [/must NOT have fewer than (\d+) characters/, (_, m) => `Write at least ${m[1]} characters.`],
  [/^\/images must NOT have (?:fewer|more) than \d+ items/, () => 'A record has exactly three pictures.'],
  [/must match format "date"/, () => 'Use an ISO calendar date such as 2026-12-20.'],
  [/must match (?:format "uri"|pattern "\^https\?:\/\/")/, () => 'Use a full http(s) URL.'],
  [/ids must be distinct|three different pictures|same picture as/, () => 'Use three distinct views: an overview, an action and a result or limitation.'],
  [/defaultImageId/, () => 'Set defaultImageId to the id of one of the three pictures; it is the one printed in the portfolio PDF.'],
  [/does not match the repository/, () => 'Set repo to this repository\'s owner/name, or list it in aliases if the project moved.'],
  [/cutoff/, () => 'Set contribution.date to the latest qualifying contribution; the portfolio lists work from 2026 onward.'],
  [/long side must be at most/, () => 'Resize the picture so its longest side is at most 1,600 px (WebP preferred).'],
  [/was not found|must be a path/, () => 'Commit the picture under .portfolio/ and use its repository-relative path.'],
  [/is not a WebP, PNG, JPEG or GIF/, () => 'Convert it to WebP (preferred), PNG, JPEG or GIF.'],
  [/it must fit on one line/, () => 'Shorten the title: move a subtitle, a detail or an acronym into the summary.'],
  [/acronym "([^"]+)" does not appear in the summary/, (_, m) => `Spell out ${m[1]} in the summary, for example "Full Name (${m[1]})", or drop it from the title.`],
  [/hype word/, () => 'Say plainly what it does and for whom.'],
  [/is still a TODO from init/, () => 'Replace it with facts from the README, CONCEPT-IDEA.md or SPECIFICATION.md (see the skill\'s Fields section).'],
  [/skills\/portfolio-record\/SKILL\.md (is missing|differs)/, () => 'Run `node portfolio-kit.mjs skill` and commit the three copies.'],
  [/skill copy is refused/, () => 'Replace it with a regular folder and file inside the repository (delete it, then run `node portfolio-kit.mjs skill`).'],
  [/belongs to .+; choose another id/, () => 'Ids are unique across the portfolio; pick a new kebab-case id for this project.'],
  [/ids are stable/, () => 'Keep the published id; it never changes, even when the project is renamed.'],
];
const fixFor = (message, context) => { for (const [re, fix] of FIXES) { const m = message.match(re); if (m) return fix(context, m); } return null; };

/** Runs every check on a project folder (or a portfolio.json path) and returns a report object. */
export async function check(target = '.', { contract: source = process.env.PORTFOLIO_KIT_CONTRACT || DEFAULT_CONTRACT, repo: repoOption, cacheRoot } = {}) {
  const recordPath = existsSync(target) && statSync(target).isDirectory() ? join(target, 'portfolio.json') : resolve(target);
  const dir = dirname(resolve(recordPath));
  const report = { kit: KIT_VERSION, record: recordPath, verdict: 'error', errors: [], warnings: [], pictures: [], portfolio: {} };
  let contract;
  try { contract = await loadContract(source, cacheRoot ? { cacheRoot } : undefined); }
  catch (err) { if (!(err instanceof ContractError)) throw err; report.error = err.message; return report; }
  const { manifest, files } = contract;
  report.contract = { location: contract.location, origin: contract.origin, version: manifest.version, published: manifest.published, ...(contract.fetchedAt ? { fetchedAt: contract.fetchedAt } : {}), ...(contract.notice ? { notice: contract.notice } : {}) };
  if (manifest.schemaVersion !== SCHEMA_VERSION) { report.error = `The contract uses record schema v${manifest.schemaVersion}; this kit (${KIT_VERSION}) checks v${SCHEMA_VERSION}. Update portfolio-kit.mjs.`; return report; }
  const schema = JSON.parse(files['portfolio.schema.json'].toString('utf8'));
  const vocab = JSON.parse(files['tags.json'].toString('utf8'));
  const unsupported = unsupportedKeywords(schema);
  if (unsupported.length) { report.error = `The published schema uses something this kit (${KIT_VERSION}) cannot check: ${unsupported.join(', ')}. Update portfolio-kit.mjs.`; return report; }
  const context = { tagsUrl: manifest.files['tags.json'].url || 'the published tags.json' };
  const fail = message => report.errors.push({ message, fix: fixFor(message, context) });
  report.verdict = 'fail';
  // The skill copies are checked even before a record exists.
  if (files[SKILL_FILE]) {
    const copies = skillCopies(dir, files[SKILL_FILE]);
    report.skill = { version: manifest.version, copies };
    for (const copy of copies) {
      if (copy.status === 'current') continue;
      const message = copy.status === 'blocked' ? `${copy.path} skill copy is refused: ${copy.reason}` : `${copy.path} ${copy.status === 'missing' ? 'is missing' : `differs from the published ${manifest.version} (${manifest.published})`}`;
      report.warnings.push({ message, fix: fixFor(copy.status === 'blocked' ? message : `skills/portfolio-record/SKILL.md ${copy.status === 'missing' ? 'is missing' : 'differs'}`, context) });
    }
  }
  if (!existsSync(recordPath)) { fail(`No record at ${recordPath}. Run \`node portfolio-kit.mjs init\` to draft one from this repository.`); return report; }
  let record;
  try { record = JSON.parse(readFileSync(recordPath, 'utf8')); } catch (err) { fail(`portfolio.json is not valid JSON: ${err.message}`); return report; }
  const repo = detectRepo(dir, repoOption);
  report.repo = repo;
  const strictRepo = repo.from === '--repo' || repo.from === 'GITHUB_REPOSITORY';
  const problems = validateRecord(record, { schema, vocab, repo: strictRepo ? repo.value : undefined, cutoff: manifest.cutoff || CUTOFF });
  const todos = placeholders(record);
  // A field that is still a TODO reports only that, not also the schema or vocabulary errors it causes.
  const fromTodo = message => todos.length > 0 && (/"TODO\b/.test(message) || todos.some(at => message.startsWith(`${at} `)));
  todos.forEach(at => fail(`${at} is still a TODO from init`));
  problems.filter(m => !fromTodo(m)).forEach(fail);
  if (isObject(record)) {
    report.id = record.id; report.title = record.title;
    if (repo.from === 'git remote' && typeof record.repo === 'string' && record.repo.toLowerCase() !== repo.value.toLowerCase() && !(record.aliases || []).some(a => String(a).toLowerCase() === repo.value.toLowerCase())) report.warnings.push({ message: `/repo "${record.repo}" differs from this checkout's remote (${repo.value}); the refresh will reject it if it reads the record from ${repo.value}.` });
    const owners = manifest.owners || [];
    if (typeof record.repo === 'string' && owners.length && !owners.some(o => o.toLowerCase() === record.repo.split('/')[0].toLowerCase())) report.warnings.push({ message: `/repo The portfolio scans repositories owned by ${owners.join(' and ')}; ${record.repo.split('/')[0]} is not one of them, so this record will not be listed.` });
    if (record.sourceVisibility === 'private') fail('/sourceVisibility private-source projects are curated as case studies in the portfolio repository; the kit does not support them.');
    const pictures = checkPictures(record, dir);
    pictures.errors.filter(m => !fromTodo(m)).forEach(fail);
    report.warnings.push(...pictures.warnings.map(message => ({ message })));
    report.pictures = pictures.pictures.map(p => ({ ...p, default: p.id === record.defaultImageId }));
    if (typeof record.title === 'string' && typeof record.summary === 'string' && !todos.includes('/title')) {
      const metrics = files['title-metrics.json'] ? JSON.parse(files['title-metrics.json'].toString('utf8')) : null;
      const layout = manifest.referenceLayout;
      const presentation = presentationProblems(record, { metrics, layout, acceptedAcronyms: Object.keys(manifest.acceptedAcronyms || {}) });
      // Acronym and hype-word rules need a real summary.
      presentation.errors.filter(m => !(todos.includes('/summary') && m.startsWith('/title acronym'))).forEach(fail);
      report.warnings.push(...presentation.warnings.map(message => ({ message })));
      if (metrics && layout) {
        const { width, unknown } = titleWidth(record.title, metrics);
        report.portfolio.title = { width: Math.round(width * 10) / 10, limit: layout.titleWidthPx, fits: !unknown.length && width <= layout.titleWidthPx, ...(unknown.length ? { unknown } : {}) };
      }
    }
    // What the portfolio would do with a well-formed record: filters, place in the default order, film.
    const published = files['projects.json'] ? JSON.parse(files['projects.json'].toString('utf8')) : { projects: [] };
    const repos = typeof record.repo === 'string' ? [record.repo, ...(Array.isArray(record.aliases) ? record.aliases : [])].map(r => String(r).toLowerCase()) : [];
    // Like the refresh, a published project is matched by its repository or any of its aliases.
    const ours = p => [p.repo, ...(p.aliases || [])].some(r => repos.includes(String(r).toLowerCase()));
    const sameId = published.projects.find(p => p.id === record.id);
    if (sameId && !ours(sameId)) fail(`/id "${record.id}" belongs to ${sameId.repo}; choose another id`);
    const sameRepo = published.projects.find(p => ours(p) && p.id !== record.id);
    if (sameRepo && typeof record.id === 'string') fail(`/id changed from "${sameRepo.id}" to "${record.id}"; ids are stable`);
    if (!problems.length) {
      const label = (map, key) => map?.[key] || key;
      report.portfolio.filters = {
        methods: record.methodTags.map(t => label(vocab.facets.method.tags, t)),
        domains: record.domainTags.map(t => label(vocab.facets.domain.tags, t)),
        type: label(vocab.kinds, record.kind),
      };
      const entry = { id: record.id, title: record.title, role: record.contribution.role, contributionDate: record.contribution.date };
      const order = defaultOrder([...published.projects.filter(p => !(p.id === record.id && ours(p))), entry], published.placeAfter);
      const at = order.indexOf(entry);
      report.portfolio.order = { position: at + 1, total: order.length, after: order[at - 1]?.title || null, before: order[at + 1]?.title || null };
      const mine = sameId && ours(sameId) ? sameId : null;
      const filmed = Boolean(mine?.hasFilm && mine.film);
      const changes = filmed ? filmChanges(record, mine.film, Object.fromEntries(report.pictures.filter(p => p.sha256).map(p => [p.id, p.sha256]))) : [];
      report.portfolio.film = { published: filmed, changes };
      if (changes.length) report.warnings.push({ message: `This project's reel and epic will be withheld until they are re-rendered, because these film inputs changed: ${changes.join(', ')}.` });
      const latest = latestHumanCommitDate(dir);
      if (latest && record.contribution.date < latest) report.warnings.push({ message: `/contribution/date ${record.contribution.date} is older than the latest commit by a person (${latest}); update it so the project sorts by its latest work${filmed ? ' (this also changes a film input, so its films will need re-rendering)' : ''}.` });
    }
  }
  report.verdict = report.errors.length ? 'fail' : 'pass';
  return report;
}

export const exitCode = report => report.verdict === 'pass' ? 0 : report.verdict === 'fail' ? 1 : 2;

/**
 * GitHub Actions output: each error and warning as an annotation on the record, and the full report in the
 * job summary, so a project's pull request shows what to fix without opening the log.
 */
export function actionsOutput(report, root = process.cwd()) {
  const data = s => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const property = s => data(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
  const file = report.record ? relative(root, report.record).split(sep).join('/') : 'portfolio.json';
  const where = existsSync(report.record || '') && !file.startsWith('..') ? `file=${property(file)},` : '';
  const annotations = report.verdict === 'error'
    ? [`::error title=${property('Portfolio record: could not check')}::${data(report.error)}`]
    : [...report.errors.map(e => ['error', e]), ...report.warnings.map(w => ['warning', w])]
      .map(([level, { message, fix }]) => `::${level} ${where}title=${property('Portfolio record')}::${data(fix ? `${message}\nFix: ${fix}` : message)}`);
  const verdict = { pass: 'PASS', fail: 'FAIL', error: 'COULD NOT CHECK' }[report.verdict];
  const counts = report.verdict === 'error' ? 'the portfolio contract was not available, so nothing was passed' : `${report.errors.length} error${report.errors.length === 1 ? '' : 's'} · ${report.warnings.length} warning${report.warnings.length === 1 ? '' : 's'}`;
  const summary = `### Portfolio record: ${verdict}\n\n${counts}\n\n\`\`\`text\n${formatReport(report).replace(/\`\`\`/g, '\`\`\u200b\`')}\n\`\`\`\n`;
  return { annotations, summary };
}

export function formatReport(r) {
  const lines = [`Portfolio Kit ${r.kit}`];
  if (r.contract) lines.push(`Contract ${r.contract.version} · published ${r.contract.published} · ${r.contract.origin} · ${r.contract.location}`);
  if (r.contract?.notice) lines.push(`Notice: ${r.contract.notice}`);
  if (r.verdict === 'error') { lines.push('', `COULD NOT CHECK: ${r.error}`); return lines.join('\n'); }
  lines.push(`Record ${r.record}${r.id ? ` · ${r.id} · "${r.title}"` : ''}`);
  if (r.repo) lines.push(`Repository ${r.repo.value || 'unknown (not a GitHub checkout; pass --repo owner/name to check it)'}${r.repo.from ? ` (from ${r.repo.from})` : ''}`);
  if (r.skill) lines.push(`Skill ${SKILL_NAME} ${r.skill.version}: current in ${r.skill.copies.filter(c => c.status === 'current').length} of ${r.skill.copies.length} folders`);
  if (r.pictures.length) {
    lines.push('', 'Pictures');
    for (const p of r.pictures) lines.push(`  ${p.id}${p.default ? ' (default)' : ''}  ${p.src}  ${p.remote ? 'https, not downloaded' : `${p.format.toUpperCase()} ${p.width}×${p.height}, ${KB(p.bytes)}${p.animated ? ', animated' : ''}`}`);
  }
  const view = r.portfolio || {};
  if (view.title || view.filters || view.order || view.film) {
    lines.push('', 'In the portfolio');
    if (view.title) lines.push(`  Card title  ${view.title.unknown ? 'not measured' : `${view.title.width.toFixed(1)} px of ${view.title.limit} px: ${view.title.fits ? 'fits on one line' : 'too wide for one line'}`}`);
    if (view.filters) lines.push(`  Filters     Methods: ${view.filters.methods.join(', ')} · Domains: ${view.filters.domains.join(', ')} · Type: ${view.filters.type}`);
    if (view.order) lines.push(`  Order       ${view.order.position} of ${view.order.total} in the default order${view.order.after ? `, after "${view.order.after}"` : ''}${view.order.before ? `${view.order.after ? ' and' : ','} before "${view.order.before}"` : ''}`);
    if (view.film) lines.push(`  Film        ${!view.film.published ? 'none published' : view.film.changes.length ? `reel and epic published; ${view.film.changes.length} input(s) changed, so they will be withheld until re-rendered` : 'reel and epic published; unchanged by this record'}`);
  }
  if (r.errors.length) {
    lines.push('', `Errors (${r.errors.length})`);
    // A fix shared by consecutive errors (such as several TODOs) is printed once, after the last of them.
    r.errors.forEach((e, i) => lines.push(`  x ${e.message}`, ...(e.fix && e.fix !== r.errors[i + 1]?.fix ? [`    Fix: ${e.fix}`] : [])));
  }
  if (r.warnings.length) {
    lines.push('', `Warnings (${r.warnings.length})`);
    r.warnings.forEach((w, i) => lines.push(`  ! ${w.message}`, ...(w.fix && w.fix !== r.warnings[i + 1]?.fix ? [`    Fix: ${w.fix}`] : [])));
  }
  lines.push('', `${r.verdict === 'pass' ? 'PASS' : 'FAIL'} · ${r.errors.length} error${r.errors.length === 1 ? '' : 's'} · ${r.warnings.length} warning${r.warnings.length === 1 ? '' : 's'}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------- command line

const USAGE = `Portfolio Kit ${KIT_VERSION}
Usage:
  node portfolio-kit.mjs check [path] [--json] [--contract <url|path>] [--repo <owner/name>]
  node portfolio-kit.mjs init [path] [--repo <owner/name>] [--id <id>] [--contract <url|path>]
  node portfolio-kit.mjs skill [path] [--contract <url|path>]
  node portfolio-kit.mjs version
Exit codes: 0 pass (warnings allowed) · 1 errors · 2 could not check`;

async function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'version' || command === '--version') { console.log(`portfolio-kit ${KIT_VERSION} (schema v${SCHEMA_VERSION})`); return 0; }
  if (['check', 'init', 'skill'].includes(command)) {
    const options = {}, positional = [];
    const allowed = { check: ['--contract', '--repo'], init: ['--repo', '--id', '--contract'], skill: ['--contract'] }[command];
    let json = false;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--json' && command === 'check') json = true;
      else if (allowed.includes(rest[i])) { if (!rest[i + 1]) { console.error(`${rest[i]} needs a value\n\n${USAGE}`); return 2; } options[rest[i].slice(2)] = rest[++i]; }
      else if (rest[i].startsWith('--')) { console.error(`Unknown option ${rest[i]} for ${command}\n\n${USAGE}`); return 2; }
      else positional.push(rest[i]);
    }
    if (command === 'init') {
      // The contract only tells init whether the project is already published, so init still works offline.
      let published = [];
      try { published = JSON.parse((await loadContract(options.contract || process.env.PORTFOLIO_KIT_CONTRACT || DEFAULT_CONTRACT)).files['projects.json'] || '{}').projects || []; }
      catch (err) { if (!(err instanceof ContractError)) throw err; console.error(`Note: could not load the portfolio contract (${err.message}), so init cannot tell whether this project is already published.`); }
      const result = init(positional[0] || '.', { ...options, published });
      if (result.verdict !== 'pass') { console.error(result.message); return 1; }
      if (result.historyUnreadable) console.log(`Could not read the full commit history (${result.historyUnreadable}), so the role, contributors and date are left as TODOs.`);
      console.log(`Drafted ${result.path} for ${result.record.repo} (role ${result.record.contribution.role.startsWith('TODO') ? 'TODO' : result.record.contribution.role}, ${result.record.contribution.credits.length} other contributor(s)).\n${result.todo} TODO fields remain: replace them, add three pictures under .portfolio/, then run check.`);
      return 0;
    }
    if (command === 'skill') {
      let contract;
      try { contract = await loadContract(options.contract || process.env.PORTFOLIO_KIT_CONTRACT || DEFAULT_CONTRACT); }
      catch (err) { if (!(err instanceof ContractError)) throw err; console.error(`COULD NOT INSTALL: ${err.message}`); return 2; }
      const published = contract.files[SKILL_FILE];
      if (!published) { console.error(`COULD NOT INSTALL: the contract at ${contract.location} does not publish the skill.`); return 2; }
      const results = writeSkill(resolve(positional[0] || '.'), published);
      for (const { path, status, reason } of results) console.log(`${status.padEnd(9)} ${path}${reason ? ` (${reason}; replace it with a regular folder and file, then run skill again)` : ''}`);
      if (results.some(r => r.status === 'refused')) return 1;
      console.log(`portfolio-record ${contract.manifest.version}: commit these copies so GitHub Copilot, Claude Code and OpenAI Codex all read the same skill.`);
      return 0;
    }
    const report = await check(positional[0] || '.', options);
    console.log(json ? JSON.stringify(report, null, 2) : formatReport(report));
    if (process.env.GITHUB_ACTIONS === 'true' && !json) {
      const { annotations, summary } = actionsOutput(report);
      for (const line of annotations) console.log(line);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    }
    return exitCode(report);
  }
  console.error(USAGE);
  return command && !['help', '--help', '-h'].includes(command) ? 2 : 0;
}

const invokedDirectly = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && invokedDirectly()) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, err => { console.error(`COULD NOT CHECK: ${err.stack || err.message}`); process.exitCode = 2; });
}
