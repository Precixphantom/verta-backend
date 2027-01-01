// Deletes parent requests nobody answered in time, and codes nobody used in time. GitHub runs it every day.
import pool from '../src/config/db.js';
import { deleteExpired } from '../src/services/deleteExpired.js';

try {
  const { requests, codes } = await deleteExpired();
  console.log(`Deleted ${requests} unanswered requests and ${codes} unused codes.`);
} catch (error) {
  console.error('Could not delete:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
