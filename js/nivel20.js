// Conversor de la vista JSON de una ficha de Nivel20 (Level20) al formato del panel.
// Es una función pura: no hace peticiones ni guarda nada. Solo lee datos que la propia ficha
// del usuario ya muestra. Lo que la ficha no trae queda en null y se anota en `pending`.
const AB = { fue: 'str', des: 'dex', con: 'con', int: 'int', sab: 'wis', car: 'cha' };
const AB_NAME = { fuerza: 'str', destreza: 'dex', constitucion: 'con', inteligencia: 'int', sabiduria: 'wis', carisma: 'cha' };
const PROF = { none: 0, proficient: 1, expertise: 2 };
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function strip(s) {
  return String(s == null ? '' : s).replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|li|div)>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
/** Recorta a n caracteres cortando en final de frase; marca con … */
export function cap(s, n) {
  s = strip(s);
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  return (i > n * 0.5 ? cut.slice(0, i + 1) : cut.replace(/\s+\S*$/, '')) + ' …';
}

function spellExtras(desc, level) {
  const out = { damage: null };
  const dm = /(\d+d\d+(?:\s*\+\s*\d+)?)\s+de\s+da[ñn]o\s+(?:de\s+)?([a-záéíóúñ]+)/i.exec(desc);
  const save = /\bTS\s*(FUE|DES|CON|INT|SAB|CAR)\b/i.exec(desc) || /salvaci[oó]n de (Fuerza|Destreza|Constituci[oó]n|Inteligencia|Sabidur[ií]a|Carisma)/i.exec(desc);
  const atk = /ataque (?:de conjuro|cuerpo a cuerpo|a distancia)/i.test(desc);
  if (dm) {
    let sv = null;
    if (save) sv = AB[plain(save[1]).slice(0, 3)] || AB_NAME[plain(save[1])] || null;
    out.damage = { dice: dm[1].replace(/\s/g, ''), type: dm[2].toLowerCase(), save: sv, attack: atk, cantripScaling: level === 0 && /\b5\b.*\b11\b.*\b17\b/.test(desc) };
  }
  return out;
}

function convertSpell(x, meta) {
  const desc = strip(x.description);
  const comps = [x.short_components || x.components, strip(x.component_material_description)].filter(Boolean).join(' · ');
  return {
    name: strip(x.name), level: x.level || 0, school: x.spell_school_name || null,
    castingTime: strip(x.short_casting_time || x.casting_time) || null, range: strip(x.range) || null,
    components: comps || null, duration: strip(x.duration) || null, ritual: !!x.ritual,
    description: cap(desc, 600), source: meta.source, category: meta.category, status: meta.status,
    castClass: meta.castClass || null, ...spellExtras(desc, x.level || 0),
  };
}

