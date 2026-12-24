import { readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { semanticProblems } from '../../kit/portfolio-kit.mjs';
import { CUTOFF } from '../refresh/config.mjs';

const schema = JSON.parse(readFileSync(new URL('../../catalog/schema/portfolio.schema.json', import.meta.url), 'utf8'));
export const vocab = JSON.parse(readFileSync(new URL('../../catalog/tags.json', import.meta.url), 'utf8'));
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const check = ajv.compile(schema);

/**
 * Returns a list of human-readable problems; empty means valid. Ajv stays the reference for the schema;
 * the portfolio rules come from the kit, so a project's `portfolio-kit check` applies the same ones.
 */
export function validateRecord(record, { repo } = {}) {
  if (!check(record)) return check.errors.map(e => `${e.instancePath || '(record)'} ${e.message}${e.params?.additionalProperty ? `: ${e.params.additionalProperty}` : ''}`);
  return semanticProblems(record, { vocab, repo, cutoff: CUTOFF });
}
