import pool from '../config/db.js';
import { birthDateIsRequired } from '../config/privacy.js';
import { codeHash, newSchoolCode } from '../services/consentCodes.js';
import { deleteExpired } from '../services/deleteExpired.js';
import { deleteStudent } from '../services/students.js';
import { answer, fail, transaction } from '../services/transaction.js';
import { cleanLine } from '../services/typed.js';

// The Verta team's page: school codes, and the proof of who agreed and when.

const SHOWN = 200;

// GET /api/team/consents?q=ada
export const getConsents = answer(async (req) => {
  await deleteExpired();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`; // so % and _ are only letters to look for
  const consents = await pool.query(
    `SELECT c.id, c.source, c.school_name, c.student_first_name, c.parent_name, c.parent_relationship, c.parent_email,
            c.privacy_version, c.created_at, c.used_at, c.created_by, u.full_name AS student_name, u.email AS student_email,
            -- worth a look: a student may have typed their own email as the parent's
            COALESCE(LOWER(u.email) = c.parent_email, FALSE) AS same_email
     FROM consents c LEFT JOIN users u ON u.id = c.user_id
     WHERE (c.source = 'parent' OR c.user_id IS NOT NULL)
       AND concat_ws(' ', c.school_name, c.student_first_name, c.parent_name, c.parent_email, u.full_name, u.email) ILIKE $1
     ORDER BY COALESCE(c.used_at, c.created_at) DESC, c.id DESC LIMIT ${SHOWN}`, [like]);
  const schools = await pool.query(
    `SELECT school_name AS name, COUNT(*)::int AS codes, COUNT(user_id)::int AS used
     FROM consents WHERE source = 'school' GROUP BY school_name ORDER BY school_name`);
  const waiting = await pool.query('SELECT COUNT(*)::int AS n FROM consent_requests');
  return {
    consents: consents.rows, limit: SHOWN, schools: schools.rows, waiting: waiting.rows[0].n,
    old_sign_up_open: !birthDateIsRequired(), // the page reminds the team to close it
  };
});

// POST /api/team/codes
// Body: { school, count, forms_signed: true }. The codes are in this answer only, because we save just their fingerprints.
export const createCodes = answer(async (req) => {
  const { school, count, forms_signed } = req.body || {};
  const typed = cleanLine(school);
  if (!typed) throw fail(400, 'BAD_SCHOOL', 'Type the name of the school');
  if (!Number.isInteger(count) || count < 1 || count > 200) throw fail(400, 'BAD_COUNT', 'Make between 1 and 200 codes at a time');
  if (forms_signed !== true) throw fail(400, 'FORMS', 'Codes are only for students whose parents have signed the form');

  // "Queens College" and "queens college" are one school, so keep the first spelling.
  const same = await pool.query("SELECT school_name FROM consents WHERE source = 'school' AND LOWER(school_name) = LOWER($1) LIMIT 1", [typed]);
  const name = same.rows[0]?.school_name ?? typed;
  const codes = new Set();
  while (codes.size < count) codes.add(newSchoolCode());
  await pool.query(
    `INSERT INTO consents (source, code_hash, school_name, created_by) SELECT 'school', hash, $2, $3 FROM unnest($1::text[]) AS hash`,
    [[...codes].map(codeHash), name, req.teamEmail]);
  return { status: 201, school: name, codes: [...codes] };
});

// POST /api/team/codes/cancel
// Body: { school }. Stops every unused code of one school, for example when a list is lost. Students already signed up stay.
export const cancelCodes = answer(async (req) => {
  const { rowCount } = await pool.query(
    "DELETE FROM consents WHERE source = 'school' AND user_id IS NULL AND school_name = $1", [String(req.body?.school ?? '')]);
  return { cancelled: rowCount };
});

// DELETE /api/team/consents/:id
// A parent took back their permission: the student's account, result and permission are all deleted.
export const withdrawConsent = answer(async (req) => transaction(async (db) => {
  const { rows } = await db.query('SELECT user_id FROM consents WHERE id = $1 FOR UPDATE', [req.params.id]);
  if (!rows[0]) throw fail(404, 'GONE', 'This permission no longer exists');
  if (rows[0].user_id === null) await db.query('DELETE FROM consents WHERE id = $1', [req.params.id]);
  else if (!(await deleteStudent(db, rows[0].user_id))) throw fail(403, 'TEAM_ACCOUNT', 'A team account cannot be deleted here');
  return { deleted: true };
}));
