// src/config/loadQuestions.js
// Saves Mary's questions in interest_items and links each senior question to its course group.
//
// PRACTICE (saves nothing): node src/config/loadQuestions.js
// APPLY (saves for real):    node src/config/loadQuestions.js --apply
//
// What it changes for students:
//   Juniors: Mary's 21 questions replace the old 18 straight away.
//   Seniors: nothing changes yet. Their new questions are saved but kept hidden.
//
// How the hiding works: the live app asks for questions WHERE level = 'JSS' or level = 'SSS'.
// A row with an empty level never matches, so no student can see it.
//   status 'live'    = students can see it
//   status 'waiting' = a new senior question, hidden until the assessment API is updated
//   status 'retired' = an old junior question, hidden but not deleted, so it can come back
//
// It is safe to run again. Questions already saved are updated, not added twice.

import pool from './db.js'; // the shared connection to Neon
import { QUESTIONS } from './maryQuestions.js'; // the list of questions

const APPLY = process.argv.includes('--apply'); // true only if you typed --apply
const DEPARTMENTS = ['Science', 'Commercial', 'Arts']; // the only three allowed
const OLD_JUNIOR = 18; // how many old junior questions we expect to find
const MIN_PER_GROUP = 3; // a department is ready once every group has at least this many

// Turn each line of the list into an object with names, which is easier to read below
const items = QUESTIONS.map(([code, department, group, text], i) => ({
  code, // for example SSS-SCI-01
  department, // Science, Commercial or Arts
  group_name: group, // the course group, or null for juniors
  text, // the question itself
  display_order: i + 1, // keeps the order of the list
  junior: String(code).startsWith('JSS-'), // true for junior questions
}));

// Looks for mistakes in the list before the database is touched
const checkList = () => {
  const problems = []; // every mistake found goes in here
  const codes = new Set(); // codes seen so far
  const texts = new Set(); // question texts seen so far
  for (const q of items) { // one question at a time
    if (!/^(JSS|SSS-(SCI|COM|ART))-\d{2}$/.test(q.code)) problems.push(`${q.code}: the code has the wrong shape`);
    if (codes.has(q.code)) problems.push(`${q.code}: this code is used twice`);
    codes.add(q.code); // remember the code
    if (!DEPARTMENTS.includes(q.department)) problems.push(`${q.code}: unknown department ${q.department}`);
    const short = { SCI: 'Science', COM: 'Commercial', ART: 'Arts' }[String(q.code).split('-')[1]]; // department in the code
    if (!q.junior && short !== q.department) problems.push(`${q.code}: the code and the department do not agree`);
    if (q.junior && q.group_name) problems.push(`${q.code}: a junior question should have null for the group`);
    if (!q.junior && !q.group_name) problems.push(`${q.code}: a senior question needs a group`);
    if (typeof q.text !== 'string' || q.text.trim().length < 15) problems.push(`${q.code}: the question is missing or too short`);
    if (/goes here|placeholder|todo|lorem/i.test(q.text)) problems.push(`${q.code}: this looks like placeholder text`);
    const key = `${q.junior}|${String(q.text).trim().toLowerCase()}`; // same text at the same level is a copy
    if (texts.has(key)) problems.push(`${q.code}: this question is in the list twice`);
    texts.add(key); // remember the text
  } // end of loop
  for (const d of DEPARTMENTS) { // juniors need the same number per department to be fair
    const n = items.filter((q) => q.junior && q.department === d).length; // count this department
    if (n !== 7) problems.push(`Juniors: ${d} has ${n} questions, expected 7`);
  } // end of loop
  if (problems.length) throw new Error(`The list has mistakes:\n  ${problems.join('\n  ')}`); // stop here
}; // end of checkList

// Exactly what the live app would show a student at this level
const visible = async (db, level) =>
  (await db.query('SELECT id, track, item_text FROM interest_items WHERE level = $1 ORDER BY id', [level])).rows;

