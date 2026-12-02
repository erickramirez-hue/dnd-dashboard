// Vistas de la aplicación. Cada vista devuelve un nodo DOM.
import { h, modal, toast, confirmBox, exportModal } from './ui.js';
import { skillInfo, abilityInfo, rich } from './glossary.js';
import { ABILITIES, ABILITY_NAMES, ABILITY_ABBR, CONDITIONS, derive, cantripDice, slotRows, applyDamage, applyHeal, shortRest, longRest, hdPools, hdLeftOf, hdLeftTotal, hdSpend } from './rules.js';
import { fmtMod, parseExpr, DICE, rollD20 } from './dice.js';
import { store, ctx, rerender, mutateChar, mutateState, d20, expr, pool, rollNode, pushRoll, logNote, unitTxt, setMode, syncMode } from './core.js';
import * as F from './forms.js';
import { hasFoxModel } from './model3d.js';
import { buildCreatePrompt, buildUpdatePrompt, extractJson } from './generator.js';

/* ---------- piezas reutilizables ---------- */
const btn = (txt, onclick, cls = '', attrs = {}) => h('button', { type: 'button', class: 'btn ' + cls, onclick, ...attrs }, txt);
const section = (title, actions, ...kids) => h('section', { class: 'panel' },
  h('header', { class: 'panel-head' }, h('h2', null, title), actions && h('div', { class: 'panel-actions' }, actions)), ...kids);
const stepper = (val, dec, inc, label) => h('div', { class: 'stepper' },
  h('button', { type: 'button', class: 'step', 'aria-label': `Disminuir ${label || ''}`, onclick: dec }, '−'),
  h('span', { class: 'val', 'aria-live': 'polite' }, String(val)),
  h('button', { type: 'button', class: 'step', 'aria-label': `Aumentar ${label || ''}`, onclick: inc }, '+'));
const empty = (t) => h('p', { class: 'empty' }, t);

let flashKey = null;
const flash = (k) => { flashKey = k; };
const flashCls = (k) => { if (flashKey === k) { return ' flash'; } return ''; };
export const clearFlash = () => { flashKey = null; };

function portraitEl(ch, big) {
  const p = ch.profile;
  const el = h('div', { class: 'portrait' + (big ? ' big' : '') });
  const initial = h('span', { class: 'initial', 'aria-hidden': 'true' }, p.name.trim().charAt(0).toUpperCase() || '?');
  if (p.portrait) el.append(h('img', { src: p.portrait, alt: `Retrato de ${p.name}` }));
  else if (/^https:\/\//.test(p.portraitUrl || '')) {
    // Imagen remota (p. ej. Level20): si no carga (sin conexión, bloqueo del entorno) se muestra la inicial.
    const img = h('img', { src: p.portraitUrl, alt: `Retrato de ${p.name}`, referrerpolicy: 'no-referrer', loading: 'lazy' });
    img.addEventListener('error', () => { img.replaceWith(initial); });
    el.append(img);
  } else el.append(initial);
  return el;
}

