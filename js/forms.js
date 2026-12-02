// Formularios de edición de la ficha (todo se puede modificar desde el hub).
import { modal, h, toast, confirmBox } from './ui.js';
import { ABILITIES, ABILITY_NAMES, ABILITY_ABBR, levelTo, isFullCaster, profByLevel } from './rules.js';
import { store, mutateChar, uid, rerender } from './core.js';

const num = (v, d = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const nul = (v) => (v && String(v).trim() ? String(v).trim() : null);

export function editProfile() {
  const p = store.character.profile;
  modal({
    title: 'Editar perfil', wide: true,
    fields: [
      { name: 'name', label: 'Nombre', value: p.name },
      { name: 'species', label: 'Especie / raza', value: p.species },
      { name: 'class', label: 'Clase', value: p.class },
      { name: 'subclass', label: 'Subclase', value: p.subclass ?? '' },
      { name: 'level', label: 'Nivel (1-20)', type: 'number', value: p.level, min: 1, max: 20, hint: 'Cambiar el nivel aquí no recalcula PG ni rasgos; para eso usa «Subir de nivel».' },
      { name: 'background', label: 'Trasfondo', value: p.background },
      { name: 'alignment', label: 'Alineamiento', value: p.alignment ?? '' },
      { name: 'xp', label: 'Experiencia', type: 'number', value: p.xp ?? '' },
      { name: 'campaign', label: 'Campaña', value: p.campaign ?? '' },
      { name: 'model3d', label: 'Modelo 3D', type: 'select', value: p.model3d || 'auto', options: [['auto', 'Automático (Zyron y nombres parecidos)'], ['fox', 'Mostrar el zorro'], ['none', 'Sin modelo']] },
      { name: 'edition', label: 'Edición', type: 'select', value: p.edition, options: ['D&D 5.2 (2024)', 'D&D 5E (2014)'] },
    ],
    onSubmit: (v) => {
      if (!v.name.trim()) throw new Error('El nombre es obligatorio.');
      mutateChar((c) => {
        Object.assign(c.profile, { name: v.name.trim(), species: v.species, class: v.class, subclass: nul(v.subclass), level: Math.min(20, Math.max(1, num(v.level, 1))), background: v.background, alignment: nul(v.alignment), xp: v.xp === '' ? null : num(v.xp), campaign: nul(v.campaign), edition: v.edition, model3d: v.model3d === 'auto' ? undefined : v.model3d });
        c.proficiencyBonus = profByLevel(c.profile.level);
      });
    },
  });
}

export function editAbilities() {
  const c = store.character;
  const fields = ABILITIES.map((a) => ({ name: a, label: ABILITY_NAMES[a], type: 'number', value: c.abilities[a], min: 1, max: 30 }));
  fields.push({ name: 'pb', label: 'Bonificador de competencia', type: 'number', value: c.proficiencyBonus, min: 2, max: 9 });
  ABILITIES.forEach((a) => fields.push({ name: 's_' + a, label: `Salvación con ${ABILITY_ABBR[a]}: competente`, type: 'checkbox', value: c.saveProficiencies.includes(a) }));
  modal({
    title: 'Editar características', fields, wide: true,
    onSubmit: (v) => mutateChar((d) => {
      ABILITIES.forEach((a) => { d.abilities[a] = Math.min(30, Math.max(1, num(v[a], 10))); });
      d.proficiencyBonus = Math.max(2, num(v.pb, 2));
      d.saveProficiencies = ABILITIES.filter((a) => v['s_' + a]);
    }),
  });
}

export function editSkills() {
  const c = store.character;
  const fields = c.skills.map((s) => ({ name: s.id, label: `${s.name} (${ABILITY_ABBR[s.ability]})`, type: 'select', value: s.prof, options: [[0, 'Sin competencia'], [1, 'Competente'], [2, 'Pericia']] }));
  modal({ title: 'Competencias de habilidades', fields, wide: true, onSubmit: (v) => mutateChar((d) => d.skills.forEach((s) => { s.prof = num(v[s.id]); })) });
}

export function editCombat() {
  const cb = store.character.combat;
  modal({
    title: 'Editar combate', wide: true,
    fields: [
      { name: 'hpMax', label: 'PG máximos', type: 'number', value: cb.hpMax, min: 1 },
      { name: 'hitDie', label: 'Dado de golpe', type: 'select', value: cb.hitDie, options: [[6, 'd6'], [8, 'd8'], [10, 'd10'], [12, 'd12']] },
      { name: 'hitDiceTotal', label: 'Dados de golpe totales', type: 'number', value: cb.hitDiceTotal, min: 1 },
      { name: 'ac', label: 'Clase de armadura', type: 'number', value: cb.ac },
      { name: 'initiativeBonus', label: 'Bonificador extra de iniciativa', type: 'number', value: cb.initiativeBonus },
      { name: 'speed', label: 'Velocidad', type: 'number', value: cb.speed },
      { name: 'speedUnit', label: 'Unidad', type: 'select', value: cb.speedUnit, options: [['m', 'metros'], ['ft', 'pies']] },
      { name: 'profs', label: 'Competencias (una por línea)', type: 'textarea', value: cb.proficiencies.join('\n'), rows: 5 },
    ],
    onSubmit: (v) => mutateChar((d) => {
      Object.assign(d.combat, { hpMax: Math.max(1, num(v.hpMax, 1)), hitDie: num(v.hitDie, 8), hitDiceTotal: Math.max(1, num(v.hitDiceTotal, 1)), ac: num(v.ac, 10), initiativeBonus: num(v.initiativeBonus), speed: num(v.speed, 9), speedUnit: v.speedUnit, proficiencies: v.profs.split('\n').map((x) => x.trim()).filter(Boolean) });
    }),
  });
}

export function editSpellcasting() {
  const sc = store.character.spellcasting;
  const fields = [
    { name: 'on', label: 'Este personaje lanza conjuros', type: 'checkbox', value: !!sc },
    { name: 'ability', label: 'Característica de lanzamiento', type: 'select', value: sc?.ability || 'cha', options: [['int', 'Inteligencia'], ['wis', 'Sabiduría'], ['cha', 'Carisma']] },
    { name: 'dc', label: 'CD de salvación', type: 'number', value: sc?.dc ?? '' },
    { name: 'atk', label: 'Bonif. de ataque de conjuro', type: 'number', value: sc?.attackBonus ?? '' },
    { name: 'prep', label: 'Límite de preparados', type: 'number', value: sc?.preparedLimit ?? '' },
    { name: 'cant', label: 'Límite de trucos', type: 'number', value: sc?.cantripsLimit ?? '' },
  ];
  for (let i = 1; i <= 9; i++) fields.push({ name: 'L' + i, label: `Espacios de nivel ${i}`, type: 'number', value: sc?.slots?.[i] ?? 0, min: 0, max: 9 });
  modal({
    title: 'Lanzamiento de conjuros', fields, wide: true,
    onSubmit: (v) => mutateChar((d) => {
      if (!v.on) { d.spellcasting = null; return; }
      const slots = {};
      for (let i = 1; i <= 9; i++) if (num(v['L' + i]) > 0) slots[i] = num(v['L' + i]);
      d.spellcasting = Object.assign(d.spellcasting || { spells: [] }, { ability: v.ability, dc: v.dc === '' ? null : num(v.dc), attackBonus: v.atk === '' ? null : num(v.atk), preparedLimit: v.prep === '' ? null : num(v.prep), cantripsLimit: v.cant === '' ? null : num(v.cant), slots });
    }),
  });
}

const SCHOOLS = ['Abjuración', 'Adivinación', 'Conjuración', 'Encantamiento', 'Evocación', 'Ilusionismo', 'Nigromancia', 'Transmutación'];
export function spellForm(spell) {
  const s = spell || { level: 0, status: 'known', category: 'class', school: 'Evocación', components: 'V, S', castingTime: '1 acción', duration: 'Instantáneo' };
  modal({
    title: spell ? `Editar conjuro: ${spell.name}` : 'Añadir conjuro', wide: true,
    fields: [
      { name: 'name', label: 'Nombre', value: s.name || '' },
      { name: 'level', label: 'Nivel (0 = truco)', type: 'number', value: s.level, min: 0, max: 9 },
      { name: 'school', label: 'Escuela', type: 'select', value: s.school, options: SCHOOLS },
      { name: 'castingTime', label: 'Tiempo de lanzamiento', value: s.castingTime },
      { name: 'range', label: 'Alcance', value: s.range ?? '' },
      { name: 'components', label: 'Componentes', value: s.components },
      { name: 'duration', label: 'Duración', value: s.duration },
      { name: 'category', label: 'Fuente', type: 'select', value: s.category, options: [['class', 'Clase'], ['feat', 'Dote'], ['species', 'Especie'], ['item', 'Objeto'], ['other', 'Otra']] },
      { name: 'source', label: 'Detalle de la fuente', value: s.source ?? '' },
      { name: 'status', label: 'Estado', type: 'select', value: s.status, options: [['known', 'Conocido'], ['prepared', 'Preparado']] },
      { name: 'dice', label: 'Dados de daño/curación (p. ej. 1d8)', value: s.damage?.dice ?? '' },
      { name: 'dtype', label: 'Tipo de daño', value: s.damage?.type ?? '' },
      { name: 'save', label: 'Salvación del objetivo', type: 'select', value: s.damage?.save || '', options: [['', 'Ninguna'], ...ABILITIES.map((a) => [a, ABILITY_NAMES[a]])] },
      { name: 'attack', label: 'Requiere tirada de ataque', type: 'checkbox', value: !!s.damage?.attack },
      { name: 'scaling', label: 'Escala como truco (niveles 5/11/17)', type: 'checkbox', value: !!s.damage?.cantripScaling },
      { name: 'description', label: 'Descripción', type: 'textarea', value: s.description ?? '', rows: 5 },
    ],
    onSubmit: (v) => {
      if (!v.name.trim()) throw new Error('El nombre es obligatorio.');
      if (v.dice && !/^\d+d\d+([+-]\d+)?$/i.test(v.dice.replace(/\s/g, ''))) throw new Error('Dados no válidos. Ejemplo: 1d8 o 2d6+3');
      const level = Math.min(9, Math.max(0, num(v.level)));
      const obj = { name: v.name.trim(), level, school: v.school, castingTime: v.castingTime, range: nul(v.range), components: v.components, duration: v.duration, category: v.category, source: v.source, status: v.status, description: v.description, damage: v.dice ? { dice: v.dice.replace(/\s/g, ''), type: v.dtype, save: v.save || null, attack: v.attack, cantripScaling: v.scaling } : null };
      mutateChar((d) => {
        const list = d.spellcasting.spells;
        if (spell) { const i = list.findIndex((x) => x.name === spell.name && x.level === spell.level); list[i >= 0 ? i : list.length] = obj; } else list.push(obj);
      });
    },
  });
}

const ITEM_TYPES = [['weapon', 'Arma'], ['armor', 'Armadura'], ['magic', 'Objeto mágico'], ['tool', 'Herramienta'], ['gear', 'Equipo'], ['consumable', 'Consumible']];
export const itemTypeName = (t) => (ITEM_TYPES.find((x) => x[0] === t) || [, 'Equipo'])[1];
export function itemForm(item) {
  const it = item || { type: 'gear', qty: 1 };
  modal({
    title: item ? `Editar: ${item.name}` : 'Añadir objeto', wide: true,
    fields: [
      { name: 'name', label: 'Nombre', value: it.name || '' },
      { name: 'type', label: 'Tipo', type: 'select', value: it.type, options: ITEM_TYPES },
      { name: 'qty', label: 'Cantidad', type: 'number', value: it.qty, min: 0 },
      { name: 'weight', label: 'Peso (opcional)', type: 'number', step: 'any', value: it.weight ?? '' },
      { name: 'abonus', label: 'Arma: bonificador de ataque', type: 'number', value: it.attack?.bonus ?? '', hint: 'Déjalo vacío si no es un arma o no lo conoces.' },
      { name: 'adice', label: 'Arma: daño (p. ej. 1d6+2)', value: it.attack?.damage ?? '' },
      { name: 'atype', label: 'Arma: tipo de daño', value: it.attack?.damageType ?? '' },
      { name: 'equipped', label: 'Equipado', type: 'checkbox', value: !!it.equipped },
      { name: 'desc', label: 'Descripción', type: 'textarea', value: it.desc ?? '', rows: 3 },
    ],
    onSubmit: (v) => {
      if (!v.name.trim()) throw new Error('El nombre es obligatorio.');
      if (v.adice && !/^\d*d\d+([+-]\d+)?$/i.test(v.adice.replace(/\s/g, ''))) throw new Error('Daño no válido. Ejemplo: 1d6+2');
      const obj = { id: it.id || uid('i'), name: v.name.trim(), type: v.type, qty: Math.max(0, num(v.qty, 1)), weight: v.weight === '' ? null : parseFloat(v.weight), equipped: v.equipped, desc: v.desc, attack: v.abonus !== '' && v.adice ? { bonus: num(v.abonus), damage: v.adice.replace(/\s/g, ''), damageType: v.atype } : null };
      mutateChar((d) => { const i = d.inventory.findIndex((x) => x.id === obj.id); if (i >= 0) d.inventory[i] = obj; else d.inventory.push(obj); });
    },
  });
}

export function resourceForm(res) {
  const r = res || { max: 1, recharge: 'long' };
  modal({
    title: res ? `Editar recurso: ${res.name}` : 'Añadir recurso',
    fields: [
      { name: 'name', label: 'Nombre', value: r.name || '' },
      { name: 'max', label: 'Usos máximos', type: 'number', value: r.max, min: 0 },
      { name: 'recharge', label: 'Se recarga', type: 'select', value: r.recharge, options: [['short', 'Descanso corto (o largo)'], ['long', 'Descanso largo'], ['manual', 'Manualmente (ningún descanso)']] },
      { name: 'desc', label: 'Descripción', type: 'textarea', value: r.desc ?? '', rows: 3 },
    ],
    onSubmit: (v) => {
      if (!v.name.trim()) throw new Error('El nombre es obligatorio.');
      const obj = { id: r.id || uid('res'), name: v.name.trim(), max: Math.max(0, num(v.max)), recharge: v.recharge, desc: v.desc };
      mutateChar((d) => { const i = d.resources.findIndex((x) => x.id === obj.id); if (i >= 0) d.resources[i] = obj; else d.resources.push(obj); });
    },
  });
}

export function featureForm(f, idx) {
  const x = f || {};
  modal({
    title: f ? `Editar rasgo: ${f.name}` : 'Añadir rasgo',
    fields: [
      { name: 'name', label: 'Nombre', value: x.name || '' },
      { name: 'source', label: 'Fuente (especie, clase, dote…)', value: x.source ?? '' },
      { name: 'desc', label: 'Descripción', type: 'textarea', value: x.desc ?? '', rows: 5 },
    ],
    onSubmit: (v) => {
      if (!v.name.trim()) throw new Error('El nombre es obligatorio.');
      mutateChar((d) => { const o = { name: v.name.trim(), source: v.source, desc: v.desc }; if (idx != null) d.features[idx] = o; else d.features.push(o); });
    },
  });
}

export function levelUpDialog(preset) {
  const c = store.character;
  const cur = c.profile.level;
  if (cur >= 20) return toast('Ya está en el nivel 20.', 'warn');
  if (c.combat.hitDicePools || (c.spellcasting && (c.spellcasting.classes || []).length > 1)) return toast('Personaje multiclase: ajusta el nivel y los dados desde «Editar JSON de la ficha» o con «Actualizar con prompt».', 'warn');
  const caster = !!c.spellcasting && isFullCaster(c.profile.class);
  const opts = []; for (let n = cur + 1; n <= 20; n++) opts.push([n, n === 20 ? 'Nivel 20 (máximo)' : `Nivel ${n}`]);
  const preview = h('p', { class: 'dim' });
  const sel = h('select', { name: 'target', 'aria-label': 'Nivel destino' }, opts.map(([v, l]) => h('option', { value: v, selected: v === (preset || cur + 1) }, l)));
  const chk = caster && h('label', { class: 'field check' }, h('input', { type: 'checkbox', name: 'slots', checked: true }), h('span', null, 'Actualizar los espacios de conjuro (tabla de lanzador completo)'));
  const upd = () => { const r = levelTo(c, +sel.value); preview.textContent = `Nivel ${cur} → ${sel.value} · competencia +${r.character.proficiencyBonus} · ${r.character.combat.hitDiceTotal}d${c.combat.hitDie} de golpe · PG máximos ${c.combat.hpMax} → ${r.character.combat.hpMax} (+${r.hpGained}, valor fijo: media del dado + mod. CON por nivel).`; };
  sel.addEventListener('change', upd); upd();
  const body = h('div', { class: 'levelup' }, h('label', { class: 'field' }, h('span', { class: 'lbl' }, 'Subir a'), sel), preview, chk,
    h('p', { class: 'dim' }, 'Los rasgos de clase, la subclase, los conjuros nuevos y las mejoras de característica no se añaden solos: agrégalos en sus secciones o usa «Actualizar con prompt» en Ajustes.'));
  modal({ title: 'Subir de nivel', body, submitText: 'Aplicar', onSubmit: () => {
    const target = +sel.value;
    const r = levelTo(store.character, target, { updateSlots: !!(chk && chk.querySelector('input').checked) });
    store.updateCharacter(r.character); store.state.hp += r.hpGained; store.saveState(); rerender();
    toast(`${r.character.profile.name} sube a nivel ${target}`, 'good');
  } });
}
