// src/crawler/parsers.js
// One reader for each kind of page. A reader takes the page's HTML and gives back a list of marks:
//   { course, category, aggregate, utme }
//   category 'merit'    = score out of 100 for one course
//   category 'utme'     = JAMB score out of 400 for one course
//   category 'utme_all' = the school's one minimum JAMB score for every course
// If anything looks strange the reader throws an error and NOTHING from that page is saved.
// A missing mark is better than a wrong one.

import * as cheerio from 'cheerio';

const tidy = (text) => text.replace(/\s+/g, ' ').trim();

// Every table row as a list of its cell texts.
const rowsOf = (html) => {
  const $ = cheerio.load(html);
  return $('table tr').get()
    .map((tr) => $(tr).find('th, td').get().map((cell) => tidy($(cell).text())))
    .filter((cells) => cells.some((cell) => cell !== ''));
};

const stopOnOdd = (odd) => {
  if (odd.length) throw new Error(`The page has ${odd.length} rows I do not understand, for example: ${odd[0].join(' | ').slice(0, 150)}`);
};

// A score out of 100, or null when the text is not one.
const outOf100 = (text) => {
  const n = Number(text);
  return text !== '' && n >= 0 && n <= 100 ? n : null;
};
const merit = (course, score) => ({ course, category: 'merit', aggregate: score, utme: null });

// UI: Faculty | Programme | Merit | Catchment | ELDS. The faculty cell is only on its first row.
export const parseUI = (html) => {
  const marks = [];
  const odd = [];
  for (const cells of rowsOf(html)) {
    if (cells[0] === 'Faculty') continue;
    const [course, score] = cells.length === 5 ? cells.slice(1) : cells;
    const value = cells.length === 5 || cells.length === 4 ? outOf100(score) : null;
    if (!course || value === null) odd.push(cells);
    else marks.push(merit(course, value));
  }
  stopOnOdd(odd);
  return marks;
};

// UNILAG: Programme | Merit | ... with a faculty title row above each block. NIL means no mark was published.
export const parseUNILAG = (html) => {
  const marks = [];
  const odd = [];
  for (const cells of rowsOf(html)) {
    const first = cells[0].toUpperCase();
    if (first === '' || first === 'PROGRAMMES' || first.startsWith('FACULTY OF')) continue;
    if ((cells[1] || '').toUpperCase() === 'NIL') continue;
    const value = outOf100(cells[1] || '');
    if (value === null) odd.push(cells);
    else marks.push(merit(cells[0], value));
  }
  stopOnOdd(odd);
  return marks;
};

// AAU: S/N | Faculty | Department | Recommended mark | JAMB score ("152 and above").
// The recommended mark is only the JAMB score divided by 4, so the JAMB score is the one we keep.
export const parseAAU = (html) => {
  const marks = [];
  const odd = [];
  let started = false;
  for (const cells of rowsOf(html)) {
    if (cells.some((cell) => /^JAMB SCORE/i.test(cell))) { started = true; continue; }
    if (!started) continue; // another table higher up the page
    const [department, screening, jamb] = cells.slice(-3);
    if (cells.length < 3 || (!screening && !jamb)) continue; // only a faculty title
    if (/^[-\u2013\u2014]$/.test(jamb)) continue; // a dash means no mark was published
    const score = /^(\d{3})\b/.exec(jamb || '');
    const course = (department || '').replace(/^[ivxl]+[.)]\s*/i, ''); // "ii. Law" becomes "Law"
    const ok = score && course && Number(score[1]) >= 100 && Number(score[1]) <= 400
      && Math.abs(Number(score[1]) / 4 - Number(screening)) <= 1; // the two columns must agree
    if (ok) marks.push({ course, category: 'utme', aggregate: null, utme: Number(score[1]) });
    else odd.push(cells);
  }
  stopOnOdd(odd);
  return marks;
};

// A page that says in a sentence which UTME score a candidate needs, for example
// "a minimum score of 195 in the 2026 UTME" or "2026 UTME and scored 160 and above".
// Each line of patterns below is one way a school writes it.
export const parseMinimum = (html) => {
  const $ = cheerio.load(html);
  $('script, style, noscript').remove();
  const text = tidy($('body').text());
  const found = new Set();
  for (const pattern of [
    /minimum (?:UTME )?score of (\d{3})\b(?=.{0,60}UTME)/gi,
    /\bscored (\d{3}) (?:and|or) above in the \d{4} UTME/gi, // UI
    /Minimum UTME Scores? \(RIAMUS\).{0,140}? is (\d{3})\b/gi, // Covenant
    /UTME Aggregate Score NOT lower than (\d{3})\b/gi, // Babcock says "aggregate" but means the JAMB score
    /UTME.{0,60}?\bscored? (?:of |a minimum of )?(\d{3}) (?:and|or) above/gi,
  ]) for (const match of text.matchAll(pattern)) found.add(Number(match[1]));

  const [score] = found;
  if (found.size !== 1 || score < 100 || score > 400) {
    throw new Error(found.size > 1
      ? `The page gives more than one minimum score: ${[...found].join(', ')}`
      : 'I could not find the minimum UTME score on the page');
  }
  return [{ course: 'All courses', category: 'utme_all', aggregate: null, utme: score }];
};
