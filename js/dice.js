// Motor de dados puro (sin DOM). Usa crypto.getRandomValues cuando existe.
export const DICE = [4, 6, 8, 10, 12, 20, 100];

export function randInt(max) {
  // entero uniforme en [1, max] sin sesgo de módulo
  const c = globalThis.crypto;
  if (c && c.getRandomValues) {
    const range = 0x100000000;
    const limit = range - (range % max);
    const buf = new Uint32Array(1);
    do { c.getRandomValues(buf); } while (buf[0] >= limit);
    return (buf[0] % max) + 1;
  }
  return Math.floor(Math.random() * max) + 1;
}

/** Tira n dados de `sides` caras. Devuelve la lista de resultados. */
export function rollDice(n, sides, rng = randInt) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng(sides));
  return out;
}

/**
 * Tirada de d20 con ventaja/desventaja (reglas 5e: se tiran dos d20 y se usa
 * el mayor con ventaja o el menor con desventaja; ventaja + desventaja se cancelan,
 * pero eso lo resuelve quien llama pasando mode='normal').
 */
export function rollD20(mode = 'normal', bonus = 0, rng = randInt) {
  const dice = mode === 'normal' ? [rng(20)] : [rng(20), rng(20)];
  let used = 0;
  if (mode === 'adv') used = dice[0] >= dice[1] ? 0 : 1;
  else if (mode === 'dis') used = dice[0] <= dice[1] ? 0 : 1;
  const natural = dice[used];
  return {
    kind: 'd20', mode, dice, used, natural, bonus,
    total: natural + bonus,
    crit: natural === 20, fumble: natural === 1,
  };
}

/** Parsea "2d6+1d4+3" / "1d8-1". Devuelve {terms:[{n,sides}|{flat}]} o null. */
export function parseExpr(expr) {
  const s = String(expr).replace(/\s+/g, '').toLowerCase();
  if (!s || !/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(s)) return null;
  const terms = [];
  const re = /([+-]?)(\d*)d(\d+)|([+-]?)(\d+)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[3]) {
      const sign = m[1] === '-' ? -1 : 1;
      const n = m[2] === '' ? 1 : parseInt(m[2], 10);
      const sides = parseInt(m[3], 10);
      if (n < 1 || n > 100 || sides < 2 || sides > 1000) return null;
      terms.push({ n, sides, sign });
    } else {
      terms.push({ flat: (m[4] === '-' ? -1 : 1) * parseInt(m[5], 10) });
    }
  }
  return terms.length ? { terms } : null;
}

/** Tira una expresión. `critDouble` duplica la cantidad de dados (daño crítico 5e). */
export function rollExpr(expr, { critDouble = false, rng = randInt } = {}) {
  const p = typeof expr === 'string' ? parseExpr(expr) : expr;
  if (!p) return null;
  let total = 0;
  const groups = [];
  let flat = 0;
  for (const t of p.terms) {
    if (t.flat !== undefined) { flat += t.flat; total += t.flat; continue; }
    const n = critDouble ? t.n * 2 : t.n;
    const dice = rollDice(n, t.sides, rng);
    const sum = dice.reduce((a, b) => a + b, 0) * t.sign;
    total += sum;
    groups.push({ sides: t.sides, sign: t.sign, dice });
  }
  return { kind: 'expr', groups, flat, total, crit: critDouble };
}

export const fmtMod = (n) => (n >= 0 ? `+${n}` : `${n}`);
