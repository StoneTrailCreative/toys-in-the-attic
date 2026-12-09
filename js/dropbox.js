// Minimal Dropbox client: PKCE sign-in (no server, no secret) and app-folder file access.
import { DROPBOX, REDIRECT_URI } from './config.js';

const AUTH_URL = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const API = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';
const LS = { refresh: 'tita.dbx.refresh', verifier: 'tita.dbx.verifier', linkVerifier: 'tita.dbx.linkVerifier' };

let accessToken = null;
let accessExpires = 0;

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function randomVerifier() {
  const bytes = new Uint8Array(48);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}

export const isConfigured = () => Boolean(DROPBOX.appKey);
export const isSignedIn = () => Boolean(localStorage.getItem(LS.refresh));

async function authorize(verifierKey, state) {
  const verifier = randomVerifier();
  localStorage.setItem(verifierKey, verifier);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const params = new URLSearchParams({
    client_id: DROPBOX.appKey,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: REDIRECT_URI,
    token_access_type: 'offline',
    state,
  });
  location.href = `${AUTH_URL}?${params}`;
}

export const signIn = () => authorize(LS.verifier, 'signin');

// Linking another device: this device asks Dropbox for a fresh one-time code (using its
// existing Dropbox sign-in) but does NOT redeem it. The code + verifier go into a QR
// for the other device, which redeems it for its own connection. Dropbox codes are single-use.
export const startLink = () => authorize(LS.linkVerifier, 'link');

async function exchange(code, verifier) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      code,
      grant_type: 'authorization_code',
      code_verifier: verifier,
      client_id: DROPBOX.appKey,
      redirect_uri: REDIRECT_URI,
    }),
  });
  if (!res.ok) throw new Error('Dropbox did not accept the code. It may have expired or already been used; try again.');
  const data = await res.json();
  localStorage.setItem(LS.refresh, data.refresh_token);
  accessToken = data.access_token;
  accessExpires = Date.now() + (data.expires_in - 60) * 1000;
}

export const redeemLink = (code, verifier) => exchange(code, verifier);

// Call on page load. Returns {signedIn:true}, {link:{code, verifier}} or null.
export async function handleRedirect() {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  if (!code) return null;
  const state = url.searchParams.get('state');
  history.replaceState(null, '', REDIRECT_URI + url.hash);
  if (state === 'link') {
    const verifier = localStorage.getItem(LS.linkVerifier);
    localStorage.removeItem(LS.linkVerifier);
    return verifier ? { link: { code, verifier } } : null;
  }
  const verifier = localStorage.getItem(LS.verifier);
  localStorage.removeItem(LS.verifier);
  if (!verifier) return null;
  await exchange(code, verifier);
  return { signedIn: true };
}

export function signOut() {
  localStorage.removeItem(LS.refresh);
  accessToken = null;
}

async function token() {
  if (accessToken && Date.now() < accessExpires) return accessToken;
  const refresh = localStorage.getItem(LS.refresh);
  if (!refresh) throw new Error('Not signed in to Dropbox');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: DROPBOX.appKey }),
  });
  if (!res.ok) throw new Error('Dropbox session expired; sign in again');
  const data = await res.json();
  accessToken = data.access_token;
  accessExpires = Date.now() + (data.expires_in - 60) * 1000;
  return accessToken;
}

// Dropbox-API-Arg must be ASCII-safe JSON.
const apiArg = (obj) => JSON.stringify(obj).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

async function rpc(endpoint, body) {
  const res = await fetch(`${API}/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? null),
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`Dropbox ${endpoint}: ${res.status}`);
    err.detail = text;
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export async function listFolder(path) {
  try {
    let out = await rpc('files/list_folder', { path, recursive: false });
    const entries = [...out.entries];
    while (out.has_more) {
      out = await rpc('files/list_folder/continue', { cursor: out.cursor });
      entries.push(...out.entries);
    }
    return entries;
  } catch (e) {
    if (e.status === 409 && /not_found/.test(e.detail || '')) return [];
    throw e;
  }
}

export async function upload(path, blob) {
  const res = await fetch(`${CONTENT}/files/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await token()}`,
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': apiArg({ path, mode: 'overwrite', mute: true }),
    },
    body: blob,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  return res.json();
}

export async function download(path) {
  const res = await fetch(`${CONTENT}/files/download`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Dropbox-API-Arg': apiArg({ path }) },
  });
  if (!res.ok) {
    const err = new Error(`Download failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res;
}

export async function remove(path) {
  return rpc('files/delete_v2', { path });
}

const linkCache = new Map();
export async function tempLink(path) {
  const hit = linkCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { link } = await rpc('files/get_temporary_link', { path });
  linkCache.set(path, { url: link, until: Date.now() + 3.5 * 3600 * 1000 });
  return link;
}

export async function account() {
  return rpc('users/get_current_account');
}
