// Reglas D&D 5e (2014 / 2024) puras: sin DOM, sin estado global.
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABILITY_NAMES = {
  str: 'Fuerza', dex: 'Destreza', con: 'Constitución',
  int: 'Inteligencia', wis: 'Sabiduría', cha: 'Carisma',
};
export const ABILITY_ABBR = { str: 'FUE', dex: 'DES', con: 'CON', int: 'INT', wis: 'SAB', cha: 'CAR' };

export const CONDITIONS = [
  'Agarrado', 'Asustado', 'Aturdido', 'Cegado', 'Derribado', 'Encantado', 'Ensordecido',
  'Envenenado', 'Incapacitado', 'Inconsciente', 'Invisible', 'Paralizado', 'Petrificado', 'Apresado',
];

export const abilityMod = (score) => Math.floor((Number(score) - 10) / 2);

/** Bonificador de competencia por nivel total (igual en 2014 y 2024). */
export const profByLevel = (level) => 2 + Math.floor((Math.max(1, level) - 1) / 4);

export function derive(ch) {
  const lvl = ch.profile.level;
  const pb = ch.proficiencyBonus ?? profByLevel(lvl);
  const mods = {};
  for (const a of ABILITIES) mods[a] = abilityMod(ch.abilities[a]);
  const saves = {};
  for (const a of ABILITIES) {
    const prof = ch.saveProficiencies.includes(a);
    saves[a] = { prof, total: mods[a] + (prof ? pb : 0) + ((ch.saveExtra && +ch.saveExtra[a]) || 0) };
  }
  const skills = ch.skills.map((s) => ({
    ...s, total: mods[s.ability] + pb * (s.prof || 0) + (+s.extra || 0), mod: mods[s.ability],
  }));
  const init = mods.dex + (ch.combat.initiativeBonus || 0);
  return { pb, mods, saves, skills, init };
}

/** Daño de truco según nivel de personaje (niveles 5, 11, 17). */
export function cantripDice(base, level) {
  const m = /^(\d+)d(\d+)$/.exec(base);
  if (!m) return base;
  const mult = level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
  return `${parseInt(m[1], 10) * mult}d${m[2]}`;
}

/** Espacios totales/gastados por nivel de conjuro. */
export function slotRows(ch, st) {
  const out = [];
  for (const [lvl, max] of Object.entries(ch.spellcasting?.slots || {})) {
    if (max > 0) out.push({ level: +lvl, max, used: Math.min(st.slotsUsed?.[lvl] || 0, max) });
  }
  return out.sort((a, b) => a.level - b.level);
}

/** Reservas de dados de golpe: [{die,total}]. Una sola si el personaje no es multiclase. */
export function hdPools(ch) {
  const p = ch.combat.hitDicePools;
  if (Array.isArray(p) && p.length) return p.map((x) => ({ die: +x.die, total: +x.total }));
  return [{ die: ch.combat.hitDie, total: ch.combat.hitDiceTotal }];
}
/** Dados de golpe gastados de un tipo concreto. */
export function hdUsedOf(ch, st, die) {
  const pools = hdPools(ch);
  if (pools.length === 1) return Math.min(st.hitDiceUsed || 0, pools[0].total);
  return Math.min((st.hdUsed && st.hdUsed[die]) || 0, (pools.find((x) => x.die === die) || { total: 0 }).total);
}
export const hdLeftOf = (ch, st, die) => ((hdPools(ch).find((x) => x.die === die) || { total: 0 }).total) - hdUsedOf(ch, st, die);
export const hdLeftTotal = (ch, st) => hdPools(ch).reduce((a, x) => a + hdLeftOf(ch, st, x.die), 0);
/** Marca un dado de golpe como gastado (mantiene hitDiceUsed como suma). */
export function hdSpend(ch, st, die) {
  const pools = hdPools(ch);
  if (hdLeftOf(ch, st, die) <= 0) return false;
  st.hitDiceUsed = (st.hitDiceUsed || 0) + 1;
  if (pools.length > 1) { st.hdUsed = st.hdUsed || {}; st.hdUsed[die] = (st.hdUsed[die] || 0) + 1; }
  return true;
}
/** Recupera `n` dados de golpe, de mayor a menor tipo. */
function hdRegain(ch, st, n) {
  const pools = hdPools(ch).sort((a, b) => b.die - a.die);
  if (pools.length === 1) { st.hitDiceUsed = Math.max(0, (st.hitDiceUsed || 0) - n); return; }
  st.hdUsed = st.hdUsed || {};
  for (const p of pools) {
    const back = Math.min(n, st.hdUsed[p.die] || 0);
    st.hdUsed[p.die] = (st.hdUsed[p.die] || 0) - back; n -= back;
  }
  st.hitDiceUsed = Object.values(st.hdUsed).reduce((a, b) => a + b, 0);
}

