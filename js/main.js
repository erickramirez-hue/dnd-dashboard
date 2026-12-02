import { h, $, clear, toast, modal } from './ui.js';
import { store, ctx, setRenderer, rerender, setMode, syncMode, d20 } from './core.js';
import { VIEWS, go, clearFlash } from './views.js';
import { attachFox } from './model3d.js';
import { fmtMod } from './dice.js';
import { normalizeCharacter } from './rules.js';
import { EXTRACTOR_CODE, SYNC_MSG, isLevel20Origin, bookmarkletHref } from './extractor.js';
import { parseLevel20Text, applyLevel20 } from './level20sync.js';

const NAV = [
  ['inicio', 'Inicio', '⌂'], ['perfil', 'Perfil', '☺'], ['estadisticas', 'Estadísticas', '✦'], ['habilidades', 'Habilidades', '✧'],
  ['combate', 'Combate', '⚔'], ['conjuros', 'Conjuros', '✺'], ['inventario', 'Inventario', '⚱'], ['recursos', 'Recursos', '◈'],
  ['dados', 'Dados', '⚄'], ['historia', 'Historia', '☙'],
];

function readHash() {
  const v = (location.hash.replace(/^#\/?/, '') || 'inicio').split('?')[0];
  ctx.view = VIEWS[v] ? v : 'inicio';
}

function renderChrome() {
  const ch = store.character, st = store.state, p = ch.profile;
  const head = $('#hero-mini');
  clear(head).append(
    h('span', { class: 'mini-portrait' }, p.portrait ? h('img', { src: p.portrait, alt: '' }) : h('span', null, p.name.trim().charAt(0).toUpperCase())),
    h('span', { class: 'mini-txt' }, h('b', null, p.name), h('small', null, `${p.classLine || p.class} · Nv ${p.level}`)),
    h('span', { class: 'mini-hp', title: 'Puntos de golpe' }, `❤ ${st.hp}/${ch.combat.hpMax}`, st.tempHp > 0 ? ` +${st.tempHp}` : ''),
    h('span', { class: 'mini-caret', 'aria-hidden': 'true' }, store.list().length > 1 ? '▾' : ''));
  document.title = `${p.name} · Panel de aventurero`;
  const nav = $('#nav');
  clear(nav).append(...NAV.map(([k, label, ic]) => h('a', { href: `#${k}`, class: 'nav-link' + (ctx.view === k ? ' active' : ''), 'aria-current': ctx.view === k ? 'page' : null }, h('span', { class: 'ic', 'aria-hidden': 'true' }, ic), h('span', { class: 'nl' }, label))));
  $('#btn-settings').classList.toggle('active', ctx.view === 'ajustes');
  syncMode();
}

function render() {
  renderChrome();
  const [title, fn] = VIEWS[ctx.view];
  const main = $('#view');
  clear(main).append(h('h1', { class: 'view-title' }, title), fn());
  main.setAttribute('aria-label', title);
  clearFlash();
  const slot = $('.model-slot', main);
  if (slot) attachFox(slot, { height: +slot.dataset.height || 460 });
}

/** Selector de personajes: cambiar el activo o crear uno nuevo. */
let libraryCache = null;
async function loadLibrary() {
  if (libraryCache) return libraryCache;
  const idx = await (await fetch('data/characters/index.json', { cache: 'no-cache' })).json();
  const items = await Promise.all((idx.characters || []).map(async (e) => {   // en paralelo: más rápido
    try { return { name: e.name, raw: await (await fetch('data/' + e.file, { cache: 'no-cache' })).json() }; }
    catch { return { name: e.name, raw: null }; }
  }));
  libraryCache = { note: idx.note, extractedAt: idx.extractedAt, items };
  return libraryCache;
}

/** Diálogo «Actualizar desde Level20»: el usuario ejecuta un código en SU sesión de Level20 y pega el resultado aquí. */
function level20Import() {
  const ta = h('textarea', { class: 'json', rows: 5, spellcheck: false, placeholder: 'Pega aquí el resultado…', 'aria-label': 'Datos de Level20' });
  const last = store.meta('lastLevel20Sync');
  const copyBtn = btnS('Copiar código', async () => { try { await navigator.clipboard.writeText(EXTRACTOR_CODE); toast('Código copiado', 'good'); } catch { code.style.display = 'block'; code.select(); toast('Selecciona y copia el código', 'warn'); } }, 'btn-gold');
  const code = h('textarea', { class: 'json code', rows: 6, readonly: true, spellcheck: false, 'aria-label': 'Código para la consola de Level20', style: 'display:none' }); code.value = EXTRACTOR_CODE;
  const pasteBtn = btnS('Pegar del portapapeles', async () => { try { ta.value = await navigator.clipboard.readText(); } catch { toast('Tu navegador no permite leer el portapapeles: pega con Ctrl+V', 'warn'); } });
  const results = h('div', { class: 'sync-results', role: 'status' });
  const bmHref = bookmarkletHref(location.origin + location.pathname);
  const bmLink = h('a', { href: bmHref, class: 'btn btn-gold bookmarklet', title: 'Arrastra este botón a tu barra de favoritos', onclick: (e) => { e.preventDefault(); toast('Arrástralo a la barra de favoritos y púlsalo estando en Level20', 'warn'); } }, '⚄ Sincronizar D&D');
  const bmCopy = btnS('Copiar dirección del favorito', async () => { try { await navigator.clipboard.writeText(bmHref); toast('Dirección copiada: pégala como URL de un favorito nuevo', 'good'); } catch { toast('No se pudo copiar', 'warn'); } });
  let dlg;
  const run = () => {
    const parsed = parseLevel20Text(ta.value);
    const rows = applyLevel20(store, parsed, parsed.length === 1);   // una sola ficha: se abre; varias: se mantiene la activa
    store.setMeta('lastLevel20Sync', new Date().toISOString());
    libraryCache = null; rerender();
    return rows;
  };
  dlg = modal({ title: 'Actualizar desde Level20', wide: true, submitText: 'Actualizar mis personajes', cancelText: 'Cerrar',
    body: h('div', { class: 'sync' },
      h('p', null, 'El panel no puede entrar a tu cuenta por sí solo (y no debe: nunca pide contraseñas). Lo haces tú, con tu sesión.'),
      h('h3', null, 'En un clic (recomendado)'),
      h('ol', { class: 'plain' },
        h('li', null, 'Una sola vez: arrastra este botón a tu barra de favoritos. ', bmLink, h('br'), h('small', { class: 'dim' }, 'En el móvil: guarda cualquier página como favorito, edítalo, cambia su nombre a «Sincronizar D&D» y pega como dirección la que copia este botón: '), bmCopy),
        h('li', null, 'Abre ', h('a', { href: 'https://nivel20.com/characters', target: '_blank', rel: 'noopener noreferrer' }, 'Level20 · Mis personajes'), ' con tu sesión iniciada y pulsa el favorito (en Chrome para Android: escribe «Sincronizar D&D» en la barra de direcciones y tócalo).'),
        h('li', null, 'Se abre el panel y tus personajes se actualizan solos. Nada pasa por servidores: los datos van de la pestaña de Level20 a la del panel.')),
      h('h3', null, 'Manual (consola)'),
      h('ol', { class: 'plain' },
        h('li', null, 'Abre ', h('a', { href: 'https://nivel20.com/characters', target: '_blank', rel: 'noopener noreferrer' }, 'Level20 · Mis personajes'), ' e inicia sesión (desde un ordenador).'),
        h('li', null, 'Abre la consola del navegador (F12 → Consola; si te lo pide, escribe «allow pasting»), pega este código y pulsa Enter. Solo lee TUS fichas y te muestra un cuadro para copiarlas.'),
        h('li', null, 'Vuelve aquí, pega el resultado y pulsa «Actualizar».')),
      h('div', { class: 'row-btns' }, copyBtn, pasteBtn), code, ta, results,
      h('p', { class: 'dim' }, last ? `Última actualización desde Level20: ${new Date(last).toLocaleString('es-MX')}.` : 'Aún no has actualizado desde Level20.'),
      h('p', { class: 'dim' }, 'Se añaden los personajes nuevos y se actualizan los existentes sin duplicar; tus PG, usos de recursos e historial se conservan. Todo ocurre en tu navegador.'),
      h('div', { class: 'row-btns' }, btnS('Usar la copia guardada en la biblioteca', () => { dlg.close(); updateFromLibrary(); }))),
    onSubmit: () => {
      const rows = run();
      const ok = rows.filter((r) => r.status !== 'omitido').length;
      toast(`Level20: ${ok} personaje(s) sincronizados${rows.length > ok ? `, ${rows.length - ok} omitido(s)` : ''}`, ok ? 'good' : 'warn');
      results.replaceChildren(h('ul', { class: 'plain' }, rows.map((r) => h('li', null, h('b', null, r.name), ` — ${r.status} (${r.detail})`))));
      return false;   // deja el diálogo abierto mostrando el resultado
    } });
}

/** Botón «Actualizar»: trae la última versión de la ficha activa. Conserva PG, usos e historial. */
async function updateFromLibrary() {
  const btn = $('#btn-update'); btn.disabled = true; btn.classList.add('spin');
  try {
    libraryCache = null;
    let L = null;
    try { L = await loadLibrary(); } catch { /* sin biblioteca (abierto sin servidor) */ }
    const id = store.activeId, hit = L && L.items.find((i) => i.raw && store.findLibrary(i.raw) === id);
    if (hit) {
      const same = JSON.stringify(normalizeCharacter(hit.raw)) === JSON.stringify(store.character);
      if (same) toast(`${hit.raw.profile.name}: ya tienes la versión más reciente de la biblioteca`, 'good');
      else { store.upsertLibrary(hit.raw, true); rerender(); toast(`${hit.raw.profile.name}: ficha actualizada (PG, usos e historial conservados)`, 'good'); }
    } else {
      toast('Esta ficha no está en la biblioteca: actualízala desde tu cuenta de Level20 (⟳)', 'warn');
      level20Import();
    }
  } finally { btn.disabled = false; btn.classList.remove('spin'); }
}

function openSwitcher() {
  let dlg;
  const list = h('ul', { class: 'chars switch' }, store.list().map((c) => h('li', { class: c.id === store.activeId ? 'active' : '' },
    h('button', { type: 'button', class: 'switch-item', 'aria-current': c.id === store.activeId ? 'true' : null, onclick: () => { store.setActive(c.id); dlg.close(); rerender(); toast(`Personaje activo: ${c.name}`); } },
      h('b', null, c.name), h('small', null, ` ${c.cls} · Nv ${c.level}`), c.id === store.activeId && h('span', { class: 'badge gold' }, 'Activo')))));

  const lib = h('div', { class: 'library' }, h('p', { class: 'dim' }, 'Cargando biblioteca…'));
  const fillLibrary = async () => {
    let L;
    try { L = await loadLibrary(); } catch { lib.replaceChildren(h('p', { class: 'dim' }, 'No se pudo leer la biblioteca (¿abierta sin servidor?). Usa «Importar desde Level20».')); return; }
    const rows = L.items.filter((i) => i.raw).map((i) => {
      const have = store.findLibrary(i.raw), p = i.raw.profile;
      const act = (activate) => { const r = store.upsertLibrary(i.raw, activate); toast(`${r.created ? 'Añadido' : 'Actualizado'}: ${p.name}`, 'good'); if (activate) { dlg.close(); rerender(); } else { refresh(); rerender(); } };
      return h('li', { class: 'lib-item' },
        h('span', { class: 'lib-txt' }, h('b', null, p.name), h('small', null, ` ${p.classLine || p.class} · Nv ${p.level} · ${p.species}`)),
        h('span', { class: 'lib-btns' },
          have ? btnS('Actualizar', () => act(false)) : null,
          btnS(have ? 'Abrir' : 'Añadir y abrir', () => (have ? (store.upsertLibrary(i.raw, false), store.setActive(have), dlg.close(), rerender(), toast(`Personaje activo: ${p.name}`)) : act(true)), 'btn-gold')));
    });
    lib.replaceChildren(
      h('ul', { class: 'chars lib' }, rows),
      h('div', { class: 'row-btns' }, btnS('Añadir/actualizar todos', () => { let n = 0; for (const i of L.items) if (i.raw) { store.upsertLibrary(i.raw, false); n++; } toast(`Biblioteca sincronizada (${n})`, 'good'); refresh(); rerender(); })),
      h('p', { class: 'dim' }, `${L.note || ''}${L.extractedAt ? ` Copiadas el ${L.extractedAt}.` : ''} «Actualizar» solo cambia la ficha: tus PG, usos de recursos e historial se conservan.`));
  };
  const refresh = () => { list.replaceChildren(...store.list().map((c) => h('li', { class: c.id === store.activeId ? 'active' : '' },
    h('button', { type: 'button', class: 'switch-item', 'aria-current': c.id === store.activeId ? 'true' : null, onclick: () => { store.setActive(c.id); dlg.close(); rerender(); toast(`Personaje activo: ${c.name}`); } },
      h('b', null, c.name), h('small', null, ` ${c.cls} · Nv ${c.level}`), c.id === store.activeId && h('span', { class: 'badge gold' }, 'Activo'))))); fillLibrary(); };

  const body = h('div', { class: 'switcher' },
    h('h3', null, 'Mis personajes'), list,
    h('h3', null, 'Biblioteca de Level20'), lib,
    h('div', { class: 'row-btns' },
      btnS('Importar desde Level20…', () => { dlg.close(); level20Import(); }),
      btnS('+ Crear o importar otro', () => { dlg.close(); go('ajustes'); })));
  dlg = modal({ title: 'Personajes', body, cancelText: 'Cerrar', wide: true });
  fillLibrary();
}
const btnS = (label, fn, cls = '') => h('button', { type: 'button', class: 'btn sm ' + cls, onclick: fn }, label);

let enterTimer;
/** Anima la entrada de los paneles solo al cambiar de sección (no en cada clic). */
function enter() {
  const v = $('#view'); v.classList.add('enter'); clearTimeout(enterTimer);
  enterTimer = setTimeout(() => v.classList.remove('enter'), 700);
}

async function boot() {
  const main = $('#view');
  let seed = null;
  try {   // personaje por defecto: el que marque la biblioteca (Zyron nivel 9); si no, la ficha base
    const idx = await (await fetch('data/characters/index.json', { cache: 'no-cache' })).json();
    if (idx.default) seed = await (await fetch('data/' + idx.default, { cache: 'no-cache' })).json();
  } catch { /* sin biblioteca */ }
  if (!seed) { try { seed = await (await fetch('data/character.json', { cache: 'no-cache' })).json(); } catch { /* sin semilla: se usa lo guardado */ } }
  let hadStore = false;
  try { hadStore = !!localStorage.getItem('dnd-dashboard-v1'); } catch { /* sin almacenamiento */ }
  try {
    store.init(seed);
    // Migración única: quien ya tenía guardada otra ficha recibe también la del personaje por defecto y se abre.
    if (seed && seed.source && seed.source.level20Id && !store.flag('default-added')) {
      if (!store.findLibrary(seed)) store.upsertLibrary(seed, true);
      store.setFlag('default-added');
    }
    // Migración única por ficha nueva de la biblioteca marcada «autoAdd»: se añade (sin duplicar) y se abre.
    try {
      const idx = await (await fetch('data/characters/index.json', { cache: 'no-cache' })).json();
      for (const f of idx.autoAdd || []) {
        const flag = 'auto-added:' + f;
        if (store.flag(flag)) continue;
        if (!hadStore) { store.setFlag(flag); continue; }   // instalación limpia: ya trae a Zyron; las demás quedan en la biblioteca
        const c = await (await fetch('data/' + f, { cache: 'no-cache' })).json();
        if (!store.findLibrary(c)) store.upsertLibrary(c, true);
        store.setFlag(flag);
      }
    } catch { /* sin biblioteca */ }
  }
  catch (e) {
    clear(main).append(h('section', { class: 'panel' }, h('h2', null, 'No se pudo cargar la ficha'), h('p', null, 'Abre la app desde un servidor web (GitHub Pages o «python3 -m http.server») para que pueda leer data/character.json, o importa un respaldo.'), h('p', { class: 'dim' }, String(e.message))));
    return;
  }
  setRenderer(render);
  $('#btn-settings').addEventListener('click', () => go('ajustes'));
  $('#hero-mini').addEventListener('click', openSwitcher);
  $('#btn-update').addEventListener('click', level20Import);
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  window.addEventListener('hashchange', () => { readHash(); enter(); render(); window.scrollTo(0, 0); });
  window.addEventListener('error', (e) => toast('Error: ' + e.message, 'warn'));
  readHash(); enter(); render();
  listenForLevel20();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión: la app sigue funcionando */ });
  }
}

