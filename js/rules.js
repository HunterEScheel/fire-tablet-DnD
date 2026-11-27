// Rules data + derived-stat math for 2014 (5e) and 2024 (5.5e) character sheets.

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABILITY_NAMES = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution',
  int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma',
};

// [key, label, ability] — keys match D&D Beyond subType slugs.
export const SKILLS = [
  ['acrobatics', 'Acrobatics', 'dex'], ['animal-handling', 'Animal Handling', 'wis'],
  ['arcana', 'Arcana', 'int'], ['athletics', 'Athletics', 'str'],
  ['deception', 'Deception', 'cha'], ['history', 'History', 'int'],
  ['insight', 'Insight', 'wis'], ['intimidation', 'Intimidation', 'cha'],
  ['investigation', 'Investigation', 'int'], ['medicine', 'Medicine', 'wis'],
  ['nature', 'Nature', 'int'], ['perception', 'Perception', 'wis'],
  ['performance', 'Performance', 'cha'], ['persuasion', 'Persuasion', 'cha'],
  ['religion', 'Religion', 'int'], ['sleight-of-hand', 'Sleight of Hand', 'dex'],
  ['stealth', 'Stealth', 'dex'], ['survival', 'Survival', 'wis'],
];

export const CONDITIONS = [
  'Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible',
  'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious',
];

// cast: full | half (Paladin/Ranger) | half-up (Artificer) | pact (Warlock)
export const CLASSES = {
  Artificer: { hd: 8, saves: ['con', 'int'], cast: 'half-up', ability: 'int' },
  Barbarian: { hd: 12, saves: ['str', 'con'], mastery: true },
  Bard: { hd: 8, saves: ['dex', 'cha'], cast: 'full', ability: 'cha' },
  Cleric: { hd: 8, saves: ['wis', 'cha'], cast: 'full', ability: 'wis' },
  Druid: { hd: 8, saves: ['int', 'wis'], cast: 'full', ability: 'wis' },
  Fighter: { hd: 10, saves: ['str', 'con'], mastery: true },
  Monk: { hd: 8, saves: ['str', 'dex'] },
  Paladin: { hd: 10, saves: ['wis', 'cha'], cast: 'half', ability: 'cha', mastery: true },
  Ranger: { hd: 10, saves: ['str', 'dex'], cast: 'half', ability: 'wis', mastery: true },
  Rogue: { hd: 8, saves: ['dex', 'int'], mastery: true },
  Sorcerer: { hd: 6, saves: ['con', 'cha'], cast: 'full', ability: 'cha' },
  Warlock: { hd: 8, saves: ['wis', 'cha'], cast: 'pact', ability: 'cha' },
  Wizard: { hd: 6, saves: ['int', 'wis'], cast: 'full', ability: 'int' },
};

export const RULESETS = {
  2014: {
    label: '2014 (5e)', species: 'Race', insp: 'Inspiration',
    exhaustion: ['None', 'Disadv. on ability checks', 'Speed halved', 'Disadv. on attacks & saves',
      'HP max halved', 'Speed 0', 'Dead'],
  },
  2024: {
    label: '2024 (5.5e)', species: 'Species', insp: 'Heroic Inspiration',
    exhaustion: [0, 1, 2, 3, 4, 5, 6].map((n) =>
      n === 0 ? 'None' : n === 6 ? 'Dead' : `−${2 * n} to d20 Tests, −${5 * n} ft speed`),
  },
};