/* ---------- HP ---------- */
function hpPanel() {
  const ch = store.character, st = store.state, max = ch.combat.hpMax;
  const pct = Math.max(0, Math.min(100, (st.hp / max) * 100));
  const tone = pct > 60 ? 'good' : pct > 30 ? 'mid' : 'low';
  const amt = h('input', { type: 'number', min: 0, class: 'amount', placeholder: 'cant.', inputmode: 'numeric', 'aria-label': 'Cantidad' });
  const val = () => { const n = parseInt(amt.value, 10); if (!(n > 0)) { toast('Escribe una cantidad mayor que 0', 'warn'); return 0; } return n; };
  const dmg = (n) => { if (!n) return; flash('hp'); mutateState((s) => { const r = applyDamage(s.hp, s.tempHp, n); s.hp = r.hp; s.tempHp = r.tempHp; if (r.hp === 0) toast('¡A 0 PG! Tiradas de salvación de muerte.', 'warn'); }); };
  const heal = (n) => { if (!n) return; flash('hp'); mutateState((s) => { const was = s.hp; s.hp = applyHeal(s.hp, max, n); if (was === 0 && s.hp > 0) s.deathSaves = { ok: 0, fail: 0 }; }); };
  return h('div', { class: 'hp-panel' },
    h('div', { class: 'hp-head' },
      h('div', { class: 'hp-num' + flashCls('hp') }, h('b', null, String(st.hp)), h('span', null, ` / ${max}`), st.tempHp > 0 && h('em', { class: 'temp' }, ` +${st.tempHp} temp`)),
      h('div', { class: 'hp-label' }, 'Puntos de golpe')),
    h('div', { class: `hp-bar ${tone}`, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': st.hp, 'aria-label': 'Puntos de golpe' },
      h('div', { class: 'hp-fill', style: `width:${pct}%` }), st.tempHp > 0 && h('div', { class: 'hp-temp', style: `width:${Math.min(100, (st.tempHp / max) * 100)}%` })),
    h('div', { class: 'hp-controls' },
      btn('−5', () => dmg(5), 'sm'), btn('−1', () => dmg(1), 'sm'), amt,
      btn('+1', () => heal(1), 'sm'), btn('+5', () => heal(5), 'sm')),
    h('div', { class: 'hp-actions' },
      btn('Daño', () => { const n = val(); if (n) { dmg(n); } }, 'btn-danger'),
      btn('Curar', () => { const n = val(); if (n) { heal(n); } }, 'btn-heal'),
      btn('PG temp.', () => { const n = val(); if (n) { flash('hp'); mutateState((s) => { s.tempHp = Math.max(s.tempHp, n); }); } }, '', { title: 'Los PG temporales no se acumulan: se conserva el mayor' })));
}

/* ---------- tiradas rápidas ---------- */
export function rollSkill(s, d) { d20(`${s.name} (${ABILITY_ABBR[s.ability]})`, s.total); }
export function rollSave(a, d) { d20(`Salvación de ${ABILITY_NAMES[a]}`, d.saves[a].total); }
export function rollInit(d) { d20('Iniciativa', d.init); }

function spellDice(sp, ch) {
  const dm = sp.damage; if (!dm) return null;
  return dm.cantripScaling && sp.level === 0 ? cantripDice(dm.dice, ch.profile.level) : dm.dice;
}
/** CD y ataque del lanzador que corresponde a un conjuro (multiclase: por clase; si no, los generales). */
export function casterOf(ch, sp) {
  const sc = ch.spellcasting, c = (sc.classes || []).find((x) => x.name === sp.castClass);
  return { dc: c && c.dc != null ? c.dc : sc.dc, attackBonus: c && c.attackBonus != null ? c.attackBonus : sc.attackBonus };
}
function spellAttack(sp, ch) { d20(`${sp.name}: ataque`, casterOf(ch, sp).attackBonus ?? 0); }
function spellDamage(sp, ch, crit = false) {
  const dice = spellDice(sp, ch);
  expr(`${sp.name}: ${crit ? 'daño crítico' : 'daño'}${sp.damage.type ? ` (${sp.damage.type})` : ''}`, dice, { crit });
}
function castSpell(sp) {
  const ch = store.character, st = store.state;
  if (sp.level === 0) { logNote(`Lanza ${sp.name} (truco)`); toast(`${sp.name} lanzado`); return; }
  const rows = slotRows(ch, st).filter((r) => r.level >= sp.level && r.max - r.used > 0);
  if (!rows.length) { toast(`Sin espacios de conjuro de nivel ${sp.level} o superior`, 'warn'); return; }
  const doCast = (lvl) => { flash('slot' + lvl); mutateState((s) => { s.slotsUsed[lvl] = (s.slotsUsed[lvl] || 0) + 1; }); logNote(`Lanza ${sp.name} con espacio de nivel ${lvl}`); toast(`${sp.name}: gasta un espacio de nivel ${lvl}`); };
  if (rows.length === 1) return doCast(rows[0].level);
  modal({ title: `Lanzar ${sp.name}`, submitText: 'Lanzar', fields: [{ name: 'lvl', label: 'Espacio a gastar', type: 'select', value: rows[0].level, options: rows.map((r) => [r.level, `Nivel ${r.level} (${r.max - r.used}/${r.max} disponibles)`]) }], onSubmit: (v) => doCast(+v.lvl) });
}

/* ---------- MODELO 3D ---------- */
function modelPanel(ch) {
  if (!hasFoxModel(ch)) return null;
  const s = section('Modelo 3D', null, h('div', { class: 'model-slot', 'data-height': window.innerWidth < 600 ? 360 : 460 }),
    h('p', { class: 'dim model-hint' }, 'Arrastra para girarlo. El zorro forajido lanza cartas de magia roja, azul, amarilla y verde.'));
  s.classList.add('model-panel');
  return s;
}

/* ---------- INICIO ---------- */
export function viewInicio() {
  const ch = store.character, st = store.state, d = derive(ch), p = ch.profile;
  const tile = (lab, val, sub, onclick) => h(onclick ? 'button' : 'div', { class: 'tile', type: onclick ? 'button' : null, onclick }, h('span', { class: 'tile-lab' }, lab), h('span', { class: 'tile-val' }, val), sub && h('span', { class: 'tile-sub' }, sub));
  const slots = slotRows(ch, st);
  const quick = [h('button', { class: 'chip-roll', onclick: () => rollInit(d) }, 'Iniciativa ', h('b', null, fmtMod(d.init)))];
  ABILITIES.forEach((a) => quick.push(h('button', { class: 'chip-roll', onclick: () => rollSave(a, d), title: `Salvación de ${ABILITY_NAMES[a]}` }, `Salv. ${ABILITY_ABBR[a]} `, h('b', null, fmtMod(d.saves[a].total)))));
  d.skills.filter((s) => s.prof > 0).forEach((s) => quick.push(h('button', { class: 'chip-roll prof', onclick: () => rollSkill(s, d) }, s.name + ' ', h('b', null, fmtMod(s.total)))));
  const spells = (ch.spellcasting?.spells || []).filter((s) => s.level === 0 || s.status === 'prepared' || s.status === 'known').slice(0, 8);
  const resCards = ch.resources.map((r) => resourceRow(r, true));
  return h('div', { class: 'grid inicio' },
    h('section', { class: 'panel hero' },
      portraitEl(ch, true),
      h('div', { class: 'hero-info' },
        h('h2', { class: 'hero-name' }, p.name),
        h('p', { class: 'hero-sub' }, `${p.species} · ${p.classLine || p.class}${p.subclass ? ` (${p.subclass})` : ''} · Nivel ${p.level}`),
        h('p', { class: 'hero-sub dim' }, [p.background, p.alignment].filter(Boolean).join(' · ')),
        h('div', { class: 'hero-actions' }, btn('Descanso corto', shortRestDialog), btn('Descanso largo', longRestDialog, 'btn-gold')))),
    h('section', { class: 'panel tiles-panel' },
      h('div', { class: 'tiles' },
        tile('Clase de armadura', String(ch.combat.ac), null),
        tile('Iniciativa', fmtMod(d.init), 'Tirar', () => rollInit(d)),
        tile('Velocidad', unitTxt(ch.combat), null),
        tile('Competencia', fmtMod(d.pb), null),
        ch.spellcasting && tile('CD conjuros', String(ch.spellcasting.dc ?? '—'), `Ataque ${fmtMod(ch.spellcasting.attackBonus ?? 0)}`))),
    section('Vitalidad', null, hpPanel(), st.hp === 0 && deathPanel()),
    section('Tiradas rápidas', btn('Dados', () => go('dados'), 'sm'), h('div', { class: 'chips' }, quick)),
    ch.spellcasting && section('Conjuros', btn('Ver todos', () => go('conjuros'), 'sm'),
      slots.length ? h('div', { class: 'slot-line' }, slots.map(slotRowEl)) : null,
      spells.length ? h('ul', { class: 'quick-list' }, spells.map((sp) => h('li', null,
        h('span', { class: 'ql-name' }, sp.name, h('small', null, sp.level === 0 ? ' · truco' : ` · nivel ${sp.level}`)),
        h('span', { class: 'ql-btns' },
          sp.damage?.attack && btn('Atq', () => spellAttack(sp, ch), 'sm'),
          sp.damage?.dice && btn('Daño', () => spellDamage(sp, ch), 'sm'),
          sp.level > 0 && btn('Lanzar', () => castSpell(sp), 'sm btn-gold'),
          sp.level === 0 && !sp.damage && btn('Lanzar', () => castSpell(sp), 'sm btn-gold'))))) : empty('Sin conjuros todavía. Añádelos en la sección Conjuros.')),
    resCards.length ? section('Recursos', btn('Gestionar', () => go('recursos'), 'sm'), resCards) : null,
    modelPanel(ch));
}

/* ---------- PERFIL ---------- */
export function viewPerfil() {
  const ch = store.character, p = ch.profile;
  const row = (k, v) => h('div', { class: 'kv' }, h('dt', null, k), h('dd', null, v ?? h('em', { class: 'pending' }, 'Pendiente')));
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => uploadPortrait(e.target.files[0]) });
  return h('div', { class: 'grid' },
    modelPanel(ch),
    section('Perfil', btn('Editar', F.editProfile, 'sm'),
      h('div', { class: 'profile-top' },
        h('div', { class: 'portrait-wrap' }, portraitEl(ch, true), file,
          btn('Cambiar retrato', () => file.click(), 'sm'), p.portrait && btn('Quitar', () => mutateChar((c) => { c.profile.portrait = null; }), 'sm')),
        h('dl', { class: 'kvs' },
          row('Nombre', p.name), row('Especie', p.species), row('Clase', p.classLine || p.class), row('Subclase', p.subclass),
          row('Nivel', String(p.level)), row('Trasfondo', p.background), row('Alineamiento', p.alignment),
          row('Experiencia', p.xp == null ? null : `${p.xp} PX`), row('Campaña', p.campaign), row('Edición', p.edition)))),
    section('Subir de nivel', null, h('p', null, 'Aplica los cambios automáticos (competencia, dados de golpe, PG máximos y, en lanzadores completos, espacios de conjuro). Los rasgos y conjuros nuevos los añades tú.'),
      h('div', { class: 'row-btns' }, btn('Subir de nivel…', () => F.levelUpDialog(), 'btn-gold', { disabled: p.level >= 20 }), btn('Ir a nivel 20', () => F.levelUpDialog(20), '', { disabled: p.level >= 20 }))),
    ch.pending.length ? section('Datos pendientes', null, h('ul', { class: 'pending-list' }, ch.pending.map((x) => h('li', null, x))), h('p', { class: 'dim' }, 'No aparecían en la ficha de origen. Complétalos desde las secciones o con «Editar».')) : null);
}

