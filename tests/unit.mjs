// Pruebas de lógica pura: node tests/unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rollD20, rollExpr, parseExpr, rollDice, randInt } from '../js/dice.js';
import { levelTo, fullCasterSlots, isFullCaster, derive, normalizeCharacter, longRest, shortRest, freshState, applyDamage, applyHeal, levelUp, cantripDice, slotRows, profByLevel } from '../js/rules.js';
import { createStore } from '../js/store.js';
import { nameLooksLikeZyron } from '../js/model3d.js';
import { extractJson, buildCreatePrompt, buildUpdatePrompt } from '../js/generator.js';

let n = 0; const pend = []; const t = (name, fn) => { const r = fn(); if (r && r.then) pend.push(r.then(() => { n++; console.log('ok', name); })); else { n++; console.log('ok', name); } };
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const raw = JSON.parse(readFileSync(new URL('../data/character.json', import.meta.url)));
const ch = normalizeCharacter(raw);

t('d20 normal', () => { const r = rollD20('normal', 3, seq(14)); assert.equal(r.total, 17); assert.equal(r.dice.length, 1); });
t('ventaja usa el mayor y marca el dado usado', () => { const r = rollD20('adv', 2, seq(7, 15)); assert.equal(r.natural, 15); assert.equal(r.used, 1); assert.equal(r.total, 17); });
t('ventaja con dado inverso', () => { const r = rollD20('adv', 0, seq(18, 4)); assert.equal(r.natural, 18); assert.equal(r.used, 0); });
t('desventaja usa el menor', () => { const r = rollD20('dis', 0, seq(18, 4)); assert.equal(r.natural, 4); assert.equal(r.used, 1); });
t('empate con ventaja', () => { const r = rollD20('adv', 0, seq(9, 9)); assert.equal(r.natural, 9); });
t('crítico y pifia (dado usado)', () => { assert.ok(rollD20('normal', 0, seq(20)).crit); assert.ok(rollD20('normal', 0, seq(1)).fumble); assert.ok(!rollD20('dis', 0, seq(20, 3)).crit); assert.ok(rollD20('dis', 0, seq(20, 1)).fumble); });
t('parseExpr', () => { assert.ok(parseExpr('2d6+1d4+3')); assert.ok(parseExpr('d20-1')); assert.equal(parseExpr('2d'), null); assert.equal(parseExpr('abc'), null); assert.equal(parseExpr('0d6'), null); });
t('rollExpr suma y crítico duplica dados', () => { const r = rollExpr('2d6+3', { rng: seq(4, 5) }); assert.equal(r.total, 12); const c = rollExpr('1d8+2', { critDouble: true, rng: seq(3, 6) }); assert.equal(c.total, 11); assert.equal(c.groups[0].dice.length, 2); });
t('rollExpr resta', () => { assert.equal(rollExpr('1d6-1d4', { rng: seq(5, 2) }).total, 3); });
t('distribución uniforme d6 (6000 tiradas)', () => { const c = Array(7).fill(0); for (const v of rollDice(6000, 6)) c[v]++; for (let i = 1; i <= 6; i++) assert.ok(c[i] > 850 && c[i] < 1150, `cara ${i}: ${c[i]}`); });
t('randInt d100 en rango', () => { for (let i = 0; i < 2000; i++) { const v = randInt(100); assert.ok(v >= 1 && v <= 100); } });

t('Zyron: modificadores y totales coinciden con la ficha de Level20', () => {
  const d = derive(ch);
  assert.deepEqual(d.mods, { str: 0, dex: 1, con: -1, int: 1, wis: 2, cha: 3 });
  assert.equal(d.pb, 2); assert.equal(d.init, 1);
  assert.deepEqual(Object.fromEntries(Object.entries(d.saves).map(([k, v]) => [k, v.total])), { str: 0, dex: 1, con: 1, int: 1, wis: 2, cha: 5 });
  const exp = { acrobatics: 1, athletics: 0, arcana: 3, deception: 3, history: 1, performance: 3, intimidation: 3, investigation: 1, sleight: 1, medicine: 2, nature: 1, perception: 4, insight: 2, persuasion: 5, religion: 1, stealth: 1, survival: 2, animal: 2 };
  for (const s of d.skills) assert.equal(s.total, exp[s.id], s.name);
  assert.equal(ch.spellcasting.dc, 8 + 2 + 3); assert.equal(ch.spellcasting.attackBonus, 5);
});
t('daño/curación: PG temporales primero', () => { assert.deepEqual(applyDamage(5, 3, 4), { tempHp: 0, hp: 4 }); assert.deepEqual(applyDamage(5, 0, 9), { tempHp: 0, hp: 0 }); assert.equal(applyHeal(3, 5, 10), 5); });
t('truco escala 5/11/17', () => { assert.equal(cantripDice('1d8', 4), '1d8'); assert.equal(cantripDice('1d8', 5), '2d8'); assert.equal(cantripDice('1d8', 11), '3d8'); assert.equal(cantripDice('1d8', 17), '4d8'); });

