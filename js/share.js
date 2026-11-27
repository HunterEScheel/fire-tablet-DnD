// Share links: the whole character lives in the URL hash (#c=...), compressed when the browser can.
// Nothing is uploaded anywhere — the link IS the data.

export const SHARE_FORMAT = 'tabletop-sheet';

function b64u(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64u(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const s = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export function wrap(character) {
  const c = { ...character };
  delete c.updated;
  return { format: SHARE_FORMAT, v: 1, character: c };
}

export async function encodeShare(character) {
  const bytes = new TextEncoder().encode(JSON.stringify(wrap(character)));
  if (typeof CompressionStream !== 'undefined') {
    try { return 'z' + b64u(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch { /* fall through */ }
  }
  return 'j' + b64u(bytes);
}

export async function decodeShare(payload) {
  const kind = payload[0];
  let bytes = unb64u(decodeURIComponent(payload.slice(1)));
  if (kind === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open compressed links. Update Silk / try Chrome.');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  } else if (kind !== 'j') {
    throw new Error('Unrecognized share link.');
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function shareUrl(character, base) {
  return `${base}#c=${await encodeShare(character)}`;
}