function splitEquipment(text) {
  const parts = []; let depth = 0, cur = '';
  for (const ch of String(text || '')) {
    if (ch === '(') depth++; if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  if (parts.length) { const last = parts.pop(); const m = /^(.*?)\s+y\s+([^()]*)$/.exec(last.trim()); if (m && depth === 0) { parts.push(m[1], m[2]); } else parts.push(last); }
  return parts.map((s) => s.trim()).filter(Boolean);
}

export function convertNivel20(raw, opts = {}) {
  const p = raw.printable_hash || raw;
  const info = p.info || {};
  const pb = info.proficiency_bonus || 2;
  const warnings = [];

  const abilities = {}, mods = {};
  for (const a of p.abilities || []) { const k = AB[a.slug]; if (k) { abilities[k] = a.total; mods[k] = a.mod; } }
  for (const k of Object.values(AB)) if (abilities[k] == null) throw new Error('La ficha no trae la característica ' + k);

  const saveProfs = [], saveExtra = {};
  for (const s of p.saving_throws || []) {
    const k = AB[s.ability]; if (!k) continue;
    const mult = PROF[s.proficiency] || 0;
    if (mult) saveProfs.push(k);
    const extra = s.total - (mods[k] + pb * mult);
    if (extra) saveExtra[k] = extra;
  }
  const skills = (p.skills || []).map((s) => {
    const k = AB[s.ability]; const mult = PROF[s.proficiency] || 0;
    const extra = s.total - (mods[k] + pb * mult);
    return { id: s.slug, name: s.name, ability: k, prof: mult, ...(extra ? { extra } : {}) };
  });

  const profs = p.professions || [];
  const classLine = info.level_desc || profs.map((x) => `${x.name} ${x.level}`).join(', ');
  const pools = [];   // una reserva por tipo de dado (clases con el mismo dado se suman)
  for (const x of profs) { if (!x.hit_points_dice) continue; const q = pools.find((y) => y.die === x.hit_points_dice); if (q) q.total += x.level; else pools.push({ die: x.hit_points_dice, total: x.level }); }
  const level = info.level || profs.reduce((a, x) => a + x.level, 0) || 1;

  // ---- conjuros ----
  let spellcasting = null;
  if (info.spell_caster || (p.spell_books || []).length) {
    const books = p.spell_books || [];
    const classBooks = books.filter((b) => b.spell_ability_slug);
    const slots = {};
    for (const [k, v] of Object.entries((p.resources && p.resources.spell_slots) || {})) if (/^[1-9]$/.test(k) && +v > 0) slots[k] = +v;
    const map = new Map();
    const put = (x, meta) => {
      const key = plain(x.name) + '|' + (x.level || 0);
      const prev = map.get(key);
      const label = (x.label || []).filter(Boolean)[0];
      const granted = !!label;
      const prepared = !!x.prepared || granted;   // «included» solo significa que está en su lista, no que esté preparado
      const cat = granted ? (/^dote/i.test(label) ? 'feat' : 'class') : meta.category;
      const sp = convertSpell(x, { source: label || meta.source, category: cat, status: prepared ? 'prepared' : 'known', castClass: meta.castClass });
      if (granted) sp.alwaysPrepared = true;   // la concede un rasgo/dote/subclase: no cuenta contra el límite de preparados
      if (!prev) map.set(key, sp);
      else { if (sp.status === 'prepared') prev.status = 'prepared'; if (!prev.castClass && sp.castClass) prev.castClass = sp.castClass; if (granted) { prev.source = sp.source; prev.category = cat; prev.alwaysPrepared = true; } }
    };
    for (const b of books) {
      const isClass = !!b.spell_ability_slug;
      for (const [lvl, arr] of b.spells || []) for (const x of arr) {
        const flagged = x.included || x.prepared || (x.label || []).length;
        if (isClass && !flagged) continue;                 // lista completa de la clase: solo lo marcado en la ficha
        put({ ...x, level: x.level ?? lvl }, { source: isClass ? b.profession_name : 'Libro de conjuros', category: isClass ? 'class' : 'other', status: 'known', castClass: isClass ? b.profession_name : null });
      }
    }
    spellcasting = {
      ability: classBooks.length ? AB[classBooks[0].spell_ability_slug] : 'int',
      dc: classBooks.length ? classBooks[0].spell_save_dc : null,
      attackBonus: classBooks.length ? classBooks[0].spell_attack_bonus : null,
      preparedLimit: classBooks.reduce((a, b) => a + (b.prepared_spells || 0), 0) || null,
      cantripsLimit: Math.max(0, ...classBooks.map((b) => +b.cantrips || 0)) || null,
      classes: classBooks.map((b) => ({ name: b.profession_name, ability: AB[b.spell_ability_slug], dc: b.spell_save_dc, attackBonus: b.spell_attack_bonus, prepared: b.prepared_spells || null, cantrips: +b.cantrips || null })),
      slots, spells: [...map.values()].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'es')),
    };
    if (!classBooks.length) warnings.push('La ficha no indica característica de lanzamiento: revisa Conjuros → Editar.');
  }

  // ---- rasgos ----
  const features = [];
  const addF = (name, desc, source) => { if (name) features.push({ name: strip(name), source, desc: cap(desc, 280) }); };
  const raceName = [info.race_name, info.subrace_name].filter(Boolean).join(' · ');
  for (const f of p.race_feats || []) addF(f.name, f.description, raceName || 'Especie');
  for (const pr of profs) for (const f of pr.feats || []) { if (f.visible === false) continue; addF(f.name, f.summary || f.description, `${pr.name}${f.required_level ? ' ' + f.required_level : ''}`); }
  for (const f of p.feats || []) addF(f.name, f.summary || f.description, 'Dote');
  if (p.background && p.background.feat_name) addF(p.background.feat_name, p.background.feat_description, 'Trasfondo');

  // ---- inventario ----
  const inv = []; let n = 0;
  const kindOf = (it, dflt) => (it.armor && it.armor.type === 'shield') || it.grants_armor ? 'armor' : it.grants_attack ? 'weapon' : /consum/i.test(it.group || '') ? 'consumable' : dflt;
  const itemsObj = p.items || {};
  for (const [bucket, dflt] of [['armas', 'weapon'], ['armaduras', 'armor'], ['equipo_de_aventuras', 'gear']]) {
    for (const it of itemsObj[bucket] || []) {
      const a = it.attack || {};
      const dmg = a.damage && a.damage.value ? String(a.damage.value).replace(/\s/g, '') : null;
      inv.push({ id: 'n20-' + (++n), name: strip(it.name), qty: 1, type: kindOf(it, dflt), equipped: it.location === 'equipped', weight: null, desc: cap(it.description, 200),
        attack: it.grants_attack && dmg && a.to_hit ? { bonus: a.to_hit.value || 0, damage: dmg, damageType: (a.damage.type || '').toLowerCase() } : null });
    }
  }
  const currency = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  const coin = { po: 'gp', pp: 'pp', pe: 'ep', pl: 'sp', pc: 'cp' };
  if (!inv.length) {
    for (const tok of splitEquipment(p.equipment)) {
      const m = /^(\d+)\s+(po|pp|pe|pl|pc)$/i.exec(tok);
      if (m) { currency[coin[m[2].toLowerCase()]] += +m[1]; continue; }
      const q = /^(\d+)\s+(.+)$/.exec(tok);
      inv.push({ id: 'n20-' + (++n), name: (q ? q[2] : tok).replace(/^./, (c) => c.toUpperCase()), qty: q ? +q[1] : 1, type: 'gear', equipped: false, weight: null, desc: '', attack: null });
    }
  }

  const f = p.fields || {}, bg = p.background || {};
  const trait = [bg.traits && 'Rasgos: ' + strip(bg.traits), bg.ideals && 'Ideales: ' + strip(bg.ideals), bg.bonds && 'Vínculos: ' + strip(bg.bonds), bg.flaws && 'Defectos: ' + strip(bg.flaws)].filter(Boolean).join('\n') || null;
  const prof = p.profs || {};
  const proficiencies = [...((prof.item_groups && prof.item_groups.proficient) || []), ...((prof.items && prof.items.proficient) || [])];
  if (f.idiomas) proficiencies.push('Idiomas: ' + strip(f.idiomas));
  const game = /\/games\/([^/]+)\//.exec(opts.path || '');
  const edition = game ? (game[1] === 'dnd-2024' ? 'D&D 5.2 (2024)' : game[1].includes('5e') || game[1] === 'dnd5e' ? 'D&D 5E (2014)' : null) : null;

  const pending = [];
  if (f.puntos_de_experiencia == null) pending.push('Puntos de experiencia');
  if (!f.historia) pending.push('Historia del personaje');
  if (!f.apariencia) pending.push('Descripción física');
  if (!trait) pending.push('Personalidad (rasgos, ideales, vínculos, defectos)');
  pending.push('Retrato local (se usa la imagen de Level20 solo si hay conexión)', 'Peso de los objetos',
    'Usos de recursos de clase por descanso (Level20 no los entrega estructurados: añádelos en Recursos)');
  if (!edition) pending.push('Edición del juego');

  const character = {
    schemaVersion: 1,
    source: { origin: 'Level20 (Nivel20)', level20Id: info.id || null, extractedAt: opts.date || new Date().toISOString().slice(0, 10), note: 'Textos de conjuros y rasgos resumidos; el original está en la ficha de Level20.' },
    profile: {
      name: strip(info.name), portrait: opts.portraitDataUrl || null, portraitUrl: info.image_url || null,
      edition: edition || 'D&D 5.2 (2024)', species: raceName, class: profs.map((x) => x.name).join(' / ') || null, classLine,
      subclass: profs.map((x) => x.archetype_name).filter(Boolean).join(' / ') || null, level, background: bg.name || null, backgroundText: strip(bg.description) || null,
      alignment: f.alineamiento || null, xp: f.puntos_de_experiencia == null ? null : +f.puntos_de_experiencia || null, campaign: info.campaign || null,
      appearance: [f.edad && 'Edad: ' + f.edad, f.apariencia && strip(f.apariencia)].filter(Boolean).join('\n') || null, personality: trait, backstory: f.historia ? strip(f.historia) : null,
    },
    abilities, proficiencyBonus: pb, saveProficiencies: saveProfs, ...(Object.keys(saveExtra).length ? { saveExtra } : {}), skills,
    combat: {
      hpMax: info.hit_points || 1, hitDie: (pools[0] && pools[0].die) || 8, hitDiceTotal: level,
      hitDicePools: pools.length > 1 ? pools.map(({ die, total }) => ({ die, total })) : null,
      ac: p.armor ? p.armor.normal : 10, initiativeBonus: (p.initiative ? p.initiative.total : mods.dex) - mods.dex,
      speed: (p.speed && p.speed.total) || info.speed || 30, speedUnit: 'ft', proficiencies, attacks: [],
    },
    spellcasting, features, resources: [], inventory: inv, currency, pending,
  };
  return { character, warnings };
}
