// Sets a new password for ONE student who forgot theirs.
// First make sure the person asking really owns the account.
//
// Run: npm run reset-password -- student@example.com
//
// It shows the account and changes nothing unless you add --apply:
//      npm run reset-password -- student@example.com --apply
// Then send the student the temporary password it prints.
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import pool from '../src/config/db.js';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const email = (args.find((a) => !a.startsWith('--')) || '').trim().toLowerCase();

// No look-alike characters (0 and O, 1 and l), so it is easy to copy from a phone.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newPassword = () => Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

try {
  if (!email.includes('@')) throw new Error('Type the email of the account, for example: npm run reset-password -- student@example.com');

  const { rows } = await pool.query('SELECT id, full_name, level FROM users WHERE LOWER(email) = $1', [email]);
  if (rows.length !== 1) throw new Error(`Found ${rows.length} accounts with that email, expected 1`);
  console.log(`Account: ${rows[0].full_name}, ${rows[0].level}, ${email}`);

  if (APPLY) {
    const password = newPassword();
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(password, 10), rows[0].id]);
    console.log(`Done. Temporary password: ${password}`);
  } else {
    console.log('PRACTICE ONLY. Nothing was changed. Add --apply to set a new password.');
  }
} catch (error) {
  console.error('STOPPED, nothing was changed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