// Full-caster slot table, index = caster level.
const SLOTS = [
  [], [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

export const mod = (score) => Math.floor(((Number(score) || 0) - 10) / 2);
export const profBonus = (level) => 2 + Math.floor((Math.min(Math.max(level, 1), 20) - 1) / 4);

export function classInfo(c) {
  const key = Object.keys(CLASSES).find((k) => k.toLowerCase() === String(c.name || '').trim().toLowerCase());
  const base = key ? CLASSES[key] : { hd: 8, saves: [] };
  if (!base.cast && /eldritch knight|arcane trickster/i.test(c.subclass || '')) {
    return { ...base, cast: 'third', ability: 'int' };
  }
  return base;
}

export function totalLevel(ch) {
  return Math.max(1, ch.classes.reduce((s, c) => s + (Number(c.level) || 0), 0));
}

export function casterLevel(ch) {
  const casters = ch.classes.filter((c) => c.level > 0 && classInfo(c).cast && classInfo(c).cast !== 'pact');
  const multi = casters.length > 1;
  const is2024 = ch.ruleset === '2024';
  let lvl = 0;
  for (const c of casters) {
    const L = Number(c.level) || 0;
    switch (classInfo(c).cast) {
      case 'full': lvl += L; break;
      case 'half-up': lvl += Math.ceil(L / 2); break;
      case 'half':
        // 2024: round up everywhere. 2014: single-class table starts at L2; multiclass rounds down.
        if (is2024) lvl += Math.ceil(L / 2);
        else lvl += multi ? Math.floor(L / 2) : (L < 2 ? 0 : Math.ceil(L / 2));
        break;
      case 'third': lvl += multi ? Math.floor(L / 3) : (L < 3 ? 0 : Math.ceil(L / 3)); break;
    }
  }
  return Math.min(lvl, 20);
}

export function slotTable(ch) {
  return SLOTS[casterLevel(ch)] || [];
}

export function pactSlots(ch) {
  const w = ch.classes.find((c) => classInfo(c).cast === 'pact');
  const L = w ? Number(w.level) || 0 : 0;
  if (L < 1) return null;
  const count = L >= 17 ? 4 : L >= 11 ? 3 : L >= 2 ? 2 : 1;
  const level = Math.min(5, Math.ceil(L / 2));
  return { count, level };
}

// Hit dice pool grouped by die size, e.g. {10: 5, 8: 2}.
export function hitDicePool(ch) {
  const pool = {};
  for (const c of ch.classes) {
    const L = Number(c.level) || 0;
    if (L <= 0) continue;
    const hd = classInfo(c).hd;
    pool[hd] = (pool[hd] || 0) + L;
  }
  return pool;
}

export function defaultSpellAbility(ch) {
  for (const c of ch.classes) {
    const info = classInfo(c);
    if (info.ability) return info.ability;
  }
  return 'int';
}

// All computed numbers the UI shows. Keys match data-out attributes.
export function derive(ch) {
  const d = {};
  const level = totalLevel(ch);
  const prof = profBonus(level);
  const ex = Math.min(Math.max(Number(ch.exhaustion) || 0, 0), 6);
  const is2024 = ch.ruleset === '2024';
  const exPen = is2024 ? 2 * ex : 0; // 2024: −2 per level to every d20 Test
  d.level = level;
  d.prof = prof;
  d.exPen = exPen;
  for (const a of ABILITIES) {
    const m = mod(ch.abilities[a]);
    d[`mod.${a}`] = m - exPen;
    d[`save.${a}`] = m + (ch.saveProf[a] ? prof : 0) - exPen;
  }
  for (const [k, , a] of SKILLS) {
    const mult = Number(ch.skills[k]) || 0;
    const half = ch.joat && mult === 0 ? Math.floor(prof / 2) : 0;
    const raw = mod(ch.abilities[a]) + prof * mult + half;
    d[`skill.${k}`] = raw - exPen;
    if (k === 'perception') d.pp = 10 + raw;
  }
  d.init = mod(ch.abilities.dex) + (Number(ch.initBonus) || 0) - exPen;

  const speed = Number(ch.speed) || 0;
  if (is2024) d.speed = Math.max(0, speed - 5 * ex);
  else d.speed = ex >= 5 ? 0 : ex >= 2 ? Math.floor(speed / 2) : speed;
  d.speedNote = d.speed !== speed ? `eff. ${d.speed} ft` : '';

  const hpMax = Number(ch.hp.max) || 0;
  d.hpMax = !is2024 && ex >= 4 ? Math.floor(hpMax / 2) : hpMax;
  d.hpNote = d.hpMax !== hpMax ? `halved: ${d.hpMax}` : '';
  d.exNote = ex ? (is2024 ? RULESETS[2024].exhaustion[ex]
    : RULESETS[2014].exhaustion.slice(1, ex + 1).join('; ')) : '';

  const sa = ch.spell.ability || defaultSpellAbility(ch);
  d.spellAbility = sa;
  d.spellDC = 8 + prof + mod(ch.abilities[sa]);
  d.spellAtk = prof + mod(ch.abilities[sa]) - exPen;
  d.slots = slotTable(ch);
  d.pact = pactSlots(ch);

  const pool = hitDicePool(ch);
  d.hitDice = pool;
  d.hitDiceText = Object.keys(pool).sort((a, b) => b - a).map((k) => `${pool[k]}d${k}`).join(' + ');

  // 2014 exhaustion grants disadvantage instead of a flat penalty.
  d.disChecks = !is2024 && ex >= 1;
  d.disAttacksSaves = !is2024 && ex >= 3;
  return d;
}

// Roll a dice expression like "1d8+3", "2d6 + 1d4 - 1". Returns {total, detail} or null.
export function rollExpr(expr, rnd = d20Random) {
  const s = String(expr || '').replace(/\s+/g, '').toLowerCase();
  const re = /([+-]?)(\d*)d(\d+)|([+-]?)(\d+)/g;
  let m; let total = 0; const parts = []; let any = false;
  while ((m = re.exec(s))) {
    any = true;
    if (m[3]) {
      const n = Math.min(Number(m[2] || 1), 100); const sides = Number(m[3]);
      const rolls = Array.from({ length: n }, () => rnd(sides));
      const sum = rolls.reduce((a, b) => a + b, 0) * (m[1] === '-' ? -1 : 1);
      total += sum; parts.push(`${m[1] || (parts.length ? '+' : '')}${n}d${sides}[${rolls.join(',')}]`);
    } else {
      const v = Number(m[5]) * (m[4] === '-' ? -1 : 1);
      total += v; parts.push(`${v < 0 ? '' : parts.length ? '+' : ''}${v}`);
    }
  }
  return any ? { total, detail: parts.join(' ') } : null;
}

export function d20Random(sides = 20) {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] % sides) + 1;
}
