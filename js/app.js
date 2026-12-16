import {
  ABILITIES, ABILITY_NAMES, SKILLS, CONDITIONS, RULESETS, derive, rollExpr, d20Random, mod, classInfo,
} from './rules.js';
import { newCharacter, normalize, uid, TEMPLATES, CLASS_NAMES, applyClassSaves } from './model.js';
import * as store from './store.js';
import { shareUrl, decodeShare, SHARE_FORMAT } from './share.js';
import { importFromInput, parseAny } from './importer.js';
import { createMonsterView } from './monsterview.js';
import { takeAuthRedirect } from './supa.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sign = (n) => (n >= 0 ? '+' : '') + n;

let chars = store.loadAll();
let ch = null;
let tab = store.getPref('tab') || 'main';
let view = store.getPref('view') === 'monsters' ? 'monsters' : 'sheets';
let rollMode = 'normal';
let editSlots = false;
let D = {};

const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.'); const last = ks.pop();
  let t = o;
  for (const k of ks) { if (t[k] == null || typeof t[k] !== 'object') t[k] = {}; t = t[k]; }
  t[last] = v;
}

/* ---------- saving ---------- */
let saveTimer = 0;
function save(now) {
  if (ch) { ch.updated = Date.now(); chars[ch.id] = ch; }
  clearTimeout(saveTimer);
  const run = () => { if (!store.saveAll(chars)) toast('⚠ Could not save — storage full or blocked', 'bad'); };
  if (now) run(); else saveTimer = setTimeout(run, 400);
}
// Fire tablets kill background tabs aggressively: flush on hide.
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });
window.addEventListener('pagehide', () => save(true));