function uploadPortrait(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 480 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      mutateChar((c) => { c.profile.portrait = cv.toDataURL('image/jpeg', 0.82); });
    };
    img.onerror = () => toast('No se pudo leer la imagen', 'warn');
    img.src = r.result;
  };
  r.readAsDataURL(file);
}

/* ---------- ESTADÍSTICAS ---------- */
export function viewEstadisticas() {
  const ch = store.character, d = derive(ch);
  return h('div', { class: 'grid' }, section('Características', btn('Editar', F.editAbilities, 'sm'),
    h('div', { class: 'ability-grid' }, ABILITIES.map((a) => {
      const sc = ch.abilities[a], pct = Math.min(100, (sc / 20) * 100), sv = d.saves[a];
      return h('article', { class: 'ability' + (ctx.openInfo.has('a:' + a) ? ' open' : '') },
        h('h3', null, h('button', { type: 'button', class: 'ab-toggle', 'aria-expanded': String(ctx.openInfo.has('a:' + a)), title: 'Toca para ver qué hace', onclick: (e) => { const art = e.currentTarget.closest('.ability'), on = art.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(on)); on ? ctx.openInfo.add('a:' + a) : ctx.openInfo.delete('a:' + a); } }, ABILITY_NAMES[a], h('span', { class: 'chev', 'aria-hidden': 'true' }, ' ▾'))),
        h('div', { class: 'info-pop' }, h('p', null, abilityInfo(a) || ''), h('p', { class: 'calc' }, `Mod. ${fmtMod(d.mods[a])} = (${sc} − 10) ÷ 2, redondeado hacia abajo.`)),
        h('div', { class: 'ab-mod' }, fmtMod(d.mods[a])),
        h('div', { class: 'ab-score' }, String(sc)),
        h('div', { class: 'meter', role: 'img', 'aria-label': `${ABILITY_NAMES[a]} ${sc} de 20` }, h('div', { class: 'meter-fill', style: `width:${pct}%` })),
        h('div', { class: 'ab-save' }, h('span', { class: 'prof-dot' + (sv.prof ? ' on' : ''), title: sv.prof ? 'Competente' : 'Sin competencia' }), h('span', null, `Salvación ${fmtMod(sv.total)}`)),
        h('div', { class: 'ab-btns' }, btn('Prueba', () => d20(`Prueba de ${ABILITY_NAMES[a]}`, d.mods[a]), 'sm'), btn('Salvación', () => rollSave(a, d), 'sm btn-gold')));
    }))));
}

/* ---------- HABILIDADES ---------- */
export function viewHabilidades() {
  const ch = store.character, d = derive(ch);
  const q = h('input', { type: 'search', class: 'search', placeholder: 'Filtrar habilidades…', value: ctx.skillFilter, 'aria-label': 'Filtrar habilidades', oninput: (e) => { ctx.skillFilter = e.target.value; list.replaceChildren(...rows()); } });
  const rows = () => d.skills.filter((s) => s.name.toLowerCase().includes(ctx.skillFilter.toLowerCase())).map((s) => {
    const key = 's:' + s.name, info = skillInfo(s.name), open = ctx.openInfo.has(key);
    const extra = s.extra ? ` ${fmtMod(s.extra)} (bono extra)` : '';
    const li = h('li', { class: 'skill' + (s.prof ? ' is-prof' : '') + (open ? ' open' : '') },
      h('span', { class: 'prof-dot' + (s.prof ? ' on' : '') + (s.prof === 2 ? ' expert' : ''), title: s.prof === 2 ? 'Pericia' : s.prof ? 'Competente' : 'Sin competencia' }),
      h('button', { type: 'button', class: 'sk-name sk-toggle', 'aria-expanded': String(open), title: 'Toca para ver qué hace' },
        s.name, h('small', null, ` ${ABILITY_ABBR[s.ability]}${s.prof === 2 ? ' · pericia' : s.prof ? ' · competente' : ''}`), h('span', { class: 'chev', 'aria-hidden': 'true' }, '▾')),
      h('span', { class: 'sk-mod' }, fmtMod(s.total)),
      btn('Tirar', () => rollSkill(s, d), 'sm btn-gold', { 'aria-label': `Tirar ${s.name}` }),
      h('div', { class: 'info-pop', role: 'region', 'aria-label': `Qué hace ${s.name}` },
        info ? [h('p', null, h('strong', null, `${s.name} (${info[0]}). `), info[1]), h('p', { class: 'dim' }, 'Ejemplos: ' + info[2])]
             : h('p', null, 'Habilidad personalizada: no hay una explicación estándar guardada.'),
        h('p', { class: 'calc' }, `Tu bono: ${fmtMod(s.total)} = mod. ${ABILITY_ABBR[s.ability]} ${fmtMod(s.mod)}${s.prof ? ` + competencia ${fmtMod(d.pb * s.prof)}${s.prof === 2 ? ' (pericia)' : ''}` : ''}${extra}.`)));
    li.querySelector('.sk-toggle').addEventListener('click', (e) => { const on = li.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(on)); on ? ctx.openInfo.add(key) : ctx.openInfo.delete(key); });
    return li;
  });
  const list = h('ul', { class: 'skills' }, rows());
  return h('div', { class: 'grid' }, section('Habilidades', btn('Editar competencias', F.editSkills, 'sm'), q, list,
    h('p', { class: 'dim' }, 'Ventaja/desventaja: actívala arriba antes de tirar.')));
}

/* ---------- COMBATE ---------- */
function deathPanel() {
  const st = store.state;
  const pips = (n, kind) => h('span', { class: 'pips' }, [0, 1, 2].map((i) => h('span', { class: `pip ${kind}` + (i < n ? ' on' : '') })));
  return h('div', { class: 'death' },
    h('h3', null, 'Salvaciones de muerte'),
    h('div', { class: 'death-row' }, h('span', null, 'Éxitos'), pips(st.deathSaves.ok, 'ok'), h('span', null, 'Fallos'), pips(st.deathSaves.fail, 'fail')),
    h('div', { class: 'death-btns' }, btn('Tirar salvación', () => {
      const r = d20('Salvación de muerte', 0, { mode: 'normal' });
      mutateState((s) => {
        if (r.natural === 20) { s.hp = 1; s.deathSaves = { ok: 0, fail: 0 }; toast('¡20 natural! Recuperas 1 PG', 'good'); }
        else if (r.natural === 1) s.deathSaves.fail = Math.min(3, s.deathSaves.fail + 2);
        else if (r.natural >= 10) s.deathSaves.ok = Math.min(3, s.deathSaves.ok + 1);
        else s.deathSaves.fail = Math.min(3, s.deathSaves.fail + 1);
        if (s.hp === 0 && s.deathSaves.ok >= 3) toast('Estabilizado', 'good');
        if (s.deathSaves.fail >= 3) toast('Tres fallos: el personaje muere', 'warn');
      });
    }, 'btn-gold'), btn('Reiniciar', () => mutateState((s) => { s.deathSaves = { ok: 0, fail: 0 }; }), 'sm')));
}

