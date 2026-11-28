import pool from './db.js';

const migratePhase3 = async () => {
  try {
    await pool.query(`
      ALTER TABLE course_university ADD COLUMN IF NOT EXISTS cutoff_session VARCHAR(20);
      ALTER TABLE course_university ADD COLUMN IF NOT EXISTS cutoff_source_url TEXT;
      ALTER TABLE course_university ADD COLUMN IF NOT EXISTS cutoff_status VARCHAR(20) DEFAULT 'unverified';
      ALTER TABLE course_university ADD COLUMN IF NOT EXISTS cutoff_updated_at TIMESTAMP;

      ALTER TABLE universities ADD COLUMN IF NOT EXISTS website TEXT;

      CREATE TABLE IF NOT EXISTS cutoff_updates (
        id SERIAL PRIMARY KEY,
        course_university_id INTEGER REFERENCES course_university(id) ON DELETE CASCADE,
        raw_university TEXT,
        raw_course TEXT,
        session VARCHAR(20) NOT NULL,
        utme_cutoff INTEGER,
        post_utme_cutoff NUMERIC,
        source_url TEXT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'approved', 'rejected', 'unverified')),
        found_at TIMESTAMP DEFAULT NOW(),
        reviewed_by VARCHAR(100),
        reviewed_at TIMESTAMP
      );
    `);

    console.log('Phase 3 migration complete');
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exit(1);
  }
};

migratePhase3();