/* ---------- field builders ---------- */
function inp(path, o = {}) {
  const val = getPath(ch, path);
  const t = o.numn ? 'type="number" inputmode="numeric" data-t="numn"' : o.num ? 'type="number" inputmode="numeric" data-t="num"' : 'type="text"';
  return `<input ${t} data-k="${path}" value="${esc(val)}"${o.ph != null ? ` placeholder="${esc(o.ph)}"` : ''}`
    + `${o.cls ? ` class="${o.cls}"` : ''}${o.list ? ` list="${o.list}"` : ''}${o.s ? ' data-s="1"' : ''}`
    + ` aria-label="${esc(o.label || path)}" autocomplete="off">`;
}
const chk = (path, label = '') => `<label class="chk"><input type="checkbox" data-k="${path}" data-t="bool"${getPath(ch, path) ? ' checked' : ''}> ${label}</label>`;
const area = (path, label, rows = 6) => `<label class="f"><span>${label}</span><textarea data-k="${path}" rows="${rows}">${esc(getPath(ch, path))}</textarea></label>`;
function sel(path, opts, o = {}) {
  const cur = String(getPath(ch, path) ?? '');
  return `<select data-k="${path}"${o.num ? ' data-t="num"' : ''}${o.s ? ' data-s="1"' : ''} aria-label="${esc(o.label || path)}">`
    + opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === cur ? ' selected' : ''}>${esc(l)}</option>`).join('') + '</select>';
}
const pips = (path, n, cls) => `<span class="pips ${cls}">${Array.from({ length: n }, (_, i) =>
  `<button class="pip${(getPath(ch, path) || 0) > i ? ' on' : ''}" data-act="pip" data-k="${path}" data-n="${i + 1}" aria-label="${i + 1}"></button>`).join('')}</span>`;
const out = (key, f) => `<b data-out="${key}"${f ? ` data-f="${f}"` : ''}></b>`;
const del = (list, i) => `<button class="x" data-act="del" data-list="${list}" data-i="${i}" aria-label="Remove">✕</button>`;

/* ---------- views ---------- */
function summary() {
  const cls = ch.classes.filter((c) => c.name).map((c) => `${c.name}${c.subclass ? ` (${c.subclass})` : ''} ${c.level}`).join(' / ');
  return `<div class="summary"><h1>${esc(ch.name || 'Unnamed')}</h1>
    <span class="muted">${esc([ch.species, cls].filter(Boolean).join(' · '))}</span>
    <span class="badge r${ch.ruleset}">${RULESETS[ch.ruleset].label}</span></div>`;
}

function strip() {
  return `<div class="card strip">
    <div class="stat"><span>AC</span>${inp('ac', { num: 1, cls: 'big', label: 'Armor class' })}</div>
    <button class="stat tap" data-act="roll" data-r="init" data-n="Initiative" data-kind="check"><span>Init</span>${out('init', 'sign')}</button>
    <div class="stat"><span>Speed</span>${inp('speed', { num: 1, cls: 'big', label: 'Speed' })}<small data-out="speedNote"></small></div>
    <div class="stat"><span>Prof</span>${out('prof', 'sign')}</div>
    <div class="stat hp"><span>Hit Points</span>
      <div class="hprow">${inp('hp.cur', { num: 1, cls: 'big', label: 'Current HP' })}<i>/</i>${inp('hp.max', { num: 1, cls: 'mid', label: 'Max HP' })}</div>
      <div class="hprow"><small>Temp</small>${inp('hp.temp', { num: 1, cls: 'mid', label: 'Temp HP' })}<small data-out="hpNote" class="warn"></small></div>
    </div>
    <div class="stat adj">
      <input id="amt" type="number" inputmode="numeric" placeholder="Amount" aria-label="Amount">
      <div class="btns"><button class="btn bad" data-act="dmg">Damage</button><button class="btn ok" data-act="heal">Heal</button></div>
    </div>
    <div class="stat"><span>Death Saves</span><div class="ds">✓ ${pips('death.s', 3, 'ok')}</div><div class="ds">✗ ${pips('death.f', 3, 'bad')}</div></div>
    <div class="stat"><span>${ch.ruleset === '2024' ? 'Heroic Insp.' : 'Inspiration'}</span>${chk('inspiration')}</div>
    <div class="stat"><span>Exhaustion</span>${sel('exhaustion', [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n]), { num: 1, label: 'Exhaustion' })}<small data-out="exNote" class="warn"></small></div>
    <div class="stat"><span>Roll mode · Rest</span><div class="seg">${['dis', 'normal', 'adv'].map((m) => `<button data-act="mode" data-m="${m}" class="${rollMode === m ? 'on' : ''}">${m === 'normal' ? 'Norm' : m === 'adv' ? 'Adv' : 'Dis'}</button>`).join('')}</div>
      <div class="btns"><button class="btn sm" data-act="short">Short rest</button><button class="btn sm" data-act="long">Long rest</button></div></div>
  </div>
  <div class="conds">${CONDITIONS.map((c) => `<button class="chip${ch.conditions.includes(c) ? ' on' : ''}" data-act="cond" data-c="${c}">${c}</button>`).join('')}</div>`;
}

const PROF_ICON = ['○', '●', '◉'];

function tabMain() {
  const pool = D.hitDice;
  const hd = Object.keys(pool).sort((a, b) => b - a).map((k) => {
    const used = Number(ch.hdUsed[k]) || 0;
    return `<div class="hd"><b>d${k}</b> <span>${pool[k] - used} / ${pool[k]} left</span>
      <button class="btn sm" data-act="spendhd" data-d="${k}"${used >= pool[k] ? ' disabled' : ''}>Spend 1</button></div>`;
  }).join('');
  return `<div class="cols">
    <div class="card"><h3>Abilities</h3><div class="abil">${ABILITIES.map((a) => `
      <div class="ab">
        <div class="abn">${ABILITY_NAMES[a]}</div>
        <button class="mod tap" data-act="roll" data-r="mod.${a}" data-n="${ABILITY_NAMES[a]} check" data-kind="check" data-out="mod.${a}" data-f="sign"></button>
        ${inp(`abilities.${a}`, { num: 1, cls: 'score', label: `${ABILITY_NAMES[a]} score` })}
        <div class="save">${chk(`saveProf.${a}`)}<button class="tap" data-act="roll" data-r="save.${a}" data-n="${ABILITY_NAMES[a]} save" data-kind="save">Save ${out(`save.${a}`, 'sign')}</button></div>
      </div>`).join('')}</div>
      <p class="line">Passive Perception ${out('pp')}${ch.ruleset === '2024' ? '' : ''}</p>
      <label class="f inl"><span>Initiative bonus</span>${inp('initBonus', { num: 1, cls: 'mid' })}</label>
      <h3>Hit Dice</h3>${hd || '<p class="muted">Add a class level.</p>'}
    </div>
    <div class="card"><h3>Skills <small class="muted">tap ○ to cycle prof / expertise</small></h3><ul class="skills">${SKILLS.map(([k, n, a]) => {
      const p = Number(ch.skills[k]) || 0;
      return `<li><button class="prof p${p}" data-act="skill" data-s="${k}" aria-label="Proficiency">${PROF_ICON[p]}</button>
        <button class="tap sk" data-act="roll" data-r="skill.${k}" data-n="${n}" data-kind="check"><span>${n}</span><small>${a}</small>${out(`skill.${k}`, 'sign')}</button></li>`;
    }).join('')}</ul>
      ${chk('joat', 'Jack of All Trades')}
    </div>
    <div class="card">${area('profs', 'Proficiencies (armor, weapons, tools)', 4)}${area('languages', 'Languages', 2)}</div>
  </div>`;
}

function tabCombat() {
  const is2024 = ch.ruleset === '2024';
  return `<div class="card"><h3>Attacks</h3>
    <div class="list">${ch.attacks.map((x, i) => `<div class="row item">
      <label class="f grow"><span>Name</span>${inp(`attacks.${i}.name`)}</label>
      <label class="f sm"><span>Hit</span>${inp(`attacks.${i}.bonus`, { cls: 'mid' })}</label>
      <label class="f"><span>Damage</span>${inp(`attacks.${i}.damage`, { ph: '1d8+3 slashing' })}</label>
      ${is2024 ? `<label class="f"><span>Mastery</span>${inp(`attacks.${i}.mastery`, { ph: 'Sap, Vex…' })}</label>` : ''}
      <label class="f grow"><span>Notes</span>${inp(`attacks.${i}.notes`)}</label>
      <div class="btns"><button class="btn" data-act="atk" data-i="${i}">Attack</button><button class="btn" data-act="dmgroll" data-i="${i}">Dmg</button></div>
      ${del('attacks', i)}</div>`).join('')}</div>
    <button class="btn" data-act="add" data-list="attacks">+ Attack</button>
  </div>
  ${is2024 ? `<div class="card">${area('masteries', 'Weapon Mastery (2024) — weapons you can use mastery with', 2)}</div>` : ''}
  <div class="card">${area('actions', 'Actions, bonus actions & reactions', 8)}</div>`;
}

function tabSpells() {
  const auto = D.slots;
  const rows = [];
  for (let l = 1; l <= 9; l++) {
    const s = ch.spell.slots[l] || {};
    const max = s.max != null && s.max !== '' ? Number(s.max) : (auto[l - 1] || 0);
    if (!max && !editSlots) continue;
    const used = Math.min(Number(s.used) || 0, max);
    rows.push(`<div class="slot"><b>${l}</b>
      <span class="pips">${Array.from({ length: max }, (_, i) => `<button class="pip${i < used ? ' on' : ''}" data-act="slot" data-l="${l}" data-n="${i + 1}" aria-label="slot"></button>`).join('')}</span>
      ${editSlots ? `<label class="f inl"><span>max</span>${inp(`spell.slots.${l}.max`, { numn: 1, cls: 'mid', ph: auto[l - 1] || 0, s: 1 })}</label>` : `<small class="muted">${max - used} left</small>`}
    </div>`);
  }
  const pact = D.pact;
  if (pact) {
    const used = Math.min(Number(ch.spell.pact.used) || 0, pact.count);
    rows.push(`<div class="slot pact"><b>Pact L${pact.level}</b><span class="pips">${Array.from({ length: pact.count }, (_, i) =>
      `<button class="pip${i < used ? ' on' : ''}" data-act="pact" data-n="${i + 1}" aria-label="pact slot"></button>`).join('')}</span><small class="muted">short rest</small></div>`);
  }
  ch.spell.list.sort((a, b) => (a.lvl - b.lvl) || String(a.name).localeCompare(String(b.name)));
  let lastLvl = -1;
  const spells = ch.spell.list.map((s, i) => {
    const head = s.lvl !== lastLvl ? `<h4>${s.lvl === 0 ? 'Cantrips' : `Level ${s.lvl}`}</h4>` : '';
    lastLvl = s.lvl;
    return `${head}<div class="row item">
      <label class="f xs"><span>Lv</span>${inp(`spell.list.${i}.lvl`, { num: 1, s: 1, cls: 'mid' })}</label>
      <label class="f grow"><span>Spell</span>${inp(`spell.list.${i}.name`)}</label>
      <div class="f xs"><span>Prep</span>${chk(`spell.list.${i}.prep`)}</div>
      <label class="f grow"><span>Notes</span>${inp(`spell.list.${i}.notes`, { ph: 'range, dmg, conc…' })}</label>
      ${del('spell.list', i)}</div>`;
  }).join('');
  return `<div class="card"><div class="row">
      <label class="f"><span>Casting ability</span>${sel('spell.ability', [['', `Auto (${D.spellAbility.toUpperCase()})`], ...ABILITIES.map((a) => [a, ABILITY_NAMES[a]])])}</label>
      <div class="stat"><span>Save DC</span>${out('spellDC')}</div>
      <button class="stat tap" data-act="roll" data-r="spellAtk" data-n="Spell attack" data-kind="attack"><span>Spell Attack</span>${out('spellAtk', 'sign')}</button>
    </div>
    <h3>Slots <button class="btn sm" data-act="editslots">${editSlots ? 'Done' : 'Edit max'}</button></h3>
    ${rows.join('') || '<p class="muted">No slots. Tap “Edit max” to add some manually.</p>'}
  </div>
  <div class="card"><h3>Spells</h3>${spells}<button class="btn" data-act="add" data-list="spell.list">+ Spell</button></div>`;
}

function tabGear() {
  return `<div class="card"><h3>Coins</h3><div class="row">${['cp', 'sp', 'ep', 'gp', 'pp'].map((c) =>
    `<label class="f sm"><span>${c.toUpperCase()}</span>${inp(`money.${c}`, { num: 1 })}</label>`).join('')}</div></div>
  <div class="card"><h3>Equipment</h3>${ch.items.map((x, i) => `<div class="row item">
      <label class="f xs"><span>Qty</span>${inp(`items.${i}.qty`, { num: 1, cls: 'mid' })}</label>
      <label class="f grow"><span>Item</span>${inp(`items.${i}.name`)}</label>
      <label class="f grow"><span>Notes</span>${inp(`items.${i}.notes`)}</label>
      ${del('items', i)}</div>`).join('')}
    <button class="btn" data-act="add" data-list="items">+ Item</button></div>`;
}

function tabFeatures() {
  return `<div class="cols2">
    <div class="card">${area('features', 'Class & species features', 16)}</div>
    <div class="card">${area('feats', ch.ruleset === '2024' ? 'Feats (incl. origin feat)' : 'Feats', 8)}</div>
  </div>`;
}

function tabBio() {
  const R = RULESETS[ch.ruleset];
  return `<div class="card">
    <div class="row">
      <label class="f grow"><span>Name</span>${inp('name', { s: 1 })}</label>
      <label class="f grow"><span>Player</span>${inp('player')}</label>
      <label class="f"><span>Ruleset</span>${sel('ruleset', [['2014', RULESETS[2014].label], ['2024', RULESETS[2024].label]], { s: 1 })}</label>
    </div>
    <div class="row">
      <label class="f grow"><span>${R.species}</span>${inp('species', { s: 1 })}</label>
      <label class="f grow"><span>Background</span>${inp('background')}</label>
      <label class="f"><span>Alignment</span>${inp('alignment')}</label>
      <label class="f sm"><span>XP</span>${inp('xp', { num: 1 })}</label>
    </div>
    ${ch.ruleset === '2024' ? `<div class="row"><label class="f grow"><span>Origin feat</span>${inp('originFeat')}</label></div>
      <p class="hint">2024: put your background's ability increases (+2/+1 or +1/+1/+1) straight into the scores.</p>` : ''}
    <h3>Classes <small class="muted">total level ${out('level')}</small></h3>
    ${ch.classes.map((c, i) => `<div class="row item">
      <label class="f grow"><span>Class</span>${inp(`classes.${i}.name`, { list: 'classList', s: 1 })}</label>
      <label class="f grow"><span>Subclass</span>${inp(`classes.${i}.subclass`, { s: 1 })}</label>
      <label class="f xs"><span>Level</span>${inp(`classes.${i}.level`, { num: 1, s: 1, cls: 'mid' })}</label>
      ${ch.classes.length > 1 ? del('classes', i) : ''}</div>`).join('')}
    <button class="btn" data-act="add" data-list="classes">+ Multiclass</button>
  </div>
  <div class="cols2">
    <div class="card">${area('traits', 'Personality, ideals, bonds, flaws', 8)}</div>
    <div class="card">${area('backstory', 'Backstory', 8)}</div>
  </div>
  <div class="card">${area('notes', 'Notes', 10)}</div>`;
}

const TABS = { main: ['Main', tabMain], combat: ['Combat', tabCombat], spells: ['Spells', tabSpells], gear: ['Gear', tabGear], features: ['Features', tabFeatures], bio: ['Bio', tabBio] };

function welcome() {
  return `<div class="card welcome"><h1>Tabletop Sheets</h1>
    <p>Fast, offline D&D character sheets. Data stays on this tablet.</p>
    <div class="btns big"><button class="btn" data-act="new" data-r="2024">New 2024 character</button>
    <button class="btn" data-act="new" data-r="2014">New 2014 character</button>
    <button class="btn" data-act="import">Import from link</button></div></div>`;
}

function render() {
  document.body.classList.toggle('mon', view === 'monsters');
  $('#viewBtn').textContent = view === 'monsters' ? 'Sheets' : 'Monsters';
  if (view === 'monsters') { monsters.enter(); return; }
  updateCharSelect();
  if (!ch) { $('#app').innerHTML = welcome(); return; }
  D = derive(ch);
  if (!TABS[tab]) tab = 'main';
  $('#app').innerHTML = summary() + strip()
    + `<nav class="tabs">${Object.entries(TABS).map(([k, [l]]) => `<button data-act="tab" data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</nav>`
    + `<section id="tab">${TABS[tab][1]()}</section>`;
  refresh();
}

function renderTab() {
  D = derive(ch);
  $('#tab').innerHTML = TABS[tab][1]();
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
  refresh();
}

function refresh() {
  D = derive(ch);
  for (const el of $$('[data-out]')) {
    const v = D[el.dataset.out];
    el.textContent = v == null ? '' : el.dataset.f === 'sign' && typeof v === 'number' ? sign(v) : v;
  }
}

function updateCharSelect() {
  const list = Object.values(chars).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  $('#charSel').innerHTML = list.length
    ? list.map((c) => `<option value="${esc(c.id)}"${ch && c.id === ch.id ? ' selected' : ''}>${esc(c.name || 'Unnamed')}</option>`).join('')
    : '<option>No characters</option>';
  $('#charSel').disabled = !list.length;
  for (const b of $$('[data-need-char]')) b.disabled = !ch;
}

function select(id) {
  view = 'sheets'; store.setPref('view', view);
  ch = chars[id] || null;
  store.setPref('current', ch ? ch.id : null);
  render();
  window.scrollTo(0, 0);
}

/* ---------- rolling ---------- */
function d20(kindDis) {
  const a = d20Random(20); const b = d20Random(20);
  let mode = rollMode;
  if (kindDis) mode = mode === 'adv' ? 'normal' : 'dis'; // adv + dis cancel
  if (mode === 'adv') return { v: Math.max(a, b), txt: `adv ${a}/${b}` };
  if (mode === 'dis') return { v: Math.min(a, b), txt: `dis ${a}/${b}${kindDis && rollMode !== 'dis' ? ' (exhaustion)' : ''}` };
  return { v: a, txt: `${a}` };
}

function rollD20(name, bonus, kind) {
  const dis = (kind === 'check' && D.disChecks) || ((kind === 'save' || kind === 'attack') && D.disAttacksSaves);
  const r = d20(dis);
  const total = r.v + bonus;
  const tag = r.v === 20 ? ' — NAT 20!' : r.v === 1 ? ' — nat 1' : '';
  toast(`<b>${esc(name)}</b> d20(${r.txt}) ${sign(bonus)} = <b class="tot">${total}</b>${tag}`, r.v === 20 ? 'ok' : r.v === 1 ? 'bad' : '');
}

/* ---------- toast & dialogs ---------- */
let toastTimer = 0;
function toast(html, cls = '') {
  const t = $('#toast');
  t.innerHTML = html; t.className = `show ${cls}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 4000);
}

function openDlg(id) { const d = $(id); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
function closeDlg(el) { const d = el.closest('dialog'); if (d.close) d.close(); else d.removeAttribute('open'); }

/* ---------- actions ---------- */
function addChar(c) {
  const list = Array.isArray(c) ? c : [c];
  let last = null;
  for (let x of list) {
    x = normalize(x);
    if (chars[x.id] && !confirm(`"${chars[x.id].name}" already exists. OK = replace it, Cancel = keep both.`)) x.id = uid();
    x.updated = Date.now();
    chars[x.id] = x; last = x;
  }
  save(true);
  if (last) select(last.id);
}

function damage(n) {
  let left = n;
  const t = Number(ch.hp.temp) || 0;
  if (t > 0) { const used = Math.min(t, left); ch.hp.temp = t - used; left -= used; }
  ch.hp.cur = Math.max(0, (Number(ch.hp.cur) || 0) - left);
}
function heal(n) {
  ch.hp.cur = Math.min(D.hpMax, (Number(ch.hp.cur) || 0) + n);
  if (ch.hp.cur > 0) ch.death = { s: 0, f: 0 };
}

function longRest() {
  const is2024 = ch.ruleset === '2024';
  ch.exhaustion = Math.max(0, (Number(ch.exhaustion) || 0) - 1);
  D = derive(ch);
  ch.hp.cur = D.hpMax; ch.hp.temp = 0; ch.death = { s: 0, f: 0 };
  for (const l of Object.keys(ch.spell.slots)) ch.spell.slots[l].used = 0;
  ch.spell.pact.used = 0;
  if (is2024) ch.hdUsed = {}; // 2024: regain all spent Hit Dice
  else {
    // 2014: regain half your total Hit Dice (min 1), biggest dice first.
    let regain = Math.max(1, Math.floor(D.level / 2));
    for (const k of Object.keys(ch.hdUsed).sort((a, b) => b - a)) {
      const back = Math.min(regain, Number(ch.hdUsed[k]) || 0);
      ch.hdUsed[k] -= back; regain -= back;
    }
  }
  toast(`Long rest: HP, slots${is2024 ? ', all Hit Dice' : ', half Hit Dice'} restored; exhaustion −1.`, 'ok');
}

const handlers = {
  new(b) {
    if (b.dataset.r) { addChar(newCharacter(b.dataset.r)); closeDlgIfOpen(b); tab = 'bio'; render(); return; }
    openDlg('#dlgNew');
  },
  import() { $('#impText').value = ''; $('#impMsg').innerHTML = ''; openDlg('#dlgImport'); },
  async share() {
    const url = await shareUrl(ch, location.href.split('#')[0]);
    $('#shareText').value = url;
    $('#shareSize').textContent = `${Math.round(url.length / 100) / 10} KB link`;
    $('#btnNativeShare').hidden = !navigator.share;
    openDlg('#dlgShare');
  },
  more() { openDlg('#dlgMore'); },
  view() { view = view === 'monsters' ? 'sheets' : 'monsters'; store.setPref('view', view); render(); window.scrollTo(0, 0); },
  close(b) { closeDlg(b); },
  tab(b) { tab = b.dataset.t; store.setPref('tab', tab); renderTab(); },
  roll(b) {
    const bonus = D[b.dataset.r];
    rollD20(b.dataset.n, typeof bonus === 'number' ? bonus : 0, b.dataset.kind);
  },
  atk(b) {
    const a = ch.attacks[b.dataset.i];
    const bonus = (parseInt(String(a.bonus).replace(/\s/g, ''), 10) || 0) - D.exPen;
    rollD20(a.name || 'Attack', bonus, 'attack');
  },
  dmgroll(b) {
    const a = ch.attacks[b.dataset.i];
    const r = rollExpr(a.damage);
    if (!r) { toast('Enter damage like 1d8+3', 'bad'); return; }
    toast(`<b>${esc(a.name || 'Damage')}</b> ${esc(r.detail)} = <b class="tot">${r.total}</b>`);
  },
  mode(b) { rollMode = b.dataset.m; $$('[data-act=mode]').forEach((x) => x.classList.toggle('on', x.dataset.m === rollMode)); },
  dmg() { const n = Number($('#amt').value) || 0; if (!n) return; damage(n); afterQuick(); },
  heal() { const n = Number($('#amt').value) || 0; if (!n) return; heal(n); afterQuick(); },
  pip(b) {
    const k = b.dataset.k; const n = Number(b.dataset.n);
    const cur = Number(getPath(ch, k)) || 0;
    setPath(ch, k, cur === n ? n - 1 : n);
    $$(`[data-act=pip][data-k="${k}"]`).forEach((p) => p.classList.toggle('on', Number(p.dataset.n) <= getPath(ch, k)));
    save();
  },
  slot(b) {
    const l = b.dataset.l; const n = Number(b.dataset.n);
    const s = ch.spell.slots[l] || (ch.spell.slots[l] = { used: 0, max: null });
    s.used = (Number(s.used) || 0) === n ? n - 1 : n;
    save(); renderTab();
  },
  pact(b) {
    const n = Number(b.dataset.n);
    ch.spell.pact.used = (Number(ch.spell.pact.used) || 0) === n ? n - 1 : n;
    save(); renderTab();
  },
  editslots() { editSlots = !editSlots; renderTab(); },
  skill(b) {
    const k = b.dataset.s;
    const p = ((Number(ch.skills[k]) || 0) + 1) % 3;
    ch.skills[k] = p;
    b.className = `prof p${p}`; b.textContent = PROF_ICON[p];
    save(); refresh();
  },
  cond(b) {
    const c = b.dataset.c;
    ch.conditions = ch.conditions.includes(c) ? ch.conditions.filter((x) => x !== c) : [...ch.conditions, c];
    b.classList.toggle('on');
    save();
  },
  spendhd(b) {
    const k = b.dataset.d;
    const r = d20Random(Number(k));
    const con = mod(ch.abilities.con);
    const gain = Math.max(ch.ruleset === '2024' ? 1 : 0, r + con);
    ch.hdUsed[k] = (Number(ch.hdUsed[k]) || 0) + 1;
    heal(gain);
    toast(`Hit die d${k}(${r}) ${sign(con)} → <b class="tot">+${gain} HP</b>`, 'ok');
    afterQuick();
  },
  short() {
    if (D.pact) ch.spell.pact.used = 0;
    tab = 'main'; store.setPref('tab', tab);
    save(); render();
    toast(`Short rest${D.pact ? ': pact slots restored' : ''}. Spend Hit Dice below to heal.`, 'ok');
  },
  long() {
    if (!confirm('Take a long rest?')) return;
    longRest(); save(); render();
  },
  add(b) {
    const list = b.dataset.list;
    const arr = getPath(ch, list);
    arr.push(TEMPLATES[list]());
    save(); renderTab();
    // Spell list is sorted on render; a blank level-0 spell sorts to the top.
    const idx = list === 'spell.list' ? 0 : arr.length - 1;
    const f = $(`[data-k="${list}.${idx}.name"]`);
    if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); }
  },
  del(b) {
    const arr = getPath(ch, b.dataset.list);
    const item = arr[b.dataset.i];
    if (item && (item.name || '').trim() && !confirm(`Remove "${item.name}"?`)) return;
    arr.splice(Number(b.dataset.i), 1);
    save(); render();
  },
  async doImport() {
    const msg = $('#impMsg');
    msg.innerHTML = 'Loading…';
    try {
      const c = await importFromInput($('#impText').value);
      closeDlg($('#impText'));
      addChar(c);
      toast(`Imported ${esc(Array.isArray(c) ? `${c.length} characters` : c.name)}. Check AC & attacks.`, 'ok');
    } catch (e) {
      msg.innerHTML = `<p class="err">${esc(e.message)}</p>${e.help?.ddbUrl ? ddbHelp(e.help.ddbUrl) : ''}`;
    }
  },
  async copyShare() {
    const t = $('#shareText');
    try { await navigator.clipboard.writeText(t.value); toast('Link copied', 'ok'); } catch {
      t.select(); document.execCommand('copy'); toast('Link copied', 'ok');
    }
  },
  async nativeShare() {
    try { await navigator.share({ title: ch.name, url: $('#shareText').value }); } catch { /* cancelled */ }
  },
  exportAll() {
    const blob = new Blob([JSON.stringify({ format: SHARE_FORMAT, v: 1, characters: Object.values(chars) }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dnd-sheets-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  restore() { $('#restoreFile').click(); },
  duplicate(b) {
    const c = JSON.parse(JSON.stringify(ch)); c.id = uid(); c.name = `${c.name} (copy)`;
    closeDlg(b); addChar(c);
  },
  deleteChar(b) {
    if (!confirm(`Delete "${ch.name}" from this tablet? Export a backup or share link first if unsure.`)) return;
    delete chars[ch.id]; save(true); closeDlg(b);
    select(Object.keys(chars)[0]);
  },
};

const monsters = createMonsterView({ $, $$, esc, toast, openDlg, closeDlg, rollExpr, d20Random });
Object.assign(handlers, monsters.handlers);

function closeDlgIfOpen(el) { const d = el.closest('dialog'); if (d) closeDlg(el); }

function ddbHelp(url) {
  return `<div class="help"><p><b>Do this instead (works every time):</b></p><ol>
    <li>In D&D Beyond, make the character <b>Public</b> (Character Settings → Character Privacy).</li>
    <li>Open <a href="${esc(url)}" target="_blank" rel="noopener">this data link</a> in Silk.</li>
    <li>Long-press → <b>Select all</b> → <b>Copy</b>.</li>
    <li>Come back, paste it in the box above, tap Import.</li></ol></div>`;
}

function afterQuick() {
  $('#amt').value = '';
  save();
  const hpCur = $('[data-k="hp.cur"]'); if (hpCur) hpCur.value = ch.hp.cur;
  const hpTemp = $('[data-k="hp.temp"]'); if (hpTemp) hpTemp.value = ch.hp.temp;
  $$('[data-act=pip][data-k^="death."]').forEach((p) => p.classList.toggle('on', Number(p.dataset.n) <= getPath(ch, p.dataset.k)));
  if (tab === 'main') renderTab();
}

/* ---------- events ---------- */
function onField(e, isChange) {
  const el = e.target;
  const k = el.dataset && el.dataset.k;
  if (!k || !ch) return;
  let v;
  const t = el.dataset.t;
  if (t === 'bool') v = el.checked;
  else if (t === 'num') v = el.value === '' ? 0 : Number(el.value);
  else if (t === 'numn') v = el.value === '' ? null : Number(el.value);
  else v = el.value;
  if (t === 'num' && !Number.isFinite(v)) return;
  const prevSaves = k === 'classes.0.name' ? classInfo(ch.classes[0]).saves || [] : null;
  setPath(ch, k, v);
  if (prevSaves) {
    // If saves still match the old class's defaults, swap them for the new class's.
    const untouched = ABILITIES.every((a) => Boolean(ch.saveProf[a]) === prevSaves.includes(a));
    if (untouched) { for (const a of ABILITIES) ch.saveProf[a] = false; applyClassSaves(ch); }
  }
  save();
  if (isChange && el.dataset.s) render();
  else refresh();
}

document.addEventListener('input', (e) => { if (e.target.type !== 'checkbox' && e.target.tagName !== 'SELECT') onField(e, false); });
document.addEventListener('change', (e) => {
  if (e.target.id === 'charSel') { select(e.target.value); return; }
  if (e.target.id === 'restoreFile') { restoreFrom(e.target); return; }
  onField(e, true);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const h = handlers[b.dataset.act];
  if (h) { e.preventDefault(); h(b); }
});

async function restoreFrom(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  try {
    const c = parseAny(JSON.parse(await f.text()));
    closeDlg(input);
    addChar(c);
    toast('Backup restored', 'ok');
  } catch (e) { toast(`Restore failed: ${esc(e.message)}`, 'bad'); }
  input.value = '';
}

/* ---------- link loading (#c= / #url=) ---------- */
async function loadFromHash() {
  const h = location.hash;
  if (!/[#&](c|url)=/.test(h)) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    let c;
    const m = h.match(/[#&]c=([^&]+)/);
    if (m) c = parseAny(await decodeShare(m[1]));
    else c = await importFromInput(location.href.split('#')[0] + h);
    addChar(c);
    toast(`Loaded ${esc(Array.isArray(c) ? 'characters' : c.name)} from link`, 'ok');
  } catch (e) {
    toast(`Couldn't load link: ${esc(e.message)}`, 'bad');
  }
}
window.addEventListener('hashchange', loadFromHash);

/* ---------- boot ---------- */
$('#classList').innerHTML = CLASS_NAMES.map((n) => `<option value="${n}">`).join('');
const cur = store.getPref('current');
ch = chars[cur] || Object.values(chars)[0] || null;
// Coming back from Supabase sign-in: the tokens are in the hash.
const auth = takeAuthRedirect();
if (auth) {
  view = 'monsters'; store.setPref('view', view);
  if (auth === 'signed-in') { toast('Signed in', 'ok'); monsters.afterSignIn(); } else toast(`Sign-in failed: ${esc(auth)}`, 'bad');
}
render();
loadFromHash();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
