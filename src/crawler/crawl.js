// src/crawler/crawl.js
// Reads one source and saves what is new as "pending". Students never see a pending mark:
// a person has to approve it on the review page first.

import { createHash } from 'node:crypto';
import pool from '../config/db.js';
import { matcher } from './matchCourse.js';
import { isAllowed } from './robots.js';

const HEADERS = { 'User-Agent': 'VertaBot/1.0 (+https://github.com/Precixphantom/verta-backend)' };
const get = (url) => fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(60 * 1000) });

// The session students are applying for. A new one starts in July.
export const currentSession = (now = new Date()) => {
  const year = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${year}/${year + 1}`;
};

// Marks typed from a scanned file only count while the school still shows that same file.
const typedMarks = (typed, file) => {
  if (createHash('sha256').update(file).digest('hex') !== typed.sha256) {
    throw new Error('The school replaced its scanned file, so the marks must be typed out again');
  }
  return typed.marks;
};

// Downloads the page and reads its marks. Touches no database.
export const readSource = async (source, fetchPage = get) => {
  if (source.typed?.noVisit) {
    // Nobody can check the page for us, so old marks must never be saved under a new session.
    if (source.typed.session !== source.session) {
      throw new Error(`These marks were typed for ${source.typed.session}. A developer must type the ${source.session} marks into typedMarks.js`);
    }
    return source.typed.marks;
  }
  const { origin, pathname, search } = new URL(source.url);
  const robots = await fetchPage(`${origin}/robots.txt`).catch(() => null);
  if (robots?.ok && !isAllowed(await robots.text(), pathname + search)) throw new Error('This site asks robots not to read this page');

  const page = await fetchPage(source.url);
  if (page.status === 403 && source.blocks) {
    throw Object.assign(new Error('This school did not let our crawler in this time. Open its page yourself to check the mark'), { blocked: true });
  }
  if (!page.ok) throw new Error(`The page answered with status ${page.status}`);
  let marks;
  if (source.typed) marks = typedMarks(source.typed, Buffer.from(await page.arrayBuffer()));
  else {
    const html = await page.text();
    // Some schools reuse one address every year, so the page itself must still name the session.
    const [from, to] = source.session.split('/');
    if (!new RegExp(`${from}\\s*[/-]\\s*${to}|\\b${from}\\s+UTME`).test(html)) {
      throw new Error(`The page no longer mentions ${source.session}. Check it, then update pages.json`);
    }
    marks = source.parse(html);
  }
  if (marks.length < source.minRows) throw new Error(`Only ${marks.length} marks found, expected at least ${source.minRows}. The page may have changed`);
  return marks;
};

// Saves the marks that are not in the waiting room yet. Returns how many were new.
const saveMarks = async (db, source, marks) => {
  const university = (await db.query('SELECT id FROM universities WHERE name = $1', [source.name])).rows[0];
  if (!university) throw new Error(`No university called "${source.name}" in the database`);
  const pairs = (await db.query(
    `SELECT cu.id, c.name AS course, cu.localized_course_name AS local
     FROM course_university cu JOIN courses c ON c.id = cu.course_id
     WHERE cu.university_id = $1`, [university.id])).rows;
  const findPair = matcher(pairs, marks.map((m) => m.course));

  let added = 0;
  for (const m of marks) {
    const pair = m.category === 'utme_all' ? null : findPair(m.course);
    // The same number for the same course and session is only ever saved once,
    // so a mark you rejected does not come back every week.
    const saved = await db.query(
      `INSERT INTO cutoff_updates (university_id, course_university_id, raw_university, raw_course, session, category,
                                   aggregate_cutoff, utme_cutoff, source_url)
       SELECT $1::int, $2::int, $3::text, $4::text, $5::varchar, $6::varchar, $7::numeric, $8::int, $9::text
       WHERE NOT EXISTS (
         SELECT 1 FROM cutoff_updates
         WHERE raw_university = $3 AND raw_course = $4 AND session = $5 AND category = $6
           AND aggregate_cutoff IS NOT DISTINCT FROM $7::numeric AND utme_cutoff IS NOT DISTINCT FROM $8::int)
       RETURNING id`,
      [university.id, pair, source.raw, m.course, source.session, m.category, m.aggregate, m.utme, source.url]);
    added += saved.rows.length;
    // Older rows were saved without a course. Fill it in, but never touch a mark someone already decided on.
    if (pair && !saved.rows.length) {
      await db.query(
        `UPDATE cutoff_updates SET course_university_id = $1
         WHERE course_university_id IS NULL AND status = 'pending' AND raw_university = $2 AND raw_course = $3 AND session = $4`,
        [pair, source.raw, m.course, source.session]);
    }
  }
  // Marks saved before phase 7 have no university_id yet.
  await db.query('UPDATE cutoff_updates SET university_id = $1 WHERE raw_university = $2 AND university_id IS NULL', [university.id, source.raw]);
  return added;
};

// Reads and saves one source, and writes down how it went. Never throws, so one broken site cannot stop the rest.
export const crawlSource = async (source, { fetchPage, now } = {}) => {
  const run = { source: source.key, ok: false, blocked: false, found: 0, added: 0, message: null };
  try {
    const marks = await readSource(source, fetchPage);
    run.found = marks.length;
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); // all of this page's marks are saved, or none
      run.added = await saveMarks(db, source, marks);
      await db.query('COMMIT');
      run.ok = true;
    } catch (error) {
      await db.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      db.release();
    }
    if (source.session < currentSession(now)) {
      run.message = `We only have ${source.session} here. When the school publishes ${currentSession(now)}, put the new page in pages.json.`;
    }
  } catch (error) {
    run.blocked = Boolean(error.blocked);
    run.message = error.cause?.code ? `${error.message} (${error.cause.code})` : error.message;
  }
  await pool.query('INSERT INTO crawl_runs (source, ok, found, added, message) VALUES ($1, $2, $3, $4, $5)',
    [run.source, run.ok, run.found, run.added, run.message]);
  return run;
};
