// Generación y actualización de personajes mediante prompt.
// La app NO llama a ninguna IA ni guarda claves: construye un prompt para que el usuario
// lo pegue en la IA que prefiera y luego importa el JSON que le devuelva.

const SCHEMA = `{
  "schemaVersion": 1,
  "profile": {
    "name": "string", "edition": "D&D 5.2 (2024)" | "D&D 5E (2014)", "species": "string",
    "class": "string", "subclass": "string|null", "level": 1-20, "background": "string",
    "alignment": "string|null", "xp": "number|null", "appearance": "string|null",
    "personality": "string|null", "backstory": "string|null", "portrait": null
  },
  "abilities": { "str": 8-20, "dex": 8-20, "con": 8-20, "int": 8-20, "wis": 8-20, "cha": 8-20 },
  "proficiencyBonus": number,
  "saveProficiencies": ["str"|"dex"|"con"|"int"|"wis"|"cha"],
  "skills": [ { "id": "string", "name": "string", "ability": "str|dex|con|int|wis|cha", "prof": 0|1|2 } ],
  "combat": { "hpMax": number, "hitDie": 6|8|10|12, "hitDiceTotal": number, "ac": number,
              "initiativeBonus": 0, "speed": number, "speedUnit": "m"|"ft", "proficiencies": ["string"],
              "attacks": [] },
  "spellcasting": null | { "ability": "int|wis|cha", "dc": number, "attackBonus": number,
      "preparedLimit": number|null, "cantripsLimit": number|null, "slots": { "1": number, "2": number },
      "spells": [ { "name": "string", "level": 0-9, "school": "string", "castingTime": "string",
        "range": "string|null", "components": "string", "duration": "string", "description": "string",
        "source": "string", "category": "class|feat|species|item|other",
        "status": "known|prepared|cantrip",
        "damage": null | { "dice": "1d8", "type": "string", "save": "str|dex|con|int|wis|cha|null",
                           "attack": true|false, "cantripScaling": true|false } } ] },
  "features": [ { "name": "string", "source": "string", "desc": "string" } ],
  "resources": [ { "id": "string", "name": "string", "max": number, "recharge": "short|long|manual", "desc": "string" } ],
  "inventory": [ { "id": "string", "name": "string", "qty": number, "type": "weapon|armor|magic|tool|gear|consumable",
                   "equipped": true|false, "weight": number|null, "desc": "string",
                   "attack": null | { "bonus": number, "damage": "1d8+3", "damageType": "string" } } ],
  "currency": { "pp": 0, "gp": 0, "ep": 0, "sp": 0, "cp": 0 },
  "pending": ["string"]
}`;

const RULES = `Reglas de salida:
- Responde SOLO con un bloque JSON válido (sin comentarios ni texto fuera del JSON).
- Usa las reglas oficiales de la edición indicada. No inventes conjuros, objetos ni rasgos que no existan en las reglas; si dudas de un dato, déjalo en null y añádelo a "pending".
- Los modificadores, salvaciones y totales de habilidad los calcula la app a partir de las características, "prof" (0 sin competencia, 1 competente, 2 pericia) y el bonificador de competencia: no los incluyas.
- Incluye las 18 habilidades estándar con su característica asociada.
- "hpMax" debe coincidir con la clase, el nivel y la CON. "ac" debe coincidir con la armadura equipada.
- Textos en español.`;

export function buildCreatePrompt({ concept, edition, level, extras }) {
  return `Eres un experto en Dungeons & Dragons. Crea un personaje jugador completo y legal.

Edición: ${edition}
Nivel: ${level}
Concepto del personaje: ${concept || '(libre: propón algo coherente y original)'}
${extras ? `Indicaciones adicionales: ${extras}\n` : ''}
Devuelve el personaje con exactamente esta estructura JSON:
${SCHEMA}

${RULES}`;
}

export function buildUpdatePrompt({ character, request }) {
  return `Eres un experto en Dungeons & Dragons. Te paso la ficha actual de un personaje en JSON y un cambio que quiero aplicar. Devuelve la ficha COMPLETA actualizada (misma estructura), conservando todo lo que no cambie.

Cambio solicitado: ${request || '(describe aquí el cambio)'}

Ficha actual:
${JSON.stringify(stripForPrompt(character), null, 2)}

Estructura esperada:
${SCHEMA}

${RULES}
- Conserva los "id" existentes de recursos y objetos.`;
}

function stripForPrompt(ch) {
  const c = structuredClone(ch);
  if (c.profile) c.profile.portrait = null; // las imágenes en base64 no caben en un prompt
  delete c.source;
  return c;
}

/** Extrae el primer objeto JSON de una respuesta de IA (acepta ```json ... ```). */
export function extractJson(text) {
  if (!text || !text.trim()) throw new Error('Pega primero la respuesta de la IA.');
  let s = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  if (fence) s = fence[1].trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('No encontré un objeto JSON en el texto.');
  try { return JSON.parse(s.slice(a, b + 1)); }
  catch (e) { throw new Error('JSON inválido: ' + e.message); }
}
