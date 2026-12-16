import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMonster, toRow, filterMonsters, splitRolls, parseSkills, skillsText, crLabel, xpForCr,
  profForCr, speedText, slugify, duplicate,
} from '../js/monsters.js';

const goblin = {
  index: 'srd_goblin', name: 'Goblin', type: 'Humanoid', size: 'Small', cr: 0.25, xp: 50, hp: 7, ac: 15,
  terrains: ['forest', 'plains'], source: 'srd', updated_at: '2026-12-16T00:00:00Z',
  statblock: {
    alignment: 'neutral evil', ac_detail: 'leather armor, shield', hit_dice: '2d6',
    speed: { walk: 30 }, abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
    skills: { stealth: 6 }, senses: 'darkvision 60 ft., passive Perception 9', languages: 'Common, Goblin',
    traits: [{ name: 'Nimble Escape', desc: 'Disengage or Hide as a bonus action.' }],
    actions: [{ name: 'Scimitar', desc: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.' }],
  },
};

test('normalize fills every field and keeps what was given', () => {
  const m = normalizeMonster(goblin);
  assert.equal(m.statblock.abilities.dex, 14);
  assert.deepEqual(m.statblock.saves, {});
  assert.deepEqual(m.statblock.reactions, []);
  assert.equal(m.xp, 50);
  const bare = normalizeMonster({ name: 'X', cr: 7, terrains: ['forest', 'moon'], statblock: { speed: { walk: 0, fly: 60 } } });
  assert.equal(bare.xp, 2900);
  assert.deepEqual(bare.terrains, ['forest']);
  assert.deepEqual(bare.statblock.speed, { fly: 60 });
  assert.equal(bare.source, 'custom');
  assert.equal(normalizeMonster({ cr: 3.5 }).cr, 0);
});

test('toRow drops updated_at, sets xp from cr, and drops empty entries', () => {
  const m = normalizeMonster(goblin);
  m.cr = 1; m.statblock.actions.push({ name: '', desc: '' });
  const row = toRow(m);
  assert.equal('updated_at' in row, false);
  assert.equal(row.xp, 200);
  assert.equal(row.statblock.actions.length, 1);
  assert.match(toRow({ name: 'Bog Hag' }).index, /^custom_bog-hag_[0-9a-z]{4}$/);
});

test('slugify and duplicate make a new custom monster', () => {
  assert.equal(slugify('Ötyugh, Elder!', () => 0), 'custom_otyugh-elder_0000');
  const d = duplicate(normalizeMonster(goblin), () => 0.5);
  assert.equal(d.source, 'custom');
  assert.equal(d.name, 'Goblin (copy)');
  assert.notEqual(d.index, goblin.index);
});

test('cr helpers', () => {
  assert.equal(crLabel(0.125), '1/8'); assert.equal(crLabel(0.5), '1/2'); assert.equal(crLabel(17), '17');
  assert.equal(xpForCr(0.25), 50); assert.equal(xpForCr(30), 155000);
  assert.equal(profForCr(0.25), 2); assert.equal(profForCr(5), 3); assert.equal(profForCr(17), 6); assert.equal(profForCr(30), 9);
});

test('speed and skills text', () => {
  assert.equal(speedText({ speed: { walk: 10, swim: 40, fly: 80 }, hover: true }), '10 ft., fly 80 ft. (hover), swim 40 ft.');
  assert.equal(speedText({ speed: {}, hover: false }), '0 ft.');
  assert.deepEqual(parseSkills('Perception +10, Sleight of Hand +4; stealth −1, junk'), { perception: 10, sleight_of_hand: 4, stealth: -1 });
  assert.equal(skillsText({ animal_handling: 3, stealth: -1 }), 'Animal Handling +3, Stealth -1');
});

test('filter by words, terrain (incl. any), cr range and source', () => {
  const list = [
    normalizeMonster(goblin),
    normalizeMonster({ index: 'a', name: 'Wanderer', type: 'Fey', cr: 2, terrains: ['any'] }),
    normalizeMonster({ index: 'b', name: 'Ancient Red Dragon', type: 'Dragon', size: 'Gargantuan', cr: 24, terrains: ['mountain'], source: 'srd' }),
  ];
  const names = (f) => filterMonsters(list, f).map((m) => m.name);
  assert.deepEqual(names({}), ['Ancient Red Dragon', 'Goblin', 'Wanderer']);
  assert.deepEqual(names({ q: 'red garg' }), ['Ancient Red Dragon']);
  assert.deepEqual(names({ terrain: 'forest' }), ['Goblin', 'Wanderer']);
  assert.deepEqual(names({ terrain: 'any' }), ['Wanderer']);
  assert.deepEqual(names({ crMin: '1', crMax: '5' }), ['Wanderer']);
  assert.deepEqual(names({ source: 'custom' }), ['Wanderer']);
});

test('splitRolls finds attack bonuses and dice', () => {
  const parts = splitRolls('Melee Weapon Attack: +4 to hit, reach 5 ft. Hit: 5 (1d6 + 2) slashing, plus 3 (1d6) fire.');
  assert.deepEqual(parts.filter((p) => p.roll).map((p) => [p.text, p.roll, p.kind]), [
    ['+4', 'd20+4', 'hit'], ['(1d6 + 2)', '1d6+2', 'dmg'], ['(1d6)', '1d6', 'dmg'],
  ]);
  assert.equal(parts.map((p) => p.text).join(''), 'Melee Weapon Attack: +4 to hit, reach 5 ft. Hit: 5 (1d6 + 2) slashing, plus 3 (1d6) fire.');
  assert.deepEqual(splitRolls('Melee Attack Roll: +9, reach 15 ft. Hit: 12 (2d6 − 1) Bludgeoning').filter((p) => p.roll).map((p) => p.roll), ['d20+9', '2d6-1']);
  assert.deepEqual(splitRolls('No rolls here, DC 14.'), [{ text: 'No rolls here, DC 14.' }]);
});
