/* Explicaciones generales de reglas de D&D 5e (texto propio, no datos del personaje). */
import { h } from './ui.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const SKILLS = {
  acrobacias: ['Destreza', 'Mantener el equilibrio y salir bien parado de maniobras físicas difíciles.', 'Caminar por una cornisa o una cuerda, hacer una pirueta, mantenerte en pie sobre hielo, soltarte de un agarre con agilidad.'],
  atletismo: ['Fuerza', 'Esfuerzo físico bruto en situaciones difíciles.', 'Trepar un muro, nadar con corriente, saltar un barranco, empujar o derribar a alguien, forcejear.'],
  'conocimiento arcano': ['Inteligencia', 'Lo que sabes de magia: conjuros, objetos mágicos, símbolos arcanos, planos de existencia.', 'Reconocer un conjuro que ves lanzar, identificar el origen de un efecto mágico, recordar datos sobre criaturas o planos.'],
  engano: ['Carisma', 'Ocultar la verdad con palabras o actos para que otros crean algo falso.', 'Mentir con aplomo, disfrazarte, hacer un farol, hacerte pasar por otra persona, desorientar a un guardia.'],
  historia: ['Inteligencia', 'Lo que recuerdas de sucesos históricos, personajes, reinos, guerras y civilizaciones.', 'Saber quién gobernó un lugar, qué ocurrió en una batalla antigua o de dónde viene una tradición.'],
  interpretacion: ['Carisma', 'Entretener o impresionar a un público con tu arte.', 'Cantar, tocar un instrumento, actuar, bailar, contar una historia.'],
  intimidacion: ['Carisma', 'Influir en otros con amenazas, hostilidad o presencia imponente.', 'Hacer hablar a un prisionero, obligar a alguien a retroceder, imponer respeto en una negociación.'],
  investigacion: ['Inteligencia', 'Buscar pistas y deducir a partir de ellas.', 'Examinar una habitación en busca de un mecanismo, detectar un punto débil en una estructura, hallar la respuesta en un libro.'],
  'juego de manos': ['Destreza', 'Destreza manual y trucos de sigilo con las manos.', 'Robar una bolsa, colar o esconder un objeto pequeño, hacer un truco de prestidigitación.'],
  medicina: ['Sabiduría', 'Atender heridas y enfermedades.', 'Estabilizar a un aliado a 0 PG, diagnosticar una dolencia, reconocer la causa de una muerte.'],
  naturaleza: ['Inteligencia', 'Lo que sabes del mundo natural: terreno, plantas, animales, clima y ciclos naturales.', 'Identificar una planta o rastro, predecir el tiempo, saber si un alimento es comestible.'],
  percepcion: ['Sabiduría', 'Notar el entorno con los sentidos: ver, oír u oler algo.', 'Descubrir a alguien escondido, oír una conversación tras una puerta, advertir una emboscada.'],
  perspicacia: ['Sabiduría', 'Intuir las intenciones y el estado de ánimo de alguien.', 'Saber si te mienten, detectar nerviosismo, adivinar qué quiere en realidad un interlocutor.'],
  persuasion: ['Carisma', 'Influir con tacto, buena fe y encanto.', 'Negociar un trato, pedir un favor, calmar los ánimos, convencer a alguien con argumentos.'],
  religion: ['Inteligencia', 'Lo que sabes de deidades, ritos, símbolos sagrados y órdenes religiosas.', 'Reconocer un símbolo de culto, recordar un ritual, saber algo sobre muertos vivientes o fuerzas divinas.'],
  sigilo: ['Destreza', 'Moverte sin ser visto ni oído.', 'Avanzar sin hacer ruido, esconderte tras una columna, pasar junto a un guardia sin llamar la atención.'],
  supervivencia: ['Sabiduría', 'Sobrevivir y orientarte en la naturaleza.', 'Seguir un rastro, cazar, guiar a un grupo por terreno salvaje, evitar peligros naturales.'],
  'trato con animales': ['Sabiduría', 'Tratar, calmar y entender animales.', 'Calmar a una montura asustada, intuir las intenciones de una bestia, manejar a un animal domesticado.'],
};
// "intimidacion"/"engano" coinciden con el nombre sin acentos ("Intimidación", "Engaño")
const SKILL_ALIAS = { 'engano': 'engano', 'enganio': 'engano' };

export function skillInfo(name) { const k = norm(name).replace('ñ', 'n'); return SKILLS[SKILL_ALIAS[k] || k] || null; }

const ABS = {
  str: 'Potencia física. Se usa en ataques cuerpo a cuerpo, para cargar peso, trepar, saltar y empujar. Su salvación resiste ser derribado, agarrado o empujado.',
  dex: 'Agilidad, reflejos y equilibrio. Se usa en ataques a distancia y con armas sutiles, iniciativa, sigilo y acrobacias. Su salvación esquiva explosiones, trampas y efectos de área.',
  con: 'Aguante y salud. Suma a tus puntos de golpe por cada dado de golpe y se usa para mantener la concentración. Su salvación resiste venenos, enfermedades y fatiga.',
  int: 'Razonamiento y memoria. Rige los conocimientos (arcanos, historia, naturaleza, religión, investigación) y los conjuros de mago. Su salvación resiste ilusiones y ataques mentales.',
  wis: 'Percepción e intuición. Rige percepción, perspicacia, medicina, supervivencia y trato con animales, y los conjuros de clérigo y druida. Su salvación resiste hechizos y miedo.',
  cha: 'Fuerza de personalidad y presencia. Rige engaño, intimidación, interpretación y persuasión, y los conjuros de hechicero, bardo, brujo y paladín. Su salvación resiste destierros y control de la mente.',
};
export const abilityInfo = (a) => ABS[a] || null;

/** Texto enriquecido seguro: **negrita** y viñetas «* ». Solo crea nodos de texto. */
export function rich(text) {
  const parts = String(text || '').split(/\s\*\s(?=\*\*|[A-ZÁÉÍÓÚÑ¿¡])/);   // viñetas de Level20: «... * **Título.** ...»
  const inline = (s) => String(s).split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((seg) => (/^\*\*[^*]+\*\*$/.test(seg) ? h('strong', null, seg.slice(2, -2)) : seg));
  const box = h('div', { class: 'rich' });
  parts.forEach((p, i) => box.append(h('p', { class: i ? 'bullet' : '' }, inline(i ? p : p.replace(/^\*\s/, '')))));
  return box;
}
