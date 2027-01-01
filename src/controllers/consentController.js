import pool from '../config/db.js';
import { PRIVACY_VERSIONS } from '../config/privacy.js';
import { codeForLink, codeHash, linkHash, newLinkToken } from '../services/consentCodes.js';
import { deleteExpired } from '../services/deleteExpired.js';
import { mailIsReady, sendMail, siteFor } from '../services/mail.js';
import { askParentEmail, codeEmail } from '../services/parentEmails.js';
import { isFirstName } from '../services/resetEmail.js';
import { answer, fail, transaction } from '../services/transaction.js';
import { cleanEmail, cleanLine, isEmail } from '../services/typed.js';

// A parent or guardian agreeing to a student under 18 using Verta.
// The student's page never receives the parent's link. Only the email has it.

const RELATIONSHIPS = ['Mother', 'Father', 'Guardian'];
const WAITING_AT_ONCE = 3; // unanswered emails one parent can have from us, for example for three children

// Gmail sends about 100 emails a day for password resets and parents together. Each request can need two
// (the link, then the code), so 40 requests leave room for password resets. Raise it if the email service changes.
const dailyLimit = () => Number(process.env.PARENT_EMAILS_A_DAY) || 40;

const linkEnded = () => fail(400, 'LINK_ENDED', 'This link has been answered or is too old');

// POST /api/consent/ask
// Body: { first_name, parent_email }. Nothing else about the student is kept until the parent agrees.
export const askParent = answer(async (req) => {
  const { first_name, parent_email } = req.body || {};
  const name = typeof first_name === 'string' ? first_name.trim() : '';
  const email = typeof parent_email === 'string' ? cleanEmail(parent_email) : '';
  // The name goes into an email to someone we do not know, so it can only be a normal looking first name.
  if (!isFirstName(name)) throw fail(400, 'BAD_NAME', 'Type only your first name, using letters');
  if (!isEmail(email) || email.length > 150) throw fail(400, 'BAD_EMAIL', 'Enter an email like parent@example.com');
  if (!mailIsReady()) throw fail(503, 'MAIL_FAILED', 'Emails are not ready yet');

  await deleteExpired();
  const waiting = await pool.query('SELECT COUNT(*)::int AS n FROM consent_requests WHERE parent_email = $1', [email]);
  if (waiting.rows[0].n >= WAITING_AT_ONCE) {
    throw fail(429, 'ALREADY_ASKED', 'We have already written to this email. Ask your parent or guardian to look for it, and to check their spam folder');
  }
  // One step that counts and checks together, so two requests cannot both take the last place.
  const today = await pool.query(
    `INSERT INTO parent_mail_days AS d (day, sent) VALUES ((NOW() AT TIME ZONE 'Africa/Lagos')::date, 1)
     ON CONFLICT (day) DO UPDATE SET sent = d.sent + 1 WHERE d.sent < $1 RETURNING sent`, [dailyLimit()]);
  if (today.rows.length === 0) throw fail(503, 'MAIL_FULL', 'We have sent all the emails we can today');

  const token = newLinkToken();
  await pool.query(
    `INSERT INTO consent_requests (link_hash, student_first_name, parent_email, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '7 days')`, [linkHash(token), name, email]);
  try {
    // After the # the browser keeps the token to itself, so it never lands in a server's log.
    await sendMail('Parent', email, askParentEmail(name, `${siteFor(req.headers.origin)}/parent#${token}`));
  } catch (error) {
    console.error('askParent error:', error.message);
    await pool.query('DELETE FROM consent_requests WHERE link_hash = $1', [linkHash(token)]); // nobody can answer it
    throw fail(503, 'MAIL_FAILED', 'The email could not be sent');
  }
  return { status: 201, message: 'Email sent' };
});

// Once a parent has agreed, their link shows the code again until the student uses it.
const agreed = async (token) => {
  const { rows } = await pool.query(
    'SELECT student_first_name, used_at FROM consents WHERE link_hash = $1 AND (used_at IS NOT NULL OR expires_at > NOW())', [linkHash(token)]);
  if (!rows[0]) throw linkEnded();
  const first_name = rows[0].student_first_name;
  return rows[0].used_at ? { state: 'used', first_name } : { state: 'agreed', first_name, code: codeForLink(token) };
};

