// src/config/migrate_phase6.js
// Phase 6: get the database ready for loading Mary's 60 course file.
// It makes safety copies, adds an "is_offered" switch, and loosens two rules
// that would otherwise block new rows. It deletes nothing.

import pool from './db.js'; // the shared connection to Neon (reads DATABASE_URL from .env)

const migratePhase6 = async () => {
  try {
    // One query with several statements: Postgres runs them as one unit,
    // so if any line fails, none of them are saved.
    await pool.query(`
      -- 1. Safety copies of the three tables the data load could affect
      CREATE TABLE IF NOT EXISTS courses_backup_20261228 AS SELECT * FROM courses;
      CREATE TABLE IF NOT EXISTS course_university_backup_20261228 AS SELECT * FROM course_university;
      CREATE TABLE IF NOT EXISTS cutoff_updates_backup_20261228 AS SELECT * FROM cutoff_updates;

      -- 2. New switch on every course and university pair: true = show it, false = hidden.
      --    Every existing row starts as true, so nothing changes yet.
      ALTER TABLE course_university ADD COLUMN IF NOT EXISTS is_offered BOOLEAN NOT NULL DEFAULT TRUE;

      -- 3. The old placeholder UTME column must be allowed to be empty, because
      --    real cutoffs now live in aggregate_cutoff and new rows have no UTME number.
      ALTER TABLE course_university ALTER COLUMN utme_cutoff DROP NOT NULL;

      -- 4. New courses have no department until Mary confirms the sorting,
      --    so primary_track must be allowed to be empty.
      ALTER TABLE courses ALTER COLUMN primary_track DROP NOT NULL;
    `);

    console.log('Phase 6 migration complete'); // tell us it worked
    process.exit(0); // 0 means success
  } catch (error) {
    console.error('Migration failed:', error.message); // show why it failed
    process.exit(1); // 1 means failure
  }
};

migratePhase6(); // run it