function hdLabel(ch, st) {
  const pools = hdPools(ch);
  return pools.map((p) => `${hdLeftOf(ch, st, p.die)}/${p.total} d${p.die}`).join(' + ');
}
function hitDiceBlock() {
  const ch = store.character, st = store.state;
  return h('div', { class: 'hitdice' },
    h('span', null, `Dados de golpe: ${hdLabel(ch, st)}`),
    h('span', { class: 'hd-btns' }, hdPools(ch).map((p) => btn(hdPools(ch).length > 1 ? `Gastar d${p.die}` : 'Gastar uno', () => spendHitDie(p.die), 'sm', { disabled: hdLeftOf(ch, st, p.die) <= 0 }))));
}
function spendHitDie(die, onDone) {
  const ch = store.character, st = store.state, cb = ch.combat, d = derive(ch);
  die = die || cb.hitDie;
  if (hdLeftOf(ch, st, die) <= 0) return toast(`No quedan dados de golpe d${die}`, 'warn');
  const r = expr(`Dado de golpe (d${die}${fmtMod(d.mods.con)})`, `1d${die}`, { note: 'Curación = dado + mod. CON (mín. 0)' });
  const heal = Math.max(0, r.total + d.mods.con);
  mutateState((s) => { hdSpend(ch, s, die); const was = s.hp; s.hp = applyHeal(s.hp, cb.hpMax, heal); if (was === 0 && s.hp > 0) s.deathSaves = { ok: 0, fail: 0 }; }, { render: !onDone });
  toast(`Curas ${heal} PG`, 'good');
  onDone && onDone(heal);
}

export function viewCombate() {
  const ch = store.character, st = store.state, d = derive(ch), cb = ch.combat;
  const weapons = ch.inventory.filter((i) => i.attack);
  const sAtk = (ch.spellcasting?.spells || []).filter((s) => s.damage && (s.damage.attack || s.damage.save));
  return h('div', { class: 'grid' },
    section('Puntos de golpe', null, hpPanel(), st.hp === 0 && deathPanel(), hitDiceBlock()),
    section('Defensa y movimiento', btn('Editar', F.editCombat, 'sm'),
      h('div', { class: 'tiles' },
        h('div', { class: 'tile' }, h('span', { class: 'tile-lab' }, 'Clase de armadura'), h('span', { class: 'tile-val' }, String(cb.ac))),
        h('button', { class: 'tile', type: 'button', onclick: () => rollInit(d) }, h('span', { class: 'tile-lab' }, 'Iniciativa'), h('span', { class: 'tile-val' }, fmtMod(d.init)), h('span', { class: 'tile-sub' }, 'Tirar')),
        h('div', { class: 'tile' }, h('span', { class: 'tile-lab' }, 'Velocidad'), h('span', { class: 'tile-val' }, unitTxt(cb))),
        h('div', { class: 'tile' }, h('span', { class: 'tile-lab' }, 'Competencia'), h('span', { class: 'tile-val' }, fmtMod(d.pb))))),
    section('Ataques', null,
      weapons.length || sAtk.length ? h('ul', { class: 'attacks' },
        weapons.map((w) => h('li', null, h('div', { class: 'atk-name' }, w.name, w.equipped && h('span', { class: 'badge' }, 'Equipada'), h('small', null, `${fmtMod(w.attack.bonus)} · ${w.attack.damage} ${w.attack.damageType || ''}`)),
          h('div', { class: 'atk-btns' }, btn('Ataque', () => d20(`${w.name}: ataque`, w.attack.bonus), 'sm'), btn('Daño', () => expr(`${w.name}: daño`, w.attack.damage), 'sm'), btn('Crítico', () => expr(`${w.name}: daño crítico`, w.attack.damage, { crit: true }), 'sm btn-danger')))),
        sAtk.map((sp) => h('li', null, h('div', { class: 'atk-name' }, sp.name, h('small', null, sp.damage.attack ? `Ataque ${fmtMod(casterOf(ch, sp).attackBonus ?? 0)}` : `TS ${(sp.damage.save || '').toUpperCase()} CD ${casterOf(ch, sp).dc ?? '—'}`, ` · ${spellDice(sp, ch)} ${sp.damage.type || ''}`)),
          h('div', { class: 'atk-btns' }, sp.damage.attack && btn('Ataque', () => spellAttack(sp, ch), 'sm'), btn('Daño', () => spellDamage(sp, ch), 'sm'), btn('Crítico', () => spellDamage(sp, ch, true), 'sm btn-danger'))))) : empty('Sin ataques. En Inventario añade un arma con bonificador y daño; los conjuros con daño aparecen aquí.')),
    section('Condiciones', null,
      h('div', { class: 'chips' }, CONDITIONS.map((c) => h('button', { type: 'button', class: 'chip cond' + (st.conditions.includes(c) ? ' on' : ''), 'aria-pressed': st.conditions.includes(c), onclick: () => mutateState((s) => { s.conditions = s.conditions.includes(c) ? s.conditions.filter((x) => x !== c) : [...s.conditions, c]; }) }, c))),
      h('div', { class: 'exh' }, h('span', null, 'Cansancio'), stepper(st.exhaustion, () => mutateState((s) => { s.exhaustion = Math.max(0, s.exhaustion - 1); }), () => mutateState((s) => { s.exhaustion = Math.min(6, s.exhaustion + 1); }), 'cansancio'))),
    section('Competencias', btn('Editar', F.editCombat, 'sm'), cb.proficiencies.length ? h('ul', { class: 'plain' }, cb.proficiencies.map((x) => h('li', null, x))) : empty('Sin competencias registradas.')));
}

/* ---------- CONJUROS ---------- */
function slotRowEl(r) {
  return h('div', { class: 'slot-row' }, h('span', { class: 'slot-lab' }, `Nv. ${r.level}`),
    h('span', { class: 'pips' }, Array.from({ length: r.max }, (_, i) => {
      const full = i < r.max - r.used;
      return h('button', { type: 'button', class: 'pip gem' + (full ? ' on' : '') + flashCls('slot' + r.level), 'aria-label': `Espacio nivel ${r.level} ${full ? 'disponible' : 'gastado'}`, onclick: () => { flash('slot' + r.level); mutateState((s) => { const u = s.slotsUsed[r.level] || 0; s.slotsUsed[r.level] = full ? Math.min(r.max, u + 1) : Math.max(0, u - 1); }); } });
    })), h('span', { class: 'slot-count' }, `${r.max - r.used}/${r.max}`));
}

