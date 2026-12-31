// src/config/migrate_phase7.js
// Phase 7: gets the database ready for the bigger crawler and the review page.
// It only ADDS things. It deletes nothing and changes no saved mark. Safe to run again.
//
// PRACTICE (saves nothing): node src/config/migrate_phase7.js
// APPLY (saves for real):    node src/config/migrate_phase7.js --apply
// Also choose who approves:  node src/config/migrate_phase7.js --apply --reviewer their@email.com

import { pathToFileURL } from 'node:url';
import pool from './db.js';

export const PHASE7_SQL = `
  -- 1. Who may open the review page. Everyone starts as FALSE.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS is_reviewer BOOLEAN NOT NULL DEFAULT FALSE;

  -- 2. UTME and post-UTME marks keep their own session, link and date, because a school can
  --    publish them on a different page from the score out of 100.
  --    utme_session is empty on every old row, and the app only shows marks that have one.
  ALTER TABLE course_university ALTER COLUMN post_utme_cutoff TYPE NUMERIC;
  ALTER TABLE course_university ADD COLUMN IF NOT EXISTS utme_session VARCHAR(20);
  ALTER TABLE course_university ADD COLUMN IF NOT EXISTS utme_source_url TEXT;
  ALTER TABLE course_university ADD COLUMN IF NOT EXISTS utme_updated_at TIMESTAMP;
  -- TRUE when the mark is the school's one minimum for every course, not a mark for this course.
  ALTER TABLE course_university ADD COLUMN IF NOT EXISTS utme_is_general BOOLEAN NOT NULL DEFAULT FALSE;

  -- 3. Links every waiting mark to its university, so the page can offer the right courses.
  ALTER TABLE cutoff_updates ADD COLUMN IF NOT EXISTS university_id INTEGER REFERENCES universities(id) ON DELETE CASCADE;

  -- 4. One row for every page the crawler checks, so you can see that it is running.
  CREATE TABLE IF NOT EXISTS crawl_runs (
    id SERIAL PRIMARY KEY,
    source VARCHAR(20) NOT NULL,
    ok BOOLEAN NOT NULL,
    found INTEGER NOT NULL DEFAULT 0,  -- marks read from the page
    added INTEGER NOT NULL DEFAULT 0,  -- new ones sent to the review page
    message TEXT,
    finished_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

const migrate = async () => {
  const apply = process.argv.includes('--apply');
  const at = process.argv.indexOf('--reviewer');
  const email = at === -1 ? null : String(process.argv[at + 1] || '').trim().toLowerCase();
  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN'); // nothing is permanent until COMMIT
    await db.query("SET LOCAL lock_timeout = '10s'"); // give up instead of making students wait
    const name = (await db.query('SELECT current_database() AS name')).rows[0].name;
    if (name !== 'verta_db') throw new Error(`This is ${name}, not verta_db. Check DATABASE_URL in .env`);

    await db.query(PHASE7_SQL);

    if (email !== null) {
      const { rowCount } = await db.query('UPDATE users SET is_reviewer = TRUE WHERE LOWER(email) = $1', [email]);
      if (rowCount !== 1) throw new Error(`No Verta account uses "${email}". Sign up in the app with it first, then run this again.`);
    }
    const { rows } = await db.query('SELECT email FROM users WHERE is_reviewer ORDER BY email');
    console.log('People who can approve marks:', rows.map((r) => r.email).join(', ') || 'nobody yet');

    await db.query(apply ? 'COMMIT' : 'ROLLBACK');
    console.log(apply ? 'APPLIED. The changes are saved.' : 'PRACTICE ONLY. Nothing was saved.');
  } catch (error) {
    if (db) await db.query('ROLLBACK').catch(() => {});
    console.error('STOPPED, nothing was saved:', error.message);
    process.exitCode = 1;
  } finally {
    if (db) db.release();
    await pool.end();
  }
};

// Only run when started by hand, not when a test imports the SQL above.
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) migrate();
