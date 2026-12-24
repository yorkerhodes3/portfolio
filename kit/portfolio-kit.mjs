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
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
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
    const picture = { id: image.id, src, ...info, bytes: bytes.length };
    pictures.push(picture);
    if (Math.max(info.width, info.height) > PICTURE_MAX_SIDE) errors.push(`${at} "${src}" is ${info.width}×${info.height}; the long side must be at most ${PICTURE_MAX_SIDE.toLocaleString('en-US')} px`);
    if (bytes.length > PICTURE_WARN_BYTES) warnings.push(`${at} "${src}" is ${KB(bytes.length)}; pictures are normally under ${KB(PICTURE_WARN_BYTES)}`);
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (seen.has(digest)) errors.push(`${at} "${src}" is the same picture as ${seen.get(digest)}; use three distinct views`);
    else seen.set(digest, `"${src}"`);
  });
  return { errors, warnings, pictures };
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

// ---------------------------------------------------------------- check

function detectRepo(dir, explicit) {
  if (explicit) return { value: explicit, from: '--repo' };
  if (process.env.GITHUB_REPOSITORY) return { value: process.env.GITHUB_REPOSITORY, from: 'GITHUB_REPOSITORY' };
  try {
    const url = execFileSync('git', ['-C', dir, 'config', '--get', 'remote.origin.url'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const m = url.match(/github\.com[/:]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i);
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
];
const fixFor = (message, context) => { for (const [re, fix] of FIXES) { const m = message.match(re); if (m) return fix(context, m); } return null; };

/** Runs every check on a project folder (or a portfolio.json path) and returns a report object. */
export async function check(target = '.', { contract: source = process.env.PORTFOLIO_KIT_CONTRACT || DEFAULT_CONTRACT, repo: repoOption, cacheRoot } = {}) {
  const recordPath = existsSync(target) && statSync(target).isDirectory() ? join(target, 'portfolio.json') : resolve(target);
  const dir = dirname(resolve(recordPath));
  const report = { kit: KIT_VERSION, record: recordPath, verdict: 'error', errors: [], warnings: [], pictures: [] };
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
  if (!existsSync(recordPath)) { fail(`No record at ${recordPath}. Run \`node portfolio-kit.mjs init\` (arrives in M3), or start from the example at https://github.com/yorkerhodes3/portfolio/blob/main/kit/test/fixtures/record.json.`); return report; }
  let record;
  try { record = JSON.parse(readFileSync(recordPath, 'utf8')); } catch (err) { fail(`portfolio.json is not valid JSON: ${err.message}`); return report; }
  const repo = detectRepo(dir, repoOption);
  report.repo = repo;
  const strictRepo = repo.from === '--repo' || repo.from === 'GITHUB_REPOSITORY';
  for (const message of validateRecord(record, { schema, vocab, repo: strictRepo ? repo.value : undefined, cutoff: manifest.cutoff || CUTOFF })) fail(message);
  if (isObject(record)) {
    report.id = record.id; report.title = record.title;
    if (repo.from === 'git remote' && typeof record.repo === 'string' && record.repo.toLowerCase() !== repo.value.toLowerCase() && !(record.aliases || []).some(a => String(a).toLowerCase() === repo.value.toLowerCase())) report.warnings.push({ message: `/repo "${record.repo}" differs from this checkout's remote (${repo.value}); the refresh will reject it if it reads the record from ${repo.value}.` });
    const owners = manifest.owners || [];
    if (typeof record.repo === 'string' && owners.length && !owners.some(o => o.toLowerCase() === record.repo.split('/')[0].toLowerCase())) report.warnings.push({ message: `/repo The portfolio scans repositories owned by ${owners.join(' and ')}; ${record.repo.split('/')[0]} is not one of them, so this record will not be listed.` });
    if (record.sourceVisibility === 'private') fail('/sourceVisibility private-source projects are curated as case studies in the portfolio repository; the kit does not support them.');
    const pictures = checkPictures(record, dir);
    pictures.errors.forEach(fail);
    report.warnings.push(...pictures.warnings.map(message => ({ message })));
    report.pictures = pictures.pictures.map(p => ({ ...p, default: p.id === record.defaultImageId }));
  }
  report.verdict = report.errors.length ? 'fail' : 'pass';
  return report;
}

export const exitCode = report => report.verdict === 'pass' ? 0 : report.verdict === 'fail' ? 1 : 2;

export function formatReport(r) {
  const lines = [`Portfolio Kit ${r.kit}`];
  if (r.contract) lines.push(`Contract ${r.contract.version} · published ${r.contract.published} · ${r.contract.origin} · ${r.contract.location}`);
  if (r.contract?.notice) lines.push(`Notice: ${r.contract.notice}`);
  if (r.verdict === 'error') { lines.push('', `COULD NOT CHECK: ${r.error}`); return lines.join('\n'); }
  lines.push(`Record ${r.record}${r.id ? ` · ${r.id} · "${r.title}"` : ''}`);
  if (r.repo) lines.push(`Repository ${r.repo.value || 'unknown (not a GitHub checkout; pass --repo owner/name to check it)'}${r.repo.from ? ` (from ${r.repo.from})` : ''}`);
  if (r.pictures.length) {
    lines.push('', 'Pictures');
    for (const p of r.pictures) lines.push(`  ${p.id}${p.default ? ' (default)' : ''}  ${p.src}  ${p.remote ? 'https, not downloaded' : `${p.format.toUpperCase()} ${p.width}×${p.height}, ${KB(p.bytes)}${p.animated ? ', animated' : ''}`}`);
  }
  if (r.errors.length) {
    lines.push('', `Errors (${r.errors.length})`);
    for (const e of r.errors) lines.push(`  x ${e.message}`, ...(e.fix ? [`    Fix: ${e.fix}`] : []));
  }
  if (r.warnings.length) {
    lines.push('', `Warnings (${r.warnings.length})`);
    for (const w of r.warnings) lines.push(`  ! ${w.message}`);
  }
  lines.push('', `${r.verdict === 'pass' ? 'PASS' : 'FAIL'} · ${r.errors.length} error${r.errors.length === 1 ? '' : 's'} · ${r.warnings.length} warning${r.warnings.length === 1 ? '' : 's'}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------- command line

const USAGE = `Portfolio Kit ${KIT_VERSION}
Usage:
  node portfolio-kit.mjs check [path] [--json] [--contract <url|path>] [--repo <owner/name>]
  node portfolio-kit.mjs version
Exit codes: 0 pass (warnings allowed) · 1 errors · 2 could not check`;

async function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'version' || command === '--version') { console.log(`portfolio-kit ${KIT_VERSION} (schema v${SCHEMA_VERSION})`); return 0; }
  if (command === 'check') {
    const options = {}, positional = [];
    let json = false;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--json') json = true;
      else if (rest[i] === '--contract' || rest[i] === '--repo') { if (!rest[i + 1]) { console.error(`${rest[i]} needs a value\n\n${USAGE}`); return 2; } options[rest[i].slice(2)] = rest[++i]; }
      else if (rest[i].startsWith('--')) { console.error(`Unknown option ${rest[i]}\n\n${USAGE}`); return 2; }
      else positional.push(rest[i]);
    }
    const report = await check(positional[0] || '.', options);
    console.log(json ? JSON.stringify(report, null, 2) : formatReport(report));
    return exitCode(report);
  }
  console.error(USAGE);
  return command && !['help', '--help', '-h'].includes(command) ? 2 : 0;
}

const invokedDirectly = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && invokedDirectly()) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, err => { console.error(`COULD NOT CHECK: ${err.stack || err.message}`); process.exitCode = 2; });
}
