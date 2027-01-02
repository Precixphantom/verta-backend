import pool from '../config/db.js';
import bcrypt from 'bcryptjs';
import { passwordMark, signToken } from '../services/loginToken.js';
import { ADULT_AGE, PRIVACY_VERSIONS, birthDateIsRequired } from '../config/privacy.js';
import { ageFrom } from '../services/birthDate.js';
import { mailIsReady } from '../services/mail.js';
import { readResetToken, sendResetMail } from '../services/resetMail.js';
import { deleteStudent } from '../services/students.js';
import { answer, fail, transaction } from '../services/transaction.js';
import { canUseOlu } from '../services/oluAccess.js';
import { cleanEmail, hasHidden, isEmail } from '../services/typed.js';
import { badCode, findCode } from './consentController.js';

const HIDDEN_NAME = 'Your name has a hidden character in it. Please delete it and type your name again';

// Checks a password someone wants to start using. Returns what is wrong with it, or null if it is fine.
// The password scrambler (bcrypt) ignores anything after 72 bytes.
const passwordProblem = (password) => {
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(password) > 72) return 'Password is too long';
  return null;
};

// Checks the date of birth and the Privacy page version. Returns { adult }, or { problem } to send back.
// adult is null for the old sign up page, which asks for neither.
const ageCheck = ({ date_of_birth, privacy_version }) => {
  if (date_of_birth === undefined && !birthDateIsRequired()) return { adult: null };
  if (date_of_birth === undefined) return { problem: [400, 'NEEDS_BIRTH_DATE', 'Verta has a new sign up page. Please refresh this page and start again'] };
  const age = ageFrom(date_of_birth);
  if (age === null) return { problem: [400, 'BAD_BIRTH_DATE', 'Please check your date of birth'] };
  if (!PRIVACY_VERSIONS.includes(privacy_version)) return { problem: [400, 'OLD_PAGE', 'Our Privacy page has changed. Please refresh this page and start again'] };
  return { adult: age >= ADULT_AGE };
};

