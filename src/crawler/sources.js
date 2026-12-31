// src/crawler/sources.js
// The fixed list of pages the crawler may read. Official university pages only, never blogs.
//
// ONCE A YEAR: when a school publishes a new session, put the new page address here.
// The review page tells you when a page is for an old session.
//
//   key      short name shown on the review page
//   name     the university exactly as it is saved in the universities table
//   raw      the name saved with every mark (UI and UNILAG keep the names used before)
//   parse    which reader in parsers.js understands the page
//   typed    marks typed from a scanned file, used instead of parse
//   minRows  if fewer marks than this are found, the page has changed, so nothing is saved

import { parseAAU, parseMinimum, parseUI, parseUNILAG } from './parsers.js';
import { UNIOSUN_2026 } from './uniosun2026.js';

export const SOURCES = [
  { key: 'UI', name: 'University of Ibadan (UI)', raw: 'University of Ibadan', parse: parseUI, minRows: 30, session: '2026/2027',
    url: 'https://ui.edu.ng/news/university-ibadan-ibadan-undergraduate-admissions-unit-20262027-admission-exercise-cut-marks' },
  { key: 'UNILAG', name: 'University of Lagos (UNILAG)', raw: 'University of Lagos', parse: parseUNILAG, minRows: 30, session: '2026/2027',
    url: 'https://unilag.edu.ng/unilag-releases-2026-2027-utme-merit-cut-off-marks/' },
  { key: 'AAU', name: 'Ambrose Alli University (AAU)', raw: 'Ambrose Alli University', parse: parseAAU, minRows: 30, session: '2026/2027',
    url: 'https://aauekpoma.edu.ng/sales-of-2026-2027-academic-session-undergraduate-admission-form/' },
  { key: 'UNIOSUN', name: 'Osun State University (UNIOSUN)', raw: 'Osun State University', typed: UNIOSUN_2026, minRows: 107, session: '2026/2027',
    url: 'https://uniosun.edu.ng/wp-content/uploads/2026/10/UNIOSUN-CUT-OFF-MARKS-2026_261007_114018.pdf' },
  // These three publish one minimum UTME score for the whole school.
  { key: 'LASU', name: 'Lagos State University (LASU)', raw: 'Lagos State University', parse: parseMinimum, minRows: 1, session: '2026/2027',
    url: 'https://services.lidc.lasu.edu.ng/admissionscreening/' },
  { key: 'UNN', name: 'University of Nigeria Nsukka (UNN)', raw: 'University of Nigeria Nsukka', parse: parseMinimum, minRows: 1, session: '2026/2027',
    url: 'https://www.unn.edu.ng/2026-2027-screening-exercise-for-admission/' },
  { key: 'OAU', name: 'Obafemi Awolowo University (OAU)', raw: 'Obafemi Awolowo University', parse: parseMinimum, minRows: 1, session: '2026/2027',
    url: 'https://oauife.edu.ng/2026-admission-screening-exercise-for-utme-and-direct-entry-candidates/' },
];