export function viewConjuros() {
  const ch = store.character, st = store.state, sc = ch.spellcasting;
  if (!sc) return h('div', { class: 'grid' }, section('Conjuros', btn('Activar lanzamiento', F.editSpellcasting, 'sm'), empty('Este personaje no tiene lanzamiento de conjuros configurado.')));
  const filters = [['all', 'Todos'], ['prepared', 'Preparados'], ['known', 'Conocidos'], ['class', 'De clase'], ['other', 'Otras fuentes']];
  const match = (s) => ctx.spellFilter === 'all' || (ctx.spellFilter === 'prepared' && s.status === 'prepared') || (ctx.spellFilter === 'known' && s.status !== 'prepared') || (ctx.spellFilter === 'class' && s.category === 'class') || (ctx.spellFilter === 'other' && s.category !== 'class');
  const list = sc.spells.filter(match);
  const levels = [...new Set(list.map((s) => s.level))].sort((a, b) => a - b);
  const nPrep = sc.spells.filter((s) => s.status === 'prepared' && s.level > 0 && !s.alwaysPrepared).length, nAlways = sc.spells.filter((s) => s.alwaysPrepared && s.level > 0).length, nCan = sc.spells.filter((s) => s.level === 0).length;
  return h('div', { class: 'grid' },
    section('Magia', btn('Editar', F.editSpellcasting, 'sm'),
      h('div', { class: 'tiles' },
        h('div', { class: 'tile' }, h('span', { class: 'tile-lab' }, 'Característica'), h('span', { class: 'tile-val' }, ABILITY_ABBR[sc.ability])),
        h('div', { class: 'tile' }, h('span', { class: 'tile-lab' }, 'CD salvación'), h('span', { class: 'tile-val' }, String(sc.dc ?? '—'))),
        h('button', { class: 'tile', type: 'button', onclick: () => d20('Ataque de conjuro', sc.attackBonus ?? 0) }, h('span', { class: 'tile-lab' }, 'Ataque'), h('span', { class: 'tile-val' }, fmtMod(sc.attackBonus ?? 0)), h('span', { class: 'tile-sub' }, 'Tirar')),
        h('div', { class: 'tile' }, h('span', { class: 'tile-lab' }, 'Preparados'), h('span', { class: 'tile-val' }, `${nPrep}${sc.preparedLimit != null ? '/' + sc.preparedLimit : ''}`, nAlways ? h('span', { class: 'tile-sub' }, `+${nAlways} siempre`) : null)),
        h('div', { class: 'tile' }, h('span', { class: 'tile-lab' }, 'Trucos'), h('span', { class: 'tile-val' }, `${nCan}${sc.cantripsLimit != null ? '/' + sc.cantripsLimit : ''}`))),
      (sc.classes || []).length > 1 ? h('p', { class: 'dim class-casters' }, 'Por clase: ', sc.classes.map((c) => `${c.name} — CD ${c.dc ?? '—'}, ataque ${fmtMod(c.attackBonus ?? 0)}${c.ability ? ' (' + ABILITY_ABBR[c.ability] + ')' : ''}`).join(' · ')) : null,
      slotRows(ch, st).length ? h('div', { class: 'slots' }, h('h3', null, 'Espacios de conjuro'), slotRows(ch, st).map(slotRowEl)) : null),
    section('Listado', btn('+ Añadir conjuro', () => F.spellForm(), 'sm btn-gold'),
      h('div', { class: 'chips' }, filters.map(([k, l]) => h('button', { type: 'button', class: 'chip' + (ctx.spellFilter === k ? ' on' : ''), onclick: () => { ctx.spellFilter = k; rerender(); } }, l))),
      levels.length ? levels.map((lv) => {
        const items = list.filter((s) => s.level === lv);
        const det = h('details', { class: 'spell-group', open: ctx.openGroups.has(String(lv)) },
          h('summary', null, lv === 0 ? 'Trucos' : `Nivel ${lv}`, h('span', { class: 'count' }, String(items.length))),
          items.map((sp) => spellCard(sp, ch)));
        det.addEventListener('toggle', () => { det.open ? ctx.openGroups.add(String(lv)) : ctx.openGroups.delete(String(lv)); });
        return det;
      }) : empty(sc.spells.length ? 'Ningún conjuro coincide con el filtro.' : 'Aún no hay conjuros. Añade los de tu clase con «+ Añadir conjuro».')));
}

function spellCard(sp, ch) {
  const srcTxt = { class: 'Clase', feat: 'Dote', species: 'Especie', item: 'Objeto', other: 'Otra fuente' }[sp.category] || 'Otra fuente';
  const dice = spellDice(sp, ch), key = `${sp.level}:${sp.name}`;
  const meta = [['Escuela', sp.school], ['Lanzamiento', sp.castingTime], ['Alcance', sp.range], ['Componentes', sp.components], ['Duración', sp.duration]];
  const quick = [sp.castingTime, sp.range, sp.damage?.dice ? `${dice} ${sp.damage.type || ''}`.trim() : null].filter(Boolean).join(' · ');
  const det = h('details', { class: 'spell', open: ctx.openSpells.has(key) },
    h('summary', null,
      h('span', { class: 'sp-title' }, h('h4', null, sp.name), quick && h('small', { class: 'dim' }, quick)),
      h('span', { class: 'badges' },
        h('span', { class: 'badge' }, sp.level === 0 ? 'Truco' : `Nv. ${sp.level}`),
        sp.status === 'prepared' && h('span', { class: 'badge gold' }, sp.alwaysPrepared ? 'Siempre' : 'Preparado'),
        sp.ritual && h('span', { class: 'badge' }, 'Ritual'),
        h('span', { class: 'chev', 'aria-hidden': 'true' }, '▾'))),
    h('div', { class: 'spell-body' },
      sp.description ? [rich(sp.description), /…\s*$/.test(sp.description) ? h('p', { class: 'dim' }, 'Texto resumido: el original completo está en tu libro de reglas o en Level20.') : null]
                     : h('p', { class: 'dim' }, 'Sin descripción guardada. Añádela con «Editar».'),
      h('dl', { class: 'spell-meta' }, meta.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v || h('em', { class: 'pending' }, 'Pendiente'))))),
      h('p', { class: 'dim' }, srcTxt + (sp.source ? ` · ${sp.source}` : '') + (sp.castClass ? ` · lanza como ${sp.castClass}` : '')),
      h('div', { class: 'spell-btns' },
        (sp.level > 0 || !sp.damage) && btn(sp.level > 0 ? 'Lanzar (gasta espacio)' : 'Lanzar', () => castSpell(sp), 'sm btn-gold'),
        sp.damage?.attack && btn('Ataque', () => spellAttack(sp, ch), 'sm'),
        sp.damage?.dice && btn(`Daño ${dice}`, () => spellDamage(sp, ch), 'sm'),
        sp.damage?.dice && btn('Crítico', () => spellDamage(sp, ch, true), 'sm btn-danger'),
        sp.level > 0 && !sp.alwaysPrepared && btn(sp.status === 'prepared' ? 'Despreparar' : 'Preparar', () => mutateChar((c) => { const x = c.spellcasting.spells.find((y) => y.name === sp.name && y.level === sp.level); x.status = x.status === 'prepared' ? 'known' : 'prepared'; }), 'sm'),
        btn('Editar', () => F.spellForm(sp), 'sm'),
        btn('Borrar', () => confirmBox('Borrar conjuro', `¿Quitar «${sp.name}» de la lista?`, 'Borrar', () => mutateChar((c) => { c.spellcasting.spells = c.spellcasting.spells.filter((y) => !(y.name === sp.name && y.level === sp.level)); })), 'sm btn-danger'))));
  det.addEventListener('toggle', () => { det.open ? ctx.openSpells.add(key) : ctx.openSpells.delete(key); });
  return det;
}