t('descanso largo: PG, espacios, recursos, mitad de dados; respeta manuales y PG temp', () => {
  const c = normalizeCharacter({ ...raw, combat: { ...raw.combat, hitDiceTotal: 5 } });
  const st = { ...freshState(c), hp: 1, tempHp: 4, slotsUsed: { 1: 2 }, hitDiceUsed: 5, exhaustion: 2, resUsed: { 'innate-sorcery': 2, 'spark-flame': 2 } };
  const r = longRest(c, st);
  assert.equal(r.hp, 5); assert.equal(r.tempHp, 4); assert.deepEqual(r.slotsUsed, {}); assert.equal(r.hitDiceUsed, 3); assert.equal(r.exhaustion, 1);
  assert.equal(r.resUsed['innate-sorcery'], 0); assert.equal(r.resUsed['spark-flame'], 2, 'recurso manual no se restaura');
  assert.equal(longRest(ch, { ...freshState(ch), hitDiceUsed: 1 }).hitDiceUsed, 0, 'mínimo 1 dado');
});
t('descanso corto: no cura ni toca espacios; solo recursos "short"', () => {
  const c = normalizeCharacter({ ...raw, resources: [{ id: 'a', name: 'A', max: 1, recharge: 'short' }, { id: 'b', name: 'B', max: 1, recharge: 'long' }] });
  const st = { ...freshState(c), hp: 2, slotsUsed: { 1: 2 }, resUsed: { a: 1, b: 1 } };
  const r = shortRest(c, st);
  assert.equal(r.hp, 2); assert.deepEqual(r.slotsUsed, { 1: 2 }); assert.equal(r.resUsed.a, 0); assert.equal(r.resUsed.b, 1);
});
t('subir de nivel', () => { const u = levelUp(ch); assert.equal(u.profile.level, 2); assert.equal(u.combat.hitDiceTotal, 2); assert.equal(u.combat.hpMax, 5 + 4 - 1); assert.equal(profByLevel(5), 3); assert.equal(profByLevel(17), 6); });
t('subir a nivel 20: competencia, dados, PG y espacios de lanzador completo', () => {
  const r = levelTo(ch, 20, { updateSlots: true });
  assert.equal(r.character.profile.level, 20); assert.equal(r.character.proficiencyBonus, 6); assert.equal(r.character.combat.hitDiceTotal, 20);
  assert.equal(r.character.combat.hpMax, 5 + 19 * 3); assert.equal(r.hpGained, 57);
  assert.deepEqual(r.character.spellcasting.slots, { 1: 4, 2: 3, 3: 3, 4: 3, 5: 3, 6: 2, 7: 2, 8: 1, 9: 1 });
  assert.deepEqual(levelTo(ch, 20).character.spellcasting.slots, { 1: 2 }, 'sin updateSlots no toca los espacios');
  assert.equal(levelTo(ch, 1).character.profile.level, 1, 'no baja de nivel'); assert.equal(levelTo(ch, 99).character.profile.level, 20);
});
t('tabla de espacios de lanzador completo (niveles clave)', () => {
  assert.deepEqual(fullCasterSlots(1), { 1: 2 }); assert.deepEqual(fullCasterSlots(5), { 1: 4, 2: 3, 3: 2 }); assert.deepEqual(fullCasterSlots(9), { 1: 4, 2: 3, 3: 3, 4: 3, 5: 1 });
  for (let l = 1; l <= 20; l++) { const s = Object.values(fullCasterSlots(l)); assert.ok(s.length === Math.min(9, Math.ceil(l / 2))); }
  assert.ok(isFullCaster('Hechicero') && isFullCaster('Mago') && isFullCaster('Wizard') && !isFullCaster('Guerrero') && !isFullCaster('Brujo'));
});
t('slotRows', () => assert.deepEqual(slotRows(ch, { slotsUsed: { 1: 1 } }), [{ level: 1, max: 2, used: 1 }]));