const tokenFrom = (req) => {
  const token = req.body?.token;
  if (typeof token !== 'string' || !token || token.length > 200) throw linkEnded();
  return token;
};

// POST /api/consent/open
// Body: { token }, the part of the parent's link after the #. Opening it changes nothing.
export const openLink = answer(async (req) => {
  const token = tokenFrom(req);
  const { rows } = await pool.query(
    'SELECT student_first_name FROM consent_requests WHERE link_hash = $1 AND expires_at > NOW()', [linkHash(token)]);
  return rows[0] ? { state: 'waiting', first_name: rows[0].student_first_name } : agreed(token);
});

// POST /api/consent/answer
// Body: { token, agree: false }, or
// { token, agree: true, parent_name, relationship, is_adult_guardian: true, accept_privacy: true, privacy_version }
export const answerLink = answer(async (req) => {
  const token = tokenFrom(req);
  const { agree, parent_name, relationship, is_adult_guardian, accept_privacy, privacy_version } = req.body;

  if (agree === false) {
    const { rowCount } = await pool.query('DELETE FROM consent_requests WHERE link_hash = $1', [linkHash(token)]);
    if (rowCount === 0) throw linkEnded();
    return { state: 'refused' };
  }

  const name = cleanLine(parent_name);
  if (agree !== true) throw fail(400, 'BAD_ANSWER', 'Choose I agree or I do not agree');
  if (!name) throw fail(400, 'BAD_NAME', 'Please type your full name');
  if (!RELATIONSHIPS.includes(relationship)) throw fail(400, 'BAD_RELATIONSHIP', 'Choose mother, father or guardian');
  if (is_adult_guardian !== true || accept_privacy !== true) throw fail(400, 'BOXES', 'Tick both boxes to agree');
  if (!PRIVACY_VERSIONS.includes(privacy_version)) throw fail(409, 'OLD_PAGE', 'This page has changed. Please refresh it and read it again');

  const code = codeForLink(token);
  const request = await transaction(async (db) => {
    const { rows } = await db.query(
      'DELETE FROM consent_requests WHERE link_hash = $1 AND expires_at > NOW() RETURNING student_first_name, parent_email', [linkHash(token)]);
    if (!rows[0]) return null;
    await db.query(
      `INSERT INTO consents (source, code_hash, link_hash, student_first_name, parent_name, parent_relationship, parent_email, privacy_version, expires_at)
       VALUES ('parent', $1, $2, $3, $4, $5, $6, $7, NOW() + INTERVAL '30 days')`,
      [codeHash(code), linkHash(token), rows[0].student_first_name, name, relationship, rows[0].parent_email, privacy_version]);
    return rows[0];
  });
  if (!request) return agreed(token); // a second tap gets the same code

  let emailed = true;
  try {
    await sendMail('Code', request.parent_email, codeEmail(request.student_first_name, code));
  } catch (error) {
    console.error('answerLink error:', error.message);
    emailed = false; // the page tells the parent to copy the code now
  }
  return { state: 'agreed', first_name: request.student_first_name, code, emailed };
});

// A code that can still be used. db lets sign up check it inside its own transaction.
export const findCode = async (typed, db = pool) => {
  if (typeof typed !== 'string' || typed.length > 50) return null;
  const { rows } = await db.query(
    'SELECT id, source, student_first_name FROM consents WHERE code_hash = $1 AND user_id IS NULL AND (expires_at IS NULL OR expires_at > NOW())',
    [codeHash(typed)]);
  return rows[0] ?? null;
};
export const badCode = () => fail(400, 'BAD_CODE', 'That code is not right, or it has already been used');

// POST /api/consent/check
// Body: { code }. Lets the page say a code is wrong before the student fills in the sign up form.
export const checkCode = answer(async (req) => {
  const found = await findCode(req.body?.code);
  if (!found) throw badCode();
  return { first_name: found.student_first_name };
});
