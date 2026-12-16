// Minimal Supabase client over fetch: no SDK, no build step.
//
// Reads hexmap.bestiary anonymously. Writes need the site admin's session: sign-in is
// Supabase Auth's redirect (implicit) flow, which comes back to this page with the tokens
// in the URL hash (#access_token=…&refresh_token=…). This page's URL must be in the
// project's Auth → URL Configuration → Redirect URLs.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const AUTH_KEY = 'tts.auth.v1';
const CACHE_KEY = 'tts.monsters.v1';

export const configured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const base = () => SUPABASE_URL.replace(/\/+$/, '');

function loadSession() { try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch { return null; } }
function saveSession(s) { try { if (s) localStorage.setItem(AUTH_KEY, JSON.stringify(s)); else localStorage.removeItem(AUTH_KEY); } catch { /* ignore */ } }
let session = loadSession();

export function sessionEmail() { return session?.email || null; }
export const signedIn = () => Boolean(session);

function fromTokens(p) {
  let email = null;
  try { email = JSON.parse(atob(p.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || null; } catch { /* ignore */ }
  const expiresAt = Number(p.expires_at) || (Math.floor(Date.now() / 1000) + (Number(p.expires_in) || 3600));
  return { access_token: p.access_token, refresh_token: p.refresh_token, expires_at: expiresAt, email, admin: null };
}

/** Call once at boot. Returns 'signed-in', an error message, or null if the hash had no auth result. */
export function takeAuthRedirect() {
  const h = location.hash.slice(1);
  if (!/(^|&)(access_token|error_description|error)=/.test(h)) return null;
  const p = Object.fromEntries(new URLSearchParams(h));
  history.replaceState(null, '', location.pathname + location.search);
  if (p.access_token) { session = fromTokens(p); saveSession(session); return 'signed-in'; }
  return p.error_description || p.error || 'Sign-in failed';
}

const redirectTo = () => location.href.split('#')[0];

export function signInUrl(provider) {
  return `${base()}/auth/v1/authorize?provider=${encodeURIComponent(provider)}&redirect_to=${encodeURIComponent(redirectTo())}`;
}

export async function sendMagicLink(email) {
  const res = await fetch(`${base()}/auth/v1/otp?redirect_to=${encodeURIComponent(redirectTo())}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, create_user: false }),
  });
  if (!res.ok) throw new Error(await errText(res));
}

export async function signOut() {
  const s = session; session = null; saveSession(null);
  if (s) fetch(`${base()}/auth/v1/logout`, { method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${s.access_token}` } }).catch(() => {});
}

async function accessToken() {
  if (!session) return null;
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  const res = await fetch(`${base()}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  if (!res.ok) {
    // A refresh token that was rejected is dead; a network error is not.
    if (res.status === 400 || res.status === 401) { session = null; saveSession(null); }
    throw new Error('Session expired — sign in again.');
  }
  const admin = session.admin;
  session = { ...fromTokens(await res.json()), admin };
  saveSession(session);
  return session.access_token;
}

async function errText(res) {
  try { const j = await res.json(); return j.message || j.msg || j.error_description || j.error || `HTTP ${res.status}`; } catch { return `HTTP ${res.status}`; }
}

async function rest(path, { method = 'GET', body, schema = 'hexmap', auth = false, prefer } = {}) {
  const headers = { apikey: SUPABASE_ANON_KEY, Accept: 'application/json' };
  const token = auth || session ? await accessToken().catch((e) => { if (auth) throw e; return null; }) : null;
  headers.Authorization = `Bearer ${token || SUPABASE_ANON_KEY}`;
  if (method === 'GET') headers['Accept-Profile'] = schema; else headers['Content-Profile'] = schema;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${base()}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw new Error(await errText(res));
  return res.status === 204 ? null : res.json();
}

/** Whether the signed-in account is the site admin (cached on the session). */
export async function isAdmin(force = false) {
  if (!session) return false;
  if (session.admin != null && !force) return session.admin;
  const admin = (await rest('rpc/is_site_admin', { method: 'POST', body: {}, schema: 'public', auth: true })) === true;
  session = { ...session, admin }; saveSession(session);
  return admin;
}

/* ---------- bestiary ---------- */

export function cachedMonsters() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
}
function cacheMonsters(rows) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), rows })); } catch { /* storage full: run uncached */ }
}

export async function fetchMonsters() {
  const rows = [];
  // PostgREST caps a response (1000 rows by default); page to be safe.
  for (let from = 0; ; from += 1000) {
    const page = await rest(`bestiary?select=*&order=name&offset=${from}&limit=1000`);
    rows.push(...page);
    if (page.length < 1000) break;
  }
  cacheMonsters(rows);
  return rows;
}

export async function saveMonster(row) {
  const [saved] = await rest('bestiary?on_conflict=index', {
    method: 'POST', body: row, auth: true, prefer: 'resolution=merge-duplicates,return=representation',
  });
  if (!saved) throw new Error('Not saved — only the site admin can edit the bestiary.');
  return saved;
}

export async function deleteMonster(index) {
  const gone = await rest(`bestiary?index=eq.${encodeURIComponent(index)}`, { method: 'DELETE', auth: true, prefer: 'return=representation' });
  if (!gone.length) throw new Error('Not deleted — only the site admin can edit the bestiary.');
}

/** Keep the local cache in step after a save or delete. */
export function patchCache(row, removedIndex) {
  const c = cachedMonsters(); if (!c) return;
  c.rows = c.rows.filter((r) => r.index !== (removedIndex || row.index));
  if (row) c.rows.push(row);
  cacheMonsters(c.rows);
}