t('normalizeCharacter rechaza datos inválidos', () => { assert.throws(() => normalizeCharacter({}), /profile/); assert.throws(() => normalizeCharacter({ profile: { name: 'x' }, abilities: { str: 99 } }), /Característica/); });

t('store: persistencia, exportar, importar, reiniciar', () => {
  const mem = new Map(); const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  let s = createStore(storage).init(raw);
  s.state.hp = 2; s.state.history.push({ x: 1 }); s.saveState();
  s = createStore(storage).init(null); // "recarga de página"
  assert.equal(s.state.hp, 2); assert.equal(s.character.profile.name, 'Zyron prueba');
  const bak = JSON.parse(JSON.stringify(s.exportActive()));
  s.resetSession(); assert.equal(s.state.hp, 5);
  s.importData(bak); assert.equal(s.list().length, 2); assert.equal(s.state.hp, 2);
  s.importData(raw); assert.equal(s.list().length, 3, 'una ficha suelta también se importa');
  assert.ok(!JSON.stringify(mem.get('dnd-dashboard-v1')).match(/password|token/i));
  s.wipeAll(); assert.equal(mem.size, 0);
});

t('generador: prompt de creación/actualización y extracción de JSON', () => {
  const p = buildCreatePrompt({ concept: 'pícara halfling', edition: 'D&D 5.2 (2024)', level: 3, extras: '' });
  assert.match(p, /pícara halfling/); assert.match(p, /Nivel: 3/); assert.match(p, /"abilities"/);
  const u = buildUpdatePrompt({ character: ch, request: 'sube a nivel 2' });
  assert.match(u, /sube a nivel 2/); assert.match(u, /Zyron prueba/); assert.ok(!u.includes('nivel20.com'));
  assert.equal(extractJson('Aquí tienes:\n```json\n{"a":1}\n```\nlisto').a, 1);
  assert.equal(extractJson('{"a":{"b":2}}').a.b, 2);
  assert.throws(() => extractJson('sin json'), /JSON/); assert.throws(() => extractJson('{mal'), /JSON/); assert.throws(() => extractJson(''), /Pega/);
});

t('modelo 3D: coincide con Zyron y nombres parecidos', () => {
  for (const ok of ['Zyron prueba', 'Zyron', 'Zyrón', 'ZYRON editado', 'Zyrone', 'Ziron', 'Zyran', 'El gran Zyron', 'Zyronimus']) assert.ok(nameLooksLikeZyron(ok), ok);
  for (const no of ['Pip Dedoligero', 'Bob', 'Eryn', 'Zorro', 'Zara', 'Ryan', 'Cyrano', '', null]) assert.ok(!nameLooksLikeZyron(no), String(no));
});

// ---- Biblioteca de Level20 / multiclase ----
import { convertNivel20 } from '../js/nivel20.js';
import { hdPools, hdLeftOf, hdLeftTotal, hdSpend } from '../js/rules.js';
const lib = Object.fromEntries(['zyron', 'bob', 'eryn'].map((k) => [k, normalizeCharacter(JSON.parse(readFileSync(new URL(`../data/characters/${k}.json`, import.meta.url))))]));

