// Núcleo compartido: estado de la app, tiradas con animación, utilidades de mutación.
import { createStore } from './store.js';
import { rollD20, rollExpr, rollDice, fmtMod } from './dice.js';
import { h, $, clear, toast } from './ui.js';

export const store = createStore();
export const ctx = { view: 'inicio', rollMode: 'normal', openGroups: new Set(['0', '1']), spellFilter: 'all', invFilter: 'all', skillFilter: '', openSpells: new Set(), openInfo: new Set() };

let renderFn = () => {};
export const setRenderer = (fn) => { renderFn = fn; };
export function rerender() {
  const y = window.scrollY;
  renderFn();
  window.scrollTo(0, y);
}

/** Muta el personaje (datos de ficha) y persiste. fn recibe un clon editable. */
export function mutateChar(fn) {
  const c = structuredClone(store.character);
  fn(c);
  store.updateCharacter(c);
  rerender();
}
/** Muta el estado de sesión (PG, usos, condiciones…) y persiste. */
export function mutateState(fn, { render = true } = {}) {
  fn(store.state);
  store.saveState();
  if (render) rerender();
}

const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Render de una tirada ---------- */
const MODE_TXT = { adv: 'Ventaja', dis: 'Desventaja' };

export function rollNode(r, { spin = false } = {}) {
  const wrap = h('div', { class: 'roll' + (r.crit ? ' is-crit' : '') + (r.fumble ? ' is-fumble' : '') });
  const dieEls = [];
  const totalEl = h('div', { class: 'roll-total' }, spin ? '…' : String(r.total));
  const diceRow = h('div', { class: 'roll-dice' });
  const addDie = (val, sides, cls) => {
    const d = h('span', { class: `die d${sides} ${cls || ''}`, 'data-final': val }, spin ? String(1 + Math.floor(Math.random() * sides)) : String(val));
    dieEls.push([d, sides, val]);
    diceRow.append(d);
  };
  if (r.kind === 'd20') {
    r.dice.forEach((v, i) => addDie(v, 20, (r.mode !== 'normal' ? (i === r.used ? 'used' : 'dropped') : 'used') + (i === r.used && v === 20 ? ' nat20' : '') + (i === r.used && v === 1 ? ' nat1' : '')));
    if (r.bonus) diceRow.append(h('span', { class: 'roll-flat' }, fmtMod(r.bonus)));
  } else {
    r.groups.forEach((g) => g.dice.forEach((v) => addDie(v, g.sides, g.sign < 0 ? 'neg' : '')));
    if (r.flat) diceRow.append(h('span', { class: 'roll-flat' }, fmtMod(r.flat)));
  }
  const tags = h('div', { class: 'roll-tags' },
    r.mode && r.mode !== 'normal' && h('span', { class: 'tag ' + r.mode }, MODE_TXT[r.mode]),
    r.crit && h('span', { class: 'tag crit' }, r.kind === 'd20' ? '¡Crítico!' : 'Daño crítico'),
    r.fumble && h('span', { class: 'tag fumble' }, 'Pifia'),
    r.note && h('span', { class: 'tag note' }, r.note));
  wrap.append(h('div', { class: 'roll-label' }, r.label), diceRow, h('div', { class: 'roll-line' }, totalEl, r.formula && h('span', { class: 'roll-formula' }, r.formula)), tags);
  if (spin && !reduced()) {
    wrap.classList.add('spinning');
    const iv = setInterval(() => dieEls.forEach(([el, s]) => { el.textContent = 1 + Math.floor(Math.random() * s); }), 55);
    setTimeout(() => {
      clearInterval(iv);
      dieEls.forEach(([el, , v]) => { el.textContent = v; });
      totalEl.textContent = r.total;
      wrap.classList.remove('spinning'); wrap.classList.add('settled');
    }, 650);
  } else if (spin) {
    dieEls.forEach(([el, , v]) => { el.textContent = v; });
    totalEl.textContent = r.total;
  }
  return wrap;
}

let cardTimer;
function showRollCard(r) {
  const card = $('#roll-card');
  clear(card).append(h('button', { class: 'roll-close', 'aria-label': 'Cerrar', onclick: () => card.classList.remove('show') }, '×'), rollNode(r, { spin: true }));
  card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
  clearTimeout(cardTimer);
  cardTimer = setTimeout(() => card.classList.remove('show'), 7000);
}

export function pushRoll(r, { silent = false } = {}) {
  r.id = Date.now() + Math.random();
  r.t = Date.now();
  const st = store.state;
  st.history.unshift(r);
  if (st.history.length > 100) st.history.length = 100;
  store.saveState();
  if (!silent) showRollCard(r);
  if (ctx.view === 'dados') setTimeout(rerender, 700);
  return r;
}

export function setMode(m) { ctx.rollMode = ctx.rollMode === m ? 'normal' : m; syncMode(); }
export function syncMode() {
  document.querySelectorAll('[data-mode]').forEach((b) => {
    const on = b.dataset.mode === ctx.rollMode;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on);
  });
}

/** Tirada de d20 con el modo global (ventaja/desventaja); lo restablece tras tirar. */
export function d20(label, bonus = 0, { mode, note } = {}) {
  const m = mode ?? ctx.rollMode;
  const r = rollD20(m, bonus);
  r.label = label; r.note = note;
  r.formula = `d20${m === 'adv' ? ' ventaja' : m === 'dis' ? ' desventaja' : ''} ${fmtMod(bonus)}`;
  if (mode === undefined) { ctx.rollMode = 'normal'; syncMode(); }
  return pushRoll(r);
}

/** Tirada de una expresión ("1d8+3"). `crit` duplica los dados (daño crítico). */
export function expr(label, e, { crit = false, note } = {}) {
  const r = rollExpr(e, { critDouble: crit });
  if (!r) { toast(`Expresión inválida: ${e}`, 'warn'); return null; }
  r.label = label; r.formula = e + (crit ? ' (crítico: dados ×2)' : ''); r.note = note;
  return pushRoll(r);
}

/** Tirada libre de un conjunto de dados + modificador. */
export function pool(counts, mod) {
  const groups = []; let total = mod;
  for (const [sides, n] of Object.entries(counts)) {
    if (!n) continue;
    const dice = rollDice(n, +sides);
    total += dice.reduce((a, b) => a + b, 0);
    groups.push({ sides: +sides, sign: 1, dice });
  }
  if (!groups.length) { toast('Elige al menos un dado', 'warn'); return null; }
  const label = Object.entries(counts).filter(([, n]) => n).map(([s, n]) => `${n}d${s}`).join(' + ');
  return pushRoll({ kind: 'expr', groups, flat: mod, total, label: 'Tirada libre', formula: label + (mod ? ` ${fmtMod(mod)}` : '') });
}

/** Registro de texto en el historial (p. ej. lanzar un conjuro). */
export function logNote(text) {
  const st = store.state;
  st.history.unshift({ id: Date.now() + Math.random(), t: Date.now(), kind: 'note', label: text, total: null });
  if (st.history.length > 100) st.history.length = 100;
  store.saveState();
}

export const unitTxt = (cb) => (cb.speedUnit === 'ft' ? `${cb.speed} pies` : `${cb.speed} m`);
export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 8);