/* ---------- INVENTARIO ---------- */
export function viewInventario() {
  const ch = store.character;
  const types = [['all', 'Todo'], ['equipped', 'Equipado'], ['weapon', 'Armas'], ['armor', 'Armaduras'], ['magic', 'Mágicos'], ['tool', 'Herramientas'], ['gear', 'Equipo'], ['consumable', 'Consumibles']];
  const items = ch.inventory.filter((i) => ctx.invFilter === 'all' || (ctx.invFilter === 'equipped' ? i.equipped : i.type === ctx.invFilter));
  const wt = ch.inventory.reduce((a, i) => a + (i.weight ? i.weight * i.qty : 0), 0);
  const unknownW = ch.inventory.filter((i) => i.weight == null).length;
  const coin = (k, lab) => h('label', { class: 'coin' }, h('span', null, lab), h('input', { type: 'number', min: 0, value: ch.currency[k] || 0, 'aria-label': lab, onchange: (e) => mutateChar((c) => { c.currency[k] = Math.max(0, parseInt(e.target.value, 10) || 0); }) }));
  return h('div', { class: 'grid' },
    section('Inventario', btn('+ Añadir objeto', () => F.itemForm(), 'sm btn-gold'),
      h('div', { class: 'chips' }, types.map(([k, l]) => h('button', { type: 'button', class: 'chip' + (ctx.invFilter === k ? ' on' : ''), onclick: () => { ctx.invFilter = k; rerender(); } }, l))),
      items.length ? h('ul', { class: 'items' }, items.map((it) => h('li', { class: 'item' + (it.equipped ? ' equipped' : '') },
        h('div', { class: 'it-main' },
          h('div', { class: 'it-name' }, it.name, h('span', { class: 'badge dim' }, F.itemTypeName(it.type)), it.equipped && h('span', { class: 'badge gold' }, 'Equipado')),
          h('div', { class: 'it-meta' }, it.weight != null ? `${it.weight} lb c/u` : 'Peso: pendiente', it.attack && ` · ${fmtMod(it.attack.bonus)} · ${it.attack.damage} ${it.attack.damageType || ''}`),
          it.desc && h('p', { class: 'it-desc' }, it.desc)),
        h('div', { class: 'it-ctl' },
          stepper(it.qty, () => mutateChar((c) => { const x = c.inventory.find((y) => y.id === it.id); x.qty = Math.max(0, x.qty - 1); }), () => mutateChar((c) => { c.inventory.find((y) => y.id === it.id).qty += 1; }), it.name),
          btn(it.equipped ? 'Desequipar' : 'Equipar', () => mutateChar((c) => { const x = c.inventory.find((y) => y.id === it.id); x.equipped = !x.equipped; }), 'sm'),
          btn('Editar', () => F.itemForm(it), 'sm'),
          btn('Borrar', () => confirmBox('Borrar objeto', `¿Quitar «${it.name}» del inventario?`, 'Borrar', () => mutateChar((c) => { c.inventory = c.inventory.filter((y) => y.id !== it.id); })), 'sm btn-danger'))))) : empty('No hay objetos en esta categoría.'),
      h('p', { class: 'dim' }, `Peso conocido: ${wt} lb${unknownW ? ` (${unknownW} objeto(s) sin peso)` : ''}. Al equipar una armadura, ajusta tu CA en Combate → Editar.`)),
    section('Monedas', null, h('div', { class: 'coins' }, coin('pp', 'PP'), coin('gp', 'PO'), coin('ep', 'PE'), coin('sp', 'PL'), coin('cp', 'PC'))));
}

/* ---------- RECURSOS ---------- */
const RECH = { short: 'Descanso corto o largo', long: 'Descanso largo', manual: 'Manual' };
function resourceRow(r, compact) {
  const st = store.state, used = Math.min(st.resUsed[r.id] || 0, r.max), left = r.max - used;
  const setUsed = (n) => { flash('res' + r.id); mutateState((s) => { s.resUsed[r.id] = Math.max(0, Math.min(r.max, n)); }); };
  return h('div', { class: 'resource' },
    h('div', { class: 'res-main' }, h('b', null, r.name), !compact && h('small', null, RECH[r.recharge]), !compact && r.desc && h('p', { class: 'dim' }, r.desc)),
    h('span', { class: 'pips' }, Array.from({ length: r.max }, (_, i) => h('button', { type: 'button', class: 'pip gem' + (i < left ? ' on' : '') + flashCls('res' + r.id), 'aria-label': `${r.name}: uso ${i + 1} ${i < left ? 'disponible' : 'gastado'}`, onclick: () => setUsed(i < left ? used + 1 : used - 1) }))),
    h('span', { class: 'slot-count' }, `${left}/${r.max}`),
    !compact && h('div', { class: 'res-btns' }, btn('Gastar', () => setUsed(used + 1), 'sm', { disabled: left <= 0 }), btn('Recuperar', () => setUsed(used - 1), 'sm', { disabled: used <= 0 }), btn('Editar', () => F.resourceForm(r), 'sm'),
      btn('Borrar', () => confirmBox('Borrar recurso', `¿Quitar «${r.name}»?`, 'Borrar', () => mutateChar((c) => { c.resources = c.resources.filter((y) => y.id !== r.id); })), 'sm btn-danger')));
}

export function viewRecursos() {
  const ch = store.character, st = store.state;
  const rows = slotRows(ch, st);
  return h('div', { class: 'grid' },
    section('Descansos', null, h('div', { class: 'rest-btns' }, btn('Descanso corto', shortRestDialog), btn('Descanso largo', longRestDialog, 'btn-gold')),
      h('p', { class: 'dim' }, 'Corto: gastas dados de golpe y recuperas los recursos de descanso corto. Largo: PG al máximo, mitad de dados de golpe, espacios de conjuro y recursos de descanso corto o largo, −1 cansancio. Los recursos «manuales» nunca se restauran solos.')),
    ch.spellcasting && section('Espacios de conjuro', btn('Editar', F.editSpellcasting, 'sm'), rows.length ? rows.map(slotRowEl) : empty('Sin espacios de conjuro.')),
    section('Recursos y habilidades', btn('+ Añadir recurso', () => F.resourceForm(), 'sm btn-gold'), ch.resources.length ? ch.resources.map((r) => resourceRow(r, false)) : empty('Sin recursos. Añade usos por descanso, cargas, etc.')),
    section('Rasgos', btn('+ Añadir rasgo', () => F.featureForm(), 'sm'), ch.features.length ? h('div', { class: 'features' }, ch.features.map((f, i) => h('details', { class: 'feature' }, h('summary', null, f.name, f.source && h('small', null, ` · ${f.source}`)), h('p', null, f.desc || ''), h('div', { class: 'spell-btns' }, btn('Editar', () => F.featureForm(f, i), 'sm'), btn('Borrar', () => confirmBox('Borrar rasgo', `¿Quitar «${f.name}»?`, 'Borrar', () => mutateChar((c) => { c.features.splice(i, 1); })), 'sm btn-danger'))))) : empty('Sin rasgos.')));
}

/* ---------- DESCANSOS ---------- */
export function shortRestDialog() {
  const ch = store.character, st = store.state;
  const out = h('div', { class: 'rest-log' });
  const left = h('p', null);
  const upd = () => { left.textContent = `Dados de golpe restantes: ${hdLabel(ch, store.state)}   ·   PG: ${store.state.hp}/${ch.combat.hpMax}`; };
  upd();
  const res = ch.resources.filter((r) => r.recharge === 'short');
  const body = h('div', null,
    h('p', null, 'Un descanso corto no cura por sí solo: gasta dados de golpe (dado + mod. CON, mínimo 0).'), left,
    h('div', { class: 'row-btns' }, hdPools(ch).map((p) => btn(hdPools(ch).length > 1 ? `Gastar d${p.die}` : 'Gastar dado de golpe', () => spendHitDie(p.die, (heal) => { out.append(h('div', null, `+${heal} PG`)); upd(); }), 'btn-heal'))), out,
    h('p', { class: 'dim' }, res.length ? `Se recuperarán: ${res.map((r) => r.name).join(', ')}.` : 'Ningún recurso de este personaje se recupera con descanso corto.'));
  modal({ title: 'Descanso corto', body, submitText: 'Terminar descanso', onSubmit: () => { mutateState((s) => { Object.assign(s, shortRest(ch, s)); }); toast('Descanso corto completado', 'good'); } });
}