t('biblioteca: los 3 personajes de Level20 pasan la validación', () => {
  assert.equal(lib.zyron.profile.level, 9); assert.equal(lib.bob.profile.level, 8); assert.equal(lib.eryn.profile.level, 4);
  assert.equal(lib.zyron.source.level20Id, 2380263); assert.equal(lib.bob.source.level20Id, 2334593); assert.equal(lib.eryn.source.level20Id, 2333308);
  assert.equal(lib.zyron.combat.hitDiceTotal, 9); assert.equal(lib.bob.combat.hitDiceTotal, 8); assert.equal(lib.eryn.combat.hitDicePools, undefined);
});
t('biblioteca: CD y modificadores coinciden con la ficha de Level20', () => {
  const z = derive(lib.zyron); assert.equal(8 + z.pb + z.mods.cha, lib.zyron.spellcasting.dc); assert.equal(z.pb + z.mods.cha, lib.zyron.spellcasting.attackBonus);
  const b = derive(lib.bob); assert.equal(8 + b.pb + b.mods.wis, lib.bob.spellcasting.dc);
  assert.equal(lib.bob.spellcasting.classes.find((c) => c.name === 'Mago').dc, 10);   // INT 8 → mod −1
  const e = derive(lib.eryn); assert.equal(e.skills.find((s) => s.id === 'arcanos').total, 8);   // INT +2, comp. +2, extra +4 (Naturalista)
  assert.equal(e.skills.find((s) => s.id === 'naturaleza').total, 6);
});
t('dados de golpe por reserva: gastar y recuperar (d8 primero)', () => {
  const c = lib.zyron, st = freshState(c);
  assert.deepEqual(hdPools(c), [{ die: 6, total: 4 }, { die: 8, total: 5 }]);
  assert.ok(hdSpend(c, st, 8)); assert.ok(hdSpend(c, st, 8)); assert.ok(hdSpend(c, st, 6));
  assert.equal(hdLeftOf(c, st, 8), 3); assert.equal(hdLeftOf(c, st, 6), 3); assert.equal(hdLeftTotal(c, st), 6); assert.equal(st.hitDiceUsed, 3);
  for (let i = 0; i < 3; i++) hdSpend(c, st, 8);
  assert.equal(hdSpend(c, st, 8), false);               // d8 agotados
  const lr = longRest(c, st);                           // recupera floor(9/2)=4, de mayor a menor
  assert.equal(hdLeftOf(c, lr, 8), 4); assert.equal(hdLeftOf(c, lr, 6), 3); assert.equal(lr.hitDiceUsed, 2);
});
t('personaje de una sola clase sigue usando hitDiceUsed', () => {
  const st = freshState(ch); assert.ok(hdSpend(ch, st, ch.combat.hitDie)); assert.equal(st.hitDiceUsed, 1); assert.equal(hdLeftTotal(ch, st), ch.combat.hitDiceTotal - 1);
});
t('convertNivel20: ficha sintética multiclase', () => {
  const ab = (slug, total) => ({ slug, total, mod: Math.floor((total - 10) / 2) });
  const raw = { printable_hash: { info: { id: 99, name: '<b>Test</b>', race_name: 'Humano', hit_points: 40, level: 5, level_desc: 'Mago 3, Pícaro 2', proficiency_bonus: 3, spell_caster: true },
    abilities: [ab('fue', 8), ab('des', 16), ab('con', 14), ab('int', 18), ab('sab', 10), ab('car', 10)],
    saving_throws: [{ ability: 'int', proficiency: 'proficient', total: 7 }, { ability: 'des', proficiency: 'none', total: 3 }],
    skills: [{ slug: 'sigilo', name: 'Sigilo', ability: 'des', proficiency: 'expertise', total: 9 }, { slug: 'arcanos', name: 'Conocimiento arcano', ability: 'int', proficiency: 'proficient', total: 7 }],
    professions: [{ name: 'Mago', level: 3, hit_points_dice: 6, feats: [] }, { name: 'Pícaro', level: 2, hit_points_dice: 8, feats: [] }],
    spell_books: [{ profession_name: 'Mago', spell_ability_slug: 'int', spell_save_dc: 15, spell_attack_bonus: 7, prepared_spells: 5, cantrips: 3,
      spells: [[0, [{ name: 'Rayo de escarcha', level: 0, included: true, prepared: true, description: 'Daño 1d8 de daño de frío. ataque de conjuro a distancia' }]],
               [1, [{ name: 'Dormir', level: 1, included: true, description: 'x' }, { name: 'Escudo', level: 1, included: true, label: ['Dote: Algo'], description: 'y' }, { name: 'No incluido', level: 1, description: 'z' }]]] }],
    resources: { spell_slots: { 1: 4, 2: 2 } } } };
  const { character: c } = convertNivel20(raw, { path: '/games/dnd-2024/characters/99-test', date: '2026-01-01' });
  assert.equal(c.profile.name, 'Test'); assert.equal(c.source.level20Id, 99); assert.equal(c.profile.classLine, 'Mago 3, Pícaro 2');
  assert.deepEqual(c.combat.hitDicePools, [{ die: 6, total: 3 }, { die: 8, total: 2 }]);
  assert.equal(c.skills.find((s) => s.id === 'sigilo').prof, 2); assert.equal(c.skills.find((s) => s.id === 'arcanos').extra, undefined);
  assert.equal(c.saveExtra, undefined);   // sin bonos extra no se añade el campo
});
t('convertNivel20: estado de conjuros (incluido ≠ preparado) y datos incompletos', () => {
  const ab = (slug, total) => ({ slug, total, mod: Math.floor((total - 10) / 2) });
  const raw = { info: { id: 5, name: 'T', race_name: 'Elfo', hit_points: 10, level: 3, proficiency_bonus: 2, spell_caster: true },
    abilities: [ab('fue', 10), ab('des', 10), ab('con', 10), ab('int', 10), ab('sab', 16), ab('car', 10)],
    professions: [{ name: 'Druida', level: 3, hit_points_dice: 8, feats: [] }],
    spell_books: [{ profession_name: 'Druida', spell_ability_slug: 'sab', spell_save_dc: 13, spell_attack_bonus: 5,
      spells: [[1, [{ name: 'Dormir', level: 1, included: true }, { name: 'Escudo', level: 1, included: true, prepared: true }, { name: 'Fuera', level: 1 }, { name: 'Regalo', level: 1, included: true, label: ['Dote: Iniciado'] }]]] }] };
  const { character: c } = convertNivel20(raw);
  const by = Object.fromEntries(c.spellcasting.spells.map((s) => [s.name, s]));
  assert.equal(by['Dormir'].status, 'known'); assert.equal(by['Escudo'].status, 'prepared'); assert.equal(by['Regalo'].status, 'prepared'); assert.equal(by['Fuera'], undefined);
  assert.equal(c.combat.hitDicePools, null);
  assert.ok(c.pending.length > 0);
  assert.throws(() => convertNivel20({ abilities: [] }), /característica/);
});
t('store: upsertLibrary añade, actualiza y conserva el estado', () => {
  const mem = new Map(); const st = createStore({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) });
  st.init(raw);
  const r1 = st.upsertLibrary(JSON.parse(readFileSync(new URL('../data/characters/bob.json', import.meta.url))), true);
  assert.ok(r1.created); assert.equal(st.character.profile.name, 'Bob');
  st.state.hp = 11; st.saveState();
  const upd = JSON.parse(readFileSync(new URL('../data/characters/bob.json', import.meta.url))); upd.profile.alignment = 'Neutral';
  const r2 = st.upsertLibrary(upd, false);
  assert.ok(!r2.created); assert.equal(r2.id, r1.id); assert.equal(st.list().filter((c) => c.name === 'Bob').length, 1);
  assert.equal(st.character.profile.alignment, 'Neutral'); assert.equal(st.state.hp, 11);
  // el semilla (sin id de Level20) se identifica por nombre y no se duplica
  assert.equal(st.findLibrary(raw) != null, true);
  // importar la vista JSON cruda de Level20 la convierte
  const n = st.importData({ printable_hash: { info: { id: 7, name: 'Raw', hit_points: 5, level: 1 }, abilities: ['fue', 'des', 'con', 'int', 'sab', 'car'].map((slug) => ({ slug, total: 10, mod: 0 })) } });
  assert.equal(n, 1); assert.equal(st.character.profile.name, 'Raw');
});

