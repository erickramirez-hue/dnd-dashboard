// Persistencia local (localStorage). Nunca guarda contraseñas ni tokens.
import { freshState, normalizeCharacter } from './rules.js';
import { convertNivel20 } from './nivel20.js';

const KEY = 'dnd-dashboard-v1';
const FORMAT = 'dnd-dashboard-backup';

/** localStorage si está disponible; si falla (modo privado, iframe sin permiso) usa memoria. */
function safeStorage() {
  try {
    const ls = globalThis.localStorage; const k = '__t'; ls.setItem(k, '1'); ls.removeItem(k); return ls;
  } catch {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), volatile: true };
  }
}

export function createStore(storage = safeStorage()) {
  let db = null;

  const read = () => {
    try { return JSON.parse(storage.getItem(KEY)); } catch { return null; }
  };
  const write = () => { try { storage.setItem(KEY, JSON.stringify(db)); } catch { /* cuota llena o bloqueado: seguimos en memoria */ } };
  const uid = () => 'c' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

  /** Mezcla el estado guardado con uno nuevo para tolerar campos añadidos en versiones futuras. */
  const fixState = (ch, st) => Object.assign(freshState(ch), st || {});

  return {
    get ready() { return !!db; },
    get volatile() { return !!storage.volatile; },
    /** Carga lo guardado; si no hay nada usa `seedCharacter`. */
    init(seedCharacter) {
      db = read();
      if (!db || !db.chars || !Object.keys(db.chars).length) {
        const ch = normalizeCharacter(seedCharacter);
        const id = uid();
        db = { active: id, chars: { [id]: { character: ch, state: freshState(ch) } } };
        write();
      }
      if (!db.chars[db.active]) db.active = Object.keys(db.chars)[0];
      return this;
    },
    /** Marcas internas de una sola vez (p. ej. migraciones). */
    meta(name) { return (db.meta && db.meta[name]) || null; },
    setMeta(name, value) { db.meta = db.meta || {}; db.meta[name] = value; write(); },
    flag(name) { return !!(db.flags && db.flags[name]); },
    setFlag(name) { db.flags = db.flags || {}; db.flags[name] = true; write(); },
    list() { return Object.entries(db.chars).map(([id, v]) => ({ id, name: v.character.profile.name, level: v.character.profile.level, cls: v.character.profile.classLine || v.character.profile.class, level20Id: (v.character.source && v.character.source.level20Id) || null })); },
    get activeId() { return db.active; },
    setActive(id) { if (db.chars[id]) { db.active = id; write(); } },
    get character() { return db.chars[db.active].character; },
    get state() {
      const e = db.chars[db.active];
      e.state = fixState(e.character, e.state);
      return e.state;
    },
    /** Guarda cambios al estado de sesión (HP, contadores, historial…). */
    saveState() { write(); },
    /** Reemplaza los datos del personaje (edición manual / subida de nivel / prompt). */
    updateCharacter(next) {
      const ch = normalizeCharacter(next);
      const e = db.chars[db.active];
      e.character = ch;
      e.state = fixState(ch, e.state);
      e.state.hp = Math.min(e.state.hp, ch.combat.hpMax);
      write();
    },
    addCharacter(raw, makeActive = true) {
      const ch = normalizeCharacter(raw);
      const id = uid();
      db.chars[id] = { character: ch, state: freshState(ch) };
      if (makeActive) db.active = id;
      write();
      return id;
    },
    removeActive() {
      const ids = Object.keys(db.chars);
      if (ids.length <= 1) return false;
      delete db.chars[db.active];
      db.active = Object.keys(db.chars)[0];
      write();
      return true;
    },
    /** Reinicia el estado de sesión (HP, usos, condiciones, historial) sin tocar la ficha. */
    resetSession() {
      const e = db.chars[db.active];
      e.state = freshState(e.character);
      write();
    },
    exportAll() {
      return { format: FORMAT, version: 1, exportedAt: new Date().toISOString(), active: db.active, chars: db.chars };
    },
    exportActive() {
      const e = db.chars[db.active];
      return { format: FORMAT, version: 1, exportedAt: new Date().toISOString(), active: db.active, chars: { [db.active]: e } };
    },
    /** Importa una copia de seguridad (completa o de un personaje) o una ficha suelta. */
    /** Busca un personaje ya guardado que corresponda a una ficha de la biblioteca (por id de Level20, o por nombre si no hay id). */
    findLibrary(raw) {
      const lid = raw.source && raw.source.level20Id, nm = String(raw.profile && raw.profile.name || '').trim().toLowerCase();
      for (const [id, v] of Object.entries(db.chars)) {
        const sid = v.character.source && v.character.source.level20Id;
        if (lid && sid) { if (lid === sid) return id; continue; }
        if (!lid && !sid && v.character.profile.name.trim().toLowerCase() === nm) return id;
      }
      // Ficha traída antes de Level20 sin id (p. ej. la ficha base): se adopta por nombre al llegar la versión con id.
      if (lid) for (const [id, v] of Object.entries(db.chars)) {
        const c = v.character;
        if (!(c.source && c.source.level20Id) && /level20|nivel20/i.test((c.source && c.source.origin) || '') && c.profile.name.trim().toLowerCase() === nm) return id;
      }
      return null;
    },
    /** Añade la ficha o, si ya existe, actualiza SOLO la ficha y conserva su estado de sesión (PG, usos, historial). */
    upsertLibrary(raw, makeActive = false) {
      const ch = normalizeCharacter(raw);
      const id = this.findLibrary(ch);
      if (id) {
        const e = db.chars[id];
        e.character = ch; e.state = fixState(ch, e.state); e.state.hp = Math.min(e.state.hp, ch.combat.hpMax);
        if (makeActive) db.active = id;
        write();
        return { id, created: false };
      }
      const nid = uid();
      db.chars[nid] = { character: ch, state: freshState(ch) };
      if (makeActive) db.active = nid;
      write();
      return { id: nid, created: true };
    },
    importData(obj) {
      if (obj && (obj.printable_hash || (Array.isArray(obj.abilities) && obj.info))) obj = convertNivel20(obj, { date: new Date().toISOString().slice(0, 10) }).character;
      if (obj && obj.format === FORMAT && obj.chars) {
        let n = 0;
        for (const v of Object.values(obj.chars)) {
          const ch = normalizeCharacter(v.character);
          const id = uid();
          db.chars[id] = { character: ch, state: fixState(ch, v.state) };
          db.active = id; n++;
        }
        write();
        return n;
      }
      this.addCharacter(obj, true);
      return 1;
    },
    wipeAll() { storage.removeItem(KEY); db = null; },
  };
}
