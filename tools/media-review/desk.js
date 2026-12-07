(() => {
  'use strict';
  const model = JSON.parse(document.getElementById('model').textContent), { maxFile, maxUploads } = model;
  let projects = model.projects;
  const connected = typeof window.projectMediaDesk === 'function';
  const get = id => document.getElementById(id), fields = ['alt', 'caption', 'credit', 'source'], drafts = new Map();
  const el = (tag, value, cls) => { const e = document.createElement(tag); if (value) e.textContent = value; if (cls) e.className = cls; return e; };
  const button = (name, action) => { const b = el('button', name); b.type = 'button'; b.addEventListener('click', action); return b; };
  let p, state, busy = false;
  const slot = () => state.slots[state.active];
  const assets = () => [...p.candidates, ...state.uploads.values()];
  const initialSlot = im => ({ id: im.id, pick: null, alt: im.alt, caption: im.caption, credit: im.credit, source: im.source });
  function say(text, error = false) { get('message').textContent = text; get('message').classList.toggle('error', error); }
  function progress() {
    if (connected) {
      get('draft').hidden = !state.error;
      get('progress').textContent = state.error || (state.dirty || state.saving ? 'Saving in the project…' : state.progress);
      get('storage-mode').textContent = `Project autosave is on · ${projects.filter(x => x.saved?.status === 'approved').length} approved for later. No downloads or imports needed.`;
    } else get('progress').textContent = state.dirty ? 'Unsaved choices in this tab. Save a handoff before closing.' : state.progress;
  }
  function changed(target = p, draft = state) {
    draft.dirty = true; draft.edits++; draft.error = '';
    if (connected) { clearTimeout(draft.timer); draft.timer = setTimeout(() => queueSave(target, draft, 'draft'), 350); }
    if (p === target) { get('rights').checked = false; say(''); progress(); }
  }
  function chosen(i) {
    if (!state.slots[i].pick) return p.images[i];
    const c = assets().find(c => c.key === state.slots[i].pick);
    if (!c) throw new Error('A selected candidate is missing. Restore the shared inbox or reset this slot.');
    return c;
  }
  function chooseProject(id) {
    if (connected && p && p.id !== id && state?.timer) queueSave(p, state, 'draft');
    p = projects.find(row => row.id === id);
    if (connected && p && location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    get('editor').hidden = !p || Boolean(p.blocked); say(''); get('stale').hidden = !p?.stale;
    get('project-title').textContent = p?.title || 'No matching projects'; get('summary').textContent = p?.summary || '';
    get('authority').textContent = !p ? '' : p.private ? `${p.id} · Private-source case study. Only nominate owner-cleared local media.` :
      `${p.id} · ${p.authority === 'draft' ? 'Local draft' : 'Source record lives upstream: review here; apply in the source repository.'}`;
    if (!p) return;
    if (p.blocked) { state = null; get('authority').textContent = `Review blocked: ${p.blocked}`; return; }
    get('live').hidden = !p.live;
    get('live-command').textContent = `npm run media:live -- --from ${p.id}`;
    if (!drafts.has(id)) drafts.set(id, { active: 0, uploads: new Map(), staged: new Set(), edits: 0, saving: 0, writes: Promise.resolve(), dirty: false, note: p.saved?.note || '',
      defaultImageId: p.saved?.defaultImageId || p.defaultImageId, slots: p.saved ? structuredClone(p.saved.slots) : p.images.map(initialSlot),
      progress: p.saved ? `Resumed the saved ${p.saved.status} selection. Editing starts a new draft.` : 'No changes to the current gallery.' });
    state = drafts.get(id); get('note').value = state.note; get('rights').checked = false;
    get('default').replaceChildren(...p.images.map((im, i) => new Option(`${i + 1} · ${im.id}`, im.id)));
    get('default').value = state.defaultImageId; render(); progress();
  }
  function filter(preferred) {
    const term = get('filter').value.trim().toLowerCase(), rows = projects.filter(x => `${x.title} ${x.id}`.toLowerCase().includes(term));
    const select = get('project');
    select.replaceChildren(...rows.map(x => new Option(x.title + (connected && x.saved ? ` · ${x.saved.status}` : ''), x.id)));
    if (rows.some(x => x.id === preferred)) select.value = preferred;
    chooseProject(select.value);
  }
  function picture(frame, title, pic, alt, description) {
    const img = el('img'); img.src = pic.still; img.alt = alt || 'Candidate awaiting an image description';
    img.onerror = () => say(`Cannot load ${title.toLowerCase()}. Rebuild the desk or re-add the candidate.`, true);
    frame.replaceChildren(el('h3', title), img, el('p', description, 'hint'));
    const motion = pic.motion || ((pic.pages > 1 || pic.moving) && pic.original);
    if (motion) {
      let playing = false;
      const toggle = button('Play animation', () => { playing = !playing; img.src = playing ? motion : pic.still;
        toggle.textContent = playing ? 'Show still' : 'Play animation'; toggle.setAttribute('aria-pressed', String(playing)); });
      toggle.setAttribute('aria-pressed', 'false'); frame.append(toggle);
    }
  }
  function render() {
    const i = state.active, current = p.images[i], proposed = chosen(i);
    get('slots').replaceChildren(...state.slots.map((s, n) => {
      const b = button('', () => { state.active = n; render(); });
      const img = el('img'); img.alt = ''; img.src = chosen(n).still;
      b.setAttribute('aria-pressed', String(n === i)); b.append(img, el('strong', `Slot ${n + 1}${s.id === state.defaultImageId ? ' · Default' : ''}`), el('small', s.id + (s.pick ? ' · New pick' : '')));
      return b;
    }));
    picture(get('current'), current.id === p.defaultImageId ? 'On the portfolio · Default' : 'On the portfolio', current, current.alt, `${current.caption} · ${current.credit}`);
    picture(get('proposed'), 'Your selection', proposed, slot().alt, slot().pick ? proposed.name : 'Keeping the current picture.');
    get('evidence').hidden = !current.cited.length;
    get('evidence').textContent = current.cited.length ? `Cited evidence: ${current.cited.join('; ')}. You can discuss a replacement in a draft, but a dated evidence picture cannot be overwritten here.` : '';
    for (const field of fields) get(field).value = slot()[field];
    get('tray').replaceChildren();
    for (const c of assets()) {
      const tile = el('article', '', 'candidate'), thumb = el('img'); thumb.src = c.still; thumb.alt = c.alt || c.name;
      tile.append(thumb, el('strong', c.name), el('small', `${c.format.toUpperCase()} · ${c.width}×${c.height}${c.pages > 1 ? ` · ${c.pages} frames` : ''}`));
      if (c.note) tile.append(el('p', c.note, 'hint'));
      const inSlot = state.slots.findIndex(s => s.pick === c.key);
      const use = button(inSlot < 0 ? `Try in slot ${i + 1}` : `In slot ${inSlot + 1}`, () => {
        Object.assign(slot(), { pick: c.key, alt: c.alt || '', caption: c.caption || '', credit: c.credit || '', source: c.source || '' });
        changed(); render(); say(`Trying ${c.name} in slot ${i + 1}. The published picture is unchanged.`);
      });
      use.disabled = inSlot >= 0; tile.append(use);
      if (state.uploads.has(c.key) && inSlot < 0) tile.append(button('Remove from tray', () => {
        URL.revokeObjectURL(c.still); URL.revokeObjectURL(c.original); state.uploads.delete(c.key); changed(); render();
      }));
      get('tray').append(tile);
    }
    if (!assets().length) get('tray').append(el('p', 'No candidates yet. Add files above or ask Copilot to nominate a picture for this project.', 'hint'));
  }
  async function loadFiles(files) {
    if (busy) { say('Finish the current import or export, then add your files.', true); return; }
    if (!p || !files.length) return;
    const target = p, draft = state;
    busy = true;
    try {
      for (const file of files) {
        const total = [...draft.uploads.values()].reduce((n, c) => n + c.file.size, 0);
        if (!file.size || file.size > maxFile || total + file.size > maxUploads) throw new Error('Choose files under 16 MiB each, up to 48 MiB of new files per project handoff.');
        const bytes = new Uint8Array(await file.arrayBuffer()), sig = String.fromCharCode(...bytes.slice(0, 12));
        const format = sig.startsWith('GIF87a') || sig.startsWith('GIF89a') ? 'gif' :
          sig.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : sig.startsWith('\xff\xd8\xff') ? 'jpeg' : sig.startsWith('RIFF') && sig.endsWith('WEBP') ? 'webp' : null;
        if (!format) throw new Error(`${file.name}: choose a PNG, JPEG, GIF or WebP.`);
        const key = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
        if (draft.uploads.has(key) || target.candidates.some(c => c.key === key)) continue;
        const blob = new Blob([bytes], { type: `image/${format}` }), bitmap = await createImageBitmap(blob);
        const { width, height } = bitmap;
        let poster;
        try {
          if (width * height > 64_000_000) throw new Error(`${file.name}: resize the picture before importing.`);
          const canvas = document.createElement('canvas'), scale = Math.min(1, 960 / width);
          canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
          canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          poster = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .8));
          if (!poster) throw new Error(`Could not preview ${file.name}`);
        } finally { bitmap.close(); }
        draft.uploads.set(key, { key, file, name: file.name, width, height, format, moving: format === 'gif' || (format === 'webp' && Boolean(bytes[20] & 2) && String.fromCharCode(...bytes.slice(12, 16)) === 'VP8X'),
          original: URL.createObjectURL(blob), still: URL.createObjectURL(poster) });
        changed(target, draft);
      }
      if (state === draft) { get('rights').checked = false; say('Files added to this private tray. Choose a slot and try a candidate.'); }
    } catch (error) { say(error.message, true); }
    finally { busy = false; get('files').value = ''; if (p === target) { render(); progress(); } }
  }
  function selection(target, draft, status) {
    return { version: 1, project: target.id, base: target.base, status, note: draft.note,
      defaultImageId: draft.defaultImageId, slots: structuredClone(draft.slots) };
  }
  async function attachments(files) {
    const uploads = [];
    for (const c of files) {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onerror = () => reject(reader.error); reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(c.file);
      });
      uploads.push({ key: c.key, name: c.name, data });
    }
    return uploads;
  }
  function queueSave(target, draft, status) {
    clearTimeout(draft.timer); draft.timer = null;
    const review = selection(target, draft, status), files = [...draft.uploads.values()], edits = draft.edits;
    draft.saving++;
    if (p === target) progress();
    // A project switch or a pending draft must not redirect or overwrite an explicit approval.
    draft.writes = draft.writes.then(async () => {
      const uploads = await attachments(files.filter(c => !draft.staged.has(c.key)));
      const result = await window.projectMediaDesk('save', { ...review, uploads, revision: target.revision });
      for (const c of files) draft.staged.add(c.key);
      target.revision = result.revision; target.saved = review; target.stale = false;
      if (draft.edits === edits) draft.dirty = false;
      const option = [...get('project').options].find(o => o.value === target.id);
      if (option) option.text = `${target.title} · ${status}`;
      draft.error = '';
      draft.progress = status === 'approved' ? `Approved selection queued for ${target.title}. Nothing applied.` : 'Draft saved in the project.';
      if (result.needsText.length) draft.progress += ` Copy to complete: ${result.needsText.join(', ')}.`;
    }).catch(error => {
      draft.error = `Not saved (${target.title}): ${error.message}`; draft.dirty = true; say(draft.error, true);
    }).finally(() => { draft.saving--; if (p === target) progress(); });
    return draft.writes;
  }
  async function save(status) {
    if (busy) { say('Wait for the current file operation to finish before saving.', true); return; }
    const target = p, draft = state;
    try {
      if (status === 'approved') {
        if (!get('rights').checked) throw new Error('Confirm rights and privacy before approving a selection.');
        for (const [i, s] of draft.slots.entries()) {
          if (s.pick && target.images[i].cited.length) throw new Error(`Slot ${i + 1} is cited as dated evidence. Save a draft for a separate evidence review.`);
        }
      }
      if (connected) { await queueSave(target, draft, status); return; }
      busy = true;
      const review = { ...selection(target, draft, status), revision: target.revision, uploads: await attachments(draft.uploads.values()) };
      const href = URL.createObjectURL(new Blob([JSON.stringify(review)], { type: 'application/json' }));
      const a = el('a'); a.href = href; a.download = `${target.id}.${status}.media-review.json`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60000);
      draft.progress = `${status === 'approved' ? 'Approved selection' : 'Draft'} exported. Give Copilot the downloaded file path to import it.`;
      draft.dirty = JSON.stringify(draft.slots) !== JSON.stringify(review.slots) || draft.note !== review.note || draft.defaultImageId !== review.defaultImageId;
      if (state === draft) { progress(); say(draft.progress); }
    } catch (error) { say(error.message, true); }
    finally { if (!connected) busy = false; }
  }
  get('project').addEventListener('change', e => chooseProject(e.target.value));
  get('filter').addEventListener('input', () => filter(p?.id));
  get('default').addEventListener('change', e => { state.defaultImageId = e.target.value; changed(); render(); });
  get('reset').addEventListener('click', () => { state.slots[state.active] = initialSlot(p.images[state.active]); changed(); render(); });
  for (const field of fields) get(field).addEventListener('input', e => { slot()[field] = e.target.value; changed(); });
  get('note').addEventListener('input', e => { state.note = e.target.value; changed(); });
  get('files').addEventListener('change', e => loadFiles([...e.target.files]));
  const drop = get('drop');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); loadFiles([...e.dataTransfer.files]); });
  get('draft').addEventListener('click', () => save('draft'));
  get('approve').addEventListener('click', () => save('approved'));
  window.addEventListener('beforeunload', e => { if ([...drafts.values()].some(d => d.dirty || d.saving)) { e.preventDefault(); e.returnValue = ''; } });
  async function start() {
    if (connected) {
      projects = (await window.projectMediaDesk('load')).projects;
      document.title = 'Media desk · Project autosave';
      document.body.dataset.storage = 'project';
      get('draft').textContent = 'Retry draft save'; get('draft').hidden = true;
      get('approve').textContent = 'Approve for batch';
      get('handoff-help').textContent = 'Edits save as private drafts. Approve for batch queues only this project. Continue with another project; nothing is applied until you ask Copilot to process the queue.';
    }
    filter(location.hash.slice(1) || projects.find(project => project.saved)?.id || projects.find(project => project.candidates.length)?.id);
  }
  start().catch(error => say(`Cannot open the review queue: ${error.message}`, true));
})();
