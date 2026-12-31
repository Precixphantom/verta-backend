import pool from '../config/db.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const signToken = (user) => {
  return jwt.sign(
    { id: user.id, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
};

// Turns what was typed into one standard form: no outer spaces, all lowercase.
const cleanEmail = (email) => String(email).trim().toLowerCase();

// POST /api/auth/signup
export const signup = async (req, res) => {
  try {
    const { full_name, email, password, level, accept_terms } = req.body || {};

    // Every text field must really be text, and not empty.
    const isText = (value) => typeof value === 'string' && value.trim() !== '';
    if (![full_name, email, password, level].every(isText)) {
      return res.status(400).json({ message: 'full_name, email, password, and level are required' });
    }

    const name = full_name.trim();
    const address = cleanEmail(email);

    // These limits match the size of the database columns.
    if (name.length > 150 || address.length > 150) {
      return res.status(400).json({ message: 'Name and email must be 150 characters or fewer' });
    }

    if (!['JSS', 'SSS'].includes(level)) {
      return res.status(400).json({ message: 'level must be JSS or SSS' });
    }

    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters' });
    }

    // The password scrambler (bcrypt) ignores anything after 72 bytes.
    if (Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'Password is too long' });
    }

    if (accept_terms !== true) {
      return res.status(400).json({ message: 'You must accept the Terms and Privacy Policy' });
    }

    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [address]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const password_hash = await bcrypt.hash(password, 10);

    // NOW() saves the moment the student agreed to the Terms.
    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, level, terms_accepted_at)
       VALUES ($1, $2, $3, $4, NOW())
       RETURNING id, full_name, email, level, assessment_locked`,
      [name, address, password_hash, level]
    );

    const user = result.rows[0];

    res.status(201).json({ message: 'Account created', token: signToken(user), user });

  } catch (error) {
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
              is_reviewer -- shows the review link on the Account page
       FROM users WHERE id = $1`,
      [req.userId] // the id comes from the verified token, never from the request body
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.status(200).json({ user: result.rows[0] });

  } catch (error) {
    console.error('getMe error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};