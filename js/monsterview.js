// The Monsters screen: browse, read and roll from statblocks; the site admin also edits them.
import {
  SIZES, TYPES, TERRAINS, SPEEDS, ABILS, ABIL_LABEL, ABIL_NAME, LISTS, CRS,
  normalizeMonster, toRow, newMonster, duplicate, filterMonsters, splitRolls,
  crLabel, xpForCr, profForCr, abilMod, sign, speedText, skillsText, skillLabel, parseSkills,
} from './monsters.js';
import * as supa from './supa.js';

const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.'); const last = ks.pop(); let t = o;
  for (const k of ks) { if (t[k] == null || typeof t[k] !== 'object') t[k] = {}; t = t[k]; }
  if (v === undefined) delete t[last]; else t[last] = v;
}

export function createMonsterView({ $, $$, esc, toast, openDlg, closeDlg, rollExpr, d20Random }) {
  let list = [];            // normalized monsters
  let loaded = false;
  let status = '';          // sync status line
  let page = 'list';        // 'list' | 'show' | 'edit'
  let cur = null;           // monster being shown
  let edit = null;          // working copy being edited
  let isNew = false;
  let admin = false;
  let mode = 'normal';      // roll mode
  const filt = { q: '', terrain: '', source: '', crMin: '', crMax: '' };

  const root = () => $('#app');
  const byIndex = (i) => list.find((m) => m.index === i) || null;

  function setRows(rows) { list = rows.map(normalizeMonster); }

  async function sync(force) {
    if (!supa.configured()) return;
    if (!loaded) {
      const c = supa.cachedMonsters();
      if (c) { setRows(c.rows); status = `Saved copy from ${new Date(c.at).toLocaleString()}`; }
      loaded = true;
    }
    if (loaded && list.length && !force && sync.done) return;
    status = 'Updating…'; paintStatus();
    try {
      setRows(await supa.fetchMonsters());
      status = `${list.length} monsters · updated ${new Date().toLocaleTimeString()}`;
      sync.done = true;
    } catch (e) {
      status = list.length ? `Offline — showing saved copy (${e.message})` : `Couldn't load monsters: ${e.message}`;
    }
    if (page === 'list') paintList(); else if (page === 'show' && cur) { cur = byIndex(cur.index) || cur; render(); }
    paintStatus();
  }

  let adminCheck = null;
  function checkAdmin(force) {
    if (!supa.configured() || !supa.signedIn()) { admin = false; return null; }
    if (adminCheck && !force) return adminCheck;
    adminCheck = supa.isAdmin(force).catch(() => false).then((a) => {
      const changed = a !== admin; admin = a; adminCheck = null;
      if (changed) render();
    });
    return adminCheck;
  }

  /* ---------- rendering ---------- */
  function toolbar() {
    const who = supa.signedIn()
      ? `<span class="muted">${esc(supa.sessionEmail() || 'Signed in')}${admin ? ' · admin' : ''}</span> <button class="btn sm" data-act="mSignOut">Sign out</button>`
      : '<button class="btn sm" data-act="mSignIn">Admin sign in</button>';
    return `<div class="montop">
      ${page !== 'list' ? '<button class="btn" data-act="mBack">‹ List</button>' : '<h1>Bestiary</h1>'}
      <div class="seg">${['dis', 'normal', 'adv'].map((m) => `<button data-act="mMode" data-m="${m}" class="${mode === m ? 'on' : ''}">${m === 'normal' ? 'Norm' : m === 'adv' ? 'Adv' : 'Dis'}</button>`).join('')}</div>
      <span class="grow"></span>${who}</div>`;
  }

  function opts(values, current, label = (v) => v) {
    return values.map((v) => `<option value="${esc(v)}"${String(v) === String(current) ? ' selected' : ''}>${esc(label(v))}</option>`).join('');
  }

  function pageList() {
    return `<div class="card"><div class="row">
        <label class="f grow"><span>Search</span><input id="monQ" type="search" value="${esc(filt.q)}" placeholder="Name, type or size" autocomplete="off"></label>
        <label class="f"><span>Terrain</span><select data-mf="terrain"><option value="">All</option>${opts(TERRAINS, filt.terrain, (t) => (t === 'any' ? 'Any (tagged)' : t[0].toUpperCase() + t.slice(1)))}</select></label>
        <label class="f sm"><span>CR from</span><select data-mf="crMin"><option value=""></option>${opts(CRS, filt.crMin, crLabel)}</select></label>
        <label class="f sm"><span>CR to</span><select data-mf="crMax"><option value=""></option>${opts(CRS, filt.crMax, crLabel)}</select></label>
        <label class="f sm"><span>Source</span><select data-mf="source">${opts(['', 'custom', 'srd'], filt.source, (s) => ({ '': 'All', custom: 'Custom', srd: 'SRD' }[s]))}</select></label>
        ${admin ? '<button class="btn ok" data-act="mNew">+ New monster</button>' : ''}
      </div><p class="hint"><span id="monStatus"></span> <button class="btn sm" data-act="mRefresh">Refresh</button></p></div>
      <div id="monList" class="monlist"></div>`;
  }

  function paintList() {
    const el = $('#monList'); if (!el) return;
    const rows = filterMonsters(list, filt);
    el.innerHTML = rows.length ? rows.map((m) => `<button class="monrow" data-act="mShow" data-i="${esc(m.index)}">
        <b>${esc(m.name || 'Unnamed')}</b><span class="muted">${esc(`${m.size} ${m.type}`)}</span>
        <span class="crb">CR ${crLabel(m.cr)}</span><small class="muted">AC ${m.ac} · HP ${m.hp}${m.source === 'custom' ? ' · custom' : ''}</small></button>`).join('')
      : `<p class="muted">${list.length ? 'No monsters match.' : loaded ? 'No monsters yet.' : 'Loading…'}</p>`;
  }

  function paintStatus() { const el = $('#monStatus'); if (el) el.textContent = status; }

  const rollBtn = (label, expr, name) => `<button class="rl" data-act="mRoll" data-e="${esc(expr)}" data-n="${esc(name)}">${esc(label)}</button>`;
  const rich = (text, name) => splitRolls(text).map((p) => (p.roll ? rollBtn(p.text, p.roll, `${name}${p.kind === 'hit' ? ' to hit' : ''}`) : esc(p.text)))
    .join('').replace(/\n/g, '<br>');

  function pageShow() {
    const m = cur; const sb = m.statblock;
    const line = (label, v) => (v ? `<p class="sl"><b>${label}</b> ${v}</p>` : '');
    const saves = ABILS.filter((a) => sb.saves[a] != null).map((a) => rollBtn(`${ABIL_LABEL[a][0]}${ABIL_LABEL[a].slice(1).toLowerCase()} ${sign(sb.saves[a])}`, `d20${sign(sb.saves[a])}`, `${ABIL_NAME[a]} save`)).join(', ');
    const skills = Object.entries(sb.skills).map(([k, v]) => rollBtn(`${skillLabel(k)} ${sign(v)}`, `d20${sign(v)}`, skillLabel(k))).join(', ');
    const lists = LISTS.filter(([k]) => sb[k].length).map(([k, label]) => `<h3 class="slh">${label}</h3>${sb[k].map((x) =>
      `<p class="se"><b><i>${esc(x.name)}${x.cost > 1 ? ` (Costs ${x.cost} Actions)` : ''}.</i></b> ${rich(x.desc, x.name)}</p>`).join('')}`).join('');
    const hpExpr = (sb.hit_dice || '').replace(/\s+/g, '');
    return `<div class="card statblock">
      <h1>${esc(m.name)}</h1>
      <p class="muted"><i>${esc([`${m.size} ${m.type}`.trim(), sb.alignment].filter(Boolean).join(', '))}</i></p>
      <hr>
      ${line('Armor Class', `${m.ac}${sb.ac_detail ? ` (${esc(sb.ac_detail)})` : ''}`)}
      ${line('Hit Points', `${m.hp}${hpExpr ? ` (${rollBtn(sb.hit_dice, hpExpr, `${m.name} HP`)})` : ''}`)}
      ${line('Speed', esc(speedText(sb)))}
      <hr>
      <div class="mabil">${ABILS.map((a) => `<div><b>${ABIL_LABEL[a]}</b>${rollBtn(`${sb.abilities[a]} (${sign(abilMod(sb.abilities[a]))})`, `d20${sign(abilMod(sb.abilities[a]))}`, `${ABIL_NAME[a]} check`)}</div>`).join('')}</div>
      <hr>
      ${line('Saving Throws', saves)}${line('Skills', skills)}
      ${line('Damage Vulnerabilities', esc(sb.vulnerabilities))}${line('Damage Resistances', esc(sb.resistances))}
      ${line('Damage Immunities', esc(sb.immunities))}${line('Condition Immunities', esc(sb.condition_immunities))}
      ${line('Senses', esc(sb.senses))}${line('Languages', esc(sb.languages))}
      ${line('Challenge', `${crLabel(m.cr)} (${xpForCr(m.cr).toLocaleString('en-US')} XP) <span class="muted">· Proficiency ${sign(profForCr(m.cr))}</span>`)}
      <hr>
      ${lists}
      ${sb.notes ? `<h3 class="slh">Notes</h3><p class="se">${esc(sb.notes).replace(/\n/g, '<br>')}</p>` : ''}
      <p class="hint">Random encounters: ${m.terrains.length ? m.terrains.map(esc).join(', ') : 'never rolled (no terrain)'}${m.source === 'srd'
        ? ' · From the SRD 5.1 by Wizards of the Coast, CC-BY-4.0.' : ' · Custom monster.'}</p>
      <div class="btns">${rollBtn('Roll initiative', `d20${sign(abilMod(sb.abilities.dex))}`, `${m.name} initiative`)}
        ${admin ? '<button class="btn" data-act="mEdit">Edit</button><button class="btn" data-act="mDup">Duplicate</button>' : ''}</div>
    </div>`;
  }

  function fld(path, label, o = {}) {
    const v = getPath(edit, path);
    const type = o.num ? 'type="number" inputmode="numeric"' : 'type="text"';
    return `<label class="f ${o.cls || ''}"><span>${label}</span><input ${type} data-mk="${path}"${o.t ? ` data-t="${o.t}"` : ''} value="${esc(v ?? '')}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.list ? ` list="${o.list}"` : ''} autocomplete="off"></label>`;
  }
  const txt = (path, label, rows = 3) => `<label class="f grow"><span>${label}</span><textarea data-mk="${path}" rows="${rows}">${esc(getPath(edit, path))}</textarea></label>`;

  function pageEdit() {
    const sb = edit.statblock;
    return `<div class="card"><h2>${isNew ? 'New monster' : `Edit ${esc(cur?.name || '')}`}</h2>
      <div class="row">${fld('name', 'Name', { cls: 'grow' })}
        <label class="f"><span>Size</span><select data-mk="size">${opts(SIZES, edit.size)}</select></label>
        ${fld('type', 'Type', { list: 'monTypes' })}${fld('statblock.alignment', 'Alignment')}</div>
      <div class="row">${fld('ac', 'AC', { num: 1, t: 'num', cls: 'sm' })}${fld('statblock.ac_detail', 'AC detail', { ph: 'natural armor' })}
        ${fld('hp', 'HP', { num: 1, t: 'num', cls: 'sm' })}${fld('statblock.hit_dice', 'Hit dice', { ph: '4d8+4' })}
        <label class="f sm"><span>CR</span><select data-mk="cr" data-t="num">${opts(CRS, edit.cr, crLabel)}</select></label>
        <div class="f"><span>XP</span><b id="monXp">${xpForCr(edit.cr).toLocaleString('en-US')}</b></div></div>
      <h3>Speed <small class="muted">ft.; blank = none</small></h3>
      <div class="row">${SPEEDS.map((s) => fld(`statblock.speed.${s}`, s, { num: 1, t: 'numn', cls: 'sm' })).join('')}
        <label class="chk"><input type="checkbox" data-mk="statblock.hover" data-t="bool"${sb.hover ? ' checked' : ''}> Hover</label></div>
      <h3>Abilities · saves <small class="muted">save blank = not proficient</small></h3>
      <div class="row">${ABILS.map((a) => `<div class="f sm"><span>${ABIL_LABEL[a]}</span>
        <input type="number" inputmode="numeric" data-mk="statblock.abilities.${a}" data-t="num" value="${sb.abilities[a]}" aria-label="${ABIL_NAME[a]}">
        <input type="number" inputmode="numeric" data-mk="statblock.saves.${a}" data-t="numn" value="${sb.saves[a] ?? ''}" placeholder="save" aria-label="${ABIL_NAME[a]} save"></div>`).join('')}</div>
      <div class="row"><label class="f grow"><span>Skills</span><input type="text" data-mk="statblock.skills" data-t="skills" value="${esc(skillsText(sb.skills))}" placeholder="Perception +5, Stealth +6" autocomplete="off"></label></div>
      <div class="row">${fld('statblock.vulnerabilities', 'Vulnerabilities', { cls: 'grow' })}${fld('statblock.resistances', 'Resistances', { cls: 'grow' })}</div>
      <div class="row">${fld('statblock.immunities', 'Damage immunities', { cls: 'grow' })}${fld('statblock.condition_immunities', 'Condition immunities', { cls: 'grow' })}</div>
      <div class="row">${fld('statblock.senses', 'Senses', { cls: 'grow', ph: 'darkvision 60 ft., passive Perception 12' })}${fld('statblock.languages', 'Languages', { cls: 'grow' })}</div>
      <h3>Random-encounter terrains <small class="muted">none = never rolled on the Hexmap</small></h3>
      <div class="conds">${TERRAINS.map((t) => `<button class="chip${edit.terrains.includes(t) ? ' on' : ''}" data-act="mTerrain" data-v="${t}">${t}</button>`).join('')}</div>
    </div>
    ${LISTS.map(([k, label]) => `<div class="card"><h3>${label}</h3>${sb[k].map((x, i) => `<div class="row item">
        ${fld(`statblock.${k}.${i}.name`, 'Name', { cls: 'grow' })}
        ${k === 'legendary_actions' ? fld(`statblock.${k}.${i}.cost`, 'Cost', { num: 1, t: 'numn', cls: 'xs' }) : ''}
        <button class="x" data-act="mDelEntry" data-list="${k}" data-i="${i}" aria-label="Remove">✕</button>
        ${txt(`statblock.${k}.${i}.desc`, 'Text', 3)}</div>`).join('')}
      <button class="btn" data-act="mAddEntry" data-list="${k}">+ ${label.replace(/s$/, '')}</button></div>`).join('')}
    <div class="card">${txt('statblock.notes', 'Notes', 4)}</div>
    <div class="card btns"><button class="btn ok" data-act="mSave">Save</button><button class="btn ghost" data-act="mCancel">Cancel</button>
      ${!isNew ? '<button class="btn bad" data-act="mDelete">Delete monster</button>' : ''}</div>`;
  }

  function render() {
    if (!supa.configured()) {
      root().innerHTML = `<div class="card"><h1>Bestiary</h1><p>The Monsters tab reads the shared bestiary from Supabase, and it isn't set up on this copy yet.</p>
        <p class="muted">Put the project URL and anon key in <code>js/config.js</code>.</p></div>`;
      return;
    }
    if (page === 'show' && !cur) page = 'list';
    if (page === 'edit' && !edit) page = 'list';
    root().innerHTML = toolbar() + (page === 'list' ? pageList() : page === 'show' ? pageShow() : pageEdit())
      + `<datalist id="monTypes">${TYPES.map((t) => `<option value="${t}">`).join('')}</datalist>`;
    if (page === 'list') { paintList(); paintStatus(); }
  }

  function enter() {
    render();
    sync(false);
    if (supa.signedIn()) checkAdmin(false);
  }

  /* ---------- rolling ---------- */
  function roll(expr, name) {
    const m = String(expr).match(/^d20([+-]\d+)?$/);
    if (m) {
      const bonus = Number(m[1] || 0);
      const a = d20Random(20); const b = d20Random(20);
      const v = mode === 'adv' ? Math.max(a, b) : mode === 'dis' ? Math.min(a, b) : a;
      const t = mode === 'normal' ? `${a}` : `${mode} ${a}/${b}`;
      const tag = v === 20 ? ' — NAT 20!' : v === 1 ? ' — nat 1' : '';
      toast(`<b>${esc(name)}</b> d20(${t}) ${sign(bonus)} = <b class="tot">${v + bonus}</b>${tag}`, v === 20 ? 'ok' : v === 1 ? 'bad' : '');
      return;
    }
    const r = rollExpr(expr);
    if (r) toast(`<b>${esc(name)}</b> ${esc(r.detail)} = <b class="tot">${r.total}</b>`);
  }

  /* ---------- editing ---------- */
  function onEditInput(el) {
    const p = el.dataset.mk; const t = el.dataset.t;
    let v;
    if (t === 'bool') v = el.checked;
    else if (t === 'num') { v = el.value === '' ? 0 : Number(el.value); if (!Number.isFinite(v)) return; }
    else if (t === 'numn') v = el.value === '' ? undefined : Number(el.value);
    else if (t === 'skills') v = parseSkills(el.value);
    else v = el.value;
    setPath(edit, p, v);
    if (p === 'cr') { const x = $('#monXp'); if (x) x.textContent = xpForCr(edit.cr).toLocaleString('en-US'); }
  }

  document.addEventListener('input', (e) => {
    if (e.target.id === 'monQ') { filt.q = e.target.value; paintList(); return; }
    if (edit && e.target.dataset?.mk && e.target.type !== 'checkbox' && e.target.tagName !== 'SELECT') onEditInput(e.target);
  });
  document.addEventListener('change', (e) => {
    const mf = e.target.dataset?.mf;
    if (mf) { filt[mf] = e.target.value; paintList(); return; }
    if (edit && e.target.dataset?.mk) onEditInput(e.target);
  });

  function startEdit(m, fresh) {
    edit = normalizeMonster(JSON.parse(JSON.stringify(m))); isNew = fresh; page = 'edit';
    render(); window.scrollTo(0, 0);
  }

  const handlers = {
    mShow(b) { cur = byIndex(b.dataset.i); page = 'show'; render(); window.scrollTo(0, 0); },
    mBack() {
      if (page === 'edit' && !confirm('Leave without saving?')) return;
      edit = null; page = page === 'edit' && cur && !isNew ? 'show' : 'list'; render();
    },
    mMode(b) { mode = b.dataset.m; $$('[data-act=mMode]').forEach((x) => x.classList.toggle('on', x.dataset.m === mode)); },
    mRoll(b) { roll(b.dataset.e, b.dataset.n); },
    mNew() { cur = null; startEdit(newMonster(), true); },
    mEdit() { startEdit(cur, false); },
    mDup() { startEdit(duplicate(cur), true); },
    mCancel() { edit = null; page = cur && !isNew ? 'show' : 'list'; render(); },
    mTerrain(b) {
      const t = b.dataset.v;
      edit.terrains = edit.terrains.includes(t) ? edit.terrains.filter((x) => x !== t) : [...edit.terrains, t];
      b.classList.toggle('on');
    },
    mAddEntry(b) { edit.statblock[b.dataset.list].push({ name: '', desc: '' }); render(); },
    mDelEntry(b) {
      const arr = edit.statblock[b.dataset.list]; const x = arr[b.dataset.i];
      if (x && x.name.trim() && !confirm(`Remove "${x.name}"?`)) return;
      arr.splice(Number(b.dataset.i), 1); render();
    },
    async mSave(b) {
      if (!edit.name.trim()) { toast('Give the monster a name', 'bad'); return; }
      b.disabled = true;
      try {
        const saved = normalizeMonster(await supa.saveMonster(toRow(edit)));
        supa.patchCache(saved);
        list = list.filter((m) => m.index !== saved.index).concat(saved);
        cur = saved; edit = null; page = 'show'; render();
        toast(`Saved ${esc(saved.name)}`, 'ok');
      } catch (e) { toast(`Save failed: ${esc(e.message)}`, 'bad'); b.disabled = false; }
    },
    async mDelete() {
      if (!confirm(`Delete "${cur.name}" from the shared bestiary? The Hexmap stops rolling it too.`)) return;
      try {
        await supa.deleteMonster(cur.index);
        supa.patchCache(null, cur.index);
        list = list.filter((m) => m.index !== cur.index);
        toast(`Deleted ${esc(cur.name)}`, 'ok');
        cur = null; edit = null; page = 'list'; render();
      } catch (e) { toast(`Delete failed: ${esc(e.message)}`, 'bad'); }
    },
    mSignIn() { $('#signMsg').textContent = ''; openDlg('#dlgSignIn'); },
    mProvider(b) { location.href = supa.signInUrl(b.dataset.p); },
    async mMagic() {
      const email = $('#signEmail').value.trim();
      if (!email) return;
      try { await supa.sendMagicLink(email); $('#signMsg').textContent = 'Check your email for the sign-in link, and open it on this tablet.'; } catch (e) { $('#signMsg').textContent = e.message; }
    },
    async mSignOut() { await supa.signOut(); admin = false; if (page === 'edit') { edit = null; page = cur ? 'show' : 'list'; } render(); },
    mRefresh() { sync(true); },
  };

  return { enter, render, handlers, afterSignIn: () => checkAdmin(true) };
}
