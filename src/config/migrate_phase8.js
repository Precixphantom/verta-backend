// src/config/migrate_phase8.js
// Phase 8: gets the database ready for dates of birth, parent permission and school codes.
// It only ADDS things. It deletes nothing and changes no account's details. Safe to run again.
//
// PRACTICE (saves nothing): node src/config/migrate_phase8.js
// APPLY (saves for real):   node src/config/migrate_phase8.js --apply
// To also let another Verta account open the team page, add: --team their@email.com

import { pathToFileURL } from 'node:url';
import pool from './db.js';

export const PHASE8_SQL = `
  -- 1. Empty for accounts made before this change.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth DATE;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_version VARCHAR(20); -- the Privacy page they agreed to
  ALTER TABLE users ADD COLUMN IF NOT EXISTS is_team BOOLEAN NOT NULL DEFAULT FALSE; -- may open the parent permission page

  -- 2. A student waiting for a parent to answer. Deleted when the parent answers, or after 7 days.
  CREATE TABLE IF NOT EXISTS consent_requests (
    id SERIAL PRIMARY KEY,
    link_hash CHAR(64) UNIQUE NOT NULL,  -- a fingerprint of the link, never the link itself
    student_first_name VARCHAR(30) NOT NULL,
    parent_email VARCHAR(150) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
  );

  -- 3. One row for each permission. It holds the code the student signs up with, and the proof.
  --    Deleting the student's account deletes the row too.
  CREATE TABLE IF NOT EXISTS consents (
    id SERIAL PRIMARY KEY,
    source VARCHAR(10) NOT NULL CHECK (source IN ('parent', 'school')),
    code_hash CHAR(64) UNIQUE NOT NULL,  -- a fingerprint of the code, never the code itself
    user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE, -- empty until the code is used
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- for a parent, the moment they agreed
    used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,              -- only for a parent's code. School codes stay until used or cancelled
    privacy_version VARCHAR(20),         -- for a school code, filled in when the student signs up
    link_hash CHAR(64) UNIQUE,
    student_first_name VARCHAR(30),
    parent_name VARCHAR(150),
    parent_relationship VARCHAR(20),
    parent_email VARCHAR(150),
    school_name VARCHAR(150),
    created_by VARCHAR(150)              -- the team member who made the school code
  );

  -- 4. How many parent emails went out each day, so they cannot use up the daily limit. No names or emails.
  CREATE TABLE IF NOT EXISTS parent_mail_days (day DATE PRIMARY KEY, sent INTEGER NOT NULL);

  -- 5. Whoever can approve cut-off marks today can also open the new page.
  UPDATE users SET is_team = TRUE WHERE is_reviewer AND NOT is_team;
`;

const migrate = async () => {
  const apply = process.argv.includes('--apply');
  const at = process.argv.indexOf('--team');
  const email = at === -1 ? null : String(process.argv[at + 1] || '').trim().toLowerCase();
  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN'); // nothing is permanent until COMMIT
    await db.query("SET LOCAL lock_timeout = '10s'"); // give up instead of making students wait
    const name = (await db.query('SELECT current_database() AS name')).rows[0].name;
    if (name !== 'verta_db') throw new Error(`This is ${name}, not verta_db. Check DATABASE_URL in .env`);

    await db.query(PHASE8_SQL);

    // "Delete my account" clears these two tables. Any other table that points to a student would block it.
    const { rows: others } = await db.query(
      `SELECT DISTINCT conrelid::regclass::text AS name FROM pg_constraint
       WHERE contype = 'f' AND confrelid = 'users'::regclass AND confdeltype <> 'c'
         AND conrelid <> ALL (ARRAY['consents'::regclass, 'user_group_scores'::regclass]::oid[])`);
    if (others.length) throw new Error(`These tables also point to students: ${others.map((t) => t.name).join(', ')}. Send this message to Claude.`);

    if (email !== null) {
      const { rowCount } = await db.query('UPDATE users SET is_team = TRUE WHERE LOWER(email) = $1', [email]);
      if (rowCount !== 1) throw new Error(`No Verta account uses "${email}". Sign up in the app with it first, then run this again.`);
    }
    const { rows } = await db.query('SELECT email FROM users WHERE is_team ORDER BY email');
    console.log('People who can open the parent permission page:', rows.map((r) => r.email).join(', ') || 'nobody yet');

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