/**
 * Descanso corto (5e): NO restaura HP por sí mismo; se gastan Dados de Golpe
 * (tirada + mod. CON, mínimo 0 de curación) y se recuperan recursos "short".
 * Aquí solo se restauran recursos; los dados de golpe se gastan aparte.
 */
export function shortRest(ch, st) {
  const s = structuredClone(st);
  for (const r of ch.resources) if (r.recharge === 'short') s.resUsed[r.id] = 0;
  return s;
}

/**
 * Descanso largo (5e): PG al máximo, recupera la mitad de los Dados de Golpe
 * totales (mínimo 1), todos los espacios de conjuro y los recursos de descanso
 * corto o largo, y reduce 1 nivel de Cansancio (regla 2024; en 2014 también
 * reduce 1 nivel). Los PG temporales NO se pierden por descansar. Los recursos
 * "manual" no se tocan.
 */
export function longRest(ch, st) {
  const s = structuredClone(st);
  s.hp = ch.combat.hpMax;
  const total = ch.combat.hitDiceTotal;
  const regain = Math.max(1, Math.floor(total / 2));
  hdRegain(ch, s, regain);
  s.slotsUsed = {};
  for (const r of ch.resources) if (r.recharge === 'short' || r.recharge === 'long') s.resUsed[r.id] = 0;
  s.exhaustion = Math.max(0, (s.exhaustion || 0) - 1);
  s.deathSaves = { ok: 0, fail: 0 };
  return s;
}

export function freshState(ch) {
  return {
    hp: ch.combat.hpMax, tempHp: 0, conditions: [], exhaustion: 0,
    slotsUsed: {}, resUsed: {}, hitDiceUsed: 0, hdUsed: {},
    invEquipped: {}, invQty: {}, prepared: [],
    deathSaves: { ok: 0, fail: 0 }, notes: '', history: [],
  };
}

/** Aplica daño: primero PG temporales, luego PG. Devuelve nuevo {hp,tempHp}. */
export function applyDamage(hp, tempHp, dmg) {
  const absorbed = Math.min(tempHp, dmg);
  return { tempHp: tempHp - absorbed, hp: Math.max(0, hp - (dmg - absorbed)) };
}
export const applyHeal = (hp, max, amt) => Math.min(max, hp + amt);

/** Sube de nivel: ajusta nivel, competencia, dados de golpe y PG máx (valor fijo = media redondeada hacia arriba + CON). */
export function levelUp(ch) {
  const c = structuredClone(ch);
  c.profile.level += 1;
  c.proficiencyBonus = profByLevel(c.profile.level);
  if (c.combat.hitDicePools) { const p = c.combat.hitDicePools.find((x) => x.die === c.combat.hitDie) || c.combat.hitDicePools[0]; p.total += 1; }
  c.combat.hitDiceTotal += 1;
  const avg = Math.floor(c.combat.hitDie / 2) + 1;
  c.combat.hpMax += Math.max(1, avg + abilityMod(c.abilities.con));
  return c;
}

