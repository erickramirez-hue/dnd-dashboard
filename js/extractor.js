/* Código que el USUARIO ejecuta en Level20 con su propia sesión iniciada (consola o favorito «Sincronizar D&D»).
   Qué hace: lee la lista «Mis personajes» y el JSON de cada ficha (la misma vista de datos que ya ve en su cuenta).
   No lee contraseñas ni guarda nada. Solo habla con nivel20.com desde la propia página y, en el favorito,
   entrega el paquete a la pestaña del panel con postMessage (de navegador a navegador, sin servidores). */

// Lee todas las fichas de «Mis personajes». Recibe una función de registro.
const COLLECT = `async (log) => {
  const paths = [], seen = new Set();
  let url = '/characters', guard = 0;
  while (url && guard++ < 15) {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok || /sign_in/.test(r.url)) throw new Error('Inicia sesión en Level20 y vuelve a intentarlo.');
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    d.querySelectorAll('a[href]').forEach((a) => {
      const m = (a.getAttribute('href') || '').match(/^(\\/games\\/[^/]+\\/characters\\/\\d+-[^/?#.]+)/);
      if (m && !seen.has(m[1])) { seen.add(m[1]); paths.push(m[1]); }
    });
    const nx = d.querySelector('a[rel=next]');
    url = nx ? nx.getAttribute('href') : null;
  }
  const characters = [];
  for (const p of paths) {
    log('Leyendo ' + (characters.length + 1) + ' de ' + paths.length + '…');
    try { const r = await fetch(p + '.json', { credentials: 'same-origin' }); if (r.ok) characters.push({ path: p, data: await r.json() }); else log('Sin acceso a ' + p); }
    catch (e) { log('Error leyendo ' + p); }
  }
  return { format: 'dnd-dashboard-level20-bundle', version: 1, extractedAt: new Date().toISOString(), characters };
}`;

// Cuadro con el texto para copiar y pegar en el panel (método manual y plan B del favorito).
const SHOW_BOX = `(text, msg) => {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:10% 10%;z-index:2147483647;background:#14101c;color:#f3e9d2;border:2px solid #d6a84a;border-radius:12px;padding:16px;font:14px system-ui;display:flex;flex-direction:column;gap:8px;box-shadow:0 10px 40px #000a';
  const ta = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  ta.style.cssText = 'flex:1;background:#0d0a12;color:#f3e9d2;border:1px solid #6b5a2e;border-radius:8px;font:11px monospace';
  const info = document.createElement('div'); info.textContent = msg;
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px';
  const mk = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'padding:8px 14px;border-radius:8px;border:1px solid #d6a84a;background:#2a2036;color:#f3e9d2;cursor:pointer'; b.onclick = f; return b; };
  row.append(mk('Copiar', async () => { ta.select(); try { await navigator.clipboard.writeText(text); info.textContent = '¡Copiado! Vuelve al panel y pega (botón ⟳).'; } catch (e) { document.execCommand('copy'); info.textContent = 'Copiado (o usa Ctrl+C con el texto seleccionado).'; } }), mk('Cerrar', () => box.remove()));
  box.append(info, ta, row); document.body.append(box); ta.select();
  return info;
}`;

/** Método manual: se pega en la consola de Level20. */
export const EXTRACTOR_CODE = `(async () => {
  const log = (m) => console.log('[Panel D&D] ' + m);
  const bundle = await (${COLLECT})(log);
  const text = JSON.stringify(bundle), n = bundle.characters.length;
  const info = (${SHOW_BOX})(text, n + ' personaje(s) leídos de tu cuenta. Pulsa «Copiar» y pega el texto en el panel (botón ⟳ Actualizar).');
  try { await navigator.clipboard.writeText(text); info.textContent = '¡Copiado! ' + n + ' personaje(s). Vuelve al panel y pega.'; } catch (e) { /* hace falta pulsar «Copiar» */ }
  return n + ' personaje(s)';
})()`;

/** Mensajes entre Level20 y el panel. */
export const SYNC_MSG = { ready: 'dnd-sync-ready', bundle: 'dnd-sync-bundle', done: 'dnd-sync-done' };

/** ¿El mensaje viene de Level20? (solo https y dominios de nivel20.com) */
export const isLevel20Origin = (o) => /^https:\/\/([a-z0-9-]+\.)*nivel20\.com$/i.test(String(o || ''));

/** Código del favorito «Sincronizar D&D». `panelUrl` = dirección del panel que recibirá los datos. */
export function bookmarkletSource(panelUrl) {
  const u = new URL(panelUrl); u.search = ''; u.hash = '';
  const PANEL = u.href, ORIGIN = u.origin;
  return `(async () => {
  if (!/(^|\\.)nivel20\\.com$/i.test(location.hostname)) { alert('Sincronizar D&D: abre nivel20.com con tu sesión iniciada y vuelve a pulsar este favorito.'); return; }
  const PANEL = ${JSON.stringify(PANEL)}, ORIGIN = ${JSON.stringify(ORIGIN)}, M = ${JSON.stringify(SYNC_MSG)};
  const w = window.open(PANEL + '?sync=' + Date.now(), 'dnd-panel');
  let readyFn; const ready = new Promise((r) => { readyFn = r; });
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#14101c;color:#f3e9d2;border:2px solid #d6a84a;border-radius:10px;padding:10px 16px;font:14px system-ui;box-shadow:0 6px 24px #000a;max-width:90vw';
  const say = (t) => { bar.textContent = '⚄ ' + t; };
  document.body.append(bar);
  addEventListener('message', (e) => {
    if (e.origin !== ORIGIN || e.source !== w || !e.data) return;
    if (e.data.type === M.ready) readyFn(true);
    if (e.data.type === M.done) { say(e.data.error ? 'El panel no pudo importar: ' + e.data.error : '¡Listo! ' + e.data.count + ' personaje(s) sincronizados. Puedes cerrar esta pestaña.'); setTimeout(() => bar.remove(), 8000); }
  });
  let bundle;
  try { say('Leyendo tus personajes…'); bundle = await (${COLLECT})(say); }
  catch (e) { say(e.message); return; }
  const text = JSON.stringify(bundle);
  const fallback = (why) => { bar.remove(); (${SHOW_BOX})(text, why + ' Copia el texto y pégalo en el panel (botón ⟳ Actualizar).'); };
  if (!w) return fallback('El navegador bloqueó la ventana del panel (permite ventanas emergentes de nivel20.com).');
  say('Enviando ' + bundle.characters.length + ' personaje(s) al panel…');
  const ok = await Promise.race([ready, new Promise((r) => setTimeout(() => r(false), 25000))]);
  if (!ok || w.closed) return fallback('No se pudo conectar con el panel.');
  w.postMessage({ type: M.bundle, bundle }, ORIGIN);
  try { w.focus(); } catch (e) { /* sin foco */ }
})()`;
}

/** Dirección `javascript:` lista para guardar como favorito. */
export const bookmarkletHref = (panelUrl) => 'javascript:' + encodeURIComponent(bookmarkletSource(panelUrl));