/** Favorito «Sincronizar D&D»: la pestaña de Level20 abre el panel con ?sync=… y le envía el paquete por postMessage.
    Solo se aceptan mensajes de la ventana que abrió el panel y con origen https://*.nivel20.com. */
function listenForLevel20() {
  const params = new URLSearchParams(location.search);
  if (!params.has('sync')) return;
  history.replaceState(null, '', location.pathname + location.hash);
  const opener = window.opener;
  if (!opener) { toast('Abre el panel desde el favorito «Sincronizar D&D» estando en Level20', 'warn'); return; }
  let handled = false;
  window.addEventListener('message', (e) => {
    if (handled || e.source !== opener || !isLevel20Origin(e.origin) || !e.data || e.data.type !== SYNC_MSG.bundle) return;
    handled = true;
    const reply = (msg) => { try { e.source.postMessage({ type: SYNC_MSG.done, ...msg }, e.origin); } catch { /* pestaña cerrada */ } };
    try {
      const parsed = parseLevel20Text(JSON.stringify(e.data.bundle));
      const rows = applyLevel20(store, parsed, false);
      store.setMeta('lastLevel20Sync', new Date().toISOString());
      libraryCache = null; rerender();
      const ok = rows.filter((r) => r.status !== 'omitido').length;
      toast(`Level20: ${ok} personaje(s) sincronizados${rows.length > ok ? `, ${rows.length - ok} omitido(s)` : ''}`, ok ? 'good' : 'warn');
      modal({ title: 'Sincronizado desde Level20', cancelText: 'Cerrar',
        body: h('div', { class: 'sync-results' }, h('ul', { class: 'plain' }, rows.map((r) => h('li', null, h('b', null, r.name), ` — ${r.status} (${r.detail})`))),
          h('p', { class: 'dim' }, 'Tus PG, usos de recursos e historial se conservaron.')) });
      reply({ count: ok });
    } catch (err) {
      toast(err.message, 'warn');
      reply({ error: err.message });
    }
  });
  try { opener.postMessage({ type: SYNC_MSG.ready }, '*'); } catch { /* sin acceso a la ventana de origen */ }
  toast('Recibiendo personajes de Level20…');
}
boot();
