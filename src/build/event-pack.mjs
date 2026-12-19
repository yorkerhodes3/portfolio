// Exports the already-built screening room, not the working tree or the entire media directory.
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve('dist'), entry = 'showcase/index.html';
const dest = resolve(process.argv[2] || '.work/portfolio-event.zip');
const html = readFileSync(join(root, entry), 'utf8');
const data = html.match(/<script id="lineup" type="application\/json">([^<]+)<\/script>/);
if (!data) throw new Error('Missing showcase lineup. Run the site build before packaging.');
const files = new Set([entry, 'assets/fonts']);
for (const [, asset] of html.matchAll(/(?:href|src)="\.\.\/(assets\/(?:brand|css|js)\/[a-z0-9-]+\.[a-z0-9]+)(?:\?v=[0-9a-f]+)?"/g)) files.add(asset);
for (const item of JSON.parse(data[1])) {
  const feature = item.format === 'epic' || item.format === 'reel';
  const media = feature ? [item.credits] : item.pictures.flatMap(p => [p.still, ...(p.motion ? [p.motion] : [])]);
  if (item.video) {
    media.push(item.video, item.captions);
    if (!feature) files.add('media/field-notes-credits.txt');
  }
  for (const url of media) {
    const prefix = `../media/${item.projectCut ? 'project-films/' : feature ? 'epics/' : ''}${item.id}/`;
    const name = url.slice(prefix.length);
    const allowed = feature ? [`${item.format}.mp4`, item.projectCut ? `${item.format}.vtt` : item.format === 'reel' ? 'reel.vtt' : 'captions.vtt', 'credits.txt'].includes(name) : /^[a-z0-9-]+(?:\.motion)?\.(?:webp|mp4|vtt)$/.test(name);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id) || !url.startsWith(prefix) || !allowed) throw new Error(`Unexpected published media path: ${url}`);
    files.add(url.slice(3));
  }
}
mkdirSync(dirname(dest), { recursive: true });
const archiver = process.platform === 'linux' ? 'bsdtar' : 'tar';
execFileSync(archiver, ['--format=zip', '-cf', dest, '-T', '-'], { cwd: root, input: [...files].join('\n') + '\n', stdio: ['pipe', 'inherit', 'inherit'] });
console.log(`Offline event kit: ${dest}\nExtract the folder and open showcase/index.html.`);
