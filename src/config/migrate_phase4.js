import pool from './db.js';

const migratePhase4 = async () => {
  try {
    await pool.query(`
      ALTER TABLE course_university ADD COLUMN IF NOT EXISTS aggregate_cutoff NUMERIC;

      ALTER TABLE cutoff_updates ADD COLUMN IF NOT EXISTS aggregate_cutoff NUMERIC;
      ALTER TABLE cutoff_updates ADD COLUMN IF NOT EXISTS category VARCHAR(30) DEFAULT 'merit';
    `);

    console.log('Phase 4 migration complete');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exit(1);
  }
};

migratePhase4();