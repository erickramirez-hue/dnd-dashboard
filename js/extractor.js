/* Código que el USUARIO ejecuta en la consola de Level20 con su propia sesión iniciada.
   Qué hace: lee la lista «Mis personajes» y el JSON de cada ficha (la misma vista de datos que ya ve en su cuenta),
   y deja todo en un cuadro de texto para copiarlo y pegarlo en el panel. No lee contraseñas, no guarda nada,
   no envía datos a ningún sitio (solo habla con nivel20.com desde la propia página). */
export const EXTRACTOR_CODE = `(async () => {
  const log = (m) => console.log('[Panel D&D] ' + m);
  const paths = [], seen = new Set();
  let url = '/characters', guard = 0;
  while (url && guard++ < 15) {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok || /sign_in/.test(r.url)) throw new Error('Inicia sesión en Level20 y vuelve a ejecutar el código.');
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
    try { const r = await fetch(p + '.json', { credentials: 'same-origin' }); if (r.ok) characters.push({ path: p, data: await r.json() }); else log('Sin acceso a ' + p); }
    catch (e) { log('Error leyendo ' + p); }
  }
  const text = JSON.stringify({ format: 'dnd-dashboard-level20-bundle', version: 1, extractedAt: new Date().toISOString(), characters });
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:10% 10%;z-index:2147483647;background:#14101c;color:#f3e9d2;border:2px solid #d6a84a;border-radius:12px;padding:16px;font:14px system-ui;display:flex;flex-direction:column;gap:8px;box-shadow:0 10px 40px #000a';
  const ta = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  ta.style.cssText = 'flex:1;background:#0d0a12;color:#f3e9d2;border:1px solid #6b5a2e;border-radius:8px;font:11px monospace';
  const info = document.createElement('div');
  info.textContent = characters.length + ' personaje(s) leídos de tu cuenta. Pulsa «Copiar» y pega el texto en el panel (botón ⟳ Actualizar).';
  const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px';
  const mk = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'padding:8px 14px;border-radius:8px;border:1px solid #d6a84a;background:#2a2036;color:#f3e9d2;cursor:pointer'; b.onclick = f; return b; };
  row.append(mk('Copiar', async () => { ta.select(); try { await navigator.clipboard.writeText(text); info.textContent = '¡Copiado! Vuelve al panel y pega.'; } catch (e) { document.execCommand('copy'); info.textContent = 'Copiado (o usa Ctrl+C con el texto seleccionado).'; } }), mk('Cerrar', () => box.remove()));
  box.append(info, ta, row); document.body.append(box); ta.select();
  try { await navigator.clipboard.writeText(text); info.textContent = '¡Copiado! ' + characters.length + ' personaje(s). Vuelve al panel y pega.'; } catch (e) { /* hace falta pulsar «Copiar» */ }
  return characters.length + ' personaje(s)';
})()`;