export function longRestDialog() {
  const ch = store.character, st = store.state;
  const regain = Math.max(1, Math.floor(ch.combat.hitDiceTotal / 2));
  const lr = ch.resources.filter((r) => r.recharge === 'short' || r.recharge === 'long'), man = ch.resources.filter((r) => r.recharge === 'manual');
  const body = h('ul', { class: 'plain' },
    h('li', null, `PG al máximo (${ch.combat.hpMax}). Los PG temporales se conservan.`),
    h('li', null, `Recuperas hasta ${regain} dado(s) de golpe.`),
    h('li', null, 'Todos los espacios de conjuro.'),
    lr.length ? h('li', null, `Recursos: ${lr.map((r) => r.name).join(', ')}.`) : null,
    st.exhaustion > 0 ? h('li', null, 'Cansancio −1.') : null,
    man.length ? h('li', { class: 'dim' }, `No se tocan (manuales): ${man.map((r) => r.name).join(', ')}.`) : null);
  modal({ title: 'Descanso largo', body, submitText: 'Descansar', onSubmit: () => { flash('hp'); mutateState((s) => { Object.assign(s, longRest(ch, s)); }); toast('Descanso largo completado', 'good'); } });
}

/* ---------- DADOS ---------- */
const poolState = { counts: Object.fromEntries(DICE.map((d) => [d, 0])), mod: 0, expr: '' };
export function viewDados() {
  const st = store.state;
  const tot = Object.values(poolState.counts).reduce((a, b) => a + b, 0);
  const modIn = h('input', { type: 'number', value: poolState.mod, class: 'amount', 'aria-label': 'Modificador', oninput: (e) => { poolState.mod = parseInt(e.target.value, 10) || 0; } });
  const exIn = h('input', { type: 'text', value: poolState.expr, class: 'expr', placeholder: 'p. ej. 2d6+1d4+3', 'aria-label': 'Expresión de dados', oninput: (e) => { poolState.expr = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') doExpr(); } });
  const doExpr = () => { if (!parseExpr(poolState.expr)) return toast('Expresión no válida. Ejemplo: 2d6+3', 'warn'); expr('Tirada personalizada', poolState.expr.replace(/\s/g, '')); };
  const doPool = () => {
    const c = poolState.counts, n20 = c[20], others = tot - n20;
    if (ctx.rollMode !== 'normal' && !(n20 === 1 && others === 0)) { toast('Ventaja/desventaja solo se aplica a un único d20: se tira en normal.', 'warn'); ctx.rollMode = 'normal'; syncMode(); }
    if (n20 === 1 && others === 0) { d20('Tirada de d20', poolState.mod); return; }
    pool(c, poolState.mod);
  };
  return h('div', { class: 'grid' },
    section('Mesa de dados', btn('Limpiar', () => { DICE.forEach((x) => { poolState.counts[x] = 0; }); rerender(); }, 'sm'),
      h('div', { class: 'dice-pad' }, DICE.map((s) => h('div', { class: 'die-btn-wrap' },
        h('button', { type: 'button', class: `die-btn d${s}`, 'aria-label': `Añadir d${s}`, onclick: () => { poolState.counts[s]++; rerender(); } }, h('span', { class: 'die-shape' }, `d${s}`), poolState.counts[s] > 0 && h('span', { class: 'die-count' }, `×${poolState.counts[s]}`)),
        poolState.counts[s] > 0 && h('button', { type: 'button', class: 'die-minus', 'aria-label': `Quitar d${s}`, onclick: () => { poolState.counts[s]--; rerender(); } }, '−')))),
      h('div', { class: 'dice-ctl' }, h('label', null, 'Modificador ', modIn),
        btn(`Tirar${tot ? ` (${Object.entries(poolState.counts).filter(([, n]) => n).map(([s, n]) => `${n}d${s}`).join('+')}${poolState.mod ? fmtMod(poolState.mod) : ''})` : ''}`, doPool, 'btn-gold big', { disabled: !tot })),
      h('div', { class: 'dice-ctl' }, exIn, btn('Tirar expresión', doExpr))),
    section('Último resultado', null, st.history.find((x) => x.kind !== 'note') ? rollNode(st.history.find((x) => x.kind !== 'note')) : empty('Aún no has tirado nada.')),
    section('Historial', btn('Borrar historial', () => mutateState((s) => { s.history = []; }), 'sm btn-danger'),
      st.history.length ? h('ol', { class: 'history' }, st.history.slice(0, 60).map((r) => h('li', { class: 'hist' + (r.crit ? ' crit' : '') + (r.fumble ? ' fumble' : '') },
        r.kind === 'note' ? h('span', { class: 'hist-note' }, r.label) : [
          h('span', { class: 'hist-total' }, String(r.total)),
          h('span', { class: 'hist-main' }, h('b', null, r.label), h('small', null, ` ${r.kind === 'd20' ? `[${r.dice.join(', ')}]${r.mode === 'adv' ? ' ventaja → ' + r.natural : r.mode === 'dis' ? ' desventaja → ' + r.natural : ''}${r.bonus ? ' ' + fmtMod(r.bonus) : ''}` : r.formula || ''}`))],
        h('time', { class: 'hist-time' }, new Date(r.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))))) : empty('El historial está vacío.')));
}

/* ---------- HISTORIA ---------- */
export function viewHistoria() {
  const ch = store.character, p = ch.profile, st = store.state;
  const area = (key, lab, rows = 6) => {
    const ta = h('textarea', { rows, class: 'story', 'aria-label': lab, placeholder: 'Pendiente: aún no hay texto. Escríbelo aquí.', onblur: (e) => { const v = e.target.value.trim() || null; if (v !== (p[key] || null)) { mutateChar((c) => { c.profile[key] = v; }); toast('Guardado'); } } });
    ta.value = p[key] || '';
    return section(lab, null, ta);
  };
  return h('div', { class: 'grid' },
    p.backgroundText ? section(`Trasfondo: ${p.background}`, null, h('p', { class: 'lore' }, p.backgroundText)) : null,
    area('backstory', 'Historia del personaje', 10), area('appearance', 'Descripción física'), area('personality', 'Personalidad'),
    section('Notas de sesión', null, (() => { const ta = h('textarea', { rows: 6, class: 'story', 'aria-label': 'Notas de sesión', placeholder: 'Notas de la partida…', onblur: (e) => mutateState((s) => { s.notes = e.target.value; }, { render: false }) }); ta.value = st.notes || ''; return ta; })()));
}

/* ---------- AJUSTES ---------- */
export function viewAjustes() {
  const ch = store.character;
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = store.importData(JSON.parse(await f.text())); toast(`Importado: ${n} personaje(s)`, 'good'); rerender(); } catch (err) { toast('No se pudo importar: ' + err.message, 'warn'); }
  } });
  const safe = (s) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  return h('div', { class: 'grid' },
    section('Personajes', null, h('ul', { class: 'chars' }, store.list().map((c) => h('li', { class: c.id === store.activeId ? 'active' : '' },
      h('span', null, h('b', null, c.name), h('small', null, ` ${c.cls} ${c.level}`)),
      c.id === store.activeId ? h('span', { class: 'badge gold' }, 'Activo') : btn('Usar', () => { store.setActive(c.id); rerender(); }, 'sm')))),
      h('div', { class: 'row-btns' }, btn('Subir de nivel…', () => F.levelUpDialog()), btn('Ir a nivel 20', () => F.levelUpDialog(20)), btn('Editar JSON de la ficha', jsonEditor),
        btn('Eliminar este personaje', () => confirmBox('Eliminar personaje', `Se borrará «${ch.profile.name}» de este navegador (haz antes una exportación si quieres conservarlo).`, 'Eliminar', () => { if (!store.removeActive()) toast('No puedes eliminar el único personaje', 'warn'); rerender(); }), 'btn-danger'))),
    section('Respaldo', null,
      store.volatile && h('p', { class: 'form-error' }, '⚠ Este navegador bloquea el almacenamiento local: los cambios se pierden al cerrar. Exporta tu respaldo con frecuencia.'),
      h('p', { class: 'dim' }, 'Todo se guarda solo en este navegador (localStorage). Exporta para llevarte los datos o pasarlos a otro dispositivo. Los respaldos no incluyen contraseñas ni tokens.'),
      h('div', { class: 'row-btns' },
        btn('Exportar personaje activo', () => exportModal(`${safe(ch.profile.name)}-respaldo.json`, JSON.stringify(store.exportActive(), null, 2)), 'btn-gold'),
        btn('Exportar todos', () => exportModal('dnd-dashboard-todos.json', JSON.stringify(store.exportAll(), null, 2))),
        btn('Importar respaldo / ficha', () => fileIn.click()), fileIn, btn('Pegar JSON', pasteImport),
        btn('Reiniciar sesión (PG, usos, historial)', () => confirmBox('Reiniciar sesión', 'PG al máximo, sin condiciones, recursos y espacios restaurados e historial vacío. La ficha no cambia.', 'Reiniciar', () => { store.resetSession(); toast('Sesión reiniciada', 'good'); rerender(); }), 'btn-danger'))),
    section('Crear personaje con prompt', null, promptCreate()),
    section('Actualizar personaje con prompt', null, promptUpdate()),
    section('Datos locales', null, btn('Borrar TODOS los datos de este navegador', () => confirmBox('Borrar todo', 'Se eliminarán todos los personajes y el historial guardados en este navegador. Esta acción no se puede deshacer.', 'Borrar todo', () => { store.wipeAll(); location.reload(); }), 'btn-danger')));
}

