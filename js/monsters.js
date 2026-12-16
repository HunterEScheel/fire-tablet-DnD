// Monster statblocks: pure helpers (no DOM, no network) so they can be tested in node.
//
// A monster is one row of hexmap.bestiary in the shared Supabase project (schema in the
// jaeg.click repo, hexmap_0010_bestiary_statblocks.sql). The Guild Hexmap reads the same
// rows for random encounters, so `terrains`, `cr` and `xp` matter there.

export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
export const TYPES = ['Aberration', 'Beast', 'Celestial', 'Construct', 'Dragon', 'Elemental', 'Fey', 'Fiend',
  'Giant', 'Humanoid', 'Monstrosity', 'Ooze', 'Plant', 'Undead'];
// Hex terrains of the Guild Hexmap. 'any' = rolled in every terrain; none = never rolled randomly.
export const TERRAINS = ['any', 'forest', 'plains', 'mountain', 'swamp', 'desert', 'snow', 'water'];
export const SPEEDS = ['walk', 'burrow', 'climb', 'fly', 'swim'];
export const ABILS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABIL_LABEL = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
export const ABIL_NAME = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
export const LISTS = [
  ['traits', 'Traits'], ['actions', 'Actions'], ['bonus_actions', 'Bonus Actions'],
  ['reactions', 'Reactions'], ['legendary_actions', 'Legendary Actions'],
];

const XP_BY_CR = {
  0: 10, 0.125: 25, 0.25: 50, 0.5: 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900,
  8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000,
  17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000, 24: 62000,
  25: 75000, 26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000,
};
export const CRS = Object.keys(XP_BY_CR).map(Number).sort((a, b) => a - b);

export function xpForCr(cr) { return XP_BY_CR[Number(cr)] ?? 0; }
export function crLabel(cr) {
  const n = Number(cr);
  return n === 0.125 ? '1/8' : n === 0.25 ? '1/4' : n === 0.5 ? '1/2' : String(n);
}
export function profForCr(cr) { return Math.max(2, Math.floor((Math.max(1, Number(cr)) - 1) / 4) + 2); }
export const abilMod = (score) => Math.floor(((Number(score) || 10) - 10) / 2);
export const sign = (n) => (n >= 0 ? '+' : '') + n;