// POST /api/auth/signup
// A student under 18 must also send consent_code, from their parent or their school.
export const signup = async (req, res) => {
  try {
    const { full_name, email, password, level, accept_terms, date_of_birth, privacy_version, consent_code } = req.body || {};

    // Every text field must really be text, and not empty.
    const isText = (value) => typeof value === 'string' && value.trim() !== '';
    if (![full_name, email, password, level].every(isText)) {
      return res.status(400).json({ message: 'full_name, email, password, and level are required' });
    }

    const name = full_name.trim();
    const address = cleanEmail(email);

    if (hasHidden(name)) return res.status(400).json({ message: HIDDEN_NAME });

    if (!isEmail(address)) {
      return res.status(400).json({ message: 'Enter an email like you@example.com' });
    }

    // These limits match the size of the database columns.
    if (name.length > 150 || address.length > 150) {
      return res.status(400).json({ message: 'Name and email must be 150 characters or fewer' });
    }

    if (!['JSS', 'SSS'].includes(level)) {
      return res.status(400).json({ message: 'level must be JSS or SSS' });
    }

    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ message: problem });

    if (accept_terms !== true) {
      return res.status(400).json({ message: 'You must accept the Terms and Privacy Policy' });
    }

    const { adult, problem: ageProblem } = ageCheck(req.body);
    if (ageProblem) return res.status(ageProblem[0]).json({ code: ageProblem[1], message: ageProblem[2] });
    if (adult === false && !consent_code) {
      return res.status(403).json({ code: 'NEEDS_CONSENT', message: 'A parent or guardian must agree first, because you are under 18' });
    }

    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [address]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const password_hash = await bcrypt.hash(password, 10);

    // NOW() saves the moment the student agreed to the Terms.
    // The account and the used code are saved together, so a code can never make two accounts.
    const user = await transaction(async (db) => {
      const consent = adult === false ? await findCode(consent_code, db) : null;
      if (adult === false && !consent) throw badCode();
      const { rows } = await db.query(
        `INSERT INTO users (full_name, email, password_hash, level, terms_accepted_at, date_of_birth, privacy_version)
         VALUES ($1, $2, $3, $4, NOW(), $5, $6)
         RETURNING id, full_name, email, level, assessment_locked`,
        [name, address, password_hash, level, date_of_birth ?? null, adult === null ? null : privacy_version]
      );
      if (consent) {
        const { rowCount } = await db.query(
          `UPDATE consents SET user_id = $1, used_at = NOW(), privacy_version = COALESCE(privacy_version, $2)
           WHERE id = $3 AND user_id IS NULL`, [rows[0].id, privacy_version, consent.id]);
        if (rowCount === 0) throw badCode(); // someone else used it a split second ago
      }
      return rows[0];
    });

    res.status(201).json({ message: 'Account created', token: signToken({ ...user, password_hash }), user });

  } catch (error) {
    if (error.expected) return res.status(error.status).json({ code: error.code, message: error.message });
    // 23505 means the email was taken a split second ago.
    if (error.code === '23505') {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    console.error('signup error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/auth/login
export const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ message: 'email and password are required' });
    }

    // No account can have a hidden character in its email, and the database would refuse the search.
    if (hasHidden(cleanEmail(email))) return res.status(401).json({ message: 'Invalid email or password' });

    const result = await pool.query(
      'SELECT * FROM users WHERE LOWER(email) = $1',
      [cleanEmail(email)]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const user = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatches) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    res.status(200).json({
      message: 'Login successful',
      token: signToken(user),
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        level: user.level,
        assessment_locked: user.assessment_locked
      }
    });

  } catch (error) {
    console.error('login error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};

// GET /api/auth/me
// Protected by requireAuth. Lets the frontend check current status
// (including assessment_locked) at any time, using just the stored token,
// without needing to log in again or attempt a submit just to read the error.
export const getMe = async (req, res) => {
  try {
        const result = await pool.query(
      // department added so the frontend knows which tab an SSS student starts on
      `SELECT id, full_name, email, level, department, assessment_locked,
              science_score, commercial_score, arts_score, recommended_track,
              is_reviewer, is_team -- show the team links in Settings
       FROM users WHERE id = $1`,
      [req.userId] // the id comes from the verified token, never from the request body
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    // olu tells the page whether to show Olu to this student
    res.status(200).json({ user: { ...result.rows[0], olu: await canUseOlu(req.userId) } });

  } catch (error) {
    console.error('getMe error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};

// PATCH /api/auth/me
// Body: { "full_name": "Ada Obi" }. The name is the only thing a student can change here.
export const updateMe = async (req, res) => {
  try {
    const { full_name } = req.body || {};
    const name = typeof full_name === 'string' ? full_name.trim() : '';
    if (!name) return res.status(400).json({ message: 'Please enter your name' });
    if (hasHidden(name)) return res.status(400).json({ message: HIDDEN_NAME });
    if (name.length > 150) return res.status(400).json({ message: 'Name must be 150 characters or fewer' });

    const { rows } = await pool.query(
      'UPDATE users SET full_name = $1 WHERE id = $2 RETURNING id, full_name', [name, req.userId]
    );
    if (rows.length === 0) return res.status(404).json({ message: 'User not found' });
    res.status(200).json({ user: rows[0] });

  } catch (error) {
    console.error('updateMe error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/auth/delete
// Body: { "password": "..." }. Deletes the account, the result and any parent's permission, for good.
export const deleteMe = answer(async (req) => {
  const { password } = req.body || {};
  if (typeof password !== 'string' || !password) throw fail(400, 'WRONG_PASSWORD', 'Type your password to delete your account');
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.userId]);
  // 400 and not 401, for the same reason as changePassword below.
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) throw fail(400, 'WRONG_PASSWORD', 'Your password is not right');
  if (!(await transaction((db) => deleteStudent(db, req.userId)))) throw fail(403, 'TEAM_ACCOUNT', 'A Verta team account cannot be deleted here');
  return { message: 'Account deleted' };
});

// POST /api/auth/password
// Body: { "current_password": "...", "new_password": "..." }
// The current password is asked for, so a phone left open cannot be used to take the account.
// Every login made with the old password ends. The answer has a new one, so this phone stays logged in.
export const changePassword = async (req, res) => {
  try {
    const { current_password, new_password } = req.body || {};
    if (typeof current_password !== 'string' || typeof new_password !== 'string' || !current_password) {
      return res.status(400).json({ message: 'current_password and new_password are required' });
    }
    const problem = passwordProblem(new_password);
    if (problem) return res.status(400).json({ message: problem });

    const { rows } = await pool.query('SELECT id, email, password_hash FROM users WHERE id = $1', [req.userId]);
    if (rows.length === 0) return res.status(404).json({ message: 'User not found' });

    // 400 and not 401: the app reads 401 as "your login has ended" and would log the student out.
    if (!(await bcrypt.compare(current_password, rows[0].password_hash))) {
      return res.status(400).json({ code: 'WRONG_PASSWORD', message: 'Your current password is not right' });
    }

    const password_hash = await bcrypt.hash(new_password, 10);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [password_hash, req.userId]);
    res.status(200).json({ message: 'Password changed', token: signToken({ ...rows[0], password_hash }) });

  } catch (error) {
    console.error('changePassword error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/auth/forgot
// Body: { "email": "..." }. Emails a link for choosing a new password.
// The answer is the same whether or not the email has an account.
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};
    const address = typeof email === 'string' ? cleanEmail(email) : '';
    if (!isEmail(address)) return res.status(400).json({ message: 'Enter an email like you@example.com' });
    if (!mailIsReady()) return res.status(503).json({ code: 'RESET_NOT_READY', message: 'Reset links are not ready yet' });

    const { rows } = await pool.query('SELECT id, full_name, email, password_hash FROM users WHERE LOWER(email) = $1', [address]);
    if (rows[0]) await sendResetMail(rows[0], req.headers.origin);
    res.status(200).json({ message: 'If that email has an account, a link is on its way' });

  } catch (error) {
    console.error('forgotPassword error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};

// POST /api/auth/reset
// Body: { "token": "...", "new_password": "..." }. The token is the part of the link after the #.
export const resetPassword = async (req, res) => {
  try {
    const { token, new_password } = req.body || {};
    if (typeof token !== 'string' || typeof new_password !== 'string') {
      return res.status(400).json({ message: 'token and new_password are required' });
    }
    const problem = passwordProblem(new_password);
    if (problem) return res.status(400).json({ message: problem });

    const ended = () => res.status(400).json({ code: 'LINK_ENDED', message: 'This link has been used or is too old' });
    const link = readResetToken(token);
    if (!link) return ended();
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [link.id]);
    if (!rows[0] || link.pw !== passwordMark(rows[0])) return ended();

    // The old password is checked again here, so two taps at the same moment cannot both use the link.
    const { rowCount } = await pool.query(
      'UPDATE users SET password_hash = $1 WHERE id = $2 AND password_hash = $3',
      [await bcrypt.hash(new_password, 10), link.id, rows[0].password_hash]
    );
    if (rowCount === 0) return ended();
    res.status(200).json({ message: 'Password changed' });

  } catch (error) {
    console.error('resetPassword error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};