/** Normaliza/valida un personaje (importado o generado). Lanza Error con mensaje claro. */
export function normalizeCharacter(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('El JSON no es un objeto.');
  const c = structuredClone(raw);
  const req = (cond, msg) => { if (!cond) throw new Error(msg); };
  req(c.profile && typeof c.profile.name === 'string' && c.profile.name.trim(), 'Falta profile.name');
  c.profile.level = Math.min(20, Math.max(1, parseInt(c.profile.level, 10) || 1));
  req(c.abilities, 'Faltan las características (abilities)');
  for (const a of ABILITIES) {
    const v = parseInt(c.abilities[a], 10);
    req(Number.isFinite(v) && v >= 1 && v <= 30, `Característica inválida: ${a}`);
    c.abilities[a] = v;
  }
  c.proficiencyBonus = parseInt(c.proficiencyBonus, 10) || profByLevel(c.profile.level);
  c.saveProficiencies = (c.saveProficiencies || []).filter((a) => ABILITIES.includes(a));
  if (c.saveExtra && typeof c.saveExtra === 'object') { c.saveExtra = Object.fromEntries(Object.entries(c.saveExtra).filter(([k, v]) => ABILITIES.includes(k) && +v).map(([k, v]) => [k, parseInt(v, 10)])); if (!Object.keys(c.saveExtra).length) delete c.saveExtra; } else delete c.saveExtra;
  c.skills = (c.skills || []).map((s, i) => {
    req(s && s.name && ABILITIES.includes(s.ability), `Habilidad inválida #${i + 1}`);
    const out = { id: s.id || `sk${i}`, name: s.name, ability: s.ability, prof: Math.min(2, Math.max(0, +s.prof || 0)) };
    if (+s.extra) out.extra = parseInt(s.extra, 10);
    return out;
  });
  c.combat = c.combat || {};
  const cb = c.combat;
  cb.hpMax = Math.max(1, parseInt(cb.hpMax, 10) || 1);
  cb.hitDie = [6, 8, 10, 12].includes(+cb.hitDie) ? +cb.hitDie : 8;
  cb.hitDiceTotal = Math.max(1, parseInt(cb.hitDiceTotal, 10) || c.profile.level);
  if (Array.isArray(cb.hitDicePools)) {
    cb.hitDicePools = cb.hitDicePools.map((p) => ({ die: +p.die, total: Math.max(0, parseInt(p.total, 10) || 0) })).filter((p) => [4, 6, 8, 10, 12].includes(p.die) && p.total > 0);
    if (cb.hitDicePools.length > 1) cb.hitDiceTotal = cb.hitDicePools.reduce((a, p) => a + p.total, 0); else delete cb.hitDicePools;
  } else delete cb.hitDicePools;
  cb.ac = parseInt(cb.ac, 10) || 10;
  cb.initiativeBonus = parseInt(cb.initiativeBonus, 10) || 0;
  cb.speed = parseInt(cb.speed, 10) || 9;
  cb.speedUnit = cb.speedUnit === 'ft' ? 'ft' : 'm';
  cb.proficiencies = Array.isArray(cb.proficiencies) ? cb.proficiencies.map(String) : [];
  cb.attacks = Array.isArray(cb.attacks) ? cb.attacks : [];
  c.spellcasting = c.spellcasting && c.spellcasting.ability ? c.spellcasting : null;
  if (c.spellcasting) {
    const sc = c.spellcasting;
    sc.slots = sc.slots || {};
    sc.spells = Array.isArray(sc.spells) ? sc.spells : [];
    sc.classes = Array.isArray(sc.classes) ? sc.classes.filter((x) => x && x.name) : [];
    if (!sc.classes.length) delete sc.classes;
    const d = derive({ ...c, spellcasting: sc });
    if (sc.dc == null) sc.dc = 8 + d.pb + d.mods[sc.ability];
    if (sc.attackBonus == null) sc.attackBonus = d.pb + d.mods[sc.ability];
  }
  c.features = Array.isArray(c.features) ? c.features : [];
  c.resources = (Array.isArray(c.resources) ? c.resources : []).map((r, i) => ({
    id: r.id || `res${i}`, name: String(r.name || 'Recurso'), max: Math.max(0, +r.max || 0),
    recharge: ['short', 'long', 'manual'].includes(r.recharge) ? r.recharge : 'manual', desc: r.desc || '',
  }));
  c.inventory = (Array.isArray(c.inventory) ? c.inventory : []).map((it, i) => ({
    id: it.id || `inv${i}`, name: String(it.name || 'Objeto'), qty: Math.max(0, +it.qty || 1),
    type: ['weapon', 'armor', 'magic', 'tool', 'gear', 'consumable'].includes(it.type) ? it.type : 'gear',
    equipped: !!it.equipped, weight: it.weight ?? null, desc: it.desc || '',
    attack: it.attack || null,
  }));
  c.currency = Object.assign({ pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }, c.currency || {});
  c.pending = Array.isArray(c.pending) ? c.pending : [];
  c.schemaVersion = 1;
  return c;
}

/** Espacios de conjuro de lanzador completo (Bardo, Clérigo, Druida, Hechicero, Mago) por nivel 1-20. Tabla oficial 5e (2014 y 2024). */
const FULL = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
export const FULL_CASTER_RE = /^(bard|cl[eé]rig|cleric|druid|hechicer|sorcer|mag[oa]\b|wizard)/i;
export const isFullCaster = (cls) => FULL_CASTER_RE.test(String(cls || '').trim());
export function fullCasterSlots(level) {
  const row = FULL[Math.min(20, Math.max(1, level)) - 1];
  return Object.fromEntries(row.map((n, i) => [i + 1, n]));
}

/** Sube de nivel repetidamente hasta `target` (2-20). Devuelve {character, hpGained}. */
export function levelTo(ch, target, { updateSlots = false } = {}) {
  let c = structuredClone(ch);
  const hp0 = c.combat.hpMax;
  const t = Math.min(20, Math.max(c.profile.level, Math.floor(target)));
  while (c.profile.level < t) c = levelUp(c);
  if (updateSlots && c.spellcasting && !(c.spellcasting.classes && c.spellcasting.classes.length > 1) && isFullCaster(c.profile.class)) c.spellcasting.slots = fullCasterSlots(c.profile.level);
  return { character: c, hpGained: c.combat.hpMax - hp0 };
}
