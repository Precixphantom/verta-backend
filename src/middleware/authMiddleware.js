import jwt from 'jsonwebtoken';
import pool from '../config/db.js';
import { isOldLogin } from '../services/loginToken.js';

// Protects any route that needs to know who's logged in.
// Expects: Authorization: Bearer <token>
// The app logs the student out when it gets a 401.
export const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token provided' });
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  try {
    // Ask the database every time, so a deleted account or a changed password ends the login at once.
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [decoded.id]);
    if (!rows[0] || isOldLogin(decoded, rows[0])) {
      return res.status(401).json({ message: 'This login has ended. Please log in again' });
    }
  } catch (error) {
    console.error('requireAuth error:', error.message);
    return res.status(500).json({ message: 'Server error' });
  }

  req.userId = decoded.id;
  next();
};

// Protects the review page. Runs after requireAuth.
// The database is asked every time, so taking the right away works at once.
export const requireReviewer = async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT email, is_reviewer FROM users WHERE id = $1', [req.userId]);
    if (!rows[0]?.is_reviewer) {
      return res.status(403).json({ code: 'NOT_A_REVIEWER', error: 'This page is only for the Verta review team' });
    }
    req.reviewer = rows[0].email; // saved with every decision
    next();
  } catch (error) {
    console.error('requireReviewer error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Protects the parent permission page, which shows parents' names and emails. Runs after requireAuth.
export const requireTeam = async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT email, is_team FROM users WHERE id = $1', [req.userId]);
    if (!rows[0]?.is_team) return res.status(403).json({ code: 'NOT_ON_TEAM', message: 'This page is only for the Verta team' });
    req.teamEmail = rows[0].email; // saved with every school code
    next();
  } catch (error) {
    console.error('requireTeam error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};
