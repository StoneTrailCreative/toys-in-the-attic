// AI key and the shared monthly spending ledger, both kept in the family Dropbox app folder.
import * as dbx from '../dropbox.js';
import { DEFAULT_LEDGER, rollMonth } from './budget.js';

const KEY_PATH = '/settings/ai.json';
const LEDGER_PATH = '/settings/ai-usage.json';

async function readJson(path) {
  try {
    return await (await dbx.download(path)).json();
  } catch (e) {
    if (e.status === 409) return null; // file not created yet
    throw e;
  }
}
const writeJson = (path, obj) => dbx.upload(path, new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));

export async function loadAiSettings() {
  const data = await readJson(KEY_PATH);
  return { key: data?.key || null };
}

export const saveAiSettings = ({ key }) => writeJson(KEY_PATH, { key: key || null });

export async function loadLedger(now = new Date()) {
  const data = await readJson(LEDGER_PATH);
  return rollMonth(data || DEFAULT_LEDGER(now), now);
}

export const saveLedger = (ledger) => writeJson(LEDGER_PATH, ledger);
