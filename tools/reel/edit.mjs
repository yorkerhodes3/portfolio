// Durations are editorial decisions, not a function of TTS speed. An empty line list reserves sync sound.
const scene = (id, seconds, ...lines) => ({ id, seconds, lines });
export const cuts = {
  sizzle: [
    scene('opening', 5),
    scene('premise', 8, 'Under a Brooklyn bridge, a train can interrupt a conversation.', 'A blank on a map does not make the street quiet.'),
    scene('bridge-demo', 14, 'Follow this walk toward the water.', 'The researchers marked four places where the transit authority had measured sound.', 'Look at the space between them.'),
    scene('bridge-proof', 6, 'The next useful measurement is not necessarily at the loudest dot.'),
    scene('passport-demo', 14, 'In a gallery, a visitor wants to remember one work.', 'Enter a sample code in Vango. A stamp lands in a personal book.'),
    scene('passport-proof', 6, 'A code can travel. The stamp alone cannot prove a visit.'),
    scene('labor-demo', 14, 'Now change one assumption in a forced labor risk model.', 'The score moves. Nobody’s circumstances have.', 'Reset it. The original score returns.'),
    scene('labor-proof', 6, 'This is a map of conditions. It is not a count of victims.'),
    scene('return', 10, 'Make the gap visible. Build a test people can challenge.', 'Then go back and measure what changed.'),
    scene('closing', 7),
  ],
  epic: [
    scene('opening', 12),
    scene('premise', 15, 'Picture a conversation cut short by a train.', 'A work of art you can still see, but cannot name.', 'A risk score about people you have never met.', 'What gets lost between a life and its record?'),
    scene('bridge-intro', 11, 'Start in Brooklyn. Before proposing a quieter bridge, the researchers asked a smaller question.', 'Where had anyone actually put a sound meter?'),
    scene('bridge-demo', 18, 'Move through the Noise Canyon exhibit, from the bridge to the walk beneath it.', 'Four published transit authority sessions appear along that route.', 'The buildings are drawn from survey data. The walk is an illustration, not a person being tracked.'),
    scene('bridge-proof', 10, 'Between the measurements, a model can draw a beautiful line.', 'The harder design choice is knowing where to lift the pencil.'),
    scene('passport-intro', 9, 'Now step inside a gallery.', 'The work that stays with you may be the one whose label you forget.'),
    scene('passport-demo', 18, 'In Vango, a student research prototype, the guest opens a passport and enters a sample code.', 'Bura Ceramics becomes a dated stamp.', 'In guest mode, the collection stays on the device. No account is needed.'),
    scene('passport-proof', 10, 'It is a keepsake, not a deed or proof of presence.', 'Would it make a visitor return? The team has not run that exhibition test.'),
    scene('labor-intro', 9, 'Now the stakes change.', 'Can we study conditions that enable forced labor without pretending to count its victims?'),
    scene('labor-demo', 18, 'The structural risk index separates vulnerability to recruitment from the conditions that let exploitation go unchecked.', 'Here, changing the combining rule changes the score.', 'Restoring the published assumptions takes it back.'),
    scene('labor-proof', 12, 'That is sensitivity, not a forecast.', 'It is a reason to ask a better local question, not a verdict on a worker, an employer, or a country.'),
    scene('return', 16, 'A blank space on a walk. A stamp in a book. A number that moves when you touch its assumptions.', 'Share the evidence. Let people question it.', 'Choose the next test with them, and judge the choice by what happens outside the model.'),
    scene('credits', 10, 'The papers and prototypes are open to inspection.', 'Better results are the aim. They are not the claim.'),
    scene('closing', 12),
  ],
};

export const scenes = {
  opening: { label: 'Overture', slot: 'open', sources: ['bridge', 'passport', 'labor'], pictures: ['archival'] },
  premise: { label: 'A life and its record', sources: ['bridge', 'passport', 'labor'], pictures: ['bridgeStill', 'bookStill', 'mapStill'] },
  'bridge-intro': { label: 'Notice / Brooklyn', sources: ['bridge'], pictures: ['bridgeStill'] },
  'bridge-demo': { label: 'The walk to the water', sources: ['bridge'], clip: 'bridge' },
  'bridge-proof': { label: 'Where to put the next meter', sources: ['bridge'] },
  'passport-intro': { label: 'Remember / The gallery', sources: ['passport'], pictures: ['bookStill'] },
  'passport-demo': { label: 'Enter a code, turn a page', sources: ['passport'], clip: 'passport' },
  'passport-proof': { label: 'A keepsake is not proof', sources: ['passport'] },
  'labor-intro': { label: 'Challenge / The index', sources: ['labor'], pictures: ['mapStill'] },
  'labor-demo': { label: 'Change one assumption', sources: ['labor'], clip: 'labor' },
  'labor-proof': { label: 'Risk is not prevalence', sources: ['labor'] },
  return: { label: 'The theory of change', sources: ['bridge', 'passport', 'labor'] },
  credits: { label: 'Research and makers', sources: ['bridge', 'passport', 'labor'] },
  closing: { label: 'An open question', slot: 'close', sources: ['bridge', 'passport', 'labor'] },
};

export function timeline(cut) {
  if (!Object.hasOwn(cuts, cut)) throw new Error(`Unknown cut: ${cut}`);
  let at = 0;
  const edit = cuts[cut].map(cue => {
    if (!scenes[cue.id] || !Number.isInteger(cue.seconds) || cue.seconds <= 0) throw new Error(`Invalid scene: ${cue.id}`);
    const start = at; at += cue.seconds;
    return { ...scenes[cue.id], ...cue, start, end: at };
  });
  if (at !== (cut === 'sizzle' ? 90 : 180)) throw new Error(`${cut} runs ${at}s`);
  return edit;
}