function pasteImport() {
  const ta = h('textarea', { class: 'json', rows: 12, placeholder: 'Pega aquí un respaldo o una ficha en JSON…', 'aria-label': 'JSON a importar' });
  modal({ title: 'Importar pegando JSON', wide: true, body: ta, submitText: 'Importar', onSubmit: () => { const n = store.importData(extractJson(ta.value)); toast(`Importado: ${n} personaje(s)`, 'good'); rerender(); } });
}

function jsonEditor() {
  const c = structuredClone(store.character); c.profile.portrait = c.profile.portrait ? '(retrato: se conserva)' : null; delete c.source;
  const ta = h('textarea', { class: 'json', rows: 22, spellcheck: false, 'aria-label': 'JSON de la ficha' }); ta.value = JSON.stringify(c, null, 2);
  modal({ title: 'Editar JSON de la ficha', wide: true, body: h('div', null, h('p', { class: 'dim' }, 'Edición avanzada: se valida al guardar.'), ta), submitText: 'Guardar',
    onSubmit: () => { const next = JSON.parse(ta.value); if (next.profile?.portrait === '(retrato: se conserva)') next.profile.portrait = store.character.profile.portrait; next.source = store.character.source; store.updateCharacter(next); rerender(); toast('Ficha actualizada', 'good'); } });
}

function copyBox(text, label) {
  const ta = h('textarea', { class: 'json', rows: 9, readonly: true, 'aria-label': label }); ta.value = text;
  return h('div', null, ta, btn('Copiar prompt', async () => { try { await navigator.clipboard.writeText(text); } catch { ta.select(); document.execCommand('copy'); } toast('Prompt copiado', 'good'); }, 'btn-gold'));
}

function promptCreate() {
  const box = h('div', { class: 'out' });
  const f = { concept: h('textarea', { rows: 3, placeholder: 'Ej.: pícara halfling cínica que huye de un gremio de ladrones', 'aria-label': 'Concepto' }),
    edition: h('select', { 'aria-label': 'Edición' }, h('option', null, 'D&D 5.2 (2024)'), h('option', null, 'D&D 5E (2014)')),
    level: h('input', { type: 'number', min: 1, max: 20, value: 1, 'aria-label': 'Nivel' }), extras: h('input', { type: 'text', placeholder: 'Opcional: libros permitidos, estilo de juego…', 'aria-label': 'Indicaciones extra' }) };
  const resp = h('textarea', { class: 'json', rows: 8, placeholder: 'Pega aquí la respuesta de la IA (JSON)…', 'aria-label': 'Respuesta de la IA' });
  return h('div', { class: 'prompt-flow' },
    h('p', { class: 'dim' }, '1) Describe el personaje · 2) Copia el prompt a tu IA favorita · 3) Pega su respuesta aquí. La app no envía nada a internet ni guarda claves.'),
    h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Concepto'), f.concept),
    h('div', { class: 'two' }, h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Edición'), f.edition), h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Nivel'), f.level)),
    h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Extras'), f.extras),
    btn('Generar prompt', () => { box.replaceChildren(copyBox(buildCreatePrompt({ concept: f.concept.value.trim(), edition: f.edition.value, level: Math.min(20, Math.max(1, parseInt(f.level.value, 10) || 1)), extras: f.extras.value.trim() }), 'Prompt generado')); }, 'btn-gold'), box,
    h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Respuesta de la IA'), resp),
    btn('Validar y crear personaje', () => { try { const obj = extractJson(resp.value); store.addCharacter(obj, true); toast(`Personaje «${store.character.profile.name}» creado`, 'good'); resp.value = ''; go('inicio'); } catch (e) { toast(e.message, 'warn'); } }, 'btn-gold'));
}

function promptUpdate() {
  const box = h('div', { class: 'out' });
  const req = h('textarea', { rows: 3, placeholder: 'Ej.: sube a nivel 3, elige la subclase Hechicería Dracónica y añade sus rasgos y conjuros', 'aria-label': 'Cambio solicitado' });
  const resp = h('textarea', { class: 'json', rows: 8, placeholder: 'Pega aquí la ficha actualizada (JSON)…', 'aria-label': 'Respuesta de la IA' });
  return h('div', { class: 'prompt-flow' },
    h('p', { class: 'dim' }, 'Genera un prompt con la ficha actual + el cambio que quieras. Al pegar la respuesta se sustituye la ficha activa; el estado de la sesión se conserva.'),
    h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Cambio'), req),
    btn('Generar prompt de actualización', () => box.replaceChildren(copyBox(buildUpdatePrompt({ character: store.character, request: req.value.trim() }), 'Prompt de actualización')), 'btn-gold'), box,
    h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Respuesta de la IA'), resp),
    btn('Validar y actualizar ficha', () => { try { const obj = extractJson(resp.value); obj.profile = Object.assign({}, obj.profile, { portrait: store.character.profile.portrait }); store.updateCharacter(obj); toast('Ficha actualizada', 'good'); resp.value = ''; rerender(); } catch (e) { toast(e.message, 'warn'); } }, 'btn-gold'));
}

/* ---------- navegación ---------- */
export function go(v) { location.hash = '#' + v; }

export const VIEWS = {
  inicio: ['Inicio', viewInicio], perfil: ['Perfil', viewPerfil], estadisticas: ['Estadísticas', viewEstadisticas],
  habilidades: ['Habilidades', viewHabilidades], combate: ['Combate', viewCombate], conjuros: ['Conjuros', viewConjuros],
  inventario: ['Inventario', viewInventario], recursos: ['Recursos', viewRecursos], dados: ['Dados', viewDados],
  historia: ['Historia', viewHistoria], ajustes: ['Ajustes', viewAjustes],
};
