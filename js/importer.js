// Import from: share link (#c=), app link with #url=, D&D Beyond character link, any JSON URL, or pasted JSON.
import { normalize } from './model.js';
import { decodeShare, SHARE_FORMAT } from './share.js';
import { ABILITIES, SKILLS, mod, profBonus } from './rules.js';

export const DDB_RE = /dndbeyond\.com\/(?:profile\/[^/]+\/)?characters\/(\d+)/i;
export const ddbJsonUrl = (id) => `https://character-service.dndbeyond.com/character/v5/character/${id}`;

export class ImportError extends Error {
  constructor(msg, help) { super(msg); this.help = help; }
}

export async function importFromInput(input, fetchFn = fetch) {
  const text = String(input || '').trim();
  if (!text) throw new ImportError('Nothing to import.');
  if (text.startsWith('{')) {
    let j;
    try { j = JSON.parse(text); } catch { throw new ImportError('That JSON is incomplete or broken. Make sure you copied all of it.'); }
    return parseAny(j);
  }
  let url;
  try { url = new URL(text); } catch { throw new ImportError('Paste a link (https://...) or character JSON.'); }

  const c = url.hash.match(/[#&]c=([^&]+)/);
  if (c) return parseAny(await decodeShare(c[1]));
  const u = url.hash.match(/[#&]url=([^&]+)/);
  if (u) return importFromInput(decodeURIComponent(u[1]), fetchFn);

  const ddb = text.match(DDB_RE);
  const target = ddb ? ddbJsonUrl(ddb[1]) : url.href;
  let j;
  try {
    const res = await fetchFn(target, { credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    j = await res.json();
  } catch (e) {
    if (ddb) {
      throw new ImportError(
        `Couldn't load D&D Beyond character ${ddb[1]} directly (${e.message}).`,
        { ddbUrl: target },
      );
    }
    throw new ImportError(`Couldn't load that link (${e.message}). The site may block other apps from reading it.`);
  }
  return parseAny(j);
}

export function parseAny(j) {
  if (!j || typeof j !== 'object') throw new ImportError('Not a character.');
  if (j.format === SHARE_FORMAT && j.character) return normalize(j.character);
  if (j.format === SHARE_FORMAT && Array.isArray(j.characters)) return j.characters.map(normalize);
  if (j.data && Array.isArray(j.data.stats)) return fromDdb(j.data);
  if (Array.isArray(j.stats) && Array.isArray(j.classes)) return fromDdb(j);
  if (j.abilities && Array.isArray(j.classes)) return normalize(j);
  if (j.success === false) throw new ImportError('D&D Beyond says that character is private. Set it to Public and try again.');
  throw new ImportError("Didn't recognize that data as a character.");
}

const STAT = { 1: 'str', 2: 'dex', 3: 'con', 4: 'int', 5: 'wis', 6: 'cha' };
const STAT_NAME = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };
const PHB_2024_SOURCE = 145;

// Best-effort conversion of D&D Beyond character JSON. AC and attack bonuses are approximations.
export function fromDdb(d) {
  const mods = Object.values(d.modifiers || {}).flat().filter(Boolean);
  const modsOf = (type, sub) => mods.filter((m) => m.type === type && (sub === undefined || m.subType === sub));
  const val = (m) => Number(m.fixedValue ?? m.value ?? 0) || 0;
  const statVal = (arr, id) => (arr || []).find((s) => s.id === id)?.value;

  const abilities = {};
  for (const [id, a] of Object.entries(STAT)) {
    const n = Number(id);
    const override = statVal(d.overrideStats, n);
    if (override != null) { abilities[a] = override; continue; }
    let score = (statVal(d.stats, n) ?? 10) + (statVal(d.bonusStats, n) ?? 0);
    score += modsOf('bonus', `${STAT_NAME[a]}-score`).reduce((s, m) => s + val(m), 0);
    for (const m of modsOf('set', `${STAT_NAME[a]}-score`)) score = Math.max(score, val(m));
    abilities[a] = score;
  }

  const saveProf = {};
  for (const a of ABILITIES) saveProf[a] = modsOf('proficiency', `${STAT_NAME[a]}-saving-throws`).length > 0;
  const skills = {};
  for (const [k] of SKILLS) {
    if (modsOf('expertise', k).length) skills[k] = 2;
    else if (modsOf('proficiency', k).length) skills[k] = 1;
  }

  const classes = (d.classes || []).map((c) => ({
    name: c.definition?.name || '', subclass: c.subclassDefinition?.name || '', level: c.level || 1,
  }));
  const level = Math.max(1, classes.reduce((s, c) => s + c.level, 0));
  const prof = profBonus(level);
  const is2024 = (d.classes || []).some((c) => (c.definition?.sources || []).some((s) => s.sourceId === PHB_2024_SOURCE));

  const perLevel = modsOf('bonus', 'hit-points-per-level').reduce((s, m) => s + val(m), 0);
  const hpMax = d.overrideHitPoints ?? ((d.baseHitPoints || 0) + (mod(abilities.con) + perLevel) * level + (d.bonusHitPoints || 0));

  const inv = d.inventory || [];
  const items = inv.map((i) => ({
    qty: i.quantity || 1, name: i.definition?.name || 'Item', notes: i.equipped ? 'equipped' : '',
  }));

  // Weapons → attacks.
  const attacks = inv.filter((i) => i.definition?.filterType === 'Weapon').map((i) => {
    const def = i.definition;
    const props = (def.properties || []).map((p) => p.name);
    const strM = mod(abilities.str); const dexM = mod(abilities.dex);
    const abM = def.attackType === 2 ? dexM : props.includes('Finesse') ? Math.max(strM, dexM) : strM;
    const magic = (def.grantedModifiers || []).filter((m) => m.type === 'bonus' && m.subType === 'magic').reduce((s, m) => s + val(m), 0);
    const dmgMod = abM + magic;
    const dice = def.damage?.diceString || '';
    return {
      name: i.definition.name,
      bonus: `${abM + prof + magic >= 0 ? '+' : ''}${abM + prof + magic}`,
      damage: dice ? `${dice}${dmgMod ? (dmgMod > 0 ? '+' : '') + dmgMod : ''} ${def.damageType || ''}`.trim() : '',
      mastery: '',
      notes: props.join(', '),
    };
  });

  // AC (approximate).
  let ac = 10 + mod(abilities.dex);
  let armored = false;
  for (const i of inv.filter((x) => x.equipped && x.definition?.armorClass)) {
    const t = i.definition.armorTypeId; const base = i.definition.armorClass;
    if (t === 1) { ac = base + mod(abilities.dex); armored = true; }
    else if (t === 2) { ac = base + Math.min(mod(abilities.dex), 2); armored = true; }
    else if (t === 3) { ac = base; armored = true; }
  }
  if (!armored) {
    if (classes.some((c) => c.name === 'Barbarian')) ac += mod(abilities.con);
    else if (classes.some((c) => c.name === 'Monk')) ac += mod(abilities.wis);
  }
  if (inv.some((x) => x.equipped && x.definition?.armorTypeId === 4)) ac += 2;
  ac += modsOf('bonus', 'armor-class').reduce((s, m) => s + val(m), 0);

  // Spells.
  const spellRows = [];
  const seen = new Set();
  const addSpell = (s) => {
    const def = s.definition; if (!def || seen.has(def.name)) return;
    seen.add(def.name);
    spellRows.push({ lvl: def.level || 0, name: def.name, prep: Boolean(s.prepared || s.alwaysPrepared || def.level === 0), notes: '' });
  };
  for (const cs of d.classSpells || []) (cs.spells || []).forEach(addSpell);
  for (const group of Object.values(d.spells || {})) (group || []).forEach(addSpell);

  const featureNames = [];
  for (const c of d.classes || []) {
    for (const f of c.classFeatures || []) {
      const def = f.definition;
      if (def && (def.requiredLevel || 0) <= c.level && !featureNames.includes(def.name)) featureNames.push(def.name);
    }
  }
  const racial = (d.race?.racialTraits || []).map((t) => t.definition?.name).filter(Boolean);
  const friendly = (type, skip) => [...new Set(modsOf(type).map((m) => m.friendlySubtypeName).filter((n) => n && !skip(n)))];
  const skillNames = new Set(SKILLS.map((s) => s[1]));

  const notes = d.notes || {};
  const traits = d.traits || {};
  const join = (pairs) => pairs.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n\n');

  return normalize({
    id: d.id ? `ddb-${d.id}` : undefined,
    ruleset: is2024 ? '2024' : '2014',
    name: d.name || 'Imported Hero',
    species: d.race?.fullName || d.race?.baseName || '',
    background: d.background?.definition?.name || d.background?.customBackground?.name || '',
    xp: d.currentXp || 0,
    classes, abilities, saveProf, skills,
    joat: modsOf('half-proficiency', 'ability-checks').length > 0,
    ac,
    speed: d.race?.weightSpeeds?.normal?.walk || 30,
    hp: { max: hpMax, cur: Math.max(0, hpMax - (d.removedHitPoints || 0)), temp: d.temporaryHitPoints || 0 },
    inspiration: Boolean(d.inspiration),
    money: d.currencies || {},
    items, attacks,
    spell: { list: spellRows },
    features: [...racial.map((n) => `${n} (racial)`), ...featureNames].join('\n'),
    feats: (d.feats || []).map((f) => f.definition?.name).filter(Boolean).join('\n'),
    languages: friendly('language', () => false).join(', '),
    profs: friendly('proficiency', (n) => skillNames.has(n) || /saving throws/i.test(n)).join(', '),
    traits: join([['Personality', traits.personalityTraits], ['Ideals', traits.ideals], ['Bonds', traits.bonds], ['Flaws', traits.flaws], ['Appearance', traits.appearance]]),
    backstory: notes.backstory || '',
    notes: join([['Allies', notes.allies], ['Organizations', notes.organizations], ['Enemies', notes.enemies], ['Possessions', notes.personalPossessions], ['Holdings', notes.otherHoldings], ['Other', notes.otherNotes]]),
  });
}
