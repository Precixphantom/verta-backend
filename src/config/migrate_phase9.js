// src/config/migrate_phase9.js
// Phase 9: gets the database ready for Olu, the AI helper.
// It only ADDS one table. It deletes nothing and changes no account. Safe to run again.
//
// PRACTICE (saves nothing): node src/config/migrate_phase9.js
// APPLY (saves for real):   node src/config/migrate_phase9.js --apply

import { pathToFileURL } from 'node:url';
import pool from './db.js';

export const PHASE9_SQL = `
  -- How many messages each student sent to Olu each day. Never what they wrote.
  -- Deleting the student's account deletes the rows too, and every row goes after 7 days.
  CREATE TABLE IF NOT EXISTS olu_days (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    messages INTEGER NOT NULL,
    PRIMARY KEY (user_id, day)
  );
`;

const migrate = async () => {
  const apply = process.argv.includes('--apply');
  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN'); // nothing is permanent until COMMIT
    await db.query("SET LOCAL lock_timeout = '10s'"); // give up instead of making students wait
    const name = (await db.query('SELECT current_database() AS name')).rows[0].name;
    if (name !== 'verta_db') throw new Error(`This is ${name}, not verta_db. Check DATABASE_URL in .env`);

    await db.query(PHASE9_SQL);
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
