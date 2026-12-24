// LinkPulse web form: posts to the same API as any client and shows its answer inline.
// Server data is only ever inserted as text (textContent), never as HTML.
'use strict';

const form = document.getElementById('shorten');
const result = document.getElementById('result');
const button = form.querySelector('button[type="submit"]');

function show(kind, ...nodes) {
  result.className = kind;
  result.replaceChildren(...nodes);
}

function showError(message) {
  const p = document.createElement('p');
  p.textContent = message;
  show('error', p);
}

function showLink(link) {
  const label = document.createElement('p');
  label.textContent = 'Your short link:';

  const a = document.createElement('a');
  a.href = link.shortUrl;
  a.textContent = link.shortUrl;

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'copy';
  copy.textContent = 'Copy';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Copy failed';
    }
  });

  const target = document.createElement('p');
  target.className = 'target';
  target.textContent = `→ ${link.url}`;

  show('success', label, a, copy, target);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const url = form.elements.url.value.trim();
  const alias = form.elements.alias.value.trim();
  // The API decides what is valid; an empty alias simply means "generate a code".
  const body = alias ? { url, alias } : { url };

  button.disabled = true;
  try {
    const res = await fetch('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);

    if (res.ok && data && data.shortUrl) {
      showLink(data);
    } else if (data && data.error && data.error.message) {
      showError(data.error.message);
    } else {
      showError(`Something went wrong (HTTP ${res.status}). Please try again.`);
    }
  } catch {
    showError('Could not reach LinkPulse. Is the server running?');
  } finally {
    button.disabled = false;
  }
});
