import pool from './db.js';

// Adds a column that records when each student agreed to the Terms.
// Safe to run more than once, and it does not touch existing data.
const migratePhase5 = async () => {
  try {
    await pool.query(
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ'
    );
    console.log('Phase 5 migration complete');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exit(1);
  }
};

migratePhase5();