const load = async () => {
  let db; // one connection, needed for a transaction
  try {
    checkList(); // stop early if the list has a mistake
    db = await pool.connect(); // borrow a connection
    await db.query('BEGIN'); // nothing is permanent until COMMIT
    await db.query("SET LOCAL lock_timeout = '10s'"); // give up instead of making students wait

    // ---------- 1. CHECK WE ARE IN THE RIGHT PLACE ----------
    const dbName = (await db.query('SELECT current_database() AS name')).rows[0].name; // which database is this
    if (dbName !== 'verta_db') throw new Error(`This is ${dbName}, not verta_db. Check DATABASE_URL in .env`);
    const groups = (await db.query('SELECT name, department FROM course_groups')).rows; // the 15 groups
    const groupDept = new Map(groups.map((g) => [g.name, g.department])); // group name to department
    const wrong = items.filter((q) => !q.junior && groupDept.get(q.group_name) !== q.department); // spelling or department is off
    if (wrong.length) throw new Error(`No matching group for: ${wrong.map((q) => `${q.code} (${q.group_name})`).join(', ')}`);
    const seniorsBefore = await visible(db, 'SSS'); // what seniors see now, compared again at the end

    // ---------- 2. GET THE TABLE READY ----------
    await db.query(`
      ALTER TABLE interest_items ADD COLUMN IF NOT EXISTS code VARCHAR(20);  -- Mary's code, empty on old questions
      ALTER TABLE interest_items ADD COLUMN IF NOT EXISTS status VARCHAR(10) NOT NULL DEFAULT 'live'; -- see the top
      ALTER TABLE interest_items ALTER COLUMN level DROP NOT NULL;           -- an empty level means hidden
      ALTER TABLE interest_items ALTER COLUMN item_text TYPE TEXT;           -- room for long questions
      CREATE UNIQUE INDEX IF NOT EXISTS interest_items_code_key ON interest_items (code); -- no code twice
    `); // end of table changes

    // ---------- 3. RETIRE THE OLD JUNIOR QUESTIONS ----------
    const retired = await db.query(
      "UPDATE interest_items SET level = NULL, status = 'retired' WHERE level = 'JSS' AND code IS NULL"); // old ones have no code
    if (![0, OLD_JUNIOR].includes(retired.rowCount)) { // 18 the first time, 0 on later runs
      throw new Error(`Found ${retired.rowCount} old junior questions, expected ${OLD_JUNIOR}. Ask Claude first.`);
    } // end of check

    // ---------- 4. SAVE THE QUESTIONS ----------
    // The whole list goes in one trip, so the table is only busy for a moment
    const list = JSON.stringify(items); // the list as text
    const saved = await db.query(
      `INSERT INTO interest_items (code, level, status, track, item_text, display_order)
       SELECT q.code,
              CASE WHEN q.junior THEN 'JSS' END,                   -- seniors get an empty level
              CASE WHEN q.junior THEN 'live' ELSE 'waiting' END,   -- seniors wait for the new API
              q.department, q.text, q.display_order
       FROM jsonb_to_recordset($1::jsonb)
         AS q(code text, department text, text text, display_order int, junior boolean)
       ORDER BY q.display_order
       ON CONFLICT (code) DO UPDATE                                -- already saved, so only refresh the words
         SET track = EXCLUDED.track, item_text = EXCLUDED.item_text, display_order = EXCLUDED.display_order
       RETURNING (xmax = 0) AS is_new`, [list]); // is_new is true for a new row, false for a refreshed one
    const added = saved.rows.filter((r) => r.is_new).length; // how many were new

    // A question that is saved but no longer in the list means someone deleted or renamed a line
    const lost = (await db.query('SELECT code FROM interest_items WHERE code IS NOT NULL AND code <> ALL($1::text[])',
      [items.map((q) => q.code)])).rows; // saved codes missing from the list
    if (lost.length) throw new Error(`Saved before but missing from the list now: ${lost.map((r) => r.code).join(', ')}`);

    // ---------- 5. LINK SENIOR QUESTIONS TO THEIR GROUPS ----------
    await db.query( // clear the links of these questions first, in case Mary moved one to another group
      'DELETE FROM interest_item_groups WHERE item_id IN (SELECT id FROM interest_items WHERE code IS NOT NULL)');
    const links = await db.query(
      `INSERT INTO interest_item_groups (item_id, group_id)
       SELECT i.id, g.id
       FROM jsonb_to_recordset($1::jsonb) AS q(code text, group_name text)
       JOIN interest_items i ON i.code = q.code        -- the saved question
       JOIN course_groups g ON g.name = q.group_name   -- its group (juniors have none, so they are skipped)
      `, [list]); // one link per senior question
    const seniors = items.filter((q) => !q.junior).length; // how many links there should be
    if (links.rowCount !== seniors) throw new Error(`Made ${links.rowCount} links, expected ${seniors}`);

    // ---------- 6. CHECK WHAT STUDENTS WOULD SEE ----------
    const juniorsAfter = await visible(db, 'JSS'); // the junior test after the change
    const seniorsAfter = await visible(db, 'SSS'); // the senior test after the change
    if (juniorsAfter.length !== items.length - seniors) throw new Error(`Juniors would see ${juniorsAfter.length} questions`);
    if (JSON.stringify(seniorsBefore) !== JSON.stringify(seniorsAfter)) { // must be exactly the same as before
      throw new Error('This would change what seniors see today.');
    } // end of check

    // ---------- 7. REPORT ----------
    console.log(`Questions: ${added} added, ${saved.rowCount - added} already saved. Links to groups: ${links.rowCount}`);
    console.log(`Old junior questions hidden in this run: ${retired.rowCount}`);
    console.log(`Juniors see: ${juniorsAfter.length} questions (${DEPARTMENTS.map((d) =>
      `${d} ${juniorsAfter.filter((r) => r.track === d).length}`).join(', ')})`); // per department
    console.log(`Seniors see: ${seniorsAfter.length} questions, same as before`);
    const counts = (await db.query( // read the links back from the database
      `SELECT g.department, g.name, COUNT(l.item_id)::int AS n
       FROM course_groups g LEFT JOIN interest_item_groups l ON l.group_id = g.id
       GROUP BY g.id ORDER BY g.display_order`)).rows; // LEFT JOIN keeps groups with no questions
    for (const d of DEPARTMENTS) { // one department at a time
      const mine = counts.filter((c) => c.department === d); // its groups
      const need = mine.reduce((sum, c) => sum + Math.max(0, MIN_PER_GROUP - c.n), 0); // how many are missing
      console.log(`\n${d}: ${need ? `NOT READY, ${need} more questions needed` : 'READY for the new senior test'}`);
      mine.forEach((c) => console.log(`  ${c.n}  ${c.name}${c.n < MIN_PER_GROUP ? `  (needs ${MIN_PER_GROUP - c.n} more)` : ''}`));
    } // end of departments

    // ---------- 8. SAVE OR CANCEL ----------
    await db.query(APPLY ? 'COMMIT' : 'ROLLBACK'); // COMMIT saves, ROLLBACK cancels
    console.log(APPLY ? '\nAPPLIED. The changes are saved.' : '\nPRACTICE ONLY. Nothing was saved.');
  } catch (error) {
    if (db) await db.query('ROLLBACK').catch(() => {}); // cancel half done work
    console.error('STOPPED, nothing was saved:', error.message); // say why
    process.exitCode = 1; // 1 means failure
  } finally {
    if (db) db.release(); // give the connection back
    await pool.end(); // close so the script can finish
  }
};

load(); // run it
