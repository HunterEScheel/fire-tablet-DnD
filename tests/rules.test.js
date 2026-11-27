import test from 'node:test';
import assert from 'node:assert/strict';
import { derive, casterLevel, slotTable, pactSlots, rollExpr } from '../js/rules.js';
import { newCharacter, normalize } from '../js/model.js';
import { encodeShare, decodeShare } from '../js/share.js';
import { parseAny, importFromInput } from '../js/importer.js';

const mk = (ruleset, classes, extra = {}) => normalize({ ruleset, classes, ...extra });

test('proficiency bonus & skills', () => {
  const c = mk('2014', [{ name: 'Rogue', level: 5 }], { abilities: { dex: 16 }, skills: { stealth: 2, acrobatics: 1 } });
  const d = derive(c);
  assert.equal(d.prof, 3);
  assert.equal(d['skill.stealth'], 3 + 6);
  assert.equal(d['skill.acrobatics'], 3 + 3);
  assert.equal(d['skill.athletics'], 0);
});

test('half-caster slots differ by edition at level 1', () => {
  assert.deepEqual(slotTable(mk('2014', [{ name: 'Paladin', level: 1 }])), []);
  assert.deepEqual(slotTable(mk('2024', [{ name: 'Paladin', level: 1 }])), [2]);
  assert.deepEqual(slotTable(mk('2014', [{ name: 'Paladin', level: 5 }])), [4, 2]);
});

test('multiclass caster level', () => {
  assert.equal(casterLevel(mk('2014', [{ name: 'Wizard', level: 3 }, { name: 'Paladin', level: 3 }])), 4);
  assert.equal(casterLevel(mk('2024', [{ name: 'Wizard', level: 3 }, { name: 'Paladin', level: 3 }])), 5);
  assert.equal(casterLevel(mk('2014', [{ name: 'Fighter', subclass: 'Eldritch Knight', level: 3 }])), 1);
});

test('warlock pact slots', () => {
  assert.deepEqual(pactSlots(mk('2024', [{ name: 'Warlock', level: 11 }])), { count: 3, level: 5 });
  assert.equal(pactSlots(mk('2024', [{ name: 'Fighter', level: 11 }])), null);
});

test('exhaustion by edition', () => {
  const base = { abilities: { dex: 14 }, speed: 30, hp: { max: 40, cur: 40 }, exhaustion: 4 };
  const d14 = derive(mk('2014', [{ name: 'Fighter', level: 1 }], base));
  assert.equal(d14.speed, 15); assert.equal(d14.hpMax, 20); assert.equal(d14.init, 2);
  const d24 = derive(mk('2024', [{ name: 'Fighter', level: 1 }], base));
  assert.equal(d24.speed, 10); assert.equal(d24.hpMax, 40); assert.equal(d24.init, 2 - 8);
});

test('new character gets class saves', () => {
  const c = newCharacter('2024');
  assert.equal(c.saveProf.str, true); assert.equal(c.saveProf.con, true); assert.equal(c.saveProf.dex, false);
});

test('dice expressions', () => {
  const r = rollExpr('2d6+1d4-1', () => 3);
  assert.equal(r.total, 3 + 3 + 3 - 1);
  assert.equal(rollExpr('slashing'), null);
});

test('share link round trip', async () => {
  const c = mk('2014', [{ name: 'Bard', level: 4 }], { name: 'Lia ✨', notes: 'x'.repeat(2000) });
  const p = await encodeShare(c);
  assert.equal(p[0], 'z');
  const back = parseAny(await decodeShare(p));
  assert.equal(back.name, 'Lia ✨'); assert.equal(back.ruleset, '2014'); assert.equal(back.id, c.id);
  const viaLink = await importFromInput(`https://example.com/sheets/#c=${p}`);
  assert.equal(viaLink.classes[0].name, 'Bard');
});

test('D&D Beyond JSON import', async () => {
  const ddb = { success: true, data: {
    id: 42, name: 'Thorin', currentXp: 900, baseHitPoints: 28, removedHitPoints: 5, temporaryHitPoints: 0,
    stats: [1, 2, 3, 4, 5, 6].map((id) => ({ id, value: [15, 12, 14, 8, 10, 13][id - 1] })),
    bonusStats: [], overrideStats: [],
    race: { fullName: 'Mountain Dwarf', weightSpeeds: { normal: { walk: 25 } } },
    classes: [{ level: 3, definition: { name: 'Fighter', sources: [{ sourceId: 145 }] }, subclassDefinition: { name: 'Champion' } }],
    modifiers: {
      race: [{ type: 'bonus', subType: 'constitution-score', value: 2 }, { type: 'language', friendlySubtypeName: 'Dwarvish' }],
      class: [{ type: 'proficiency', subType: 'strength-saving-throws' }, { type: 'proficiency', subType: 'athletics', friendlySubtypeName: 'Athletics' }],
      background: [{ type: 'expertise', subType: 'history' }],
    },
    inventory: [
      { equipped: true, quantity: 1, definition: { name: 'Chain Mail', armorClass: 16, armorTypeId: 3 } },
      { equipped: true, quantity: 1, definition: { name: 'Longsword', filterType: 'Weapon', attackType: 1, damage: { diceString: '1d8' }, damageType: 'Slashing', properties: [{ name: 'Versatile' }] } },
    ],
    currencies: { gp: 15 }, classSpells: [], spells: {},
  } };
  const c = parseAny(ddb);
  assert.equal(c.id, 'ddb-42'); assert.equal(c.ruleset, '2024');
  assert.equal(c.abilities.con, 16); assert.equal(c.ac, 16); assert.equal(c.speed, 25);
  assert.equal(c.hp.max, 28 + 3 * 3); assert.equal(c.hp.cur, 37 - 5);
  assert.equal(c.saveProf.str, true); assert.equal(c.skills.athletics, 1); assert.equal(c.skills.history, 2);
  assert.equal(c.attacks[0].bonus, '+4'); assert.equal(c.attacks[0].damage, '1d8+2 Slashing');
  assert.equal(c.languages, 'Dwarvish'); assert.equal(c.money.gp, 15);

  const fake = async () => ({ ok: true, json: async () => ddb });
  const viaUrl = await importFromInput('https://www.dndbeyond.com/characters/42', fake);
  assert.equal(viaUrl.name, 'Thorin');
  const failing = async () => { throw new Error('CORS'); };
  await assert.rejects(importFromInput('https://www.dndbeyond.com/profile/x/characters/42', failing), (e) => e.help?.ddbUrl.includes('/42'));
});