t('level20sync: paquete con varias fichas, una de otro juego, y adopción de la ficha base sin id', async () => {
  const { parseLevel20Text, applyLevel20 } = await import('../js/level20sync.js');
  const mk = (id, name, lvl) => ({ info: { id, name, hit_points: 10, level: lvl, race_name: 'Humano' }, abilities: ['fue', 'des', 'con', 'int', 'sab', 'car'].map((slug) => ({ slug, total: 10, mod: 0 })), professions: [{ name: 'Guerrero', level: lvl, hit_points_dice: 10, feats: [] }] });
  const text = JSON.stringify({ format: 'dnd-dashboard-level20-bundle', version: 1, characters: [{ path: '/games/dnd-2024/characters/9-zyron-prueba', data: mk(9, 'Zyron prueba', 2) }, { path: '/games/dnd-2024/characters/8-x', data: mk(8, 'Nuevo', 1) }, { path: '/games/pf2/characters/7-otro', data: { otra: 1 } }] });
  const parsed = parseLevel20Text(text);
  assert.equal(parsed.filter((p) => p.error).length, 1);
  const mem = new Map(); const st = createStore({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) });
  st.init(raw);                                  // la ficha base «Zyron prueba» viene de Level20 y no trae id
  const rows = applyLevel20(st, parsed, false);
  assert.deepEqual(rows.map((r) => r.status), ['actualizado', 'añadido', 'omitido']);   // la base se adopta por nombre, no se duplica
  assert.equal(st.list().length, 2);
  assert.equal(st.list().find((c) => c.name === 'Zyron prueba').level20Id, 9);
  assert.throws(() => parseLevel20Text('{"x":1}'), /no parece datos de Level20/);
  assert.throws(() => parseLevel20Text(JSON.stringify({ format: 'dnd-dashboard-level20-bundle', characters: [] })), /ningún personaje/);
});

await Promise.all(pend);
console.log(`\n${n} pruebas OK`);
