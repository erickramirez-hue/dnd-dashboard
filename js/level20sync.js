/* Importación de fichas de Level20 (una ficha suelta o el paquete que genera el código de la consola). */
import { extractJson } from './generator.js';
import { convertNivel20 } from './nivel20.js';

const isRaw = (o) => !!(o && (o.printable_hash || (Array.isArray(o.abilities) && o.info)));
export const isBundle = (o) => !!(o && o.format === 'dnd-dashboard-level20-bundle' && Array.isArray(o.characters));

/** Analiza el texto pegado. Devuelve [{ name, character, warnings, error }]; nunca lanza por una ficha mala. */
export function parseLevel20Text(text, date = new Date().toISOString().slice(0, 10)) {
  const obj = extractJson(text);
  const items = isBundle(obj) ? obj.characters.map((c) => ({ raw: c.data, path: c.path })) : isRaw(obj) ? [{ raw: obj }] : null;
  if (!items) throw new Error('Esto no parece datos de Level20. Pega el resultado del código de la consola (o la vista .json de una ficha).');
  if (!items.length) throw new Error('El paquete no trae ningún personaje. ¿Tienes personajes en «Mis personajes» de Level20?');
  return items.map((it) => {
    try { const { character, warnings } = convertNivel20(it.raw, { path: it.path, date }); return { name: character.profile.name, character, warnings }; }
    catch (e) { return { name: (it.path || 'ficha').split('/').pop(), error: e.message }; }   // p. ej. un personaje de otro juego
  });
}

/** Aplica los personajes al almacén (añade o actualiza sin duplicar; conserva PG, usos e historial). */
export function applyLevel20(store, parsed, activateFirst = false) {
  return parsed.map((p, i) => {
    if (p.error) return { name: p.name, status: 'omitido', detail: p.error };
    const prev = store.findLibrary(p.character);
    const before = prev ? store.list().find((c) => c.id === prev) : null;
    const r = store.upsertLibrary(p.character, activateFirst && i === 0);
    return { name: p.name, status: r.created ? 'añadido' : 'actualizado', detail: r.created ? `nivel ${p.character.profile.level}` : (before && before.level !== p.character.profile.level ? `nivel ${before.level} → ${p.character.profile.level}` : `nivel ${p.character.profile.level}`), warnings: p.warnings.length };
  });
}
