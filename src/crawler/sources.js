// src/crawler/sources.js
// Which schools the crawler reads, and how. Official school pages only, never blogs.
// The page addresses and sessions are NOT here. They are in pages.json, because they change every year.
// docs/YEARLY_UPDATE.md shows how to change them, without any coding.
//
//   key      the name in pages.json, also shown on the review page
//   name     the university exactly as it is saved in the universities table
//   raw      the name saved with every mark (UI and UNILAG keep the names used before)
//   parse    which reader in parsers.js understands the page
//   typed    marks typed out by a person, used instead of parse. These are always approved one by one
//   blocks   this school is known to refuse our crawler. Status 403 is then a note, not a failed run
//   minRows  if fewer marks than this are found, the page has changed, so nothing is saved
//
// ABU, OOU, PAAU, Landmark and Bowen are missing on purpose. On 31 December 2026 none of them showed
// a mark on any official page we could open.

import { readFileSync } from 'node:fs';
import { parseAAU, parseMinimum, parseUI, parseUNILAG } from './parsers.js';
import { COVENANT_JAMB, PAU_JAMB, UNIOSUN_2026, UNIOSUN_JAMB } from './typedMarks.js';

const READERS = [
  { key: 'UI', name: 'University of Ibadan (UI)', raw: 'University of Ibadan', parse: parseUI, minRows: 30 },
  { key: 'UI JAMB', name: 'University of Ibadan (UI)', raw: 'University of Ibadan', parse: parseMinimum, minRows: 1 },
  { key: 'UNILAG', name: 'University of Lagos (UNILAG)', raw: 'University of Lagos', parse: parseUNILAG, minRows: 30 },
  { key: 'UNILAG JAMB', name: 'University of Lagos (UNILAG)', raw: 'University of Lagos', parse: parseMinimum, minRows: 1 },
  { key: 'UNIOSUN', name: 'Osun State University (UNIOSUN)', raw: 'Osun State University', typed: UNIOSUN_2026, minRows: 107 },
  { key: 'UNIOSUN JAMB', name: 'Osun State University (UNIOSUN)', raw: 'Osun State University', typed: UNIOSUN_JAMB, minRows: 4 },
  { key: 'AAU', name: 'Ambrose Alli University (AAU)', raw: 'Ambrose Alli University', parse: parseAAU, minRows: 30 },
  { key: 'LASU', name: 'Lagos State University (LASU)', raw: 'Lagos State University', parse: parseMinimum, minRows: 1 },
  { key: 'UNN', name: 'University of Nigeria Nsukka (UNN)', raw: 'University of Nigeria Nsukka', parse: parseMinimum, minRows: 1 },
  { key: 'OAU', name: 'Obafemi Awolowo University (OAU)', raw: 'Obafemi Awolowo University', parse: parseMinimum, minRows: 1 },
  { key: 'COVENANT', name: 'Covenant University (CU)', raw: 'Covenant University', typed: COVENANT_JAMB, minRows: 1 },
  { key: 'BABCOCK', name: 'Babcock University (BU)', raw: 'Babcock University', parse: parseMinimum, minRows: 1 },
  { key: 'PAN-ATLANTIC', name: 'Pan-Atlantic University (PAU)', raw: 'Pan-Atlantic University', typed: PAU_JAMB, minRows: 1 },
];

// Reads pages.json and stops with a clear message when something was typed wrongly in it.
export const buildSources = (text) => {
  let pages;
  try { pages = JSON.parse(text); } catch { throw new Error('pages.json has a typing mistake. Look for a missing quote or comma.'); }
  return READERS.map((reader) => {
    const { session, url } = pages[reader.key] || {};
    const [, from, to] = /^(\d{4})\/(\d{4})$/.exec(session || '') || [];
    if (Number(to) !== Number(from) + 1) throw new Error(`pages.json: the session for ${reader.key} must look like 2026/2027`);
    if (!/^https:\/\/\S+$/.test(url || '')) throw new Error(`pages.json: the address for ${reader.key} must start with https://`);
    return { ...reader, session, url };
  });
};

export const SOURCES = buildSources(readFileSync(new URL('./pages.json', import.meta.url), 'utf8'));

// "Approve all" is only for marks a program read from a page that is still on the list.
export const canApproveTogether = (url) => SOURCES.some((s) => !s.typed && s.url === url);
