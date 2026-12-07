import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectCuts } from '../../src/lib/project-film.mjs';

export const briefs = JSON.parse(readFileSync(new URL('../../config/project-film-edits.json',import.meta.url)));
const vocab = JSON.parse(readFileSync(new URL('../../catalog/tags.json',import.meta.url)));
export const who = p => [`Yorke E. Rhodes III: ${vocab.roles[p.contribution.role]}`, ...p.contribution.credits.map(c => `${c.name}${c.role ? ': '+c.role : ''}`)];
export const projectReference = p => p.references.find(e => !/^(latest commit|readme)$/i.test(e.label)) || p.references[0];
export function projectStory(p, cut) {
  const [question, decision, limit, next] = briefs[p.id], epic = cut === 'epic';
  const scene = (id, label, seconds, heading, body, speech, pic, detail) => ({id,label,seconds,heading,body,speech,pic,detail});
  const source = projectReference(p);
  const trade = p.narrative.tradeoff, people = who(p);
  const evidenceVoice = trade.split(/\s+/).length <= 37 ? trade : `The project record cites ${source.label}. Compare its scope with the trade-off shown here.`;
  const list = [
    scene('opening','Opening',epic?8:5,p.title,epic?'An extended field note':'A short field note',null,p.pictures[0]),
    scene('question','The question',epic?16:14,question,p.summary,question),
    ...(epic?[scene('decision','The design decision',19,'One design choice',decision,decision)]:[]),
    ...p.pictures.map((im,i)=>scene('view-'+(i+1),`View ${i+1}`,epic?22:15,im.caption,epic?im.alt:'',im.caption,im,im.credit)),
    ...(epic?[scene('evidence','Evidence and trade-off',20,'What the record supports',trade,evidenceVoice,null,`${vocab.evidenceLevels[p.level]} · ${source.label} (${source.date})`)]:[]),
    scene('limit','Where the claim stops',18,'Where the claim stops',limit,limit,null,vocab.evidenceLevels[p.level]),
    ...(epic?[scene('next','A next test',20,'What to check next',next,next)]:[]),
    scene('credits','Sources and people',epic?13:8,'Sources and people',people.slice(0,4).join(' · '),null,null,`Public project record · ${new URL(p.recordURL).pathname}`),
  ];
  let t=0; for(const c of list){c.start=t;t+=c.seconds;c.end=t;}
  assert.equal(t,projectCuts[cut]);return list;
}
export function projectCredits(p) {
  return [p.title, 'Field Notes / 90-second Reel and 180-second Epic', ...who(p), p.recordURL,
    p.isCase ? 'Source not yet public. This film uses only the three owner-approved stills from the public case study. No private code or runtime was accessed.' : `Reviewed revision: ${p.revision}`,
    ...p.pictures.map(im=>`${im.id}: ${im.credit}\n${im.source || p.recordURL}\n${im.motion?'Approved screen recording, played once at recorded speed and then held.':'Approved still, not a recording of an interaction.'}`),
    ...p.references.map(e=>`${e.label} (${e.date}): ${e.url}`),`Limit: ${briefs[p.id][2]}`,
    'Editorial questions and narration are not quotations. Stock synthetic narrator: Kitten TTS Nano 0.8 int8, voice 3. Original procedural Field Notes score. Fonts: Bebas Neue, Space Mono and Inter, SIL Open Font License. No interview recordings.'].join('\n\n')+'\n';
}
