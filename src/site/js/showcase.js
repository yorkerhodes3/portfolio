// The build prepends selectLineup and scopes this classic script for file:// playback.
const get = id => document.getElementById(id);
const intro = get('intro'), scene = get('scene'), stage = get('stage'), slate = get('slate');
const controls = get('controls'), start = get('start'), pause = get('pause'), sound = get('sound'), status = get('screen-status');
const captionsButton = get('captions');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const failed = new Set();
let program, index = 0, shot = 0, phase = 'intro', paused = false, muted = true, captionsOn = false, generation = 0;
let video, image, timer, task, due, remaining, idleTimer;
let hasPlayed = false;
const label = p => p.video ? 'Edited project reel' : p.privateSource ? 'Gallery highlight · Source not yet public' : 'Gallery highlight';
const number = n => String(n).padStart(2, '0');

function cancelTimer() { clearTimeout(timer); timer = null; task = null; }
function arm() {
  if (paused || !task) return;
  due = performance.now() + remaining;
  timer = setTimeout(() => { const next = task; cancelTimer(); next(); }, remaining);
}
function after(ms, fn) { cancelTimer(); remaining = ms; task = fn; arm(); }
function reveal() {
  document.body.classList.remove('screen-idle');
  clearTimeout(idleTimer);
  if (!paused) idleTimer = setTimeout(() => document.body.classList.add('screen-idle'), 3300);
}
function discard() {
  generation++;
  cancelTimer();
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); video = null; }
  image = null;
  stage.replaceChildren();
  return generation;
}
function text(tag, value, className) {
  const el = document.createElement(tag); el.textContent = value;
  if (className) el.className = className;
  return el;
}
function stopWithError(message) {
  discard(); phase = 'intro'; scene.hidden = controls.hidden = true; intro.hidden = false;
  status.textContent = message; start.textContent = 'Retry showcase'; start.hidden = false; reveal();
}
function unavailable(message, token) {
  if (token !== generation) return;
  if (failed.has(index)) return;
  failed.add(index);
  if (failed.size === program.length) { stopWithError(`No playable items remain. ${message}`); return; }
  change(1, message);
}
function change(step, notice = '') {
  if (phase === 'intro') return;
  let target = index;
  do { target = (target + step + program.length) % program.length; } while (failed.has(target));
  if (notice) status.textContent = notice;
  enterItem(target);
}
function enterItem(target) {
  const p = program[target], film = Boolean(p.video);
  index = target; shot = 0;
  scene.classList.toggle('is-film', film);
  get('position').textContent = `${number(index + 1)} / ${number(program.length)}`;
  get('announce-item').textContent = `${film ? 'Film' : 'Up next'}: ${p.title}. ${index + 1} of ${program.length}.`;
  if (film) {
    slate.classList.remove('is-visible');
    playItem();
    return;
  }
  const token = ++generation;
  phase = 'slate'; cancelTimer(); video?.pause();
  get('slate-count').textContent = `Up next   /   ${number(index + 1)} of ${number(program.length)}`;
  get('slate-title').textContent = p.title;
  get('slate-format').textContent = label(p);
  slate.classList.add('is-visible');
  after(2100, () => { if (token === generation) playItem(); });
}
function syncFilmOptions() {
  sound.textContent = muted ? 'Sound off' : 'Sound on'; sound.setAttribute('aria-pressed', String(!muted));
  captionsButton.textContent = captionsOn ? 'Captions on' : 'Captions off'; captionsButton.setAttribute('aria-pressed', String(captionsOn));
  if (video) {
    video.muted = muted;
    video.textTracks[0].mode = captionsOn ? 'showing' : 'disabled';
  }
}
function showContent() { slate.classList.remove('is-visible'); status.textContent = ''; }
function attempt(v, token) {
  v.play().catch(err => {
    if (token !== generation || paused || err.name === 'AbortError') return;
    if (err.name === 'NotAllowedError') {
      togglePause(); status.textContent = 'Playback needs a gesture. Press Resume to continue.'; pause.focus();
    } else unavailable(`Cannot play ${program[index].title}: ${err.message}`, token);
  });
}
function playItem() {
  const token = discard(), p = program[index];
  if (p.video) {
    phase = 'film'; hasPlayed = false;
    const v = document.createElement('video'); video = v;
    v.playsInline = true; v.preload = 'auto';
    v.setAttribute('aria-label', p.title);
    const captions = document.createElement('track');
    captions.kind = 'captions'; captions.srclang = 'en'; captions.label = 'English';
    captions.src = location.protocol === 'file:' ? p.offlineCaptions : p.captions;
    v.append(captions); stage.append(v);
    syncFilmOptions();
    v.addEventListener('playing', () => {
      if (token !== generation) return;
      cancelTimer(); hasPlayed = true; showContent();
    });
    v.addEventListener('waiting', () => {
      if (token === generation && !paused) after(20000, () => unavailable(`Skipped stalled film: ${p.title}.`, token));
    });
    v.addEventListener('ended', () => { if (token === generation) change(1); });
    v.addEventListener('error', () => unavailable(`Skipped unavailable film: ${p.title}.`, token));
    after(20000, () => unavailable(`Film took too long to start: ${p.title}.`, token));
    v.src = p.video;
    if (!paused) attempt(v, token);
  } else {
    phase = 'gallery';
    const pic = p.pictures[shot], layout = document.createElement('article'), still = document.createElement('img');
    layout.className = 'highlight'; image = still; still.alt = pic.alt;
    const copy = document.createElement('div'), figure = document.createElement('figure');
    figure.append(still, text('figcaption', `${pic.caption} — ${pic.credit}`, 'highlight-attribution'));
    copy.append(text('p', `${label(p)}   /   ${shot + 1} of ${p.pictures.length}`, 'eyebrow'), text('h2', p.title),
      text('p', [p.summary, p.decision, p.limit][shot], 'highlight-copy'),
      text('p', `Yorke: ${p.role} · ${p.evidence}${p.credit ? ' · With ' + p.credit : ''}`, 'highlight-attribution'));
    layout.append(figure, copy); stage.append(layout);
    still.onerror = () => unavailable(`Skipped unavailable gallery image: ${p.title}.`, token);
    still.onload = () => {
      if (token !== generation) return;
      still.onload = null;
      showContent();
      const dwell = Math.max(6500, !reduced.matches && pic.motionMs || 0);
      after(dwell, () => { if (++shot < p.pictures.length) playItem(); else change(1); });
    };
    after(20000, () => unavailable(`Gallery took too long to load: ${p.title}.`, token));
    still.src = (!paused && !reduced.matches && pic.motion) || pic.still;
  }
}
function syncImage() {
  if (phase !== 'gallery' || !image) return;
  const p = program[index].pictures[shot];
  const src = (!paused && !reduced.matches && p.motion) || p.still;
  if (image.getAttribute('src') !== src) image.src = src;
}
function togglePause() {
  paused = !paused; pause.textContent = paused ? 'Resume' : 'Pause';
  if (paused) {
    if (timer !== null && task) { remaining = Math.max(0, due - performance.now()); clearTimeout(timer); timer = null; }
    video?.pause();
  } else {
    arm();
    if (phase === 'film' && video) {
      if (hasPlayed) showContent();
      attempt(video, generation);
    }
  }
  syncImage(); reveal();
}
function begin(moveFocus = false) {
  failed.clear(); paused = false; pause.textContent = 'Pause';
  muted = true; captionsOn = false; syncFilmOptions();
  intro.hidden = true; scene.hidden = controls.hidden = false; status.textContent = '';
  enterItem(0); reveal();
  if (moveFocus) pause.focus();
}
const params = new URLSearchParams(location.search);
get('program-input').value = params.get('reels') ?? 'all';
intro.querySelector('[name="autoplay"]').checked = params.get('autoplay') === '1';
try {
  program = selectLineup(JSON.parse(get('lineup').textContent), location.search);
  const hasFilms = program.some(p => p.video);
  sound.hidden = captionsButton.hidden = !hasFilms;
  get('selection').textContent = `${program.length} ${program.length === 1 ? 'item' : 'items'} · Loops continuously. ${hasFilms ? 'Films start with sound and captions off. ' : ''}Use Full screen for the event display.`;
  start.hidden = false;
  if (params.get('autoplay') === '1' || (params.has('reels') && program[0].video)) begin();
  else intro.hidden = false;
} catch (err) { intro.hidden = false; status.textContent = `Cannot start showcase: ${err.message}`; }
start.addEventListener('click', () => begin(true));
get('previous').addEventListener('click', () => change(-1));
get('next').addEventListener('click', () => change(1));
pause.addEventListener('click', togglePause);
sound.addEventListener('click', () => { muted = !muted; syncFilmOptions(); reveal(); });
captionsButton.addEventListener('click', () => { captionsOn = !captionsOn; syncFilmOptions(); reveal(); });
const fullscreen = get('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
  catch (err) { status.textContent = `Full screen unavailable: ${err.message}`; }
});
document.addEventListener('fullscreenchange', () => { fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
reduced.addEventListener('change', syncImage);
document.addEventListener('pointermove', reveal);
scene.addEventListener('pointerdown', reveal);
controls.addEventListener('focusin', reveal);
document.addEventListener('keydown', e => {
  if (phase === 'intro' || e.altKey || e.ctrlKey || e.metaKey) return;
  reveal();
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); change(e.key === 'ArrowRight' ? 1 : -1); }
  if (e.code === 'Space' && !e.target.closest('button, a')) { e.preventDefault(); togglePause(); }
});
