// Character data model: defaults + normalization so old/imported data always has every field.
import { ABILITIES, CLASSES, classInfo } from './rules.js';

export function uid() {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

const abil = (v) => Object.fromEntries(ABILITIES.map((a) => [a, v]));

export function defaults() {
  return {
    id: '', ruleset: '2024', name: 'New Hero', player: '', species: '', background: '',
    alignment: '', xp: 0, originFeat: '',
    classes: [{ name: 'Fighter', subclass: '', level: 1 }],
    abilities: abil(10), saveProf: abil(false), skills: {}, joat: false,
    ac: 10, initBonus: 0, speed: 30,
    hp: { cur: 10, max: 10, temp: 0 }, hdUsed: {}, death: { s: 0, f: 0 },
    inspiration: false, exhaustion: 0, conditions: [],
    attacks: [], masteries: '', actions: '', profs: '', languages: '',
    spell: { ability: '', slots: {}, pact: { used: 0 }, list: [] },
    money: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 }, items: [],
    features: '', feats: '', traits: '', backstory: '', notes: '',
    updated: 0,
  };
}

export const TEMPLATES = {
  classes: () => ({ name: '', subclass: '', level: 1 }),
  attacks: () => ({ name: '', bonus: '+0', damage: '', mastery: '', notes: '' }),
  'spell.list': () => ({ lvl: 0, name: '', prep: false, notes: '' }),
  items: () => ({ qty: 1, name: '', notes: '' }),
};

function merge(def, val) {
  if (Array.isArray(def)) return Array.isArray(val) ? val : def;
  if (def && typeof def === 'object') {
    const out = { ...(val && typeof val === 'object' && !Array.isArray(val) ? val : {}) };
    for (const k of Object.keys(def)) out[k] = merge(def[k], out[k]);
    return out;
  }
  if (val === undefined || val === null) return def;
  if (typeof def === 'number') { const n = Number(val); return Number.isFinite(n) ? n : def; }
  if (typeof def === 'boolean') return Boolean(val);
  return typeof val === 'string' ? val : String(val);
}

export function normalize(raw) {
  const c = merge(defaults(), raw || {});
  if (!c.id) c.id = uid();
  c.ruleset = c.ruleset === '2014' ? '2014' : '2024';
  if (!c.classes.length) c.classes = [TEMPLATES.classes()];
  c.classes = c.classes.map((x) => merge(TEMPLATES.classes(), x));
  c.attacks = c.attacks.map((x) => merge(TEMPLATES.attacks(), x));
  c.spell.list = c.spell.list.map((x) => merge(TEMPLATES['spell.list'](), x));
  c.items = c.items.map((x) => merge(TEMPLATES.items(), x));
  c.conditions = c.conditions.filter((x) => typeof x === 'string');
  return c;
}

export function newCharacter(ruleset) {
  const c = normalize({ ruleset });
  applyClassSaves(c);
  c.updated = Date.now();
  return c;
}

// Set saving-throw proficiencies from the first class, but only if none are set yet.
export function applyClassSaves(c) {
  if (ABILITIES.some((a) => c.saveProf[a])) return;
  const info = classInfo(c.classes[0] || {});
  for (const a of info.saves || []) c.saveProf[a] = true;
}

export const CLASS_NAMES = Object.keys(CLASSES);
