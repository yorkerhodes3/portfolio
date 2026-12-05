import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cache, root, sources, json, run, save, digest, sourceUrl } from './lib.mjs';

const snapshot = json(join(root, 'catalog', 'snapshot.json'));
const receipts = {};
for (const [key, source] of Object.entries(sources)) {
  const project = snapshot.projects.find(p => p.id === source.id);
  assert.ok(project && project.repo === source.repo && project.sourceVisibility !== 'private', `Not an approved public project: ${key}`);
  assert.ok(project.evidence.links.some(l => l.url.endsWith('/' + source.revision)), `Recording revision is not the reviewed revision for ${key}`);
  const files = [];
  for (const path of [source.entry, ...source.assets, source.paper]) {
    const target = join(cache, 'sources', key, path);
    const endpoint = `repos/${source.repo}/contents/${path}?ref=${source.revision}`;
    const object = JSON.parse(run('gh', ['api', endpoint], { encoding: 'utf8' }));
    assert.equal(object.encoding, 'base64', `Expected a file under 1 MB: ${path}`);
    const data = Buffer.from(object.content, 'base64');
    const blob = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
    assert.equal(blob, object.sha, `Git blob verification failed: ${path}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
    files.push({ path, blob, sha256: digest(data), url: sourceUrl(source, path) });
  }
  receipts[key] = { revision: source.revision, files };
  console.log(`${key}: verified offline demo and report at ${source.revision.slice(0, 8)}`);
}
save(join(cache, 'sources', 'receipts.json'), receipts);

const kit = 'kitten-nano-en-v0_8-int8';
const dir = join(cache, 'voice');
mkdirSync(dir, { recursive: true });
const archive = join(dir, `${kit}.tar.bz2`);
if (!existsSync(archive)) run('gh', ['release', 'download', 'tts-models', '--repo', 'k2-fsa/sherpa-onnx', '--pattern', `${kit}.tar.bz2`, '--dir', dir], { stdio: 'inherit' });
assert.equal(digest(readFileSync(archive)), '6fa5be852612ce761094ba74ee6123b4fc4acfefa79bf64dc63acae4a83af2fd', 'Voice kit checksum mismatch');
run('tar', ['-xf', archive, '-C', dir]);
console.log('Offline narration model ready. No script or recording is sent to a speech service.');
