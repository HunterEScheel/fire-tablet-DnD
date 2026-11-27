// localStorage persistence. Every access wrapped: private mode / full storage must not crash the app.
import { normalize } from './model.js';

const KEY = 'tts.chars.v1';
const PREF = 'tts.prefs.v1';

export function loadAll() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const out = {};
    for (const [id, c] of Object.entries(raw)) out[id] = normalize({ ...c, id });
    return out;
  } catch {
    return {};
  }
}

export function saveAll(chars) {
  try {
    localStorage.setItem(KEY, JSON.stringify(chars));
    return true;
  } catch {
    return false;
  }
}

function prefs() {
  try { return JSON.parse(localStorage.getItem(PREF) || '{}'); } catch { return {}; }
}
export function getPref(k) { return prefs()[k]; }
export function setPref(k, v) {
  try { const p = prefs(); p[k] = v; localStorage.setItem(PREF, JSON.stringify(p)); } catch { /* ignore */ }
}