const str = (v) => (v == null ? '' : String(v));
const int = (v, d = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const entries = (a) => (Array.isArray(a) ? a : [])
  .filter((x) => x && (str(x.name).trim() || str(x.desc).trim()))
  .map((x) => ({ name: str(x.name), desc: str(x.desc), ...(x.cost > 1 ? { cost: int(x.cost, 1) } : {}) }));

/** Any row-ish object → a complete monster with every field present. */
export function normalizeMonster(row = {}) {
  const sb = row.statblock && typeof row.statblock === 'object' ? row.statblock : {};
  const cr = CRS.includes(Number(row.cr)) ? Number(row.cr) : 0;
  const abilities = {}; const saves = {}; const skills = {}; const speed = {};
  for (const a of ABILS) {
    abilities[a] = int(sb.abilities?.[a], 10);
    if (sb.saves?.[a] != null && sb.saves[a] !== '') saves[a] = int(sb.saves[a]);
  }
  for (const [k, v] of Object.entries(sb.skills || {})) if (v != null && v !== '') skills[k] = int(v);
  for (const s of SPEEDS) if (int(sb.speed?.[s]) > 0) speed[s] = int(sb.speed[s]);
  const m = {
    index: str(row.index),
    name: str(row.name),
    size: str(row.size) || 'Medium',
    type: str(row.type),
    cr,
    xp: xpForCr(cr),
    hp: int(row.hp),
    ac: int(row.ac, 10),
    terrains: (Array.isArray(row.terrains) ? row.terrains : []).filter((t) => TERRAINS.includes(t)),
    source: row.source === 'srd' ? 'srd' : 'custom',
    updated_at: row.updated_at || null,
    statblock: {
      alignment: str(sb.alignment), ac_detail: str(sb.ac_detail), hit_dice: str(sb.hit_dice),
      speed, hover: Boolean(sb.hover), abilities, saves, skills,
      vulnerabilities: str(sb.vulnerabilities), resistances: str(sb.resistances),
      immunities: str(sb.immunities), condition_immunities: str(sb.condition_immunities),
      senses: str(sb.senses), languages: str(sb.languages),
      environments: Array.isArray(sb.environments) ? sb.environments.map(str) : [],
      notes: str(sb.notes),
    },
  };
  for (const [k] of LISTS) m.statblock[k] = entries(sb[k]);
  return m;
}

/** A monster → the row to upsert (only the table's columns; server sets updated_at). */
export function toRow(m) {
  const n = normalizeMonster(m);
  if (!n.index) n.index = slugify(n.name);
  const { updated_at: _u, ...row } = n;
  return row;
}

export function slugify(name, rnd = Math.random) {
  const base = str(name).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-') || 'monster';
  return `custom_${base}_${Math.floor(rnd() * 36 ** 4).toString(36).padStart(4, '0')}`;
}

export function newMonster() {
  return normalizeMonster({ name: '', size: 'Medium', type: 'Beast', cr: 1, hp: 10, ac: 12, terrains: [], statblock: { speed: { walk: 30 }, languages: '—' } });
}

/** Copy of a monster as a new custom monster. */
export function duplicate(m, rnd) {
  const c = normalizeMonster(JSON.parse(JSON.stringify(m)));
  c.name = `${c.name} (copy)`; c.source = 'custom'; c.index = slugify(c.name, rnd); c.updated_at = null;
  return c;
}

export function speedText(sb) {
  const parts = SPEEDS.filter((s) => sb.speed[s]).map((s) => (s === 'walk' ? `${sb.speed[s]} ft.` : `${s} ${sb.speed[s]} ft.${s === 'fly' && sb.hover ? ' (hover)' : ''}`));
  return parts.join(', ') || '0 ft.';
}

export const skillLabel = (k) => k.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export const skillKey = (label) => label.trim().toLowerCase().replace(/\s+/g, '_');

/** "Perception +5, Stealth +6" ⇄ { perception: 5, stealth: 6 } */
export function skillsText(skills) {
  return Object.entries(skills).map(([k, v]) => `${skillLabel(k)} ${sign(v)}`).join(', ');
}
export function parseSkills(text) {
  const out = {};
  for (const part of str(text).split(/[,;\n]/)) {
    const m = part.match(/^\s*([a-z][a-z ']*?)\s*([+\-−]?\s*\d+)\s*$/i);
    if (m) out[skillKey(m[1])] = int(m[2].replace(/[\s−]/g, (c) => (c === '−' ? '-' : '')));
  }
  return out;
}

/** Filter + sort for the list view. */
export function filterMonsters(list, { q = '', terrain = '', source = '', crMin = '', crMax = '' } = {}) {
  const words = str(q).toLowerCase().split(/\s+/).filter(Boolean);
  const lo = crMin === '' ? -1 : Number(crMin); const hi = crMax === '' ? Infinity : Number(crMax);
  return list.filter((m) => {
    if (source && m.source !== source) return false;
    if (terrain && !(m.terrains.includes(terrain) || (terrain !== 'any' && m.terrains.includes('any')))) return false;
    if (m.cr < lo || m.cr > hi) return false;
    const hay = `${m.name} ${m.type} ${m.size}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Split statblock text into plain text and tappable rolls. Recognizes attack bonuses
 * ("+9 to hit", "Attack Roll: +9") and dice in parentheses ("12 (2d6 + 5)").
 * Returns [{ text }] / [{ text, roll: 'd20+9' | '2d6+5', kind: 'hit' | 'dmg' }].
 */
export function splitRolls(text) {
  const s = str(text);
  const re = /([+\-−]\d+)(?= to hit)|(?<=Attack Roll: )([+\-−]\d+)|\((\d+d\d+(?:\s*[+\-−]\s*\d+)?)\)/g;
  const out = []; let last = 0; let m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    const bonus = m[1] || m[2];
    if (bonus) out.push({ text: m[0], roll: `d20${bonus.replace('−', '-')}`, kind: 'hit' });
    else out.push({ text: m[0], roll: m[3].replace(/\s+/g, '').replace('−', '-'), kind: 'dmg' });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}
