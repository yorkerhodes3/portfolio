// Tone switch for the AI ledger: ?tone=roast|serious is shareable; buttons keep the URL in step.
const root = document.documentElement;
const buttons = [...document.querySelectorAll('[data-set-tone]')];

function apply(tone, updateUrl) {
  const next = tone === 'roast' ? 'roast' : 'serious';
  root.setAttribute('data-tone', next);
  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.setTone === next));
  if (!updateUrl) return;
  const url = new URL(location.href);
  if (next === 'serious') url.searchParams.delete('tone');
  else url.searchParams.set('tone', next);
  history.replaceState(null, '', url);
}

apply(root.getAttribute('data-tone'), false);
for (const b of buttons) b.addEventListener('click', () => apply(b.dataset.setTone, true));
