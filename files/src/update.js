const MANIFEST = 'https://ammarusk.github.io/dread-updates/manifest.json';
export async function checkForUpdate(onStatus) {
  try {
    onStatus('CHECKING...');
    const r = await fetch(MANIFEST, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const m = await r.json();
    const local = localStorage.getItem('dread_version') || '0.7.0';
    if (m.version === local) { onStatus('UP TO DATE'); return; }
    onStatus('DOWNLOADING ' + m.version);
    const p = await fetch(m.patch_url, { cache: 'no-store' });
    if (!p.ok) throw new Error('HTTP ' + p.status);
    const text = await p.text();
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== m.sha256) throw new Error('HASH MISMATCH');
    localStorage.setItem('dread_patch', text);
    localStorage.setItem('dread_version', m.version);
    onStatus('UPDATED - RESTART');
  } catch (e) {
    onStatus('FAILED: ' + e.message);
  }
}
